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
  limit,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  runTransaction,
  increment,
  arrayUnion,
  arrayRemove,
  deleteField,
  Timestamp,
  writeBatch,
} from "firebase/firestore";
import { ref as fsRef, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { deleteUser, reauthenticateWithPopup, signOut } from "firebase/auth";
import { db, storage, functions, auth, isOwnerUser, OWNER_EMAIL, googleProvider } from "../firebase";
import { calcularDesgloseCuenta, calcularSaldoPendientePrestamo } from "./cuentasSaldo";
import { evaluarCoberturaPagosPrestamo, esMovimientoPagoPrestamo, obtenerFechaSaldadoReal } from "./prestamoEstado";
import { construirPlanLocalOptimizacion, construirAlertaEstrategicaLocal } from "./optimizacionIndicadores";
import { esCategoriaNoEsencial } from "./noEsenciales";
import { clasificarFecha, fechaStrEnZona, rangoFechasQuincenaConfigurado } from "./quincenaConfig";
import { normalizarImagenParaSubir, comprimirImagenADataUrl } from "./imagenUpload";
import { evaluarProgramasParaMovimiento } from "./programasLealtad";
import { CAMPOS_TARJETA_MONEDA, aplicarBalancesTarjetas, balanceRegistradoValido } from "./tarjetaBalance";
import {
  findMatchingTarjetaForBankItem,
  findBankItemsForTarjeta,
  findMatchingPrestamoForBankItem,
  findBankItemsForPrestamo,
  findMatchingCuentaForBankItem,
  findBankItemsForCuenta,
  getBankItemUltimo4,
  normBankLinkText,
} from "./bankBalanceLink";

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
    query(collection(db, "productos"), limit(1)),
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

export async function addProduct({ name, category, unit, price, codigoBarras, urlReferencia, proteinaPor100g, imageUrl, tienda, entidadId, entidadName }) {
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
    entidadId: entidadId || null,
    entidadName: entidadName || "",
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
  const { blob, contentType } = await normalizarImagenParaSubir(file);
  try {
    const imgRef = ref(storage, `productos/${id}`);
    await uploadBytes(imgRef, blob, { contentType });
    const url = await getDownloadURL(imgRef);
    await updateDoc(doc(db, "productos", id), { imageUrl: url });
    return url;
  } catch (storageErr) {
    const dataUrl = await comprimirImagenADataUrl(file);
    if (dataUrl) {
      await updateDoc(doc(db, "productos", id), { imageUrl: dataUrl });
      return dataUrl;
    }
    throw storageErr;
  }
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
        modelo: opciones.modelo || undefined,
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

  // Fallback a Cloud Function de IA cuando /api no está disponible (ej. GitHub Pages / hosting estático)
  try {
    const fn = httpsCallable(functions, "preguntarAsistente", { timeout: 25000 });
    const res = await fn({
      pregunta,
      resumen,
      historial,
      categorias: opciones.categorias || [],
      tarjetas: opciones.tarjetas || [],
      prestamos: opciones.prestamos || [],
      cuentas: opciones.cuentas || [],
      ordenesCompra: opciones.ordenesCompra || [],
      products: opciones.products || [],
      modelo: opciones.modelo || undefined,
    });
    if (res?.data?.respuesta) return res.data;
    throw new Error("La función de IA en la nube no devolvió una respuesta válida.");
  } catch (errFirebase) {
    console.warn("Fallo en asistente con Firebase:", errFirebase?.code, errFirebase?.message || errFirebase);
    if (statusServidor === 405 || statusServidor === 404) {
      throw new Error(
        "El asistente con IA requiere el servidor activo. Abre la app desde su URL publicada para usar la IA sin activar facturación en Firebase."
      );
    }
    throw new Error(
      errorServidor
        ? `No se pudo consultar al asistente de IA: ${errorServidor}`
        : `No se pudo obtener respuesta de la IA (${errFirebase?.message || "error de conexión"}).`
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
  const cleanUrl = String(url || "").trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    throw new Error("La URL debe empezar por http:// o https://");
  }

  // 1. Intenta descargar directo desde el navegador (si el origen permite CORS)
  try {
    const response = await fetch(cleanUrl, { mode: "cors" });
    if (response.ok) {
      const rawBlob = await response.blob();
      if (rawBlob.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(cleanUrl)) {
        const { blob, contentType } = await normalizarImagenParaSubir(rawBlob);
        const imgRef = ref(storage, `productos/${id}`);
        await uploadBytes(imgRef, blob, { contentType });
        const downloadUrl = await getDownloadURL(imgRef);
        await updateDoc(doc(db, "productos", id), { imageUrl: downloadUrl });
        return downloadUrl;
      }
    }
  } catch {
    // Continúa al proxy de servidor abajo.
  }

  // 2. Intenta vía proxy local del servidor (/api/imagen-proxy) para sortear CORS
  try {
    const proxyRes = await fetch(`/api/imagen-proxy?url=${encodeURIComponent(cleanUrl)}`);
    if (proxyRes.ok) {
      const rawBlob = await proxyRes.blob();
      if (rawBlob.type.startsWith("image/")) {
        try {
          const { blob, contentType } = await normalizarImagenParaSubir(rawBlob);
          const imgRef = ref(storage, `productos/${id}`);
          await uploadBytes(imgRef, blob, { contentType });
          const downloadUrl = await getDownloadURL(imgRef);
          await updateDoc(doc(db, "productos", id), { imageUrl: downloadUrl });
          return downloadUrl;
        } catch {
          await setProductImageUrl(id, cleanUrl);
          return cleanUrl;
        }
      }
    }
  } catch {
    // Continúa al respaldo abajo.
  }

  // 3. Respaldo con Cloud Function si está disponible
  try {
    const fn = httpsCallable(functions, "descargarImagenProducto");
    const res = await fn({ productId: id, url: cleanUrl });
    if (res?.data?.imageUrl) return res.data.imageUrl;
  } catch {
    // Si el sitio bloquea descargas automáticas (ej. Cloudflare 403), guardar la URL directa.
  }

  await setProductImageUrl(id, cleanUrl);
  return cleanUrl;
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

export async function registrarPedidoFarmacia({
  productId,
  productName,
  entidadId,
  entidadName,
  telefono,
  cantidad,
  notas,
  automatico = false,
  compraViaNomina = false,
  descuentoPct = 0,
  cuotasNomina = 4,
  montoSubtotal = 0,
  montoTotal = 0,
}) {
  const docRef = await addDoc(collection(db, "pedidosFarmacia"), {
    productId,
    productName,
    entidadId: entidadId || null,
    entidadName: entidadName || "Farmacia",
    telefono: telefono || "",
    cantidad: cantidad || 1,
    notas: notas || "",
    automatico: !!automatico,
    compraViaNomina: !!compraViaNomina,
    descuentoPct: Number(descuentoPct) || 0,
    cuotasNomina: Number(cuotasNomina) || 4,
    montoSubtotal: Number(montoSubtotal) || 0,
    montoTotal: Number(montoTotal) || 0,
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

export async function addEntidad({ name, type, address, phone, notes, logoUrl, urlPago, notificarWhatsapp, tarjetaAfiliado }) {
  const payload = {
    name,
    type,
    address: address || "",
    phone: phone || "",
    notes: notes || "",
    logoUrl: logoUrl || "",
    urlPago: urlPago || "",
    notificarWhatsapp: notificarWhatsapp !== false,
    createdAt: serverTimestamp(),
  };
  if (tarjetaAfiliado) {
    payload.tarjetaAfiliado = tarjetaAfiliado;
  }
  const docRef = await addDoc(collection(db, "entidades"), payload);
  return docRef;
}

export async function updateEntidad(docId, fields) {
  await updateDoc(doc(db, "entidades", docId), fields);
}

export async function uploadTarjetaAfiliadoImage(entidadId, lado, blob) {
  const safeLado = lado === "reverso" ? "reverso" : "frente";
  const imgRef = ref(storage, `tarjetasAfiliado/${entidadId}/${safeLado}_${Date.now()}.jpg`);
  await uploadBytes(imgRef, blob, { contentType: "image/jpeg" });
  return await getDownloadURL(imgRef);
}

export async function uploadSeguroCarnetImage(seguroId, lado, blob) {
  const safeLado = lado === "reverso" ? "reverso" : "frente";
  const safeId = seguroId || `seguro_${Date.now()}`;
  const imgRef = ref(storage, `segurosCarnets/${safeId}/${safeLado}_${Date.now()}.jpg`);
  await uploadBytes(imgRef, blob, { contentType: "image/jpeg" });
  return await getDownloadURL(imgRef);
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
  montoCuentaOrigen,
  fechaPagoTarjeta,
  membresiaId,
  membresiaNombre,
  fuenteIngresoId,
  fuenteIngresoNombre,
  contratoId,
  contratoNombre,
  origen,
  origenChecklist,
  gmailMessageId,
  origenGmailProveedor,
  combustibleTipo,
  combustibleSemanaKey,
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
    ...(Number(montoCuentaOrigen) > 0 ? { montoCuentaOrigen: Number(montoCuentaOrigen) } : {}),
    fechaPagoTarjeta: fechaPagoTarjeta || null,
    pagado: type === "Gasto" && metodoPago === "Tarjeta de crédito" ? false : null,
    membresiaId: membresiaId || null,
    membresiaNombre: membresiaNombre || "",
    fuenteIngresoId: fuenteIngresoId || null,
    fuenteIngresoNombre: fuenteIngresoNombre || "",
    contratoId: contratoId || null,
    contratoNombre: contratoNombre || "",
    origenChecklist: origenChecklist || null,
    gmailMessageId: gmailMessageId || null,
    origenGmailProveedor: Boolean(origenGmailProveedor),
    combustibleTipo: combustibleTipo || null,
    combustibleSemanaKey: combustibleSemanaKey || null,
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

  // Acumula automáticamente puntos/millas en programas de lealtad configurados
  // (tarjetas de crédito/débito, membresías gratis como Bravísimo o entidades).
  let lealtadGanada = [];
  try {
    lealtadGanada = await acumularLealtadPorMovimiento(docRef.id, {
      type,
      category,
      amount,
      description: description || "",
      date: date || new Date().toISOString().slice(0, 10),
      metodoPago: metodoPago || null,
      entidadId: entidadId || null,
      entidadName: entidadName || "",
      tarjetaId: tarjetaId || null,
      tarjetaNombre: tarjetaNombre || "",
      monedaTarjeta: monedaTarjeta || "RDS",
      membresiaId: membresiaId || null,
      membresiaNombre: membresiaNombre || "",
    });
  } catch (err) {
    console.error("No se pudieron acumular puntos de programas de lealtad:", err);
  }

  // Si este pago es de un préstamo, evalúa el bono por adelanto y verifica si con
  // este pago ya se cubre el total adeudado. NUNCA cambia automáticamente el estado
  // del préstamo: solo devuelve `prestamoListoParaSaldar` para avisar al usuario.
  let prestamoRecienCancelado = null;
  let prestamoListoParaSaldar = null;
  try {
    if (category === "Pago de préstamo" && prestamoId) {
      const prestamoSnap = await getDoc(doc(db, "prestamos", prestamoId));
      if (prestamoSnap.exists()) {
        const p = { id: prestamoId, ...prestamoSnap.data() };
        if (p.estado !== "Pagado") {
          const pagosSnap = await getDocs(query(collection(db, "movimientos"), where("prestamoId", "==", prestamoId)));
          const movsPrestamo = pagosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
          const cov = evaluarCoberturaPagosPrestamo(p, movsPrestamo);

          const hoyStr = new Date().toISOString().slice(0, 10);
          let debidoHastaHoy = null;
          if (p.frecuenciaCuota === "Personalizado") {
            debidoHastaHoy = (p.cuotasPersonalizadas || [])
              .filter((c) => c.fecha && c.fecha <= hoyStr)
              .reduce((s, c) => s + (Number(c.monto) || 0), 0);
          } else if (p.fechaInicio && Number(p.cuota) > 0) {
            const fechaInicioP = new Date(p.fechaPrimerPago || p.fechaInicio);
            const hoyDate = new Date();
            const mesesPlan =
              p.cantidadCuotas != null && Number(p.cantidadCuotas) > 0
                ? Number(p.cantidadCuotas)
                : p.plazoUnidad === "años"
                  ? (Number(p.plazo) || 0) * 12
                  : Number(p.plazo) || 0;
            let mesesTranscurridos =
              (hoyDate.getFullYear() - fechaInicioP.getFullYear()) * 12 + (hoyDate.getMonth() - fechaInicioP.getMonth()) + 1;
            if (mesesPlan > 0) mesesTranscurridos = Math.max(0, Math.min(mesesTranscurridos, mesesPlan));
            debidoHastaHoy = (Number(p.cuota) || 0) * Math.max(mesesTranscurridos, 0);
          }
          const etiquetaPrestamo = p.esMicrocredito || !p.numero
            ? `microcrédito "${p.concepto || p.acreedor || p.entidadName || "Pago único"}"`
            : `préstamo ${p.numero}`;
          const totalPagadoAntes = cov.totalPagado - montoNum;
          if (debidoHastaHoy != null && debidoHastaHoy > 0 && totalPagadoAntes >= debidoHastaHoy && puntosGanados > 0) {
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

          if (cov.cubierto) {
            prestamoListoParaSaldar = {
              prestamoId,
              numero: p.numero || "",
              nombre: p.numero || p.concepto || p.acreedor || p.entidadName || "Préstamo",
              totalPagado: cov.totalPagado,
              totalAdeudado: cov.totalAdeudado,
              ultimoPagoFecha: cov.ultimoPagoFecha || date || hoyStr,
            };
          }
        }
      }
    }
  } catch (err) {
    console.error("No se pudo verificar el estado del préstamo:", err);
  }

  // Si este pago es de un préstamo, refleja el nuevo saldo pendiente en Balances Banco Popular
  if (category === "Pago de préstamo" && prestamoId) {
    syncPrestamoToBankBalances(prestamoId).catch((err) =>
      console.warn("No se pudo reflejar el pago del préstamo en Balances Banco Popular:", err)
    );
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
        const cambios = {};
        // Con balance registrado, el saldo se calcula al leer los movimientos:
        // ajustarlo también aquí contaría este movimiento dos veces.
        if (!balanceRegistradoValido(t, esUSD ? "USD" : "RD")) {
          const saldoPrevio = Number(t[campo]) || 0;
          cambios[campo] = esPagoTarjeta
            ? Math.max(saldoPrevio - (Number(amount) || 0), 0)
            : saldoPrevio + (Number(amount) || 0);
          await updateDoc(doc(db, "tarjetas", tarjetaId), cambios);
        }
        syncTarjetaToBankBalances({ id: tarjetaId, ...t, ...cambios }).catch((err) =>
          console.warn("No se pudo reflejar el movimiento en Balances Banco Popular:", err)
        );
      }
    }
  } catch (err) {
    console.error("No se pudo actualizar el saldo de la tarjeta:", err);
  }

  // Si el movimiento afecta alguna cuenta bancaria, sincroniza su disponible con Balances Banco Popular
  const cuentasAfectadas = [...new Set([cuentaId, cuentaOrigenId].filter(Boolean))];
  for (const cid of cuentasAfectadas) {
    syncCuentaToBankBalances(cid).catch((err) =>
      console.warn("No se pudo reflejar el movimiento de cuenta en Balances Banco Popular:", err)
    );
  }

  docRef.prestamoRecienCancelado = prestamoRecienCancelado;
  docRef.prestamoListoParaSaldar = prestamoListoParaSaldar;
  docRef.esNoEsencial = Boolean(infoNoEsencial.esNoEsencial);
  docRef.puntosUsados = infoNoEsencial.puntosNecesarios || 0;
  docRef.lealtadGanada = lealtadGanada;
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

export async function savePerfilPersonal(payload = {}) {
  const data = { updatedAt: serverTimestamp() };
  if ("fechaNacimiento" in payload) data.fechaNacimiento = payload.fechaNacimiento || null;
  if ("nombre" in payload) data.nombre = (payload.nombre || "").trim() || null;
  if ("telefono" in payload) data.telefono = (payload.telefono || "").trim() || null;
  if ("avatarConfig" in payload) data.avatarConfig = payload.avatarConfig || null;
  await setDoc(doc(db, "config", "perfilPersonal"), data, { merge: true });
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
// notificarlo — protegido contra evaluar el mismo hueco dos veces con un
// documento por (habitoId + periodoFaltante).
export async function evaluarPenalizacionHabito(habitoId, periodoFaltante, rachaPrevia, habitoNombre) {
  const evalId = `${habitoId}_${periodoFaltante}`;
  const ref = doc(db, "habitosPenalizaciones", evalId);
  const snap = await getDoc(ref);
  if (snap.exists()) return;

  // Si hay un protector de racha disponible (premio de un cofre), se
  // consume automáticamente en vez de aplicar la penalización — se deja un
  // registro igual, pero sin restar puntos, para que quede visible que la
  // racha quedó protegida.
  const recompensasSnap = await getDoc(doc(db, "config", "recompensas"));
  const protectoresDisponibles = recompensasSnap.exists() ? recompensasSnap.data().protectoresRacha || 0 : 0;

  if (protectoresDisponibles > 0) {
    await setDoc(doc(db, "config", "recompensas"), { protectoresRacha: increment(-1) }, { merge: true });
    await setDoc(ref, {
      habitoId,
      habitoNombre,
      periodoFaltante,
      rachaPrevia,
      puntos: 0,
      protegida: true,
      createdAt: serverTimestamp(),
    });
    return;
  }

  await setDoc(ref, {
    habitoId,
    habitoNombre,
    periodoFaltante,
    rachaPrevia,
    puntos: -PENALIZACION_RACHA_ROTA,
    createdAt: serverTimestamp(),
  });

  await addDoc(collection(db, "puntosHistorial"), {
    motivo: `Se rompió tu racha de "${habitoNombre}" (llevabas ${rachaPrevia})`,
    puntos: -PENALIZACION_RACHA_ROTA,
    tipo: "habitoRoto",
    fecha: new Date().toISOString().slice(0, 10),
    createdAt: serverTimestamp(),
  });
  await setDoc(doc(db, "config", "puntos"), { total: increment(-PENALIZACION_RACHA_ROTA) }, { merge: true });
}

export function watchHabitosPenalizaciones(onChange, onError) {
  return onSnapshot(
    query(collection(db, "habitosPenalizaciones"), orderBy("createdAt", "desc")),
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => onError && onError(err)
  );
}

// Versículo diario — se elige uno al azar la primera vez que se abre la app
// cada día, y se guarda (un documento por fecha) para que sea el mismo todo
// el día, sin importar cuántas veces recargues.
export async function evaluarVersiculoDiario(fechaStr, obtenerVersiculo) {
  const ref = doc(db, "versiculoDiario", fechaStr);
  const snap = await getDoc(ref);
  if (snap.exists()) return;
  const v = await obtenerVersiculo();
  await setDoc(ref, { fecha: fechaStr, referencia: v.referencia, texto: v.texto, fuente: v.fuente || "local", createdAt: serverTimestamp() });
}

export function watchVersiculoHoy(fechaStr, onChange, onError) {
  return onSnapshot(
    doc(db, "versiculoDiario", fechaStr),
    (snap) => onChange(snap.exists() ? { id: snap.id, ...snap.data() } : null),
    (err) => onError && onError(err)
  );
}

export function watchHabitosRegistro(onChange, onError) {
  return onSnapshot(
    collection(db, "habitosRegistro"),
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => onError && onError(err)
  );
}

// Marca o desmarca un hábito para una fecha específica. Al marcarlo, otorga
// puntos fijos; al desmarcarlo, revierte esos mismos puntos (protegido
// contra doble-otorgamiento usando el ID del registro como llave del
// documento).
export async function toggleHabitoRegistro(habitoId, fecha, habitoNombre, categoria) {
  const puntosAOtorgar = categoria === "Tarea" ? PUNTOS_POR_TAREA : PUNTOS_POR_HABITO;
  const regId = `${habitoId}_${fecha}`;
  const ref = doc(db, "habitosRegistro", regId);
  const snap = await getDoc(ref);

  if (snap.exists()) {
    await deleteDoc(ref);
    const puntosSnap = await getDocs(query(collection(db, "puntosHistorial"), where("habitoRegistroId", "==", regId)));
    for (const d of puntosSnap.docs) {
      const puntos = Number(d.data().puntos) || 0;
      await setDoc(doc(db, "config", "puntos"), { total: increment(-puntos) }, { merge: true });
      await deleteDoc(d.ref);
    }
  } else {
    await setDoc(ref, { habitoId, fecha, createdAt: serverTimestamp() });
    await addDoc(collection(db, "puntosHistorial"), {
      motivo: `${categoria === "Tarea" ? "Tarea completada" : "Hábito cumplido"}: ${habitoNombre}`,
      puntos: puntosAOtorgar,
      tipo: categoria === "Tarea" ? "tarea" : "habito",
      fecha,
      habitoRegistroId: regId,
      createdAt: serverTimestamp(),
    });
    await setDoc(doc(db, "config", "puntos"), { total: increment(puntosAOtorgar) }, { merge: true });
  }
}

// Evalúa si una quincena YA CERRADA cumplió el presupuesto (gastado <=
// presupuestado). Se protege contra evaluar la misma quincena dos veces
// usando un documento por periodo en "presupuestoCumplimiento". Otorga el 5%
// de lo presupuestado como puntos si cumplió (mismo criterio que el resto del
// sistema de puntos).
export async function evaluarCumplimientoQuincena(periodoKey, presupuestado, gastado) {
  if (!presupuestado || presupuestado <= 0) return;
  const ref = doc(db, "presupuestoCumplimiento", periodoKey);
  const snap = await getDoc(ref);
  if (snap.exists()) return; // ya evaluada antes, no repetir

  const cumplio = gastado <= presupuestado;
  await setDoc(ref, {
    evaluado: true,
    cumplio,
    presupuestado,
    gastado,
    evaluadoEn: serverTimestamp(),
  });

  if (cumplio) {
    const puntos = Math.round(presupuestado * 0.05);
    if (puntos > 0) {
      await otorgarPuntos(`Cumpliste el presupuesto de la quincena (${periodoKey})`, puntos, "cumplimientoPresupuesto");
    }
  }
}

// Detecta si sobró una cantidad significativa de dinero en una quincena ya
// cerrada (presupuestado - gastado), después de cumplir las obligaciones. Si
// el excedente supera el umbral, guarda una sugerencia genérica para que se
// muestre como notificación. No recomienda instrumentos específicos, solo
// categorías generales (fondo de emergencia, ahorro, inversión).
export async function evaluarExcedenteQuincena(periodoKey, presupuestado, gastado) {
  if (!presupuestado || presupuestado <= 0) return;
  const ref = doc(db, "sugerenciasInversion", periodoKey);
  const snap = await getDoc(ref);
  if (snap.exists()) return; // ya evaluada antes, no repetir

  const excedente = Math.round((presupuestado - gastado) * 100) / 100;
  const umbral = Math.max(1000, presupuestado * 0.1);

  await setDoc(ref, {
    evaluado: true,
    excedente,
    superaUmbral: excedente >= umbral,
    presupuestado,
    gastado,
    evaluadoEn: serverTimestamp(),
  });
}

export function watchSugerenciasInversion(onChange, onError) {
  return onSnapshot(
    query(collection(db, "sugerenciasInversion"), orderBy("evaluadoEn", "desc")),
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => onError && onError(err)
  );
}

export function watchPuntos(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "puntos"),
    (snap) => onChange(snap.exists() ? snap.data().total || 0 : 0),
    (err) => onError && onError(err)
  );
}

export function watchPuntosHistorial(onChange, onError) {
  return onSnapshot(
    query(collection(db, "puntosHistorial"), orderBy("createdAt", "desc"), limit(200)),
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => onError && onError(err)
  );
}

// Canjea puntos acumulados: libera ese monto (1 punto = $1) como presupuesto
// extra en una categoría de gasto variable, para una quincena específica
// (normalmente del mes siguiente). Lee y suma sobre el valor ya presupuestado
// en esa celda, en vez de sobreescribirlo.
export function watchCategoriasPuntosConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "categoriasPuntos"),
    (snap) => onChange(snap.exists() ? snap.data().nombres || [] : []),
    (err) => onError && onError(err)
  );
}

export async function saveCategoriasPuntosConfig(nombres) {
  await setDoc(doc(db, "config", "categoriasPuntos"), { nombres: nombres || [] });
}

export function watchTopesAjusteConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "topesAjusteAutomatico"),
    (snap) => onChange(snap.exists() ? snap.data().topes || {} : {}),
    (err) => onError && onError(err)
  );
}

export async function saveTopeAjuste(categoria, monto) {
  const montoNum = monto === null || monto === "" ? null : Number(monto);
  if (montoNum === null || !Number.isFinite(montoNum) || montoNum <= 0) {
    await updateDoc(doc(db, "config", "topesAjusteAutomatico"), { [`topes.${categoria}`]: deleteField() }).catch(async () => {
      // El doc puede no existir aún; en ese caso no hay nada que borrar.
    });
    return;
  }
  await setDoc(doc(db, "config", "topesAjusteAutomatico"), { topes: { [categoria]: montoNum } }, { merge: true });
}

export function watchAjustesPresupuestoHistorial(onChange, onError) {
  return onSnapshot(
    query(collection(db, "ajustesPresupuestoHistorial"), orderBy("createdAt", "desc"), limit(100)),
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => onError && onError(err)
  );
}

// Revisa, para una quincena YA CERRADA, cada categoría con un tope
// configurado que se haya excedido, y ajusta automáticamente el presupuesto
// de la PRÓXIMA quincena a lo que realmente se gastó (sin pasar del tope).
// Protegido contra doble-ejecución con un documento por periodo, igual que la
// evaluación de cumplimiento general.
export async function evaluarAjustesPresupuesto(periodoKey, gastoPorCategoria, presupuestoPorCategoria, topes, destino, categoriasGasto = []) {
  const ref = doc(db, "presupuestoAjustesEvaluados", periodoKey);
  const snap = await getDoc(ref);
  if (snap.exists()) return;
  await setDoc(ref, { evaluado: true, evaluadoEn: serverTimestamp() });

  const categoriasMap = {};
  (categoriasGasto || []).forEach((c) => {
    categoriasMap[c.nombre] = c;
  });

  for (const categoria of Object.keys(topes || {})) {
    // Los gastos fijos no tienen tope de ajuste; son obligaciones acordadas de monto fijo
    const catObj = categoriasMap[categoria];
    const esFijo =
      catObj?.clasificacion === "Fijo" ||
      catObj?.tipoGastoChecklist === "pago_unico" ||
      /^(estacionamiento|parqueo|alquiler|renta|mantenimiento|colegiatura|universidad|colegio|gym|gimnasio|internet|telefono|celular|seguro|cuota|vivienda|servicios)/i.test(categoria);
    if (esFijo) continue;

    const tope = Number(topes[categoria]);
    if (!Number.isFinite(tope) || tope <= 0) continue;
    const gastado = Number(gastoPorCategoria[categoria]) || 0;
    const presupuestado = Number(presupuestoPorCategoria[categoria]) || 0;
    if (gastado <= presupuestado) continue; // no se excedió, nada que ajustar

    const nuevoMonto = Math.min(Math.round(gastado), tope);

    const presupuestoSnap = await getDoc(doc(db, "presupuestos", String(destino.year)));
    const valorActualDestino = presupuestoSnap.exists()
      ? presupuestoSnap.data()?.[categoria]?.[String(destino.month)]?.[destino.quincena] || 0
      : 0;
    if (nuevoMonto <= valorActualDestino) continue; // no bajamos un presupuesto ya mayor

    await setDoc(
      doc(db, "presupuestos", String(destino.year)),
      { [categoria]: { [String(destino.month)]: { [destino.quincena]: nuevoMonto } } },
      { merge: true }
    );

    await addDoc(collection(db, "ajustesPresupuestoHistorial"), {
      categoria,
      periodoOrigen: periodoKey,
      montoAnterior: valorActualDestino,
      montoNuevo: nuevoMonto,
      gastado,
      tope,
      createdAt: serverTimestamp(),
    });
  }
}

// Si una tarjeta con TAE configurada no fue saldada dentro de su plazo de
// gracia (días desde el corte), suma automáticamente al saldo actual el
// interés mensual (TAE/12) sobre el saldo, más la mora configurada (si hay).
// Protegido contra doble-aplicación con un documento por ciclo (tarjeta +
// mes de corte).
export async function evaluarInteresYMoraTarjeta(tarjetaId, cicloKey, saldoActual, tasaTAE, montoMora) {
  const ref = doc(db, "tarjetaCiclosEvaluados", `${tarjetaId}_${cicloKey}`);
  const snap = await getDoc(ref);
  if (snap.exists()) return;
  await setDoc(ref, { evaluado: true, evaluadoEn: serverTimestamp() });

  if (!saldoActual || saldoActual <= 0) return; // nada pendiente, no genera cargos

  const tasaMensual = (Number(tasaTAE) || 0) / 100 / 12;
  const interes = Math.round(saldoActual * tasaMensual * 100) / 100;
  const mora = Number(montoMora) || 0;
  if (interes <= 0 && mora <= 0) return;

  const nuevoSaldo = saldoActual + interes + mora;

  await updateDoc(doc(db, "tarjetas", tarjetaId), { saldoActual: nuevoSaldo });
  try {
    const tSnap = await getDoc(doc(db, "tarjetas", tarjetaId));
    if (tSnap.exists()) {
      await syncTarjetaToBankBalances({ id: tarjetaId, ...tSnap.data(), saldoActual: nuevoSaldo });
    }
  } catch (err) {
    console.warn("No se pudo reflejar interés/mora en Balances Banco Popular:", err);
  }

  await addDoc(collection(db, "tarjetaCargosHistorial"), {
    tarjetaId,
    cicloKey,
    interes,
    mora,
    saldoAnterior: saldoActual,
    saldoNuevo: nuevoSaldo,
    createdAt: serverTimestamp(),
  });
}

// Días de cobro configurables (por defecto 15 y 30), usados por la nueva
// función de clasificación de quincena en lib/quincenaConfig.js.
export function watchDiasCobroConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "diasCobro"),
    (snap) => onChange(snap.exists() && snap.data().dias?.length ? snap.data().dias : [15, 30]),
    (err) => onError && onError(err)
  );
}

export async function saveDiasCobroConfig(dias) {
  const limpio = [...new Set((dias || []).map((d) => parseInt(d, 10)).filter((d) => Number.isFinite(d) && d >= 1 && d <= 31))].sort((a, b) => a - b);
  if (limpio.length === 0) throw new Error("Debes tener al menos un día de cobro válido (1-31)");
  await setDoc(doc(db, "config", "diasCobro"), { dias: limpio });
}

// Reportes inmutables de ingreso neto por quincena (tarea asignada a Sofía · Asistente Personal).
// Una vez reportado el ingreso neto de una quincena, se guarda en Firestore mediante transacción
// y no puede sobrescribirse ni modificarse.
export function watchIngresosQuincenaReportados(onChange, onError) {
  return onSnapshot(
    getCol("ingresosQuincenaReportados"),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => {
          const ya = Number(a.year) || 0;
          const yb = Number(b.year) || 0;
          if (yb !== ya) return yb - ya;
          const ma = Number(a.month) || 0;
          const mb = Number(b.month) || 0;
          if (mb !== ma) return mb - ma;
          return String(b.quincena || "").localeCompare(String(a.quincena || ""));
        });
      onChange(items);
    },
    (err) => onError && onError(err)
  );
}

export async function reportarIngresoNetoQuincena({
  year,
  month,
  quincena,
  montoNeto,
  fechaCobro = null,
  notas = "",
  montoEstimadoPrevio = null,
}) {
  const y = Number(year);
  const m = Number(month);
  const q = String(quincena || "").trim().toUpperCase();
  const monto = Math.round(Number(montoNeto) * 100) / 100;

  if (!Number.isInteger(y) || y < 2020 || y > 2100) {
    throw new Error("Año de quincena inválido.");
  }
  if (!Number.isInteger(m) || m < 1 || m > 12) {
    throw new Error("Mes de quincena inválido.");
  }
  if (!/^Q\d+$/.test(q)) {
    throw new Error("Quincena inválida.");
  }
  if (!Number.isFinite(monto) || monto <= 0 || monto > 100_000_000) {
    throw new Error("Ingresa un monto neto válido mayor a 0.");
  }

  const periodoKey = `${y}-${m}-${q}`;
  const docRef = getDocRef("ingresosQuincenaReportados", periodoKey);
  const notasLimpias = String(notas || "").trim().slice(0, 240);

  await runTransaction(db, async (tx) => {
    const existing = await tx.get(docRef);
    if (existing.exists()) {
      throw new Error(
        "El ingreso neto de esta quincena ya fue reportado y quedó bloqueado. No puede modificarse."
      );
    }
    tx.set(docRef, {
      periodoKey,
      year: y,
      month: m,
      quincena: q,
      montoNeto: monto,
      montoEstimadoPrevio:
        Number.isFinite(Number(montoEstimadoPrevio)) && Number(montoEstimadoPrevio) > 0
          ? Math.round(Number(montoEstimadoPrevio) * 100) / 100
          : null,
      fechaCobro: typeof fechaCobro === "string" && /^\d{4}-\d{2}-\d{2}$/.test(fechaCobro) ? fechaCobro : null,
      notas: notasLimpias,
      bloqueado: true,
      inmutable: true,
      reportadoPorAgente: "asistente-personal",
      reportadoEn: serverTimestamp(),
      reportadoEnIso: new Date().toISOString(),
    });
  });

  return { periodoKey, year: y, month: m, quincena: q, montoNeto: monto, bloqueado: true };
}

// Actualización automática de precios de productos importados por URL — la
// Cloud Function programada (actualizarPreciosAutomatico) corre todos los
// días, pero solo hace el trabajo real según esta frecuencia configurada
// aquí, comparando contra la última vez que corrió.
export function watchActualizacionPreciosAutoConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "actualizacionPreciosAuto"),
    (snap) => onChange(snap.exists() ? snap.data() : { activo: false, frecuencia: "semanal" }),
    (err) => onError && onError(err)
  );
}

export async function saveActualizacionPreciosAutoConfig({ activo, frecuencia }) {
  await setDoc(doc(db, "config", "actualizacionPreciosAuto"), { activo: !!activo, frecuencia: frecuencia || "semanal" }, { merge: true });
}

export function watchTarjetaCargosHistorial(onChange, onError) {
  return onSnapshot(
    query(collection(db, "tarjetaCargosHistorial"), orderBy("createdAt", "desc")),
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => onError && onError(err)
  );
}

export async function canjearPuntos({ montoACanjear, year, month, quincena, categoria, topeCategoria, ingresoQuincenalFijo, nota }) {
  const monto = Math.round(Number(montoACanjear) || 0);
  if (monto <= 0) throw new Error("El monto a canjear debe ser mayor a cero");

  const categoriasPuntosSnap = await getDoc(doc(db, "config", "categoriasPuntos"));
  const categoriasQueGeneranPuntos = categoriasPuntosSnap.exists() ? categoriasPuntosSnap.data().nombres || [] : [];
  if (categoriasQueGeneranPuntos.includes(categoria)) {
    throw new Error("No puedes canjear puntos hacia una categoría que también los genera");
  }

  const puntosSnap = await getDoc(doc(db, "config", "puntos"));
  const puntosDisponibles = puntosSnap.exists() ? puntosSnap.data().total || 0 : 0;
  if (monto > puntosDisponibles) throw new Error("No tienes suficientes puntos para ese canje");

  const presupuestoSnap = await getDoc(doc(db, "presupuestos", String(year)));
  const valorActual = presupuestoSnap.exists() ? presupuestoSnap.data()?.[categoria]?.[String(month)]?.[quincena] || 0 : 0;
  const nuevoValor = valorActual + monto;

  // No permitir que el canje haga que la categoría supere su tope
  // configurado en Configuración → "Tope de ajuste automático de
  // presupuesto" (el mismo usado para los ajustes automáticos por exceso).
  if (topeCategoria != null && Number.isFinite(topeCategoria) && topeCategoria > 0 && nuevoValor > topeCategoria) {
    throw new Error(`Ese canje haría que "${categoria}" supere su tope configurado (${formatMoneyErr(topeCategoria)})`);
  }

  // No permitir canjear, en total hacia esta misma quincena, más de lo que
  // realmente vas a percibir de ingreso fijo esa quincena (sin descontar
  // impuestos ni deducciones) — evita desbloquear más gasto del que tu
  // ingreso real puede sostener, sin importar cuántos puntos tengas.
  const destinoPeriodoKey = `${year}-${month}-${quincena}`;
  if (ingresoQuincenalFijo != null && Number.isFinite(ingresoQuincenalFijo) && ingresoQuincenalFijo > 0) {
    const canjesPreviosSnap = await getDocs(
      query(collection(db, "puntosHistorial"), where("destinoPeriodoKey", "==", destinoPeriodoKey))
    );
    const totalYaCanjeadoDestino = canjesPreviosSnap.docs.reduce((s, d) => s + Math.abs(Number(d.data().puntos) || 0), 0);
    if (totalYaCanjeadoDestino + monto > ingresoQuincenalFijo) {
      const disponible = Math.max(ingresoQuincenalFijo - totalYaCanjeadoDestino, 0);
      throw new Error(`No puedes canjear más de tu ingreso fijo de esa quincena. Disponible: ${formatMoneyErr(disponible)}`);
    }
  }

  await setDoc(
    doc(db, "presupuestos", String(year)),
    { [categoria]: { [String(month)]: { [quincena]: nuevoValor } } },
    { merge: true }
  );

  await addDoc(collection(db, "puntosHistorial"), {
    motivo: `Canje: $${monto} liberados para "${categoria}"${nota ? ` — ${nota}` : ""}`,
    puntos: -monto,
    tipo: "canje",
    fecha: new Date().toISOString().slice(0, 10),
    destinoPeriodoKey,
    categoria,
    year,
    month,
    quincena,
    monto,
    nota: nota || "",
    revertido: false,
    createdAt: serverTimestamp(),
  });
  await setDoc(doc(db, "config", "puntos"), { total: increment(-monto) }, { merge: true });
}

// Deshace un canje ya hecho: le quita el monto de vuelta al presupuesto de
// esa categoría/quincena, y devuelve los puntos gastados — deja el registro
// marcado como "revertido" (no se borra) para conservar el historial.
export async function revertirCanje(canjeId) {
  const canjeRef = doc(db, "puntosHistorial", canjeId);
  const canjeSnap = await getDoc(canjeRef);
  if (!canjeSnap.exists()) throw new Error("No se encontró ese canje");
  const c = canjeSnap.data();
  if (c.tipo !== "canje") throw new Error("Ese registro no es un canje");
  if (c.revertido) throw new Error("Ese canje ya había sido revertido");
  if (c.monto == null || c.categoria == null || c.year == null || c.month == null || c.quincena == null) {
    throw new Error("Este canje es de antes de que se pudiera revertir automáticamente — no tiene todos los datos necesarios. Ajusta el presupuesto y tus puntos manualmente si hace falta.");
  }

  const presupuestoSnap = await getDoc(doc(db, "presupuestos", String(c.year)));
  const valorActual = presupuestoSnap.exists() ? presupuestoSnap.data()?.[c.categoria]?.[String(c.month)]?.[c.quincena] || 0 : 0;
  const nuevoValor = Math.max(0, valorActual - c.monto);
  console.log("[revertirCanje] datos del canje:", { categoria: c.categoria, year: c.year, month: c.month, quincena: c.quincena, monto: c.monto });
  console.log("[revertirCanje] presupuesto leído:", { valorActual, nuevoValor });

  // No permitir revertir si ya se gastó (con movimientos reales) más de lo
  // que quedaría presupuestado después de quitar el canje — evitaría dejar
  // la categoría "en rojo" retroactivamente por algo que ya se gastó.
  const diasCobroSnap = await getDoc(doc(db, "config", "diasCobro"));
  const diasCobroConfig = diasCobroSnap.exists() ? diasCobroSnap.data() : null;
  const { fechaInicio, fechaFin } = rangoFechasQuincenaConfigurado(c.year, c.month, c.quincena, diasCobroConfig);

  const movimientosSnap = await getDocs(query(collection(db, "movimientos"), where("category", "==", c.categoria)));
  const gastadoEnQuincena = movimientosSnap.docs.reduce((s, d) => {
    const m = d.data();
    if (m.type !== "Gasto" || !m.date || m.date < fechaInicio || m.date > fechaFin) return s;
    return s + (Number(m.amount) || 0);
  }, 0);

  if (gastadoEnQuincena > nuevoValor) {
    throw new Error(
      `No se puede revertir: ya gastaste ${formatMoneyErr(gastadoEnQuincena)} en "${c.categoria}" esa quincena, y el presupuesto quedaría en ${formatMoneyErr(nuevoValor)} sin este canje.`
    );
  }

  await setDoc(
    doc(db, "presupuestos", String(c.year)),
    { [c.categoria]: { [String(c.month)]: { [c.quincena]: nuevoValor } } },
    { merge: true }
  );
  console.log("[revertirCanje] presupuesto actualizado correctamente a:", nuevoValor);
  await setDoc(doc(db, "config", "puntos"), { total: increment(c.monto) }, { merge: true });
  await updateDoc(canjeRef, { revertido: true });
}

// Ajuste manual de puntos — para corregir el total a mano si algo salió mal
// (ej. un canje que falló a medias). No aplica multiplicadores ni ninguna
// otra lógica automática, solo suma o resta exactamente el monto indicado.
export async function ajustarPuntosManual(motivo, monto) {
  const montoNum = Math.round(Number(monto) || 0);
  if (montoNum === 0) throw new Error("El ajuste no puede ser cero");
  await addDoc(collection(db, "puntosHistorial"), {
    motivo: motivo?.trim() || "Ajuste manual",
    puntos: montoNum,
    tipo: "ajusteManual",
    fecha: new Date().toISOString().slice(0, 10),
    createdAt: serverTimestamp(),
  });
  await setDoc(doc(db, "config", "puntos"), { total: increment(montoNum) }, { merge: true });
}

// Arreglo puntual, de una sola vez: el 5-sep-2026 una reversión de canje de
// 1000 puntos falló a medias (el canje quedó marcado "Revertido" pero los
// 1000 puntos nunca se devolvieron, por un canje viejo sin los campos
// necesarios). Se aplica automáticamente la primera vez que corre después
// de este cambio, y queda marcado para no volver a aplicarse dos veces.
export async function aplicarArregloPuntosPerdidos_20260905() {
  const flagRef = doc(db, "config", "fixPuntos20260905");
  const flagSnap = await getDoc(flagRef);
  if (flagSnap.exists() && flagSnap.data().aplicado) return;

  await addDoc(collection(db, "puntosHistorial"), {
    motivo: "Corrección automática: recuperación de 1000 puntos de una reversión de canje que falló a medias",
    puntos: 1000,
    tipo: "ajusteManual",
    fecha: new Date().toISOString().slice(0, 10),
    createdAt: serverTimestamp(),
  });
  await setDoc(doc(db, "config", "puntos"), { total: increment(1000) }, { merge: true });
  await setDoc(flagRef, { aplicado: true, aplicadoEn: serverTimestamp() });
}

// Recalcula el total de puntos DESDE CERO, sumando todo el historial real
// (puntosHistorial), en vez de confiar en el contador acumulado que puede
// haberse corrompido por un error a medias. Los canjes marcados "revertido"
// se excluyen de la suma (se tratan como si nunca hubieran restado puntos),
// ya que su reversión no generó una línea de historial propia. Se usa como
// arreglo de una sola vez para corregir el total tras el bug de reversión.
export async function recalcularPuntosTotal_fix20260905() {
  const flagRef = doc(db, "config", "fixPuntosRecalculo20260905");
  const flagSnap = await getDoc(flagRef);
  if (flagSnap.exists() && flagSnap.data().aplicado) return;

  const historialSnap = await getDocs(collection(db, "puntosHistorial"));
  let total = 0;
  for (const d of historialSnap.docs) {
    const h = d.data();
    if (h.tipo === "canje" && h.revertido) continue;
    total += Number(h.puntos) || 0;
  }

  await setDoc(doc(db, "config", "puntos"), { total }, { merge: true });
  await setDoc(flagRef, { aplicado: true, aplicadoEn: serverTimestamp(), totalRecalculado: total });
}

function formatMoneyErr(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Calcula, a partir de una fecha de inicio, la lista de quincenas
// consecutivas (year, month, quincena) donde caerá cada cuota.
// Si empezarProximaQuincena es true, salta la quincena actual e inicia en la siguiente.
export function calcularQuincenasConsecutivas(fechaInicio, cantidad, empezarProximaQuincena = false) {
  const [y, m, d] = (fechaInicio || todayStr()).split("-").map(Number);
  let year = y;
  let month = m;
  let quincena = d >= 15 ? "Q2" : "Q1";

  const avanzar = () => {
    if (quincena === "Q1") {
      quincena = "Q2";
    } else {
      quincena = "Q1";
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
  };

  if (empezarProximaQuincena) {
    avanzar();
  }

  const lista = [];
  for (let i = 0; i < cantidad; i++) {
    lista.push({ year, month, quincena });
    avanzar();
  }
  return lista;
}

// Registra una compra prorateada: divide el monto total en N cuotas iguales
// (la última absorbe el redondeo) y suma cada cuota al presupuesto de la
// categoría indicada, en quincenas consecutivas a partir de la fecha de
// compra (o de la próxima quincena si empezarProximaQuincena = true).
export async function addCompraProrateada({
  nombre,
  montoTotal,
  cuotas,
  categoria,
  fechaInicio,
  productoId,
  paquetesInventario,
  unidadesInventario,
  empezarProximaQuincena = false,
  origen = null,
  entidadNombre = null,
  descuentoPct = 0,
  montoOriginal = null,
}) {
  const total = Math.round((Number(montoTotal) || 0) * 100) / 100;
  const numCuotas = Math.max(1, parseInt(cuotas, 10) || 1);
  if (total <= 0) throw new Error("El monto total debe ser mayor a cero");

  const montoCuotaBase = Math.round((total / numCuotas) * 100) / 100;
  const quincenas = calcularQuincenasConsecutivas(fechaInicio || todayStr(), numCuotas, empezarProximaQuincena);

  const cuotasDetalle = quincenas.map((q, i) => {
    const esUltima = i === numCuotas - 1;
    const montoAcumuladoPrevio = montoCuotaBase * i;
    const monto = esUltima ? Math.round((total - montoAcumuladoPrevio) * 100) / 100 : montoCuotaBase;
    return { ...q, monto };
  });

  // Suma cada cuota al presupuesto de su quincena correspondiente, agrupando
  // las escrituras por año para minimizar operaciones.
  const porAño = {};
  for (const c of cuotasDetalle) {
    if (!porAño[c.year]) porAño[c.year] = [];
    porAño[c.year].push(c);
  }
  for (const [year, lista] of Object.entries(porAño)) {
    const presupuestoSnap = await getDoc(doc(db, "presupuestos", year));
    const data = presupuestoSnap.exists() ? presupuestoSnap.data() : {};
    const merge = {};
    for (const c of lista) {
      const valorActual = data?.[categoria]?.[String(c.month)]?.[c.quincena] || 0;
      if (!merge[categoria]) merge[categoria] = {};
      if (!merge[categoria][String(c.month)]) merge[categoria][String(c.month)] = {};
      merge[categoria][String(c.month)][c.quincena] = valorActual + c.monto;
    }
    await setDoc(doc(db, "presupuestos", year), merge, { merge: true });
  }

  const docRef = await addDoc(collection(db, "comprasProrateadas"), {
    nombre: nombre || "Compra prorateada",
    montoTotal: total,
    cuotas: numCuotas,
    montoCuota: montoCuotaBase,
    categoria,
    fechaInicio: fechaInicio || todayStr(),
    cuotasDetalle,
    productoId: productoId || null,
    paquetesInventario: paquetesInventario || null,
    unidadesInventario: unidadesInventario || null,
    empezarProximaQuincena: !!empezarProximaQuincena,
    origen: origen || null,
    entidadNombre: entidadNombre || null,
    descuentoPct: Number(descuentoPct) || 0,
    montoOriginal: montoOriginal != null ? Math.round((Number(montoOriginal) || 0) * 100) / 100 : null,
    createdAt: serverTimestamp(),
  });
  return docRef;
}

// Aprueba un pedido de farmacia (ej. Farmacia Los Hidalgos vía nómina):
// aplica el descuento configurado (10% por defecto), suma las unidades al
// inventario del producto, genera automáticamente la compra prorateada en 4
// quincenas partiendo de la próxima quincena y marca el pedido como aprobado.
export async function aprobarPedidoFarmaciaNomina({
  producto,
  entidadNombre = "Farmacia Los Hidalgos",
  cantidad = 1,
  montoBruto = 0,
  descuentoPct = 10,
  cuotas = 4,
  categoria,
  compraViaNomina = true,
  sumarInventario = true,
  fecha = todayStr(),
}) {
  if (!producto?.id) throw new Error("Producto no válido");
  const cant = Math.max(1, parseInt(cantidad, 10) || 1);
  const bruto = Math.round((Number(montoBruto) || 0) * 100) / 100;
  const pct = compraViaNomina ? Math.max(0, Math.min(100, Number(descuentoPct) || 0)) : 0;
  const totalNeto = Math.round((bruto * (1 - pct / 100)) * 100) / 100;
  const numCuotas = compraViaNomina ? Math.max(1, parseInt(cuotas, 10) || 4) : 1;

  if (compraViaNomina && totalNeto <= 0) {
    throw new Error("Indica el monto del pedido para generar la compra prorateada.");
  }

  const unidadesPorPaq = Math.max(1, Number(producto.unidadesPorPaquete) || 1);
  const unidadesNuevas = sumarInventario ? cant * unidadesPorPaq : null;

  let compraProrateadaId = null;
  if (compraViaNomina && totalNeto > 0) {
    const etiquetaDesc = pct > 0 ? ` · Nómina -${pct}%` : " · Nómina";
    const docPror = await addCompraProrateada({
      nombre: `${producto.name} (${entidadNombre}${etiquetaDesc})`,
      montoTotal: totalNeto,
      montoOriginal: bruto,
      descuentoPct: pct,
      cuotas: numCuotas,
      categoria: categoria || producto.category || "Salud",
      fechaInicio: fecha,
      productoId: producto.id,
      paquetesInventario: sumarInventario ? cant : null,
      unidadesInventario: unidadesNuevas,
      empezarProximaQuincena: true,
      origen: "nomina_farmacia",
      entidadNombre,
    });
    compraProrateadaId = docPror.id;
  }

  const updates = {
    ultimoPedidoAutomatico: {
      ...(producto.ultimoPedidoAutomatico || {}),
      estado: "aprobado",
      fechaAprobacion: new Date().toISOString(),
      cantidad: cant,
      entidadName: entidadNombre,
      compraViaNomina: !!compraViaNomina,
      descuentoPct: pct,
      montoBruto: bruto,
      totalNeto,
      cuotasNomina: numCuotas,
      cuotaQuincenal: Math.round((totalNeto / numCuotas) * 100) / 100,
      compraProrateadaId,
    },
  };

  if (sumarInventario) {
    const unidadesCalculadas = unidadesRestantesProducto(producto);
    const unidadesActuales = unidadesCalculadas != null
      ? unidadesCalculadas
      : Math.max(0, Number(producto.unidadesDisponibles) || 0);
    updates.fechaInicio = fecha;
    updates.unidadesDisponibles = Math.round((unidadesActuales + unidadesNuevas) * 100) / 100;
    updates.seguimiento = true;
    updates.unidadesPorPaquete = unidadesPorPaq;
    updates.consumoDiario = Number(producto.consumoDiario) || 1;
  }

  await updateDoc(doc(db, "productos", producto.id), updates);

  return { compraProrateadaId, totalNeto, cuotaQuincenal: Math.round((totalNeto / numCuotas) * 100) / 100 };
}

export function watchComprasProrateadas(onChange, onError) {
  return onSnapshot(
    query(collection(db, "comprasProrateadas"), orderBy("createdAt", "desc")),
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => onError && onError(err)
  );
}

// Elimina una compra prorateada y revierte los montos que había sumado al
// presupuesto de cada quincena afectada.
export async function deleteCompraProrateada(id, compra) {
  const porAño = {};
  for (const c of compra.cuotasDetalle || []) {
    if (!porAño[c.year]) porAño[c.year] = [];
    porAño[c.year].push(c);
  }
  for (const [year, lista] of Object.entries(porAño)) {
    const presupuestoSnap = await getDoc(doc(db, "presupuestos", year));
    if (!presupuestoSnap.exists()) continue;
    const data = presupuestoSnap.data();
    const merge = {};
    for (const c of lista) {
      const valorActual = data?.[compra.categoria]?.[String(c.month)]?.[c.quincena] || 0;
      const nuevoValor = Math.max(valorActual - c.monto, 0);
      if (!merge[compra.categoria]) merge[compra.categoria] = {};
      if (!merge[compra.categoria][String(c.month)]) merge[compra.categoria][String(c.month)] = {};
      merge[compra.categoria][String(c.month)][c.quincena] = nuevoValor;
    }
    await setDoc(doc(db, "presupuestos", year), merge, { merge: true });
  }

  // Si la compra había sumado stock al inventario, descuenta esas unidades
  if (compra.productoId && compra.unidadesInventario) {
    try {
      const prodRef = doc(db, "productos", compra.productoId);
      const prodSnap = await getDoc(prodRef);
      if (prodSnap.exists()) {
        const prodData = prodSnap.data();
        const unidadesCalculadas = unidadesRestantesProducto(prodData);
        const disponiblesHoy = unidadesCalculadas != null ? unidadesCalculadas : (Number(prodData.unidadesDisponibles) || 0);
        const nuevoDisponibles = Math.max(0, disponiblesHoy - compra.unidadesInventario);
        await updateDoc(prodRef, {
          fechaInicio: todayStr(),
          unidadesDisponibles: nuevoDisponibles,
        });
      }
    } catch (err) {
      console.error("Error al revertir inventario de compra prorateada:", err);
    }
  }

  await deleteDoc(doc(db, "comprasProrateadas", id));
}

// Cambia la fecha de un movimiento, exigiendo un motivo de justificación.
// Guarda un historial de cambios (no sobreescribe el motivo anterior).
export async function updateMovimientoFecha(id, nuevaFecha, motivo, fechaAnterior) {
  const motivoLimpio = (motivo || "").trim();
  if (!motivoLimpio) throw new Error("Debes justificar el cambio de fecha");
  await updateDoc(doc(db, "movimientos", id), {
    date: nuevaFecha,
    historialCambiosFecha: arrayUnion({
      fechaAnterior: fechaAnterior || null,
      fechaNueva: nuevaFecha,
      motivo: motivoLimpio,
      cambiadoEn: new Date().toISOString(),
    }),
  });
}

export async function updateMovimientoFactura(
  id,
  { amount, date, description, category, metodoPago, cuentaOrigenId, cuentaOrigenNombre }
) {
  const payload = {
    updatedAt: serverTimestamp(),
  };
  if (Number.isFinite(Number(amount)) && Number(amount) > 0) {
    payload.amount = Number(amount);
  }
  if (date) payload.date = date;
  if (description) payload.description = description;
  if (category) payload.category = category;
  if (metodoPago) payload.metodoPago = metodoPago;
  if (cuentaOrigenId !== undefined) payload.cuentaOrigenId = cuentaOrigenId || null;
  if (cuentaOrigenNombre !== undefined) payload.cuentaOrigenNombre = cuentaOrigenNombre || "";
  await updateDoc(doc(db, "movimientos", id), payload);
}

// Igual que updateMovimientoFecha, pero para corregir el MONTO de un
// movimiento ya registrado (ej. si se puso un monto menor al real) — exige
// un motivo y guarda el historial del cambio, sin borrar/recrear el
// movimiento (conserva su id, fecha, y cualquier vínculo con préstamos,
// tarjetas, o el checklist).
export async function updateMovimientoMonto(id, nuevoMonto, motivo, montoAnterior) {
  const motivoLimpio = (motivo || "").trim();
  if (!motivoLimpio) throw new Error("Debes justificar el cambio de monto");
  const montoNum = Number(nuevoMonto);
  if (!Number.isFinite(montoNum) || montoNum <= 0) throw new Error("El monto debe ser un número mayor a 0");

  const movRef = doc(db, "movimientos", id);
  const movSnap = await getDoc(movRef);
  if (movSnap.exists()) {
    const mov = movSnap.data();
    if (mov.type === "Gasto" && mov.category) {
      const prevAmt = Number(mov.amount) || 0;
      const diff = montoNum - prevAmt;
      if (diff > 0) {
        const check = await verificarYPrepararPuntosNoEsencial({
          category: mov.category,
          amount: diff,
          date: mov.date,
          monedaTarjeta: mov.monedaTarjeta,
        });
        if (check.esNoEsencial && check.puntosNecesarios > 0) {
          await setDoc(doc(db, "config", "puntos"), { total: increment(-check.puntosNecesarios) }, { merge: true });
          await addDoc(collection(db, "puntosHistorial"), {
            motivo: `Ajuste de gasto no esencial: "${mov.category}" (+${formatMoneyErr(diff)})`,
            puntos: -check.puntosNecesarios,
            tipo: "usoNoEsencial",
            movimientoId: id,
            categoria: mov.category,
            year: check.q.year,
            month: check.q.month,
            quincena: check.q.quincena,
            monto: check.puntosNecesarios,
            presupuestoAumentado: check.puntosNecesarios,
            revertido: false,
            fecha: mov.date || new Date().toISOString().slice(0, 10),
            createdAt: serverTimestamp(),
          });
          const presRef = doc(db, "presupuestos", String(check.q.year));
          const presSnap = await getDoc(presRef);
          const valActual = presSnap.exists() ? Number(presSnap.data()?.[mov.category]?.[String(check.q.month)]?.[check.q.quincena] || 0) : 0;
          await setDoc(
            presRef,
            { [mov.category]: { [String(check.q.month)]: { [check.q.quincena]: valActual + check.puntosNecesarios } } },
            { merge: true }
          );
        }
      }
    }
  }

  await updateDoc(movRef, {
    amount: montoNum,
    historialCambiosMonto: arrayUnion({
      montoAnterior: montoAnterior != null ? Number(montoAnterior) : null,
      montoNuevo: montoNum,
      motivo: motivoLimpio,
      cambiadoEn: new Date().toISOString(),
    }),
  });

  if (movSnap.exists()) {
    const mov = movSnap.data();
    if (mov?.category === "Pago de préstamo" && mov?.prestamoId) {
      syncPrestamoToBankBalances(mov.prestamoId).catch((err) =>
        console.warn("No se pudo reflejar el ajuste del pago en Balances Banco Popular:", err)
      );
    }
    const cuentasAfectadas = [...new Set([mov?.cuentaId, mov?.cuentaOrigenId].filter(Boolean))];
    for (const cid of cuentasAfectadas) {
      syncCuentaToBankBalances(cid).catch((err) =>
        console.warn("No se pudo reflejar el ajuste de cuenta en Balances Banco Popular:", err)
      );
    }
  }
}

// Marca una lista de consumos de tarjeta (movimientos de tipo Gasto con
// tarjeta) como pagados, vinculándolos al pago que los saldó — se usa al
// registrar un "Pago de tarjeta" y elegir cuáles consumos pendientes cubre.
export async function marcarConsumosComoPagados(movimientoIds, pagoId) {
  await Promise.all(
    movimientoIds.map((id) => updateDoc(doc(db, "movimientos", id), { pagado: true, pagoTarjetaId: pagoId || null }))
  );
}

export async function deleteMovimiento(id, motivo) {
  // Guarda un registro de auditoría con los datos del movimiento y el
  // motivo de eliminación, antes de borrarlo — para poder revisar después
  // por qué se eliminó algo, si hace falta.
  try {
    const movSnap = await getDoc(doc(db, "movimientos", id));
    if (movSnap.exists()) {
      await addDoc(collection(db, "movimientosEliminados"), {
        movimientoOriginal: movSnap.data(),
        movimientoId: id,
        motivo: motivo || "",
        eliminadoEn: serverTimestamp(),
      });
    }
  } catch (err) {
    console.error("No se pudo guardar el registro de auditoría de eliminación:", err);
  }

  // Si este movimiento había generado o consumido puntos, los revierte antes
  // de eliminarlo (incluyendo el cupo liberado en presupuesto si fue gasto no esencial).
  try {
    const puntosSnap = await getDocs(query(collection(db, "puntosHistorial"), where("movimientoId", "==", id)));
    for (const d of puntosSnap.docs) {
      const h = d.data();
      const puntosOtorgados = h.puntos || 0;
      if (puntosOtorgados !== 0) {
        await setDoc(doc(db, "config", "puntos"), { total: increment(-puntosOtorgados) }, { merge: true });
      }
      if (h.presupuestoAumentado > 0 && h.year && h.month && h.quincena && h.categoria) {
        const presRef = doc(db, "presupuestos", String(h.year));
        const presSnap = await getDoc(presRef);
        if (presSnap.exists()) {
          const valActual = Number(presSnap.data()?.[h.categoria]?.[String(h.month)]?.[h.quincena] || 0);
          const nuevoVal = Math.max(0, valActual - Number(h.presupuestoAumentado));
          await setDoc(
            presRef,
            { [h.categoria]: { [String(h.month)]: { [h.quincena]: nuevoVal } } },
            { merge: true }
          );
        }
      }
      await deleteDoc(d.ref);
    }
  } catch (err) {
    console.error("No se pudieron revertir los puntos de este movimiento:", err);
  }

  // Si este movimiento acumuló puntos/millas en programas de lealtad, los revierte.
  try {
    await revertirLealtadPorMovimiento(id);
  } catch (err) {
    console.error("No se pudieron revertir los puntos de lealtad de este movimiento:", err);
  }

  // Si este movimiento se creó desde el Checklist de pagos, al eliminarlo se
  // desmarca ese ítem del checklist (vuelve a "pendiente"), para que no se
  // quede marcado como pagado sin que exista el movimiento real.
  try {
    const movSnap = await getDoc(doc(db, "movimientos", id));
    const origenChecklist = movSnap.exists() ? movSnap.data().origenChecklist : null;
    if (origenChecklist?.periodoKey && origenChecklist?.itemKey) {
      const checklistRef = doc(db, "checklistPagos", origenChecklist.periodoKey);
      const checklistSnap = await getDoc(checklistRef);
      const itemActual = checklistSnap.exists() ? checklistSnap.data()?.items?.[origenChecklist.itemKey] : null;
      if (itemActual) {
        await setDoc(
          checklistRef,
          { items: { [origenChecklist.itemKey]: { ...itemActual, pagado: false } } },
          { merge: true }
        );
      }
    }
  } catch (err) {
    console.error("No se pudo revertir el estado del checklist para este movimiento:", err);
  }

  // Si este movimiento era un pago de préstamo y el préstamo está en "Pagado",
  // NO se cambia el estado automáticamente: solo se calcula un aviso para que
  // el usuario decida si desea reactivarlo.
  let avisoPrestamoDescubierto = null;
  try {
    const movSnap = await getDoc(doc(db, "movimientos", id));
    const mov = movSnap.exists() ? movSnap.data() : null;
    if (mov && esMovimientoPagoPrestamo(mov) && mov.prestamoId) {
      const prestamoRef = doc(db, "prestamos", mov.prestamoId);
      const prestamoSnap = await getDoc(prestamoRef);
      if (prestamoSnap.exists()) {
        const p = { id: mov.prestamoId, ...prestamoSnap.data() };
        if (p.estado === "Pagado" && p.cerradoSinPago !== true) {
          const pagosSnap = await getDocs(
            query(collection(db, "movimientos"), where("prestamoId", "==", mov.prestamoId))
          );
          const movsSinEste = pagosSnap.docs
            .filter((d) => d.id !== id)
            .map((d) => ({ id: d.id, ...d.data() }));
          const cov = evaluarCoberturaPagosPrestamo(p, movsSinEste);
          if (!cov.cubierto) {
            avisoPrestamoDescubierto = {
              prestamoId: mov.prestamoId,
              numero: p.numero || "",
              nombre: p.numero || p.concepto || p.entidadName || "Préstamo",
              totalPagadoRestante: cov.totalPagado,
              totalAdeudado: cov.totalAdeudado,
              faltante: cov.faltante,
              faltanDatos: cov.faltanDatos,
              mensaje: cov.faltanDatos
                ? `Al eliminar este pago, no se puede confirmar que "${p.numero || p.concepto || "el préstamo"}" siga cubierto. Su estado no se cambió automáticamente.`
                : `Al eliminar este pago, "${p.numero || p.concepto || "el préstamo"}" ya no cubre el monto adeudado (faltan RD$ ${(cov.faltante || 0).toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}). Su estado sigue en "Pagado" para que tú decidas si reactivarlo.`,
            };
          }
        }
      }
    }
  } catch (err) {
    console.error("No se pudo evaluar la cobertura del préstamo tras eliminar este movimiento:", err);
  }

  // Si este movimiento generó un cofre de recompensa (por cancelar un
  // préstamo), se revierte el premio correspondiente antes de eliminarlo —
  // el bono de puntos extra ya se revierte con el bloque de puntos de
  // arriba (comparten el mismo movimientoId), aquí se manejan los otros 3
  // tipos de premio.
  try {
    const cofreRef = doc(db, "cofresGanados", `cofre_${id}`);
    const cofreSnap = await getDoc(cofreRef);
    if (cofreSnap.exists()) {
      const cofre = cofreSnap.data();
      if (cofre.premio === "multiplicador") {
        await setDoc(doc(db, "config", "recompensas"), { multiplicador: { activo: false } }, { merge: true });
      } else if (cofre.premio === "protectorRacha") {
        await setDoc(doc(db, "config", "recompensas"), { protectoresRacha: increment(-1) }, { merge: true });
      } else if (cofre.premio === "insignia" && cofre.detalle?.insignia) {
        await setDoc(doc(db, "config", "recompensas"), { insignias: arrayRemove(cofre.detalle.insignia) }, { merge: true });
      }
      await deleteDoc(cofreRef);
    }
  } catch (err) {
    console.error("No se pudo revertir el cofre de recompensa de este movimiento:", err);
  }

  let movAntesDeBorrar = null;
  try {
    const snapMov = await getDoc(doc(db, "movimientos", id));
    if (snapMov.exists()) movAntesDeBorrar = snapMov.data();
  } catch {}

  await deleteDoc(doc(db, "movimientos", id));

  if (movAntesDeBorrar?.category === "Pago de préstamo" && movAntesDeBorrar?.prestamoId) {
    syncPrestamoToBankBalances(movAntesDeBorrar.prestamoId).catch((err) =>
      console.warn("No se pudo actualizar el préstamo en Balances Banco Popular tras borrar movimiento:", err)
    );
  }
  const cuentasAfectadas = [...new Set([movAntesDeBorrar?.cuentaId, movAntesDeBorrar?.cuentaOrigenId].filter(Boolean))];
  for (const cid of cuentasAfectadas) {
    syncCuentaToBankBalances(cid).catch((err) =>
      console.warn("No se pudo actualizar la cuenta en Balances Banco Popular tras borrar movimiento:", err)
    );
  }

  return { avisoPrestamoDescubierto };
}

// Evalúa en modo SOLO LECTURA el estado de cobertura de un préstamo según sus
// movimientos reales de pago. Nunca cambia automáticamente el estado en Firestore.
export async function recalcularEstadoPrestamo(prestamoId) {
  const prestamoRef = doc(db, "prestamos", prestamoId);
  const prestamoSnap = await getDoc(prestamoRef);
  if (!prestamoSnap.exists()) throw new Error("No se encontró ese préstamo");
  const p = { id: prestamoId, ...prestamoSnap.data() };

  const pagosSnap = await getDocs(query(collection(db, "movimientos"), where("prestamoId", "==", prestamoId)));
  const movs = pagosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const cov = evaluarCoberturaPagosPrestamo(p, movs);

  return {
    estadoAnterior: p.estado,
    estadoNuevo: p.estado,
    totalPagado: cov.totalPagado,
    totalAPagar: cov.totalAdeudado || 0,
    cubierto: cov.cubierto,
    faltante: cov.faltante,
    faltanDatos: cov.faltanDatos,
    estadoManual: Boolean(p.estadoManual || p.marcadoPagadoManual),
  };
}

// Al iniciar la app ya NO se cambian estados de préstamos automáticamente.
// Se conserva la exportación para compatibilidad en App.jsx sin modificar documentos.
export async function verificarEstadoTodosPrestamos() {
  return [];
}

// Arreglo puntual, de una sola vez: el préstamo PT07 quedó marcado "Pagado"
// después de haberse eliminado el pago que lo saldaba (antes de que
// existiera la corrección automática en deleteMovimiento) — esto lo dejó
// bloqueado en el Checklist sin poder desmarcarse. Recalcula su estado real
// según sus movimientos actuales, una sola vez.
export async function aplicarArregloPrestamoPT07_20260906() {
  const flagRef = doc(db, "config", "fixPrestamoPT0720260906");
  const flagSnap = await getDoc(flagRef);
  if (flagSnap.exists() && flagSnap.data().aplicado) return;

  const prestamosSnap = await getDocs(query(collection(db, "prestamos"), where("numero", "==", "PT07")));
  if (!prestamosSnap.empty) {
    await recalcularEstadoPrestamo(prestamosSnap.docs[0].id);
  }
  await setDoc(flagRef, { aplicado: true, aplicadoEn: serverTimestamp() });
}

export function watchPrestamos(onChange, onError) {
  return onSnapshot(
    collection(db, "prestamos"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => {
        const aMicro = Boolean(a.esMicrocredito || a.tipo === "Microcrédito" || !a.numero);
        const bMicro = Boolean(b.esMicrocredito || b.tipo === "Microcrédito" || !b.numero);
        if (aMicro !== bMicro) return aMicro ? 1 : -1;
        if (aMicro && bMicro) {
          return String(a.fechaLimite || a.fechaConsumo || a.fechaInicio || "").localeCompare(
            String(b.fechaLimite || b.fechaConsumo || b.fechaInicio || "")
          );
        }
        return (a.numero || "").localeCompare(b.numero || "");
      });
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addPrestamo({
  numero,
  esMicrocredito,
  concepto,
  acreedor,
  fechaConsumo,
  tipo,
  entidadId,
  entidadName,
  montoAprobado,
  plazo,
  plazoUnidad,
  tasaInteres,
  cuota,
  fechaInicio,
  estado,
  notas,
  notificarWhatsapp,
  activoId,
  activoNombre,
  esRevolvente,
  saldoActual,
  fechaSaldo,
  saldoOrigen,
  pagadoAlSync,
  montoMinimoRetiro,
  frecuenciaCuota,
  fechaLimite,
  montoAPagar,
  tasaPeriodo,
  diasPago,
  cantidadCuotas,
  fechaPrimerPago,
  cuotasPersonalizadas,
  metodoPago,
  cuentaDestinoModo,
  cuentaDestinoId,
  cuentaDestinoNombre,
  cuentaDestinoBanco,
  cuentaDestinoNumero,
  cuentaDestinoBeneficiario,
  cuentaDestinoTipo,
  acreditarEnCuenta,
  dividirEnQuincenas,
  cuotaQ1,
  cuotaQ2,
  escenarioDivision,
  semestresDivision,
  trimestresDivision,
  mesesDivision,
  modoAnioDivision,
  anioDivision,
}) {
  const esMicro = !!esMicrocredito || tipo === "Microcrédito";
  const numeroFinal = esMicro ? "" : (numero || "");
  const debeAcreditar = !!acreditarEnCuenta && !!cuentaDestinoId && Number(montoAprobado) > 0;
  const frecuenciaFinal = esMicro ? "Fecha límite" : (frecuenciaCuota || "Mensual");
  const dividirFinal = !esMicro && frecuenciaFinal === "Mensual" && !!dividirEnQuincenas;
  const saldoNum = saldoActual != null && Number.isFinite(Number(saldoActual)) ? Number(saldoActual) : null;
  const prestamoRef = await addDoc(collection(db, "prestamos"), {
    numero: numeroFinal,
    esMicrocredito: esMicro,
    concepto: concepto || "",
    acreedor: acreedor || entidadName || "",
    fechaConsumo: fechaConsumo || fechaInicio || null,
    tipo: esMicro ? "Microcrédito" : (tipo || "Otro"),
    entidadId: entidadId || null,
    entidadName: entidadName || acreedor || "",
    activoId: activoId || null,
    activoNombre: activoNombre || "",
    esRevolvente: esMicro ? false : !!esRevolvente,
    saldoActual: saldoNum,
    fechaSaldo: saldoNum != null ? (fechaSaldo || new Date().toISOString().slice(0, 10)) : (fechaSaldo || null),
    saldoOrigen: saldoNum != null ? (saldoOrigen || "usuario") : null,
    pagadoAlSync: saldoNum != null ? (pagadoAlSync != null ? Number(pagadoAlSync) : 0) : null,
    montoMinimoRetiro: montoMinimoRetiro ?? null,
    montoAprobado,
    plazo: esMicro ? 1 : plazo,
    plazoUnidad: esMicro ? "meses" : plazoUnidad,
    cantidadCuotas: !esMicro && cantidadCuotas != null && Number(cantidadCuotas) > 0 ? Math.round(Number(cantidadCuotas)) : null,
    tasaInteres: esMicro ? null : tasaInteres,
    tasaPeriodo: !esMicro && tasaInteres != null && (tasaPeriodo === "mensual" || tasaPeriodo === "anual") ? tasaPeriodo : null,
    cuota: cuota ?? null,
    fechaInicio: fechaInicio || fechaConsumo || new Date().toISOString().slice(0, 10),
    fechaPrimerPago: !esMicro && fechaPrimerPago ? fechaPrimerPago : null,
    estado: estado || "Activo",
    notas: notas || "",
    notificarWhatsapp: !!notificarWhatsapp,
    frecuenciaCuota: frecuenciaFinal,
    diasPago: Array.isArray(diasPago) && diasPago.length > 0 ? diasPago : null,
    fechaLimite: fechaLimite || null,
    montoAPagar: montoAPagar != null && Number(montoAPagar) > 0 ? Number(montoAPagar) : null,
    cuotasPersonalizadas: cuotasPersonalizadas || [],
    dividirEnQuincenas: dividirFinal,
    cuotaQ1: dividirFinal && cuotaQ1 != null ? Number(cuotaQ1) : null,
    cuotaQ2: dividirFinal && cuotaQ2 != null ? Number(cuotaQ2) : null,
    escenarioDivision: escenarioDivision || "anual",
    semestresDivision: Array.isArray(semestresDivision) ? semestresDivision : [1],
    trimestresDivision: Array.isArray(trimestresDivision) ? trimestresDivision : [1],
    mesesDivision: Array.isArray(mesesDivision) ? mesesDivision : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    modoAnioDivision: modoAnioDivision || "todos",
    anioDivision: anioDivision != null ? Number(anioDivision) : 2027,
    metodoPago: metodoPago || (esMicro ? "Efectivo" : "Transferencia"),
    cuentaDestinoModo: cuentaDestinoModo || (cuentaDestinoId ? "propia" : "tercero"),
    cuentaDestinoId: cuentaDestinoId || null,
    cuentaDestinoNombre: cuentaDestinoNombre || "",
    cuentaDestinoBanco: cuentaDestinoBanco || "",
    cuentaDestinoNumero: cuentaDestinoNumero || "",
    cuentaDestinoBeneficiario: cuentaDestinoBeneficiario || "",
    cuentaDestinoTipo: cuentaDestinoTipo || "",
    acreditarEnCuenta: debeAcreditar,
    createdAt: serverTimestamp(),
  });

  if (debeAcreditar) {
    const descDesembolso = esMicro
      ? `Desembolso microcrédito ${concepto || acreedor || entidadName || ""}`.trim()
      : `Desembolso préstamo ${numeroFinal}${entidadName ? ` · ${entidadName}` : ""}`.trim();
    await addDoc(collection(db, "movimientos"), {
      type: "Desembolso",
      category: "Desembolso de préstamo",
      amount: Number(montoAprobado) || 0,
      description: descDesembolso,
      date: fechaInicio || fechaConsumo || new Date().toISOString().slice(0, 10),
      clasificacion: null,
      metodoPago: metodoPago || (esMicro ? "Efectivo" : "Transferencia"),
      entidadId: entidadId || null,
      entidadName: entidadName || acreedor || "",
      prestamoId: prestamoRef.id,
      prestamoNumero: numeroFinal,
      cuentaId: cuentaDestinoId,
      cuentaNombre: cuentaDestinoNombre || cuentaDestinoBeneficiario || cuentaDestinoBanco || "",
      cuentaOrigenId: null,
      cuentaOrigenNombre: "",
      tarjetaId: null,
      tarjetaNombre: "",
      monedaTarjeta: null,
      fechaPagoTarjeta: null,
      pagado: null,
      membresiaId: null,
      membresiaNombre: "",
      fuenteIngresoId: null,
      fuenteIngresoNombre: "",
      contratoId: null,
      contratoNombre: "",
      origenChecklist: null,
      createdAt: serverTimestamp(),
    });
  }

  syncPrestamoToBankBalances(prestamoRef.id).catch((err) =>
    console.warn("No se pudo enlazar nuevo préstamo con Balances Banco Popular:", err)
  );

  return prestamoRef;
}

async function validarYPrepararCambioEstadoPrestamo(id, estadoNuevo, camposExtra = {}, opciones = {}) {
  const prestamoSnap = await getDoc(doc(db, "prestamos", id));
  if (!prestamoSnap.exists()) {
    throw new Error("No se encontró ese préstamo.");
  }
  const actual = { id, ...prestamoSnap.data() };
  const candidato = { ...actual, ...camposExtra };
  const nowIso = new Date().toISOString();

  if (estadoNuevo === "Pagado") {
    if (opciones.cerradoSinPago === true) {
      const motivo = String(opciones.motivo || "").trim();
      if (!motivo) {
        throw new Error("Debes escribir un motivo obligatorio para cerrar el préstamo sin pago registrado.");
      }
      if (opciones.confirmado !== true) {
        throw new Error("Debes confirmar explícitamente el cierre sin pago registrado.");
      }
      return {
        estado: "Pagado",
        cerradoSinPago: true,
        motivoCierreSinPago: motivo,
        cerradoSinPagoEn: nowIso,
        fechaSaldado: null,
        estadoManual: true,
        estadoManualValor: "Pagado",
        estadoManualEn: nowIso,
        marcadoPagadoManual: true,
      };
    }

    // Si ya estaba en "Pagado" y solo se editan otros campos, respetar sus marcas sin inventar fecha de hoy
    if (actual.estado === "Pagado" && opciones.forzarValidacion !== true) {
      return {
        estado: "Pagado",
      };
    }

    const movsSnap = await getDocs(query(collection(db, "movimientos"), where("category", "==", "Pago de préstamo")));
    const movs = movsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const cov = evaluarCoberturaPagosPrestamo(candidato, movs);

    if (cov.faltanDatos) {
      const err = new Error(cov.mensajeFaltante);
      err.code = "FALTAN_DATOS_DEUDA";
      err.cobertura = cov;
      throw err;
    }
    if (!cov.cubierto) {
      const err = new Error(cov.mensajeFaltante);
      err.code = "PAGOS_INSUFICIENTES";
      err.cobertura = cov;
      throw err;
    }

    return {
      estado: "Pagado",
      cerradoSinPago: false,
      motivoCierreSinPago: null,
      cerradoSinPagoEn: null,
      fechaSaldado: cov.ultimoPagoFecha || obtenerFechaSaldadoReal(candidato, movs) || null,
      estadoManual: true,
      estadoManualValor: "Pagado",
      estadoManualEn: nowIso,
      marcadoPagadoManual: true,
    };
  }

  return {
    estado: estadoNuevo,
    estadoManual: true,
    estadoManualValor: estadoNuevo,
    estadoManualEn: nowIso,
    marcadoPagadoManual: false,
    cerradoSinPago: false,
    motivoCierreSinPago: null,
    cerradoSinPagoEn: null,
  };
}

export async function updatePrestamoEstado(id, estado, opciones = {}) {
  const updates = await validarYPrepararCambioEstadoPrestamo(id, estado, {}, { ...opciones, forzarValidacion: true });
  await updateDoc(doc(db, "prestamos", id), updates);
  syncPrestamoToBankBalances(id).catch((err) =>
    console.warn("No se pudo sincronizar el estado del préstamo con Balances Banco Popular:", err)
  );
  return updates;
}

export async function updatePrestamo(id, fields, opciones = {}) {
  const updates = { ...fields };
  if ("estado" in fields && fields.estado) {
    const estadoUpdates = await validarYPrepararCambioEstadoPrestamo(id, fields.estado, fields, opciones);
    Object.assign(updates, estadoUpdates);
  }
  await updateDoc(doc(db, "prestamos", id), updates);

  if (
    "acreditarEnCuenta" in fields ||
    "cuentaDestinoId" in fields ||
    "cuentaDestinoModo" in fields ||
    "montoAprobado" in fields ||
    "fechaInicio" in fields
  ) {
    try {
      const prestamoSnap = await getDoc(doc(db, "prestamos", id));
      const p = prestamoSnap.exists() ? prestamoSnap.data() : null;
      if (!p) return;

      const movsSnap = await getDocs(
        query(collection(db, "movimientos"), where("prestamoId", "==", id))
      );
      const desembolsos = movsSnap.docs.filter(
        (d) => d.data()?.category === "Desembolso de préstamo" || d.data()?.type === "Desembolso"
      );

      const debeAcreditar =
        !!p.acreditarEnCuenta &&
        !!p.cuentaDestinoId &&
        (Number(p.montoAprobado) || 0) > 0 &&
        p.cuentaDestinoModo !== "tercero";

      if (debeAcreditar) {
        const movPayload = {
          type: "Desembolso",
          category: "Desembolso de préstamo",
          amount: Number(p.montoAprobado) || 0,
          description: p.esMicrocredito || !p.numero
            ? `Desembolso microcrédito ${p.concepto || p.acreedor || p.entidadName || ""}`.trim()
            : `Desembolso préstamo ${p.numero || ""}${p.entidadName ? ` · ${p.entidadName}` : ""}`.trim(),
          date: p.fechaInicio || new Date().toISOString().slice(0, 10),
          metodoPago: p.metodoPago || (p.esMicrocredito ? "Efectivo" : "Transferencia"),
          entidadId: p.entidadId || null,
          entidadName: p.entidadName || p.acreedor || "",
          prestamoId: id,
          prestamoNumero: p.numero || "",
          cuentaId: p.cuentaDestinoId,
          cuentaNombre: p.cuentaDestinoNombre || p.cuentaDestinoBeneficiario || p.cuentaDestinoBanco || "",
        };

        if (desembolsos.length > 0) {
          await updateDoc(doc(db, "movimientos", desembolsos[0].id), movPayload);
          for (let i = 1; i < desembolsos.length; i++) {
            await deleteDoc(doc(db, "movimientos", desembolsos[i].id));
          }
        } else {
          await addDoc(collection(db, "movimientos"), {
            ...movPayload,
            clasificacion: null,
            cuentaOrigenId: null,
            cuentaOrigenNombre: "",
            tarjetaId: null,
            tarjetaNombre: "",
            monedaTarjeta: null,
            fechaPagoTarjeta: null,
            pagado: null,
            membresiaId: null,
            membresiaNombre: "",
            fuenteIngresoId: null,
            fuenteIngresoNombre: "",
            contratoId: null,
            contratoNombre: "",
            origenChecklist: null,
            createdAt: serverTimestamp(),
          });
        }
      } else {
        for (const d of desembolsos) {
          await deleteDoc(doc(db, "movimientos", d.id));
        }
      }
    } catch (err) {
      console.error("No se pudo sincronizar el movimiento de desembolso del préstamo:", err);
    }
  }

  if (
    fields &&
    ("saldoActual" in fields ||
      "montoAprobado" in fields ||
      "estado" in fields ||
      "numero" in fields ||
      "entidadName" in fields ||
      "esRevolvente" in fields ||
      "pagadoAlSync" in fields)
  ) {
    syncPrestamoToBankBalances(id).catch((err) =>
      console.warn("No se pudo sincronizar el préstamo con Balances Banco Popular:", err)
    );
  }
}

// Mueve la cuota que naturalmente cae en (origenMonth, origenYear) hacia
// cualquier otra quincena/mes/año destino (incluso cruzando de mes), sin
// cambiar la configuración general del préstamo.
export async function setPrestamoQuincenaOverride(id, origenYear, origenMonth, destino, origenQuincena = null) {
  const clave = origenQuincena ? `${origenMonth}-${origenYear}-${origenQuincena}` : `${origenMonth}-${origenYear}`;
  await updateDoc(doc(db, "prestamos", id), {
    [`quincenaOverrides.${clave}`]: destino,
  });
}

export async function quitarPrestamoQuincenaOverride(id, origenYear, origenMonth, origenQuincena = null) {
  const clave = origenQuincena ? `${origenMonth}-${origenYear}-${origenQuincena}` : `${origenMonth}-${origenYear}`;
  await updateDoc(doc(db, "prestamos", id), {
    [`quincenaOverrides.${clave}`]: deleteField(),
  });
}

export async function setPrestamoCuotaPersonalizadaFechaOverride(id, fechaOriginal, fechaDestino) {
  await updateDoc(doc(db, "prestamos", id), {
    [`cuotasPersonalizadasOverrides.${fechaOriginal}`]: fechaDestino,
  });
}

export async function quitarPrestamoCuotaPersonalizadaFechaOverride(id, fechaOriginal) {
  await updateDoc(doc(db, "prestamos", id), {
    [`cuotasPersonalizadasOverrides.${fechaOriginal}`]: deleteField(),
  });
}

export async function setPrestamoPresupuestoCelda(id, year, month, quincena, amount) {
  await updateDoc(doc(db, "prestamos", id), {
    [`presupuestoOverrides.${year}-${month}-${quincena}`]: Number(amount) || 0,
  });
}

export async function quitarPrestamoPresupuestoCelda(id, year, month, quincena) {
  await updateDoc(doc(db, "prestamos", id), {
    [`presupuestoOverrides.${year}-${month}-${quincena}`]: deleteField(),
  });
}

export async function deletePrestamo(id) {
  try {
    const desembolsosSnap = await getDocs(
      query(collection(db, "movimientos"), where("prestamoId", "==", id))
    );
    for (const d of desembolsosSnap.docs) {
      if (d.data()?.category === "Desembolso de préstamo") {
        await deleteDoc(doc(db, "movimientos", d.id));
      }
    }
  } catch (err) {
    console.error("No se pudieron limpiar movimientos de desembolso del préstamo:", err);
  }
  await deleteDoc(doc(db, "prestamos", id));
}

export function watchCuentas(onChange, onError) {
  return onSnapshot(
    collection(db, "cuentas"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => {
        const oa = Number(a.orden);
        const ob = Number(b.orden);
        const va = Number.isFinite(oa) && oa > 0 ? oa : Number.MAX_SAFE_INTEGER;
        const vb = Number.isFinite(ob) && ob > 0 ? ob : Number.MAX_SAFE_INTEGER;
        if (va !== vb) return va - vb;
        return (a.nombre || "").localeCompare(b.nombre || "");
      });
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

// Balances captured from Banco Popular live in a private path per Firebase UID.
// The app reads the snapshot metadata and its individual balances separately.
export function watchBankBalances(uid, onChange, onError) {
  if (!uid) return () => {};

  let snapshot = null;
  let items = [];
  const emit = () => onChange(snapshot ? { ...snapshot, items } : null);
  const snapshotRef = fsDoc(db, "users", uid, "bankBalances", "latest");
  const itemsRef = fsCollection(db, "users", uid, "bankBalances", "latest", "items");

  const stopSnapshot = onSnapshot(
    snapshotRef,
    (snap) => {
      snapshot = snap.exists() ? { id: snap.id, ...snap.data() } : null;
      emit();
    },
    (error) => onError && onError(error)
  );
  const stopItems = onSnapshot(
    itemsRef,
    (snap) => {
      items = snap.docs.map((item) => ({ id: item.id, ...item.data() }));
      emit();
    },
    (error) => onError && onError(error)
  );

  return () => {
    stopSnapshot();
    stopItems();
  };
}


// Write a user-managed Banco Popular snapshot through the authenticated app.
// This avoids using the Firebase Console's unauthenticated data editor.
export async function saveBankBalances({ asOf, items }) {
  const user = getCurrentDbUser();
  if (!user?.uid) {
    throw new Error("Debes iniciar sesión para guardar estos balances.");
  }
  const capturedAt = asOf instanceof Date ? asOf : new Date(asOf);
  const now = Date.now();
  if (!Number.isFinite(capturedAt.getTime()) || capturedAt.getTime() > now + 60000) {
    throw new Error("La fecha de corte no es válida.");
  }
  const effectiveDate = new Date(Math.min(capturedAt.getTime(), now - 1000));
  if (!Array.isArray(items) || items.length > 30) {
    throw new Error("Puedes guardar hasta 30 balances.");
  }

  const snapshotRef = fsDoc(db, "users", user.uid, "bankBalances", "latest");
  const itemsRef = fsCollection(db, "users", user.uid, "bankBalances", "latest", "items");
  const existingItems = await getDocs(itemsRef);
  const nextIds = new Set();
  const batch = writeBatch(db);

  batch.set(snapshotRef, {
    source: "Banco Popular",
    asOf: Timestamp.fromDate(effectiveDate),
    updatedAt: serverTimestamp(),
    itemsCount: items.length,
  });

  const previos = new Map(existingItems.docs.map((d) => [d.id, d.data()]));
  const fechaDatoPorId = new Map();

  for (const item of items) {
    const id = String(item?.id || "").trim();
    const tipo = String(item?.tipo || "").trim();
    const nombre = String(item?.nombre || "").trim();
    const moneda = String(item?.moneda || "").trim();
    const saldo = Number(item?.saldo);
    const ultimo4Raw = item?.ultimo4 == null || item?.ultimo4 === "" ? null : String(item.ultimo4).trim();
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(id) || nextIds.has(id) ||
        !["cuenta", "tarjeta", "prestamo"].includes(tipo) || !nombre || nombre.length > 120 ||
        !["DOP", "USD"].includes(moneda) || !Number.isFinite(saldo) || saldo < 0 ||
        (ultimo4Raw != null && !/^\d{4}$/.test(ultimo4Raw))) {
      throw new Error("Revisa los campos del balance: id, tipo, nombre, moneda, saldo y últimos 4 dígitos.");
    }
    nextIds.add(id);
    // El balance de una tarjeta que no cambió conserva la fecha de su dato.
    const previo = previos.get(id);
    const sinCambio =
      tipo === "tarjeta" && previo?.asOf?.toDate && Math.abs(Number(previo.saldo) - saldo) < 0.01;
    const fechaDato = sinCambio ? previo.asOf.toDate() : effectiveDate;
    fechaDatoPorId.set(id, fechaDato);
    const data = { tipo, nombre, moneda, saldo, asOf: Timestamp.fromDate(fechaDato) };
    if (ultimo4Raw != null) data.ultimo4 = ultimo4Raw;
    batch.set(fsDoc(db, "users", user.uid, "bankBalances", "latest", "items", id), data);
  }

  existingItems.docs.forEach((existing) => {
    if (!nextIds.has(existing.id)) batch.delete(existing.ref);
  });
  await batch.commit();

  // Sincroniza automáticamente todos los productos editados (tarjetas, préstamos y cuentas) hacia sus módulos
  await Promise.all([
    syncBankItemsToTarjetas(items, fechaDatoPorId).catch((err) =>
      console.warn("No se pudo enlazar automáticamente con el módulo Tarjetas:", err)
    ),
    syncBankItemsToPrestamos(items).catch((err) =>
      console.warn("No se pudo enlazar automáticamente con el módulo Préstamos:", err)
    ),
    syncBankItemsToCuentas(items).catch((err) =>
      console.warn("No se pudo enlazar automáticamente con el módulo Cuentas:", err)
    ),
  ]);
}

// Aplica a la tarjeta los balances registrados más sus movimientos posteriores.
async function tarjetaConBalanceCalculado(tarjeta) {
  if (!balanceRegistradoValido(tarjeta, "RD") && !balanceRegistradoValido(tarjeta, "USD")) return tarjeta;
  const movsSnap = await getDocs(query(collection(db, "movimientos"), where("tarjetaId", "==", tarjeta.id)));
  return aplicarBalancesTarjetas([tarjeta], movsSnap.docs.map((d) => ({ id: d.id, ...d.data() })))[0];
}

// fechaDatoPorId: fecha y hora del dato de cada balance (Map id -> Date).
export async function syncBankItemsToTarjetas(items = [], fechaDatoPorId = new Map()) {
  const tarjetaItems = (Array.isArray(items) ? items : []).filter((it) => it?.tipo === "tarjeta");
  if (tarjetaItems.length === 0) return [];

  const tarjetasSnap = await getDocs(collection(db, "tarjetas"));
  const tarjetasList = await Promise.all(
    tarjetasSnap.docs.map((d) => tarjetaConBalanceCalculado({ id: d.id, ref: d.ref, ...d.data() }))
  );
  if (tarjetasList.length === 0) return [];

  // Un dato más viejo que el balance registrado no lo reemplaza.
  const esDatoMasViejo = (tarjeta, moneda, asOf) => {
    const reg = balanceRegistradoValido(tarjeta, moneda);
    if (!reg) return false;
    const fecha = fechaStrEnZona(asOf);
    return fecha < reg.fecha || (fecha === reg.fecha && asOf.toISOString() < String(reg.registradoEn || ""));
  };
  const registroSincronizado = (moneda, monto, asOf) => ({
    [CAMPOS_TARJETA_MONEDA[moneda].registrado]: {
      monto,
      fecha: fechaStrEnZona(asOf),
      origen: "sincronizado",
      registradoPor: "Balances Banco Popular",
      registradoEn: asOf.toISOString(),
    },
  });

  const updatesByTarjetaId = new Map();
  for (const item of tarjetaItems) {
    const matched =
      (item._tarjetaId ? tarjetasList.find((t) => t.id === item._tarjetaId) : null) ||
      findMatchingTarjetaForBankItem(item, tarjetasList);
    if (!matched) continue;

    const currentEntry = updatesByTarjetaId.get(matched.id) || { ref: matched.ref, card: matched, fields: {} };
    const nuevoSaldo = Number(item.saldo);
    if (!Number.isFinite(nuevoSaldo) || nuevoSaldo < 0) continue;
    const asOf = fechaDatoPorId.get(String(item.id || "").trim()) || new Date();

    const u4 = getBankItemUltimo4(item);
    if (u4 && !String(matched.ultimos4 || "").trim()) {
      currentEntry.fields.ultimos4 = u4;
    }

    if (item.moneda === "USD") {
      const prevUSD = matched.saldoActualUSD != null ? Number(matched.saldoActualUSD) : null;
      if (!esDatoMasViejo(matched, "USD", asOf) && (prevUSD == null || Math.abs(nuevoSaldo - prevUSD) >= 0.01)) {
        Object.assign(currentEntry.fields, registroSincronizado("USD", nuevoSaldo, asOf));
        currentEntry.fields.tieneMonedaSecundaria = true;
        currentEntry.fields.saldoActualUSD = nuevoSaldo;
        if (prevUSD != null) currentEntry.fields.saldoAnteriorUSD = Number(prevUSD.toFixed(2));
        if (matched.limiteCreditoUSD != null && Number(matched.limiteCreditoUSD) > 0) {
          currentEntry.fields.disponibleConSobregiroUSD = Number(
            Math.max(Number(matched.limiteCreditoUSD) * 1.2 - nuevoSaldo, 0).toFixed(2)
          );
        }
      }
    } else {
      const prevRD = matched.saldoActual != null ? Number(matched.saldoActual) : null;
      if (!esDatoMasViejo(matched, "RD", asOf) && (prevRD == null || Math.abs(nuevoSaldo - prevRD) >= 0.01)) {
        Object.assign(currentEntry.fields, registroSincronizado("RD", nuevoSaldo, asOf));
        currentEntry.fields.saldoActual = nuevoSaldo;
        if (prevRD != null) currentEntry.fields.saldoAnterior = Number(prevRD.toFixed(2));
        if (matched.limiteCredito != null && Number(matched.limiteCredito) > 0) {
          currentEntry.fields.disponibleConSobregiro = Number(
            Math.max(Number(matched.limiteCredito) * 1.2 - nuevoSaldo, 0).toFixed(2)
          );
        }
      }
    }

    if (Object.keys(currentEntry.fields).length > 0) {
      updatesByTarjetaId.set(matched.id, currentEntry);
    }
  }

  const updatedIds = [];
  for (const [id, entry] of updatesByTarjetaId.entries()) {
    await updateDoc(entry.ref, entry.fields);
    updatedIds.push(id);
  }
  return updatedIds;
}

export async function syncTarjetaToBankBalances(tarjetaDoc) {
  const user = getCurrentDbUser();
  if (!user?.uid || !tarjetaDoc) return false;
  const tarjetaData = await tarjetaConBalanceCalculado(tarjetaDoc);

  const snapshotRef = fsDoc(db, "users", user.uid, "bankBalances", "latest");
  const itemsRef = fsCollection(db, "users", user.uid, "bankBalances", "latest", "items");
  const [snapMeta, snapItems] = await Promise.all([getDoc(snapshotRef), getDocs(itemsRef)]);
  if (!snapMeta.exists() || snapItems.empty) return false;

  const allItems = snapItems.docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() }));
  const matchedItems = findBankItemsForTarjeta(tarjetaData, allItems);
  if (matchedItems.length === 0) return false;

  const effectiveDate = new Date(Date.now() - 1000);
  const asOfTs = Timestamp.fromDate(effectiveDate);
  const batch = writeBatch(db);
  let changed = false;

  for (const item of matchedItems) {
    const targetSaldo =
      item.moneda === "USD"
        ? tarjetaData.tieneMonedaSecundaria && tarjetaData.saldoActualUSD != null
          ? Number(tarjetaData.saldoActualUSD)
          : null
        : tarjetaData.saldoActual != null
        ? Number(tarjetaData.saldoActual)
        : null;

    if (targetSaldo == null || !Number.isFinite(targetSaldo) || targetSaldo < 0) continue;
    const roundedTarget = Math.round(targetSaldo * 100) / 100;
    const currentSaldo = Number(item.saldo || 0);
    if (Math.abs(roundedTarget - currentSaldo) < 0.01) continue;

    const nextItemData = {
      tipo: "tarjeta",
      nombre: item.nombre,
      moneda: item.moneda,
      saldo: roundedTarget,
      asOf: asOfTs,
    };
    const u4 = String(tarjetaData.ultimos4 || item.ultimo4 || "").trim();
    if (/^\d{4}$/.test(u4)) nextItemData.ultimo4 = u4;

    batch.set(item.ref, nextItemData);
    changed = true;
  }

  if (!changed) return false;
  batch.set(
    snapshotRef,
    {
      source: "Banco Popular",
      asOf: asOfTs,
      updatedAt: serverTimestamp(),
      itemsCount: allItems.length,
    },
    { merge: true }
  );
  await batch.commit();
  return true;
}

export async function syncBankItemsToPrestamos(items = []) {
  const prestamoItems = (Array.isArray(items) ? items : []).filter((it) => it?.tipo === "prestamo");
  if (prestamoItems.length === 0) return [];

  const [prestamosSnap, movimientosSnap] = await Promise.all([
    getDocs(collection(db, "prestamos")),
    getDocs(query(collection(db, "movimientos"), where("category", "==", "Pago de préstamo"))),
  ]);
  const prestamosList = prestamosSnap.docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() }));
  if (prestamosList.length === 0) return [];
  const movimientosPagos = movimientosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const updatedIds = [];
  for (const item of prestamoItems) {
    const matched =
      (item._prestamoId ? prestamosList.find((p) => p.id === item._prestamoId) : null) ||
      findMatchingPrestamoForBankItem(item, prestamosList);
    if (!matched) continue;

    if (item.saldo === null || item.saldo === undefined || (typeof item.saldo === "string" && item.saldo.trim() === "")) {
      continue;
    }
    const nuevoSaldo = Number(item.saldo);
    if (!Number.isFinite(nuevoSaldo) || nuevoSaldo < 0) continue;
    const roundedNuevo = Math.round(nuevoSaldo * 100) / 100;

    const pagado = movimientosPagos
      .filter(
        (m) =>
          m.prestamoId === matched.id ||
          (m.prestamoNumero && matched.numero && m.prestamoNumero === matched.numero)
      )
      .reduce((s, m) => s + (Number(m.amount) || 0), 0);

    const prevPendiente = Number(calcularSaldoPendientePrestamo(matched, pagado).toFixed(2));
    const cambio = Math.abs(roundedNuevo - prevPendiente) >= 0.01;
    if (!cambio && matched.saldoActual != null && matched.pagadoAlSync != null) {
      continue;
    }

    const fields = {
      saldoActual: roundedNuevo,
      pagadoAlSync: Number(pagado.toFixed(2)),
      saldoOrigen: "sincronizado",
      fechaSaldo: new Date().toISOString().slice(0, 10),
    };
    if (cambio) {
      fields.saldoAnterior = prevPendiente;
    }
    // La sincronización bancaria nunca cambia el estado de un préstamo
    // (ni a "Pagado" ni a "Activo"); solo actualiza el saldo sincronizado.

    await updateDoc(matched.ref, fields);
    updatedIds.push(matched.id);
  }
  return updatedIds;
}

export async function syncPrestamoToBankBalances(prestamoOrId) {
  const user = getCurrentDbUser();
  if (!user?.uid || !prestamoOrId) return false;

  const prestamoId = typeof prestamoOrId === "string" ? prestamoOrId : prestamoOrId.id;
  if (!prestamoId) return false;

  const snapshotRef = fsDoc(db, "users", user.uid, "bankBalances", "latest");
  const itemsRef = fsCollection(db, "users", user.uid, "bankBalances", "latest", "items");
  const [snapMeta, snapItems, prestamosSnap, pagosSnap] = await Promise.all([
    getDoc(snapshotRef),
    getDocs(itemsRef),
    getDocs(collection(db, "prestamos")),
    getDocs(query(collection(db, "movimientos"), where("category", "==", "Pago de préstamo"))),
  ]);
  if (!snapMeta.exists() || snapItems.empty) return false;

  const prestamosList = prestamosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const prestamoData =
    typeof prestamoOrId === "object"
      ? prestamoOrId
      : prestamosList.find((p) => p.id === prestamoId);
  if (!prestamoData) return false;

  const allItems = snapItems.docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() }));
  const matchedItems = findBankItemsForPrestamo(prestamoData, allItems, prestamosList);
  if (matchedItems.length === 0) return false;

  const pagado = pagosSnap.docs
    .map((d) => d.data())
    .filter(
      (m) =>
        m.prestamoId === prestamoData.id ||
        (m.prestamoNumero && prestamoData.numero && m.prestamoNumero === prestamoData.numero)
    )
    .reduce((s, m) => s + (Number(m.amount) || 0), 0);

  const targetSaldo =
    prestamoData.estado === "Pagado"
      ? 0
      : Math.max(Number(calcularSaldoPendientePrestamo(prestamoData, pagado)) || 0, 0);
  const roundedTarget = Math.round(targetSaldo * 100) / 100;

  const effectiveDate = new Date(Date.now() - 1000);
  const asOfTs = Timestamp.fromDate(effectiveDate);
  const batch = writeBatch(db);
  let changed = false;

  for (const item of matchedItems) {
    const currentSaldo = Number(item.saldo || 0);
    if (Math.abs(roundedTarget - currentSaldo) < 0.01) continue;

    const nextItemData = {
      tipo: "prestamo",
      nombre: item.nombre,
      moneda: item.moneda || "DOP",
      saldo: roundedTarget,
      asOf: asOfTs,
    };
    const u4 = String(item.ultimo4 || "").trim();
    if (/^\d{4}$/.test(u4)) nextItemData.ultimo4 = u4;

    batch.set(item.ref, nextItemData);
    changed = true;
  }

  if (!changed) return false;
  batch.set(
    snapshotRef,
    {
      source: "Banco Popular",
      asOf: asOfTs,
      updatedAt: serverTimestamp(),
      itemsCount: allItems.length,
    },
    { merge: true }
  );
  await batch.commit();
  return true;
}

export async function syncBankItemsToCuentas(items = []) {
  const cuentaItems = (Array.isArray(items) ? items : []).filter((it) => it?.tipo === "cuenta");
  if (cuentaItems.length === 0) return [];

  const [cuentasSnap, movimientosSnap, prestamosSnap] = await Promise.all([
    getDocs(collection(db, "cuentas")),
    getDocs(collection(db, "movimientos")),
    getDocs(collection(db, "prestamos")),
  ]);
  const cuentasList = cuentasSnap.docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() }));
  if (cuentasList.length === 0) return [];
  const movimientosList = movimientosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const prestamosList = prestamosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const updatedIds = [];
  for (const item of cuentaItems) {
    const matched =
      (item._cuentaId ? cuentasList.find((c) => c.id === item._cuentaId) : null) ||
      findMatchingCuentaForBankItem(item, cuentasList);
    if (!matched) continue;

    // Las cuentas en Smart Finance son en RD$; evitar sobrescribir una cuenta en RD$ con un ítem USD no enlazado explícitamente
    if (item.moneda === "USD" && !item._cuentaId) {
      const cNorm = normBankLinkText(`${matched.nombre || ""} ${matched.notas || ""}`);
      if (!cNorm.includes("usd") && !cNorm.includes("dolar")) continue;
    }

    const nuevoSaldo = Number(item.saldo);
    if (!Number.isFinite(nuevoSaldo) || nuevoSaldo < 0) continue;
    const roundedNuevo = Math.round(nuevoSaldo * 100) / 100;

    const desglose = calcularDesgloseCuenta(matched, movimientosList, prestamosList);
    const prevSaldo = Number(desglose.saldoDisponible.toFixed(2));
    const netoMovs = Number((desglose.creditos - desglose.debitos).toFixed(2));
    const nuevoSaldoInicial = Number((roundedNuevo - netoMovs).toFixed(2));
    const cambio = Math.abs(roundedNuevo - prevSaldo) >= 0.01;
    if (!cambio && matched.saldoInicial != null) continue;

    const fields = { saldoInicial: nuevoSaldoInicial };
    if (cambio) {
      fields.balanceAnterior = prevSaldo;
    }
    await updateDoc(matched.ref, fields);
    updatedIds.push(matched.id);
  }
  return updatedIds;
}

export async function syncCuentaToBankBalances(cuentaOrId) {
  const user = getCurrentDbUser();
  if (!user?.uid || !cuentaOrId) return false;

  const cuentaId = typeof cuentaOrId === "string" ? cuentaOrId : cuentaOrId.id;
  if (!cuentaId) return false;

  const snapshotRef = fsDoc(db, "users", user.uid, "bankBalances", "latest");
  const itemsRef = fsCollection(db, "users", user.uid, "bankBalances", "latest", "items");
  const [snapMeta, snapItems, cuentasSnap, movimientosSnap, prestamosSnap] = await Promise.all([
    getDoc(snapshotRef),
    getDocs(itemsRef),
    getDocs(collection(db, "cuentas")),
    getDocs(collection(db, "movimientos")),
    getDocs(collection(db, "prestamos")),
  ]);
  if (!snapMeta.exists() || snapItems.empty) return false;

  const cuentasList = cuentasSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const cuentaData =
    typeof cuentaOrId === "object"
      ? cuentaOrId
      : cuentasList.find((c) => c.id === cuentaId);
  if (!cuentaData) return false;

  const allItems = snapItems.docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() }));
  const matchedItems = findBankItemsForCuenta(cuentaData, allItems, cuentasList).filter(
    (it) => it.moneda !== "USD"
  );
  if (matchedItems.length === 0) return false;

  const movimientosList = movimientosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const prestamosList = prestamosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const desglose = calcularDesgloseCuenta(cuentaData, movimientosList, prestamosList);
  const roundedTarget = Math.max(Math.round((Number(desglose.saldoDisponible) || 0) * 100) / 100, 0);

  const effectiveDate = new Date(Date.now() - 1000);
  const asOfTs = Timestamp.fromDate(effectiveDate);
  const batch = writeBatch(db);
  let changed = false;

  for (const item of matchedItems) {
    const currentSaldo = Number(item.saldo || 0);
    if (Math.abs(roundedTarget - currentSaldo) < 0.01) continue;

    const nextItemData = {
      tipo: "cuenta",
      nombre: item.nombre,
      moneda: item.moneda || "DOP",
      saldo: roundedTarget,
      asOf: asOfTs,
    };
    const u4 = String(item.ultimo4 || "").trim();
    if (/^\d{4}$/.test(u4)) nextItemData.ultimo4 = u4;

    batch.set(item.ref, nextItemData);
    changed = true;
  }

  if (!changed) return false;
  batch.set(
    snapshotRef,
    {
      source: "Banco Popular",
      asOf: asOfTs,
      updatedAt: serverTimestamp(),
      itemsCount: allItems.length,
    },
    { merge: true }
  );
  await batch.commit();
  return true;
}

export async function addCuenta({ nombre, tipo, entidadId, entidadName, numeroCuenta, saldoInicial, orden, notas }) {
  const ordenNum = Number(orden);
  const docRef = await addDoc(collection(db, "cuentas"), {
    nombre,
    tipo,
    entidadId: entidadId || null,
    entidadName: entidadName || "",
    numeroCuenta: numeroCuenta || "",
    saldoInicial: saldoInicial ?? null,
    orden: Number.isFinite(ordenNum) && ordenNum > 0 ? Math.trunc(ordenNum) : null,
    notas: notas || "",
    createdAt: serverTimestamp(),
  });
  syncCuentaToBankBalances(docRef.id).catch((err) =>
    console.warn("No se pudo enlazar nueva cuenta con Balances Banco Popular:", err)
  );
}

export async function updateCuenta(id, fields) {
  await updateDoc(doc(db, "cuentas", id), fields);
  if (
    fields &&
    ("saldoInicial" in fields || "nombre" in fields || "numeroCuenta" in fields || "tipo" in fields)
  ) {
    syncCuentaToBankBalances(id).catch((err) =>
      console.warn("No se pudo sincronizar la cuenta con Balances Banco Popular:", err)
    );
  }
}

export async function deleteCuenta(id) {
  await deleteDoc(doc(db, "cuentas", id));
}

export function watchTarjetas(onChange, onError) {
  return onSnapshot(
    collection(db, "tarjetas"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addTarjeta({
  nombre,
  tipoTarjeta,
  entidadId,
  entidadName,
  ultimos4,
  limiteCredito,
  tasaInteres,
  pagoMinimo,
  fechaCorte,
  fechaPago,
  estado,
  notas,
  color,
  marca,
  saldoActual,
  tieneMonedaSecundaria,
  limiteCreditoUSD,
  pagoMinimoUSD,
  saldoActualUSD,
  tasaTAE,
  montoMora,
  diasGracia,
  fechaVencimientoPlastico,
  categoriasHabilitadas,
  imagenFrente,
  disenoBanco,
  logoPosicion,
  entidadLogoUrl,
  ...datosBalance
}) {
  const newDocRef = await addDoc(collection(db, "tarjetas"), {
    ...datosBalance, // balance registrado, corte y próximas fechas (tarjetaBalance.js)
    nombre,
    tipoTarjeta: tipoTarjeta || "Crédito",
    entidadId: entidadId || null,
    entidadName: entidadName || "",
    entidadLogoUrl: entidadLogoUrl || "",
    ultimos4: ultimos4 || "",
    limiteCredito: limiteCredito ?? null,
    tasaInteres: tasaInteres ?? null,
    pagoMinimo: pagoMinimo ?? null,
    fechaCorte: fechaCorte ?? null,
    fechaPago: fechaPago ?? null,
    estado,
    notas: notas || "",
    color: color || "azul",
    marca: marca || "Otra",
    saldoActual: saldoActual ?? null,
    tieneMonedaSecundaria: !!tieneMonedaSecundaria,
    limiteCreditoUSD: limiteCreditoUSD ?? null,
    pagoMinimoUSD: pagoMinimoUSD ?? null,
    saldoActualUSD: saldoActualUSD ?? null,
    tasaTAE: tasaTAE ?? null,
    montoMora: montoMora ?? null,
    diasGracia: diasGracia ?? 22,
    fechaVencimientoPlastico: fechaVencimientoPlastico ?? null,
    categoriasHabilitadas: categoriasHabilitadas ?? null,
    imagenFrente: imagenFrente || "",
    disenoBanco: disenoBanco || "auto",
    logoPosicion: logoPosicion || "top-left",
    createdAt: serverTimestamp(),
  });
  syncTarjetaToBankBalances({
    id: newDocRef.id,
    nombre,
    ultimos4: ultimos4 || "",
    saldoActual: saldoActual ?? null,
    tieneMonedaSecundaria: !!tieneMonedaSecundaria,
    saldoActualUSD: saldoActualUSD ?? null,
  }).catch((err) => console.warn("No se pudo enlazar nueva tarjeta con Balances Banco Popular:", err));
}

export async function uploadTarjetaImagen(tarjetaId, blob) {
  const safeId = String(tarjetaId || `nueva_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, "_");
  const imgRef = ref(storage, `tarjetas/${safeId}/frente_${Date.now()}.jpg`);
  await uploadBytes(imgRef, blob, { contentType: "image/jpeg" });
  return await getDownloadURL(imgRef);
}

export async function updateTarjeta(id, fields) {
  await updateDoc(doc(db, "tarjetas", id), fields);
  if (
    fields &&
    ("saldoActual" in fields ||
      "saldoActualUSD" in fields ||
      "tieneMonedaSecundaria" in fields ||
      "ultimos4" in fields ||
      "nombre" in fields)
  ) {
    try {
      const snap = await getDoc(doc(db, "tarjetas", id));
      if (snap.exists()) {
        await syncTarjetaToBankBalances({ id, ...snap.data() });
      }
    } catch (err) {
      console.warn("No se pudo sincronizar la tarjeta con Balances Banco Popular:", err);
    }
  }
}

export async function setTarjetaPresupuestoCelda(id, year, month, quincena, moneda = "RD", amount = 0) {
  const monKey = moneda === "USD" ? "USD" : "RD";
  await updateDoc(doc(db, "tarjetas", id), {
    [`presupuestoOverrides.${year}-${month}-${quincena}-${monKey}`]: Number(amount) || 0,
  });
}

export async function quitarTarjetaPresupuestoCelda(id, year, month, quincena, moneda = "RD") {
  const monKey = moneda === "USD" ? "USD" : "RD";
  const updates = {
    [`presupuestoOverrides.${year}-${month}-${quincena}-${monKey}`]: deleteField(),
  };
  if (monKey === "RD") {
    updates[`presupuestoOverrides.${year}-${month}-${quincena}`] = deleteField();
  }
  await updateDoc(doc(db, "tarjetas", id), updates);
}

export async function updateTarjetaEstado(id, estado) {
  await updateDoc(doc(db, "tarjetas", id), { estado });
}

export async function deleteTarjeta(id) {
  await deleteDoc(doc(db, "tarjetas", id));
}

function soloDigitosBalance(v) {
  return String(v || "").replace(/\D/g, "");
}

function normBancoTxt(v) {
  return String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

// Sincroniza los 5 productos de Banco Popular del resumen más reciente ("2026-11-30-v3"):
// - Corriente 789204237 -> RD$ 9,960.63
// - Corriente 836770537 -> RD$ 0.00
// - Préstamo 1008212674 -> RD$ 209,330.42
// - Tarjeta Local *6011 -> RD$ 48,436.90 y US$ 336.49
// Protegida con bandera única para ejecutarse una sola vez y respetar pagos/ediciones futuras.
export async function sincronizarResumenProductosBancoPopular() {
  if (!isOwnerUser(getCurrentDbUser())) return;

  const RESUMEN_TAG = "2026-11-30-v3";
  const flagRef = doc(db, "config", "resumenProductosBancoPopular_20261130v3");
  const flagSnap = await getDoc(flagRef);
  if (flagSnap.exists()) return;

  const [tarjetasSnap, cuentasSnap, prestamosSnap, movimientosSnap, entidadesSnap] = await Promise.all([
    getDocs(collection(db, "tarjetas")),
    getDocs(collection(db, "cuentas")),
    getDocs(collection(db, "prestamos")),
    getDocs(collection(db, "movimientos")),
    getDocs(collection(db, "entidades")),
  ]);

  const entidadesList = entidadesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const entPopular = entidadesList.find((e) => {
    const n = normBancoTxt(e.name);
    return n.includes("popular") && !n.includes("asociacion") && !n.includes("apap");
  });
  const cuentasList = cuentasSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const prestamosList = prestamosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const movimientosList = movimientosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  // 1. Cuentas Corrientes Banco Popular
  const cuentasObjetivo = [
    { numero: "789204237", last4: "4237", nombreDefault: "Corriente Banco Popular 789204237", balanceObjetivo: 9960.63 },
    { numero: "836770537", last4: "0537", nombreDefault: "Corriente Banco Popular 836770537", balanceObjetivo: 0.0 },
  ];

  const cuentasUsadas = new Set();
  for (const obj of cuentasObjetivo) {
    let match = cuentasList.find((c) => {
      if (cuentasUsadas.has(c.id)) return false;
      const dig = soloDigitosBalance(c.numeroCuenta);
      const nomDig = soloDigitosBalance(c.nombre);
      return dig === obj.numero || nomDig === obj.numero;
    });
    if (!match) {
      match = cuentasList.find((c) => {
        if (cuentasUsadas.has(c.id)) return false;
        const dig = soloDigitosBalance(c.numeroCuenta);
        const nomDig = soloDigitosBalance(c.nombre);
        return dig.endsWith(obj.last4) || nomDig.endsWith(obj.last4);
      });
    }

    if (match) {
      cuentasUsadas.add(match.id);
      if (match.syncResumenProductosTag !== RESUMEN_TAG) {
        const desglose = calcularDesgloseCuenta(match, movimientosList, prestamosList);
        const prevSaldo = Number(desglose.saldoDisponible.toFixed(2));
        const netoMovs = Number((desglose.creditos - desglose.debitos).toFixed(2));
        const nuevoSaldoInicial = Number((obj.balanceObjetivo - netoMovs).toFixed(2));
        const updates = {
          saldoInicial: nuevoSaldoInicial,
          syncResumenProductosTag: RESUMEN_TAG,
        };
        if (!match.numeroCuenta) updates.numeroCuenta = obj.numero;
        if (Math.abs(obj.balanceObjetivo - prevSaldo) >= 0.01) {
          updates.balanceAnterior = prevSaldo;
        }
        await updateDoc(doc(db, "cuentas", match.id), updates);
      }
    } else {
      const maxOrden = cuentasList.reduce((m, c, idx) => {
        const o = Number(c.orden);
        return Math.max(m, Number.isFinite(o) && o > 0 ? o : idx + 1);
      }, 0);
      await addDoc(collection(db, "cuentas"), {
        nombre: obj.nombreDefault,
        tipo: "Corriente",
        entidadId: entPopular?.id || null,
        entidadName: entPopular?.name || "Banco Popular",
        numeroCuenta: obj.numero,
        saldoInicial: obj.balanceObjetivo,
        balanceAnterior: null,
        orden: maxOrden + 1,
        notas: "Sincronizado desde resumen de productos Banco Popular",
        syncResumenProductosTag: RESUMEN_TAG,
        createdAt: serverTimestamp(),
      });
    }
  }

  // 2. Préstamo Banco Popular 1008212674 -> RD$ 209,330.42
  let prestamoMatch = prestamosList.find((p) => {
    const dNum = soloDigitosBalance(p.numero);
    const dDest = soloDigitosBalance(p.cuentaDestinoNumero);
    return dNum.includes("1008212674") || dNum.endsWith("2674") || dDest.includes("1008212674");
  });
  if (!prestamoMatch) {
    const activosPopular = prestamosList.filter(
      (p) => p.estado !== "Pagado" && normBancoTxt(p.entidadName).includes("popular")
    );
    if (activosPopular.length === 1) {
      prestamoMatch = activosPopular[0];
    }
  }

  if (prestamoMatch) {
    if (prestamoMatch.syncResumenProductosTag !== RESUMEN_TAG) {
      const pagado = movimientosList
        .filter(
          (m) =>
            m.category === "Pago de préstamo" &&
            (m.prestamoId === prestamoMatch.id ||
              (m.prestamoNumero && prestamoMatch.numero && m.prestamoNumero === prestamoMatch.numero))
        )
        .reduce((s, m) => s + (Number(m.amount) || 0), 0);
      const prevPendiente = Number(calcularSaldoPendientePrestamo(prestamoMatch, pagado).toFixed(2));
      const updates = {
        saldoActual: 209330.42,
        pagadoAlSync: Number(pagado.toFixed(2)),
        syncResumenProductosTag: RESUMEN_TAG,
      };
      if (Math.abs(209330.42 - prevPendiente) >= 0.01) {
        updates.saldoAnterior = prevPendiente;
      }
      await updateDoc(doc(db, "prestamos", prestamoMatch.id), updates);
    }
  } else {
    await addDoc(collection(db, "prestamos"), {
      numero: "1008212674",
      tipo: "Personal",
      entidadId: entPopular?.id || null,
      entidadName: entPopular?.name || "Banco Popular",
      activoId: null,
      activoNombre: "",
      esRevolvente: false,
      saldoActual: 209330.42,
      pagadoAlSync: 0,
      saldoAnterior: null,
      montoAprobado: 209330.42,
      plazo: null,
      plazoUnidad: "meses",
      tasaInteres: null,
      cuota: null,
      fechaInicio: new Date().toISOString().slice(0, 10),
      estado: "Activo",
      notas: "Sincronizado desde resumen de productos Banco Popular",
      notificarWhatsapp: false,
      frecuenciaCuota: "Mensual",
      cuotasPersonalizadas: [],
      syncResumenProductosTag: RESUMEN_TAG,
      createdAt: serverTimestamp(),
    });
  }

  // 3. Tarjeta de Crédito Local *6011 -> RD$ 48,436.90 y US$ 336.49
  let tarjetaEncontrada = false;
  for (const docSnap of tarjetasSnap.docs) {
    const data = docSnap.data();
    const u4 = (data.ultimos4 || "").trim();
    const nom = (data.nombre || "").toLowerCase();
    const coincide =
      u4.includes("6011") ||
      nom.includes("6011") ||
      nom.includes("local") ||
      (tarjetasSnap.docs.length === 1 && (data.tipoTarjeta || "Crédito") === "Crédito");

    if (coincide) {
      tarjetaEncontrada = true;
      if (data.syncStatementTag !== RESUMEN_TAG) {
        const prevRD =
          data.saldoActual != null && Math.abs(Number(data.saldoActual) - 48436.9) >= 0.01
            ? Number(data.saldoActual)
            : data.saldoAnterior != null
            ? Number(data.saldoAnterior)
            : 45426.63;
        const prevUSD =
          data.saldoActualUSD != null && Math.abs(Number(data.saldoActualUSD) - 336.49) >= 0.01
            ? Number(data.saldoActualUSD)
            : data.saldoAnteriorUSD != null
            ? Number(data.saldoAnteriorUSD)
            : 320.17;
        const limiteRD = Number(data.limiteCredito) || 41000;
        const limiteUSD = Number(data.limiteCreditoUSD) || 500;
        await updateDoc(docSnap.ref, {
          ultimos4: "6011",
          estado: "Activa",
          estadoBanco: "NORM",
          fechaCorte: data.fechaCorte ?? 26,
          fechaPago: data.fechaPago ?? 20,
          fechaVencimientoPlastico: data.fechaVencimientoPlastico || "2029-01",
          limiteCredito: limiteRD,
          saldoActual: 48436.9,
          saldoAnterior: Number(prevRD.toFixed(2)),
          disponibleConSobregiro: Number(Math.max(limiteRD * 1.2 - 48436.9, 0).toFixed(2)),
          tieneMonedaSecundaria: true,
          limiteCreditoUSD: limiteUSD,
          saldoActualUSD: 336.49,
          saldoAnteriorUSD: Number(prevUSD.toFixed(2)),
          disponibleConSobregiroUSD: Number(Math.max(limiteUSD * 1.2 - 336.49, 0).toFixed(2)),
          cuotasVencidasUSD: 0,
          cuotasVencidas: 0,
          syncStatementTag: RESUMEN_TAG,
        });
      }
    }
  }

  if (!tarjetaEncontrada && tarjetasSnap.empty) {
    await addDoc(collection(db, "tarjetas"), {
      nombre: "Tarjeta de Credito Local",
      tipoTarjeta: "Crédito",
      ultimos4: "6011",
      estado: "Activa",
      estadoBanco: "NORM",
      fechaCorte: 25,
      fechaPago: 20,
      fechaVencimientoPlastico: "2029-01",
      limiteCredito: 41000,
      saldoActual: 48436.9,
      saldoAnterior: 45426.63,
      pagoMinimo: 4272.13,
      balanceAlCorte: 45426.63,
      disponibleConSobregiro: 763.1,
      tieneMonedaSecundaria: true,
      limiteCreditoUSD: 500,
      saldoActualUSD: 336.49,
      saldoAnteriorUSD: 320.17,
      pagoMinimoUSD: 25.22,
      balanceAlCorteUSD: 318.53,
      disponibleConSobregiroUSD: 263.51,
      cuotasVencidasUSD: 0,
      cuotasVencidas: 0,
      syncStatementTag: RESUMEN_TAG,
      entidadId: entPopular?.id || null,
      entidadName: entPopular?.name || "Banco Popular",
      tasaInteres: null,
      notas: "Detalle de tarjeta de crédito 6011",
      color: "azul",
      marca: "Visa",
      diasGracia: 22,
      createdAt: serverTimestamp(),
    });
  }

  await setDoc(flagRef, { aplicado: true, tag: RESUMEN_TAG, aplicadoEn: serverTimestamp() });
}

// Actualiza los montos vigentes de la Tarjeta de Crédito Local *6011 (2026-12-05):
// - Balance RD$: 48,436.90 | Pago mínimo RD$: 4,272.13
// - Balance USD: 336.49    | Pago mínimo USD: 25.22
// - Fecha de corte: día 25
// Protegida con bandera única para ejecutarse una sola vez y respetar pagos/ediciones futuras.
export async function sincronizarTarjeta6011Dic2026() {
  if (!isOwnerUser(getCurrentDbUser())) return;

  const SYNC_TAG = "2026-12-05-v1";
  const flagRef = doc(db, "config", "resumenTarjeta6011_20261205v1");
  const flagSnap = await getDoc(flagRef);
  if (flagSnap.exists()) return;

  const [tarjetasSnap, entidadesSnap] = await Promise.all([
    getDocs(collection(db, "tarjetas")),
    getDocs(collection(db, "entidades")),
  ]);

  const entidadesList = entidadesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const entPopular = entidadesList.find((e) => {
    const n = normBancoTxt(e.name);
    return n.includes("popular") && !n.includes("asociacion") && !n.includes("apap");
  });

  let tarjetaEncontrada = false;
  for (const docSnap of tarjetasSnap.docs) {
    const data = docSnap.data();
    const u4 = (data.ultimos4 || "").trim();
    const nom = (data.nombre || "").toLowerCase();
    const coincide =
      u4.includes("6011") ||
      nom.includes("6011") ||
      nom.includes("local") ||
      (tarjetasSnap.docs.length === 1 && (data.tipoTarjeta || "Crédito") === "Crédito");

    if (coincide) {
      tarjetaEncontrada = true;
      const limiteRD = Number(data.limiteCredito) || 41000;
      const limiteUSD = Number(data.limiteCreditoUSD) || 500;
      const prevRD =
        data.saldoActual != null && Math.abs(Number(data.saldoActual) - 48436.9) >= 0.01
          ? Number(data.saldoActual)
          : data.saldoAnterior != null
          ? Number(data.saldoAnterior)
          : 45426.63;
      const prevUSD =
        data.saldoActualUSD != null && Math.abs(Number(data.saldoActualUSD) - 336.49) >= 0.01
          ? Number(data.saldoActualUSD)
          : data.saldoAnteriorUSD != null
          ? Number(data.saldoAnteriorUSD)
          : 320.17;

      await updateDoc(docSnap.ref, {
        ultimos4: u4 || "6011",
        estado: "Activa",
        estadoBanco: "NORM",
        fechaCorte: 25,
        fechaPago: data.fechaPago ?? 20,
        fechaVencimientoPlastico: data.fechaVencimientoPlastico || "2029-01",
        limiteCredito: limiteRD,
        saldoActual: 48436.9,
        saldoAnterior: Number(prevRD.toFixed(2)),
        pagoMinimo: 4272.13,
        disponibleConSobregiro: Number(Math.max(limiteRD * 1.2 - 48436.9, 0).toFixed(2)),
        tieneMonedaSecundaria: true,
        limiteCreditoUSD: limiteUSD,
        saldoActualUSD: 336.49,
        saldoAnteriorUSD: Number(prevUSD.toFixed(2)),
        pagoMinimoUSD: 25.22,
        disponibleConSobregiroUSD: Number(Math.max(limiteUSD * 1.2 - 336.49, 0).toFixed(2)),
        cuotasVencidasUSD: 0,
        cuotasVencidas: 0,
        syncStatementTag: SYNC_TAG,
      });
    }
  }

  if (!tarjetaEncontrada && tarjetasSnap.empty) {
    await addDoc(collection(db, "tarjetas"), {
      nombre: "Tarjeta de Credito Local",
      tipoTarjeta: "Crédito",
      ultimos4: "6011",
      estado: "Activa",
      estadoBanco: "NORM",
      fechaCorte: 25,
      fechaPago: 20,
      fechaVencimientoPlastico: "2029-01",
      limiteCredito: 41000,
      saldoActual: 48436.9,
      saldoAnterior: 45426.63,
      pagoMinimo: 4272.13,
      balanceAlCorte: 45426.63,
      disponibleConSobregiro: 763.1,
      tieneMonedaSecundaria: true,
      limiteCreditoUSD: 500,
      saldoActualUSD: 336.49,
      saldoAnteriorUSD: 320.17,
      pagoMinimoUSD: 25.22,
      balanceAlCorteUSD: 318.53,
      disponibleConSobregiroUSD: 263.51,
      cuotasVencidasUSD: 0,
      cuotasVencidas: 0,
      syncStatementTag: SYNC_TAG,
      entidadId: entPopular?.id || null,
      entidadName: entPopular?.name || "Banco Popular",
      tasaInteres: null,
      notas: "Detalle de tarjeta de crédito 6011",
      color: "azul",
      marca: "Visa",
      diasGracia: 22,
      createdAt: serverTimestamp(),
    });
  }

  await setDoc(flagRef, { aplicado: true, tag: SYNC_TAG, aplicadoEn: serverTimestamp() });
}

// Mantiene compatibilidad de exportación ejecutando la sincronización integral de productos
export async function sincronizarTarjetaCreditoLocal() {
  return sincronizarResumenProductosBancoPopular();
}

// Actualiza a RD$ 69,496.00 el monto/saldo del préstamo del BHD gestionado por una empresa de abogados.
// Protegida con bandera única en Firestore para ejecutarse una sola vez y respetar pagos o ediciones posteriores.
export async function sincronizarPrestamoBHDAbogados20261211() {
  if (!isOwnerUser(getCurrentDbUser())) return;

  const SYNC_TAG = "2026-12-11-v1";
  const MONTO_OBJETIVO = 69496.0;
  const flagRef = doc(db, "config", "prestamoBHDAbogados_20261211_v1");
  const flagSnap = await getDoc(flagRef);
  if (flagSnap.exists()) return;

  const [prestamosSnap, movimientosSnap, entidadesSnap] = await Promise.all([
    getDocs(collection(db, "prestamos")),
    getDocs(collection(db, "movimientos")),
    getDocs(collection(db, "entidades")),
  ]);

  const entidadesMap = {};
  for (const d of entidadesSnap.docs) {
    entidadesMap[d.id] = { id: d.id, ...d.data() };
  }

  const prestamosList = prestamosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const movimientosList = movimientosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const clasificarPrestamo = (p) => {
    const ent = p.entidadId ? entidadesMap[p.entidadId] : null;
    const txt = normBancoTxt(
      [
        p.numero,
        p.tipo,
        p.entidadName,
        p.notas,
        p.cuentaDestinoBanco,
        p.cuentaDestinoNombre,
        p.cuentaDestinoBeneficiario,
        p.activoNombre,
        ent?.name,
        ent?.type,
        ent?.notes,
      ]
        .filter(Boolean)
        .join(" ")
    );
    const tieneBHD = txt.includes("bhd");
    const tieneAbogado = /\b(abogad[oa]s?|bufete|juridic[oa]s?|legal(es)?|cobro(s)?|cobranza|judicial|despacho)\b/.test(
      txt
    );
    const noPagado = p.estado !== "Pagado";
    const enMora = p.estado === "En mora";
    return { p, tieneBHD, tieneAbogado, noPagado, enMora };
  };

  const candidatos = prestamosList.map(clasificarPrestamo);

  let match =
    candidatos.find((c) => c.tieneBHD && c.tieneAbogado && c.noPagado && c.enMora) ||
    candidatos.find((c) => c.tieneBHD && c.tieneAbogado && c.noPagado) ||
    candidatos.find((c) => c.tieneBHD && c.tieneAbogado) ||
    candidatos.find((c) => c.tieneBHD && c.enMora) ||
    null;

  if (!match) {
    const bhdActivos = candidatos.filter((c) => c.tieneBHD && c.noPagado);
    if (bhdActivos.length === 1) {
      match = bhdActivos[0];
    }
  }
  if (!match) {
    const abogadoActivos = candidatos.filter((c) => c.tieneAbogado && c.noPagado);
    if (abogadoActivos.length === 1) {
      match = abogadoActivos[0];
    }
  }
  if (!match) {
    const bhdTodos = candidatos.filter((c) => c.tieneBHD);
    if (bhdTodos.length === 1) {
      match = bhdTodos[0];
    }
  }

  if (!match) {
    console.warn("No se encontró el préstamo del BHD en gestión de abogados para actualizar.");
    return;
  }

  const prestamoMatch = match.p;
  if (prestamoMatch.syncPrestamoBHDTag === SYNC_TAG) {
    await setDoc(flagRef, { aplicado: true, prestamoId: prestamoMatch.id, tag: SYNC_TAG, aplicadoEn: serverTimestamp() });
    return;
  }

  const pagado = movimientosList
    .filter(
      (m) =>
        m.category === "Pago de préstamo" &&
        (m.prestamoId === prestamoMatch.id ||
          (m.prestamoNumero && prestamoMatch.numero && m.prestamoNumero === prestamoMatch.numero))
    )
    .reduce((s, m) => s + (Number(m.amount) || 0), 0);

  const prevPendiente = Number(calcularSaldoPendientePrestamo(prestamoMatch, pagado).toFixed(2));
  const updates = {
    saldoActual: MONTO_OBJETIVO,
    pagadoAlSync: Number(pagado.toFixed(2)),
    syncPrestamoBHDTag: SYNC_TAG,
  };
  if (pagado <= 0.01) {
    updates.montoAprobado = MONTO_OBJETIVO;
  }
  if (Math.abs(MONTO_OBJETIVO - prevPendiente) >= 0.01) {
    updates.saldoAnterior = prevPendiente;
  }

  await updateDoc(doc(db, "prestamos", prestamoMatch.id), updates);
  await setDoc(flagRef, {
    aplicado: true,
    prestamoId: prestamoMatch.id,
    montoNuevo: MONTO_OBJETIVO,
    prevPendiente,
    tag: SYNC_TAG,
    aplicadoEn: serverTimestamp(),
  });
}

async function sincronizarSaldoPrestamoPorCodigo({ codigo, numeroRegex, montoObjetivo, flagDocId, syncTag, tagField }) {
  if (!isOwnerUser(getCurrentDbUser())) return;

  const flagRef = doc(db, "config", flagDocId);
  const flagSnap = await getDoc(flagRef);
  if (flagSnap.exists()) return;

  const [prestamosSnap, movimientosSnap] = await Promise.all([
    getDocs(collection(db, "prestamos")),
    getDocs(collection(db, "movimientos")),
  ]);

  const prestamosList = prestamosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const movimientosList = movimientosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const normCodigo = (val) => String(val || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const codigoNorm = normCodigo(codigo);

  let prestamoMatch =
    prestamosList.find((p) => normCodigo(p.numero) === codigoNorm && p.estado !== "Pagado") ||
    prestamosList.find((p) => normCodigo(p.numero) === codigoNorm) ||
    null;

  if (!prestamoMatch) {
    const porTexto = prestamosList.filter((p) => {
      const combinado = [p.numero, p.entidadName, p.tipo, p.notas, p.cuentaDestinoNombre].filter(Boolean).join(" ");
      return numeroRegex.test(combinado);
    });
    prestamoMatch = porTexto.find((p) => p.estado !== "Pagado") || porTexto[0] || null;
  }

  if (!prestamoMatch) {
    console.warn(`No se encontró el préstamo ${codigo} para actualizar.`);
    return;
  }

  if (prestamoMatch[tagField] === syncTag) {
    await setDoc(flagRef, {
      aplicado: true,
      prestamoId: prestamoMatch.id,
      numero: prestamoMatch.numero || codigo,
      tag: syncTag,
      aplicadoEn: serverTimestamp(),
    });
    return;
  }

  const pagado = movimientosList
    .filter(
      (m) =>
        m.category === "Pago de préstamo" &&
        (m.prestamoId === prestamoMatch.id ||
          (m.prestamoNumero && prestamoMatch.numero && normCodigo(m.prestamoNumero) === normCodigo(prestamoMatch.numero)))
    )
    .reduce((s, m) => s + (Number(m.amount) || 0), 0);

  const prevPendiente = Number(calcularSaldoPendientePrestamo(prestamoMatch, pagado).toFixed(2));
  const updates = {
    saldoActual: montoObjetivo,
    pagadoAlSync: Number(pagado.toFixed(2)),
    [tagField]: syncTag,
  };
  if (pagado <= 0.01) {
    updates.montoAprobado = montoObjetivo;
  }
  if (Math.abs(montoObjetivo - prevPendiente) >= 0.01) {
    updates.saldoAnterior = prevPendiente;
  }
  if (prestamoMatch.estado === "Pagado") {
    updates.estado = "Activo";
    updates.marcadoPagadoManual = false;
  }

  await updateDoc(doc(db, "prestamos", prestamoMatch.id), updates);
  await setDoc(flagRef, {
    aplicado: true,
    prestamoId: prestamoMatch.id,
    numero: prestamoMatch.numero || codigo,
    montoNuevo: montoObjetivo,
    prevPendiente,
    tag: syncTag,
    aplicadoEn: serverTimestamp(),
  });
}

// Actualiza a RD$ 12,321.82 el monto/saldo pendiente del préstamo PT12.
export async function sincronizarPrestamoPT12_20261211() {
  return sincronizarSaldoPrestamoPorCodigo({
    codigo: "PT12",
    numeroRegex: /\bpt[\s-]?12\b/i,
    montoObjetivo: 12321.82,
    flagDocId: "prestamoPT12_20261211_v1",
    syncTag: "2026-12-11-pt12-v1",
    tagField: "syncPrestamoPT12Tag",
  });
}

// Actualiza a RD$ 30,643.00 el monto/saldo pendiente del préstamo PT10.
export async function sincronizarPrestamoPT10_20261211() {
  return sincronizarSaldoPrestamoPorCodigo({
    codigo: "PT10",
    numeroRegex: /\bpt[\s-]?10\b/i,
    montoObjetivo: 30643.0,
    flagDocId: "prestamoPT10_20261211_v1",
    syncTag: "2026-12-11-pt10-v1",
    tagField: "syncPrestamoPT10Tag",
  });
}

// Actualiza a RD$ 31,423.00 el monto/saldo pendiente del préstamo de Vana (PT10 / Vana Credito).
export async function sincronizarPrestamoVana_20261214() {
  return sincronizarSaldoPrestamoPorCodigo({
    codigo: "PT10",
    numeroRegex: /\b(?:vana(?:\s*credito)?|pt[\s-]?10)\b/i,
    montoObjetivo: 31423.0,
    flagDocId: "prestamoVana_20261214_v1",
    syncTag: "2026-12-14-vana-v1",
    tagField: "syncPrestamoVanaTag",
  });
}


// ---- Biblioteca: registro personal de libros (estilo Goodreads) ----
export function watchLibros(onChange, onError) {
  return onSnapshot(
    collection(db, "libros"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => {
        const oa = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const ob = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return ob - oa;
      });
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addLibro({ titulo, autor, estado, genero, calificacion, notas, portadaUrl }) {
  const tituloTrim = (titulo || "").trim();
  if (!tituloTrim) throw new Error("Ponle un título al libro");
  const docRef = await addDoc(collection(db, "libros"), {
    titulo: tituloTrim,
    autor: (autor || "").trim(),
    estado: estado || "Pendiente",
    genero: genero || "",
    calificacion: calificacion || null,
    notas: notas || "",
    portadaUrl: portadaUrl || null,
    fechaInicio: null,
    fechaFin: null,
    ultimaPosicion: null,
    progresoPct: null,
    createdAt: serverTimestamp(),
  });
  return docRef;
}

export async function updateLibro(id, fields) {
  await updateDoc(doc(db, "libros", id), fields);
}

// Asegura que solo un libro esté marcado como "Leyendo" a la vez — pasa
// cualquier otro que esté en ese estado a "Pendiente".
export async function demoteOtrosLeyendo(exceptId) {
  const librosSnap = await getDocs(query(collection(db, "libros"), where("estado", "==", "Leyendo")));
  await Promise.all(
    librosSnap.docs.filter((d) => d.id !== exceptId).map((d) => updateDoc(doc(db, "libros", d.id), { estado: "Pendiente" }))
  );
}

// Marcadores de texto importante dentro de un libro (resaltados) — se
// guardan como un array en el propio documento del libro, cada uno con la
// posición exacta (CFI range) para poder volver a resaltarlos al reabrir.
export async function agregarMarcadorLibro(id, marcador) {
  await updateDoc(doc(db, "libros", id), { marcadores: arrayUnion(marcador) });
}

export async function quitarMarcadorLibro(id, marcador) {
  await updateDoc(doc(db, "libros", id), { marcadores: arrayRemove(marcador) });
}

export async function deleteLibro(id) {
  await deleteDoc(doc(db, "libros", id));
}

export function watchMembresias(onChange, onError) {
  return onSnapshot(
    collection(db, "membresias"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addMembresia({
  nombre,
  tipo,
  entidadId,
  entidadName,
  costo,
  frecuencia,
  diaPago,
  fechaInicio,
  fechaExpiracion,
  alertarExpiracion,
  diasAvisoExpiracion,
  diasAvisoPago,
  estado,
  notas,
  color,
  nivel,
}) {
  await addDoc(collection(db, "membresias"), {
    nombre,
    tipo,
    entidadId: entidadId || null,
    entidadName: entidadName || "",
    costo: costo ?? null,
    frecuencia,
    diaPago: diaPago ?? null,
    fechaInicio: fechaInicio || null,
    fechaExpiracion: fechaExpiracion || null,
    alertarExpiracion: alertarExpiracion !== false,
    diasAvisoExpiracion: diasAvisoExpiracion ? Number(diasAvisoExpiracion) : 5,
    diasAvisoPago: diasAvisoPago ? Number(diasAvisoPago) : null,
    color: color || "azul",
    nivel: nivel || "",
    estado,
    notas: notas || "",
    createdAt: serverTimestamp(),
  });
}

export async function updateMembresia(id, fields) {
  await updateDoc(doc(db, "membresias", id), fields);
}

export async function updateMembresiaEstado(id, estado) {
  await updateDoc(doc(db, "membresias", id), { estado });
}

export async function deleteMembresia(id) {
  await deleteDoc(doc(db, "membresias", id));
}

// ============================================================================
// PROGRAMAS DE LEALTAD (Millas Popular, Club Bravísimo, tarjetas y entidades)
// ============================================================================

export function watchProgramasLealtad(onChange, onError) {
  return onSnapshot(
    collection(db, "programasLealtad"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addProgramaLealtad({
  nombre,
  unidad = "puntos",
  entidadId = null,
  entidadName = "",
  entidadLogoUrl = "",
  tipoInstrumento = "tarjeta",
  tarjetaId = null,
  tarjetaNombre = "",
  membresiaId = null,
  membresiaNombre = "",
  esGratis = false,
  activo = true,
  monedaRegla = "DOP",
  montoPorUnidad = 100,
  unidadesPorMonto = 1,
  valorPorUnidad = 0,
  aplicarEn = "consumo",
  redondeo = "floor",
  saldoInicial = 0,
  notas = "",
}) {
  const saldoNum = Math.max(0, Math.round((Number(saldoInicial) || 0) * 100) / 100);
  const historialInicial =
    saldoNum > 0
      ? [
          {
            id: `init_${Date.now()}`,
            fecha: new Date().toISOString().slice(0, 10),
            tipo: "ajuste",
            puntos: saldoNum,
            monto: 0,
            descripcion: "Saldo inicial configurado",
            movimientoId: null,
          },
        ]
      : [];

  return await addDoc(collection(db, "programasLealtad"), {
    nombre: String(nombre || "").trim(),
    unidad: String(unidad || "puntos").trim().toLowerCase(),
    entidadId: entidadId || null,
    entidadName: String(entidadName || "").trim(),
    entidadLogoUrl: String(entidadLogoUrl || "").trim(),
    tipoInstrumento: ["tarjeta", "membresia", "entidad"].includes(tipoInstrumento)
      ? tipoInstrumento
      : "tarjeta",
    tarjetaId: tipoInstrumento === "tarjeta" ? tarjetaId || null : null,
    tarjetaNombre: tipoInstrumento === "tarjeta" ? String(tarjetaNombre || "").trim() : "",
    membresiaId: tipoInstrumento === "membresia" ? membresiaId || null : null,
    membresiaNombre: tipoInstrumento === "membresia" ? String(membresiaNombre || "").trim() : "",
    esGratis: Boolean(esGratis),
    activo: activo !== false,
    monedaRegla: monedaRegla === "USD" ? "USD" : "DOP",
    montoPorUnidad: Math.max(0.01, Number(montoPorUnidad) || 100),
    unidadesPorMonto: Math.max(0.01, Number(unidadesPorMonto) || 1),
    valorPorUnidad: Math.max(0, Number(valorPorUnidad) || 0),
    aplicarEn: ["consumo", "pago", "ambos"].includes(aplicarEn) ? aplicarEn : "consumo",
    redondeo: redondeo === "round" ? "round" : "floor",
    saldo: saldoNum,
    historial: historialInicial,
    notas: String(notas || "").trim(),
    createdAt: serverTimestamp(),
  });
}

export async function updateProgramaLealtad(id, fields) {
  await updateDoc(doc(db, "programasLealtad", id), fields);
}

export async function deleteProgramaLealtad(id) {
  await deleteDoc(doc(db, "programasLealtad", id));
}

export async function ajustarSaldoProgramaLealtad(
  id,
  { tipo = "ajuste", puntos = 0, descripcion = "", monto = 0 }
) {
  const refProg = doc(db, "programasLealtad", id);
  const snap = await getDoc(refProg);
  if (!snap.exists()) return;
  const data = snap.data();
  const actual = Math.max(0, Number(data.saldo) || 0);
  const deltaRaw = Number(puntos) || 0;
  const delta = tipo === "canje" ? -Math.abs(deltaRaw) : deltaRaw;
  const nuevoSaldo = Math.max(0, Math.round((actual + delta) * 100) / 100);
  const historialPrev = Array.isArray(data.historial) ? data.historial : [];
  const entrada = {
    id: `adj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    fecha: new Date().toISOString().slice(0, 10),
    tipo,
    puntos: Math.round(delta * 100) / 100,
    monto: Number(monto) || 0,
    descripcion:
      String(descripcion || "").trim() ||
      (tipo === "canje" ? "Canje de puntos" : "Ajuste manual de saldo"),
    movimientoId: null,
  };
  await updateDoc(refProg, {
    saldo: nuevoSaldo,
    historial: [entrada, ...historialPrev].slice(0, 100),
    updatedAt: serverTimestamp(),
  });
}

async function acumularLealtadPorMovimiento(movimientoId, movPayload) {
  const snap = await getDocs(
    query(collection(db, "programasLealtad"), where("activo", "==", true))
  );
  if (snap.empty) return [];

  const programas = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const necesitaTasa =
    movPayload.monedaTarjeta === "USD" ||
    programas.some((p) => p.monedaRegla === "USD");
  let tasaUSD = 60;
  if (necesitaTasa) {
    try {
      const tcSnap = await getDoc(doc(db, "config", "tipoCambioCache"));
      const rate = tcSnap.exists() ? Number(tcSnap.data()?.rates?.USD) : 0;
      if (rate > 0) tasaUSD = rate;
    } catch {
      // usa tasa por defecto
    }
  }

  let payloadEnriquecido = movPayload;
  if (movPayload.tarjetaId && !movPayload.tarjetaEntidadId) {
    try {
      const tSnap = await getDoc(doc(db, "tarjetas", movPayload.tarjetaId));
      if (tSnap.exists()) {
        const t = tSnap.data();
        payloadEnriquecido = {
          ...movPayload,
          tarjetaNombre: movPayload.tarjetaNombre || t.nombre || t.alias || "",
          tarjetaEntidadId: t.entidadId || null,
          tarjetaEntidadName: t.entidadName || t.banco || "",
        };
      }
    } catch {
      // continúa con payload base
    }
  }

  const coincidencias = evaluarProgramasParaMovimiento(payloadEnriquecido, programas, tasaUSD);
  if (coincidencias.length === 0) return [];

  for (const item of coincidencias) {
    const prog = item.programa;
    const refProg = doc(db, "programasLealtad", prog.id);
    const actualSaldo = Math.max(0, Number(prog.saldo) || 0);
    const nuevoSaldo = Math.round((actualSaldo + item.puntosGanados) * 100) / 100;
    const historialPrev = Array.isArray(prog.historial) ? prog.historial : [];
    if (historialPrev.some((h) => h.movimientoId === movimientoId)) continue;
    const entrada = {
      id: `mov_${movimientoId}_${Date.now()}`,
      fecha: payloadEnriquecido.date || new Date().toISOString().slice(0, 10),
      tipo: "acumulacion",
      puntos: item.puntosGanados,
      monto: Number(payloadEnriquecido.amount) || 0,
      descripcion:
        payloadEnriquecido.description ||
        payloadEnriquecido.entidadName ||
        payloadEnriquecido.tarjetaNombre ||
        payloadEnriquecido.category ||
        "Pago registrado",
      movimientoId,
    };
    await updateDoc(refProg, {
      saldo: nuevoSaldo,
      historial: [entrada, ...historialPrev].slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  }
  return coincidencias;
}

export async function sincronizarLealtadDesdeMovimientos() {
  const [progSnap, movSnap, tarSnap, tcSnap] = await Promise.all([
    getDocs(query(collection(db, "programasLealtad"), where("activo", "==", true))),
    getDocs(collection(db, "movimientos")),
    getDocs(collection(db, "tarjetas")),
    getDoc(doc(db, "config", "tipoCambioCache")).catch(() => null),
  ]);
  if (progSnap.empty || movSnap.empty) {
    return { movimientosAcreditados: 0, puntosTotales: 0, programasActualizados: 0 };
  }

  const tasaRate = tcSnap && tcSnap.exists() ? Number(tcSnap.data()?.rates?.USD) : 0;
  const tasaUSD = tasaRate > 0 ? tasaRate : 60;
  const tarjetasMap = new Map(tarSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
  const programas = progSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const cambiosPorProg = new Map();
  for (const p of programas) {
    const historial = Array.isArray(p.historial) ? p.historial : [];
    const yaRegistrados = new Set(historial.map((h) => h?.movimientoId).filter(Boolean));
    cambiosPorProg.set(p.id, {
      programa: p,
      saldo: Math.max(0, Number(p.saldo) || 0),
      historial: [...historial],
      yaRegistrados,
      nuevasEntradas: [],
      puntosSumados: 0,
    });
  }

  const movsOrdenados = movSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));

  let movimientosAcreditados = 0;
  let puntosTotales = 0;

  for (const mov of movsOrdenados) {
    const t = mov.tarjetaId ? tarjetasMap.get(mov.tarjetaId) : null;
    const payload = {
      ...mov,
      tarjetaNombre: mov.tarjetaNombre || t?.nombre || t?.alias || "",
      tarjetaEntidadId: mov.tarjetaEntidadId || t?.entidadId || null,
      tarjetaEntidadName: mov.tarjetaEntidadName || t?.entidadName || t?.banco || "",
    };
    const coincidencias = evaluarProgramasParaMovimiento(payload, programas, tasaUSD);
    let acreditoEsteMov = false;
    for (const item of coincidencias) {
      const bucket = cambiosPorProg.get(item.programa.id);
      if (!bucket || bucket.yaRegistrados.has(mov.id)) continue;
      bucket.yaRegistrados.add(mov.id);
      bucket.saldo = Math.round((bucket.saldo + item.puntosGanados) * 100) / 100;
      bucket.puntosSumados = Math.round((bucket.puntosSumados + item.puntosGanados) * 100) / 100;
      bucket.nuevasEntradas.unshift({
        id: `mov_${mov.id}_sync_${Date.now()}`,
        fecha: mov.date || new Date().toISOString().slice(0, 10),
        tipo: "acumulacion",
        puntos: item.puntosGanados,
        monto: Number(mov.amount) || 0,
        descripcion:
          mov.description ||
          mov.entidadName ||
          payload.tarjetaNombre ||
          mov.category ||
          "Pago registrado",
        movimientoId: mov.id,
      });
      puntosTotales = Math.round((puntosTotales + item.puntosGanados) * 100) / 100;
      acreditoEsteMov = true;
    }
    if (acreditoEsteMov) movimientosAcreditados += 1;
  }

  let programasActualizados = 0;
  for (const bucket of cambiosPorProg.values()) {
    if (bucket.nuevasEntradas.length === 0) continue;
    await updateDoc(doc(db, "programasLealtad", bucket.programa.id), {
      saldo: bucket.saldo,
      historial: [...bucket.nuevasEntradas, ...bucket.historial].slice(0, 100),
      updatedAt: serverTimestamp(),
    });
    programasActualizados += 1;
  }

  return { movimientosAcreditados, puntosTotales, programasActualizados };
}

async function revertirLealtadPorMovimiento(movimientoId) {
  if (!movimientoId) return;
  const snap = await getDocs(collection(db, "programasLealtad"));
  if (snap.empty) return;

  for (const d of snap.docs) {
    const data = d.data();
    const historial = Array.isArray(data.historial) ? data.historial : [];
    const afectados = historial.filter((h) => h.movimientoId === movimientoId);
    if (afectados.length === 0) continue;

    const totalRevertir = afectados.reduce((s, h) => s + (Number(h.puntos) || 0), 0);
    const actualSaldo = Math.max(0, Number(data.saldo) || 0);
    const nuevoSaldo = Math.max(0, Math.round((actualSaldo - totalRevertir) * 100) / 100);
    const historialLimpio = historial.filter((h) => h.movimientoId !== movimientoId);

    await updateDoc(d.ref, {
      saldo: nuevoSaldo,
      historial: historialLimpio,
      updatedAt: serverTimestamp(),
    });
  }
}

export function watchFuentesIngreso(onChange, onError) {
  return onSnapshot(
    collection(db, "fuentesIngreso"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addFuenteIngreso({
  nombre,
  tipo,
  entidadId,
  entidadName,
  montoEsperado,
  frecuencia,
  diaPago,
  estado,
  notas,
  codigoEmpleado,
  diasVacacionesAnuales,
  aplicaDeduccionesLey,
  aplicaDobleSueldo,
  mesDobleSueldo,
  diaDobleSueldo,
  montoDobleSueldo,
  aplicaBonificacion,
  mesBonificacion,
  diaBonificacion,
  diasBonificacion,
  montoBonificacion,
}) {
  await addDoc(collection(db, "fuentesIngreso"), {
    nombre,
    tipo,
    entidadId: entidadId || null,
    entidadName: entidadName || "",
    montoEsperado: montoEsperado ?? null,
    frecuencia,
    diaPago: diaPago || "",
    estado,
    notas: notas || "",
    codigoEmpleado: codigoEmpleado || "",
    diasVacacionesAnuales: diasVacacionesAnuales ?? null,
    aplicaDeduccionesLey: Boolean(aplicaDeduccionesLey),
    aplicaDobleSueldo: aplicaDobleSueldo !== undefined ? Boolean(aplicaDobleSueldo) : tipo === "Salario",
    mesDobleSueldo: mesDobleSueldo ?? null,
    diaDobleSueldo: diaDobleSueldo ?? null,
    montoDobleSueldo: montoDobleSueldo ?? null,
    aplicaBonificacion: aplicaBonificacion !== undefined ? Boolean(aplicaBonificacion) : tipo === "Salario",
    mesBonificacion: mesBonificacion ?? null,
    diaBonificacion: diaBonificacion ?? null,
    diasBonificacion: diasBonificacion ?? null,
    montoBonificacion: montoBonificacion ?? null,
    createdAt: serverTimestamp(),
  });
}

export async function updateFuenteIngreso(id, fields) {
  await updateDoc(doc(db, "fuentesIngreso", id), fields);
}

export async function updateFuenteIngresoEstado(id, estado) {
  await updateDoc(doc(db, "fuentesIngreso", id), { estado });
}

export async function deleteFuenteIngreso(id) {
  await deleteDoc(doc(db, "fuentesIngreso", id));
}

export function watchIngresosPuntuales(onChange, onError) {
  return onSnapshot(
    collection(db, "ingresosPuntuales"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addIngresoPuntual({ fuenteIngresoId, fuenteIngresoNombre, tipo, monto, fecha, notas }) {
  await addDoc(collection(db, "ingresosPuntuales"), {
    fuenteIngresoId,
    fuenteIngresoNombre: fuenteIngresoNombre || "",
    tipo,
    monto: monto ?? null,
    fecha: fecha || null,
    notas: notas || "",
    recibido: false,
    createdAt: serverTimestamp(),
  });
}

export async function deleteIngresoPuntual(id) {
  await deleteDoc(doc(db, "ingresosPuntuales", id));
}

// Marca un ingreso puntual como recibido y registra el movimiento
// correspondiente. No debe poder revertirse una vez recibido.
export async function marcarIngresoPuntualRecibido(id, ingreso) {
  await addMovimiento({
    type: "Ingreso",
    category: ingreso.tipo,
    amount: ingreso.monto,
    description: `${ingreso.tipo} — ${ingreso.fuenteIngresoNombre}`,
    date: ingreso.fecha || new Date().toISOString().slice(0, 10),
    fuenteIngresoId: ingreso.fuenteIngresoId,
    fuenteIngresoNombre: ingreso.fuenteIngresoNombre,
  });
  await updateDoc(doc(db, "ingresosPuntuales", id), { recibido: true });
}

export function watchAsignacionesExtraordinarias(onChange, onError) {
  return onSnapshot(
    collection(db, "asignacionesExtraordinarias"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => String(a.fechaEvento || "").localeCompare(String(b.fechaEvento || "")));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addAsignacionExtraordinaria({
  eventoKey,
  eventoTitulo,
  eventoTipo,
  year,
  fechaEvento,
  fechaEtiqueta,
  quincena,
  periodoKey,
  categoriaSegmento,
  destinoTipo,
  destinoId = null,
  destinoNombre,
  subdestinoCuentaId = null,
  subdestinoCuentaNombre = "",
  entidadId = null,
  entidadName = "",
  categoriaGasto = "",
  moneda = "DOP",
  montoOriginal,
  tasaCambioUsada = null,
  montoDOP,
  notas = "",
  aplicadoAPresupuesto = false,
  montoAplicadoCelda = 0,
  origenEstrategia = false,
  estrategiaMetodo = null,
}) {
  const docRef = await addDoc(collection(db, "asignacionesExtraordinarias"), {
    eventoKey: eventoKey || "",
    eventoTitulo: eventoTitulo || "",
    eventoTipo: eventoTipo || "",
    year: Number(year) || new Date().getFullYear(),
    fechaEvento: fechaEvento || "",
    fechaEtiqueta: fechaEtiqueta || "",
    quincena: quincena || "",
    periodoKey: periodoKey || "",
    categoriaSegmento: categoriaSegmento || "otro",
    destinoTipo: destinoTipo || "otro",
    destinoId: destinoId || null,
    destinoNombre: destinoNombre || "",
    subdestinoCuentaId: subdestinoCuentaId || null,
    subdestinoCuentaNombre: subdestinoCuentaNombre || "",
    entidadId: entidadId || null,
    entidadName: entidadName || "",
    categoriaGasto: categoriaGasto || "",
    moneda: moneda === "USD" ? "USD" : "DOP",
    montoOriginal: Number(montoOriginal) || Number(montoDOP) || 0,
    tasaCambioUsada: tasaCambioUsada ? Number(tasaCambioUsada) : null,
    montoDOP: Number(montoDOP) || 0,
    notas: (notas || "").trim(),
    aplicadoAPresupuesto: Boolean(aplicadoAPresupuesto),
    montoAplicadoCelda: Number(montoAplicadoCelda) || 0,
    origenEstrategia: Boolean(origenEstrategia),
    estrategiaMetodo: estrategiaMetodo || null,
    ejecutada: false,
    fechaEjecucion: null,
    movimientoId: null,
    createdAt: serverTimestamp(),
  });
  return docRef;
}

export async function updateAsignacionExtraordinaria(id, fields) {
  await updateDoc(doc(db, "asignacionesExtraordinarias", id), {
    ...fields,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteAsignacionExtraordinaria(id) {
  await deleteDoc(doc(db, "asignacionesExtraordinarias", id));
}

export async function ejecutarAsignacionExtraordinaria(
  asignacion,
  { cuentaOrigen = null, cuentaDestino = null, fecha = new Date().toISOString().slice(0, 10) } = {}
) {
  if (!asignacion || !asignacion.id) return null;
  const metodoPago = cuentaOrigen ? "Transferencia" : "Efectivo";
  const montoOriginal = Number(asignacion.montoOriginal ?? asignacion.montoDOP) || 0;
  const montoDOP = Number(asignacion.montoDOP ?? asignacion.montoOriginal) || 0;
  const esUSD = asignacion.moneda === "USD";
  const descBase = asignacion.eventoTitulo
    ? `${asignacion.destinoNombre || "Compromiso"} (${asignacion.eventoTitulo})`
    : asignacion.destinoNombre || "Asignación extraordinaria";
  const description = asignacion.notas ? `${descBase} · ${asignacion.notas}` : descBase;

  let movPayload;
  if (asignacion.destinoTipo === "tarjeta") {
    movPayload = {
      type: "Gasto",
      category: "Pago de tarjeta",
      amount: esUSD ? montoOriginal : montoDOP,
      description,
      date: fecha,
      metodoPago,
      entidadId: asignacion.entidadId || null,
      entidadName: asignacion.entidadName || "",
      tarjetaId: asignacion.destinoId || null,
      tarjetaNombre: asignacion.destinoNombre || "",
      monedaTarjeta: esUSD ? "USD" : "RDS",
      cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
      cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
    };
  } else if (asignacion.destinoTipo === "prestamo") {
    movPayload = {
      type: "Gasto",
      category: "Pago de préstamo",
      amount: montoDOP,
      description,
      date: fecha,
      metodoPago,
      entidadId: asignacion.entidadId || null,
      entidadName: asignacion.entidadName || "",
      prestamoId: asignacion.destinoId || null,
      prestamoNumero: asignacion.destinoNombre || "",
      cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
      cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
    };
  } else if (asignacion.destinoTipo === "ahorro") {
    const destId = cuentaDestino?.id || asignacion.subdestinoCuentaId || null;
    const destNombre = cuentaDestino?.nombre || asignacion.subdestinoCuentaNombre || "";
    const destTipo = cuentaDestino?.tipo || "Ahorro";
    movPayload = {
      type: "Gasto",
      category: destId ? destTipo : "Ahorro",
      amount: montoDOP,
      description,
      date: fecha,
      clasificacion: "Fijo",
      metodoPago,
      entidadId: cuentaDestino?.entidadId || asignacion.entidadId || null,
      entidadName: cuentaDestino?.entidadName || asignacion.entidadName || "",
      cuentaId: destId,
      cuentaNombre: destNombre,
      cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
      cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
    };
  } else {
    movPayload = {
      type: "Gasto",
      category: asignacion.categoriaGasto || asignacion.destinoNombre || "Otros gastos",
      amount: montoDOP,
      description,
      date: fecha,
      clasificacion: "Variable",
      metodoPago,
      entidadId: asignacion.entidadId || null,
      entidadName: asignacion.entidadName || "",
      cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
      cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
    };
  }

  const movRef = await addMovimiento(movPayload);
  await updateDoc(doc(db, "asignacionesExtraordinarias", asignacion.id), {
    ejecutada: true,
    fechaEjecucion: fecha,
    movimientoId: movRef?.id || null,
    cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
    cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
    updatedAt: serverTimestamp(),
  });
  return movRef;
}

export function watchCategoriasGasto(onChange, onError) {
  return onSnapshot(
    collection(db, "categoriasGasto"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addCategoriaGasto({
  nombre,
  clasificacion,
  metodoPagoDefault,
  color,
  tipoGastoChecklist,
  categoriaSuperior,
  soloAsignablePorPuntos,
  esNoEsencial,
  entidadId,
  entidadName,
  urlPago,
  autoPagoCorreo,
}) {
  const esNoEsencialFinal = esNoEsencial !== undefined ? Boolean(esNoEsencial) : Boolean(soloAsignablePorPuntos);
  await addDoc(collection(db, "categoriasGasto"), {
    nombre,
    clasificacion,
    metodoPagoDefault: metodoPagoDefault || "Efectivo",
    color: color || null,
    tipoGastoChecklist: tipoGastoChecklist || null,
    categoriaSuperior: categoriaSuperior || null,
    soloAsignablePorPuntos: Boolean(soloAsignablePorPuntos ?? esNoEsencialFinal),
    esNoEsencial: esNoEsencialFinal,
    entidadId: entidadId || null,
    entidadName: entidadName || "",
    urlPago: urlPago || "",
    autoPagoCorreo: autoPagoCorreo || null,
    createdAt: serverTimestamp(),
  });
}

export async function updateCategoriaGasto(id, fields) {
  await updateDoc(doc(db, "categoriasGasto", id), fields);
}

export async function deleteCategoriaGasto(id) {
  await deleteDoc(doc(db, "categoriasGasto", id));
}

export function watchPresupuestoAnual(year, onChange, onError) {
  return onSnapshot(
    doc(db, "presupuestos", String(year)),
    (snap) => onChange(snap.exists() ? snap.data() : {}),
    (err) => onError && onError(err)
  );
}

export function watchPresupuestosHistoricos(onChange, onError) {
  return onSnapshot(
    collection(db, "presupuestos"),
    (snap) => onChange(Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]))),
    (err) => onError && onError(err)
  );
}

export async function setPresupuestoCelda(year, category, month, quincena, amount) {
  await setDoc(
    doc(db, "presupuestos", String(year)),
    { [category]: { [String(month)]: { [quincena]: amount } } },
    { merge: true }
  );
}

export async function setPresupuestoBatch(year, dataByCat) {
  if (!year || !dataByCat || Object.keys(dataByCat).length === 0) return;
  await setDoc(
    doc(db, "presupuestos", String(year)),
    dataByCat,
    { merge: true }
  );
}

// Transferencias de gastos fijos y rubros presupuestados entre quincenas
export function watchTransferenciasPresupuesto(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "transferenciasPresupuesto"),
    (snap) => onChange(snap.exists() ? snap.data().transferencias || [] : []),
    (err) => onError && onError(err)
  );
}

export async function moverGastoQuincena({ categoria, monto, origen, destino, motivo }) {
  if (!categoria || !origen || !destino) return;
  const montoNum = Number(monto) || 0;
  if (montoNum <= 0) return;

  const origenDocRef = doc(db, "presupuestos", String(origen.year));
  const destinoDocRef = doc(db, "presupuestos", String(destino.year));

  const origenSnap = await getDoc(origenDocRef);
  const origenData = origenSnap.exists() ? origenSnap.data() : {};
  const actualOrigen = Number(origenData?.[categoria]?.[String(origen.month)]?.[origen.quincena]) || 0;
  const nuevoOrigen = Math.max(0, actualOrigen - montoNum);

  if (origen.year === destino.year) {
    if (String(origen.month) === String(destino.month)) {
      const actualDestino = Number(origenData?.[categoria]?.[String(destino.month)]?.[destino.quincena]) || 0;
      const nuevoDestino = actualDestino + montoNum;

      await setDoc(
        origenDocRef,
        {
          [categoria]: {
            [String(origen.month)]: {
              [origen.quincena]: nuevoOrigen,
              [destino.quincena]: nuevoDestino,
            },
          },
        },
        { merge: true }
      );
    } else {
      const actualDestino = Number(origenData?.[categoria]?.[String(destino.month)]?.[destino.quincena]) || 0;
      const nuevoDestino = actualDestino + montoNum;

      await setDoc(
        origenDocRef,
        {
          [categoria]: {
            [String(origen.month)]: { [origen.quincena]: nuevoOrigen },
            [String(destino.month)]: { [destino.quincena]: nuevoDestino },
          },
        },
        { merge: true }
      );
    }
  } else {
    const destinoSnap = await getDoc(destinoDocRef);
    const destinoData = destinoSnap.exists() ? destinoSnap.data() : {};
    const actualDestino = Number(destinoData?.[categoria]?.[String(destino.month)]?.[destino.quincena]) || 0;
    const nuevoDestino = actualDestino + montoNum;

    await setDoc(
      origenDocRef,
      { [categoria]: { [String(origen.month)]: { [origen.quincena]: nuevoOrigen } } },
      { merge: true }
    );
    await setDoc(
      destinoDocRef,
      { [categoria]: { [String(destino.month)]: { [destino.quincena]: nuevoDestino } } },
      { merge: true }
    );
  }

  // Si el origen queda en 0 o menos, asegurar limpiar el item en checklistPagos para que no quede residuo
  if (nuevoOrigen <= 0) {
    try {
      const origenPeriodoKey = `${origen.year}-${origen.month}-${origen.quincena}`;
      await setDoc(
        doc(db, "checklistPagos", origenPeriodoKey),
        { items: { [categoria]: { pagado: false, montoOverride: null } } },
        { merge: true }
      );
    } catch {}
  }

  const transfId = `${categoria}_${origen.year}_${origen.month}_${origen.quincena}_${destino.year}_${destino.month}_${destino.quincena}_${Date.now()}`;
  const transfRecord = {
    id: transfId,
    categoria,
    monto: montoNum,
    origen: { year: origen.year, month: origen.month, quincena: origen.quincena },
    destino: { year: destino.year, month: destino.month, quincena: destino.quincena },
    motivo: motivo || "Mover a otra quincena",
    fecha: new Date().toISOString(),
  };

  const transfDocRef = doc(db, "config", "transferenciasPresupuesto");
  const transfSnap = await getDoc(transfDocRef);
  const listaActual = transfSnap.exists() ? transfSnap.data().transferencias || [] : [];
  await setDoc(
    transfDocRef,
    { transferencias: [...listaActual, transfRecord], updatedAt: serverTimestamp() },
    { merge: true }
  );

  return transfRecord;
}

export async function revertirMoverGastoQuincena(transferencia) {
  if (!transferencia || !transferencia.categoria || !transferencia.origen || !transferencia.destino) return;
  const { categoria, monto, origen, destino, id } = transferencia;
  const montoNum = Number(monto) || 0;

  const origenDocRef = doc(db, "presupuestos", String(origen.year));
  const destinoDocRef = doc(db, "presupuestos", String(destino.year));

  const origenSnap = await getDoc(origenDocRef);
  const origenData = origenSnap.exists() ? origenSnap.data() : {};
  const actualOrigen = Number(origenData?.[categoria]?.[String(origen.month)]?.[origen.quincena]) || 0;
  const restauradoOrigen = actualOrigen + montoNum;

  if (origen.year === destino.year) {
    if (String(origen.month) === String(destino.month)) {
      const actualDestino = Number(origenData?.[categoria]?.[String(destino.month)]?.[destino.quincena]) || 0;
      const restauradoDestino = Math.max(0, actualDestino - montoNum);

      await setDoc(
        origenDocRef,
        {
          [categoria]: {
            [String(origen.month)]: {
              [origen.quincena]: restauradoOrigen,
              [destino.quincena]: restauradoDestino,
            },
          },
        },
        { merge: true }
      );
    } else {
      const actualDestino = Number(origenData?.[categoria]?.[String(destino.month)]?.[destino.quincena]) || 0;
      const restauradoDestino = Math.max(0, actualDestino - montoNum);

      await setDoc(
        origenDocRef,
        {
          [categoria]: {
            [String(origen.month)]: { [origen.quincena]: restauradoOrigen },
            [String(destino.month)]: { [destino.quincena]: restauradoDestino },
          },
        },
        { merge: true }
      );
    }
  } else {
    const destinoSnap = await getDoc(destinoDocRef);
    const destinoData = destinoSnap.exists() ? destinoSnap.data() : {};
    const actualDestino = Number(destinoData?.[categoria]?.[String(destino.month)]?.[destino.quincena]) || 0;
    const restauradoDestino = Math.max(0, actualDestino - montoNum);

    await setDoc(
      origenDocRef,
      { [categoria]: { [String(origen.month)]: { [origen.quincena]: restauradoOrigen } } },
      { merge: true }
    );
    await setDoc(
      destinoDocRef,
      { [categoria]: { [String(destino.month)]: { [destino.quincena]: restauradoDestino } } },
      { merge: true }
    );
  }

  const transfDocRef = doc(db, "config", "transferenciasPresupuesto");
  const transfSnap = await getDoc(transfDocRef);
  if (transfSnap.exists()) {
    const lista = transfSnap.data().transferencias || [];
    const filtrada = lista.filter((t) => t.id !== id);
    await setDoc(transfDocRef, { transferencias: filtrada, updatedAt: serverTimestamp() }, { merge: true });
  }
}

const CONFIG_METODOLOGIA_KEY = "smart-finance-metodologia-config";

export function watchMetodologiaPresupuestoConfig(onChange, onError) {
  const getLocal = () => {
    try {
      const saved = localStorage.getItem(CONFIG_METODOLOGIA_KEY);
      return saved ? JSON.parse(saved) : { metodologia: "50-30-20", pilares: {}, customPct: { necesidad: 50, deseo: 30, ahorro: 20 } };
    } catch {
      return { metodologia: "50-30-20", pilares: {}, customPct: { necesidad: 50, deseo: 30, ahorro: 20 } };
    }
  };

  return onSnapshot(
    doc(db, "config", "metodologiaPresupuesto"),
    (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        try { localStorage.setItem(CONFIG_METODOLOGIA_KEY, JSON.stringify(d)); } catch {}
        onChange(d);
      } else {
        onChange(getLocal());
      }
    },
    (err) => {
      console.warn("Metodología config Firestore fallback a local:", err);
      onChange(getLocal());
      if (onError) onError(err);
    }
  );
}

export async function saveMetodologiaPresupuestoConfig(config) {
  try {
    localStorage.setItem(CONFIG_METODOLOGIA_KEY, JSON.stringify(config));
  } catch {}
  try {
    await setDoc(doc(db, "config", "metodologiaPresupuesto"), config, { merge: true });
  } catch (err) {
    console.warn("No se pudo sincronizar configuración de metodología con Firestore:", err);
  }
}

export function watchContratos(onChange, onError) {
  return onSnapshot(
    collection(db, "contratos"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addContrato({
  nombre,
  tipo,
  entidadId,
  entidadName,
  numeroContrato,
  montoEstimado,
  diaPago,
  diasGracia,
  fechaInicio,
  fechaFin,
  estado,
  notas,
  metodoPago,
  tarjetaId,
  tarjetaNombre,
  autoPagoCorreo,
}) {
  const montoNum = montoEstimado != null && Number.isFinite(Number(montoEstimado)) && Number(montoEstimado) > 0
    ? Number(montoEstimado)
    : null;
  const diaNum = diaPago != null && Number.isFinite(Number(diaPago)) && Number(diaPago) > 0
    ? Number(diaPago)
    : null;
  const graciaNum = diasGracia != null && Number.isFinite(Number(diasGracia))
    ? Math.max(Math.round(Number(diasGracia)), 0)
    : 0;
  await addDoc(collection(db, "contratos"), {
    nombre,
    tipo,
    entidadId: entidadId || null,
    entidadName: entidadName || "",
    numeroContrato: numeroContrato || "",
    montoEstimado: montoNum,
    diaPago: diaNum,
    diasGracia: graciaNum,
    fechaInicio: fechaInicio || null,
    fechaFin: fechaFin || null,
    estado: estado || "Activo",
    notas: notas || "",
    metodoPago: metodoPago || null,
    tarjetaId: tarjetaId || null,
    tarjetaNombre: tarjetaNombre || "",
    autoPagoCorreo: autoPagoCorreo || null,
    createdAt: serverTimestamp(),
  });
}

export async function updateContrato(id, fields) {
  await updateDoc(doc(db, "contratos", id), fields);
}

export async function updateContratoEstado(id, estado) {
  await updateDoc(doc(db, "contratos", id), { estado });
}

export async function deleteContrato(id) {
  await deleteDoc(doc(db, "contratos", id));
}

export async function setContratoPresupuestoCelda(id, year, month, quincena, amount) {
  await updateDoc(doc(db, "contratos", id), {
    [`presupuestoOverrides.${year}-${month}-${quincena}`]: Number(amount) || 0,
  });
}

export async function quitarContratoPresupuestoCelda(id, year, month, quincena) {
  await updateDoc(doc(db, "contratos", id), {
    [`presupuestoOverrides.${year}-${month}-${quincena}`]: deleteField(),
  });
}

export function watchAcciones(onChange, onError) {
  return onSnapshot(
    collection(db, "acciones"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => (a.symbol || "").localeCompare(b.symbol || ""));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addAccion({ symbol, nombre }) {
  await addDoc(collection(db, "acciones"), { symbol: symbol.toUpperCase(), nombre: nombre || "", createdAt: serverTimestamp() });
}

export async function deleteAccion(id) {
  await deleteDoc(doc(db, "acciones", id));
}

export function watchAccionesConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "acciones"),
    (snap) => onChange(snap.exists() ? snap.data() : null),
    (err) => onError && onError(err)
  );
}

export async function saveAccionesConfig(apiKey) {
  await setDoc(doc(db, "config", "acciones"), { apiKey });
}

export function watchAccionesPrecios(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "accionesPrecios"),
    (snap) => onChange(snap.exists() ? snap.data() : null),
    (err) => onError && onError(err)
  );
}

export async function saveAccionesPrecios(prices, symbols) {
  await setDoc(doc(db, "config", "accionesPrecios"), {
    prices,
    symbols,
    fetchedAt: serverTimestamp(),
  });
}

export function watchTipoCambioCache(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "tipoCambio"),
    (snap) => onChange(snap.exists() ? snap.data() : null),
    (err) => onError && onError(err)
  );
}

export async function saveTipoCambioCache(rates) {
  await setDoc(doc(db, "config", "tipoCambio"), { rates, fetchedAt: serverTimestamp() });
}

export function watchNotifConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "notificaciones"),
    (snap) => onChange(snap.exists() ? snap.data() : null),
    (err) => onError && onError(err)
  );
}

export async function saveNotifConfig(email) {
  await setDoc(doc(db, "config", "notificaciones"), { email });
}

export function watchWhatsappNotifConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "whatsappNotif"),
    (snap) => onChange(snap.exists() ? snap.data() : { activo: true }),
    (err) => onError && onError(err)
  );
}

export async function saveWhatsappNotifConfig(data) {
  await setDoc(doc(db, "config", "whatsappNotif"), data, { merge: true });
}

export function watchPushNotifConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "pushNotif"),
    (snap) =>
      onChange(
        snap.exists()
          ? snap.data()
          : { activo: true, hora: "09:00", pagos: true, supermercado: true }
      ),
    (err) => onError && onError(err)
  );
}

export async function savePushNotifConfig(data) {
  await setDoc(doc(db, "config", "pushNotif"), data, { merge: true });
}

export function watchBravoSyncConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "bravoSync"),
    (snap) => onChange(snap.exists() ? snap.data() : { autoSyncSemanal: true, frecuenciaDias: 7, notificarPorCorreo: true }),
    (err) => onError && onError(err)
  );
}

export async function saveBravoSyncConfig(data) {
  await setDoc(
    doc(db, "config", "bravoSync"),
    {
      ...data,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

// Estrategia de pago de deudas activa (avalancha o bola de nieve) — se
// guarda para poder mencionarla en las notificaciones cuando la deuda
// prioritaria según ese plan esté atrasada.
// "Fondos autosostenibles" — capital invertido por cada gasto fijo cuyo
// rendimiento se supone que paga ese gasto indefinidamente.
export function watchFondosSostenibles(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "fondosSostenibles"),
    (snap) => onChange(snap.exists() ? snap.data()?.fondos || {} : {}),
    (err) => onError && onError(err)
  );
}

export async function activarFondoSostenible(categoriaNombre) {
  const ref = doc(db, "config", "fondosSostenibles");
  const snap = await getDoc(ref);
  const fondos = snap.exists() ? snap.data()?.fondos || {} : {};
  fondos[categoriaNombre] = { activo: true, montoAcumulado: fondos[categoriaNombre]?.montoAcumulado || 0 };
  await setDoc(ref, { fondos }, { merge: true });
}

export async function desactivarFondoSostenible(categoriaNombre) {
  const ref = doc(db, "config", "fondosSostenibles");
  const snap = await getDoc(ref);
  const fondos = snap.exists() ? snap.data()?.fondos || {} : {};
  if (fondos[categoriaNombre]) fondos[categoriaNombre].activo = false;
  await setDoc(ref, { fondos }, { merge: true });
}

export async function actualizarMontoFondoSostenible(categoriaNombre, monto) {
  const ref = doc(db, "config", "fondosSostenibles");
  const snap = await getDoc(ref);
  const fondos = snap.exists() ? snap.data()?.fondos || {} : {};
  fondos[categoriaNombre] = { ...(fondos[categoriaNombre] || { activo: true }), montoAcumulado: Number(monto) || 0 };
  await setDoc(ref, { fondos }, { merge: true });
}

export function watchEstrategiaDeudas(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "estrategiaDeudas"),
    (snap) => onChange(snap.exists() ? snap.data() : {}),
    (err) => onError && onError(err)
  );
}

export async function activarEstrategiaDeudas(metodo, extra = {}) {
  await setDoc(
    doc(db, "config", "estrategiaDeudas"),
    {
      activo: true,
      metodo,
      fechaActivacion: new Date().toISOString(),
      ...extra,
    },
    { merge: true }
  );
}

export async function desactivarEstrategiaDeudas() {
  await setDoc(
    doc(db, "config", "estrategiaDeudas"),
    { activo: false, distribucionAplicada: null },
    { merge: true }
  );
}

// "Pago rápido" — activa destinar todo el excedente disponible (después de
// gastos fijos y cuotas mínimas) a acelerar el pago de una deuda
// específica, sin comprometer los gastos fijos.
export function watchPagoRapido(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "pagoRapido"),
    (snap) => onChange(snap.exists() ? snap.data() : {}),
    (err) => onError && onError(err)
  );
}

export async function activarPagoRapido(deudaId, deudaNombre, extraMensual) {
  await setDoc(doc(db, "config", "pagoRapido"), { activo: true, deudaId, deudaNombre, extraMensual });
}

export async function desactivarPagoRapido() {
  await setDoc(doc(db, "config", "pagoRapido"), { activo: false }, { merge: true });
}

// ---- Integración: registro automático de gastos desde correo (Banco Popular) ----
// El toggle "activo" lo lee la Cloud Function antes de registrar cualquier
// gasto — si está apagado, ignora los correos aunque el Apps Script siga
// corriendo cada 15 min (así se controla desde la app sin tocar el script).
export function watchIntegracionCorreoConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "integracionCorreo"),
    (snap) => onChange(snap.exists() ? snap.data() : { activo: true, tarjetas: ["6011"] }),
    (err) => onError && onError(err)
  );
}

export async function saveIntegracionCorreoConfig({ activo, tarjetas }) {
  await setDoc(doc(db, "config", "integracionCorreo"), { activo, tarjetas: tarjetas || [] }, { merge: true });
}

// Estado de la última sincronización — lo escribe la Cloud Function cada
// vez que el Apps Script la llama, para poder ver desde la app cuándo fue
// la última vez que corrió y con qué resultado.
export function watchIntegracionCorreoEstado(onChange, onError) {
  return onSnapshot(
    doc(db, "estado", "integracionCorreo"),
    (snap) => onChange(snap.exists() ? snap.data() : null),
    (err) => onError && onError(err)
  );
}

export function watchDiezmoConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "diezmo"),
    (snap) => onChange(snap.exists() ? snap.data() : { activo: false, porcentaje: 10 }),
    (err) => onError && onError(err)
  );
}

export async function saveDiezmoConfig({ activo, porcentaje }) {
  await setDoc(doc(db, "config", "diezmo"), { activo: !!activo, porcentaje: porcentaje ?? 10 });
}

export function watchAhorroAutoConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "ahorroAutomatico"),
    (snap) =>
      onChange(
        snap.exists()
          ? {
              activo: false,
              porcentaje: 10,
              condicionadoADeuda: true,
              obligatorio: false,
              montoMinimoObligatorio: 1000,
              umbralEndeudamientoMax: 30,
              priorizarDeudasSobreUmbral: true,
              ...snap.data(),
            }
          : {
              activo: false,
              porcentaje: 10,
              condicionadoADeuda: true,
              obligatorio: false,
              montoMinimoObligatorio: 1000,
              umbralEndeudamientoMax: 30,
              priorizarDeudasSobreUmbral: true,
            }
      ),
    (err) => onError && onError(err)
  );
}

export async function saveAhorroAutoConfig({
  activo,
  porcentaje,
  condicionadoADeuda,
  obligatorio,
  montoMinimoObligatorio,
  umbralEndeudamientoMax,
  priorizarDeudasSobreUmbral,
}) {
  await setDoc(
    doc(db, "config", "ahorroAutomatico"),
    {
      activo: !!activo,
      porcentaje: Number.isFinite(Number(porcentaje)) ? Number(porcentaje) : 10,
      condicionadoADeuda: condicionadoADeuda !== false,
      ...(obligatorio !== undefined ? { obligatorio: !!obligatorio } : {}),
      ...(montoMinimoObligatorio !== undefined
        ? { montoMinimoObligatorio: Math.max(Number(montoMinimoObligatorio) || 0, 0) }
        : {}),
      ...(umbralEndeudamientoMax !== undefined
        ? { umbralEndeudamientoMax: Math.min(Math.max(Number(umbralEndeudamientoMax) || 30, 5), 90) }
        : {}),
      ...(priorizarDeudasSobreUmbral !== undefined
        ? { priorizarDeudasSobreUmbral: !!priorizarDeudasSobreUmbral }
        : {}),
    },
    { merge: true }
  );
}

export function watchLiquidezTarjetaConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "liquidezTarjeta"),
    (snap) => {
      const defaults = {
        activo: true,
        modoReserva: "presupuesto_efectivo",
        incluirSinMetodoEnReserva: true,
        margenExtraEfectivo: 0,
        montoFijoReserva: 10000,
        porcentajeReserva: 30,
        umbralAlertaPct: 80,
        bloquearExcesoGasto: false,
      };
      onChange(snap.exists() ? { ...defaults, ...snap.data() } : defaults);
    },
    (err) => onError && onError(err)
  );
}

export async function saveLiquidezTarjetaConfig(config = {}) {
  const modosValidos = ["presupuesto_efectivo", "monto_fijo", "porcentaje"];
  const modoReserva = modosValidos.includes(config.modoReserva)
    ? config.modoReserva
    : "presupuesto_efectivo";
  const margenExtra = Number(config.margenExtraEfectivo);
  const montoFijo = Number(config.montoFijoReserva);
  const pctReserva = Number(config.porcentajeReserva);
  const umbral = Number(config.umbralAlertaPct);

  await setDoc(
    doc(db, "config", "liquidezTarjeta"),
    {
      activo: config.activo !== false,
      modoReserva,
      incluirSinMetodoEnReserva: config.incluirSinMetodoEnReserva !== false,
      margenExtraEfectivo: Number.isFinite(margenExtra) && margenExtra >= 0 ? Math.round(margenExtra * 100) / 100 : 0,
      montoFijoReserva: Number.isFinite(montoFijo) && montoFijo >= 0 ? Math.round(montoFijo * 100) / 100 : 10000,
      porcentajeReserva: Number.isFinite(pctReserva) && pctReserva >= 0 ? Math.min(Math.max(Math.round(pctReserva), 0), 95) : 30,
      umbralAlertaPct: Number.isFinite(umbral) && umbral >= 40 ? Math.min(Math.max(Math.round(umbral), 40), 100) : 80,
      bloquearExcesoGasto: Boolean(config.bloquearExcesoGasto),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export function watchCombustibleConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "combustible"),
    (snap) => onChange(snap.exists() ? snap.data() : null),
    (err) => onError && onError(err)
  );
}

export async function saveCombustibleConfig(precios) {
  await setDoc(doc(db, "config", "combustible"), { precios, updatedAt: serverTimestamp(), actualizadoAutomaticamente: false, semana: null });
}

export function watchPlanCombustible(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "planCombustible"),
    (snap) => onChange(snap.exists() ? snap.data() : null),
    (err) => onError && onError(err)
  );
}

export async function savePlanCombustible(config) {
  await setDoc(
    doc(db, "config", "planCombustible"),
    {
      ...config,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export function watchChecklistPeriodo(periodoKey, onChange, onError) {
  return onSnapshot(
    doc(db, "checklistPagos", periodoKey),
    (snap) => onChange(snap.exists() ? snap.data() : {}),
    (err) => onError && onError(err)
  );
}

// Trae TODOS los períodos del checklist a la vez (usado para calcular la
// racha de quincenas cumplidas). La colección es pequeña (una quincena a la
// vez), así que traerla completa es económico.
export function watchChecklistTodos(onChange, onError) {
  return onSnapshot(
    collection(db, "checklistPagos"),
    (snap) => {
      const map = {};
      snap.docs.forEach((d) => {
        map[d.id] = d.data();
      });
      onChange(map);
    },
    (err) => onError && onError(err)
  );
}

export async function setChecklistItem(periodoKey, itemKey, fields) {
  await setDoc(doc(db, "checklistPagos", periodoKey), { items: { [itemKey]: fields } }, { merge: true });
}

export async function getAllChecklistsOnce() {
  const snap = await getDocs(collection(db, "checklistPagos"));
  const map = {};
  snap.docs.forEach((d) => {
    map[d.id] = d.data() || {};
  });
  return map;
}

// Registra en una sola operación atómica (writeBatch) el movimiento real de
// "Pago de préstamo" enlazado a la cuota del checklist Y la marca/estado de
// la cuota (pagada completa o pago parcial). O se guardan los dos, o ninguno.
export async function registrarPagoCuotaPrestamoAtomico({
  periodoKey,
  itemKey,
  montoCuota,
  amount,
  date,
  description,
  metodoPago,
  prestamoId,
  prestamoNumero = "",
  entidadId = null,
  entidadName = "",
  cuentaOrigenId = null,
  cuentaOrigenNombre = "",
  tarjetaId = null,
  tarjetaNombre = "",
  monedaTarjeta = null,
  fechaPagoTarjeta = null,
  periodoPagoTarjeta = null,
  nombreItem = "",
  fuenteIngresoId = null,
  fuenteIngresoNombre = "",
  itemActualChecklist = {},
  montoPrevioEnlazado = 0,
  movimientosPreviosIds = [],
}) {
  const montoNum = Math.round((Number(amount) || 0) * 100) / 100;
  if (!(montoNum > 0)) throw new Error("El monto del pago debe ser mayor que 0.");
  if (!periodoKey || !itemKey) throw new Error("Falta la clave de la cuota o del período.");
  if (!prestamoId) throw new Error("Falta el ID del préstamo.");
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(String(date).trim())) {
    throw new Error("Debes indicar una fecha válida (YYYY-MM-DD).");
  }

  const movRef = fsDoc(collection(db, "movimientos"));
  const checklistRef = doc(db, "checklistPagos", periodoKey);
  const cuotaObj = Math.round((Number(montoCuota) || montoNum) * 100) / 100;
  const totalEnlazado = Math.round(((Number(montoPrevioEnlazado) || 0) + montoNum) * 100) / 100;
  const esCompleto = totalEnlazado >= cuotaObj - 0.01;
  const montoFaltante = esCompleto ? 0 : Math.round(Math.max(cuotaObj - totalEnlazado, 0) * 100) / 100;
  const idsCombinados = [...new Set([...(Array.isArray(movimientosPreviosIds) ? movimientosPreviosIds : []), movRef.id])];

  const batch = writeBatch(db);
  batch.set(movRef, {
    type: "Gasto",
    category: "Pago de préstamo",
    amount: montoNum,
    description: (description || nombreItem || `Pago préstamo ${prestamoNumero}`).trim(),
    date: String(date).trim(),
    clasificacion: "Fijo",
    metodoPago: metodoPago || (cuentaOrigenId ? "Transferencia" : "Efectivo"),
    entidadId: entidadId || null,
    entidadName: entidadName || "",
    prestamoId,
    prestamoNumero: prestamoNumero || "",
    cuentaId: null,
    cuentaNombre: "",
    cuentaOrigenId: tarjetaId ? null : (cuentaOrigenId || null),
    cuentaOrigenNombre: tarjetaId ? "" : (cuentaOrigenNombre || ""),
    tarjetaId: tarjetaId || null,
    tarjetaNombre: tarjetaNombre || "",
    monedaTarjeta: tarjetaId ? (monedaTarjeta || "RDS") : null,
    fechaPagoTarjeta: tarjetaId ? (fechaPagoTarjeta || null) : null,
    pagado: tarjetaId ? false : null,
    membresiaId: null,
    membresiaNombre: "",
    fuenteIngresoId: null,
    fuenteIngresoNombre: "",
    contratoId: null,
    contratoNombre: "",
    origenChecklist: { periodoKey, itemKey },
    gmailMessageId: null,
    origenGmailProveedor: false,
    combustibleTipo: null,
    combustibleSemanaKey: null,
    esNoEsencial: false,
    puntosUsados: 0,
    createdAt: serverTimestamp(),
  });

  const checklistPayload = {
    ...(itemActualChecklist || {}),
    pagado: esCompleto,
    pagoParcial: !esCompleto,
    estadoPago: esCompleto ? "pagado" : "parcial",
    metodoPago: metodoPago || (cuentaOrigenId ? "Transferencia" : "Efectivo"),
    montoCuota: cuotaObj,
    montoPagado: totalEnlazado,
    montoFaltante,
    movimientoId: movRef.id,
    movimientoIds: idsCombinados,
    fechaUltimoPago: String(date).trim(),
    nombre: nombreItem || itemActualChecklist?.nombre || "",
    cuentaOrigenId: tarjetaId ? null : (cuentaOrigenId || null),
    cuentaOrigenNombre: tarjetaId ? "" : (cuentaOrigenNombre || ""),
    tarjetaId: tarjetaId || itemActualChecklist?.tarjetaId || null,
    tarjetaNombre: tarjetaId ? (tarjetaNombre || "") : (itemActualChecklist?.tarjetaNombre || ""),
    fechaPagoTarjeta: tarjetaId ? (fechaPagoTarjeta || null) : null,
    periodoPagoTarjeta: tarjetaId ? (periodoPagoTarjeta || null) : null,
  };
  if (metodoPago === "Descuento Nómina" && fuenteIngresoId) {
    checklistPayload.fuenteIngresoId = fuenteIngresoId;
    checklistPayload.fuenteIngresoNombre = fuenteIngresoNombre || "";
  }

  batch.set(checklistRef, { items: { [itemKey]: checklistPayload } }, { merge: true });
  await batch.commit();

  // Efectos secundarios no bloqueantes (nunca cambian estado del préstamo)
  syncPrestamoToBankBalances(prestamoId).catch((err) =>
    console.warn("No se pudo sincronizar el préstamo con Balances Banco Popular:", err)
  );
  if (cuentaOrigenId && !tarjetaId) {
    syncCuentaToBankBalances(cuentaOrigenId).catch((err) =>
      console.warn("No se pudo sincronizar la cuenta con Balances Banco Popular:", err)
    );
  }

  let prestamoListoParaSaldar = null;
  try {
    const [pSnap, movsSnap] = await Promise.all([
      getDoc(doc(db, "prestamos", prestamoId)),
      getDocs(query(collection(db, "movimientos"), where("prestamoId", "==", prestamoId))),
    ]);
    if (pSnap.exists()) {
      const p = { id: prestamoId, ...pSnap.data() };
      if (p.estado !== "Pagado") {
        const cov = evaluarCoberturaPagosPrestamo(p, movsSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        if (cov.cubierto) {
          prestamoListoParaSaldar = {
            prestamoId,
            numero: p.numero || "",
            nombre: p.numero || p.concepto || p.entidadName || "Préstamo",
            totalPagado: cov.totalPagado,
            totalAdeudado: cov.totalAdeudado,
            ultimoPagoFecha: cov.ultimoPagoFecha || String(date).trim(),
          };
        }
      }
    }
  } catch {}

  return {
    movimientoId: movRef.id,
    esCompleto,
    pagoParcial: !esCompleto,
    montoPagado: totalEnlazado,
    montoFaltante,
    prestamoListoParaSaldar,
  };
}

// Enlaza un movimiento de pago existente (sin enlazar) a una cuota del checklist
// en una sola operación atómica, evitando duplicar el gasto.
export async function enlazarMovimientoACuotaChecklist({
  movimientoId,
  periodoKey,
  itemKey,
  montoCuota,
  nombreItem = "",
  itemActualChecklist = {},
  montoPrevioEnlazado = 0,
  movimientosPreviosIds = [],
}) {
  if (!movimientoId || !periodoKey || !itemKey) {
    throw new Error("Faltan datos para enlazar el movimiento a la cuota.");
  }
  const movRef = doc(db, "movimientos", movimientoId);
  const movSnap = await getDoc(movRef);
  if (!movSnap.exists()) throw new Error("No se encontró el movimiento seleccionado.");
  const mov = movSnap.data();
  if (!esMovimientoPagoPrestamo(mov)) {
    throw new Error("Solo se puede enlazar un movimiento real de Pago de préstamo.");
  }
  if (
    mov.origenChecklist?.itemKey &&
    (mov.origenChecklist.itemKey !== itemKey || mov.origenChecklist.periodoKey !== periodoKey)
  ) {
    throw new Error(
      `Ese movimiento ya está enlazado a otra cuota (${mov.origenChecklist.periodoKey} · ${mov.origenChecklist.itemKey}). Un mismo pago no puede cubrir dos cuotas.`
    );
  }

  const montoMov = Math.round((Number(mov.amount) || 0) * 100) / 100;
  const cuotaObj = Math.round((Number(montoCuota) || montoMov) * 100) / 100;
  const yaIncluido = Array.isArray(movimientosPreviosIds) && movimientosPreviosIds.includes(movimientoId);
  const totalEnlazado = yaIncluido
    ? Math.round((Number(montoPrevioEnlazado) || montoMov) * 100) / 100
    : Math.round(((Number(montoPrevioEnlazado) || 0) + montoMov) * 100) / 100;
  const esCompleto = totalEnlazado >= cuotaObj - 0.01;
  const montoFaltante = esCompleto ? 0 : Math.round(Math.max(cuotaObj - totalEnlazado, 0) * 100) / 100;
  const idsCombinados = [...new Set([...(Array.isArray(movimientosPreviosIds) ? movimientosPreviosIds : []), movimientoId])];

  const batch = writeBatch(db);
  batch.update(movRef, {
    origenChecklist: { periodoKey, itemKey },
  });
  batch.set(
    doc(db, "checklistPagos", periodoKey),
    {
      items: {
        [itemKey]: {
          ...(itemActualChecklist || {}),
          pagado: esCompleto,
          pagoParcial: !esCompleto,
          estadoPago: esCompleto ? "pagado" : "parcial",
          metodoPago: mov.metodoPago || itemActualChecklist?.metodoPago || "Transferencia",
          montoCuota: cuotaObj,
          montoPagado: totalEnlazado,
          montoFaltante,
          movimientoId,
          movimientoIds: idsCombinados,
          fechaUltimoPago: String(mov.date || "").slice(0, 10) || null,
          nombre: nombreItem || itemActualChecklist?.nombre || "",
          cuentaOrigenId: mov.cuentaOrigenId || null,
          cuentaOrigenNombre: mov.cuentaOrigenNombre || "",
        },
      },
    },
    { merge: true }
  );
  await batch.commit();

  return {
    movimientoId,
    esCompleto,
    pagoParcial: !esCompleto,
    montoPagado: totalEnlazado,
    montoFaltante,
  };
}

export async function setChecklistDeudaHabilitada(periodoKey, deudaId, habilitada) {
  await setDoc(
    doc(db, "checklistPagos", periodoKey),
    { deudasDeshabilitadas: { [deudaId]: !habilitada } },
    { merge: true }
  );
}

export function watchInicioOrden(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "inicioOrden"),
    (snap) => onChange(snap.exists() ? snap.data().orden : null),
    (err) => onError && onError(err)
  );
}

export async function saveInicioOrden(orden) {
  await setDoc(doc(db, "config", "inicioOrden"), { orden });
}

export function watchCalendario(onChange, onError) {
  return onSnapshot(
    collection(db, "calendario"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => `${a.fecha || ""}${a.hora || ""}`.localeCompare(`${b.fecha || ""}${b.hora || ""}`));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addEvento({ titulo, tipo, fecha, hora, entidadId, entidadName, diasAviso, estado, notas, categoriaGasto, montoEstimado, tipoMantenimiento, activoId, activoNombre, kilometraje }) {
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
  carnetFotoFrente,
  carnetFotoReverso,
  planCuotas,
  autoPagoCorreo,
}) {
  return await addDoc(collection(db, "seguros"), {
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
    carnetFotoFrente: carnetFotoFrente || "",
    carnetFotoReverso: carnetFotoReverso || "",
    planCuotas: planCuotas || null,
    autoPagoCorreo: autoPagoCorreo || null,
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
  urlPago,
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
    urlPago: urlPago || "",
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

export async function addOrdenCompra({ items, proveedorId, proveedorNombre, notas, categoriaGasto, fechaPlaneada, estado, modalidad }) {
  const folio = await siguienteFolioOC();
  const docRef = await addDoc(collection(db, "ordenesCompra"), {
    folio,
    fecha: new Date().toISOString().slice(0, 10),
    estado: estado || "Borrador",
    modalidad: modalidad ?? null,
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

export function watchListaDeseos(onChange, onError) {
  return onSnapshot(
    collection(db, "listaDeseos"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => {
        const estadoA = a.estado === "canjeado" || a.estado === "comprado" ? 1 : 0;
        const estadoB = b.estado === "canjeado" || b.estado === "comprado" ? 1 : 0;
        if (estadoA !== estadoB) return estadoA - estadoB;
        const idA = Number(a.idOriginal) || 999999;
        const idB = Number(b.idOriginal) || 999999;
        if (idA !== idB) return idA - idB;
        return (a.producto || "").localeCompare(b.producto || "");
      });
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addDeseo(data) {
  const docRef = await addDoc(collection(db, "listaDeseos"), {
    idOriginal: data.idOriginal != null ? String(data.idOriginal) : "",
    producto: String(data.producto || "").trim(),
    precioOfertaUSD: Number(data.precioOfertaUSD) || 0,
    precioListaUSD:
      data.precioListaUSD != null && data.precioListaUSD !== "" && Number.isFinite(Number(data.precioListaUSD))
        ? Number(data.precioListaUSD)
        : null,
    enlace: String(data.enlace || "").trim(),
    pesoLb: Number(data.pesoLb) || 0,
    tarifaFigiBox: Number(data.tarifaFigiBox) > 0 ? Number(data.tarifaFigiBox) : 3.98,
    envioEstimadoUSD: Number(data.envioEstimadoUSD) || 0,
    costoTotalUSD: Number(data.costoTotalUSD) || 0,
    imagenUrl: String(data.imagenUrl || "").trim(),
    estado: data.estado || "deseado",
    notas: String(data.notas || "").trim(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function updateDeseo(id, fields) {
  await updateDoc(doc(db, "listaDeseos", id), {
    ...fields,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteDeseo(id) {
  await deleteDoc(doc(db, "listaDeseos", id));
}

export async function uploadDeseoImagen(id, file) {
  const { blob, contentType } = await normalizarImagenParaSubir(file);
  try {
    const imgRef = ref(storage, `listaDeseos/${id}`);
    await uploadBytes(imgRef, blob, { contentType });
    const url = await getDownloadURL(imgRef);
    await updateDoc(doc(db, "listaDeseos", id), {
      imagenUrl: url,
      updatedAt: serverTimestamp(),
    });
    return url;
  } catch (storageErr) {
    const dataUrl = await comprimirImagenADataUrl(file);
    if (dataUrl) {
      await updateDoc(doc(db, "listaDeseos", id), {
        imagenUrl: dataUrl,
        updatedAt: serverTimestamp(),
      });
      return dataUrl;
    }
    throw storageErr;
  }
}

export async function importarDeseosBatch(items = []) {
  const creados = [];
  for (const item of items) {
    if (!item?.producto) continue;
    const id = await addDeseo(item);
    creados.push(id);
  }
  return creados;
}

// ---- Lista de regalos (vinculada a contactos persona física y categoría "Regalos") ----
export function watchListaRegalos(onChange, onError) {
  return onSnapshot(
    collection(db, "listaRegalos"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => {
        const doneA = a.estado === "entregado" ? 2 : a.estado === "comprado" ? 1 : 0;
        const doneB = b.estado === "entregado" ? 2 : b.estado === "comprado" ? 1 : 0;
        if (doneA !== doneB) return doneA - doneB;
        const fA = a.fechaEvento || "9999-12-31";
        const fB = b.fechaEvento || "9999-12-31";
        if (fA !== fB) return fA.localeCompare(fB);
        return (a.producto || "").localeCompare(b.producto || "");
      });
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addRegalo(data) {
  const docRef = await addDoc(collection(db, "listaRegalos"), {
    producto: String(data.producto || "").trim(),
    contactoId: data.contactoId || null,
    contactoNombre: String(data.contactoNombre || "").trim(),
    contactoParentesco: String(data.contactoParentesco || "").trim(),
    ocasion: String(data.ocasion || "Cumpleaños").trim(),
    fechaEvento: String(data.fechaEvento || "").trim(),
    moneda: data.moneda === "USD" ? "USD" : "DOP",
    precioDOP: Number(data.precioDOP) || 0,
    precioOfertaUSD: Number(data.precioOfertaUSD) || 0,
    pesoLb: Number(data.pesoLb) || 0,
    tarifaFigiBox: Number(data.tarifaFigiBox) > 0 ? Number(data.tarifaFigiBox) : 3.98,
    envioEstimadoUSD: Number(data.envioEstimadoUSD) || 0,
    enlace: String(data.enlace || "").trim(),
    imagenUrl: String(data.imagenUrl || "").trim(),
    notas: String(data.notas || "").trim(),
    estado: data.estado || "planificado",
    presupuestado: Boolean(data.presupuestado),
    presupuestoMontoDOP: Number(data.presupuestoMontoDOP) || 0,
    presupuestoYear: data.presupuestoYear ? Number(data.presupuestoYear) : null,
    presupuestoMonth: data.presupuestoMonth ? Number(data.presupuestoMonth) : null,
    presupuestoQuincena: data.presupuestoQuincena || null,
    presupuestoCategoria: data.presupuestoCategoria || "Regalos",
    margenDiasPresupuesto: Number(data.margenDiasPresupuesto) > 0 ? Number(data.margenDiasPresupuesto) : 30,
    gastoRegistradoId: data.gastoRegistradoId || null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function updateRegalo(id, fields) {
  await updateDoc(doc(db, "listaRegalos", id), {
    ...fields,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteRegalo(id) {
  await deleteDoc(doc(db, "listaRegalos", id));
}

export async function uploadRegaloImagen(id, file) {
  const { blob, contentType } = await normalizarImagenParaSubir(file);
  try {
    const imgRef = ref(storage, `listaRegalos/${id}`);
    await uploadBytes(imgRef, blob, { contentType });
    const url = await getDownloadURL(imgRef);
    await updateDoc(doc(db, "listaRegalos", id), {
      imagenUrl: url,
      updatedAt: serverTimestamp(),
    });
    return url;
  } catch (storageErr) {
    const dataUrl = await comprimirImagenADataUrl(file);
    if (dataUrl) {
      await updateDoc(doc(db, "listaRegalos", id), {
        imagenUrl: dataUrl,
        updatedAt: serverTimestamp(),
      });
      return dataUrl;
    }
    throw storageErr;
  }
}

// Garantiza que exista la categoría "Regalos" en categoriasGasto marcada como
// presupuestable directamente (esNoEsencial: false) para no bloquear con puntos.
export async function ensureCategoriaRegalos() {
  const snap = await getDocs(collection(db, "categoriasGasto"));
  const existente = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .find((c) => (c.nombre || "").trim().toLowerCase() === "regalos");
  if (existente) {
    return existente.nombre;
  }
  await addDoc(collection(db, "categoriasGasto"), {
    nombre: "Regalos",
    clasificacion: "Variable",
    metodoPagoDefault: "Efectivo",
    color: "#ec4899",
    tipoGastoChecklist: null,
    categoriaSuperior: null,
    soloAsignablePorPuntos: false,
    esNoEsencial: false,
    createdAt: serverTimestamp(),
  });
  return "Regalos";
}

export async function ajustarPresupuestoRegalos({ year, month, quincena, delta, categoria = "Regalos" }) {
  const y = Number(year);
  const m = Number(month);
  const d = Number(delta) || 0;
  if (!y || !m || !quincena || d === 0) return;
  const catFinal = d > 0 && categoria === "Regalos" ? await ensureCategoriaRegalos() : categoria;
  const presRef = doc(db, "presupuestos", String(y));
  const snap = await getDoc(presRef);
  const actual = snap.exists() ? Number(snap.data()?.[catFinal]?.[String(m)]?.[quincena] || 0) : 0;
  const nuevo = Math.max(0, Math.round((actual + d) * 100) / 100);
  await setDoc(
    presRef,
    { [catFinal]: { [String(m)]: { [quincena]: nuevo } } },
    { merge: true }
  );
  return { categoria: catFinal, nuevo };
}

export function watchListaDeseosSheetConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "listaDeseosSheet"),
    (snap) => {
      onChange(snap.exists() ? snap.data() : null);
    },
    (err) => onError && onError(err)
  );
}

export async function saveListaDeseosSheetConfig(config) {
  if (!config) {
    await deleteDoc(doc(db, "config", "listaDeseosSheet"));
    return;
  }
  await setDoc(
    doc(db, "config", "listaDeseosSheet"),
    {
      url: config.url || "",
      spreadsheetId: config.spreadsheetId || "",
      gid: config.gid != null ? String(config.gid) : null,
      titulo: config.titulo || "",
      hoja: config.hoja || "",
      lastSyncAt: config.lastSyncAt || null,
      totalFilas: Number(config.totalFilas) || 0,
      autoSyncAlAbrir: config.autoSyncAlAbrir !== false,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export function watchListaSupermercado(onChange, onError) {
  return onSnapshot(
    collection(db, "listaSupermercado"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => {
        const ca = a.checked ? 1 : 0;
        const cb = b.checked ? 1 : 0;
        if (ca !== cb) return ca - cb;
        const cat = String(a.categoria || "Otros").localeCompare(String(b.categoria || "Otros"));
        if (cat !== 0) return cat;
        return String(a.nombre || "").localeCompare(String(b.nombre || ""));
      });
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addItemSupermercado(data) {
  const docRef = await addDoc(collection(db, "listaSupermercado"), {
    codigoRef: data.codigoRef != null ? String(data.codigoRef) : "",
    nombre: String(data.nombre || "").trim(),
    presentacion: String(data.presentacion || "").trim(),
    cantidad: Math.max(Number(data.cantidad) || 1, 0.01),
    precioUnitario: Math.max(Number(data.precioUnitario) || 0, 0),
    categoria: String(data.categoria || "Alimentos").trim(),
    tienda: String(data.tienda || "Bravo").trim(),
    enlace: String(data.enlace || "").trim(),
    imagenUrl: String(data.imagenUrl || "").trim(),
    notas: String(data.notas || "").trim(),
    checked: Boolean(data.checked),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function updateItemSupermercado(id, fields) {
  await updateDoc(doc(db, "listaSupermercado", id), {
    ...fields,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteItemSupermercado(id) {
  await deleteDoc(doc(db, "listaSupermercado", id));
}

export async function importarItemsSupermercadoBatch(items = []) {
  const creados = [];
  for (const item of items) {
    if (!item?.nombre || !String(item.nombre).trim()) continue;
    const id = await addItemSupermercado(item);
    creados.push(id);
  }
  return creados;
}

export function watchSupermercadoListConfig(onChange, onError) {
  return onSnapshot(
    doc(db, "config", "supermercadoList"),
    (snap) => {
      onChange(
        snap.exists()
          ? snap.data()
          : {
              url: "https://supermercadosrd.com/lists/1623",
              nombre: "Listado de compras",
              tiendaDefault: "Bravo",
            }
      );
    },
    (err) => onError && onError(err)
  );
}

export async function saveSupermercadoListConfig(config) {
  await setDoc(
    doc(db, "config", "supermercadoList"),
    {
      url: String(config?.url || "https://supermercadosrd.com/lists/1623").trim(),
      nombre: String(config?.nombre || "Listado de compras").trim(),
      tiendaDefault: String(config?.tiendaDefault || "Bravo").trim(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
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
    (snap) =>
      onChange(
        snap.exists()
          ? {
              email: "iventuramena@gmail.com",
              activoDiasCobro: true,
              enviarUnDiaAntes: true,
              ultimoEnvio: null,
              ...snap.data(),
            }
          : {
              email: "iventuramena@gmail.com",
              activoDiasCobro: true,
              enviarUnDiaAntes: true,
              ultimoEnvio: null,
            }
      ),
    (err) => onError && onError(err)
  );
}

export async function saveReportesQuincenaConfig(data) {
  await setDoc(doc(db, "config", "reportesQuincenaEmail"), data, { merge: true });
}

export async function registrarEnvioReporteEmail(registro) {
  const ahora = Date.now();
  const payload = {
    ultimoEnvio: {
      ...registro,
      timestamp: ahora,
    },
  };
  if (registro?.envioKey) {
    payload.ultimoEnvioPorFecha = {
      [registro.envioKey]: {
        fecha: registro.fecha || new Date().toISOString(),
        timestamp: ahora,
        periodoKey: registro.periodoKey || null,
        destinatario: registro.destinatario || "iventuramena@gmail.com",
        origen: registro.origen || "manual",
      },
    };
  }
  await setDoc(doc(db, "config", "reportesQuincenaEmail"), payload, { merge: true });
}

export async function getPresupuestoAnualOnce(year) {
  const snap = await getDoc(doc(db, "presupuestos", String(year)));
  return snap.exists() ? snap.data() : {};
}

export async function getChecklistPeriodoOnce(periodoKey) {
  if (!periodoKey) return {};
  const snap = await getDoc(doc(db, "checklistPagos", periodoKey));
  return snap.exists() ? snap.data() : {};
}

/**
 * Encola de forma idempotente el correo de presupuesto quincenal en la colección `mail`
 * de Firestore (utilizada por la extensión Trigger Email) y registra el envío en
 * `config/reportesQuincenaEmail` para evitar duplicados entre app y Cloud Function.
 */
export async function encolarCorreoPresupuestoQuincena({
  envioKey,
  to = "iventuramena@gmail.com",
  subject,
  html,
  periodo,
  fechaCobro,
  total = 0,
  pendiente = 0,
  itemsCount = 0,
  origen = "app-auto",
}) {
  if (!envioKey || !to || !subject || !html) {
    return { skipped: true, reason: "missing_params" };
  }
  const safeDocId = `quincena_${String(envioKey).replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  const mailRef = fsDoc(db, "mail", safeDocId);
  const cfgRef = doc(db, "config", "reportesQuincenaEmail");

  const [mailSnap, cfgSnap] = await Promise.all([getDoc(mailRef), getDoc(cfgRef)]);
  const cfgData = cfgSnap.exists() ? cfgSnap.data() : {};
  if (mailSnap.exists() || cfgData?.ultimoEnvioPorFecha?.[envioKey]) {
    return { skipped: true, reason: "already_sent", docId: safeDocId };
  }

  await setDoc(mailRef, {
    to: [to],
    message: {
      subject,
      html,
    },
    tipo: "presupuesto-quincena",
    envioKey,
    fechaCobro: fechaCobro || null,
    periodo: periodo || null,
    origen,
    createdAt: serverTimestamp(),
  });

  const periodoKey = periodo ? `${periodo.year}-${periodo.month}-${periodo.quincena}` : null;
  await registrarEnvioReporteEmail({
    fecha: new Date().toISOString(),
    quincena: periodo?.quincena || null,
    year: periodo?.year || null,
    month: periodo?.month || null,
    periodoKey,
    fechaCobro: fechaCobro || null,
    envioKey,
    total,
    pendiente,
    itemsCount,
    messageId: safeDocId,
    destinatario: to,
    origen,
  });

  return { skipped: false, docId: safeDocId };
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
    "listaDeseos",
    "listaRegalos",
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
    tipoPersona: data.tipoPersona === "fisica" || data.tipoPersona === "juridica"
      ? data.tipoPersona
      : (data.categoria === "Personal" ? "fisica" : "juridica"),
    parentesco: data.tipoPersona === "juridica" ? "" : (data.parentesco || "").trim(),
    cumpleanos: (data.cumpleanos || "").trim(),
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
        tipoPersona: existing.tipoPersona || (gc.categoria === "Personal" ? "fisica" : "juridica"),
        parentesco: existing.parentesco || "",
        cumpleanos: existing.cumpleanos || "",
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
        tipoPersona: (gc.categoria || "Personal") === "Personal" ? "fisica" : "juridica",
        parentesco: "",
        cumpleanos: "",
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

// Reportes de afluencia y parqueo en supermercados para sugerir mejores días y horarios.
export function watchReportesSupermercado(onChange, onError) {
  return onSnapshot(
    collection(db, "reportesSupermercado"),
    (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      docs.sort((a, b) => `${b.fecha || ""}${b.hora || ""}`.localeCompare(`${a.fecha || ""}${a.hora || ""}`));
      onChange(docs);
    },
    (err) => onError && onError(err)
  );
}

export async function addReporteSupermercado({
  supermercadoId,
  supermercadoNombre,
  fecha,
  hora,
  diaSemana,
  bloqueHorario,
  nivel,
  parqueo,
  nota,
}) {
  await addDoc(collection(db, "reportesSupermercado"), {
    supermercadoId: supermercadoId || null,
    supermercadoNombre: String(supermercadoNombre || "Supermercado").trim(),
    fecha,
    hora: hora || "",
    diaSemana: Number.isFinite(diaSemana) ? diaSemana : null,
    bloqueHorario: bloqueHorario || "",
    nivel: nivel || "moderado",
    parqueo: parqueo || "pocos",
    nota: String(nota || "").trim(),
    createdAt: serverTimestamp(),
  });
}

export async function deleteReporteSupermercado(id) {
  await deleteDoc(doc(db, "reportesSupermercado", id));
}

// =========================================================================
// MAPA INDOOR DE SUPERMERCADOS (plano por tienda + ubicación y ruta aprendida)
// =========================================================================

export function watchMapaSupermercado(tiendaKey, onChange, onError) {
  if (!tiendaKey) return () => {};
  return onSnapshot(
    doc(db, "mapasSupermercado", tiendaKey),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      onChange({ id: snap.id, ...snap.data() });
    },
    (err) => onError && onError(err)
  );
}

export async function guardarMapaSupermercado(
  tiendaKey,
  { tiendaNombre, zonas, productos, trazoCaminado, etiquetasCaminadas }
) {
  if (!tiendaKey) return;
  const payload = {
    tiendaKey,
    tiendaNombre: String(tiendaNombre || "Supermercado").trim().slice(0, 80),
    updatedAt: serverTimestamp(),
  };
  if (Array.isArray(zonas)) {
    payload.zonas = zonas;
  }
  if (productos && typeof productos === "object") {
    payload.productos = productos;
  }
  if (Array.isArray(trazoCaminado)) {
    payload.trazoCaminado = trazoCaminado.slice(-600).map((p) => ({
      mx: Math.round((Number(p.mx) || 0) * 100) / 100,
      my: Math.round((Number(p.my) || 0) * 100) / 100,
    }));
  }
  if (Array.isArray(etiquetasCaminadas)) {
    payload.etiquetasCaminadas = etiquetasCaminadas.slice(0, 40).map((e, idx) => ({
      id: String(e.id || `etq-${idx}`),
      nombre: String(e.nombre || "").trim().slice(0, 40),
      mx: Math.round((Number(e.mx) || 0) * 100) / 100,
      my: Math.round((Number(e.my) || 0) * 100) / 100,
    }));
  }
  await setDoc(doc(db, "mapasSupermercado", tiendaKey), payload, { merge: true });
}

export async function registrarUbicacionProductoMapa(
  tiendaKey,
  {
    tiendaNombre,
    zonasDefault,
    productKey,
    productId,
    productName,
    zonaId,
    estante,
    x,
    y,
    mx,
    my,
    ordenRecorrido,
  }
) {
  if (!tiendaKey || !productKey) return;
  const ref = doc(db, "mapasSupermercado", tiendaKey);
  const snap = await getDoc(ref);
  const existente = snap.exists() ? snap.data() : null;
  const prevProd = existente?.productos?.[productKey] || {};

  const visitasPrev = Number(prevProd.visitas) || 0;
  let ordenNuevo = Number.isFinite(Number(prevProd.ordenRecorrido))
    ? Number(prevProd.ordenRecorrido)
    : null;
  if (Number.isFinite(Number(ordenRecorrido))) {
    const val = Number(ordenRecorrido);
    ordenNuevo =
      ordenNuevo != null && visitasPrev > 0
        ? Math.round(((ordenNuevo * visitasPrev + val) / (visitasPrev + 1)) * 10) / 10
        : val;
  }

  const nextProd = {
    productId: productId || prevProd.productId || null,
    productName: String(productName || prevProd.productName || "").trim().slice(0, 140),
    zonaId: zonaId !== undefined ? zonaId : prevProd.zonaId || null,
    estante: estante !== undefined ? String(estante || "").trim().slice(0, 80) : prevProd.estante || "",
    x: Number.isFinite(Number(x)) ? Math.round(Number(x) * 10) / 10 : prevProd.x ?? null,
    y: Number.isFinite(Number(y)) ? Math.round(Number(y) * 10) / 10 : prevProd.y ?? null,
    mx: Number.isFinite(Number(mx)) ? Math.round(Number(mx) * 100) / 100 : prevProd.mx ?? null,
    my: Number.isFinite(Number(my)) ? Math.round(Number(my) * 100) / 100 : prevProd.my ?? null,
    ordenRecorrido: ordenNuevo,
    visitas: Number.isFinite(Number(ordenRecorrido)) ? visitasPrev + 1 : Math.max(1, visitasPrev),
    updatedAt: Date.now(),
  };

  const nextProductos = {
    ...(existente?.productos || {}),
    [productKey]: nextProd,
  };

  const payload = {
    tiendaKey,
    tiendaNombre: String(tiendaNombre || existente?.tiendaNombre || "Supermercado").trim().slice(0, 80),
    productos: nextProductos,
    updatedAt: serverTimestamp(),
  };
  if (!existente?.zonas && Array.isArray(zonasDefault)) {
    payload.zonas = zonasDefault;
  }
  await setDoc(ref, payload, { merge: true });
}


