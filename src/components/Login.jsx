import React, { useEffect, useState } from "react";
import {
  signInWithPopup,
  signInWithRedirect,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  GoogleAuthProvider,
} from "firebase/auth";
import {
  ArrowLeft,
  ArrowRight,
  LogOut,
  ShieldAlert,
  Copy,
  Check,
  ExternalLink,
  AlertTriangle,
  Eye,
  EyeOff,
  Moon,
  Sun,
  UserPlus,
  KeyRound,
  Store,
  ShieldCheck,
} from "lucide-react";
import { auth, googleProvider, setCachedAccessToken } from "../firebase";
import {
  NEGOCIOS_PERFILES,
  resolverCuentaNegocioPorInput,
} from "../lib/negociosConfig";
import { SmartFinanceMark } from "./SmartFinanceLogo.jsx";
import welcomeHeroImg from "../assets/images/welcome_personal_finance_1798378615939.jpg";

function GoogleGlyph({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3.02c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.27V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4.01-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.78c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4.01 3.11c.95-2.84 3.6-4.95 6.72-4.95Z"
      />
    </svg>
  );
}

const BENEFICIOS_USUARIO = [
  {
    titulo: "Presupuesto sin enredos",
    detalle: "Organiza cada quincena y sabe cuánto puedes gastar con claridad.",
  },
  {
    titulo: "Consejos financieros diarios",
    detalle: "Un feed con guías prácticas para mejorar tus hábitos y ahorros.",
  },
  {
    titulo: "Salidas y reservas en tu plan",
    detalle: "Explora restaurantes y asigna cada reserva directo a tu presupuesto.",
  },
];

export function LoginScreen({ theme = "dark", onSelectTheme, onBusinessLogin }) {
  const [error, setError] = useState(null);
  const [errorCode, setErrorCode] = useState(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [vista, setVista] = useState("welcome"); // "welcome" | "auth" | "business"
  const [isRegisterMode, setIsRegisterMode] = useState(true);
  const [nombreInput, setNombreInput] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [mostrarClave, setMostrarClave] = useState(false);
  const [heroError, setHeroError] = useState(false);

  // Estado para acceso de negocio (Restaurante El Nido)
  const [businessRegisterMode, setBusinessRegisterMode] = useState(false);
  const [businessUserInput, setBusinessUserInput] = useState("elnido");
  const [businessPassInput, setBusinessPassInput] = useState("");
  const [businessPassConfirm, setBusinessPassConfirm] = useState("");
  const [mostrarClaveNegocio, setMostrarClaveNegocio] = useState(false);

  const elNidoPerfil = NEGOCIOS_PERFILES["el-nido"];
  const currentHost = typeof window !== "undefined" ? window.location.hostname : "";
  const esOscuro = theme !== "light";

  useEffect(() => {
    try {
      const savedError = sessionStorage.getItem("smart-finance-auth-error");
      if (savedError) {
        setError(savedError);
        sessionStorage.removeItem("smart-finance-auth-error");
      }
    } catch {
      // sessionStorage no disponible
    }
  }, []);

  const abrirFormulario = (modoRegistro) => {
    setError(null);
    setErrorCode(null);
    setIsRegisterMode(modoRegistro);
    setVista("auth");
  };

  const abrirAccesoNegocio = () => {
    setError(null);
    setErrorCode(null);
    setBusinessUserInput("elnido");
    setBusinessPassInput("");
    setBusinessPassConfirm("");
    setBusinessRegisterMode(false);
    setVista("business");
  };

  const handleBusinessSubmit = async (e) => {
    e.preventDefault();
    const cuenta = resolverCuentaNegocioPorInput(businessUserInput);
    if (!cuenta) {
      setError('Usuario de negocio no reconocido. Usa "elnido" para acceder a El Nido.');
      return;
    }
    if (!businessPassInput) return;

    if (businessRegisterMode) {
      if (businessPassInput.length < 6) {
        setError("La contraseña debe tener al menos 6 caracteres.");
        return;
      }
      if (businessPassInput !== businessPassConfirm) {
        setError("Las contraseñas no coinciden. Verifica e intenta de nuevo.");
        return;
      }
    }

    setLoading(true);
    setError(null);
    setErrorCode(null);
    try {
      if (businessRegisterMode) {
        const cred = await createUserWithEmailAndPassword(auth, cuenta.email, businessPassInput);
        if (cred?.user) {
          try {
            await updateProfile(cred.user, { displayName: cuenta.nombre });
          } catch {}
        }
      } else {
        await signInWithEmailAndPassword(auth, cuenta.email, businessPassInput);
      }
    } catch (err) {
      setErrorCode(err?.code || null);
      if (err?.code === "auth/email-already-in-use") {
        setBusinessRegisterMode(false);
        setError("El acceso de El Nido ya fue activado. Ingresa tu contraseña en Iniciar sesión.");
      } else if (err?.code === "auth/weak-password") {
        setError("La contraseña debe tener al menos 6 caracteres.");
      } else if (
        err?.code === "auth/invalid-credential" ||
        err?.code === "auth/wrong-password" ||
        err?.code === "auth/user-not-found"
      ) {
        setError(
          'Usuario o contraseña incorrectos. Si es tu primera vez entrando como "elnido", cambia a "Activar clave" arriba para crear la contraseña.'
        );
      } else if (err?.code === "auth/too-many-requests") {
        setError("Demasiados intentos seguidos. Espera un momento antes de intentar de nuevo.");
      } else if (err?.code === "auth/operation-not-allowed") {
        setError("El acceso con correo y contraseña aún no está habilitado en Firebase.");
      } else {
        setError(err?.message || "No se pudo iniciar sesión en la cuenta de negocio.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCopyHost = () => {
    if (navigator.clipboard && currentHost) {
      navigator.clipboard.writeText(currentHost).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      });
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError(null);
    setErrorCode(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        setCachedAccessToken(credential.accessToken);
      }
    } catch (err) {
      setErrorCode(err.code);
      const fallbackCodes = [
        "auth/popup-blocked",
        "auth/operation-not-supported-in-this-environment",
      ];
      if (fallbackCodes.includes(err.code)) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (err2) {
          setError(err2.message || String(err2));
          setErrorCode(err2.code);
        }
      } else if (
        err.code !== "auth/popup-closed-by-user" &&
        err.code !== "auth/cancelled-popup-request"
      ) {
        setError(err.message || String(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailPasswordSubmit = async (e) => {
    e.preventDefault();
    if (!emailInput.trim() || !passwordInput) return;
    setLoading(true);
    setError(null);
    setErrorCode(null);
    try {
      if (isRegisterMode) {
        const cred = await createUserWithEmailAndPassword(
          auth,
          emailInput.trim(),
          passwordInput
        );
        const nombreLimpio = nombreInput.trim();
        if (nombreLimpio && cred?.user) {
          try {
            await updateProfile(cred.user, { displayName: nombreLimpio });
          } catch {
            // continuar aunque falle la actualización de displayName
          }
        }
      } else {
        await signInWithEmailAndPassword(auth, emailInput.trim(), passwordInput);
      }
    } catch (err) {
      setErrorCode(err.code);
      if (err.code === "auth/email-already-in-use") {
        setError("Este correo ya tiene una cuenta. Cambia a Iniciar sesión para entrar.");
      } else if (err.code === "auth/weak-password") {
        setError("La contraseña debe tener al menos 6 caracteres.");
      } else if (err.code === "auth/invalid-email") {
        setError("Ingresa un correo electrónico válido.");
      } else if (
        err.code === "auth/invalid-credential" ||
        err.code === "auth/wrong-password" ||
        err.code === "auth/user-not-found"
      ) {
        setError("Correo o contraseña incorrectos. Verifica tus datos e intenta de nuevo.");
      } else if (err.code === "auth/too-many-requests") {
        setError("Demasiados intentos seguidos. Espera un momento antes de intentar de nuevo.");
      } else if (err.code === "auth/operation-not-allowed") {
        setError(
          "El acceso con correo y contraseña aún no está habilitado en Firebase."
        );
      } else {
        setError(err.message || String(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const isUnauthorizedDomain =
    errorCode === "auth/unauthorized-domain" ||
    (error && error.includes("auth/unauthorized-domain"));

  const isOperationNotAllowed =
    errorCode === "auth/operation-not-allowed" ||
    (error && error.includes("auth/operation-not-allowed"));

  return (
    <div className="despensa-welcome-shell">
      {/* Panel visual / Hero editorial (izquierda en escritorio, arriba en móvil) */}
      <section className="despensa-welcome-hero" aria-label="Bienvenida a Smart Finance">
        {!heroError ? (
          <img
            src={welcomeHeroImg}
            alt="Mesa tranquila con café, cartera de piel y hoja verde natural"
            className="despensa-welcome-hero-img"
            referrerPolicy="no-referrer"
            onError={() => setHeroError(true)}
          />
        ) : (
          <div className="despensa-welcome-hero-fallback" aria-hidden="true" />
        )}
        <div className="despensa-welcome-hero-scrim" aria-hidden="true" />

        <div className="despensa-welcome-hero-top">
          <div className="despensa-welcome-brand">
            <SmartFinanceMark size={30} />
            <span className="despensa-welcome-wordmark despensa-tab-font">
              Smart<span>Finance</span>
            </span>
          </div>

          {typeof onSelectTheme === "function" && (
            <button
              type="button"
              className="despensa-welcome-theme-btn despensa-welcome-theme-btn--mobile"
              onClick={() => onSelectTheme(esOscuro ? "light" : "dark")}
              aria-label={esOscuro ? "Cambiar a modo normal" : "Cambiar a modo oscuro"}
              title={esOscuro ? "Cambiar a modo normal" : "Cambiar a modo oscuro"}
            >
              {esOscuro ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          )}
        </div>

        <div className="despensa-welcome-hero-copy">
          <h1 className="despensa-welcome-hero-title despensa-tab-font">
            Tu dinero en orden, sin complicaciones.
          </h1>
          <p className="despensa-welcome-hero-sub">
            Lleva tus gastos del día a día, organiza tu presupuesto y descubre consejos pensados para tu vida real.
          </p>

          <ul className="despensa-welcome-desktop-list">
            {BENEFICIOS_USUARIO.map((item) => (
              <li key={item.titulo} className="despensa-welcome-desktop-item">
                <strong>{item.titulo}</strong>
                <span>{item.detalle}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Panel de acceso / registro (derecha en escritorio, cuerpo principal en móvil) */}
      <main className="despensa-welcome-main">
        {typeof onSelectTheme === "function" && (
          <div className="despensa-welcome-main-topbar">
            <button
              type="button"
              className="despensa-welcome-theme-btn"
              onClick={() => onSelectTheme(esOscuro ? "light" : "dark")}
              aria-label={esOscuro ? "Cambiar a modo normal" : "Cambiar a modo oscuro"}
            >
              {esOscuro ? <Sun size={16} /> : <Moon size={16} />}
              <span>{esOscuro ? "Modo normal" : "Modo oscuro"}</span>
            </button>
          </div>
        )}

        <div className="despensa-welcome-card">
          {vista === "welcome" ? (
            <>
              <div className="despensa-welcome-heading">
                <h2 className="despensa-welcome-title despensa-tab-font">
                  Empieza gratis hoy
                </h2>
                <p className="despensa-welcome-lead">
                  Crea tu cuenta personal en menos de un minuto y comienza con tu propio espacio privado.
                </p>
              </div>

              <div className="despensa-welcome-actions">
                <button
                  type="button"
                  onClick={() => abrirFormulario(true)}
                  disabled={loading}
                  className="despensa-welcome-btn-primary"
                >
                  <UserPlus size={18} />
                  <span>Crear cuenta gratis</span>
                  <ArrowRight size={16} className="despensa-welcome-btn-arrow" />
                </button>

                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={loading}
                  className="despensa-welcome-btn-google"
                >
                  <GoogleGlyph size={18} />
                  <span>{loading ? "Conectando…" : "Continuar con Google"}</span>
                </button>
              </div>

              <ul className="despensa-welcome-mobile-list" aria-label="Qué puedes hacer en Smart Finance">
                {BENEFICIOS_USUARIO.map((item) => (
                  <li key={item.titulo} className="despensa-welcome-mobile-item">
                    <strong>{item.titulo}</strong>
                    <span>{item.detalle}</span>
                  </li>
                ))}
              </ul>

              <div className="despensa-welcome-footer-switch">
                <span>¿Ya tienes cuenta?</span>
                <button
                  type="button"
                  onClick={() => abrirFormulario(false)}
                  className="despensa-welcome-link-btn"
                >
                  Iniciar sesión
                </button>
              </div>

              <div className="despensa-welcome-business-box">
                <button
                  type="button"
                  onClick={abrirAccesoNegocio}
                  disabled={loading}
                  className="despensa-welcome-business-btn"
                >
                  <Store size={17} />
                  <span>Acceso para negocios · El Nido</span>
                  <ArrowRight size={15} className="despensa-welcome-btn-arrow" />
                </button>
              </div>

              <p className="despensa-welcome-footnote">
                Cuenta personal · Privada · Gratis para empezar
              </p>
            </>
          ) : vista === "business" ? (
            <form onSubmit={handleBusinessSubmit} className="despensa-welcome-form">
              <div className="despensa-welcome-form-top">
                <button
                  type="button"
                  onClick={() => {
                    setVista("welcome");
                    setError(null);
                    setErrorCode(null);
                  }}
                  className="despensa-welcome-back-btn"
                >
                  <ArrowLeft size={16} />
                  <span>Volver</span>
                </button>
              </div>

              <div className="despensa-welcome-biz-banner">
                {elNidoPerfil?.fotoPerfil && (
                  <img
                    src={elNidoPerfil.fotoPerfil}
                    alt={elNidoPerfil.nombre}
                    className="despensa-welcome-biz-avatar"
                  />
                )}
                <div className="despensa-welcome-biz-info">
                  <strong>{elNidoPerfil?.nombre || "El Nido"}</strong>
                  <span>{elNidoPerfil?.handle || "@elnido.bistro"} · Restaurante</span>
                </div>
              </div>

              <div
                className="despensa-perfil-segmented despensa-welcome-segmented"
                role="tablist"
                aria-label="Modo de acceso negocio"
                data-active={businessRegisterMode ? "1" : "0"}
              >
                <span className="despensa-perfil-segmented-thumb" aria-hidden="true" />
                <button
                  type="button"
                  role="tab"
                  aria-selected={!businessRegisterMode}
                  className={`despensa-perfil-segmented-btn${!businessRegisterMode ? " is-active" : ""}`}
                  onClick={() => {
                    setBusinessRegisterMode(false);
                    setError(null);
                    setErrorCode(null);
                  }}
                >
                  Iniciar sesión
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={businessRegisterMode}
                  className={`despensa-perfil-segmented-btn${businessRegisterMode ? " is-active" : ""}`}
                  onClick={() => {
                    setBusinessRegisterMode(true);
                    setError(null);
                    setErrorCode(null);
                  }}
                >
                  Activar clave
                </button>
              </div>

              <div className="despensa-welcome-form-header">
                <h2 className="despensa-welcome-title despensa-tab-font">
                  {businessRegisterMode ? "Activa el acceso de El Nido" : "Acceso de negocio"}
                </h2>
                <p className="despensa-welcome-lead">
                  {businessRegisterMode
                    ? 'Si es tu primera vez probando el negocio, define la contraseña para el usuario "elnido".'
                    : 'Ingresa con el usuario "elnido" y tu contraseña para abrir el panel del restaurante.'}
                </p>
              </div>

              <div className="despensa-welcome-field">
                <label htmlFor="sf-biz-user">Usuario del negocio</label>
                <input
                  id="sf-biz-user"
                  type="text"
                  value={businessUserInput}
                  onChange={(e) => setBusinessUserInput(e.target.value)}
                  required
                  placeholder="elnido"
                  autoComplete="username"
                  autoCapitalize="none"
                  className="despensa-welcome-input"
                />
              </div>

              <div className="despensa-welcome-field">
                <label htmlFor="sf-biz-password">
                  {businessRegisterMode ? "Crear contraseña" : "Contraseña"}
                </label>
                <div className="despensa-welcome-password-wrap">
                  <input
                    id="sf-biz-password"
                    type={mostrarClaveNegocio ? "text" : "password"}
                    value={businessPassInput}
                    onChange={(e) => setBusinessPassInput(e.target.value)}
                    required
                    minLength={businessRegisterMode ? 6 : undefined}
                    placeholder={
                      businessRegisterMode ? "Mínimo 6 caracteres" : "Contraseña del negocio"
                    }
                    autoComplete={businessRegisterMode ? "new-password" : "current-password"}
                    className="despensa-welcome-input despensa-welcome-input--password"
                  />
                  <button
                    type="button"
                    className="despensa-welcome-eye-btn"
                    onClick={() => setMostrarClaveNegocio((v) => !v)}
                    aria-label={mostrarClaveNegocio ? "Ocultar contraseña" : "Mostrar contraseña"}
                  >
                    {mostrarClaveNegocio ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              {businessRegisterMode && (
                <div className="despensa-welcome-field">
                  <label htmlFor="sf-biz-password-confirm">Confirmar contraseña</label>
                  <input
                    id="sf-biz-password-confirm"
                    type={mostrarClaveNegocio ? "text" : "password"}
                    value={businessPassConfirm}
                    onChange={(e) => setBusinessPassConfirm(e.target.value)}
                    required
                    minLength={6}
                    placeholder="Repite la contraseña"
                    autoComplete="new-password"
                    className="despensa-welcome-input"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="despensa-welcome-btn-primary"
              >
                {businessRegisterMode ? <ShieldCheck size={17} /> : <Store size={17} />}
                <span>
                  {loading
                    ? "Verificando…"
                    : businessRegisterMode
                      ? "Activar y entrar a El Nido"
                      : "Entrar al panel de El Nido"}
                </span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleEmailPasswordSubmit} className="despensa-welcome-form">
              <div className="despensa-welcome-form-top">
                <button
                  type="button"
                  onClick={() => {
                    setVista("welcome");
                    setError(null);
                    setErrorCode(null);
                  }}
                  className="despensa-welcome-back-btn"
                >
                  <ArrowLeft size={16} />
                  <span>Volver</span>
                </button>
              </div>

              <div
                className="despensa-perfil-segmented despensa-welcome-segmented"
                role="tablist"
                aria-label="Tipo de acceso"
                data-active={isRegisterMode ? "0" : "1"}
              >
                <span className="despensa-perfil-segmented-thumb" aria-hidden="true" />
                <button
                  type="button"
                  role="tab"
                  aria-selected={isRegisterMode}
                  className={`despensa-perfil-segmented-btn${isRegisterMode ? " is-active" : ""}`}
                  onClick={() => {
                    setIsRegisterMode(true);
                    setError(null);
                    setErrorCode(null);
                  }}
                >
                  Crear cuenta
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isRegisterMode}
                  className={`despensa-perfil-segmented-btn${!isRegisterMode ? " is-active" : ""}`}
                  onClick={() => {
                    setIsRegisterMode(false);
                    setError(null);
                    setErrorCode(null);
                  }}
                >
                  Iniciar sesión
                </button>
              </div>

              <div className="despensa-welcome-form-header">
                <h2 className="despensa-welcome-title despensa-tab-font">
                  {isRegisterMode ? "Crea tu cuenta personal" : "Bienvenido de vuelta"}
                </h2>
                <p className="despensa-welcome-lead">
                  {isRegisterMode
                    ? "Solo necesitas tu correo para organizar tus finanzas personales."
                    : "Ingresa con tu correo y contraseña para ver tu espacio."}
                </p>
              </div>

              {isRegisterMode && (
                <div className="despensa-welcome-field">
                  <label htmlFor="sf-nombre">Tu nombre</label>
                  <input
                    id="sf-nombre"
                    type="text"
                    value={nombreInput}
                    onChange={(e) => setNombreInput(e.target.value)}
                    placeholder="Ej. María Gómez"
                    autoComplete="name"
                    className="despensa-welcome-input"
                  />
                </div>
              )}

              <div className="despensa-welcome-field">
                <label htmlFor="sf-email">Correo electrónico</label>
                <input
                  id="sf-email"
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  required
                  placeholder="tucorreo@ejemplo.com"
                  autoComplete="email"
                  inputMode="email"
                  className="despensa-welcome-input"
                />
              </div>

              <div className="despensa-welcome-field">
                <label htmlFor="sf-password">Contraseña</label>
                <div className="despensa-welcome-password-wrap">
                  <input
                    id="sf-password"
                    type={mostrarClave ? "text" : "password"}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    required
                    minLength={isRegisterMode ? 6 : undefined}
                    placeholder={isRegisterMode ? "Mínimo 6 caracteres" : "Tu contraseña"}
                    autoComplete={isRegisterMode ? "new-password" : "current-password"}
                    className="despensa-welcome-input despensa-welcome-input--password"
                  />
                  <button
                    type="button"
                    className="despensa-welcome-eye-btn"
                    onClick={() => setMostrarClave((v) => !v)}
                    aria-label={mostrarClave ? "Ocultar contraseña" : "Mostrar contraseña"}
                  >
                    {mostrarClave ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="despensa-welcome-btn-primary"
              >
                {isRegisterMode ? <UserPlus size={17} /> : <KeyRound size={17} />}
                <span>
                  {loading
                    ? "Procesando…"
                    : isRegisterMode
                      ? "Crear mi cuenta"
                      : "Entrar a mi cuenta"}
                </span>
              </button>

              <div className="despensa-welcome-divider" aria-hidden="true">
                <span>o</span>
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={loading}
                className="despensa-welcome-btn-google"
              >
                <GoogleGlyph size={18} />
                <span>{loading ? "Conectando…" : "Continuar con Google"}</span>
              </button>
            </form>
          )}

          {isUnauthorizedDomain ? (
            <div className="despensa-welcome-alert">
              <div className="despensa-welcome-alert-head">
                <AlertTriangle size={16} />
                <span>Dominio pendiente de autorizar en Firebase</span>
              </div>
              <p>
                Agrega este dominio en la configuración de Firebase Authentication para habilitar el acceso desde esta vista previa:
              </p>

              <div className="despensa-welcome-host-box">
                <code>{currentHost}</code>
                <button
                  type="button"
                  onClick={handleCopyHost}
                  className="despensa-welcome-copy-btn"
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copied ? "Copiado" : "Copiar"}</span>
                </button>
              </div>

              <ol className="despensa-welcome-alert-steps">
                <li>
                  Abre{" "}
                  <a
                    href="https://console.firebase.google.com/project/finance-6e127/authentication/settings"
                    target="_blank"
                    rel="noreferrer"
                    className="despensa-welcome-ext-link"
                  >
                    Firebase Auth Settings <ExternalLink size={11} />
                  </a>
                </li>
                <li>
                  En <strong>Authorized domains</strong>, pulsa <strong>Add domain</strong> y pega el dominio copiado.
                </li>
                <li>Vuelve a intentar con Google.</li>
              </ol>
            </div>
          ) : isOperationNotAllowed ? (
            <div className="despensa-welcome-alert">
              <div className="despensa-welcome-alert-head">
                <AlertTriangle size={16} />
                <span>Proveedor de correo no habilitado</span>
              </div>
              <p>
                Activa el método de acceso <strong>Correo electrónico/contraseña</strong> en tu proyecto de Firebase para registrar cuentas nuevas con correo.
              </p>
              <ol className="despensa-welcome-alert-steps">
                <li>
                  Abre{" "}
                  <a
                    href="https://console.firebase.google.com/project/finance-6e127/authentication/providers"
                    target="_blank"
                    rel="noreferrer"
                    className="despensa-welcome-ext-link"
                  >
                    Proveedores en Firebase Console <ExternalLink size={11} />
                  </a>
                </li>
                <li>Habilita <strong>Correo electrónico/contraseña</strong> y guarda los cambios.</li>
              </ol>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setErrorCode(null);
                }}
                className="despensa-welcome-alert-dismiss"
              >
                Entendido
              </button>
            </div>
          ) : error ? (
            <div className="despensa-welcome-error" role="alert">
              {error}
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}

export function AccessDeniedScreen({ user }) {
  return (
    <div className="despensa-access-denied-shell">
      <div className="despensa-access-denied-card">
        <div className="despensa-access-denied-icon">
          <ShieldAlert size={24} />
        </div>
        <h1 className="despensa-tab-font despensa-access-denied-title">
          Sin acceso
        </h1>
        <p className="despensa-access-denied-copy">
          La cuenta <strong>{user?.email}</strong> no tiene permiso para acceder en este momento.
        </p>
        <button
          type="button"
          onClick={() => signOut(auth)}
          className="despensa-welcome-btn-google"
        >
          <LogOut size={16} />
          <span>Cerrar sesión e intentar con otra cuenta</span>
        </button>
      </div>
    </div>
  );
}
