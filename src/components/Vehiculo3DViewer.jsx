import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { ChevronDown, ChevronUp, Lightbulb, RotateCw, Camera } from "lucide-react";
import { construirModeloCRV2014, crearTexturaSombraContacto } from "../lib/crv2014Model";

const CRV_GLB_URL = "/models/honda-crv-2014.glb";

const CAMERA_PRESETS = {
  frontal: { label: "3/4 Frontal", pos: [-4.05, 1.38, 4.45], target: [0, 0.72, 0.1] },
  perfil: { label: "Perfil", pos: [-5.35, 1.25, 0.05], target: [0, 0.74, 0] },
  trasera: { label: "Trasera", pos: [3.95, 1.65, -4.35], target: [0, 0.74, -0.1] },
  superior: { label: "Techo", pos: [-2.15, 4.65, 2.55], target: [0, 0.68, 0] },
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

function prepararModeloGLB(gltfScene, { isSoftwareGl, colorInicial, lucesIniciales }) {
  const paintMaterials = [];
  const headlightMaterials = [];
  const taillightMaterials = [];
  const matCache = new Map();

  let frontZSum = 0;
  let frontCount = 0;
  let rearZSum = 0;
  let rearCount = 0;

  gltfScene.updateMatrixWorld(true);

  const tmpBox = new THREE.Box3();
  const tmpCenter = new THREE.Vector3();

  // Primer recorrido: orientar materiales PBR y medir posiciones de faros/calaveras
  gltfScene.traverse((obj) => {
    if (!obj.isMesh) return;

    const origMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const isSingle = !Array.isArray(obj.material);

    const mappedMats = origMats.map((origMat) => {
      if (!origMat) return origMat;
      if (matCache.has(origMat)) return matCache.get(origMat);

      const rawName = (origMat.name || "").trim();
      const lower = rawName.toLowerCase();
      let nextMat = origMat;

      if (!rawName || /pintura|body|paint|carpaint/i.test(lower)) {
        // Material blanco por defecto de la carrocería en SketchUp
        nextMat = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(colorInicial),
          metalness: 0.05,
          roughness: 0.24,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.18,
          side: THREE.DoubleSide,
        });
        paintMaterials.push(nextMat);
      } else if (lower.includes("vidros")) {
        nextMat = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#182430"),
          metalness: 0.08,
          roughness: 0.05,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          transparent: true,
          opacity: isSoftwareGl ? 0.56 : 0.66,
          envMapIntensity: 1.55,
          side: THREE.DoubleSide,
        });
      } else if (lower.includes("vidro laranja")) {
        nextMat = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#f59e0b"),
          emissive: new THREE.Color("#f97316"),
          emissiveIntensity: lucesIniciales ? 0.55 : 0.05,
          metalness: 0.08,
          roughness: 0.08,
          clearcoat: 1.0,
          transparent: true,
          opacity: 0.58,
          side: THREE.DoubleSide,
        });
        headlightMaterials.push(nextMat);
      } else if (lower.includes("vidro vermelho")) {
        nextMat = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#b91c1c"),
          emissive: new THREE.Color("#dc2626"),
          emissiveIntensity: lucesIniciales ? 0.95 : 0.1,
          metalness: 0.08,
          roughness: 0.1,
          clearcoat: 1.0,
          transparent: true,
          opacity: 0.74,
          side: THREE.DoubleSide,
        });
        taillightMaterials.push(nextMat);
      } else {
        origMat.transparent = false;
        origMat.alphaTest = 0;
        origMat.side = THREE.DoubleSide;

        if (lower.includes("cromado")) {
          origMat.color.set("#eef2f6");
          origMat.metalness = 0.94;
          origMat.roughness = 0.12;
          origMat.envMapIntensity = 1.5;
        } else if (lower.includes("roda")) {
          origMat.color.set("#d8dee6");
          origMat.metalness = 0.84;
          origMat.roughness = 0.24;
          origMat.envMapIntensity = 1.35;
        } else if (lower.includes("pneu")) {
          origMat.metalness = 0.04;
          origMat.roughness = 0.88;
        } else if (lower.includes("plastico")) {
          origMat.color.set("#1b1e23");
          origMat.metalness = 0.04;
          origMat.roughness = 0.80;
        } else if (lower.includes("metal preto")) {
          origMat.color.set("#282d35");
          origMat.metalness = 0.24;
          origMat.roughness = 0.44;
        } else if (lower.includes("interno")) {
          origMat.color.set("#23272e");
          origMat.metalness = 0.02;
          origMat.roughness = 0.90;
        } else if (lower.includes("espelho")) {
          origMat.color.set("#dbeafe");
          origMat.metalness = 0.96;
          origMat.roughness = 0.05;
          origMat.envMapIntensity = 1.6;
        } else if (lower.includes("farol")) {
          origMat.color.set("#e2e8f0");
          origMat.metalness = 0.85;
          origMat.roughness = 0.16;
          origMat.emissive = new THREE.Color("#fff5d6");
          origMat.emissiveIntensity = lucesIniciales ? 0.75 : 0.0;
          headlightMaterials.push(origMat);
        } else if (lower.includes("vermelho")) {
          origMat.metalness = 0.2;
          origMat.roughness = 0.25;
          origMat.emissive = new THREE.Color("#dc2626");
          origMat.emissiveIntensity = lucesIniciales ? 0.85 : 0.08;
          taillightMaterials.push(origMat);
        } else if (lower.includes("lanterna") || lower.includes("freio")) {
          origMat.metalness = 0.72;
          origMat.roughness = 0.28;
        }
        origMat.needsUpdate = true;
      }

      matCache.set(origMat, nextMat);
      if (nextMat !== origMat) origMat.dispose();
      return nextMat;
    });

    obj.material = isSingle ? mappedMats[0] : mappedMats;

    const firstMatName = (mappedMats[0]?.name || origMats[0]?.name || "").toLowerCase();
    const isGlass = firstMatName.includes("vidro");
    obj.castShadow = !isSoftwareGl && !isGlass;
    obj.receiveShadow = !isSoftwareGl && !isGlass;

    // Medir dónde están los faros y dónde las luces traseras para asegurar que el frente apunte a +Z
    if (firstMatName.includes("farol") || firstMatName.includes("vidro laranja")) {
      tmpBox.setFromObject(obj);
      tmpBox.getCenter(tmpCenter);
      frontZSum += tmpCenter.z;
      frontCount += 1;
    } else if (firstMatName.includes("vidro vermelho") || firstMatName.includes("metal vermelho")) {
      tmpBox.setFromObject(obj);
      tmpBox.getCenter(tmpCenter);
      rearZSum += tmpCenter.z;
      rearCount += 1;
    }
  });

  // Alinear eje longitudinal a Z y frente hacia +Z
  const rawBox = new THREE.Box3().setFromObject(gltfScene);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  if (rawSize.x > rawSize.z) {
    gltfScene.rotation.y += Math.PI / 2;
    gltfScene.updateMatrixWorld(true);

    // Recalcular Z tras rotar 90 grados
    frontZSum = 0;
    frontCount = 0;
    rearZSum = 0;
    rearCount = 0;
    gltfScene.traverse((obj) => {
      if (!obj.isMesh) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const n = (mat?.name || "").toLowerCase();
      if (n.includes("farol") || n.includes("vidro laranja")) {
        tmpBox.setFromObject(obj);
        tmpBox.getCenter(tmpCenter);
        frontZSum += tmpCenter.z;
        frontCount += 1;
      } else if (n.includes("vidro vermelho") || n.includes("metal vermelho")) {
        tmpBox.setFromObject(obj);
        tmpBox.getCenter(tmpCenter);
        rearZSum += tmpCenter.z;
        rearCount += 1;
      }
    });
  }

  if (frontCount > 0 && rearCount > 0 && frontZSum / frontCount < rearZSum / rearCount) {
    gltfScene.rotation.y += Math.PI;
    gltfScene.updateMatrixWorld(true);
  }

  // Escalar exactamente a 4.57 m de largo (dimensiones reales Honda CR-V 2014) y apoyar en y = 0
  const normBox = new THREE.Box3().setFromObject(gltfScene);
  const normSize = normBox.getSize(new THREE.Vector3());
  const longitudActual = Math.max(normSize.x, normSize.z, 0.001);
  const factorEscala = 4.57 / longitudActual;
  gltfScene.scale.multiplyScalar(factorEscala);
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
        m.emissiveIntensity = m.transparent ? (on ? 0.65 : 0.05) : (on ? 0.85 : 0.0);
      }
      for (const m of taillightMaterials) {
        m.emissiveIntensity = on ? 0.95 : 0.08;
      }
    },
    dispose: () => disposeObject3D(carGroup),
  };
}

export default function Vehiculo3DViewer({
  nombre = "Honda CR-V 2014",
  placa = "CR-V 2014",
  subtitulo = "White Diamond Pearl · 4ta Gen",
  altura = "clamp(280px, 44vw, 410px)",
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
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initW = Math.max(260, container.clientWidth || 640);
    const initH = Math.max(220, container.clientHeight || 360);
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgHex = 0x111724;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.032);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(38, initW / initH, 0.1, 60);
    camera.position.set(...CAMERA_PRESETS.frontal.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.frontal.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 2.9;
    controls.maxDistance = 9.5;
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 1.1;
    controls.update();

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x263142, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 2.15);
    keyLight.position.set(-5.5, 8.2, 5.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 22;
    keyLight.shadow.camera.left = -4.2;
    keyLight.shadow.camera.right = 4.2;
    keyLight.shadow.camera.top = 4.2;
    keyLight.shadow.camera.bottom = -4.2;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 1.1);
    rimLight.position.set(5.2, 4.5, -5.5);
    scene.add(rimLight);

    let rectLightTop = null;
    let rectLightSide = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      rectLightTop = new THREE.RectAreaLight(0xffffff, 2.5, 5.0, 2.2);
      rectLightTop.position.set(0, 4.2, 0.3);
      rectLightTop.lookAt(0, 0.8, 0);
      scene.add(rectLightTop);

      rectLightSide = new THREE.RectAreaLight(0xf1f5f9, 1.5, 4.5, 1.2);
      rectLightSide.position.set(-4.5, 2.1, 0);
      rectLightSide.lookAt(0, 0.8, 0);
      scene.add(rectLightSide);
    }

    const pisoGeo = new THREE.CircleGeometry(14, 48);
    pisoGeo.rotateX(-Math.PI / 2);
    const pisoMat = new THREE.MeshStandardMaterial({
      color: 0x0f1521,
      roughness: 0.85,
      metalness: 0.12,
    });
    const pisoMesh = new THREE.Mesh(pisoGeo, pisoMat);
    pisoMesh.position.y = -0.022;
    pisoMesh.receiveShadow = true;
    scene.add(pisoMesh);

    const tarimaGeo = new THREE.CylinderGeometry(3.15, 3.25, 0.022, 64);
    const tarimaMat = new THREE.MeshStandardMaterial({
      color: 0x1b2333,
      roughness: 0.55,
      metalness: 0.25,
    });
    const tarimaMesh = new THREE.Mesh(tarimaGeo, tarimaMat);
    tarimaMesh.position.y = -0.011;
    tarimaMesh.receiveShadow = true;
    scene.add(tarimaMesh);

    const aroTarimaGeo = new THREE.RingGeometry(3.11, 3.145, 64);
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
    const sombraGeo = new THREE.PlaneGeometry(3.5, 5.4);
    sombraGeo.rotateX(-Math.PI / 2);
    const sombraMat = new THREE.MeshBasicMaterial({
      map: sombraTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const sombraMesh = new THREE.Mesh(sombraGeo, sombraMat);
    sombraMesh.position.y = 0.004;
    scene.add(sombraMesh);

    // Modelo inicial instantáneo mientras termina de cargar el GLB real
    let modeloActivo = construirModeloCRV2014({
      placa,
      isSoftwareGl,
      maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    });
    modeloActivo.setColorPintura(estadoRef.current.colorHex);
    modeloActivo.setLucesEncendidas(estadoRef.current.lucesEncendidas);
    scene.add(modeloActivo.root);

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

    // Cargar el modelo 3D real descargado (Honda CR-V LX 4ta generación GLB)
    setEstadoModelo("cargando");
    const gltfLoader = new GLTFLoader();
    gltfLoader.load(
      CRV_GLB_URL,
      (gltf) => {
        if (disposed) {
          disposeObject3D(gltf.scene);
          return;
        }
        const modeloReal = prepararModeloGLB(gltf.scene, {
          isSoftwareGl,
          colorInicial: estadoRef.current.colorHex,
          lucesIniciales: estadoRef.current.lucesEncendidas,
        });

        scene.remove(modeloActivo.root);
        modeloActivo.dispose();
        modeloActivo = modeloReal;
        scene.add(modeloActivo.root);

        if (!isSoftwareGl) {
          renderer.compile(scene, camera);
        }
        setEstadoModelo("glb");
        requestRender();
      },
      undefined,
      () => {
        if (!disposed) {
          setEstadoModelo("fallback");
        }
      }
    );

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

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
      const h = Math.max(220, container.clientHeight || 360);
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
        modeloActivo.setLucesEncendidas(on);
        requestRender();
      },
      setColor: (hex) => {
        modeloActivo.setColorPintura(hex);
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
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      apiRef.current = null;
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("change", onControlChange);
      controls.dispose();
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener("resize", handleResize);

      modeloActivo.dispose();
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

      <div className="despensa-3d-badge">
        <div className="despensa-3d-badge-title">{nombre}</div>
        <div className="despensa-3d-badge-sub">
          {estadoModelo === "cargando" ? "Cargando modelo 3D real…" : subtitulo}
        </div>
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
