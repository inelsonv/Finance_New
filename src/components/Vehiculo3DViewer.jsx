import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { ChevronDown, ChevronUp, Lightbulb, RotateCw, Camera } from "lucide-react";
import { construirModeloCRV2014, crearTexturaSombraContacto } from "../lib/crv2014Model";

const CAMERA_PRESETS = {
  frontal: { label: "3/4 Frontal", pos: [4.15, 1.82, 4.35], target: [0, 0.72, 0.1] },
  perfil: { label: "Perfil", pos: [5.35, 1.25, 0.05], target: [0, 0.74, 0] },
  trasera: { label: "Trasera", pos: [-3.95, 1.78, -4.35], target: [0, 0.74, -0.1] },
  superior: { label: "Techo", pos: [2.15, 4.65, 2.55], target: [0, 0.68, 0] },
};

const COLORES_CRV = [
  { id: "blanco-perla", label: "Blanco Perla", hex: "#f3f5f8" },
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
  const [colorHex, setColorHex] = useState("#f3f5f8");
  const [controlesVisibles, setControlesVisibles] = useState(true);
  const [webglError, setWebglError] = useState(false);

  const estadoRef = useRef({ lucesEncendidas: true, autoRotar: false, colorHex: "#f3f5f8" });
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

    // Entorno HDR procedural obligatorio (RoomEnvironment) para pintura perlada, cromo y cristales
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

    // Iluminación de estudio de 3 puntos cálido/frío
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e6, 2.05);
    keyLight.position.set(5.5, 8.0, 5.5);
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

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 1.05);
    rimLight.position.set(-5.0, 4.5, -5.5);
    scene.add(rimLight);

    let rectLightTop = null;
    let rectLightSide = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      rectLightTop = new THREE.RectAreaLight(0xffffff, 2.4, 5.0, 2.2);
      rectLightTop.position.set(0, 4.2, 0.3);
      rectLightTop.lookAt(0, 0.8, 0);
      scene.add(rectLightTop);

      rectLightSide = new THREE.RectAreaLight(0xe0f2fe, 1.4, 4.5, 1.2);
      rectLightSide.position.set(4.5, 2.1, 0);
      rectLightSide.lookAt(0, 0.8, 0);
      scene.add(rectLightSide);
    }

    // Piso del estudio y plataforma giratoria sutil + sombra de contacto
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

    // Modelo Honda CR-V 2014
    const crv = construirModeloCRV2014({
      placa,
      isSoftwareGl,
      maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    });
    crv.setColorPintura(estadoRef.current.colorHex);
    crv.setLucesEncendidas(estadoRef.current.lucesEncendidas);
    scene.add(crv.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Control de renderizado bajo demanda + transición suave de cámara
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
        crv.setLucesEncendidas(on);
        requestRender();
      },
      setColor: (hex) => {
        crv.setColorPintura(hex);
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

      crv.dispose();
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
      {/* Contenedor aislado del canvas WebGL */}
      <div
        ref={mountRef}
        className="despensa-3d-canvas"
        aria-label={`Modelo 3D interactivo de ${nombre}`}
      />

      {/* Insignia superior minimalista */}
      <div className="despensa-3d-badge">
        <div className="despensa-3d-badge-title">{nombre}</div>
        <div className="despensa-3d-badge-sub">{subtitulo}</div>
      </div>

      {/* Dock inferior colapsable para mantener despejado el centro del modelo */}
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
