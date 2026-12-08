import * as THREE from "three";

function crearTexturaPlaca(placaTexto) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#f4f6f8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Franja superior tipo placa vehicular
  ctx.fillStyle = "#1d4ed8";
  ctx.fillRect(0, 0, canvas.width, 40);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 20px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("HONDA CR-V · 2014", canvas.width / 2, 21);

  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 72px 'IBM Plex Mono', monospace";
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

  ctx.fillStyle = "#262930";
  ctx.fillRect(0, 0, 256, 256);

  // Patrón sutil de banda de rodadura
  ctx.fillStyle = "#14161a";
  for (let y = 0; y < 256; y += 16) {
    ctx.fillRect(18, y, 52, 8);
    ctx.fillRect(92, y + 6, 72, 8);
    ctx.fillRect(186, y, 52, 8);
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
  grad.addColorStop(0, "rgba(0, 0, 0, 0.72)");
  grad.addColorStop(0.58, "rgba(0, 0, 0, 0.42)");
  grad.addColorStop(0.85, "rgba(0, 0, 0, 0.12)");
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

function centrarYRotarPerfil(geo, profundidad) {
  geo.translate(0, 0, -profundidad / 2);
  geo.rotateY(-Math.PI / 2);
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
  return centrarYRotarPerfil(geo, grosor);
}

function crearEmblemaHonda(matCromo) {
  const group = new THREE.Group();

  const marcoShape = new THREE.Shape();
  const w = 0.095;
  const h = 0.078;
  const r = 0.018;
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
  const hi = 0.063;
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

function crearRuedaCRV({ matLlanta, matRin, matRinOscuro, matCromo, matDisco, matCaliper }) {
  const wheelGroup = new THREE.Group();

  // Perfil de neumático SUV 225/65 R17 con LatheGeometry
  const rExterior = 0.355;
  const rRin = 0.222;
  const ancho = 0.224;
  const mitad = ancho / 2;

  const puntosNeumatico = [
    new THREE.Vector2(rRin, -mitad * 0.86),
    new THREE.Vector2(rRin + 0.055, -mitad),
    new THREE.Vector2(rExterior - 0.022, -mitad * 0.94),
    new THREE.Vector2(rExterior, -mitad * 0.72),
    new THREE.Vector2(rExterior, mitad * 0.72),
    new THREE.Vector2(rExterior - 0.022, mitad * 0.94),
    new THREE.Vector2(rRin + 0.055, mitad),
    new THREE.Vector2(rRin, mitad * 0.86),
  ];

  const tireGeo = new THREE.LatheGeometry(puntosNeumatico, 40);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, matLlanta);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  wheelGroup.add(tireMesh);

  // Barril interior oscuro del rin
  const barrilGeo = new THREE.CylinderGeometry(rRin + 0.004, rRin + 0.004, ancho * 0.78, 32, 1, true);
  barrilGeo.rotateZ(Math.PI / 2);
  const barrilMesh = new THREE.Mesh(barrilGeo, matRinOscuro);
  wheelGroup.add(barrilMesh);

  // Aro exterior mecanizado del rin
  const aroGeo = new THREE.TorusGeometry(rRin - 0.008, 0.015, 12, 36);
  aroGeo.rotateY(Math.PI / 2);
  const aroLeft = new THREE.Mesh(aroGeo, matRin);
  aroLeft.position.x = mitad * 0.74;
  wheelGroup.add(aroLeft);

  // Tapa central del rin
  const centroGeo = new THREE.CylinderGeometry(0.052, 0.056, 0.04, 24);
  centroGeo.rotateZ(Math.PI / 2);
  const centroMesh = new THREE.Mesh(centroGeo, matRin);
  centroMesh.position.x = mitad * 0.68;
  wheelGroup.add(centroMesh);

  const logoCapGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.044, 20);
  logoCapGeo.rotateZ(Math.PI / 2);
  const logoCap = new THREE.Mesh(logoCapGeo, matCromo);
  logoCap.position.x = mitad * 0.69;
  wheelGroup.add(logoCap);

  // 5 brazos dobles (estilo Honda CR-V EX/EX-L 2014 de 10 rayos en pares)
  const spokeGeo = new THREE.BoxGeometry(0.022, 0.165, 0.017);
  for (let i = 0; i < 5; i++) {
    const baseAngle = (i / 5) * Math.PI * 2;
    for (const offset of [-0.14, 0.14]) {
      const a = baseAngle + offset;
      const spoke = new THREE.Mesh(spokeGeo, matRin);
      const rMid = 0.125;
      spoke.position.set(mitad * 0.72, Math.cos(a) * rMid, Math.sin(a) * rMid);
      spoke.rotation.x = -a;
      wheelGroup.add(spoke);
    }
    // Tuerca cromada
    const lugGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.024, 10);
    lugGeo.rotateZ(Math.PI / 2);
    const lug = new THREE.Mesh(lugGeo, matCromo);
    const lugAngle = baseAngle + Math.PI / 5;
    lug.position.set(mitad * 0.75, Math.cos(lugAngle) * 0.036, Math.sin(lugAngle) * 0.036);
    wheelGroup.add(lug);
  }

  // Disco de freno y mordaza
  const rotorGeo = new THREE.CylinderGeometry(0.155, 0.155, 0.018, 28);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(rotorGeo, matDisco);
  rotor.position.x = 0.015;
  wheelGroup.add(rotor);

  const caliperGeo = new THREE.BoxGeometry(0.042, 0.09, 0.055);
  const caliper = new THREE.Mesh(caliperGeo, matCaliper);
  caliper.position.set(0.02, 0.055, -0.095);
  wheelGroup.add(caliper);

  return wheelGroup;
}

/**
 * Construye el modelo 3D compuesto de una Honda CR-V 2014 (4ta Generación RM).
 * Pivote en el centro-inferior (y = 0 al ras del suelo), mirando hacia +Z.
 */
export function construirModeloCRV2014({ placa = "CR-V 2014", isSoftwareGl = false, maxAnisotropy = 4 } = {}) {
  const root = new THREE.Group();
  root.name = "HondaCRV2014";

  const texturaLlanta = crearTexturaLlanta();
  texturaLlanta.anisotropy = maxAnisotropy;
  const texturaPlaca = crearTexturaPlaca(placa);
  texturaPlaca.anisotropy = maxAnisotropy;

  // Materiales PBR con contraste de rugosidad y metalicidad
  const matPintura = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#f3f5f8"), // White Diamond Pearl
    metalness: 0.16,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.055,
    envMapIntensity: 1.35,
  });

  const matPlasticoNegro = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#1f242c"),
    metalness: 0.05,
    roughness: 0.78,
  });

  const matParrilla = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#13171e"),
    metalness: 0.18,
    roughness: 0.42,
  });

  const matCromo = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#e8edf2"),
    metalness: 0.94,
    roughness: 0.14,
    envMapIntensity: 1.4,
  });

  const matCristal = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#17202b"),
    metalness: 0.12,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: isSoftwareGl ? 0.68 : 0.78,
    envMapIntensity: 1.65,
  });

  const matCristalParabrisas = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#1b2836"),
    metalness: 0.1,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: isSoftwareGl ? 0.55 : 0.62,
    envMapIntensity: 1.65,
  });

  const matInterior = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#292e36"),
    metalness: 0.04,
    roughness: 0.88,
  });

  const matFaroLente = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#e6f0ff"),
    metalness: 0.05,
    roughness: 0.08,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.75,
  });

  const matFaroLuz = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#fffdf5"),
    emissive: new THREE.Color("#fff7dc"),
    emissiveIntensity: 1.8,
    roughness: 0.15,
    metalness: 0.1,
  });

  const matDrlLed = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#e0f2fe"),
    emissive: new THREE.Color("#ffffff"),
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });

  const matStopRojo = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#991b1b"),
    emissive: new THREE.Color("#dc2626"),
    emissiveIntensity: 1.25,
    roughness: 0.2,
    metalness: 0.1,
  });

  const matReversa = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#e2e8f0"),
    roughness: 0.25,
    metalness: 0.1,
  });

  const matLlanta = new THREE.MeshStandardMaterial({
    map: texturaLlanta,
    roughness: 0.86,
    metalness: 0.04,
  });

  const matRin = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#cfd6df"),
    metalness: 0.88,
    roughness: 0.22,
    envMapIntensity: 1.35,
  });

  const matRinOscuro = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#3b424d"),
    metalness: 0.55,
    roughness: 0.45,
  });

  const matDisco = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#94a3b8"),
    metalness: 0.85,
    roughness: 0.34,
  });

  const matCaliper = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#64748b"),
    metalness: 0.65,
    roughness: 0.38,
  });

  const matPlaca = new THREE.MeshStandardMaterial({
    map: texturaPlaca,
    roughness: 0.35,
    metalness: 0.1,
  });

  // 1. Carrocería principal inferior (Honda CR-V 2014 con arcos de rueda esculpidos)
  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(-2.06, 0.30);
  lowerShape.lineTo(-1.70, 0.27);
  lowerShape.absarc(-1.28, 0.355, 0.422, Math.PI, 0, true);
  lowerShape.lineTo(0.92, 0.23);
  lowerShape.absarc(1.34, 0.355, 0.422, Math.PI, 0, true);
  lowerShape.lineTo(2.05, 0.29);
  lowerShape.quadraticCurveTo(2.21, 0.34, 2.22, 0.52);
  lowerShape.quadraticCurveTo(2.22, 0.73, 2.09, 0.85);
  lowerShape.quadraticCurveTo(1.62, 0.99, 0.88, 1.06);
  lowerShape.lineTo(-1.35, 1.12);
  lowerShape.lineTo(-1.92, 1.17);
  lowerShape.quadraticCurveTo(-2.12, 1.06, -2.18, 0.82);
  lowerShape.quadraticCurveTo(-2.22, 0.55, -2.15, 0.36);
  lowerShape.closePath();

  const lowerGeo = centrarYRotarPerfil(
    new THREE.ExtrudeGeometry(lowerShape, {
      depth: 1.64,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.065,
      bevelSegments: 5,
      curveSegments: 28,
    }),
    1.64
  );
  const lowerMesh = new THREE.Mesh(lowerGeo, matPintura);
  lowerMesh.castShadow = true;
  lowerMesh.receiveShadow = true;
  root.add(lowerMesh);

  // 2. Cabina superior ahusada (invernaderos + pilar D ascendente icónico CR-V 2014 + spoiler)
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(0.92, 1.01);
  cabinShape.lineTo(0.28, 1.56);
  cabinShape.quadraticCurveTo(-0.35, 1.64, -1.18, 1.61);
  cabinShape.lineTo(-1.78, 1.56);
  // Alerón trasero integrado del techo
  cabinShape.lineTo(-2.03, 1.54);
  cabinShape.lineTo(-1.96, 1.46);
  cabinShape.lineTo(-2.12, 1.11);
  cabinShape.lineTo(-1.82, 1.01);
  cabinShape.closePath();

  const cabinGeo = centrarYRotarPerfil(
    new THREE.ExtrudeGeometry(cabinShape, {
      depth: 1.34,
      bevelEnabled: true,
      bevelThickness: 0.068,
      bevelSize: 0.05,
      bevelSegments: 4,
      curveSegments: 22,
    }),
    1.34
  );
  const cabinMesh = new THREE.Mesh(cabinGeo, matPintura);
  cabinMesh.castShadow = true;
  cabinMesh.receiveShadow = true;
  root.add(cabinMesh);

  // Silueta oscura interior (asientos, tablero, volante visibles a través del cristal)
  const interiorBlock = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.42, 1.95), matInterior);
  interiorBlock.position.set(0, 1.15, -0.35);
  root.add(interiorBlock);

  const headrestGeo = new THREE.BoxGeometry(0.18, 0.22, 0.11);
  for (const hx of [-0.32, 0.32]) {
    for (const hz of [0.02, -0.78]) {
      const hr = new THREE.Mesh(headrestGeo, matInterior);
      hr.position.set(hx, 1.36, hz);
      root.add(hr);
    }
  }

  // 3. Revestimiento negro inferior (protectores de guardalodos, estribos y defensas)
  const chasisPiso = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 3.65), matPlasticoNegro);
  chasisPiso.position.set(0, 0.24, 0.02);
  root.add(chasisPiso);

  const arcoGeo = crearArcoGuardalodo(0.415, 0.466, 0.065);
  const posicionesArcos = [
    [-0.88, 0.355, 1.34],
    [0.88, 0.355, 1.34],
    [-0.88, 0.355, -1.28],
    [0.88, 0.355, -1.28],
  ];
  for (const [ax, ay, az] of posicionesArcos) {
    const arco = new THREE.Mesh(arcoGeo, matPlasticoNegro);
    arco.position.set(ax, ay, az);
    arco.castShadow = true;
    root.add(arco);
  }

  // Estribos laterales negros entre ejes
  for (const sx of [-0.875, 0.875]) {
    const estribo = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.085, 1.80), matPlasticoNegro);
    estribo.position.set(sx, 0.245, 0.03);
    root.add(estribo);

    const moldura = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.04, 1.64), matPlasticoNegro);
    moldura.position.set(sx + (sx > 0 ? 0.022 : -0.022), 0.38, 0.04);
    root.add(moldura);
  }

  // Defensa inferior delantera negra
  const frenteInferior = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.20, 0.24), matPlasticoNegro);
  frenteInferior.position.set(0, 0.33, 2.18);
  root.add(frenteInferior);

  const defensaTrasera = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.25, 0.26), matPlasticoNegro);
  defensaTrasera.position.set(0, 0.36, -2.17);
  root.add(defensaTrasera);

  // 4. Cristales, pilares negros, techo panorámico y molduras cromadas
  const parabrisasGeo = new THREE.BoxGeometry(1.26, 0.72, 0.025);
  const parabrisas = new THREE.Mesh(parabrisasGeo, matCristalParabrisas);
  parabrisas.position.set(0, 1.30, 0.65);
  parabrisas.rotation.x = -0.84;
  root.add(parabrisas);

  const medallonGeo = new THREE.BoxGeometry(1.20, 0.44, 0.025);
  const medallon = new THREE.Mesh(medallonGeo, matCristal);
  medallon.position.set(0, 1.32, -2.11);
  medallon.rotation.x = 0.22;
  root.add(medallon);

  // Techo solar (Moonroof) + rieles de techo bajos (EX-L)
  const moonroof = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.02, 0.56), matCristal);
  moonroof.position.set(0, 1.678, -0.05);
  root.add(moonroof);

  const railGeo = new THREE.BoxGeometry(0.04, 0.03, 1.75);
  for (const rx of [-0.55, 0.55]) {
    const rail = new THREE.Mesh(railGeo, matPlasticoNegro);
    rail.position.set(rx, 1.668, -0.78);
    root.add(rail);
  }

  // Ventanas laterales con el característico corte ascendente del pilar D de la CR-V 2014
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
      depth: 1.495,
      bevelEnabled: false,
      curveSegments: 16,
    }),
    1.495
  );
  const sideWinMesh = new THREE.Mesh(sideWinGeo, matCristal);
  root.add(sideWinMesh);

  // Pilares B y C negros + borde cromado inferior de ventana
  for (const side of [-1, 1]) {
    const xPilar = side * 0.746;
    const pilarB = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.45, 0.11), matPlasticoNegro);
    pilarB.position.set(xPilar, 1.30, -0.08);
    root.add(pilarB);

    const pilarC = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.42, 0.12), matPlasticoNegro);
    pilarC.position.set(xPilar, 1.32, -0.96);
    pilarC.rotation.x = 0.16;
    root.add(pilarC);

    const trimCromo = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.02, 2.48), matCromo);
    trimCromo.position.set(side * 0.758, 1.09, -0.42);
    trimCromo.rotation.x = -0.025;
    root.add(trimCromo);
  }

  // 5. Parrilla frontal Honda CR-V 2014 (3 barras horizontales cromadas) + emblema H
  const parrillaBack = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.22, 0.09), matParrilla);
  parrillaBack.position.set(0, 0.80, 2.255);
  root.add(parrillaBack);

  for (const gy of [0.74, 0.80, 0.86]) {
    const barW = gy === 0.86 ? 0.96 : gy === 0.80 ? 0.90 : 0.82;
    const barra = new THREE.Mesh(new THREE.BoxGeometry(barW, 0.022, 0.03), matCromo);
    barra.position.set(0, gy, 2.295);
    root.add(barra);
  }

  const emblemaFrontal = crearEmblemaHonda(matCromo);
  emblemaFrontal.position.set(0, 0.81, 2.312);
  root.add(emblemaFrontal);

  // Toma de aire inferior delantera
  const tomaInferior = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.11, 0.05), matParrilla);
  tomaInferior.position.set(0, 0.44, 2.275);
  root.add(tomaInferior);

  // 6. Faros delanteros envolventes + proyectores + tira LED DRL + faros antiniebla
  const lucesDelanteras = [];
  for (const side of [-1, 1]) {
    const faroGroup = new THREE.Group();
    faroGroup.position.set(side * 0.65, 0.835, 2.18);
    faroGroup.rotation.y = side * 0.28;

    const carcasa = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.135, 0.16), matParrilla);
    faroGroup.add(carcasa);

    const proyector = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 18), matFaroLuz);
    proyector.rotation.x = Math.PI / 2;
    proyector.position.set(side * -0.05, 0.01, 0.065);
    faroGroup.add(proyector);
    lucesDelanteras.push(proyector);

    const reflector = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.04, 16), matCromo);
    reflector.rotation.x = Math.PI / 2;
    reflector.position.set(side * 0.06, 0.01, 0.062);
    faroGroup.add(reflector);

    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.016, 0.02), matDrlLed);
    drl.position.set(0, -0.048, 0.075);
    faroGroup.add(drl);
    lucesDelanteras.push(drl);

    const lente = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.145, 0.03), matFaroLente);
    lente.position.set(0, 0, 0.08);
    faroGroup.add(lente);

    root.add(faroGroup);

    // Antiniebla circular inferior
    const fogHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.068, 0.05, 20), matPlasticoNegro);
    fogHousing.rotation.x = Math.PI / 2;
    fogHousing.position.set(side * 0.72, 0.45, 2.255);
    root.add(fogHousing);

    const fogLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.02, 18), matFaroLuz);
    fogLamp.rotation.x = Math.PI / 2;
    fogLamp.position.set(side * 0.72, 0.45, 2.28);
    root.add(fogLamp);
  }

  // 7. Calaveras / Luces traseras verticales en pilar D (sello visual 2014 CR-V)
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
    tail.position.set(side * 0.695, 1.04, -2.14);
    if (side < 0) tail.scale.x = -1;
    tail.rotation.y = side * -0.18;
    root.add(tail);

    const revStrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.10, 0.025), matReversa);
    revStrip.position.set(side * 0.72, 1.14, -2.165);
    root.add(revStrip);

    // Reflector inferior en defensa trasera
    const refBumper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.026, 0.02), matStopRojo);
    refBumper.position.set(side * 0.64, 0.43, -2.302);
    root.add(refBumper);
  }

  // Moldura cromada trasera, emblema trasero, placa y escape
  const molduraTrasera = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.032, 0.03), matCromo);
  molduraTrasera.position.set(0, 0.94, -2.265);
  root.add(molduraTrasera);

  const emblemaTrasero = crearEmblemaHonda(matCromo);
  emblemaTrasero.scale.setScalar(0.75);
  emblemaTrasero.rotation.y = Math.PI;
  emblemaTrasero.position.set(0, 1.01, -2.275);
  root.add(emblemaTrasero);

  const placaMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.145, 0.018), matPlaca);
  placaMesh.position.set(0, 0.77, -2.282);
  placaMesh.rotation.y = Math.PI;
  root.add(placaMesh);

  const escape = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.16, 18), matCromo);
  escape.rotation.x = Math.PI / 2;
  escape.position.set(0.54, 0.24, -2.24);
  root.add(escape);

  // 8. Espejos retrovisores y manijas de puerta cromadas
  for (const side of [-1, 1]) {
    const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.07), matPlasticoNegro);
    mirrorStem.position.set(side * 0.86, 1.07, 0.56);
    root.add(mirrorStem);

    const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.105, 0.095), matPintura);
    mirrorCap.position.set(side * 0.95, 1.11, 0.52);
    mirrorCap.rotation.y = side * -0.18;
    mirrorCap.castShadow = true;
    root.add(mirrorCap);

    // Manijas delanteras y traseras
    for (const hz of [0.06, -0.78]) {
      const manija = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.032, 0.17), matCromo);
      manija.position.set(side * 0.912, 0.93, hz);
      root.add(manija);
    }
  }

  // Antena tipo aleta trasera en techo
  const antena = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.055, 0.14), matPintura);
  antena.position.set(0, 1.66, -1.52);
  antena.rotation.x = -0.35;
  root.add(antena);

  // 9. Las 4 ruedas Honda CR-V 17" apoyadas en y = 0 (centro y = 0.355)
  const ruedas = [];
  const ruedaConfigs = [
    { x: -0.785, z: 1.34, izq: true, front: true },
    { x: 0.785, z: 1.34, izq: false, front: true },
    { x: -0.785, z: -1.28, izq: true, front: false },
    { x: 0.785, z: -1.28, izq: false, front: false },
  ];

  for (const cfg of ruedaConfigs) {
    const pivot = new THREE.Group();
    pivot.position.set(cfg.x, 0.355, cfg.z);
    const wheelMesh = crearRuedaCRV({ matLlanta, matRin, matRinOscuro, matCromo, matDisco, matCaliper });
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
    matFaroLuz.emissiveIntensity = encendidas ? 2.1 : 0.0;
    matDrlLed.emissiveIntensity = encendidas ? 2.4 : 0.15;
    matStopRojo.emissiveIntensity = encendidas ? 1.4 : 0.12;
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
