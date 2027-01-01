import { initializeApp, getApps } from "firebase/app";
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
} from "firebase/firestore";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  browserPopupRedirectResolver,
} from "firebase/auth";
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
  "https://www.googleapis.com/auth/drive.file",
];

// App de Workspace provisionada para OAuth Client ID y permisos de Google Workspace (Gmail, Contacts y Sheets)
export const workspaceApp =
  getApps().find((a) => a.name === "workspace-app") ||
  initializeApp(firebaseAppletConfig, "workspace-app");
export const workspaceAuth = getAuth(workspaceApp);

// Instancia OAuth dedicada sobre finance-6e127 para dominios desplegados (GitHub Pages, Firebase Hosting, localhost)
// sin alterar la sesión principal de auth.currentUser.
export const financeOAuthApp =
  getApps().find((a) => a.name === "finance-oauth-app") ||
  initializeApp(firebaseConfig, "finance-oauth-app");
export const financeOAuthAuth = getAuth(financeOAuthApp);

let workspaceAuthorizedDomains = [
  "gen-lang-client-0148312900.firebaseapp.com",
  "gen-lang-client-0148312900.web.app",
  "ais-dev-nsnglsrvjcjrir3xhyp2xb-491920075623.us-east1.run.app",
  "ais-pre-nsnglsrvjcjrir3xhyp2xb-491920075623.us-east1.run.app",
  "ais-mob-nsnglsrvjcjrir3xhyp2xb-491920075623.us-east1.run.app",
];

let financeAuthorizedDomains = [
  "localhost",
  "finance-6e127.firebaseapp.com",
  "finance-6e127.web.app",
  "inelsonv.github.io",
  "ais-dev-nsnglsrvjcjrir3xhyp2xb-491920075623.us-east1.run.app",
  "ais-pre-nsnglsrvjcjrir3xhyp2xb-491920075623.us-east1.run.app",
  "ais-mob-nsnglsrvjcjrir3xhyp2xb-491920075623.us-east1.run.app",
];

if (typeof window !== "undefined" && typeof fetch === "function") {
  fetch(`https://identitytoolkit.googleapis.com/v1/projects?key=${encodeURIComponent(firebaseAppletConfig.apiKey)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (Array.isArray(data?.authorizedDomains) && data.authorizedDomains.length > 0) {
        workspaceAuthorizedDomains = data.authorizedDomains;
      }
    })
    .catch(() => {});

  fetch(`https://identitytoolkit.googleapis.com/v1/projects?key=${encodeURIComponent(firebaseConfig.apiKey)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (Array.isArray(data?.authorizedDomains) && data.authorizedDomains.length > 0) {
        financeAuthorizedDomains = data.authorizedDomains;
      }
    })
    .catch(() => {});
}

function hostMatchesAuthorizedDomains(hostname, domains) {
  if (!hostname || !Array.isArray(domains)) return false;
  const host = String(hostname).toLowerCase().trim();
  return domains.some((d) => {
    const dom = String(d || "").toLowerCase().trim();
    if (!dom) return false;
    return host === dom || host.endsWith(`.${dom}`);
  });
}

function resolveWorkspaceAuthInstance() {
  const hostname = typeof window !== "undefined" ? window.location.hostname : "";
  if (!hostname || hostMatchesAuthorizedDomains(hostname, workspaceAuthorizedDomains)) {
    return { authInstance: workspaceAuth, source: "workspace", hostname };
  }
  if (hostMatchesAuthorizedDomains(hostname, financeAuthorizedDomains)) {
    return { authInstance: financeOAuthAuth, source: "finance", hostname };
  }
  return { authInstance: null, source: "unauthorized", hostname };
}

export const getWorkspaceOAuthDomainStatus = () => {
  const resolved = resolveWorkspaceAuthInstance();
  return {
    authorized: Boolean(resolved.authInstance),
    source: resolved.source,
    hostname: resolved.hostname,
    workspaceProjectId: firebaseAppletConfig.projectId,
  };
};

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

export const workspaceDriveProvider = new GoogleAuthProvider();
workspaceDriveProvider.addScope("https://www.googleapis.com/auth/drive.file");
workspaceDriveProvider.setCustomParameters({
  prompt: "consent",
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
    cachedSheetsAccessToken = null;
    cachedDriveAccessToken = null;
  }
});

function crearErrorDominioNoAutorizado(hostname) {
  const err = new Error(
    `El dominio actual (${hostname || "desconocido"}) no está autorizado en Firebase Authentication para conectar Google. Agrégalo en Firebase Console > Authentication > Settings > Authorized domains.`
  );
  err.code = "auth/unauthorized-domain";
  err.hostname = hostname;
  return err;
}

// Obtiene o solicita un token OAuth específico para enviar correos con Gmail
export const getOrRequestGmailAccessToken = async (forcePrompt = false) => {
  if (cachedGmailAccessToken && !forcePrompt) {
    return cachedGmailAccessToken;
  }

  const { authInstance, hostname } = resolveWorkspaceAuthInstance();
  if (!authInstance) {
    throw crearErrorDominioNoAutorizado(hostname);
  }

  // Llamar signInWithPopup directamente dentro del gesto del usuario (sin awaits previos)
  try {
    const result = await signInWithPopup(authInstance, workspaceProvider, browserPopupRedirectResolver);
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

  const { authInstance, hostname } = resolveWorkspaceAuthInstance();
  if (!authInstance) {
    throw crearErrorDominioNoAutorizado(hostname);
  }

  try {
    const result = await signInWithPopup(authInstance, workspaceGmailReadProvider, browserPopupRedirectResolver);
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

// Respaldo explícito por redirección para Gmail cuando el navegador bloquea ventanas emergentes o el popup falla
export const triggerGmailReadRedirectAuth = async (returnTab = "") => {
  const { authInstance, hostname } = resolveWorkspaceAuthInstance();
  if (!authInstance) {
    throw crearErrorDominioNoAutorizado(hostname);
  }
  try {
    if (returnTab) sessionStorage.setItem("smart-finance-redirect-tab", returnTab);
  } catch {}
  await signInWithRedirect(authInstance, workspaceGmailReadProvider, browserPopupRedirectResolver);
};

// Obtiene o solicita un token OAuth específico para Google Contacts (People API)
export const getOrRequestContactsAccessToken = async (forcePrompt = false) => {
  if (cachedContactsAccessToken && !forcePrompt) {
    return cachedContactsAccessToken;
  }

  const { authInstance, hostname } = resolveWorkspaceAuthInstance();
  if (!authInstance) {
    throw crearErrorDominioNoAutorizado(hostname);
  }

  // Llamar signInWithPopup directamente dentro del clic del usuario para evitar auth/popup-blocked
  try {
    const result = await signInWithPopup(authInstance, workspaceContactsProvider, browserPopupRedirectResolver);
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
  const { authInstance, hostname } = resolveWorkspaceAuthInstance();
  if (!authInstance) {
    throw crearErrorDominioNoAutorizado(hostname);
  }
  try {
    sessionStorage.setItem("smart-finance-redirect-tab", "contactos");
  } catch {}
  await signInWithRedirect(authInstance, workspaceContactsProvider, browserPopupRedirectResolver);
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

  const { authInstance, hostname } = resolveWorkspaceAuthInstance();
  if (!authInstance) {
    throw crearErrorDominioNoAutorizado(hostname);
  }

  // Llamar signInWithPopup directamente dentro del clic del usuario para evitar auth/popup-blocked
  try {
    const result = await signInWithPopup(authInstance, workspaceSheetsProvider, browserPopupRedirectResolver);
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

// Caché en memoria exclusivo para el token de acceso de Google Drive (https://www.googleapis.com/auth/drive.file)
let cachedDriveAccessToken = null;

export const setCachedDriveAccessToken = (token) => {
  cachedDriveAccessToken = token;
};

export const getCachedDriveAccessToken = () => {
  return cachedDriveAccessToken;
};

export const clearCachedDriveAccessToken = () => {
  cachedDriveAccessToken = null;
};

// Obtiene o solicita un token OAuth con permiso drive.file (solo archivos creados/abiertos por esta app)
export const getOrRequestDriveAccessToken = async (forcePrompt = false) => {
  if (cachedDriveAccessToken && !forcePrompt) {
    return cachedDriveAccessToken;
  }

  const { authInstance, hostname } = resolveWorkspaceAuthInstance();
  if (!authInstance) {
    throw crearErrorDominioNoAutorizado(hostname);
  }

  try {
    const result = await signInWithPopup(authInstance, workspaceDriveProvider, browserPopupRedirectResolver);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedDriveAccessToken = credential.accessToken;
      return cachedDriveAccessToken;
    }
  } catch (workspaceErr) {
    const code = workspaceErr?.code || "";
    if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
      console.warn("Autorización Google Drive con popup no completada:", code || workspaceErr?.message);
    }
    throw workspaceErr;
  }

  throw new Error("No se pudo obtener el token de acceso para Google Drive.");
};

