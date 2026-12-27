import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db, isOwnerUser } from "../firebase";
import { NEGOCIO_CUENTAS_ACCESO, NEGOCIOS_PERFILES } from "./negociosConfig";

const NEGOCIO_UID_CACHE_PREFIX = "smart-finance-negocio-uid-v1-";
const memoriaNegocioUids = new Map();

function getEmailNegocio(negocioId) {
  const entry = Object.values(NEGOCIO_CUENTAS_ACCESO).find(
    (c) => c && c.negocioId === negocioId && c.email
  );
  return entry ? entry.email.toLowerCase().trim() : "";
}

function leerUidCacheLocal(negocioId) {
  if (memoriaNegocioUids.has(negocioId)) {
    return memoriaNegocioUids.get(negocioId);
  }
  try {
    const val = localStorage.getItem(`${NEGOCIO_UID_CACHE_PREFIX}${negocioId}`);
    if (val && typeof val === "string" && val.trim()) {
      memoriaNegocioUids.set(negocioId, val.trim());
      return val.trim();
    }
  } catch {}
  return null;
}

function guardarUidCacheLocal(negocioId, uid) {
  if (!negocioId || !uid) return;
  const clean = String(uid).trim();
  if (!clean) return;
  memoriaNegocioUids.set(negocioId, clean);
  try {
    localStorage.setItem(`${NEGOCIO_UID_CACHE_PREFIX}${negocioId}`, clean);
  } catch {}
}

export function sanitizarReservaParaFirestore(reserva = {}) {
  const nowIso = new Date().toISOString();
  const platos = Array.isArray(reserva.platos)
    ? reserva.platos
        .slice(0, 30)
        .filter((p) => p && typeof p.nombre === "string" && p.nombre.trim())
        .map((p, idx) => {
          const precio = Number.isFinite(Number(p.precio)) ? Math.max(0, Math.round(Number(p.precio))) : 0;
          const cantidad = Number.isInteger(Number(p.cantidad)) ? Math.max(1, Math.min(20, Number(p.cantidad))) : 1;
          return {
            id: typeof p.id === "string" ? p.id.slice(0, 60) : `plato-${idx}`,
            nombre: p.nombre.trim().slice(0, 100),
            precio,
            cantidad,
            subtotal: precio * cantidad,
          };
        })
    : [];

  const presupuestoInfo =
    reserva.presupuestoInfo && typeof reserva.presupuestoInfo === "object"
      ? {
          categoria: typeof reserva.presupuestoInfo.categoria === "string" ? reserva.presupuestoInfo.categoria.slice(0, 80) : "",
          monto: Number.isFinite(Number(reserva.presupuestoInfo.monto)) ? Math.max(0, Math.round(Number(reserva.presupuestoInfo.monto))) : 0,
          year: Number.isInteger(Number(reserva.presupuestoInfo.year)) ? Number(reserva.presupuestoInfo.year) : new Date().getFullYear(),
          month: Number.isInteger(Number(reserva.presupuestoInfo.month)) ? Number(reserva.presupuestoInfo.month) : 1,
          quincena: reserva.presupuestoInfo.quincena === "Q2" ? "Q2" : "Q1",
          etiquetaPeriodo:
            typeof reserva.presupuestoInfo.etiquetaPeriodo === "string"
              ? reserva.presupuestoInfo.etiquetaPeriodo.slice(0, 60)
              : "",
        }
      : null;

  const estadoValido = ["Pendiente", "Confirmada", "En mesa", "Completada", "Cancelada"].includes(reserva.estado)
    ? reserva.estado
    : "Pendiente";

  return {
    id: String(reserva.id || `res-${Date.now()}`).slice(0, 80),
    negocioId: String(reserva.negocioId || "el-nido").slice(0, 40),
    negocioNombre: String(reserva.negocioNombre || NEGOCIOS_PERFILES[reserva.negocioId]?.nombre || "El Nido").slice(0, 80),
    clienteUid: String(reserva.clienteUid || "").slice(0, 128),
    clienteNombre: String(reserva.clienteNombre || "Cliente Smart Finance").slice(0, 120),
    clienteEmail: String(reserva.clienteEmail || "").slice(0, 254),
    fecha: String(reserva.fecha || "").slice(0, 20),
    hora: String(reserva.hora || "19:30").slice(0, 10),
    personas: Number.isInteger(Number(reserva.personas)) ? Math.max(1, Math.min(20, Number(reserva.personas))) : 2,
    zona: String(reserva.zona || "Salón principal").slice(0, 60),
    montoEstimado: Number.isFinite(Number(reserva.montoEstimado)) ? Math.max(0, Math.round(Number(reserva.montoEstimado))) : 0,
    platos,
    notas: String(reserva.notas || "").slice(0, 240),
    asignadoPresupuesto: Boolean(reserva.asignadoPresupuesto && presupuestoInfo),
    presupuestoInfo,
    agregadoCalendario: Boolean(reserva.agregadoCalendario),
    estado: estadoValido,
    respuestaNegocio: String(reserva.respuestaNegocio || "").slice(0, 240),
    creadaEn: String(reserva.creadaEn || nowIso).slice(0, 40),
    actualizadaEn: String(reserva.actualizadaEn || reserva.creadaEn || nowIso).slice(0, 40),
  };
}

function elegirReservaMasReciente(a, b) {
  if (!a) return b;
  if (!b) return a;
  const ta = String(a.actualizadaEn || a.creadaEn || "");
  const tb = String(b.actualizadaEn || b.creadaEn || "");
  if (tb > ta) return { ...a, ...b };
  if (ta > tb) return { ...b, ...a };
  // Si empatan en fecha, priorizar la que tenga estado distinto de Pendiente o respuesta
  const bScore = (b.estado && b.estado !== "Pendiente" ? 2 : 0) + (b.respuestaNegocio ? 1 : 0);
  const aScore = (a.estado && a.estado !== "Pendiente" ? 2 : 0) + (a.respuestaNegocio ? 1 : 0);
  return bScore >= aScore ? { ...a, ...b } : { ...b, ...a };
}

export function fusionarListasReservas(listas = [], negocioId = null) {
  const porId = new Map();
  for (const lista of listas) {
    if (!Array.isArray(lista)) continue;
    for (const item of lista) {
      if (!item || !item.id) continue;
      if (negocioId && item.negocioId && item.negocioId !== negocioId) continue;
      const existente = porId.get(item.id);
      porId.set(item.id, elegirReservaMasReciente(existente, item));
    }
  }
  return Array.from(porId.values()).sort((a, b) =>
    String(b.creadaEn || "").localeCompare(String(a.creadaEn || ""))
  );
}

/**
 * Registra el UID de la cuenta del negocio en usuariosRegistrados/{uid}
 * (cumpliendo exactamente validProfileCreate / validProfileUpdate) y opcionalmente en negocios/{negocioId}.
 */
export async function registrarCuentaNegocioEnFirestore(user, negocioId = "el-nido") {
  if (!user?.uid || !user?.email) return null;
  guardarUidCacheLocal(negocioId, user.uid);
  const negocioInfo = NEGOCIOS_PERFILES[negocioId] || NEGOCIOS_PERFILES["el-nido"];
  const displayName = (negocioInfo?.nombre || "El Nido").slice(0, 120);

  try {
    const regRef = doc(db, "usuariosRegistrados", user.uid);
    const snap = await getDoc(regRef);
    if (!snap.exists()) {
      await setDoc(regRef, {
        uid: user.uid,
        email: user.email,
        displayName,
        photoURL: null,
        rol: "usuario",
        lastLogin: serverTimestamp(),
      });
    } else {
      await updateDoc(regRef, {
        email: user.email,
        displayName,
        photoURL: null,
        lastLogin: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn("No se pudo registrar el perfil del negocio en usuariosRegistrados:", err?.code || err?.message);
  }

  try {
    await setDoc(
      doc(db, "negocios", negocioId),
      {
        negocioId,
        nombre: displayName,
        ownerUid: user.uid,
        ownerEmail: user.email.toLowerCase(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Si firestore.rules aún no incluye la colección negocios, se usa users/{bizUid}/...
  }

  return user.uid;
}

/**
 * Resuelve el UID en Firebase Auth del negocio (ej. elnido@negocio.smartfinance.app)
 * para poder escribir/leer directamente en users/{bizUid}/negocioReservas y negocioConfig.
 */
export async function resolverNegocioOwnerUid(negocioId = "el-nido", forceRefresh = false) {
  if (!forceRefresh) {
    const cached = leerUidCacheLocal(negocioId);
    if (cached) return cached;
  }

  // 1. Intentar desde negocios/{negocioId}
  try {
    const negSnap = await getDoc(doc(db, "negocios", negocioId));
    if (negSnap.exists() && negSnap.data()?.ownerUid) {
      const uid = String(negSnap.data().ownerUid).trim();
      if (uid) {
        guardarUidCacheLocal(negocioId, uid);
        return uid;
      }
    }
  } catch {}

  // 2. Buscar en usuariosRegistrados por el correo del negocio (permitido al propietario)
  const targetEmail = getEmailNegocio(negocioId);
  if (targetEmail) {
    try {
      const q = query(
        collection(db, "usuariosRegistrados"),
        where("email", "==", targetEmail),
        limit(1)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const uid = snap.docs[0].id;
        guardarUidCacheLocal(negocioId, uid);
        return uid;
      }
    } catch {}
  }

  return leerUidCacheLocal(negocioId);
}

/**
 * Guarda una reserva en Firestore en todas las rutas accesibles para que llegue
 * en tiempo real al panel del restaurante y también quede respaldada para el cliente.
 */
export async function guardarReservaNegocioEnNube(negocioId, reserva, currentUser) {
  const clean = sanitizarReservaParaFirestore({
    ...reserva,
    negocioId,
    clienteUid: reserva?.clienteUid || currentUser?.uid || "",
    clienteEmail: reserva?.clienteEmail || currentUser?.email || "",
    clienteNombre:
      reserva?.clienteNombre ||
      currentUser?.displayName ||
      currentUser?.email ||
      "Cliente Smart Finance",
  });

  const bizUid = await resolverNegocioOwnerUid(negocioId);
  let synced = false;

  const writes = [];

  if (bizUid) {
    writes.push(
      setDoc(doc(db, "users", bizUid, "negocioReservas", clean.id), clean, { merge: true })
        .then(() => {
          synced = true;
        })
        .catch(() => {})
    );
  }

  writes.push(
    setDoc(doc(db, "negocios", negocioId, "reservas", clean.id), clean, { merge: true })
      .then(() => {
        synced = true;
      })
      .catch(() => {})
  );

  if (currentUser?.uid) {
    const personalRef = isOwnerUser(currentUser)
      ? doc(db, "misReservasNegocios", clean.id)
      : doc(db, "users", currentUser.uid, "misReservasNegocios", clean.id);
    writes.push(
      setDoc(personalRef, clean, { merge: true }).catch(() => {})
    );
  }

  await Promise.all(writes);
  return { ok: synced, bizUid, reserva: clean };
}

/**
 * Sincroniza hacia el buzón del negocio (users/{bizUid}/negocioReservas) cualquier
 * reserva previa guardada en localStorage o en negocios/{negocioId}/reservas que todavía
 * no le haya llegado al negocio (sin sobrescribir cambios hechos por el restaurante).
 */
export async function sincronizarReservasPendientesConNegocio(negocioId, localReservas = [], currentUser = null) {
  if (!currentUser) return [];
  const bizUid = await resolverNegocioOwnerUid(negocioId, true);

  const fuentes = [
    (localReservas || []).filter((r) => r && r.negocioId === negocioId),
  ];

  // Leer reservas del cliente en negocios/{negocioId}/reservas
  try {
    const colRef = collection(db, "negocios", negocioId, "reservas");
    const q = isOwnerUser(currentUser)
      ? query(colRef, limit(100))
      : query(colRef, where("clienteUid", "==", currentUser.uid), limit(100));
    const snap = await getDocs(q);
    fuentes.push(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  } catch {}

  // Leer respaldo personal del cliente
  try {
    const personalCol = isOwnerUser(currentUser)
      ? collection(db, "misReservasNegocios")
      : collection(db, "users", currentUser.uid, "misReservasNegocios");
    const snap = await getDocs(query(personalCol, limit(100)));
    fuentes.push(
      snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((r) => r.negocioId === negocioId)
    );
  } catch {}

  let existentesEnBuzon = new Map();
  if (bizUid) {
    try {
      const buzonSnap = await getDocs(
        query(collection(db, "users", bizUid, "negocioReservas"), limit(150))
      );
      buzonSnap.docs.forEach((d) => {
        existentesEnBuzon.set(d.id, { id: d.id, ...d.data() });
      });
      fuentes.push(Array.from(existentesEnBuzon.values()));
    } catch {}
  }

  const combinadas = fusionarListasReservas(fuentes, negocioId);

  // Subir las que falten en el buzón del negocio
  if (bizUid && combinadas.length > 0) {
    const faltantes = combinadas.filter((r) => !existentesEnBuzon.has(r.id));
    await Promise.all(
      faltantes.slice(0, 30).map((r) => {
        const clean = sanitizarReservaParaFirestore({
          ...r,
          negocioId,
          clienteUid: r.clienteUid || currentUser.uid || "",
          clienteEmail: r.clienteEmail || currentUser.email || "",
          clienteNombre:
            r.clienteNombre || currentUser.displayName || currentUser.email || "Cliente Smart Finance",
        });
        return setDoc(doc(db, "users", bizUid, "negocioReservas", clean.id), clean, {
          merge: true,
        }).catch(() => {});
      })
    );
  }

  return combinadas;
}

/**
 * Elimina una reserva en Firestore (cliente o negocio).
 */
export async function eliminarReservaNegocioEnNube(negocioId, reservaId, currentUser) {
  if (!reservaId) return;
  const bizUid = await resolverNegocioOwnerUid(negocioId);
  const ops = [];
  if (bizUid) {
    ops.push(deleteDoc(doc(db, "users", bizUid, "negocioReservas", reservaId)).catch(() => {}));
  }
  ops.push(deleteDoc(doc(db, "negocios", negocioId, "reservas", reservaId)).catch(() => {}));
  if (currentUser?.uid) {
    const personalRef = isOwnerUser(currentUser)
      ? doc(db, "misReservasNegocios", reservaId)
      : doc(db, "users", currentUser.uid, "misReservasNegocios", reservaId);
    ops.push(deleteDoc(personalRef).catch(() => {}));
  }
  await Promise.all(ops);
}

/**
 * Escucha en tiempo real las reservas que llegan al panel del negocio (PanelNegocio).
 */
export function watchReservasParaNegocio(negocioId, bizUid, onChange) {
  if (!bizUid) return () => {};
  let fromUserInbox = [];
  let fromSharedCol = [];

  const emit = () => {
    onChange(fusionarListasReservas([fromUserInbox, fromSharedCol], negocioId));
  };

  const unsub1 = onSnapshot(
    query(collection(db, "users", bizUid, "negocioReservas"), limit(150)),
    (snap) => {
      fromUserInbox = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    },
    () => {}
  );

  const unsub2 = onSnapshot(
    query(collection(db, "negocios", negocioId, "reservas"), limit(150)),
    (snap) => {
      fromSharedCol = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    },
    () => {
      // Silencioso si firestore.rules aún no incluye la colección compartida negocios
    }
  );

  return () => {
    unsub1();
    unsub2();
  };
}

/**
 * Persiste una reserva (o actualización de estado/mensaje) desde el panel del negocio.
 */
export async function guardarOActualizarReservaDesdeNegocio(negocioId, bizUid, reservaId, patch, baseReserva = null) {
  if (!reservaId) return;
  const nowIso = new Date().toISOString();
  const payload = baseReserva
    ? sanitizarReservaParaFirestore({
        ...baseReserva,
        ...patch,
        id: reservaId,
        negocioId,
        actualizadaEn: nowIso,
      })
    : {
        ...patch,
        actualizadaEn: nowIso,
      };

  const ops = [];
  if (bizUid) {
    ops.push(
      setDoc(doc(db, "users", bizUid, "negocioReservas", reservaId), payload, { merge: true }).catch(() => {})
    );
  }
  ops.push(
    setDoc(doc(db, "negocios", negocioId, "reservas", reservaId), payload, { merge: true }).catch(() => {})
  );
  await Promise.all(ops);
}

/**
 * Escucha en tiempo real el estado actualizado de las reservas del cliente (PerfilNegocio).
 */
export function watchReservasClienteEnNegocio(negocioId, currentUser, onChange) {
  if (!currentUser?.uid) return () => {};
  let active = true;
  const unsubs = [];
  let fromBizInbox = [];
  let fromSharedCol = [];
  let fromPersonal = [];

  const emit = () => {
    if (!active) return;
    const merged = fusionarListasReservas([fromPersonal, fromSharedCol, fromBizInbox], negocioId).filter(
      (r) => !r.clienteUid || r.clienteUid === currentUser.uid
    );
    onChange(merged);
  };

  // Respaldo personal del cliente
  const personalCol = isOwnerUser(currentUser)
    ? collection(db, "misReservasNegocios")
    : collection(db, "users", currentUser.uid, "misReservasNegocios");
  unsubs.push(
    onSnapshot(
      query(personalCol, limit(100)),
      (snap) => {
        fromPersonal = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((r) => r.negocioId === negocioId);
        emit();
      },
      () => {}
    )
  );

  // Colección compartida negocios/{negocioId}/reservas
  const sharedQ = isOwnerUser(currentUser)
    ? query(collection(db, "negocios", negocioId, "reservas"), limit(100))
    : query(
        collection(db, "negocios", negocioId, "reservas"),
        where("clienteUid", "==", currentUser.uid),
        limit(100)
      );
  unsubs.push(
    onSnapshot(
      sharedQ,
      (snap) => {
        fromSharedCol = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        emit();
      },
      () => {}
    )
  );

  // Buzón del negocio (users/{bizUid}/negocioReservas) para ver confirmaciones en tiempo real
  resolverNegocioOwnerUid(negocioId).then((bizUid) => {
    if (!active || !bizUid) return;
    const u = onSnapshot(
      query(collection(db, "users", bizUid, "negocioReservas"), limit(150)),
      (snap) => {
        fromBizInbox = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        emit();
      },
      () => {}
    );
    unsubs.push(u);
  });

  return () => {
    active = false;
    unsubs.forEach((fn) => {
      try {
        fn();
      } catch {}
    });
  };
}

/**
 * Guarda cambios de menú y publicaciones del negocio en Firestore (tiempo real para clientes).
 */
export async function guardarConfigPublicaNegocioEnNube(negocioId, bizUid, { menuOverrides, customPublicaciones }) {
  const payload = {
    negocioId,
    ...(menuOverrides !== undefined ? { menuOverrides } : {}),
    ...(customPublicaciones !== undefined ? { customPublicaciones } : {}),
    updatedAt: serverTimestamp(),
  };
  const ops = [];
  if (bizUid) {
    ops.push(
      setDoc(doc(db, "users", bizUid, "negocioConfig", "publico"), payload, { merge: true }).catch(() => {})
    );
  }
  ops.push(
    setDoc(doc(db, "negocios", negocioId), { ...payload, ...(bizUid ? { ownerUid: bizUid } : {}) }, { merge: true }).catch(() => {})
  );
  await Promise.all(ops);
}

/**
 * Escucha cambios en vivo del menú y publicaciones del negocio (usado tanto por PanelNegocio como PerfilNegocio).
 */
export function watchConfigPublicaNegocio(negocioId, explicitBizUid, onChange) {
  let active = true;
  const unsubs = [];

  const handleData = (data) => {
    if (!active || !data) return;
    onChange({
      menuOverrides: data.menuOverrides || null,
      customPublicaciones: Array.isArray(data.customPublicaciones) ? data.customPublicaciones : null,
    });
  };

  unsubs.push(
    onSnapshot(
      doc(db, "negocios", negocioId),
      (snap) => {
        if (snap.exists()) handleData(snap.data());
      },
      () => {}
    )
  );

  const attachBizConfig = (bizUid) => {
    if (!active || !bizUid) return;
    const u = onSnapshot(
      doc(db, "users", bizUid, "negocioConfig", "publico"),
      (snap) => {
        if (snap.exists()) handleData(snap.data());
      },
      () => {}
    );
    unsubs.push(u);
  };

  if (explicitBizUid) {
    attachBizConfig(explicitBizUid);
  } else {
    resolverNegocioOwnerUid(negocioId).then(attachBizConfig);
  }

  return () => {
    active = false;
    unsubs.forEach((fn) => {
      try {
        fn();
      } catch {}
    });
  };
}
