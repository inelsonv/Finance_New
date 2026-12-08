import * as THREE from "three";

function crearTexturaPlaca(placaTexto) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#f4f6f8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, 0, canvas.width, 38);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 19px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("HONDA CR-V", canvas.width / 2, 20);

  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 68px 'IBM Plex Mono', monospace";
  ctx.fillText((placaTexto || "CR-V 2014").slice(0, 12).toUpperCase(), canvas.width / 2, 118);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function crearTexturaLlanta() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#1c1f24";
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = "#111317";
  for (let y = 0; y < 256; y += 16) {
    ctx.fillRect(18, y, 50, 8);
    ctx.fillRect(92, y + 6, 72, 8);
    ctx.fillRect(188, y, 50, 8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function crearTexturaSombraContacto() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, 512, 512);
  ctx.save();
  ctx.translate(256, 256);
  ctx.scale(0.68, 1.38);
  const grad = ctx.createRadialGradient(0, 0, 35, 0, 0, 215);
  grad.addColorStop(0, "rgba(0, 0, 0, 0.78)");
  grad.addColorStop(0.58, "rgba(0, 0, 0, 0.44)");
  grad.addColorStop(0.86, "rgba(0, 0, 0, 0.12)");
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

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function centrarYRotarPerfil(geo, profundidad) {
  geo.translate(0, 0, -profundidad / 2);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/**
 * Esculpe curvatura 3D realista (frente arqueado hacia delante en el centro,
 * cofre abombado, tumbado lateral de puertas/cabina y esquinas traseras redondeadas).
 */
function esculpirCarroceriaInferior(geo) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = Math.min(1, Math.abs(x) / 0.88);

    // Arco del frontal (centro más adelantado, esquinas hacia atrás y remetidas)
    if (z > 1.48) {
      const tFront = smoothstep(1.48, 2.26, z);
      z -= 0.17 * nx * nx * tFront;
      x *= 1 - 0.11 * nx * tFront;
    }

    // Esquinas traseras redondeadas
    if (z < -1.52) {
      const tRear = smoothstep(-1.52, -2.25, z);
      z += 0.13 * nx * nx * tRear;
      x *= 1 - 0.085 * nx * tRear;
    }

    // Tumbado suave hacia la línea de cintura (cintura ligeramente más estrecha que guardalodos)
    if (y > 0.72) {
      const tUpper = smoothstep(0.72, 1.16, y);
      x *= 1 - 0.075 * tUpper;
    }

    // Abombamiento suave del cofre y líneas laterales
    if (z > 0.82 && z < 2.15 && y > 0.78) {
      const hoodBand = smoothstep(0.82, 1.35, z) * (1 - smoothstep(1.92, 2.18, z));
      y += 0.036 * (1 - nx * nx * 0.85) * hoodBand;
    }

    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function esculpirCabinaSuperior(geo) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = Math.min(1, Math.abs(x) / 0.74);

    // Tumbado progresivo de cabina (taper de cintura hacia el techo como la CR-V real)
    if (y > 1.00) {
      const tRoof = smoothstep(1.00, 1.65, y);
      x *= 1 - 0.14 * tRoof;
    }

    // Curvatura delantera del parabrisas
    if (z > 0.25) {
      const tWs = smoothstep(0.25, 0.95, z);
      z -= 0.09 * nx * nx * tWs;
    }

    // Curvatura trasera del portón superior y pilar D
    if (z < -1.45) {
      const tTail = smoothstep(-1.45, -2.14, z);
      z += 0.11 * nx * nx * tTail;
      x *= 1 - 0.09 * tTail;
    }

    // Ligera coronación en el centro del techo
    if (y > 1.50) {
      const tTop = smoothstep(1.50, 1.66, y);
      y += 0.032 * (1 - nx * nx) * tTop;
    }

    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function crearArcoGuardalodo(radioInt, radioExt, grosor) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radioExt, Math.PI * 1.04, -Math.PI * 0.04, true);
  shape.absarc(0, 0, radioInt, -Math.PI * 0.04, Math.PI * 1.04, false);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: grosor,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 28,
  });
  centrarYRotarPerfil(geo, grosor);
  geo.computeVertexNormals();
  return geo;
}

function crearEmblemaHonda(matCromo) {
  const group = new THREE.Group();

  const marcoShape = new THREE.Shape();
  const w = 0.096;
  const h = 0.08;
  const r = 0.02;
  marcoShape.moveTo(-w + r, -h);
  marcoShape.lineTo(w - r, -h);
  marcoShape.quadraticCurveTo(w, -h, w, -h + r);
  marcoShape.lineTo(w, h - r);
  marcoShape.quadraticCurveTo(w, h, w - r, h);
  marcoShape.lineTo(-w + r, h);
  marcoShape.quadraticCurveTo(-w, h, -w, h - r);
  marcoShape.lineTo(-w, -h + r);
  marcoShape.quadraticCurveTo(-w, -h, -w + r, -h);

  const hueco = new THREE.Path();
  const wi = 0.08;
  const hi = 0.064;
  hueco.moveTo(-wi, -hi);
  hueco.lineTo(wi, -hi);
  hueco.lineTo(wi, hi);
  hueco.lineTo(-wi, hi);
  hueco.closePath();
  marcoShape.holes.push(hueco);

  const marcoGeo = new THREE.ExtrudeGeometry(marcoShape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  group.add(new THREE.Mesh(marcoGeo, matCromo));

  const barraIzq = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.125, 0.014), matCromo);
  barraIzq.position.set(-0.044, 0, 0.007);
  barraIzq.rotation.z = -0.09;
  const barraDer = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.125, 0.014), matCromo);
  barraDer.position.set(0.044, 0, 0.007);
  barraDer.rotation.z = 0.09;
  const barraCentro = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.022, 0.014), matCromo);
  barraCentro.position.set(0, -0.006, 0.007);

  group.add(barraIzq, barraDer, barraCentro);
  return group;
}

/**
 * Rueda exacta Honda CR-V 2014 LX:
 * 5 brazos anchos esculpidos en aluminio/acero estilizado plateado con centro Honda
 * y neumático de perfil alto 215/70R16.
 */
function crearRuedaCRVLX({ matLlanta, matRin, matRinOscuro, matCromo, matDisco }) {
  const wheelGroup = new THREE.Group();

  const rExterior = 0.355;
  const rRin = 0.212;
  const ancho = 0.222;
  const mitad = ancho / 2;

  const puntosNeumatico = [
    new THREE.Vector2(rRin, -mitad * 0.85),
    new THREE.Vector2(rRin + 0.06, -mitad),
    new THREE.Vector2(rExterior - 0.024, -mitad * 0.94),
    new THREE.Vector2(rExterior, -mitad * 0.72),
    new THREE.Vector2(rExterior, mitad * 0.72),
    new THREE.Vector2(rExterior - 0.024, mitad * 0.94),
    new THREE.Vector2(rRin + 0.06, mitad),
    new THREE.Vector2(rRin, mitad * 0.85),
  ];

  const tireGeo = new THREE.LatheGeometry(puntosNeumatico, 40);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, matLlanta);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  wheelGroup.add(tireMesh);

  // Fondo oscuro interior del rin
  const barrilGeo = new THREE.CylinderGeometry(rRin + 0.004, rRin + 0.004, ancho * 0.76, 32, 1, true);
  barrilGeo.rotateZ(Math.PI / 2);
  const barrilMesh = new THREE.Mesh(barrilGeo, matRinOscuro);
  wheelGroup.add(barrilMesh);

  const fondoOscuroGeo = new THREE.CircleGeometry(rRin - 0.01, 28);
  fondoOscuroGeo.rotateY(Math.PI / 2);
  const fondoOscuro = new THREE.Mesh(fondoOscuroGeo, matRinOscuro);
  fondoOscuro.position.x = mitad * 0.60;
  wheelGroup.add(fondoOscuro);

  // Disco frontal del rin LX con 5 aberturas redondeadas en forma de pétalo (5 brazos anchos)
  const rinShape = new THREE.Shape();
  rinShape.absarc(0, 0, rRin - 0.002, 0, Math.PI * 2, false);

  for (let i = 0; i < 5; i++) {
    const aMid = (i / 5) * Math.PI * 2 + Math.PI / 5;
    const rIn = 0.072;
    const rOut = 0.172;
    const dAngIn = 0.20;
    const dAngOut = 0.34;

    const hole = new THREE.Path();
    hole.moveTo(Math.cos(aMid - dAngIn) * rIn, Math.sin(aMid - dAngIn) * rIn);
    hole.lineTo(Math.cos(aMid - dAngOut) * rOut, Math.sin(aMid - dAngOut) * rOut);
    hole.quadraticCurveTo(
      Math.cos(aMid) * (rOut + 0.022),
      Math.sin(aMid) * (rOut + 0.022),
      Math.cos(aMid + dAngOut) * rOut,
      Math.sin(aMid + dAngOut) * rOut
    );
    hole.lineTo(Math.cos(aMid + dAngIn) * rIn, Math.sin(aMid + dAngIn) * rIn);
    hole.quadraticCurveTo(
      Math.cos(aMid) * (rIn - 0.012),
      Math.sin(aMid) * (rIn - 0.012),
      Math.cos(aMid - dAngIn) * rIn,
      Math.sin(aMid - dAngIn) * rIn
    );
    rinShape.holes.push(hole);
  }

  const faceGeo = new THREE.ExtrudeGeometry(rinShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 24,
  });
  centrarYRotarPerfil(faceGeo, 0.022);
  faceGeo.computeVertexNormals();
  const faceMesh = new THREE.Mesh(faceGeo, matRin);
  faceMesh.position.x = mitad * 0.72;
  wheelGroup.add(faceMesh);

  // Tapa central Honda + 5 tuercas
  const centroGeo = new THREE.CylinderGeometry(0.044, 0.048, 0.028, 24);
  centroGeo.rotateZ(Math.PI / 2);
  const centroMesh = new THREE.Mesh(centroGeo, matRin);
  centroMesh.position.x = mitad * 0.74;
  wheelGroup.add(centroMesh);

  const logoCapGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.032, 20);
  logoCapGeo.rotateZ(Math.PI / 2);
  const logoCap = new THREE.Mesh(logoCapGeo, matCromo);
  logoCap.position.x = mitad * 0.75;
  wheelGroup.add(logoCap);

  for (let i = 0; i < 5; i++) {
    const lugAngle = (i / 5) * Math.PI * 2;
    const lugGeo = new THREE.CylinderGeometry(0.0075, 0.0075, 0.026, 10);
    lugGeo.rotateZ(Math.PI / 2);
    const lug = new THREE.Mesh(lugGeo, matCromo);
    lug.position.set(mitad * 0.78, Math.cos(lugAngle) * 0.045, Math.sin(lugAngle) * 0.045);
    wheelGroup.add(lug);
  }

  const rotorGeo = new THREE.CylinderGeometry(0.148, 0.148, 0.018, 24);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(rotorGeo, matDisco);
  rotor.position.x = 0.01;
  wheelGroup.add(rotor);

  return wheelGroup;
}

/**
 * Construye el modelo 3D literal de la Honda CR-V 2014 LX Blanca de la imagen de referencia:
 * techo limpio sin barras ni quemacocos, espejos y manijas negros, marcos de ventana negros,
 * parrilla de 3 barras oscuras con ribetes cromados, contorno cromado en U, faros con esquina ámbar,
 * fascia inferior negra sin antinieblas y rines plateados de 5 brazos anchos.
 */
export function construirModeloCRV2014({ placa = "CR-V 2014", isSoftwareGl = false, maxAnisotropy = 4 } = {}) {
  const root = new THREE.Group();
  root.name = "HondaCRV2014LX";

  const texturaLlanta = crearTexturaLlanta();
  texturaLlanta.anisotropy = maxAnisotropy;
  const texturaPlaca = crearTexturaPlaca(placa);
  texturaPlaca.anisotropy = maxAnisotropy;

  // Pintura Taffeta White / White Pearl brillante como en la foto
  const matPintura = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#f8f9fb"),
    metalness: 0.04,
    roughness: 0.26,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.12,
  });

  // Plástico negro mate (defensas, guardalodos, estribos, espejos y manijas LX)
  const matPlasticoNegro = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#1d2025"),
    metalness: 0.04,
    roughness: 0.80,
  });

  // Parrilla gris carbón / negro satinado
  const matParrilla = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#23272e"),
    metalness: 0.20,
    roughness: 0.45,
  });

  const matCromo = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#eef2f6"),
    metalness: 0.94,
    roughness: 0.13,
    envMapIntensity: 1.45,
  });

  const matCristal = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#18212b"),
    metalness: 0.10,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: isSoftwareGl ? 0.66 : 0.74,
    envMapIntensity: 1.6,
  });

  const matCristalParabrisas = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#1d2936"),
    metalness: 0.08,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: isSoftwareGl ? 0.50 : 0.56,
    envMapIntensity: 1.6,
  });

  const matInterior = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#2d3138"),
    metalness: 0.03,
    roughness: 0.90,
  });

  const matFaroLente = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#eef4ff"),
    metalness: 0.05,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.62,
  });

  const matFaroLuz = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#fffdf7"),
    emissive: new THREE.Color("#fff7dc"),
    emissiveIntensity: 1.75,
    roughness: 0.16,
    metalness: 0.12,
  });

  const matAmbar = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#ea580c"),
    emissive: new THREE.Color("#f97316"),
    emissiveIntensity: 0.65,
    roughness: 0.2,
    metalness: 0.1,
  });

  const matStopRojo = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#b91c1c"),
    emissive: new THREE.Color("#dc2626"),
    emissiveIntensity: 1.2,
    roughness: 0.22,
    metalness: 0.1,
  });

  const matReversa = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#e2e8f0"),
    roughness: 0.25,
    metalness: 0.1,
  });

  const matLlanta = new THREE.MeshStandardMaterial({
    map: texturaLlanta,
    roughness: 0.88,
    metalness: 0.03,
  });

  const matRin = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#d5dbe3"),
    metalness: 0.82,
    roughness: 0.26,
    envMapIntensity: 1.35,
  });

  const matRinOscuro = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#1f242c"),
    metalness: 0.35,
    roughness: 0.6,
  });

  const matDisco = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#94a3b8"),
    metalness: 0.82,
    roughness: 0.35,
  });

  const matPlaca = new THREE.MeshStandardMaterial({
    map: texturaPlaca,
    roughness: 0.35,
    metalness: 0.1,
  });

  // 1. Carrocería inferior blanca esculpida en 3D
  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(-2.05, 0.30);
  lowerShape.lineTo(-1.70, 0.27);
  lowerShape.absarc(-1.28, 0.355, 0.422, Math.PI, 0, true);
  lowerShape.lineTo(0.92, 0.23);
  lowerShape.absarc(1.34, 0.355, 0.422, Math.PI, 0, true);
  lowerShape.lineTo(2.04, 0.29);
  lowerShape.quadraticCurveTo(2.21, 0.34, 2.22, 0.53);
  lowerShape.quadraticCurveTo(2.21, 0.74, 2.08, 0.86);
  lowerShape.quadraticCurveTo(1.62, 0.99, 0.88, 1.06);
  lowerShape.lineTo(-1.35, 1.12);
  lowerShape.lineTo(-1.92, 1.17);
  lowerShape.quadraticCurveTo(-2.12, 1.06, -2.18, 0.82);
  lowerShape.quadraticCurveTo(-2.22, 0.55, -2.15, 0.36);
  lowerShape.closePath();

  const lowerGeo = centrarYRotarPerfil(
    new THREE.ExtrudeGeometry(lowerShape, {
      depth: 1.64,
      steps: 10,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.065,
      bevelSegments: 5,
      curveSegments: 30,
    }),
    1.64
  );
  esculpirCarroceriaInferior(lowerGeo);
  const lowerMesh = new THREE.Mesh(lowerGeo, matPintura);
  lowerMesh.castShadow = true;
  lowerMesh.receiveShadow = true;
  root.add(lowerMesh);

  // 2. Cabina superior ahusada y techo blanco liso (sin barras ni quemacocos como en la foto)
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(0.92, 1.01);
  cabinShape.lineTo(0.28, 1.56);
  cabinShape.quadraticCurveTo(-0.35, 1.64, -1.18, 1.61);
  cabinShape.lineTo(-1.78, 1.56);
  cabinShape.lineTo(-2.03, 1.54);
  cabinShape.lineTo(-1.96, 1.46);
  cabinShape.lineTo(-2.12, 1.11);
  cabinShape.lineTo(-1.82, 1.01);
  cabinShape.closePath();

  const cabinGeo = centrarYRotarPerfil(
    new THREE.ExtrudeGeometry(cabinShape, {
      depth: 1.34,
      steps: 8,
      bevelEnabled: true,
      bevelThickness: 0.068,
      bevelSize: 0.05,
      bevelSegments: 4,
      curveSegments: 24,
    }),
    1.34
  );
  esculpirCabinaSuperior(cabinGeo);
  const cabinMesh = new THREE.Mesh(cabinGeo, matPintura);
  cabinMesh.castShadow = true;
  cabinMesh.receiveShadow = true;
  root.add(cabinMesh);

  // Canales finos negros del techo (molduras laterales de agua, sin rack)
  for (const rx of [-0.52, 0.52]) {
    const canal = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.008, 1.72), matPlasticoNegro);
    canal.position.set(rx, 1.67, -0.72);
    root.add(canal);
  }

  // Silueta interior (asientos, cabeceras, tablero y espejo retrovisor interior visibles tras el cristal)
  const interiorBlock = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.36, 1.92), matInterior);
  interiorBlock.position.set(0, 1.14, -0.35);
  root.add(interiorBlock);

  const respaldoGeo = new THREE.BoxGeometry(0.42, 0.34, 0.14);
  const headrestGeo = new THREE.BoxGeometry(0.18, 0.18, 0.10);
  for (const hx of [-0.32, 0.32]) {
    for (const hz of [0.02, -0.78]) {
      const resp = new THREE.Mesh(respaldoGeo, matInterior);
      resp.position.set(hx, 1.24, hz);
      resp.rotation.x = -0.15;
      root.add(resp);

      const hr = new THREE.Mesh(headrestGeo, matInterior);
      hr.position.set(hx, 1.44, hz - 0.03);
      root.add(hr);
    }
  }

  const espejoInt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.03), matPlasticoNegro);
  espejoInt.position.set(0, 1.47, 0.36);
  root.add(espejoInt);

  // 3. Revestimiento negro mate inferior (arcos de rueda, estribos y defensas delantera/trasera)
  const chasisPiso = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.08, 3.65), matPlasticoNegro);
  chasisPiso.position.set(0, 0.24, 0.02);
  root.add(chasisPiso);

  const arcoGeo = crearArcoGuardalodo(0.415, 0.468, 0.068);
  const posicionesArcos = [
    [-0.875, 0.355, 1.34],
    [0.875, 0.355, 1.34],
    [-0.875, 0.355, -1.28],
    [0.875, 0.355, -1.28],
  ];
  for (const [ax, ay, az] of posicionesArcos) {
    const arco = new THREE.Mesh(arcoGeo, matPlasticoNegro);
    arco.position.set(ax, ay, az);
    arco.castShadow = true;
    root.add(arco);
  }

  for (const sx of [-0.875, 0.875]) {
    const estribo = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.12, 1.80), matPlasticoNegro);
    estribo.position.set(sx, 0.265, 0.03);
    root.add(estribo);
  }

  // Defensa inferior delantera negra mate con entrada de aire central, costillas y huecos laterales LX (sin antinieblas)
  const frenteInferiorGeo = new THREE.BoxGeometry(1.56, 0.24, 0.25, 8, 1, 1);
  const fiPos = frenteInferiorGeo.attributes.position;
  for (let i = 0; i < fiPos.count; i++) {
    let x = fiPos.getX(i);
    let y = fiPos.getY(i);
    let z = fiPos.getZ(i);
    const nx = Math.min(1, Math.abs(x) / 0.78);
    z -= 0.15 * nx * nx;
    if (y < 0) z -= 0.03;
    fiPos.setXYZ(i, x, y, z);
  }
  frenteInferiorGeo.computeVertexNormals();
  const frenteInferior = new THREE.Mesh(frenteInferiorGeo, matPlasticoNegro);
  frenteInferior.position.set(0, 0.35, 2.18);
  root.add(frenteInferior);

  // Toma central baja y 3 costillas verticales del labio inferior como en la foto
  const bocaInferior = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.09, 0.05), matParrilla);
  bocaInferior.position.set(0, 0.43, 2.28);
  root.add(bocaInferior);

  for (const cx of [-0.26, 0, 0.26]) {
    const costilla = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.11, 0.04), matPlasticoNegro);
    costilla.position.set(cx, 0.32, 2.27);
    root.add(costilla);
  }

  // Cavidades laterales negras sin antinieblas (versión LX exacta de la foto)
  for (const side of [-1, 1]) {
    const cavidad = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.085, 0.04), matParrilla);
    cavidad.position.set(side * 0.62, 0.45, 2.21);
    cavidad.rotation.y = side * 0.28;
    root.add(cavidad);
  }

  const defensaTrasera = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.26, 0.26), matPlasticoNegro);
  defensaTrasera.position.set(0, 0.36, -2.16);
  root.add(defensaTrasera);

  // 4. Cristales y marco negro de ventanas laterales (sin moldura cromada, LX)
  const parabrisas = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.72, 0.025), matCristalParabrisas);
  parabrisas.position.set(0, 1.30, 0.62);
  parabrisas.rotation.x = -0.84;
  root.add(parabrisas);

  const medallon = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.43, 0.025), matCristal);
  medallon.position.set(0, 1.32, -2.09);
  medallon.rotation.x = 0.22;
  root.add(medallon);

  // Ventanas laterales con borde negro alrededor y pilar D ascendente
  const sideWinShape = new THREE.Shape();
  sideWinShape.moveTo(0.80, 1.07);
  sideWinShape.lineTo(0.28, 1.51);
  sideWinShape.lineTo(-1.45, 1.50);
  sideWinShape.quadraticCurveTo(-1.72, 1.48, -1.78, 1.34);
  sideWinShape.quadraticCurveTo(-1.78, 1.22, -1.60, 1.18);
  sideWinShape.lineTo(-1.18, 1.13);
  sideWinShape.lineTo(0.80, 1.07);
  sideWinShape.closePath();

  const sideWinGeo = centrarYRotarPerfil(
    new THREE.ExtrudeGeometry(sideWinShape, {
      depth: 1.44,
      steps: 6,
      bevelEnabled: false,
      curveSegments: 18,
    }),
    1.44
  );
  // Ajustar ligeramente para seguir el tumbado superior de la cabina
  const swPos = sideWinGeo.attributes.position;
  for (let i = 0; i < swPos.count; i++) {
    let x = swPos.getX(i);
    const y = swPos.getY(i);
    if (y > 1.06) {
      x *= 1 - 0.145 * smoothstep(1.06, 1.55, y);
      swPos.setX(i, x);
    }
  }
  swPos.needsUpdate = true;
  sideWinGeo.computeVertexNormals();
  const sideWinMesh = new THREE.Mesh(sideWinGeo, matCristal);
  root.add(sideWinMesh);

  // Marco negro completo de ventana (pilares B, C y línea de cintura negra como en la foto)
  for (const side of [-1, 1]) {
    const xBelt = side * 0.725;
    const pilarB = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.44, 0.105), matPlasticoNegro);
    pilarB.position.set(side * 0.675, 1.30, -0.06);
    pilarB.rotation.z = side * 0.13;
    root.add(pilarB);

    const pilarC = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.40, 0.115), matPlasticoNegro);
    pilarC.position.set(side * 0.675, 1.32, -0.96);
    pilarC.rotation.x = 0.16;
    pilarC.rotation.z = side * 0.13;
    root.add(pilarC);

    // Moldura negra inferior de ventanas (sin cromo)
    const beltNegra = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 2.48), matPlasticoNegro);
    beltNegra.position.set(xBelt, 1.08, -0.40);
    beltNegra.rotation.x = -0.024;
    root.add(beltNegra);
  }

  // 5. Parrilla frontal Honda CR-V 2014 en V/U con marco cromado + 3 barras oscuras con filo cromado + H
  const parrillaBack = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.23, 0.08), matParrilla);
  parrillaBack.position.set(0, 0.79, 2.25);
  root.add(parrillaBack);

  // Marco inferior en U cromado bajo la parrilla
  const marcoU = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.024, 0.03), matCromo);
  marcoU.position.set(0, 0.68, 2.29);
  root.add(marcoU);
  for (const side of [-1, 1]) {
    const ladoU = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.22, 0.03), matCromo);
    ladoU.position.set(side * 0.425, 0.785, 2.27);
    ladoU.rotation.z = side * -0.45;
    ladoU.rotation.y = side * 0.22;
    root.add(ladoU);
  }

  // 3 barras horizontales oscuras con filo superior cromado delgado
  for (const [gy, bw] of [[0.86, 0.94], [0.80, 0.86], [0.74, 0.78]]) {
    const barOscura = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.026, 0.03), matParrilla);
    barOscura.position.set(0, gy, 2.29);
    root.add(barOscura);

    const filoCromo = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.008, 0.034), matCromo);
    filoCromo.position.set(0, gy + 0.011, 2.296);
    root.add(filoCromo);
  }

  const emblemaFrontal = crearEmblemaHonda(matCromo);
  emblemaFrontal.position.set(0, 0.805, 2.316);
  root.add(emblemaFrontal);

  // 6. Faros delanteros grandes barridos hacia los guardalodos con esquina ÁMBAR como en la foto
  for (const side of [-1, 1]) {
    const faroGroup = new THREE.Group();
    faroGroup.position.set(side * 0.61, 0.825, 2.13);
    faroGroup.rotation.y = side * 0.44;

    const carcasa = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.145, 0.15), matCromo);
    faroGroup.add(carcasa);

    // Reflector principal del faro
    const proyector = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.05, 20), matFaroLuz);
    proyector.rotation.x = Math.PI / 2;
    proyector.position.set(side * -0.05, 0.0, 0.065);
    faroGroup.add(proyector);

    // Esquina naranja/ámbar exterior superior (idéntica a la foto)
    const ambar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.04), matAmbar);
    ambar.position.set(side * 0.145, 0.035, 0.065);
    ambar.rotation.z = side * 0.24;
    faroGroup.add(ambar);

    const lente = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.152, 0.025), matFaroLente);
    lente.position.set(0, 0, 0.08);
    faroGroup.add(lente);

    root.add(faroGroup);
  }

  // 7. Calaveras / Luces traseras verticales rojas en pilar D con sección de reversa blanca abajo
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0);
  tailShape.lineTo(0.088, 0);
  tailShape.lineTo(0.068, 0.45);
  tailShape.lineTo(-0.015, 0.43);
  tailShape.closePath();

  const tailGeo = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  });

  for (const side of [-1, 1]) {
    const tail = new THREE.Mesh(tailGeo, matStopRojo);
    tail.position.set(side * 0.65, 1.04, -2.11);
    if (side < 0) tail.scale.x = -1;
    tail.rotation.y = side * -0.22;
    root.add(tail);

    const revStrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.025), matReversa);
    revStrip.position.set(side * 0.68, 1.09, -2.14);
    root.add(revStrip);

    const refBumper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.024, 0.02), matStopRojo);
    refBumper.position.set(side * 0.62, 0.43, -2.285);
    root.add(refBumper);
  }

  // Emblema trasero, placa trasera y tubo de escape
  const emblemaTrasero = crearEmblemaHonda(matCromo);
  emblemaTrasero.scale.setScalar(0.75);
  emblemaTrasero.rotation.y = Math.PI;
  emblemaTrasero.position.set(0, 0.99, -2.265);
  root.add(emblemaTrasero);

  const placaMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.145, 0.018), matPlaca);
  placaMesh.position.set(0, 0.77, -2.27);
  placaMesh.rotation.y = Math.PI;
  root.add(placaMesh);

  const escape = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.16, 16), matCromo);
  escape.rotation.x = Math.PI / 2;
  escape.position.set(0.52, 0.24, -2.22);
  root.add(escape);

  // 8. Espejos retrovisores NEGRO MATE y manijas de puerta NEGRO MATE (como la foto LX)
  for (const side of [-1, 1]) {
    const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.068), matPlasticoNegro);
    mirrorStem.position.set(side * 0.82, 1.06, 0.56);
    root.add(mirrorStem);

    const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.10, 0.095), matPlasticoNegro);
    mirrorCap.position.set(side * 0.90, 1.095, 0.52);
    mirrorCap.rotation.y = side * -0.18;
    mirrorCap.castShadow = true;
    root.add(mirrorCap);

    for (const hz of [0.06, -0.78]) {
      const manija = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.032, 0.165), matPlasticoNegro);
      manija.position.set(side * 0.87, 0.93, hz);
      root.add(manija);
    }
  }

  // Antena corta negra en la parte trasera del techo
  const baseAntena = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.018, 12), matPlasticoNegro);
  baseAntena.position.set(0, 1.665, -1.62);
  root.add(baseAntena);

  const antena = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.008, 0.15, 10), matPlasticoNegro);
  antena.position.set(0, 1.72, -1.66);
  antena.rotation.x = -0.55;
  root.add(antena);

  // 9. Las 4 ruedas exactas CR-V LX de 5 brazos anchos apoyadas en y = 0
  const ruedas = [];
  const ruedaConfigs = [
    { x: -0.78, z: 1.34, izq: true, front: true },
    { x: 0.78, z: 1.34, izq: false, front: true },
    { x: -0.78, z: -1.28, izq: true, front: false },
    { x: 0.78, z: -1.28, izq: false, front: false },
  ];

  for (const cfg of ruedaConfigs) {
    const pivot = new THREE.Group();
    pivot.position.set(cfg.x, 0.355, cfg.z);
    const wheelMesh = crearRuedaCRVLX({ matLlanta, matRin, matRinOscuro, matCromo, matDisco });
    if (cfg.izq) {
      wheelMesh.rotation.y = Math.PI;
    }
    pivot.add(wheelMesh);
    root.add(pivot);
    ruedas.push({ pivot, wheelMesh, front: cfg.front });
  }

  const setColorPintura = (hex) => {
    matPintura.color.set(hex);
  };

  const setLucesEncendidas = (encendidas) => {
    matFaroLuz.emissiveIntensity = encendidas ? 1.85 : 0.0;
    matAmbar.emissiveIntensity = encendidas ? 0.85 : 0.05;
    matStopRojo.emissiveIntensity = encendidas ? 1.25 : 0.12;
  };

  const dispose = () => {
    const geos = new Set();
    const mats = new Set();
    root.traverse((obj) => {
      if (obj.isMesh) {
        if (obj.geometry) geos.add(obj.geometry);
        if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
        else if (obj.material) mats.add(obj.material);
      }
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texturaLlanta.dispose();
    texturaPlaca.dispose();
  };

  return {
    root,
    ruedas,
    setColorPintura,
    setLucesEncendidas,
    dispose,
  };
}
