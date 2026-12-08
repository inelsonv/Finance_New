import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { ChevronDown, ChevronUp, Lightbulb, RotateCw, Camera } from "lucide-react";
import crvGlbUrl from "../assets/models/honda-crv-2014.glb?url";

const BASE_URL = import.meta.env.BASE_URL || "/";
const CRV_GLB_CANDIDATES = Array.from(
  new Set([
    crvGlbUrl,
    `${BASE_URL.endsWith("/") ? BASE_URL : `${BASE_URL}/`}models/honda-crv-2014.glb`,
    "/models/honda-crv-2014.glb",
  ])
);

const CAMERA_PRESETS = {
  frontal: { label: "3/4 Frontal", pos: [-3.45, 1.24, 3.85], target: [0, 0.72, 0.05] },
  perfil: { label: "Perfil", pos: [-5.15, 1.15, 0.0], target: [0, 0.74, 0] },
  trasera: { label: "Trasera", pos: [3.45, 1.42, -3.85], target: [0, 0.74, -0.05] },
  superior: { label: "Techo", pos: [-2.05, 4.25, 2.35], target: [0, 0.68, 0] },
};

const COLORES_CRV = [
  { id: "blanco-taffeta", label: "Blanco", hex: "#f8f9fb" },
  { id: "plata", label: "Plata", hex: "#cbd5e1" },
  { id: "gris-urbano", label: "Gris", hex: "#475569" },
  { id: "negro", label: "Negro", hex: "#1e293b" },
];

// Vectores reutilizables fuera del bucle para cero GC
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _tmpBox = new THREE.Box3();
const _tmpCenter = new THREE.Vector3();

function detectarSoftwareWebGL() {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function crearTexturaSombraContacto() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, 512, 512);
  ctx.save();
  ctx.translate(256, 256);
  ctx.scale(0.68, 1.38);
  const grad = ctx.createRadialGradient(0, 0, 35, 0, 0, 215);
  grad.addColorStop(0, "rgba(0, 0, 0, 0.82)");
  grad.addColorStop(0.56, "rgba(0, 0, 0, 0.46)");
  grad.addColorStop(0.85, "rgba(0, 0, 0, 0.14)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 220, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeObject3D(root) {
  if (!root) return;
  const geos = new Set();
  const mats = new Set();
  const texs = new Set();

  root.traverse((obj) => {
    if (obj.isMesh) {
      if (obj.geometry) geos.add(obj.geometry);
      const matList = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of matList) {
        if (!mat) continue;
        mats.add(mat);
        for (const val of Object.values(mat)) {
          if (val && val.isTexture) texs.add(val);
        }
      }
    }
  });

  geos.forEach((g) => g.dispose());
  texs.forEach((t) => t.dispose());
  mats.forEach((m) => m.dispose());
}

function prepararModeloGLB(gltfScene, { isSoftwareGl, maxAnisotropy, colorInicial, lucesIniciales }) {
  const paintMaterials = [];
  const headlightMaterials = [];
  const taillightMaterials = [];
  const matCache = new Map();

  let frontZSum = 0;
  let frontCount = 0;
  let rearZSum = 0;
  let rearCount = 0;

  gltfScene.updateMatrixWorld(true);

  gltfScene.traverse((obj) => {
    if (!obj.isMesh) return;

    if (obj.geometry && !obj.geometry.attributes.normal) {
      obj.geometry.computeVertexNormals();
    }

    const origMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const isSingle = !Array.isArray(obj.material);

    let hasGlass = false;
    let isRearCluster = false;
    let isFrontCluster = false;

    const mappedMats = origMats.map((origMat) => {
      if (!origMat) return origMat;

      const rawName = (origMat.name || "").trim();
      const lower = rawName.toLowerCase();

      if (lower.includes("vidro")) hasGlass = true;
      if (lower.includes("vidro vermelho") || lower.includes("metal vermelho")) isRearCluster = true;
      if (lower.includes("farol") || lower.includes("vidro laranja")) isFrontCluster = true;

      if (matCache.has(origMat)) return matCache.get(origMat);

      let nextMat = origMat;

      if (!rawName || /pintura|body|paint|carpaint/i.test(lower)) {
        // Carrocería principal en blanco perlado automotriz con barniz claro (clearcoat)
        nextMat = new THREE.MeshPhysicalMaterial({
          name: rawName || "CarroceriaCRV",
          color: new THREE.Color(colorInicial),
          metalness: 0.04,
          roughness: 0.22,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          reflectivity: 0.9,
          envMapIntensity: 1.25,
          side: THREE.DoubleSide,
        });
        paintMaterials.push(nextMat);
      } else if (lower.includes("vidros")) {
        // Parabrisas, cristales y micas transparentes de faros (sin bloquear el interior ni proyectores)
        nextMat = new THREE.MeshPhysicalMaterial({
          name: rawName,
          color: new THREE.Color("#1e293b"),
          metalness: 0.1,
          roughness: 0.04,
          clearcoat: 1.0,
          clearcoatRoughness: 0.02,
          transparent: true,
          opacity: isSoftwareGl ? 0.34 : 0.38,
          depthWrite: false,
          envMapIntensity: 1.85,
          side: THREE.DoubleSide,
        });
      } else if (lower.includes("vidro laranja")) {
        nextMat = new THREE.MeshPhysicalMaterial({
          name: rawName,
          color: new THREE.Color("#f59e0b"),
          emissive: new THREE.Color("#f97316"),
          emissiveIntensity: lucesIniciales ? 0.75 : 0.08,
          metalness: 0.08,
          roughness: 0.08,
          clearcoat: 1.0,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        headlightMaterials.push(nextMat);
      } else if (lower.includes("vidro vermelho")) {
        nextMat = new THREE.MeshPhysicalMaterial({
          name: rawName,
          color: new THREE.Color("#b91c1c"),
          emissive: new THREE.Color("#dc2626"),
          emissiveIntensity: lucesIniciales ? 0.95 : 0.08,
          metalness: 0.08,
          roughness: 0.08,
          clearcoat: 1.0,
          transparent: true,
          opacity: 0.76,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        taillightMaterials.push(nextMat);
      } else {
        origMat.transparent = false;
        origMat.alphaTest = 0;
        origMat.side = THREE.DoubleSide;

        if (origMat.map) {
          origMat.map.colorSpace = THREE.SRGBColorSpace;
          origMat.map.anisotropy = maxAnisotropy;
        }

        if (lower.includes("cromado")) {
          origMat.color.set("#f1f5f9");
          origMat.metalness = 0.96;
          origMat.roughness = 0.10;
          origMat.envMapIntensity = 1.65;
        } else if (lower.includes("roda")) {
          origMat.color.set("#dbe2ea");
          origMat.metalness = 0.85;
          origMat.roughness = 0.22;
          origMat.envMapIntensity = 1.45;
        } else if (lower.includes("pneu")) {
          origMat.color.set("#cbd2da");
          origMat.metalness = 0.03;
          origMat.roughness = 0.88;
        } else if (lower.includes("plastico")) {
          origMat.color.set("#1b1f26");
          origMat.metalness = 0.04;
          origMat.roughness = 0.76;
        } else if (lower.includes("metal preto")) {
          origMat.color.set("#2b313a");
          origMat.metalness = 0.28;
          origMat.roughness = 0.42;
        } else if (lower.includes("interno")) {
          origMat.color.set("#23272e");
          origMat.metalness = 0.02;
          origMat.roughness = 0.90;
        } else if (lower.includes("espelho")) {
          origMat.color.set("#dbeafe");
          origMat.metalness = 0.96;
          origMat.roughness = 0.05;
          origMat.envMapIntensity = 1.6;
        } else if (lower.includes("farol") || lower === "carro metal lanterna traseira") {
          // Ópticas delanteras principales y neblineros (en el GLB "Lanterna Traseira" sin #1 pertenece al foco delantero)
          origMat.color.set("#f1f5f9");
          origMat.metalness = 0.92;
          origMat.roughness = 0.12;
          origMat.envMapIntensity = 1.6;
          origMat.emissive = new THREE.Color("#fff8e1");
          origMat.emissiveIntensity = lucesIniciales ? 0.65 : 0.0;
          headlightMaterials.push(origMat);
        } else if (lower.includes("vermelho")) {
          origMat.metalness = 0.22;
          origMat.roughness = 0.22;
          origMat.emissive = new THREE.Color("#dc2626");
          origMat.emissiveIntensity = lucesIniciales ? 0.85 : 0.08;
          taillightMaterials.push(origMat);
        } else if (lower.includes("lanterna")) {
          origMat.color.set("#e2e8f0");
          origMat.metalness = 0.35;
          origMat.roughness = 0.2;
          origMat.emissive = new THREE.Color("#f8fafc");
          origMat.emissiveIntensity = lucesIniciales ? 0.25 : 0.0;
          taillightMaterials.push(origMat);
        } else if (lower.includes("freio")) {
          origMat.metalness = 0.78;
          origMat.roughness = 0.30;
        }
        origMat.needsUpdate = true;
      }

      matCache.set(origMat, nextMat);
      if (nextMat !== origMat) origMat.dispose();
      return nextMat;
    });

    obj.material = isSingle ? mappedMats[0] : mappedMats;
    obj.castShadow = !isSoftwareGl && !hasGlass;
    // Evitar auto-sombreado por caras internas de SketchUp sobre la pintura blanca
    obj.receiveShadow = false;
    if (hasGlass) {
      obj.renderOrder = isRearCluster || isFrontCluster ? 3 : 2;
    }

    if (isFrontCluster) {
      _tmpBox.setFromObject(obj);
      _tmpBox.getCenter(_tmpCenter);
      frontZSum += _tmpCenter.z;
      frontCount += 1;
    } else if (isRearCluster) {
      _tmpBox.setFromObject(obj);
      _tmpBox.getCenter(_tmpCenter);
      rearZSum += _tmpCenter.z;
      rearCount += 1;
    }
  });

  // Asegurar que la longitud corra en el eje Z con el frente mirando hacia +Z
  const rawBox = new THREE.Box3().setFromObject(gltfScene);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  if (rawSize.x > rawSize.z) {
    gltfScene.rotation.y += Math.PI / 2;
    gltfScene.updateMatrixWorld(true);

    frontZSum = 0;
    frontCount = 0;
    rearZSum = 0;
    rearCount = 0;
    gltfScene.traverse((obj) => {
      if (!obj.isMesh) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const n = (mat?.name || "").toLowerCase();
      if (n.includes("farol") || n.includes("vidro laranja")) {
        _tmpBox.setFromObject(obj);
        _tmpBox.getCenter(_tmpCenter);
        frontZSum += _tmpCenter.z;
        frontCount += 1;
      } else if (n.includes("vidro vermelho") || n.includes("metal vermelho")) {
        _tmpBox.setFromObject(obj);
        _tmpBox.getCenter(_tmpCenter);
        rearZSum += _tmpCenter.z;
        rearCount += 1;
      }
    });
  }

  if (frontCount > 0 && rearCount > 0 && frontZSum / frontCount < rearZSum / rearCount) {
    gltfScene.rotation.y += Math.PI;
    gltfScene.updateMatrixWorld(true);
  }

  // Escalar exactamente a 4.57 m y apoyar neumáticos en y = 0
  const normBox = new THREE.Box3().setFromObject(gltfScene);
  const normSize = normBox.getSize(new THREE.Vector3());
  const longitudActual = Math.max(normSize.x, normSize.z, 0.001);
  gltfScene.scale.multiplyScalar(4.57 / longitudActual);
  gltfScene.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(gltfScene);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());

  const carGroup = new THREE.Group();
  carGroup.name = "HondaCRV2014RealGLB";
  gltfScene.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);
  carGroup.add(gltfScene);

  return {
    root: carGroup,
    setColorPintura: (hex) => {
      for (const m of paintMaterials) m.color.set(hex);
    },
    setLucesEncendidas: (on) => {
      for (const m of headlightMaterials) {
        if (m.transparent) m.emissiveIntensity = on ? 0.75 : 0.08;
        else m.emissiveIntensity = on ? 0.65 : 0.0;
      }
      for (const m of taillightMaterials) {
        if ((m.name || "").toLowerCase().includes("lanterna")) {
          m.emissiveIntensity = on ? 0.25 : 0.0;
        } else {
          m.emissiveIntensity = on ? 0.95 : 0.08;
        }
      }
    },
    dispose: () => disposeObject3D(carGroup),
  };
}

export default function Vehiculo3DViewer({
  nombre = "Honda CR-V 2014",
  placa = "CR-V 2014",
  subtitulo = "White Diamond Pearl · 4ta Gen",
  altura = "clamp(300px, 46vw, 430px)",
}) {
  const mountRef = useRef(null);
  const apiRef = useRef(null);

  const [vistaActiva, setVistaActiva] = useState("frontal");
  const [lucesEncendidas, setLucesEncendidas] = useState(true);
  const [autoRotar, setAutoRotar] = useState(false);
  const [colorHex, setColorHex] = useState("#f8f9fb");
  const [controlesVisibles, setControlesVisibles] = useState(true);
  const [webglError, setWebglError] = useState(false);
  const [estadoModelo, setEstadoModelo] = useState("cargando");

  const estadoRef = useRef({ lucesEncendidas: true, autoRotar: false, colorHex: "#f8f9fb" });
  estadoRef.current = { lucesEncendidas, autoRotar, colorHex };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectarSoftwareWebGL();
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initW = Math.max(260, container.clientWidth || 640);
    const initH = Math.max(240, container.clientHeight || 380);
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgHex = 0x131a26;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.028);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(35, initW / initH, 0.1, 60);
    camera.position.set(...CAMERA_PRESETS.frontal.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.frontal.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 9.0;
    controls.minPolarAngle = 0.20;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 1.1;
    controls.update();

    // Estudio fotográfico 3 puntos + luz suave de relleno lateral + softboxes
    const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x263142, 1.1);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf2, 2.25);
    keyLight.position.set(-5.2, 8.4, 5.4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 22;
    keyLight.shadow.camera.left = -3.8;
    keyLight.shadow.camera.right = 3.8;
    keyLight.shadow.camera.top = 3.8;
    keyLight.shadow.camera.bottom = -3.8;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe2e8f0, 0.72);
    fillLight.position.set(4.5, 2.8, 4.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 1.18);
    rimLight.position.set(5.2, 4.6, -5.4);
    scene.add(rimLight);

    let rectLightTop = null;
    let rectLightSide = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      rectLightTop = new THREE.RectAreaLight(0xffffff, 2.6, 5.2, 2.4);
      rectLightTop.position.set(0, 4.1, 0.25);
      rectLightTop.lookAt(0, 0.8, 0);
      scene.add(rectLightTop);

      rectLightSide = new THREE.RectAreaLight(0xf1f5f9, 1.65, 4.6, 1.3);
      rectLightSide.position.set(-4.3, 2.0, 0.4);
      rectLightSide.lookAt(0, 0.8, 0);
      scene.add(rectLightSide);
    }

    const pisoGeo = new THREE.CircleGeometry(15, 48);
    pisoGeo.rotateX(-Math.PI / 2);
    const pisoMat = new THREE.MeshStandardMaterial({
      color: 0x0f1521,
      roughness: 0.86,
      metalness: 0.10,
    });
    const pisoMesh = new THREE.Mesh(pisoGeo, pisoMat);
    pisoMesh.position.y = -0.022;
    pisoMesh.receiveShadow = !isSoftwareGl;
    scene.add(pisoMesh);

    const tarimaGeo = new THREE.CylinderGeometry(3.05, 3.15, 0.022, 64);
    const tarimaMat = new THREE.MeshStandardMaterial({
      color: 0x1b2333,
      roughness: 0.52,
      metalness: 0.26,
    });
    const tarimaMesh = new THREE.Mesh(tarimaGeo, tarimaMat);
    tarimaMesh.position.y = -0.011;
    tarimaMesh.receiveShadow = !isSoftwareGl;
    scene.add(tarimaMesh);

    const aroTarimaGeo = new THREE.RingGeometry(3.01, 3.045, 64);
    aroTarimaGeo.rotateX(-Math.PI / 2);
    const aroTarimaMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const aroTarima = new THREE.Mesh(aroTarimaGeo, aroTarimaMat);
    aroTarima.position.y = 0.002;
    scene.add(aroTarima);

    const sombraTex = crearTexturaSombraContacto();
    const sombraGeo = new THREE.PlaneGeometry(2.65, 5.05);
    sombraGeo.rotateX(-Math.PI / 2);
    const sombraMat = new THREE.MeshBasicMaterial({
      map: sombraTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const sombraMesh = new THREE.Mesh(sombraGeo, sombraMat);
    sombraMesh.position.y = 0.003;
    scene.add(sombraMesh);

    let modeloActivo = null;
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();
    let camTransitionActive = false;

    function afterDraw(cb) {
      try {
        const gl = renderer.getContext();
        const sync = gl && gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
        if (!sync) {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        gl.flush();
        const poll = () => {
          if (disposed) {
            gl.deleteSync(sync);
            return;
          }
          const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } catch {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        const delta = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        let needsMoreFrames = false;

        if (camTransitionActive) {
          const lambda = 7.0;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, lambda, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, lambda, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, lambda, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, lambda, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, lambda, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, lambda, delta);

          const distPos = camera.position.distanceTo(_camGoalPos);
          const distTgt = controls.target.distanceTo(_camGoalTarget);
          if (distPos < 0.015 && distTgt < 0.01) {
            camera.position.copy(_camGoalPos);
            controls.target.copy(_camGoalTarget);
            camTransitionActive = false;
          } else {
            needsMoreFrames = true;
          }
        }

        const changed = controls.update();
        if (changed && !isSoftwareGl && (controls.enableDamping || controls.autoRotate)) {
          needsMoreFrames = true;
        }
        if (!isSoftwareGl && controls.autoRotate) {
          needsMoreFrames = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || needsMoreFrames)) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    // Cargar únicamente el modelo 3D literal de la Honda CR-V 2014 (GLB estándar sin workers ni WASM)
    setEstadoModelo("cargando");
    const gltfLoader = new GLTFLoader();
    const abortCtrl = typeof AbortController !== "undefined" ? new AbortController() : null;

    async function cargarCRV() {
      let lastError = null;
      for (const candidateUrl of CRV_GLB_CANDIDATES) {
        if (disposed) return;
        try {
          const res = await fetch(candidateUrl, {
            signal: abortCtrl?.signal,
            credentials: "same-origin",
          });
          if (!res.ok) {
            throw new Error(`HTTP ${res.status} (${candidateUrl})`);
          }
          const buffer = await res.arrayBuffer();
          if (disposed) return;
          if (buffer.byteLength < 12) {
            throw new Error(`Archivo vacío (${candidateUrl})`);
          }
          // Verificar firma binaria glTF ("glTF" = 0x46546C67) para descartar HTML de fallback
          const magic = new DataView(buffer).getUint32(0, true);
          if (magic !== 0x46546c67) {
            throw new Error(`Respuesta no es un GLB válido (${candidateUrl})`);
          }

          await new Promise((resolve, reject) => {
            gltfLoader.parse(
              buffer,
              "",
              (gltf) => {
                if (disposed) {
                  disposeObject3D(gltf.scene);
                  resolve();
                  return;
                }
                modeloActivo = prepararModeloGLB(gltf.scene, {
                  isSoftwareGl,
                  maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
                  colorInicial: estadoRef.current.colorHex,
                  lucesIniciales: estadoRef.current.lucesEncendidas,
                });
                scene.add(modeloActivo.root);

                if (!isSoftwareGl) {
                  renderer.compile(scene, camera);
                }
                setEstadoModelo("glb");
                requestRender();
                resolve();
              },
              (err) => reject(err || new Error("Error al parsear GLB"))
            );
          });
          return;
        } catch (err) {
          if (disposed || err?.name === "AbortError") return;
          lastError = err;
        }
      }
      if (!disposed) {
        console.error("Error cargando Honda CR-V 3D:", lastError);
        setEstadoModelo("error");
      }
    }

    cargarCRV();

    const onControlStart = () => {
      camTransitionActive = false;
    };
    const onControlChange = () => {
      requestRender();
    };
    controls.addEventListener("start", onControlStart);
    controls.addEventListener("change", onControlChange);

    const handleResize = () => {
      if (disposed || !container) return;
      const w = Math.max(260, container.clientWidth || 640);
      const h = Math.max(240, container.clientHeight || 380);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      requestRender();
    };

    const resizeObserver = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(handleResize)
      : null;
    if (resizeObserver) resizeObserver.observe(container);
    window.addEventListener("resize", handleResize);

    apiRef.current = {
      irAVista: (key) => {
        const preset = CAMERA_PRESETS[key];
        if (!preset) return;
        _camGoalPos.set(...preset.pos);
        _camGoalTarget.set(...preset.target);
        if (isSoftwareGl) {
          camera.position.copy(_camGoalPos);
          controls.target.copy(_camGoalTarget);
          camTransitionActive = false;
        } else {
          camTransitionActive = true;
        }
        lastTime = performance.now();
        requestRender();
      },
      setLuces: (on) => {
        modeloActivo?.setLucesEncendidas(on);
        requestRender();
      },
      setColor: (hex) => {
        modeloActivo?.setColorPintura(hex);
        requestRender();
      },
      setAutoRotar: (on) => {
        controls.autoRotate = !isSoftwareGl && !!on;
        lastTime = performance.now();
        requestRender();
      },
    };

    requestRender();

    return () => {
      disposed = true;
      abortCtrl?.abort();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      apiRef.current = null;
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("change", onControlChange);
      controls.dispose();
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener("resize", handleResize);

      modeloActivo?.dispose();
      pisoGeo.dispose();
      pisoMat.dispose();
      tarimaGeo.dispose();
      tarimaMat.dispose();
      aroTarimaGeo.dispose();
      aroTarimaMat.dispose();
      sombraGeo.dispose();
      sombraMat.dispose();
      sombraTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [placa]);

  const cambiarVista = (key) => {
    setVistaActiva(key);
    apiRef.current?.irAVista(key);
  };

  const toggleLuces = () => {
    const next = !lucesEncendidas;
    setLucesEncendidas(next);
    apiRef.current?.setLuces(next);
  };

  const toggleRotacion = () => {
    const next = !autoRotar;
    setAutoRotar(next);
    apiRef.current?.setAutoRotar(next);
  };

  const cambiarColor = (hex) => {
    setColorHex(hex);
    apiRef.current?.setColor(hex);
  };

  if (webglError) {
    return (
      <div
        style={{
          padding: 16,
          borderRadius: 10,
          background: "var(--paper)",
          border: "1px solid var(--line)",
          fontSize: 12.5,
          color: "var(--ink-soft)",
        }}
      >
        Tu dispositivo no tiene WebGL disponible en este momento para mostrar el modelo 3D.
      </div>
    );
  }

  return (
    <div className="despensa-3d-stage" style={{ height: altura }}>
      <div
        ref={mountRef}
        className="despensa-3d-canvas"
        aria-label={`Modelo 3D interactivo de ${nombre}`}
      />

      {estadoModelo !== "glb" && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            zIndex: 3,
          }}
        >
          <div
            style={{
              padding: "10px 16px",
              borderRadius: 10,
              background: "rgba(15, 23, 42, 0.88)",
              border: "1px solid rgba(148, 163, 184, 0.25)",
              color: "#e2e8f0",
              fontSize: 12.5,
              fontWeight: 600,
            }}
          >
            {estadoModelo === "error"
              ? "No se pudo cargar el modelo 3D de la Honda CR-V."
              : "Preparando Honda CR-V 2014 3D…"}
          </div>
        </div>
      )}

      <div className="despensa-3d-badge">
        <div className="despensa-3d-badge-title">{nombre}</div>
        <div className="despensa-3d-badge-sub">{subtitulo}</div>
      </div>

      <div className={`despensa-3d-dock-wrap${controlesVisibles ? "" : " is-collapsed"}`}>
        <button
          type="button"
          onClick={() => setControlesVisibles((v) => !v)}
          className="despensa-3d-dock-toggle"
          title={controlesVisibles ? "Ocultar controles 3D" : "Mostrar controles 3D"}
        >
          {controlesVisibles ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          <span>{controlesVisibles ? "Ocultar controles" : "Controles 3D"}</span>
        </button>

        {controlesVisibles && (
          <div className="despensa-3d-dock">
            <div className="despensa-3d-group">
              <Camera size={12} style={{ color: "#94a3b8", flexShrink: 0 }} />
              {Object.entries(CAMERA_PRESETS).map(([key, item]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => cambiarVista(key)}
                  className={`despensa-3d-btn${vistaActiva === key ? " is-active" : ""}`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="despensa-3d-divider" />

            <div className="despensa-3d-group">
              <button
                type="button"
                onClick={toggleLuces}
                className={`despensa-3d-btn${lucesEncendidas ? " is-active" : ""}`}
                title="Encender / apagar faros y luces traseras"
              >
                <Lightbulb size={12} /> Luces
              </button>
              <button
                type="button"
                onClick={toggleRotacion}
                className={`despensa-3d-btn${autoRotar ? " is-active" : ""}`}
                title="Rotación automática"
              >
                <RotateCw size={12} /> Rotar
              </button>
            </div>

            <div className="despensa-3d-divider" />

            <div className="despensa-3d-group" aria-label="Color de carrocería">
              {COLORES_CRV.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => cambiarColor(c.hex)}
                  title={c.label}
                  aria-label={c.label}
                  className={`despensa-3d-swatch${colorHex === c.hex ? " is-active" : ""}`}
                  style={{ background: c.hex }}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
