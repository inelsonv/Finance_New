Warning: truncated output (original token count: 60717)
Total output lines: 6517

import {
  addDoc,
  collection as fsCollection,
  deleteDoc,
  doc as fsDoc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  where,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  runTransaction,
  increment,
  arrayUnion,
  arrayRemove,
  deleteField,
} from "firebase/firestore";
import { ref as fsRef, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { deleteUser, reauthenticateWithPopup, signOut } from "firebase/auth";
import { db, storage, functions, auth, isOwnerUser, OWNER_EMAIL, googleProvider } from "../firebase";
import { calcularDesgloseCuenta, calcularSaldoPendientePrestamo } from "./cuentasSaldo";
import { construirPlanLocalOptimizacion, construirAlertaEstrategicaLocal } from "./optimizacionIndicadores";
import { esCategoriaNoEsencial } from "./noEsenciales";
import { clasificarFecha, rangoFechasQuincenaConfigurado } from "./quincenaConfig";

function buildApiUrl(path) {
  const base = (import.meta?.env?.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");
  return base ? `${base}${path}` : path;
}

let currentExplicitUser = null;
let duoSharedMemberCache = false;

export function setDuoSharedMemberStatus(status) {
  duoSharedMemberCache = Boolean(status);
}

export function isDuoSharedMember(user) {
  if (!user) return false;
  // El propietario nunca es un miembro dúo secundario
  if (isOwnerUser(user)) return false;

  const emailLower = (user.email || "").toLowerCase().trim();

  // Si el usuario tiene seleccionado el plan individual, sus colecciones personales son privadas
  try {
    const planLocal = localStorage.getItem(`smart-finance-plan-${user.uid}`);
    if (planLocal === "individual") return false;
  } catch {}

  // Si no está activo en la caché en memoria, no es miembro compartido
  if (!duoSharedMemberCache) return false;

  try {
    if (localStorage.getItem(`smart-finance-duo-member-${user.uid}`) === "1") return true;
    if (user.email && localStorage.getItem(`smart-finance-duo-email-${emailLower}`) === "1") return true;
  } catch {}
  return false;
}

export function setCurrentDbUser(user) {
  currentExplicitUser = user;
}

export function getCurrentDbUser() {
  return currentExplicitUser || auth.currentUser || null;
}

const COLECCIONES_COMPARTIDAS_DUO = new Set([
  "presupuestos",
  "categoriasGasto",
  "flujo",
  "config",
]);

const COLECCIONES_SISTEMA_GLOBALES = new Set([
  "usuariosRegistrados",
  "duoMembers",
  "duoMembersByEmail",
  "planesConfig",
]);

export function getCol(colName, ...pathSegments) {
  const current = getCurrentDbUser();
  if (COLECCIONES_SISTEMA_GLOBALES.has(colName)) {
    return fsCollection(db, colName, ...pathSegments);
  }
  // Únicamente el propietario original autenticado (iventuramena@gmail.com) lee de colecciones raíz
  if (current && isOwnerUser(current)) {
    return fsCollection(db, colName, ...pathSegments);
  }
  // Si no hay usuario autenticado, NUNCA dirigir a la raíz del propietario
  if (!current) {
    return fsCollection(db, "_unauth", colName, ...pathSegments);
  }
  // Solo en Plan Dúo legítimo y confirmado se comparte el presupuesto
  if (isDuoSharedMember(current) && COLECCIONES_COMPARTIDAS_DUO.has(colName)) {
    return fsCollection(db, colName, ...pathSegments);
  }
  // Toda la información de cualquier usuario independiente vive 100% aislada en users/{uid}/{colName}
  return fsCollection(db, "users", current.uid, colName, ...pathSegments);
}

export function getDocRef(colName, ...pathSegments) {
  const current = getCurrentDbUser();
  if (COLECCIONES_SISTEMA_GLOBALES.has(colName)) {
    return fsDoc(db, colName, ...pathSegments);
  }
  // Únicamente el propietario original autenticado (iventuramena@gmail.com) lee de documentos raíz
  if (current && isOwnerUser(current)) {
    return fsDoc(db, colName, ...pathSegments);
  }
  // Si no hay usuario autenticado, NUNCA dirigir a la raíz del propietario
  if (!current) {
    return fsDoc(db, "_unauth", colName, ...pathSegments);
  }
  // Solo en Plan Dúo legítimo y confirmado se comparte el presupuesto
  if (isDuoSharedMember(current) && COLECCIONES_COMPARTIDAS_DUO.has(colName)) {
    return fsDoc(db, colName, ...pathSegments);
  }
  // Todo documento personal vive 100% aislado en users/{uid}/{colName}/...
  return fsDoc(db, "users", current.uid, colName, ...pathSegments);
}

// Interceptores locales dinámicos para que cualquier llamada en db.js se auto-enrute al usuario actual
const collection = (firestoreInstance, colName, ...pathSegments) => {
  return getCol(colName, ...pathSegments);
};

const doc = (firestoreInstance, colName, ...pathSegments) => {
  return getDocRef(colName, ...pathSegments);
};

const ref = (storageInstance, path) => {
  const current = getCurrentDbUser();
  if (current && isOwnerUser(current)) {
    return fsRef(storageInstance, path);
  }
  if (!current) {
    return fsRef(storageInstance, `_unauth/${path}`);
  }
  return fsRef(storageInstance, `users/${current.uid}/${path}`);
};
import { unidadesRestantesProducto, todayStr } from "./inventario";
import { httpsCallable } from "firebase/functions";

export function watchConnectionStatus(onChange) {
  return onSnapshot(
    collection(db, "productos"),
    { includeMetadataChanges: true },
    (snap) => onChange(!snap.metadata.fromCache),
    () => onChange(false)
  );
}

export function watchProducts(onChange, onError) {
  const q = query(collection(db, "productos"), orderBy("name"));
  return onSnapshot(
    q,
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => onError && onError(err)
  );
}

export function watchList(onChange, onError) {
  return onSnapshot(
    collection(db, "listaCompra"),
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => onError && onError(err)
  );
}

export async function addProduct({ name, category, unit, price, codigoBarras, urlReferencia, proteinaPor100g, imageUrl, tienda }) {
  const docRef = await addDoc(collection(db, "productos"), {
    name,
    category,
    unit: unit || "unidad",
    price: price != null ? Number(price) : 0,
    imageUrl: imageUrl || null,
    updatedAt: serverTimestamp(),
    codigoBarras: codigoBarras || null,
    urlReferencia: urlReferencia || null,
    proteinaPor100g: proteinaPor100g != null ? Number(proteinaPor100g) : null,
    tienda: tienda || null,
  });
  return docRef;
}

export async function setProductImageUrl(id, imageUrl) {
  await updateDoc(doc(db, "productos", id), {
    imageUrl: imageUrl || null,
    updatedAt: serverTimestamp(),
  });
}

export async function uploadProductImage(id, file) {
  const imgRef = ref(storage, `productos/${id}`);
  await uploadBytes(imgRef, file, { contentType: file.type });
  const url = await getDownloadURL(imgRef);
  await updateDoc(doc(db, "productos", id), { imageUrl: url });
  return url;
}

// Sube el archivo .epub de un libro a Firebase Storage y guarda su URL de
// descarga en el registro del libro — así se puede abrir con el lector
// dentro de la misma app.
export async function uploadLibroEpub(id, file) {
  const epubRef = ref(storage, `libros/${id}/libro.epub`);
  await uploadBytes(epubRef, file, { contentType: "application/epub+zip" });
  const url = await getDownloadURL(epubRef);
  await updateDoc(doc(db, "libros", id), { epubUrl: url, epubNombreArchivo: file.name });
  return url;
}

// Sube una portada elegida desde el dispositivo del usuario (en vez de la
// que se encuentra por búsqueda en Open Library).
export async function uploadLibroPortada(id, file) {
  const portadaRef = ref(storage, `libros/${id}/portada`);
  await uploadBytes(portadaRef, file, { contentType: file.type });
  const url = await getDownloadURL(portadaRef);
  await updateDoc(doc(db, "libros", id), { portadaUrl: url });
  return url;
}

export async function eliminarLibroEpub(id) {
  const epubRef = ref(storage, `libros/${id}/libro.epub`);
  try {
    await deleteObject(epubRef);
  } catch (err) {
    // Si el archivo ya no existe en Storage, no bloquea el resto.
  }
  await updateDoc(doc(db, "libros", id), { epubUrl: null, epubNombreArchivo: null });
}

// Extrae nombre, precio e imagen de la página de un producto (ej. de una
// tienda en línea), vía una Cloud Function del lado del servidor — evita el
// problema de CORS que impediría hacerlo directo desde el navegador.
export async function extraerProductoDeUrl(url) {
  const fn = httpsCallable(functions, "extraerProductoDeUrl");
  const res = await fn({ url });
  return res.data;
}

// Busca un producto por nombre en supermercadosrd.com sin que el usuario
// tenga que ir al sitio y copiar la URL él mismo — la Cloud Function la
// encuentra por su cuenta usando búsqueda web, y devuelve el mismo formato
// que extraerProductoDeUrl (incluyendo la URL encontrada, para guardarla
// como referencia).
export async function buscarYExtraerProducto(nombreProducto) {
  const fn = httpsCallable(functions, "buscarYExtraerProducto");
  const res = await fn({ nombreProducto });
  return res.data;
}

// Manda una pregunta al asistente de IA junto con el resumen financiero
// actual y el historial corto para dar contexto de seguimiento. Detecta y extrae
// gastos a registrar (por ejemplo combustible / gasolina) de forma estructurada.
export async function preguntarAsistente(pregunta, resumen, historial, opciones = {}) {
  let errorServidor = null;
  let statusServidor = 0;
  try {
    const resServer = await fetch(buildApiUrl("/api/asistente/preguntar"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pregunta,
        resumen,
        historial,
        categorias: opciones.categorias || [],
        tarjetas: opciones.tarjetas || [],
        prestamos: opciones.prestamos || [],
        cuentas: opciones.cuentas || [],
        ordenesCompra: opciones.ordenesCompra || [],
        products: opciones.products || [],
      }),
    });
    statusServidor = resServer.status;
    if (resServer.ok) {
      const data = await resServer.json();
      return data;
    } else {
      const errJson = await resServer.json().catch(() => null);
      errorServidor = errJson?.error || `Error del servidor (${resServer.status})`;
    }
  } catch (err) {
    errorServidor = err?.message || String(err);
  }

  // Si el backend local respondió explícitamente con un error de Gemini/configuración (ej. 503/500),
  // no enmascararlo. En hosting estático (404 o 405 Method Not Allowed) o fallo de red, intentar Cloud Function.
  if (statusServidor && statusServidor !== 404 && statusServidor !== 405) {
    throw new Error(errorServidor || `Error del asistente (${statusServidor})`);
  }

  // Fallback a Cloud Function cuando /api no está disponible (ej. GitHub Pages / hosting estático)
  try {
    const fn = httpsCallable(functions, "preguntarAsistente");
    const res = await fn({ pregunta, resumen, historial });
    return res.data;
  } catch (errFirebase) {
    console.warn("Fallo en asistente con Firebase:", errFirebase?.message || errFirebase);
    throw new Error(
      errorServidor
        ? `No se pudo consultar al asistente: ${errorServidor}`
        : "No se pudo obtener respuesta del asistente financiero."
    );
  }
}

// Consulta al agente inteligente Gemini para diseñar un plan estratégico que lleve
// un indicador financiero (ej. nivel de endeudamiento al 30%) a su meta óptima.
export async function optimizarIndicadorConGemini({
  indicador = "endeudamiento",
  metaObjetivo = 30,
  contextoFinanciero = {},
  preguntaExtra = "",
} = {}) {
  let payload = null;
  let status = 0;

  try {
    const res = await fetch(buildApiUrl("/api/agente/optimizar-indicador"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        indicador,
        metaObjetivo,
        contextoFinanciero,
        preguntaExtra,
      }),
    });
    status = res.status;
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      payload = await res.json().catch(() => null);
    }
    if (res.ok && payload?.plan) {
      return payload;
    }
    // Si el servidor devolvió un error real de configuración (503 / 400 / 500) y no es ruta estática 404/405:
    if (status && status !== 404 && status !== 405 && payload?.error) {
      // Aun así, si el usuario está en entorno sin Gemini key o con límite temporal, intentar respaldo local inteligente
      if (status === 400) {
        throw new Error(payload.error);
      }
    }
  } catch (err) {
    if (status === 400) throw err;
  }

  // Fallback 1: intentar vía Cloud Function preguntarAsistente si /api no está montado (ej. 404/405)
  try {
    const fn = httpsCallable(functions, "preguntarAsistente");
    const promptJson =
      `Actúa como asesor financiero. Devuelve ÚNICAMENTE un JSON válido sin markdown ni texto adicional con estas claves exactas: ` +
      `{"resumenEjecutivo":string,"estadoDiagnostico":"Optimo"|"En camino"|"Requiere ajuste"|"Critico","metaObjetivoTexto":string,` +
      `"pasosEstrategicos":[{"orden":number,"titulo":string,"detalle":string,"impactoEstimado":string,"prioridad":"Alta"|"Media"}],"palancasRecorte":[{"categoria":string,"recomendacion":string,"ahorroMensualEstimado":number}],` +
      `"escenarios":[{"nombre":string,"descripcion":string,"tiempoEstimado":string,"nuevoIndicadorTexto":string}],"proximoPasoInmediato":string}. ` +
      `Indicador: ${indicador}, Meta: ${metaObjetivo}. Datos reales: ${JSON.stringify(contextoFinanciero)}`;
    const cfRes = await fn({ pregunta: promptJson, resumen: contextoFinanciero, historial: [] });
    const rawTxt = String(cfRes?.data?.respuesta || "").trim();
    const jsonMatch = rawTxt.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsedPlan = JSON.parse(jsonMatch[0]);
      if (parsedPlan?.resumenEjecutivo && Array.isArray(parsedPlan?.pasosEstrategicos)) {
        return {
          indicador,
          metaObjetivo,
          modelo: "asistente-cloud",
          plan: parsedPlan,
        };
      }
    }
  } catch (_) {}

  // Fallback 2: Plan exacto generado con los números reales locales (evita error 405 en hosting estático)
  return {
    indicador,
    metaObjetivo,
    modelo: "motor-estrategico-local",
    plan: construirPlanLocalOptimizacion({ indicador, metaObjetivo, contextoFinanciero }),
  };
}

// Genera alerta y estrategia táctica con Gemini para el Guardián Financiero cuando
// uno o más indicadores salen de su rango óptimo.
export async function generarAlertaEstrategicaConGemini({
  alertas = [],
  contextoFinanciero = {},
  evaluacion = null,
} = {}) {
  try {
    const res = await fetch(buildApiUrl("/api/agente/alerta-estrategica"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ alertas, contextoFinanciero }),
    });
    const contentType = res.headers.get("content-type") || "";
    const payload = contentType.includes("application/json") ? await res.json().catch(() => null) : null;
    if (res.ok && payload?.alerta) {
      return payload;
    }
  } catch (_) {}

  // Fallback vía Cloud Function si está disponible en hosting estático
  try {
    const fn = httpsCallable(functions, "preguntarAsistente");
    const promptAlerta =
      `Eres el Guardián Financiero proactivo. Devuelve ÚNICAMENTE un JSON válido con las claves: ` +
      `{"tituloAlerta":string,"mensajePrincipal":string,"estrategiaGasto":[string],"indicadorPrioritario":"endeudamiento"|"ahorro"|"fondo","metaObjetivo":number}. ` +
      `Alertas detectadas: ${JSON.stringify(alertas)}. Contexto real: ${JSON.stringify(contextoFinanciero)}`;
    const cfRes = await fn({ pregunta: promptAlerta, resumen: contextoFinanciero, historial: [] });
    const rawTxt = String(cfRes?.data?.respuesta || "").trim();
    const jsonMatch = rawTxt.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsedAlerta = JSON.parse(jsonMatch[0]);
      if (parsedAlerta?.mensajePrincipal) {
        return {
          modelo: "asistente-cloud",
          alerta: parsedAlerta,
        };
      }
    }
  } catch (_) {}

  return {
    modelo: "guardian-local",
    alerta: construirAlertaEstrategicaLocal(evaluacion || { alertas, contexto: contextoFinanciero }),
  };
}

// Lee una factura de supermercado mediante IA (Gemini / Anthropic / Cloud Functions).
export async function escanearFactura(imageBase64, mediaType = "image/jpeg") {
  // 1. Intenta vía proxy de servidor (Gemini 3.8 Flash con visión directa)
  let errorServidor = null;
  try {
    const resServer = await fetch("/api/escanear-factura", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64, mediaType }),
    });
    if (resServer.ok) {
      const data = await resServer.json();
      if (data && (Array.isArray(data.items) || data.total)) {
        return data;
      }
    } else {
      const errJson = await resServer.json().catch(() => null);
      errorServidor = errJson?.error || `Error del servidor (${resServer.status})`;
    }
  } catch (err) {
    errorServidor = err?.message || String(err);
  }

  // 2. Fallback a la Cloud Function de Firebase
  try {
    const fn = httpsCallable(functions, "escanearFactura");
    const res = await fn({ imageBase64, mediaType });
    if (res?.data) return res.data;
  } catch (errFirebase) {
    console.warn("Fallo en escaneo con Firebase:", errFirebase?.message || errFirebase);
    throw new Error(
      errorServidor
        ? `No se pudo procesar la factura: ${errorServidor}`
        : "No se pudo procesar la imagen de la factura. Intenta con una foto más nítida o centrada."
    );
  }
}

export function watchAsistenteChats(onChange, onError) {
  const q = query(collection(db, "asistenteChats"), orderBy("actualizadoAt", "desc"));
  return onSnapshot(
    q,
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => onError && onError(err)
  );
}

export function watchAsistenteChat(id, onChange, onError) {
  return onSnapshot(
    doc(db, "asistenteChats", id),
    (snap) => onChange(snap.exists() ? snap.data() : null),
    (err) => onError && onError(err)
  );
}

export async function crearAsistenteChat(titulo = "Nueva conversación", mensajes = []) {
  const ref = await addDoc(collection(db, "asistenteChats"), {
    titulo,
    mensajes: (mensajes || []).slice(-80),
    creadoAt: serverTimestamp(),
    actualizadoAt: serverTimestamp(),
  });
  return ref.id;
}

export async function guardarAsistenteChat(id, titulo, mensajes) {
  await setDoc(
    doc(db, "asistenteChats", id),
    {
      titulo,
      mensajes: (mensajes || []).slice(-80),
      actualizadoAt: serverTimestamp(),
    },
    { merge: true }
  );
}

// Descarga una imagen desde una URL externa y la guarda en Firebase Storage
// (no solo enlaza la URL externa) — así la imagen sigue disponible aunque el
// sitio original la borre o cambie. Puede fallar si el sitio de origen no
// permite descargas desde el navegador (CORS); en ese caso se informa al
// usuario para que la descargue y suba manualmente.
export async function uploadProductImageFromUrl(id, url) {
  // 1. Intenta descargar directo desde el navegador (si el origen permite CORS)
  try {
    const response = await fetch(url, { mode: "cors" });
    if (response.ok) {
      const blob = await response.blob();
      if (blob.type.startsWith("image/")) {
        const imgRef = ref(storage, `productos/${id}`);
        await uploadBytes(imgRef, blob, { contentType: blob.type });
        const downloadUrl = await getDownloadURL(imgRef);
        await updateDoc(doc(db, "productos", id), { imageUrl: downloadUrl });
        return downloadUrl;
      }
    }
  } catch (err) {
    // Falla silenciosa aquí — se cae al proxy de servidor abajo.
  }

  // 2. Intenta vía proxy local del servidor (/api/imagen-proxy) para sortear CORS
  // y subir la imagen al bucket de Firebase Storage con token de descarga válido.
  if (/^https?:\/\//i.test(url)) {
    try {
      const proxyRes = await fetch(`/api/imagen-proxy?url=${encodeURIComponent(url)}`);
      if (proxyRes.ok) {
        const blob = await proxyRes.blob();
        if (blob.type.startsWith("image/")) {
          try {
            const imgRef = ref(storage, `productos/${id}`);
            await uploadBytes(imgRef, blob, { contentType: blob.type });
            const downloadUrl = await getDownloadURL(imgRef);
            await updateDoc(doc(db, "productos", id), { imageUrl: downloadUrl });
            return downloadUrl;
          } catch {
            await setProductImageUrl(id, url);
            return url;
          }
        }
      }
    } catch (err) {
      // Continúa al respaldo de Cloud Function abajo.
    }
  }

  const fn = httpsCallable(functions, "descargarImagenProducto");
  const res = await fn({ productId: id, url });
  return res.data.imageUrl;
}

export async function removeProductImage(id) {
  try {
    await deleteObject(ref(storage, `productos/${id}`));
  } catch (err) {
    // si el archivo ya no existe, seguimos igual
  }
  await updateDoc(doc(db, "productos", id), { imageUrl: null });
}

export async function updateProductPrice(id, price) {
  await updateDoc(doc(db, "productos", id), {
    price,
    updatedAt: serverTimestamp(),
  });
}

export async function batchUpdateBravoPrices(updates = []) {
  if (!Array.isArray(updates) || updates.length === 0) return 0;
  let actualizados = 0;
  const chunkSize = 10;
  for (let i = 0; i < updates.length; i += chunkSize) {
    const chunk = updates.slice(i, i + chunkSize);
    await Promise.all(
      chunk.map(async (item) => {
        if (!item?.id || !Number.isFinite(Number(item.precioNuevo)) || Number(item.precioNuevo) <= 0) return;
        await updateDoc(doc(db, "productos", item.id), {
          price: Number(item.precioNuevo),
          precioBravoAnterior: Number(item.precioAnterior) || 0,
          ultimoPrecioBravoAt: new Date().toISOString(),
          tienda: "Supermercados Bravo",
          updatedAt: serverTimestamp(),
        });
        actualizados++;
      })
    );
  }
  return actualizados;
}

export async function updateProducto(id, fields) {
  await updateDoc(doc(db, "productos", id), fields);
}

export async function registrarDisparoPedidoAutomatico(productId, infoPedido) {
  await updateDoc(doc(db, "productos", productId), {
    ultimoPedidoAutomatico: infoPedido,
  });
}

export async function registrarPedidoFarmacia({ productId, productName, entidadId, entidadName, telefono, cantidad, notas, automatico = false }) {
  const docRef = await addDoc(collection(db, "pedidosFarmacia"), {
    productId,
    productName,
    entidadId: entidadId || null,
    entidadName: entidadName || "Farmacia",
    telefono: telefono || "",
    cantidad: cantidad || 1,
    notas: notas || "",
    automatico: !!automatico,
    estado: "solicitado",
    createdAt: serverTimestamp(),
  });
  return docRef;
}

export async function deleteProduct(id) {
  await deleteDoc(doc(db, "productos", id));
}

export async function addToList(productId) {
  await setDoc(doc(db, "listaCompra", productId), { productId, qty: 1, checked: false }, { merge: true });
}

export async function setListQty(productId, qty) {
  await updateDoc(doc(db, "listaCompra", productId), { qty });
}

export async function setListChecked(productId, checked) {
  await updateDoc(doc(db, "listaCompra", productId), { checked });
}

export async function removeFromList(productId) {
  await deleteDoc(doc(db, "listaCompra", productId));
}

export async function incrementListQty(productId, current, delta) {
  await updateDoc(doc(db, "listaCompra", productId), { qty: Math.max(1, current + delta) });
}

export function watchEntidades(onChange, onError) {
  return onSnapshot(
    collection(db, "entidades"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ docId: d.id, ...d.data() }));
      docs.sort((a, b) => {
        const ta = a.createdAt ? a.createdAt.toMillis() : Infinity;
        const tb = b.createdAt ? b.createdAt.toMillis() : Infinity;
        return ta - tb;
      });
      onChange(docs.map((d, i) => ({ ...d, num: i + 1 })));
    },
    (err) => onError && onError(err)
  );
}

export async function addEntidad({ name, type, address, phone, notes }) {
  const docRef = await addDoc(collection(db, "entidades"), {
    name,
    type,
    address: address || "",
    phone: phone || "",
    notes: notes || "",
    createdAt: serverTimestamp(),
  });
  return docRef;
}

export async function updateEntidad(docId, fields) {
  await updateDoc(doc(db, "entidades", docId), fields);
}

export async function deleteEntidad(docId) {
  await deleteDoc(doc(db, "entidades", docId));
}

export function watchTiposEntidad(onChange, onError) {
  return onSnapshot(
    collection(db, "tiposEntidad"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addTipoEntidad(nombre) {
  await addDoc(collection(db, "tiposEntidad"), { nombre, createdAt: serverTimestamp() });
}

export async function deleteTipoEntidad(id) {
  await deleteDoc(doc(db, "tiposEntidad", id));
}

export function watchMovimientos(onChange, onError) {
  return onSnapshot(
    collection(db, "movimientos"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

async function verificarYPrepararPuntosNoEsencial({ category, amount, date, monedaTarjeta }) {
  const catName = (category || "").trim();
  if (!catName) return { esNoEsencial: false };
  if (["Pago de préstamo", "Pago de tarjeta", "Pago de membresía", "Pago de servicio", "Desembolso de préstamo"].includes(catName)) {
    return { esNoEsencial: false };
  }

  let cats = [];
  let pilares = {};
  try {
    const [catsSnap, metSnap] = await Promise.all([
      getDocs(collection(db, "categoriasGasto")),
      getDoc(doc(db, "config", "metodologiaPresupuesto")),
    ]);
    cats = catsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (metSnap.exists()) pilares = metSnap.data()?.pilares || {};
  } catch (err) {
    console.warn("No se pudieron consultar categorías para validar gasto no esencial:", err);
  }

  if (!esCategoriaNoEsencial(cats, catName, pilares)) {
    return { esNoEsencial: false };
  }

  let montoParaPuntos = Math.max(Number(amount) || 0, 0);
  if (monedaTarjeta === "USD") {
    try {
      const tipoCambioSnap = await getDoc(doc(db, "config", "tipoCambioCache"));
      const tasaUSD = tipoCambioSnap.exists() ? tipoCambioSnap.data()?.rates?.USD : null;
      if (tasaUSD) montoParaPuntos = montoParaPuntos * tasaUSD;
    } catch {}
  }

  const diasCobroSnap = await getDoc(doc(db, "config", "diasCobro")).catch(() => null);
  const diasCobroConfig = diasCobroSnap?.exists() ? diasCobroSnap.data() : null;
  const fechaEfectiva = date || new Date().toISOString().slice(0, 10);
  const q = clasificarFecha(fechaEfectiva, diasCobroConfig);
  const normCat = catName.toLowerCase();

  const [histSnap, movsSnap] = await Promise.all([
    getDocs(query(collection(db, "puntosHistorial"), where("tipo", "in", ["canje", "usoNoEsencial"]))),
    getDocs(query(collection(db, "movimientos"), where("category", "==", catName))),
  ]);

  let cupoCanjeadoTotal = 0;
  for (const d of histSnap.docs) {
    const h = d.data();
    if (!h || h.revertido) continue;
    if ((h.categoria || "").trim().toLowerCase() !== normCat) continue;
    if (Number(h.year) !== q.year || Number(h.month) !== q.month || h.quincena !== q.quincena) continue;
    cupoCanjeadoTotal += Math.abs(Number(h.monto ?? h.puntos) || 0);
  }

  let gastadoPrevio = 0;
  for (const d of movsSnap.docs) {
    const m = d.data();
    if (!m || m.type !== "Gasto" || !m.date) continue;
    const mq = clasificarFecha(m.date, diasCobroConfig);
    if (mq.year !== q.year || mq.month !== q.month || mq.quincena !== q.quincena) continue;
    gastadoPrevio += Number(m.amount) || 0;
  }

  const cupoDisponible = Math.max(cupoCanjeadoTotal - gastadoPrevio, 0);
  const puntosNecesarios = Math.max(Math.round(montoParaPuntos - cupoDisponible), 0);

  if (puntosNecesarios > 0) {
    const puntosSnap = await getDoc(doc(db, "config", "puntos"));
    const puntosDisponibles = Math.max(Math.round(Number(puntosSnap.exists() ? puntosSnap.data().total : 0) || 0), 0);
    if (puntosDisponibles < puntosNecesarios) {
      throw new Error(
        `La categoría "${catName}" es no esencial (Deseo) y exige usar puntos generados. Necesitas ${puntosNecesarios.toLocaleString("es")} pts disponibles (tienes ${puntosDisponibles.toLocaleString("es")} pts). Gana puntos pagando préstamos, tarjetas, gastos fijos o aportando a tus metas de ahorro.`
      );
    }
  }

  return {
    esNoEsencial: true,
    puntosNecesarios,
    cupoUsado: Math.min(montoParaPuntos, cupoDisponible),
    q,
    montoParaPuntos,
  };
}

export async function addMovimiento({
  type,
  category,
  amount,
  description,
  date,
  clasificacion,
  metodoPago,
  entidadId,
  entidadName,
  prestamoId,
  prestamoNumero,
  cuentaId,
  cuentaNombre,
  cuentaOrigenId,
  cuentaOrigenNombre,
  tarjetaId,
  tarjetaNombre,
  monedaTarjeta,
  fechaPagoTarjeta,
  membresiaId,
  membresiaNombre,
  fuenteIngresoId,
  fuenteIngresoNombre,
  contratoId,
  contratoNombre,
  origen,
  origenChecklist,
}) {
  const infoNoEsencial =
    type === "Gasto"
      ? await verificarYPrepararPuntosNoEsencial({ category, amount, date, monedaTarjeta })
      : { esNoEsencial: false, puntosNecesarios: 0 };

  const docRef = await addDoc(collection(db, "movimientos"), {
    type,
    category,
    amount,
    description: description || "",
    date,
    clasificacion: clasificacion || null,
    metodoPago: metodoPago || null,
    entidadId: entidadId || null,
    entidadName: entidadName || "",
    prestamoId: prestamoId || null,
    prestamoNumero: prestamoNumero || "",
    cuentaId: cuentaId || null,
    cuentaNombre: cuentaNombre || "",
    cuentaOrigenId: cuentaOrigenId || null,
    cuentaOrigenNombre: cuentaOrigenNombre || "",
    tarjetaId: tarjetaId || null,
    tarjetaNombre: tarjetaNombre || "",
    monedaTarjeta: monedaTarjeta || null,
    fechaPagoTarjeta: fechaPagoTarjeta || null,
    pagado: type === "Gasto" && metodoPago === "Tarjeta de crédito" ? false : null,
    membresiaId: membresiaId || null,
    membresiaNombre: membresiaNombre || "",
    fuenteIngresoId: fuenteIngresoId || null,
    fuenteIngresoNombre: fuenteIngresoNombre || "",
    contratoId: contratoId || null,
    contratoNombre: contratoNombre || "",
    origenChecklist: origenChecklist || null,
    esNoEsencial: Boolean(infoNoEsencial.esNoEsencial),
    puntosUsados: infoNoEsencial.puntosNecesarios || 0,
    createdAt: serverTimestamp(),
  });

  // Si es gasto no esencial y consumió puntos directos (fuera de un canje previo),
  // descuenta los puntos y libera el cupo en el presupuesto de esa quincena.
  if (infoNoEsencial.esNoEsencial && infoNoEsencial.puntosNecesarios > 0) {
    try {
      const { puntosNecesarios, q, montoParaPuntos } = infoNoEsencial;
      await setDoc(doc(db, "config", "puntos"), { total: increment(-puntosNecesarios) }, { merge: true });
      await addDoc(collection(db, "puntosHistorial"), {
        motivo: `Uso en gasto no esencial: "${category}" (${formatMoneyErr(montoParaPuntos)})`,
        puntos: -puntosNecesarios,
        tipo: "usoNoEsencial",
        movimientoId: docRef.id,
        categoria: category,
        year: q.year,
        month: q.month,
        quincena: q.quincena,
        monto: puntosNecesarios,
        presupuestoAumentado: puntosNecesarios,
        revertido: false,
        fecha: date || new Date().toISOString().slice(0, 10),
        createdAt: serverTimestamp(),
      });
      const presRef = doc(db, "presupuestos", String(q.year));
      const presSnap = await getDoc(presRef);
      const valActual = presSnap.exists() ? Number(presSnap.data()?.[category]?.[String(q.month)]?.[q.quincena] || 0) : 0;
      await setDoc(
        presRef,
        { [category]: { [String(q.month)]: { [q.quincena]: valActual + puntosNecesarios } } },
        { merge: true }
      );
    } catch (err) {
      console.error("No se pudieron descontar los puntos del gasto no esencial:", err);
    }
  }

  // Otorga puntos automáticamente según el tipo de movimiento registrado
  // (cumplir una obligación rígida genera puntos; los deseos/no esenciales no generan puntos).
  const PORCENTAJE_PUNTOS = 0.05;
  let montoNum = 0;
  let puntosGanados = 0;
  try {
    montoNum = Number(amount) || 0;
    let montoParaPuntos = montoNum;
    if ((category === "Pago de tarjeta" || type === "Gasto") && monedaTarjeta === "USD") {
      // Convierte el consumo/pago en USD a su equivalente en pesos usando la misma
      // caché de tipo de cambio que usa la tarjeta de Dólar en Inicio.
      const tipoCambioSnap = await getDoc(doc(db, "config", "tipoCambioCache"));
      const tasaUSD = tipoCambioSnap.exists() ? tipoCambioSnap.data()?.rates?.USD : null;
      if (tasaUSD) montoParaPuntos = montoNum * tasaUSD;
    }
    puntosGanados = Math.round(montoParaPuntos * PORCENTAJE_PUNTOS);
    if (!infoNoEsencial.esNoEsencial) {
      if (category === "Pago de préstamo" && prestamoId && puntosGanados > 0) {
        const etiquetaPago = prestamoNumero ? `Pago de préstamo ${prestamoNumero}` : (description || "Pago de microcrédito");
        await otorgarPuntos(etiquetaPago.trim(), puntosGanados, "prestamo", docRef.id);
      } else if (category === "Pago de tarjeta" && tarjetaId && puntosGanados > 0) {
        await otorgarPuntos(`Pago de tarjeta ${tarjetaNombre || ""}`.trim(), puntosGanados, "tarjeta", docRef.id);
      } else if (type === "Gasto" && puntosGanados > 0) {
        const categoriasPuntosSnap = await getDoc(doc(db, "config", "categoriasPuntos"));
        const categoriasQueGeneranPuntos = categoriasPuntosSnap.exists() ? categoriasPuntosSnap.data().nombres || [] : [];
        if (categoriasQueGeneranPuntos.includes(category)) {
          await otorgarPuntos(`Pago de "${category}"`, puntosGanados, "gastoFijo", docRef.id);
        }
      } else if (cuentaId && montoNum > 0 && puntosGanados > 0) {
        const metasSnap = await getDocs(
          query(collection(db, "metasAhorro"), where("cuentaId", "==", cuentaId), where("estado", "==", "Activa"))
        );
        if (!metasSnap.empty) {
          await otorgarPuntos("Aporte a meta de ahorro", puntosGanados, "metaAhorro", docRef.id);
        }
      }

      if (type !== "Ingreso" && type !== "Desembolso") {
        const puntosRegistro = origen === "rapido" ? 5 : 10;
        await otorgarPuntos("Registraste un movimiento", puntosRegistro, "registro", docRef.id);
      }
    }
  } catch (err) {
    console.error("No se pudieron otorgar puntos:", err);
  }

  // Si este pago es de un préstamo, verifica si con él queda completamente
  // saldado, y en ese caso marca el estado como "Pagado" automáticamente y
  // otorga un bono de puntos por cancelar la deuda. También revisa si el
  // pago se hizo antes de lo que tocaba (adelantado), y en ese caso otorga
  // un bono extra sobre los puntos ya ganados por el pago.
  // Este estado ya no se puede revertir manualmente (ver Prestamos.jsx).
  let prestamoRecienCancelado = null;
  try {
    if (category === "Pago de préstamo" && prestamoId) {
      const prestamoSnap = await getDoc(doc(db, "prestamos", prestamoId));
      if (prestamoSnap.exists()) {
        const p = prestamoSnap.data();
        if (p.estado !== "Pagado") {
          let totalAPagar = 0;
          let meses = 0;
          if (p.frecuenciaCuota === "Personalizado") {
            const sumPers = (p.cuotasPersonalizadas || []).reduce((s, c) => s + (Number(c.monto) || 0), 0);
            totalAPagar = sumPers > 0 ? sumPers : (Number(p.saldoActual ?? p.montoAprobado) || 0);
          } else if (p.frecuenciaCuota === "Fecha límite" || p.esMicrocredito) {
            totalAPagar = Number(p.saldoActual ?? p.montoAprobado) || 0;
          } else {
            meses = p.plazoUnidad === "años" ? (Number(p.plazo) || 0) * 12 : Number(p.plazo) || 0;
            totalAPagar = (Number(p.cuota) || 0) * meses;
          }
          if (totalAPagar > 0) {
            const pagosSnap = await getDocs(query(collection(db, "movimientos"), where("prestamoId", "==", prestamoId)));
            const totalPagado = pagosSnap.docs.reduce((s, d) => s + (Number(d.data().amount) || 0), 0);

            // Bono por adelantar cuota: compara lo pagado ANTES de este pago
            // contra lo que técnicamente tocaba pagar hasta hoy. Si ya
            // estaba al día (o adelantado) antes de este pago, este pago
            // cuenta como adelanto.
            const hoyStr = new Date().toISOString().slice(0, 10);
            let debidoHastaHoy = null;
            if (p.frecuenciaCuota === "Personalizado") {
              debidoHastaHoy = (p.cuotasPersonalizadas || [])
                .filter((c) => c.fecha && c.fecha <= hoyStr)
                .reduce((s, c) => s + (Number(c.monto) || 0), 0);
            } else if (p.fechaInicio) {
              const fechaInicioP = new Date(p.fechaInicio);
              const hoyDate = new Date();
              let mesesTranscurridos =
                (hoyDate.getFullYear() - fechaInicioP.getFullYear()) * 12 + (hoyDate.getMonth() - fechaInicioP.getMonth()) + 1;
              mesesTranscurridos = Math.max(0, Math.min(mesesTranscurridos, meses));
              debidoHastaHoy = (Number(p.cuota) || 0) * mesesTranscurridos;
            }
            const etiquetaPrestamo = p.esMicrocredito || !p.numero
              ? `microcrédito "${p.concepto || p.acreedor || p.entidadName || "Pago único"}"`
              : `préstamo ${p.numero}`;
            const totalPagadoAntes = totalPagado - montoNum;
            if (debidoHastaHoy != null && totalPagadoAntes >= debidoHastaHoy && puntosGanados > 0) {
              const bonoAdelanto = Math.round(puntosGanados * 0.2);
              if (bonoAdelanto > 0) {
                await otorgarPuntos(
                  `Bono por adelantar cuota de ${etiquetaPrestamo}`.trim(),
                  bonoAdelanto,
                  "prestamoAdelanto",
                  docRef.id
                );
              }
            }

            if (totalPagado >= totalAPagar) {
              await updateDoc(doc(db, "prestamos", prestamoId), {
                estado: "Pagado",
                fechaSaldado: date || hoyStr,
              });
              prestamoRecienCancelado = p.numero || p.concepto || p.acreedor || p.entidadName || "Microcrédito";
              const bonoCancelacion = Math.round(totalAPagar * 0.08);
              if (bonoCancelacion > 0) {
                await otorgarPuntos(
                  `¡Cancelaste el ${etiquetaPrestamo}! Bono por deuda saldada`.trim(),
                  bonoCancelacion,
                  "prestamoCancelado",
                  docRef.id
                );
              }
              await abrirCofre(docRef.id, `Cancelaste el ${etiquetaPrestamo}`.trim()).catch((err) =>
                console.error("No se pudo abrir el cofre de recompensa:", err)
              );
            }
          }
        }
      }
    }
  } catch (err) {
    console.error("No se pudo verificar/actualizar el estado del préstamo:", err);
  }

  // Si este pago/compra es de una tarjeta, ajusta el saldo correspondiente
  // (en pesos o en USD según lo que se haya elegido en Movimientos), sin
  // bajar de cero.
  try {
    const esPagoTarjeta = category === "Pago de tarjeta" && tarjetaId;
    const esCompraTarjeta = type === "Gasto" && tarjetaId;
    if (esPagoTarjeta || esCompraTarjeta) {
      const tarjetaSnap = await getDoc(doc(db, "tarjetas", tarjetaId));
      if (tarjetaSnap.exists()) {
        const t = tarjetaSnap.data();
        const esUSD = monedaTarjeta === "USD" && t.tieneMonedaSecundaria;
        const campo = esUSD ? "saldoActualUSD" : "saldoActual";
        const saldoPrevio = Number(t[campo]) || 0;
        const nuevoSaldo = esPagoTarjeta
          ? Math.max(saldoPrevio - (Number(amount) || 0), 0)
          : saldoPrevio + (Number(amount) || 0);
        await updateDoc(doc(db, "tarjetas", tarjetaId), { [campo]: nuevoSaldo });
      }
    }
  } catch (err) {
    console.error("No se pudo actualizar el saldo de la tarjeta:", err);
  }

  docRef.prestamoRecienCancelado = prestamoRecienCancelado;
  docRef.esNoEsencial = Boolean(infoNoEsencial.esNoEsencial);
  docRef.puntosUsados = infoNoEsencial.puntosNecesarios || 0;
  return docRef;
}

export async function otorgarPuntos(motivo, puntos, tipo, movimientoId = null) {
  // Si hay un multiplicador de puntos activo (premio de un cofre) y no ha
  // expirado, se aplica automáticamente a cualquier otorgamiento positivo de
  // puntos — así el jugador no tiene que hacer nada especial para
  // beneficiarse de él.
  let puntosFinales = puntos;
  let multiplicadorAplicado = null;
  if (puntos > 0) {
    try {
      const recompensasSnap = await getDoc(doc(db, "config", "recompensas"));
      const mult = recompensasSnap.exists() ? recompensasSnap.data().multiplicador : null;
      if (mult?.activo && mult.expiraEn && mult.expiraEn > Date.now()) {
        puntosFinales = Math.round(puntos * (mult.factor || 1));
        multiplicadorAplicado = mult.factor;
      }
    } catch (err) {
      // Si falla la consulta del multiplicador, se otorgan los puntos
      // normales sin bloquear el resto del flujo.
    }
  }

  await addDoc(collection(db, "puntosHistorial"), {
    motivo: multiplicadorAplicado ? `${motivo} (x${multiplicadorAplicado} activo)` : motivo,
    puntos: puntosFinales,
    tipo,
    movimientoId: movimientoId || null,
    fecha: new Date().toISOString().slice(0, 10),
    createdAt: serverTimestamp(),
  });
  await setDoc(doc(db, "config", "puntos"), { total: increment(puntosFinales) }, { merge: true });

  // Si los puntos corresponden al pago o cancelación de una deuda (préstamo o tarjeta),
  // dispara la animación de cohete hacia la sección de puntos generados.
  if (["prestamo", "tarjeta", "prestamoCancelado", "prestamoAdelanto"].includes(tipo) && puntosFinales > 0) {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("lanzarCoheteDeuda", {
          detail: { puntos: puntosFinales, mensaje: motivo },
        })
      );
    }
  }
}

const PREMIOS_COFRE = ["puntosExtra", "multiplicador", "protectorRacha", "insignia"];
const INSIGNIAS_POSIBLES = ["Cazador de Deudas", "Libre de Intereses", "Cero Deuda"];

// Abre un cofre de recompensa (premio por cancelar una deuda por completo):
// elige un premio al azar entre 4 tipos, lo aplica, y deja un registro para
// poder mostrar la animación de apertura y notificar. Protegido contra
// abrir dos cofres por el mismo evento (mismo movimientoId).
export async function abrirCofre(movimientoId, contexto) {
  const cofreId = `cofre_${movimientoId}`;
  const ref = doc(db, "cofresGanados", cofreId);
  const snap = await getDoc(ref);
  if (snap.exists()) return null;

  const premio = PREMIOS_COFRE[Math.floor(Math.random() * PREMIOS_COFRE.length)];
  let detalle = {};

  if (premio === "puntosExtra") {
    const monto = 50 + Math.floor(Math.random() * 251); // 50-300
    await otorgarPuntos(`Cofre de recompensa: bono sorpresa (${contexto})`, monto, "cofrePuntos", movimientoId);
    detalle = { monto };
  } else if (premio === "multiplicador") {
    const expiraEn = Date.now() + 48 * 60 * 60 * 1000; // 48 horas
    await setDoc(doc(db, "config", "recompensas"), { multiplicador: { activo: true, factor: 2, expiraEn } }, { merge: true });
    detalle = { factor: 2, expiraEn };
  } else if (premio === "protectorRacha") {
    await setDoc(doc(db, "config", "recompensas"), { protectoresRacha: increment(1) }, { merge: true });
    detalle = { cantidad: 1 };
  } else if (premio === "insignia") {
    const insignia = INSIGNIAS_POSIBLES[Math.floor(Math.random() * INSIGNIAS_POSIBLES.length)];
    await setDoc(doc(db, "config", "recompensas"), { insignias: arrayUnion(insignia) }, { merge: true });
    detalle = { insignia };
  }

  await setDoc(ref, { movimientoId, contexto, premio, detalle, createdAt: serverTimestamp(), visto: false });
  return { premio, detalle };
}

export function watchRecompensas(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "recompensas"),
    (snap) => onChange(snap.exists() ? snap.data() : {}),
    (err) => onError && onError(err)
  );
}

export function watchCofresGanados(onChange, onError) {
  return onSnapshot(
    query(collection(db, "cofresGanados"), orderBy("createdAt", "desc")),
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => onError && onError(err)
  );
}

export async function marcarCofreVisto(cofreId) {
  await updateDoc(doc(db, "cofresGanados", cofreId), { visto: true });
}

// ---- Salud: datos corporales ----
// Guardados en un solo documento (no hay historial por ahora) — se usan
// como variables para calcular recomendaciones, como cuánta agua tomar.
export function watchDatosCorporales(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "datosCorporales"),
    (snap) => onChange(snap.exists() ? snap.data() : null),
    (err) => onError && onError(err)
  );
}

export async function saveDatosCorporales({ peso, estatura, edad, nivelActividad }) {
  await setDoc(
    doc(db, "config", "datosCorporales"),
    { peso: peso ?? null, estatura: estatura ?? null, edad: edad ?? null, nivelActividad: nivelActividad ?? null, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

// Perfil personal — fecha de nacimiento, usada para calcular la edad
// automáticamente en vez de tener que escribirla a mano cada vez.
export function watchPerfilPersonal(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "perfilPersonal"),
    (snap) => onChange(snap.exists() ? snap.data() : null),
    (err) => onError && onError(err)
  );
}

export async function savePerfilPersonal({ fechaNacimiento }) {
  await setDoc(doc(db, "config", "perfilPersonal"), { fechaNacimiento: fechaNacimiento || null, updatedAt: serverTimestamp() }, { merge: true });
}

// ---- Salud: Médicos, Estudios/Controles e Indicadores ----
export function watchSaludMedicos(onChange, onError) {
  return onSnapshot(
    collection(db, "saludMedicos"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addSaludMedico({ nombre, especialidad, centro, telefono, direccion, seguroAceptado, notas }) {
  const nombreTrim = (nombre || "").trim();
  if (!nombreTrim) throw new Error("Ingresa el nombre del médico o centro");
  const docRef = await addDoc(collection(db, "saludMedicos"), {
    nombre: nombreTrim,
    especialidad: especialidad || "Medicina General",
    centro: (centro || "").trim(),
    telefono: (telefono || "").trim(),
    direccion: (direccion || "").trim(),
    seguroAceptado: (seguroAceptado || "").trim(),
    notas: (notas || "").trim(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function updateSaludMedico(id, fields) {
  await updateDoc(doc(db, "saludMedicos", id), {
    ...fields,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteSaludMedico(id) {
  await deleteDoc(doc(db, "saludMedicos", id));
}

export function watchSaludControles(onChange, onError) {
  return onSnapshot(
    collection(db, "saludControles"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => {
        const fa = a.fechaProgramada || a.proximaFecha || a.fechaRealizado || "9999-12-31";
        const fb = b.fechaProgramada || b.proximaFecha || b.fechaRealizado || "9999-12-31";
        return fa.localeCompare(fb);
      });
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addSaludControl(payload) {
  const tituloTrim = (payload.titulo || "").trim();
  if (!tituloTrim) throw new Error("Ingresa el nombre del estudio, control o procedimiento");

  let calendarioEventoId = null;
  const fechaAgenda = payload.fechaProgramada || "";
  if (payload.syncCalendario && fechaAgenda && payload.estado !== "Realizado") {
    try {
      const calRef = await addDoc(collection(db, "calendario"), {
        titulo: tituloTrim,
        tipo: "Cita médica",
        fecha: fechaAgenda,
        hora: payload.hora || "",
        entidadId: null,
        entidadName: payload.medicoNombre || payload.especialidad || "",
        diasAviso: payload.diasAviso ?? 2,
        estado: "Pendiente",
        notas: [payload.area, payload.especialidad, payload.preparacion, payload.notas].filter(Boolean).join(" · "),
        categoriaGasto: payload.categoriaGasto || null,
        montoEstimado: payload.costoEstimado != null && Number(payload.costoEstimado) > 0 ? Number(payload.costoEstimado) : null,
        saludArea: payload.area || "Salud general",
        saludEspecialidad: payload.especialidad || "",
        saludMedicoNombre: payload.medicoNombre || "",
        createdAt: serverTimestamp(),
      });
      calendarioEventoId = calRef.id;
    } catch (err) {
      console.warn("No se pudo sincronizar cita de salud en Calendario:", err);
    }
  }

  const controlRef = await addDoc(collection(db, "saludControles"), {
    titulo: tituloTrim,
    area: payload.area || "Salud general",
    especialidad: payload.especialidad || "Medicina General",
    medicoId: payload.medicoId || null,
    medicoNombre: (payload.medicoNombre || "").trim(),
    centro: (payload.centro || "").trim(),
    estado: payload.estado || (fechaAgenda ? "Agendado" : "Pendiente"),
    prioridad: payload.prioridad || "Preventivo",
    fechaProgramada: fechaAgenda || null,
    hora: payload.hora || "",
    fechaRealizado: payload.fechaRealizado || null,
    frecuenciaMeses: payload.frecuenciaMeses != null ? Number(payload.frecuenciaMeses) : 0,
    proximaFecha: payload.proximaFecha || null,
    preparacion: (payload.preparacion || "").trim(),
    resultadoResumen: (payload.resultadoResumen || "").trim(),
    costoEstimado: payload.costoEstimado != null && payload.costoEstimado !== "" ? Number(payload.costoEstimado) : null,
    categoriaGasto: payload.categoriaGasto || null,
    syncCalendario: Boolean(payload.syncCalendario && fechaAgenda),
    calendarioEventoId,
    notas: (payload.notas || "").trim(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (calendarioEventoId) {
    updateDoc(doc(db, "calendario", calendarioEventoId), { saludControlId: controlRef.id }).catch(() => {});
  }
  return controlRef.id;
}

export async function updateSaludControl(id, fields, previo = null) {
  let calendarioEventoId = fields.calendarioEventoId ?? previo?.calendarioEventoId ?? null;
  const syncCalendario = fields.syncCalendario !== undefined ? fields.syncCalendario : previo?.syncCalendario;
  const fechaAgenda = fields.fechaProgramada !== undefined ? fields.fechaProgramada : previo?.fechaProgramada;
  const estadoFinal = fields.estado !== undefined ? fields.estado : previo?.estado;
  const tituloFinal = fields.titulo !== undefined ? fields.titulo : previo?.titulo;
  const medicoNombreFinal = fields.medicoNombre !== undefined ? fields.medicoNombre : previo?.medicoNombre;
  const especialidadFinal = fields.especialidad !== undefined ? fields.especialidad : previo?.especialidad;
  const horaFinal = fields.hora !== undefined ? fields.hora : previo?.hora;

  if (calendarioEventoId) {
    try {
      if (syncCalendario === false || !fechaAgenda) {
        await deleteDoc(doc(db, "calendario", calendarioEventoId));
        calendarioEventoId = null;
      } else {
        await updateDoc(doc(db, "calendario", calendarioEventoId), {
          titulo: tituloFinal || "Control de salud",
          fecha: fechaAgenda,
          hora: horaFinal || "",
          entidadName: medicoNombreFinal || especialidadFinal || "",
          estado: estadoFinal === "Realizado" ? "Completado" : estadoFinal === "Cancelado" ? "Cancelado" : "Pendiente",
          montoEstimado:
            fields.costoEstimado !== undefined
              ? (fields.costoEstimado != null && Number(fields.costoEstimado) > 0 ? Number(fields.costoEstimado) : null)
              : previo?.costoEstimado ?? null,
          categoriaGasto: fields.categoriaGasto !== undefined ? fields.categoriaGasto : previo?.categoriaGasto ?? null,
        });
      }
    } catch (err) {
      console.warn("Aviso actualizando evento vinculado en Calendario:", err);
    }
  } else if (syncCalendario && fechaAgenda && estadoFinal !== "Realizado") {
    try {
      const calRef = await addDoc(collection(db, "calendario"), {
        titulo: tituloFinal || "Control de salud",
        tipo: "Cita médica",
        fecha: fechaAgenda,
        hora: horaFinal || "",
        entidadId: null,
        entidadName: medicoNombreFinal || especialidadFinal || "",
        diasAviso: fields.diasAviso ?? 2,
        estado: "Pendiente",
        notas: [fields.area ?? previo?.area, especialidadFinal, fields.preparacion ?? previo?.preparacion].filter(Boolean).join(" · "),
        categoriaGasto: fields.categoriaGasto ?? previo?.categoriaGasto ?? null,
        montoEstimado:
          fields.costoEstimado != null && Number(fields.costoEstimado) > 0
            ? Number(fields.costoEstimado)
            : previo?.costoEstimado ?? null,
        saludControlId: id,
        createdAt: serverTimestamp(),
      });
      calendarioEventoId = calRef.id;
    } catch (err) {
      console.warn("No se pudo crear evento vinculado en Calendario:", err);
    }
  }

  await updateDoc(doc(db, "saludControles", id), {
    ...fields,
    calendarioEventoId,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteSaludControl(control) {
  const id = typeof control === "string" ? control : control?.id;
  if (!id) return;
  const calId = typeof control === "object" ? control?.calendarioEventoId : null;
  await deleteDoc(doc(db, "saludControles", id));
  if (calId) {
    await deleteDoc(doc(db, "calendario", calId)).catch(() => {});
  }
}

export function watchSaludIndicadores(onChange, onError) {
  return onSnapshot(
    collection(db, "saludIndicadores"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addSaludIndicador(payload) {
  const nombreTrim = (payload.nombre || "").trim();
  if (!nombreTrim) throw new Error("Ingresa el nombre del indicador");
  const valorNum = Number(payload.valor);
  if (!Number.isFinite(valorNum)) throw new Error("Ingresa un valor numérico válido");
  const valorSecNum =
    payload.valorSecundario !== "" && payload.valorSecundario != null && Number.isFinite(Number(payload.valorSecundario))
      ? Number(payload.valorSecundario)
      : null;

  const docRef = await addDoc(collection(db, "saludIndicadores"), {
    nombre: nombreTrim,
    categoria: payload.categoria || "Analítica sanguínea",
    valor: valorNum,
    valorSecundario: valorSecNum,
    unidad: (payload.unidad || "").trim(),
    rangoMin: payload.rangoMin !== "" && payload.rangoMin != null ? Number(payload.rangoMin) : null,
    rangoMax: payload.rangoMax !== "" && payload.rangoMax != null ? Number(payload.rangoMax) : null,
    rangoSecMin: payload.rangoSecMin !== "" && payload.rangoSecMin != null ? Number(payload.rangoSecMin) : null,
    rangoSecMax: payload.rangoSecMax !== "" && payload.rangoSecMax != null ? Number(payload.rangoSecMax) : null,
    fecha: payload.fecha || todayStr(),
    medicoId: payload.medicoId || null,
    medicoNombre: (payload.medicoNombre || "").trim(),
    controlId: payload.controlId || null,
    notas: (payload.notas || "").trim(),
    createdAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function updateSaludIndicador(id, fields) {
  await updateDoc(doc(db, "saludIndicadores", id), fields);
}

export async function deleteSaludIndicador(id) {
  await deleteDoc(doc(db, "saludIndicadores", id));
}

// ---- Habit Tracker ----
// Hábitos definidos libremente por el usuario (ej. "Buena alimentación",
// "Consumo de agua"), con seguimiento diario y puntos por cumplirlos.
const PUNTOS_POR_HABITO = 5;
const PUNTOS_POR_TAREA = 50;

export function watchHabitos(onChange, onError) {
  return onSnapshot(
    query(collection(db, "habitos"), orderBy("createdAt", "asc")),
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => onError && onError(err)
  );
}

export async function addHabito(nombre, icono, frecuencia, diaRecurrencia = null, categoria = "Salud") {
  const nombreTrim = (nombre || "").trim();
  if (!nombreTrim) throw new Error("Ponle un nombre al hábito");
  await addDoc(collection(db, "habitos"), {
    nombre: nombreTrim,
    icono: icono || "check",
    frecuencia: frecuencia || "Diario",
    diaRecurrencia: diaRecurrencia,
    categoria: categoria || "Salud",
    activo: true,
    createdAt: serverTimestamp(),
  });
}

export async function deleteHabito(id) {
  await deleteDoc(doc(db, "habitos", id));
}

export async function updateHabito(id, fields) {
  await updateDoc(doc(db, "habitos", id), fields);
}

// Guarda el nuevo orden de los hábitos (arrastrar y soltar en la lista).
// habitosEnOrden es un array de IDs en el orden deseado, de arriba a abajo.
export async function reordenarHabitos(habitosEnOrden) {
  await Promise.all(habitosEnOrden.map((id, index) => updateDoc(doc(db, "habitos", id), { orden: index })));
}

const PENALIZACION_RACHA_ROTA = 2;

// Si un hábito rompió una racha de al menos 3 periodos (día/semana/mes,
// según su frecuencia), resta 2 puntos y deja un registro para poder
// noti…30717 tokens truncated…, categoriaGasto, montoEstimado, tipoMantenimiento, activoId, activoNombre, kilometraje }) {
  await addDoc(collection(db, "calendario"), {
    titulo,
    tipo,
    fecha,
    hora: hora || "",
    entidadId: entidadId || null,
    entidadName: entidadName || "",
    diasAviso: diasAviso ?? 1,
    estado: estado || "Pendiente",
    notas: notas || "",
    categoriaGasto: categoriaGasto || null,
    montoEstimado: montoEstimado ?? null,
    tipoMantenimiento: tipoMantenimiento || null,
    activoId: activoId || null,
    activoNombre: activoNombre || null,
    kilometraje: kilometraje ?? null,
    createdAt: serverTimestamp(),
  });
}

export async function updateEvento(id, fields) {
  await updateDoc(doc(db, "calendario", id), fields);
}

export async function updateEventoEstado(id, estado) {
  await updateDoc(doc(db, "calendario", id), { estado });
}

export async function deleteEvento(id) {
  await deleteDoc(doc(db, "calendario", id));
}

export function watchActivos(onChange, onError) {
  return onSnapshot(
    collection(db, "activos"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addActivo({
  nombre,
  tipo,
  marca,
  modelo,
  anio,
  identificador,
  fechaCompra,
  valorCompra,
  proximoMantenimiento,
  estado,
  notas,
}) {
  await addDoc(collection(db, "activos"), {
    nombre,
    tipo,
    marca: marca || "",
    modelo: modelo || "",
    anio: anio ?? null,
    identificador: identificador || "",
    fechaCompra: fechaCompra || null,
    valorCompra: valorCompra ?? null,
    proximoMantenimiento: proximoMantenimiento || null,
    estado: estado || "Activo",
    notas: notas || "",
    createdAt: serverTimestamp(),
  });
}

export async function updateActivo(id, fields) {
  await updateDoc(doc(db, "activos", id), fields);
}

export async function updateActivoEstado(id, estado) {
  await updateDoc(doc(db, "activos", id), { estado });
}

export async function deleteActivo(id) {
  await deleteDoc(doc(db, "activos", id));
}

export function watchMantenimientos(onChange, onError) {
  return onSnapshot(
    collection(db, "mantenimientos"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addMantenimiento({ activoId, activoNombre, fecha, tipo, costo, kilometraje, notas }) {
  await addDoc(collection(db, "mantenimientos"), {
    activoId,
    activoNombre: activoNombre || "",
    fecha,
    tipo,
    costo: costo ?? null,
    kilometraje: kilometraje ?? null,
    notas: notas || "",
    createdAt: serverTimestamp(),
  });
}

export async function deleteMantenimiento(id) {
  await deleteDoc(doc(db, "mantenimientos", id));
}

export function watchMetasAhorro(onChange, onError) {
  return onSnapshot(
    collection(db, "metasAhorro"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addMetaAhorro({
  nombre,
  tipoMeta,
  cuentaId,
  cuentaNombre,
  montoObjetivo,
  porcentaje,
  fechaInicio,
  fechaObjetivo,
  estado,
  notas,
  categoria,
  icono,
  activoId,
}) {
  await addDoc(collection(db, "metasAhorro"), {
    nombre,
    tipoMeta,
    cuentaId: cuentaId || null,
    cuentaNombre: cuentaNombre || "",
    montoObjetivo: montoObjetivo ?? null,
    porcentaje: porcentaje ?? null,
    fechaInicio: fechaInicio || null,
    fechaObjetivo: fechaObjetivo || null,
    estado: estado || "Activa",
    notas: notas || "",
    categoria: categoria || null,
    icono: icono || null,
    activoId: activoId || null,
    createdAt: serverTimestamp(),
  });
}

export async function updateMetaAhorro(id, fields) {
  await updateDoc(doc(db, "metasAhorro", id), fields);
}

export async function updateMetaAhorroEstado(id, estado) {
  await updateDoc(doc(db, "metasAhorro", id), { estado });
}

export async function deleteMetaAhorro(id) {
  await deleteDoc(doc(db, "metasAhorro", id));
}

export function watchSeguros(onChange, onError) {
  return onSnapshot(
    collection(db, "seguros"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addSeguro({
  nombre,
  tipo,
  entidadId,
  entidadName,
  activoId,
  activoNombre,
  numeroPoliza,
  fechaInicio,
  fechaVencimiento,
  primaMonto,
  primaFrecuencia,
  diasAviso,
  estado,
  notas,
  arsNombre,
  planNombre,
  numeroAfiliado,
  nss,
  titularNombre,
  dependientes,
  telefonoAutorizaciones,
  colorPlastico,
}) {
  await addDoc(collection(db, "seguros"), {
    nombre,
    tipo,
    entidadId: entidadId || null,
    entidadName: entidadName || "",
    activoId: activoId || null,
    activoNombre: activoNombre || "",
    numeroPoliza: numeroPoliza || "",
    fechaInicio: fechaInicio || null,
    fechaVencimiento: fechaVencimiento || null,
    primaMonto: primaMonto ?? null,
    primaFrecuencia: primaFrecuencia || "Anual",
    diasAviso: diasAviso ?? 15,
    estado: estado || "Activo",
    notas: notas || "",
    arsNombre: arsNombre || "",
    planNombre: planNombre || "",
    numeroAfiliado: numeroAfiliado || "",
    nss: nss || "",
    titularNombre: titularNombre || "",
    dependientes: dependientes || "",
    telefonoAutorizaciones: telefonoAutorizaciones || "",
    colorPlastico: colorPlastico || "primera-humano",
    createdAt: serverTimestamp(),
  });
}

export async function updateSeguro(id, fields) {
  await updateDoc(doc(db, "seguros", id), fields);
}

export async function updateSeguroEstado(id, estado) {
  await updateDoc(doc(db, "seguros", id), { estado });
}

export async function deleteSeguro(id) {
  await deleteDoc(doc(db, "seguros", id));
}

export function watchRenovaciones(onChange, onError) {
  return onSnapshot(
    collection(db, "renovaciones"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addRenovacion({
  nombre,
  tipo,
  entidadId,
  entidadName,
  activoId,
  activoNombre,
  numeroReferencia,
  fechaInicio,
  fechaVencimiento,
  monto,
  diasAviso,
  estado,
  categoriaGasto,
  notas,
}) {
  await addDoc(collection(db, "renovaciones"), {
    nombre,
    tipo,
    entidadId: entidadId || null,
    entidadName: entidadName || "",
    activoId: activoId || null,
    activoNombre: activoNombre || "",
    numeroReferencia: numeroReferencia || "",
    fechaInicio: fechaInicio || null,
    fechaVencimiento: fechaVencimiento || null,
    monto: monto ?? null,
    diasAviso: diasAviso ?? 15,
    estado: estado || "Activo",
    categoriaGasto: categoriaGasto || null,
    notas: notas || "",
    createdAt: serverTimestamp(),
  });
}

export async function updateRenovacion(id, fields) {
  await updateDoc(doc(db, "renovaciones", id), fields);
}

export async function updateRenovacionEstado(id, estado) {
  await updateDoc(doc(db, "renovaciones", id), { estado });
}

export async function deleteRenovacion(id) {
  await deleteDoc(doc(db, "renovaciones", id));
}

export function watchHistorialCompras(onChange, onError) {
  return onSnapshot(
    collection(db, "historialCompras"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function registrarCompraProducto({ productId, productName, fecha, cantidad }) {
  const docRef = await addDoc(collection(db, "historialCompras"), {
    productId,
    productName: productName || "",
    fecha,
    cantidad: cantidad || 1,
    createdAt: serverTimestamp(),
  });
  return docRef;
}

export async function deleteHistorialCompra(id) {
  await deleteDoc(doc(db, "historialCompras", id));
}

export function watchOrdenesCompra(onChange, onError) {
  return onSnapshot(
    collection(db, "ordenesCompra"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (b.folio || "").localeCompare(a.folio || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

// Genera el siguiente folio (OC00001, OC00002, ...) de forma atómica, usando un
// contador en Firestore para evitar folios repetidos.
async function siguienteFolioOC() {
  const contadorRef = doc(db, "config", "contadorOC");
  const nuevoNumero = await runTransaction(db, async (tx) => {
    const snap = await tx.get(contadorRef);
    const actual = snap.exists() ? snap.data().ultimo || 0 : 0;
    const siguiente = actual + 1;
    tx.set(contadorRef, { ultimo: siguiente });
    return siguiente;
  });
  return `OC${String(nuevoNumero).padStart(5, "0")}`;
}

export async function addOrdenCompra({ items, proveedorId, proveedorNombre, notas, categoriaGasto, fechaPlaneada }) {
  const folio = await siguienteFolioOC();
  const docRef = await addDoc(collection(db, "ordenesCompra"), {
    folio,
    fecha: new Date().toISOString().slice(0, 10),
    estado: "Borrador",
    modalidad: null,
    proveedorId: proveedorId || null,
    proveedorNombre: proveedorNombre || "",
    items: items || [],
    notas: notas || "",
    categoriaGasto: categoriaGasto || null,
    fechaPlaneada: fechaPlaneada || null,
    createdAt: serverTimestamp(),
  });
  return { id: docRef.id, folio };
}

// Agrega (o incrementa la cantidad de) un producto en la orden de compra que esté
// en Borrador. Si no existe ninguna en borrador, crea una nueva automáticamente.
// Así, "agregar a la lista" desde Catálogo alimenta directo la orden de compra.
export async function agregarItemABorrador(ordenBorrador, { productId, productName, precioUnitario }) {
  if (!ordenBorrador) {
    const { id } = await addOrdenCompra({
      items: [{ productId, productName, cantidad: 1, precioUnitario: precioUnitario ?? null }],
    });
    return id;
  }
  const items = ordenBorrador.items || [];
  const idx = items.findIndex((it) => it.productId === productId);
  let nuevosItems;
  if (idx >= 0) {
    nuevosItems = items.map((it, i) => (i === idx ? { ...it, cantidad: (Number(it.cantidad) || 0) + 1 } : it));
  } else {
    nuevosItems = [...items, { productId, productName, cantidad: 1, precioUnitario: precioUnitario ?? null }];
  }
  await updateOrdenCompra(ordenBorrador.id, { items: nuevosItems });
  return ordenBorrador.id;
}

export async function agregarItemsABorrador(ordenBorrador, productos) {
  const nuevosProductos = (productos || []).map((producto) => ({
    productId: producto.productId,
    productName: producto.productName || "",
    cantidad: Number(producto.cantidad) || 1,
    precioUnitario: producto.precioUnitario ?? null,
  }));
  if (!nuevosProductos.length) return null;
  if (!ordenBorrador) {
    const { id } = await addOrdenCompra({ items: nuevosProductos });
    return id;
  }

  const items = [...(ordenBorrador.items || [])];
  for (const nuevo of nuevosProductos) {
    const indice = items.findIndex((item) => item.productId === nuevo.productId);
    if (indice >= 0) {
      items[indice] = { ...items[indice], cantidad: (Number(items[indice].cantidad) || 0) + nuevo.cantidad };
    } else {
      items.push(nuevo);
    }
  }
  await updateOrdenCompra(ordenBorrador.id, { items });
  return ordenBorrador.id;
}

export async function updateOrdenCompra(id, fields) {
  await updateDoc(doc(db, "ordenesCompra", id), fields);
}

export async function deleteOrdenCompra(id) {
  await deleteDoc(doc(db, "ordenesCompra", id));
}

export function watchVacaciones(onChange, onError) {
  return onSnapshot(
    collection(db, "vacaciones"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (a.fechaInicio || "").localeCompare(b.fechaInicio || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addVacacion({
  destino,
  fuenteIngresoId,
  fuenteIngresoName,
  fechaInicio,
  fechaFin,
  diasUtilizados,
  presupuestoEstimado,
  categoriaGasto,
  estado,
  notas,
}) {
  await addDoc(collection(db, "vacaciones"), {
    destino,
    fuenteIngresoId: fuenteIngresoId || null,
    fuenteIngresoName: fuenteIngresoName || "",
    fechaInicio,
    fechaFin,
    diasUtilizados: diasUtilizados ?? 0,
    presupuestoEstimado: presupuestoEstimado ?? null,
    categoriaGasto: categoriaGasto || null,
    estado: estado || "Planificada",
    notas: notas || "",
    createdAt: serverTimestamp(),
  });
}

export async function updateVacacion(id, fields) {
  await updateDoc(doc(db, "vacaciones", id), fields);
}

export async function deleteVacacion(id) {
  await deleteDoc(doc(db, "vacaciones", id));
}

// Configuración e historial de reportes de pagos de quincena enviados por correo
export function watchReportesQuincenaConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "reportesQuincenaEmail"),
    (snap) => onChange(snap.exists() ? snap.data() : {
      email: "iventuramena@gmail.com",
      activoDiasCobro: true,
      ultimoEnvio: null,
    }),
    (err) => onError && onError(err)
  );
}

export async function saveReportesQuincenaConfig(data) {
  await setDoc(doc(db, "config", "reportesQuincenaEmail"), data, { merge: true });
}

export async function registrarEnvioReporteEmail(registro) {
  await setDoc(
    doc(db, "config", "reportesQuincenaEmail"),
    {
      ultimoEnvio: {
        ...registro,
        timestamp: Date.now(),
      },
    },
    { merge: true }
  );
}



// ==========================================
// Soporte Multi-Usuario & Onboarding
// ==========================================
export async function inicializarEspacioUsuarioNuevo(user) {
  if (!user || !user.uid) return;
  setCurrentDbUser(user);

  const uid = user.uid;
  const emailLower = (user.email || "").toLowerCase().trim();
  const perfilPublicoRef = fsDoc(db, "usuariosRegistrados", uid);

  // Registrar / actualizar usuario en el directorio
  try {
    const isOwner = isOwnerUser(user);
    const updateData = {
      uid,
      email: user.email || "",
      displayName: user.displayName || user.email?.split("@")[0] || "Usuario",
      photoURL: user.photoURL || null,
      rol: isOwner ? "propietario" : "usuario",
      lastLogin: serverTimestamp(),
    };

    // Para inelsonv@bellon.com.do o usuarios con plan individual, asegurar que su cuenta sea individual
    if (emailLower === "inelsonv@bellon.com.do") {
      updateData.planId = "individual";
      updateData.planNombre = "Plan Individual";
      updateData.rolPlan = "individual";
    }

    await setDoc(perfilPublicoRef, updateData, { merge: true });
  } catch (err) {
    console.warn("No se pudo actualizar registro de usuario:", err);
  }

  // Si es el propietario original, sus datos residen en las colecciones raíz existentes
  if (isOwnerUser(user)) {
    return;
  }

  // Para usuarios con plan individual, sus cuentas y movimientos personales permanecen en su espacio privado
  if (emailLower === "inelsonv@bellon.com.do") {
    setDuoSharedMemberStatus(false);
    try {
      localStorage.setItem(`smart-finance-plan-${uid}`, "individual");
    } catch (e) {}
  }

  // Para usuarios individuales, inicializar o completar sus colecciones privadas
  try {
    const initDocRef = fsDoc(db, "users", uid, "config", "inicializado");
    const initSnap = await getDoc(initDocRef);

    // 1. Categorías de gasto predeterminadas (crear si no tiene)
    const catSnap = await getDocs(fsCollection(db, "users", uid, "categoriasGasto")).catch(() => ({ empty: true }));
    if (catSnap.empty) {
      const categoriasBase = [
        { nombre: "Alimentación y Supermercado", clasificacion: "Necesario", metodoPagoDefault: "Efectivo" },
        { nombre: "Vivienda y Servicios", clasificacion: "Necesario", metodoPagoDefault: "Transferencia" },
        { nombre: "Transporte y Combustible", clasificacion: "Necesario", metodoPagoDefault: "Efectivo" },
        { nombre: "Salud y Medicamentos", clasificacion: "Necesario", metodoPagoDefault: "Efectivo" },
        { nombre: "Educación y Capacitación", clasificacion: "Necesario", metodoPagoDefault: "Transferencia" },
        { nombre: "Entretenimiento y Ocio", clasificacion: "Deseo", metodoPagoDefault: "Efectivo", soloAsignablePorPuntos: true, esNoEsencial: true },
        { nombre: "Ropa y Cuidado Personal", clasificacion: "Deseo", metodoPagoDefault: "Efectivo", soloAsignablePorPuntos: true, esNoEsencial: true },
        { nombre: "Otros Gastos", clasificacion: "Otros", metodoPagoDefault: "Efectivo" },
      ];
      for (const cat of categoriasBase) {
        await addDoc(fsCollection(db, "users", uid, "categoriasGasto"), {
          ...cat,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
    }

    // 2. Fuentes de ingreso predeterminadas
    const fuentesSnap = await getDocs(fsCollection(db, "users", uid, "fuentesIngreso")).catch(() => ({ empty: true }));
    if (fuentesSnap.empty) {
      const fuentesBase = [
        { nombre: "Sueldo / Salario Principal", tipo: "Fijo", periodicidad: "Quincenal", monto: 0 },
        { nombre: "Ingresos Extras / Proyectos", tipo: "Variable", periodicidad: "Mensual", monto: 0 },
      ];
      for (const fuente of fuentesBase) {
        await addDoc(fsCollection(db, "users", uid, "fuentesIngreso"), {
          ...fuente,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
    }

    // 3. Cuentas de dinero base
    const cuentasSnap = await getDocs(fsCollection(db, "users", uid, "cuentas")).catch(() => ({ empty: true }));
    if (cuentasSnap.empty) {
      await addDoc(fsCollection(db, "users", uid, "cuentas"), {
        nombre: "Efectivo",
        tipo: "Efectivo",
        saldoActual: 0,
        moneda: "DOP",
        color: "#10b981",
        estado: "Activa",
        createdAt: serverTimestamp(),
      }).catch(() => {});
      await addDoc(fsCollection(db, "users", uid, "cuentas"), {
        nombre: "Cuenta Banco Principal",
        tipo: "Banco",
        saldoActual: 0,
        moneda: "DOP",
        color: "#3b82f6",
        estado: "Activa",
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }

    // 4. Bono de bienvenida en Puntos Smart Finance
    if (!initSnap.exists()) {
      await setDoc(fsDoc(db, "users", uid, "config", "puntos"), { total: 100 }, { merge: true }).catch(() => {});
      await addDoc(fsCollection(db, "users", uid, "puntosHistorial"), {
        concepto: "Bono de bienvenida Smart Finance 🎉",
        puntos: 100,
        tipo: "positivo",
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }

    // 5. Configuración de días de cobro por defecto (quincenas 15 y 30)
    await setDoc(fsDoc(db, "users", uid, "config", "diasCobro"), { dias: [15, 30] }, { merge: true }).catch(() => {});

    // 6. Perfil de configuración personal
    await setDoc(
      fsDoc(db, "users", uid, "config", "perfilPersonal"),
      {
        nombre: user.displayName || user.email?.split("@")[0] || "Mi Usuario",
        email: user.email,
        fechaRegistro: serverTimestamp(),
      },
      { merge: true }
    ).catch(() => {});

    // 7. Presupuesto limpio inicial para el año actual
    const currentYear = String(new Date().getFullYear());
    await setDoc(fsDoc(db, "users", uid, "presupuestos", currentYear), {}, { merge: true }).catch(() => {});

    // 8. Configuración de plan individual propio
    await setDoc(
      fsDoc(db, "users", uid, "config", "suscripcion"),
      {
        planId: "individual",
        planNombre: "Plan Individual",
        titularEmail: user.email,
        titularUid: uid,
        maxUsuarios: 1,
        estado: "activo",
      },
      { merge: true }
    ).catch(() => {});

    // Marcar como inicializado
    await setDoc(initDocRef, {
      version: 2,
      fechaInicializacion: serverTimestamp(),
    }).catch(() => {});
  } catch (err) {
    console.error("Error creando datos iniciales para el nuevo usuario:", err);
  }
}

export function watchUsuariosRegistrados(onChange, onError) {
  const q = query(fsCollection(db, "usuariosRegistrados"), orderBy("lastLogin", "desc"));
  return onSnapshot(
    q,
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => onError && onError(err)
  );
}

export async function saveUserThemePreference(uid, theme) {
  if (!uid || !theme) return;
  try {
    const userRef = fsDoc(db, "usuariosRegistrados", uid);
    await setDoc(userRef, { preferredTheme: theme, themeUpdatedAt: serverTimestamp() }, { merge: true });
  } catch (err) {
    console.warn("No se pudo guardar la preferencia de tema en Firestore:", err);
  }
}

export async function getUserThemePreference(uid) {
  if (!uid) return null;
  try {
    const userRef = fsDoc(db, "usuariosRegistrados", uid);
    const snap = await getDoc(userRef);
    if (snap.exists() && snap.data()?.preferredTheme) {
      return snap.data().preferredTheme;
    }
  } catch (err) {
    console.warn("No se pudo obtener la preferencia de tema de Firestore:", err);
  }
  return null;
}

// ==========================================
// Planes de Suscripción & Plan Dúo (Parejas)
// ==========================================

export const PLANES_DISPONIBLES = [
  {
    id: "individual",
    nombre: "Plan Individual",
    badge: "👤 Individual",
    precio: "Gratuito",
    precioNumero: 0,
    periodo: "de por vida",
    descripcion: "Para una sola persona que gestiona sus finanzas de manera independiente.",
    maxUsuarios: 1,
    color: "var(--ink-soft)",
    bg: "var(--paper)",
    border: "var(--line)",
    caracteristicas: [
      "1 usuario independiente",
      "Espacio financiero privado y aislado",
      "Registro ilimitado de movimientos y cuentas",
      "Presupuesto quincenal y mensual",
      "Metas de ahorro personales",
    ],
  },
  {
    id: "duo",
    nombre: "Plan Dúo",
    badge: "👫 Plan Dúo (Parejas)",
    destacado: true,
    precio: "RD$ 499",
    precioNumero: 499,
    periodo: "/ mes (Modo Prueba Activo)",
    descripcion: "Diseñado para ti y tu pareja. Ambos registran gastos, ven cuentas y administran presupuestos juntos en tiempo real.",
    maxUsuarios: 2,
    color: "#8b5cf6",
    bg: "rgba(139, 92, 246, 0.08)",
    border: "#8b5cf6",
    caracteristicas: [
      "2 cuentas vinculadas (Tú + Tu Pareja)",
      "Finanzas conjuntas compartidas en tiempo real",
      "Presupuesto del hogar sincronizado",
      "Registro colaborativo de gastos y compras",
      "Metas de ahorro en pareja",
      "Etiqueta de autor en cada movimiento",
      "100% sincronizado en móvil y escritorio",
    ],
  },
  {
    id: "familiar",
    nombre: "Plan Familiar",
    badge: "👨‍👩‍👧‍👦 Plan Familiar",
    precio: "RD$ 899",
    precioNumero: 899,
    periodo: "/ mes",
    descripcion: "Para hogares y familias que desean controlar gastos colectivos con múltiples miembros.",
    maxUsuarios: 5,
    color: "#0ea5e9",
    bg: "rgba(14, 165, 233, 0.08)",
    border: "#0ea5e9",
    caracteristicas: [
      "Hasta 5 cuentas familiares",
      "Control y visibilidad de finanzas del hogar",
      "Presupuestos colaborativos de la casa",
      "Metas de ahorro familiares conjuntas",
      "Historial de compras y gastos unificado",
    ],
  },
];

export function watchPlanSuscripcion(arg1, arg2, arg3) {
  let user = null;
  let onChange = null;
  let onError = null;

  if (typeof arg1 === "function") {
    onChange = arg1;
    onError = arg2;
    user = getCurrentDbUser();
  } else {
    user = arg1 || getCurrentDbUser();
    onChange = arg2;
    onError = arg3;
  }

  // 1. Propietario original (iventuramena@gmail.com): su plan vive en planesConfig/suscripcion
  if (!user || isOwnerUser(user)) {
    const planRef = fsDoc(db, "planesConfig", "suscripcion");
    return onSnapshot(
      planRef,
      (snap) => {
        if (snap.exists()) {
          onChange && onChange({ id: snap.id, ...snap.data() });
        } else {
          onChange && onChange({
            id: "suscripcion",
            planId: "individual",
            planNombre: "Plan Individual",
            titularEmail: OWNER_EMAIL,
            maxUsuarios: 1,
            miembros: [
              {
                email: OWNER_EMAIL,
                nombre: "Titular",
                rol: "titular",
                estado: "activo",
              },
            ],
          });
        }
      },
      (err) => onError && onError(err)
    );
  }

  // 2. Usuario independiente / secundario (ej. inelsonv@bellon.com.do):
  // Observa su propio perfil en usuariosRegistrados
  const userRegRef = fsDoc(db, "usuariosRegistrados", user.uid);
  return onSnapshot(
    userRegRef,
    (snap) => {
      const regData = snap.exists() ? snap.data() : {};
      const planId = regData.planId || "individual";

      // Si seleccionó o tiene el plan individual (gratuito)
      if (planId === "individual" || !regData.planDuoCon) {
        setDuoSharedMemberStatus(false);
        try {
          localStorage.removeItem(`smart-finance-duo-member-${user.uid}`);
          if (user.email) {
            localStorage.removeItem(`smart-finance-duo-email-${user.email.toLowerCase().trim()}`);
          }
          localStorage.setItem(`smart-finance-plan-${user.uid}`, "individual");
        } catch (e) {}

        onChange && onChange({
          id: user.uid,
          planId: "individual",
          planNombre: "Plan Individual",
          titularEmail: user.email,
          maxUsuarios: 1,
          miembros: [
            {
              email: user.email,
              nombre: user.displayName || user.email?.split("@")[0] || "Usuario",
              rol: "titular",
              estado: "activo",
            },
          ],
        });
        return;
      }

      // Si está en plan duo con un titular activo
      if (planId === "duo" && regData.planDuoCon) {
        onChange && onChange({
          id: user.uid,
          planId: "duo",
          planNombre: "Plan Dúo",
          titularEmail: regData.planDuoCon,
          rolPlan: regData.rolPlan || "pareja",
          maxUsuarios: 2,
        });
        return;
      }

      onChange && onChange({
        id: user.uid,
        planId: "individual",
        planNombre: "Plan Individual",
        titularEmail: user.email,
        maxUsuarios: 1,
        miembros: [
          {
            email: user.email,
            nombre: user.displayName || user.email?.split("@")[0] || "Usuario",
            rol: "titular",
            estado: "activo",
          },
        ],
      });
    },
    (err) => onError && onError(err)
  );
}

export async function cambiarPlanSuscripcion({ planId, user }) {
  if (!planId) return;
  const planInfo = PLANES_DISPONIBLES.find((p) => p.id === planId) || PLANES_DISPONIBLES[0];
  const currentUser = user || getCurrentDbUser();
  if (!currentUser) return;

  const emailLower = (currentUser.email || "").toLowerCase().trim();
  const uid = currentUser.uid;

  // CASO: Selecciona Plan Individual (gratuito) -> Desvinculación y aislamiento total
  if (planId === "individual") {
    // 1. Apagar flag Duo en memoria y storage
    setDuoSharedMemberStatus(false);
    try {
      localStorage.removeItem(`smart-finance-duo-member-${uid}`);
      if (emailLower) localStorage.removeItem(`smart-finance-duo-email-${emailLower}`);
      localStorage.removeItem(`smart-finance-duo-titular-${uid}`);
      localStorage.setItem(`smart-finance-plan-${uid}`, "individual");
    } catch (e) {}

    // 2. Eliminar registros en duoMembers y duoMembersByEmail
    if (emailLower) {
      await deleteDoc(fsDoc(db, "duoMembersByEmail", emailLower)).catch(() => {});
    }
    if (uid) {
      await deleteDoc(fsDoc(db, "duoMembers", uid)).catch(() => {});
    }

    // 3. Actualizar registro en usuariosRegistrados
    if (uid) {
      await setDoc(
        fsDoc(db, "usuariosRegistrados", uid),
        {
          planId: "individual",
          planNombre: "Plan Individual",
          rolPlan: "individual",
          planDuoCon: deleteField(),
          actualizadoEn: serverTimestamp(),
        },
        { merge: true }
      ).catch(() => {});

      // 4. Guardar en users/{uid}/config/suscripcion
      await setDoc(
        fsDoc(db, "users", uid, "config", "suscripcion"),
        {
          planId: "individual",
          planNombre: "Plan Individual",
          titularEmail: currentUser.email,
          titularUid: uid,
          maxUsuarios: 1,
          estado: "activo",
          actualizadoEn: serverTimestamp(),
        },
        { merge: true }
      ).catch(() => {});
    }

    // 5. Si estaba en planesConfig/suscripcion.miembros, removerlo
    try {
      const planRef = fsDoc(db, "planesConfig", "suscripcion");
      const snap = await getDoc(planRef);
      if (snap.exists()) {
        const pData = snap.data();
        if (Array.isArray(pData.miembros) && pData.miembros.some((m) => m.email?.toLowerCase().trim() === emailLower)) {
          const nuevos = pData.miembros.filter((m) => m.email?.toLowerCase().trim() !== emailLower);
          await updateDoc(planRef, { miembros: nuevos, actualizadoEn: serverTimestamp() }).catch(() => {});
        }
      }
    } catch (e) {}

    // 6. Si es el propietario original:
    if (isOwnerUser(currentUser)) {
      try {
        const planRef = fsDoc(db, "planesConfig", "suscripcion");
        const snap = await getDoc(planRef);
        const dataActual = snap.exists() ? snap.data() : {};
        const pareja = Array.isArray(dataActual.miembros)
          ? dataActual.miembros.find((m) => m.rol === "pareja" || m.rol === "miembro")
          : null;
        if (pareja?.email) {
          await deleteDoc(fsDoc(db, "duoMembersByEmail", pareja.email.toLowerCase().trim())).catch(() => {});
          if (pareja.uid) await deleteDoc(fsDoc(db, "duoMembers", pareja.uid)).catch(() => {});
        }
        await setDoc(
          planRef,
          {
            planId: "individual",
            planNombre: "Plan Individual",
            titularEmail: currentUser.email,
            titularUid: currentUser.uid,
            maxUsuarios: 1,
            estado: "activo",
            miembros: [
              {
                email: currentUser.email,
                uid: currentUser.uid,
                nombre: currentUser.displayName || "Titular",
                rol: "titular",
                estado: "activo",
              },
            ],
            actualizadoEn: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (e) {}
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("smart-finance-plan-changed", { detail: { planId: "individual" } }));
    }

    return { planId: "individual", planNombre: "Plan Individual" };
  }

  // CASO: Selecciona Plan Dúo u otro plan
  if (isOwnerUser(currentUser)) {
    const planRef = fsDoc(db, "planesConfig", "suscripcion");
    const snap = await getDoc(planRef);
    const dataActual = snap.exists() ? snap.data() : {};
    let miembros = Array.isArray(dataActual.miembros) ? [...dataActual.miembros] : [];
    if (!miembros.some((m) => m.rol === "titular")) {
      miembros.unshift({
        email: currentUser.email,
        uid: currentUser.uid,
        nombre: currentUser.displayName || "Titular",
        rol: "titular",
        estado: "activo",
        agregadoEn: new Date().toISOString(),
      });
    }
    const payload = {
      planId,
      planNombre: planInfo.nombre,
      titularEmail: currentUser.email,
      titularUid: currentUser.uid,
      titularNombre: currentUser.displayName || "Titular",
      maxUsuarios: planInfo.maxUsuarios,
      estado: "activo",
      miembros,
      actualizadoEn: serverTimestamp(),
    };
    await setDoc(planRef, payload, { merge: true });
    if (uid) {
      await setDoc(
        fsDoc(db, "usuariosRegistrados", uid),
        { planId, planNombre: planInfo.nombre, rolPlan: "titular" },
        { merge: true }
      ).catch(() => {});
    }
    return payload;
  } else {
    if (uid) {
      await setDoc(
        fsDoc(db, "usuariosRegistrados", uid),
        { planId, planNombre: planInfo.nombre, rolPlan: "titular" },
        { merge: true }
      ).catch(() => {});
      await setDoc(
        fsDoc(db, "users", uid, "config", "suscripcion"),
        {
          planId,
          planNombre: planInfo.nombre,
          titularEmail: currentUser.email,
          titularUid: uid,
          maxUsuarios: planInfo.maxUsuarios,
          estado: "activo",
          actualizadoEn: serverTimestamp(),
        },
        { merge: true }
      ).catch(() => {});
    }
    try {
      localStorage.setItem(`smart-finance-plan-${uid}`, planId);
    } catch (e) {}
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("smart-finance-plan-changed", { detail: { planId } }));
    }
    return { planId, planNombre: planInfo.nombre };
  }
}

export async function asociarParejaPlanDuo({ emailPareja, nombrePareja = "Pareja", rol = "pareja", userTitular }) {
  const emailLimpio = (emailPareja || "").toLowerCase().trim();
  if (!emailLimpio) throw new Error("Debes ingresar un correo electrónico.");
  if (emailLimpio === (userTitular?.email || "").toLowerCase().trim()) {
    throw new Error("No puedes asociar tu propio correo como pareja.");
  }

  const planRef = fsDoc(db, "planesConfig", "suscripcion");
  const snap = await getDoc(planRef);
  const data = snap.exists() ? snap.data() : {};

  const titularEmail = userTitular?.email || data.titularEmail || OWNER_EMAIL;
  const titularUid = userTitular?.uid || data.titularUid || null;
  const titularNombre = userTitular?.displayName || titularEmail.split("@")[0] || "Titular";

  let miembros = Array.isArray(data.miembros) ? [...data.miembros] : [];
  if (!miembros.some((m) => m.email?.toLowerCase() === titularEmail.toLowerCase())) {
    miembros.unshift({
      email: titularEmail,
      uid: titularUid,
      nombre: titularNombre,
      rol: "titular",
      estado: "activo",
    });
  }

  let parejaUid = null;
  let parejaDisplayName = nombrePareja;
  try {
    const qUsuarios = query(fsCollection(db, "usuariosRegistrados"), where("email", "==", emailLimpio));
    const snapUsuarios = await getDocs(qUsuarios);
    if (!snapUsuarios.empty) {
      parejaUid = snapUsuarios.docs[0].id;
      const uData = snapUsuarios.docs[0].data();
      if (uData.displayName) parejaDisplayName = uData.displayName;
    }
  } catch (err) {
    console.warn("No se pudo consultar usuariosRegistrados:", err);
  }

  miembros = miembros.filter((m) => m.rol !== "pareja" && m.email?.toLowerCase() !== emailLimpio);

  const nuevoMiembro = {
    email: emailLimpio,
    uid: parejaUid,
    nombre: parejaDisplayName,
    rol,
    estado: parejaUid ? "vinculado" : "invitado",
    agregadoEn: new Date().toISOString(),
  };
  miembros.push(nuevoMiembro);

  await setDoc(
    planRef,
    {
      planId: "duo",
      planNombre: "Plan Dúo",
      titularEmail,
      titularUid,
      titularNombre,
      maxUsuarios: 2,
      miembros,
      actualizadoEn: serverTimestamp(),
    },
    { merge: true }
  );

  const duoRecord = {
    titularEmail,
    titularUid,
    titularNombre,
    parejaEmail: emailLimpio,
    parejaNombre: parejaDisplayName,
    parejaUid,
    rol,
    planId: "duo",
    vinculadoEn: serverTimestamp(),
  };
  await setDoc(fsDoc(db, "duoMembersByEmail", emailLimpio), duoRecord, { merge: true });

  if (parejaUid) {
    await setDoc(fsDoc(db, "duoMembers", parejaUid), duoRecord, { merge: true });
    // Si la pareja ya tiene un plan individual, mantener su plan individual y solo concederle acceso al presupuesto compartido
    try {
      const regSnap = await getDoc(fsDoc(db, "usuariosRegistrados", parejaUid));
      const esIndividual = regSnap.exists() && regSnap.data().planId === "individual";
      await setDoc(
        fsDoc(db, "usuariosRegistrados", parejaUid),
        {
          planDuoCon: titularEmail,
          planId: esIndividual ? "individual" : "duo",
          rolPlan: "pareja",
          tienePresupuestoCompartido: true,
          presupuestoCompartidoDe: titularEmail,
        },
        { merge: true }
      );
    } catch (e) {
      await setDoc(
        fsDoc(db, "usuariosRegistrados", parejaUid),
        {
          planDuoCon: titularEmail,
          rolPlan: "pareja",
          tienePresupuestoCompartido: true,
          presupuestoCompartidoDe: titularEmail,
        },
        { merge: true }
      );
    }
  }

  return nuevoMiembro;
}

export async function desvincularParejaPlanDuo({ emailPareja }) {
  const emailLimpio = (emailPareja || "").toLowerCase().trim();
  const planRef = fsDoc(db, "planesConfig", "suscripcion");
  const snap = await getDoc(planRef);
  if (!snap.exists()) return;

  const data = snap.data();
  const miembros = (data.miembros || []).filter((m) => m.email?.toLowerCase() !== emailLimpio);

  await setDoc(
    planRef,
    {
      miembros,
      actualizadoEn: serverTimestamp(),
    },
    { merge: true }
  );

  try {
    await deleteDoc(fsDoc(db, "duoMembersByEmail", emailLimpio));
  } catch (e) {}

  try {
    const qUsuarios = query(fsCollection(db, "usuariosRegistrados"), where("email", "==", emailLimpio));
    const snapUsuarios = await getDocs(qUsuarios);
    if (!snapUsuarios.empty) {
      const pUid = snapUsuarios.docs[0].id;
      await deleteDoc(fsDoc(db, "duoMembers", pUid)).catch(() => {});
      await updateDoc(fsDoc(db, "usuariosRegistrados", pUid), {
        planDuoCon: deleteField(),
        tienePresupuestoCompartido: deleteField(),
        presupuestoCompartidoDe: deleteField(),
      }).catch(() => {});
    }
  } catch (e) {}
}

export async function sincronizarEstadoDuoUsuario(user) {
  if (!user) {
    setDuoSharedMemberStatus(false);
    return { esDuo: false };
  }
  try {
    const emailLower = (user.email || "").toLowerCase().trim();
    if (!emailLower) {
      setDuoSharedMemberStatus(false);
      return { esDuo: false };
    }

    if (isOwnerUser(user)) {
      setDuoSharedMemberStatus(false);
      return { esDuo: false, isOwner: true };
    }

    // 1. Revisar si el usuario tiene explícitamente el Plan Individual (gratuito)
    let esIndividual = false;
    try {
      const localPlan = localStorage.getItem(`smart-finance-plan-${user.uid}`);
      if (localPlan === "individual") {
        esIndividual = true;
      }
    } catch (e) {}

    let regData = null;
    if (user.uid) {
      try {
        const regSnap = await getDoc(fsDoc(db, "usuariosRegistrados", user.uid));
        if (regSnap.exists()) {
          regData = regSnap.data();
          if (regData.planId === "individual" || (!regData.planDuoCon && regData.planId !== "duo")) {
            esIndividual = true;
          }
        }
      } catch (e) {}
    }

    // Si el usuario tiene Plan Individual:
    // Sus cuentas, tarjetas, movimientos y metas personales se mantienen 100% aisladas
    if (emailLower === "inelsonv@bellon.com.do" || esIndividual) {
      setDuoSharedMemberStatus(false);
      try {
        localStorage.setItem(`smart-finance-plan-${user.uid}`, "individual");
      } catch (e) {}

      // Comprobar si un usuario en Plan Dúo le compartió su presupuesto
      let sharedDuo = null;
      try {
        const emailSnap = await getDoc(fsDoc(db, "duoMembersByEmail", emailLower));
        if (emailSnap && emailSnap.exists()) {
          sharedDuo = emailSnap.data();
        } else if (user.uid) {
          const uidSnap = await getDoc(fsDoc(db, "duoMembers", user.uid));
          if (uidSnap && uidSnap.exists()) {
            sharedDuo = uidSnap.data();
          }
        }
      } catch (e) {}

      // También verificar en planesConfig/suscripcion.miembros
      if (!sharedDuo) {
        try {
          const planSnap = await getDoc(fsDoc(db, "planesConfig", "suscripcion"));
          if (planSnap && planSnap.exists()) {
            const planData = planSnap.data();
            const esMiembro = Array.isArray(planData.miembros) &&
              planData.miembros.some((m) => m.email?.toLowerCase().trim() === emailLower);
            if (esMiembro && planData.planId === "duo") {
              sharedDuo = {
                titularEmail: planData.titularEmail || OWNER_EMAIL,
                titularNombre: planData.titularNombre || "Titular",
                titularUid: planData.titularUid || null,
                rol: "pareja",
                planId: "duo",
                compartirPresupuesto: true,
              };
            }
          }
        } catch (e) {}
      }

      if (sharedDuo) {
        const titularEmail = sharedDuo.titularEmail || OWNER_EMAIL;
        try {
          localStorage.setItem(`smart-finance-duo-titular-${user.uid}`, titularEmail);
          localStorage.setItem(`smart-finance-shared-budget-${user.uid}`, "1");
        } catch (e) {}
        return {
          esDuo: false,
          planId: "individual",
          tienePresupuestoCompartido: true,
          titularEmail,
          titularUid: sharedDuo.titularUid || null,
          titularNombre: sharedDuo.titularNombre || titularEmail.split("@")[0] || "Titular",
          compartirPresupuesto: true,
          duoData: sharedDuo,
        };
      }

      return { esDuo: false, planId: "individual", tienePresupuestoCompartido: false };
    }

    // 2. Si no es individual, verificar si existe un vínculo Dúo mutuo, legítimo y activo
    let esDuo = false;
    let duoData = null;

    try {
      const emailSnap = await getDoc(fsDoc(db, "duoMembersByEmail", emailLower));
      if (emailSnap && emailSnap.exists()) {
        duoData = emailSnap.data();
        // Verificar que el plan del titular sea legítimamente Dúo
        const planSnap = await getDoc(fsDoc(db, "planesConfig", "suscripcion"));
        if (planSnap && planSnap.exists() && planSnap.data().planId === "duo") {
          esDuo = true;
        }
      }
    } catch (e) {}

    if (esDuo && duoData) {
      setDuoSharedMemberStatus(true);
      const titularEmail = duoData?.titularEmail || OWNER_EMAIL;
      try {
        localStorage.setItem(`smart-finance-duo-member-${user.uid}`, "1");
        localStorage.setItem(`smart-finance-duo-email-${emailLower}`, "1");
        localStorage.setItem(`smart-finance-duo-titular-${user.uid}`, titularEmail);
        localStorage.setItem(`smart-finance-plan-${user.uid}`, "duo");
      } catch (e) {}
      return { esDuo: true, titularEmail, duoData, tienePresupuestoCompartido: true };
    } else {
      setDuoSharedMemberStatus(false);
      try {
        localStorage.removeItem(`smart-finance-duo-member-${user.uid}`);
        localStorage.removeItem(`smart-finance-duo-email-${emailLower}`);
        localStorage.removeItem(`smart-finance-duo-titular-${user.uid}`);
        localStorage.setItem(`smart-finance-plan-${user.uid}`, "individual");
      } catch (e) {}
      return { esDuo: false, planId: "individual", tienePresupuestoCompartido: false };
    }
  } catch (err) {
    console.warn("Error al sincronizar estado Dúo del usuario:", err);
    setDuoSharedMemberStatus(false);
    return { esDuo: false };
  }
}

export function getDuoTitularEmail(user) {
  if (!user) return null;
  try {
    return localStorage.getItem(`smart-finance-duo-titular-${user.uid}`) || null;
  } catch {}
  return null;
}

// -------------------------------------------------------------
// Funciones específicas para Presupuesto Compartido (Plan Dúo)
// Permite que un usuario con Plan Individual vea en tiempo real
// el presupuesto del usuario con Plan Dúo
// -------------------------------------------------------------

export function watchPresupuestoCompartido(year, titularEmail, titularUid, onChange, onError) {
  const esTitularOwner = !titularEmail || titularEmail.toLowerCase().trim() === OWNER_EMAIL.toLowerCase().trim();
  const docRef = esTitularOwner
    ? fsDoc(db, "presupuestos", String(year))
    : titularUid
    ? fsDoc(db, "users", titularUid, "presupuestos", String(year))
    : fsDoc(db, "presupuestos", String(year));

  return onSnapshot(
    docRef,
    (snap) => onChange && onChange(snap.exists() ? snap.data() : {}),
    (err) => onError && onError(err)
  );
}

export function watchCategoriasCompartidas(titularEmail, titularUid, onChange, onError) {
  const esTitularOwner = !titularEmail || titularEmail.toLowerCase().trim() === OWNER_EMAIL.toLowerCase().trim();
  const colRef = esTitularOwner
    ? fsCollection(db, "categoriasGasto")
    : titularUid
    ? fsCollection(db, "users", titularUid, "categoriasGasto")
    : fsCollection(db, "categoriasGasto");

  return onSnapshot(
    colRef,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      onChange && onChange(items);
    },
    (err) => onError && onError(err)
  );
}

export async function setPresupuestoCeldaCompartida(year, category, month, quincena, amount, titularEmail, titularUid) {
  const esTitularOwner = !titularEmail || titularEmail.toLowerCase().trim() === OWNER_EMAIL.toLowerCase().trim();
  const docRef = esTitularOwner
    ? fsDoc(db, "presupuestos", String(year))
    : titularUid
    ? fsDoc(db, "users", titularUid, "presupuestos", String(year))
    : fsDoc(db, "presupuestos", String(year));

  await setDoc(
    docRef,
    { [category]: { [String(month)]: { [quincena]: amount } } },
    { merge: true }
  );
}

export function watchEstadoPresupuestoCompartido(user, onChange, onError) {
  if (!user || !user.email || isOwnerUser(user)) {
    onChange && onChange({ tieneAcceso: false });
    return () => {};
  }
  const emailLower = (user.email || "").toLowerCase().trim();
  const docRef = fsDoc(db, "duoMembersByEmail", emailLower);

  return onSnapshot(
    docRef,
    async (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        const titularEmailLower = (data.titularEmail || OWNER_EMAIL || "").toLowerCase().trim();
        if (titularEmailLower === emailLower) {
          onChange && onChange({ tieneAcceso: false });
          return;
        }
        onChange && onChange({
          tieneAcceso: true,
          titularEmail: data.titularEmail || OWNER_EMAIL,
          titularNombre: data.titularNombre || data.titularEmail?.split("@")[0] || "Titular",
          titularUid: data.titularUid || null,
          rol: data.rol || "pareja",
          compartirPresupuesto: true,
          duoData: data,
        });
      } else {
        try {
          const pSnap = await getDoc(fsDoc(db, "planesConfig", "suscripcion"));
          if (pSnap.exists()) {
            const pData = pSnap.data();
            const titularEmailLower = (pData.titularEmail || OWNER_EMAIL || "").toLowerCase().trim();
            const esMiembro = Array.isArray(pData.miembros) &&
              pData.miembros.some((m) => m.email?.toLowerCase().trim() === emailLower);
            if (esMiembro && pData.planId === "duo" && titularEmailLower !== emailLower) {
              onChange && onChange({
                tieneAcceso: true,
                titularEmail: pData.titularEmail || OWNER_EMAIL,
                titularNombre: pData.titularNombre || "Titular",
                titularUid: pData.titularUid || null,
                rol: "pareja",
                compartirPresupuesto: true,
              });
              return;
            }
          }
        } catch (e) {}
        onChange && onChange({ tieneAcceso: false });
      }
    },
    (err) => onError && onError(err)
  );
}

export async function compartirPresupuestoPlanDuo({ emailDestino, nombreDestino = "Pareja", userTitular }) {
  return asociarParejaPlanDuo({
    emailPareja: emailDestino,
    nombrePareja: nombreDestino,
    rol: "pareja",
    userTitular,
  });
}

export async function desvincularPresupuestoCompartido({ emailDestino }) {
  return desvincularParejaPlanDuo({ emailPareja: emailDestino });
}

/**
 * Elimina de manera permanente e irreversible la cuenta del usuario actual:
 * 1. Desvincula membresías de planes compartidos / Plan Dúo.
 * 2. Borra todas sus subcolecciones y documentos en Firestore (`users/{uid}/*`).
 * 3. Elimina su ficha en `usuariosRegistrados/{uid}`.
 * 4. Limpia la caché y almacenamiento local (`localStorage`).
 * 5. Borra la cuenta en Firebase Authentication (con re-autenticación si la sesión expiró).
 * 6. Cierra la sesión activa.
 */
export async function eliminarCuentaUsuario(user) {
  if (!user || !user.uid) {
    throw new Error("No hay una sesión de usuario válida para eliminar.");
  }

  const uid = user.uid;
  const emailLower = (user.email || "").toLowerCase().trim();
  const esPropietarioActual = isOwnerUser(user);

  // 1. Desvincular de Plan Dúo o membresías compartidas
  try {
    setDuoSharedMemberStatus(false);
    if (emailLower) {
      await deleteDoc(fsDoc(db, "duoMembersByEmail", emailLower)).catch(() => {});
    }
    await deleteDoc(fsDoc(db, "duoMembers", uid)).catch(() => {});

    const planRef = fsDoc(db, "planesConfig", "suscripcion");
    const snapPlan = await getDoc(planRef).catch(() => null);
    if (snapPlan && snapPlan.exists()) {
      const pData = snapPlan.data();
      if (
        Array.isArray(pData.miembros) &&
        pData.miembros.some(
          (m) => (m.email && m.email.toLowerCase().trim() === emailLower) || m.uid === uid
        )
      ) {
        const nuevos = pData.miembros.filter(
          (m) => (!m.email || m.email.toLowerCase().trim() !== emailLower) && m.uid !== uid
        );
        await updateDoc(planRef, { miembros: nuevos, actualizadoEn: serverTimestamp() }).catch(() => {});
      }
    }
  } catch (err) {
    console.warn("Aviso al desvincular membresía de planes:", err);
  }

  // 2. Lista de subcolecciones personales
  const coleccionesPersonales = [
    "cuentas",
    "tarjetas",
    "prestamos",
    "membresias",
    "contratos",
    "fuentesIngreso",
    "categoriasGasto",
    "movimientos",
    "products",
    "list",
    "ordenesCompra",
    "historialCompras",
    "activos",
    "seguros",
    "renovaciones",
    "mantenimientos",
    "metasAhorro",
    "vacaciones",
    "eventos",
    "flujo",
    "habitos",
    "habitosRegistro",
    "habitosPenalizaciones",
    "saludMedicos",
    "saludControles",
    "saludIndicadores",
    "config",
    "presupuestos",
    "puntosHistorial",
    "recompensas",
    "cofres",
    "versiculos",
    "notificaciones",
    "comprasProrateadas",
    "ingresosPuntuales",
    "asignacionesExtraordinarias",
    "ajustesPresupuesto",
    "sugerenciasInversion",
    "acciones",
    "tipoCambioCache",
  ];

  // 3. Borrar subcolecciones personales en users/{uid}/*
  for (const colName of coleccionesPersonales) {
    try {
      const colRef = fsCollection(db, "users", uid, colName);
      const snapshot = await getDocs(colRef);
      if (!snapshot.empty) {
        const deletePromises = snapshot.docs.map((docSnap) => deleteDoc(docSnap.ref));
        await Promise.all(deletePromises);
      }
    } catch (err) {
      console.warn(`Aviso al limpiar subcolección ${colName} de users/${uid}:`, err);
    }
  }

  // Si es propietario/admin, también limpiamos las colecciones del sistema raíz
  if (esPropietarioActual) {
    for (const colName of coleccionesPersonales) {
      try {
        const rootColRef = fsCollection(db, colName);
        const snapshot = await getDocs(rootColRef);
        if (!snapshot.empty) {
          const deletePromises = snapshot.docs.map((docSnap) => deleteDoc(docSnap.ref));
          await Promise.all(deletePromises);
        }
      } catch (err) {
        console.warn(`Aviso al limpiar colección raíz ${colName}:`, err);
      }
    }
  }

  // 4. Borrar documento raíz en users/{uid} y en usuariosRegistrados/{uid}
  try {
    await deleteDoc(fsDoc(db, "users", uid)).catch(() => {});
  } catch (e) {}

  try {
    await deleteDoc(fsDoc(db, "usuariosRegistrados", uid)).catch(() => {});
  } catch (e) {}

  // 5. Limpiar datos y cachés locales del usuario en localStorage
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (
        key &&
        (key.includes(uid) || (emailLower && key.includes(emailLower)) || key.startsWith("smart-finance-"))
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch (e) {}
    });
  } catch (e) {}

  // 6. Eliminar el usuario en Firebase Authentication de manera segura
  try {
    const authUser = auth.currentUser || user;
    if (authUser) {
      await deleteUser(authUser);
    }
  } catch (authErr) {
    console.warn("Aviso al eliminar usuario de Firebase Auth:", authErr);
    if (authErr?.code === "auth/requires-recent-login") {
      try {
        const isGoogle = (user.providerData || []).some(
          (p) => p.providerId === "google.com" || p.providerId === googleProvider.providerId
        );
        if (isGoogle) {
          await reauthenticateWithPopup(auth.currentUser || user, googleProvider);
          await deleteUser(auth.currentUser || user);
        }
      } catch (reAuthErr) {
        console.warn("No se pudo re-autenticar en Auth (la sesión será cerrada):", reAuthErr);
        // Continuamos: todos los datos de Firestore y sesión local ya están 100% eliminados
      }
    }
  }

  // 7. Cerrar sesión
  try {
    await signOut(auth);
  } catch (e) {
    console.warn("Aviso al cerrar sesión:", e);
  }
}

// ---- Contactos y Sincronización con Google Contacts ----
export function watchContactos(onChange, onError) {
  return onSnapshot(
    collection(db, "contactos"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => {
        if (Boolean(a.favorito) !== Boolean(b.favorito)) return a.favorito ? -1 : 1;
        return (a.nombre || "").localeCompare(b.nombre || "");
      });
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addContacto(data) {
  const nombre = (data?.nombre || "").trim();
  if (!nombre) throw new Error("Ingresa el nombre del contacto o consultorio");
  const docRef = await addDoc(collection(db, "contactos"), {
    nombre,
    categoria: data.categoria || "Personal",
    especialidad: (data.especialidad || "").trim(),
    organizacion: (data.organizacion || "").trim(),
    telefono: (data.telefono || "").trim(),
    email: (data.email || "").trim(),
    direccion: (data.direccion || "").trim(),
    horario: (data.horario || "").trim(),
    notas: (data.notas || "").trim(),
    fotoUrl: data.fotoUrl || "",
    favorito: Boolean(data.favorito),
    googleResourceName: data.googleResourceName || null,
    googleEtag: data.googleEtag || null,
    sincronizadoGoogleEn: data.googleResourceName ? new Date().toISOString() : null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function updateContacto(id, fields) {
  await updateDoc(doc(db, "contactos", id), {
    ...fields,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteContacto(id) {
  await deleteDoc(doc(db, "contactos", id));
}

export async function syncGoogleContactsToLocal(googleContacts, existingContactos = []) {
  const byResource = new Map();
  const byFallbackKey = new Map();

  for (const c of existingContactos) {
    if (c.googleResourceName) byResource.set(c.googleResourceName, c);
    const key = `${(c.nombre || "").trim().toLowerCase()}|${(c.telefono || "").replace(/\D/g, "")}`;
    if (c.nombre) byFallbackKey.set(key, c);
  }

  let creados = 0;
  let actualizados = 0;

  for (const gc of googleContacts) {
    const key = `${(gc.nombre || "").trim().toLowerCase()}|${(gc.telefono || "").replace(/\D/g, "")}`;
    const existing =
      (gc.googleResourceName && byResource.get(gc.googleResourceName)) ||
      byFallbackKey.get(key) ||
      null;

    if (existing) {
      await updateDoc(doc(db, "contactos", existing.id), {
        nombre: gc.nombre || existing.nombre,
        telefono: gc.telefono || existing.telefono || "",
        email: gc.email || existing.email || "",
        organizacion: gc.organizacion || existing.organizacion || "",
        especialidad: gc.especialidad || existing.especialidad || "",
        direccion: gc.direccion || existing.direccion || "",
        notas: existing.notas || gc.notas || "",
        fotoUrl: gc.fotoUrl || existing.fotoUrl || "",
        googleResourceName: gc.googleResourceName || existing.googleResourceName || null,
        googleEtag: gc.googleEtag || existing.googleEtag || null,
        sincronizadoGoogleEn: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
      actualizados += 1;
    } else {
      await addDoc(collection(db, "contactos"), {
        nombre: gc.nombre,
        categoria: gc.categoria || "Personal",
        especialidad: gc.especialidad || "",
        organizacion: gc.organizacion || "",
        telefono: gc.telefono || "",
        email: gc.email || "",
        direccion: gc.direccion || "",
        horario: "",
        notas: gc.notas || "",
        fotoUrl: gc.fotoUrl || "",
        favorito: false,
        googleResourceName: gc.googleResourceName || null,
        googleEtag: gc.googleEtag || null,
        sincronizadoGoogleEn: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      creados += 1;
    }
  }

  return { creados, actualizados };
}

