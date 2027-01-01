import { initializeApp, getApps } from "firebase/app";
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
} from "firebase/firestore";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect } from "firebase/auth";
import { getFunctions } from "firebase/functions";
import { getStorage } from "firebase/storage";
import firebaseAppletConfig from "../firebase-applet-config.json";

// Config de Firebase del proyecto "Finance". Base de datos y Storage del usuario:
const firebaseConfig = {
  apiKey: "AIzaSyAPyDC2kc_vgDjhLoA1EkI-Wljw8XQJwMw",
  authDomain: "finance-6e127.firebaseapp.com",
  projectId: "finance-6e127",
  storageBucket: "finance-6e127.firebasestorage.app",
  messagingSenderId: "10299682336",
  appId: "1:10299682336:web:671a87e670b3f038c49645",
};

export const app = getApps().find((a) => a.name === "[DEFAULT]") || initializeApp(firebaseConfig);
let firestoreInstance;
try {
  // Usar caché en memoria evita fallos asíncronos de IndexedDB ("createOrUpgrade" AbortError
  // y FIRESTORE INTERNAL ASSERTION FAILED ID: b815) en iframes, pestañas múltiples o navegadores restringidos.
  firestoreInstance = initializeFirestore(app, {
    experimentalAutoDetectLongPolling: true,
    localCache: memoryLocalCache(),
  });
} catch {
  firestoreInstance = getFirestore(app);
}
export const db = firestoreInstance;
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const functions = getFunctions(app);

export const OWNER_EMAIL = "iventuramena@gmail.com";
export const ADMIN_EMAILS = [
  "iventuramena@gmail.com",
];
export const ALLOWED_EMAIL = OWNER_EMAIL; // Retrocompatibilidad

export const isOwnerUser = (user) => {
  if (!user) return false;
  const email = (user.email || "").toLowerCase().trim();
  if (email && ADMIN_EMAILS.some((adm) => adm.toLowerCase() === email)) {
    return true;
  }
  if (user.rol === "propietario" || user.rol === "admin") {
    return true;
  }
  return false;
};
export const storage = getStorage(app);

export const WORKSPACE_SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/contacts",
  "https://www.googleapis.com/auth/spreadsheets.readonly",
];

// App de Workspace provisionada para OAuth Client ID y permisos de Google Workspace (Gmail, Contacts y Sheets)
export const workspaceApp =
  getApps().find((a) => a.name === "workspace-app") ||
  initializeApp(firebaseAppletConfig, "workspace-app");
export const workspaceAuth = getAuth(workspaceApp);
export const workspaceProvider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => workspaceProvider.addScope(scope));
workspaceProvider.setCustomParameters({
  prompt: "consent",
  access_type: "offline",
});

export const workspaceGmailReadProvider = new GoogleAuthProvider();
workspaceGmailReadProvider.addScope("https://www.googleapis.com/auth/gmail.readonly");
workspaceGmailReadProvider.addScope("https://www.googleapis.com/auth/gmail.send");
workspaceGmailReadProvider.setCustomParameters({
  prompt: "consent",
});

export const workspaceContactsProvider = new GoogleAuthProvider();
workspaceContactsProvider.addScope("https://www.googleapis.com/auth/contacts");
workspaceContactsProvider.setCustomParameters({
  prompt: "consent",
});

export const workspaceSheetsProvider = new GoogleAuthProvider();
workspaceSheetsProvider.addScope("https://www.googleapis.com/auth/spreadsheets.readonly");
workspaceSheetsProvider.setCustomParameters({
  prompt: "select_account",
});

// Caché para token de autenticación de login general
let cachedLoginToken = null;

export const setCachedAccessToken = (token) => {
  cachedLoginToken = token;
};

export const getCachedAccessToken = () => {
  return cachedLoginToken;
};

export const clearCachedAccessToken = () => {
  cachedLoginToken = null;
};

// Caché exclusivo en memoria para el token de acceso con scope de Gmail (envío y lectura)
let cachedGmailAccessToken = null;
let cachedGmailHasReadScope = false;

export const setCachedGmailAccessToken = (token, hasReadScope = false) => {
  cachedGmailAccessToken = token;
  cachedGmailHasReadScope = Boolean(token && hasReadScope);
};

export const getCachedGmailAccessToken = () => {
  return cachedGmailAccessToken;
};

export const hasCachedGmailReadToken = () => {
  return Boolean(cachedGmailAccessToken && cachedGmailHasReadScope);
};

export const clearCachedGmailAccessToken = () => {
  cachedGmailAccessToken = null;
  cachedGmailHasReadScope = false;
};

// Caché en memoria exclusivo para el token de acceso de Google Contacts (https://www.googleapis.com/auth/contacts)
let cachedContactsAccessToken = null;

export const setCachedContactsAccessToken = (token) => {
  cachedContactsAccessToken = token;
};

export const getCachedContactsAccessToken = () => {
  return cachedContactsAccessToken;
};

export const clearCachedContactsAccessToken = () => {
  cachedContactsAccessToken = null;
};

// Limpia tokens de Workspace en memoria al cerrar sesión en auth principal o workspaceAuth
auth.onAuthStateChanged((u) => {
  if (!u) {
    cachedLoginToken = null;
    cachedGmailAccessToken = null;
    cachedGmailHasReadScope = false;
    cachedContactsAccessToken = null;
  }
});

// Obtiene o solicita un token OAuth específico para enviar correos con Gmail
export const getOrRequestGmailAccessToken = async (forcePrompt = false) => {
  if (cachedGmailAccessToken && !forcePrompt) {
    return cachedGmailAccessToken;
  }

  // Llamar signInWithPopup directamente dentro del gesto del usuario (sin awaits previos)
  try {
    const result = await signInWithPopup(workspaceAuth, workspaceProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedGmailAccessToken = credential.accessToken;
      cachedGmailHasReadScope = true;
      return cachedGmailAccessToken;
    }
  } catch (workspaceErr) {
    const code = workspaceErr?.code || "";
    if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
      console.warn("Autorización Gmail con popup no completada:", code || workspaceErr?.message);
    }
    throw workspaceErr;
  }

  throw new Error("No se pudo obtener el token de acceso de Google para Gmail.");
};

// Obtiene o solicita un token OAuth con permiso de lectura en Gmail (gmail.readonly)
export const getOrRequestGmailReadAccessToken = async (forcePrompt = false) => {
  if (cachedGmailAccessToken && cachedGmailHasReadScope && !forcePrompt) {
    return cachedGmailAccessToken;
  }

  try {
    const result = await signInWithPopup(workspaceAuth, workspaceGmailReadProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedGmailAccessToken = credential.accessToken;
      cachedGmailHasReadScope = true;
      return cachedGmailAccessToken;
    }
  } catch (workspaceErr) {
    const code = workspaceErr?.code || "";
    if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
      console.warn("Autorización lectura Gmail no completada:", code || workspaceErr?.message);
    }
    throw workspaceErr;
  }

  throw new Error("No se pudo obtener el permiso de lectura de Gmail.");
};

// Obtiene o solicita un token OAuth específico para Google Contacts (People API)
export const getOrRequestContactsAccessToken = async (forcePrompt = false) => {
  if (cachedContactsAccessToken && !forcePrompt) {
    return cachedContactsAccessToken;
  }

  // Llamar signInWithPopup directamente dentro del clic del usuario para evitar auth/popup-blocked
  try {
    const result = await signInWithPopup(workspaceAuth, workspaceContactsProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedContactsAccessToken = credential.accessToken;
      return cachedContactsAccessToken;
    }
  } catch (workspaceErr) {
    const code = workspaceErr?.code || "";
    if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
      console.warn("Autorización Google Contacts con popup no completada:", code || workspaceErr?.message);
    }
    throw workspaceErr;
  }

  throw new Error("No se pudo obtener el token de acceso para Google Contacts.");
};

// Respaldo explícito por redirección cuando el navegador bloquea ventanas emergentes
export const triggerContactsRedirectAuth = async () => {
  try {
    sessionStorage.setItem("smart-finance-redirect-tab", "contactos");
  } catch {}
  await signInWithRedirect(workspaceAuth, workspaceContactsProvider);
};

// Caché en memoria exclusivo para el token de acceso de Google Sheets (https://www.googleapis.com/auth/spreadsheets.readonly)
let cachedSheetsAccessToken = null;

export const setCachedSheetsAccessToken = (token) => {
  cachedSheetsAccessToken = token;
};

export const getCachedSheetsAccessToken = () => {
  return cachedSheetsAccessToken;
};

export const clearCachedSheetsAccessToken = () => {
  cachedSheetsAccessToken = null;
};

// Obtiene o solicita un token OAuth específico para leer Google Sheets (Lista de deseos)
export const getOrRequestSheetsAccessToken = async (forcePrompt = false) => {
  if (cachedSheetsAccessToken && !forcePrompt) {
    return cachedSheetsAccessToken;
  }

  // Llamar signInWithPopup directamente dentro del clic del usuario para evitar auth/popup-blocked
  try {
    const result = await signInWithPopup(workspaceAuth, workspaceSheetsProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedSheetsAccessToken = credential.accessToken;
      return cachedSheetsAccessToken;
    }
  } catch (workspaceErr) {
    const code = workspaceErr?.code || "";
    if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
      console.warn("Autorización Google Sheets con popup no completada:", code || workspaceErr?.message);
    }
    throw workspaceErr;
  }

  throw new Error("No se pudo obtener el token de acceso para Google Sheets.");
};
