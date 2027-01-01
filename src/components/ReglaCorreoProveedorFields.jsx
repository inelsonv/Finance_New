import React, { useState } from "react";
import { Mail, CreditCard, Search, CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";
import {
  getOrRequestGmailReadAccessToken,
  clearCachedGmailAccessToken,
} from "../firebase";
import {
  PRESETS_PROVEEDOR_EMAIL,
  probarReglaGmail,
} from "../lib/gmailPagosProveedores";

function formatMoney(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const METODOS_PAGO = ["Tarjeta de crédito", "Transferencia", "Débito", "Efectivo"];

export default function ReglaCorreoProveedorFields({
  mostrarMetodoPago = false,
  metodoPago = "",
  tarjetaId = "",
  tarjetasCredito = [],
  onChangeMetodoPago,
  onChangeTarjetaId,
  activo = false,
  remitente = "",
  palabrasClave = "",
  usarMontoCorreo = true,
  montoReferencia = null,
  presetsIds = null,
  titulo = "Pago automático y detección por correo (Gmail)",
  onChangeRegla,
}) {
  const [probando, setProbando] = useState(false);
  const [pruebaResultados, setPruebaResultados] = useState(null);
  const [pruebaError, setPruebaError] = useState("");

  const presetsMostrar = presetsIds
    ? PRESETS_PROVEEDOR_EMAIL.filter((p) => presetsIds.includes(p.id))
    : PRESETS_PROVEEDOR_EMAIL;

  const aplicarPreset = (preset) => {
    setPruebaResultados(null);
    setPruebaError("");
    onChangeRegla?.({
      activo: true,
      remitente: preset.remitente,
      palabrasClave: preset.palabrasClave,
      usarMontoCorreo: preset.usarMontoCorreo,
    });
  };

  const handleProbarRegla = async () => {
    if (!String(remitente || "").trim() && !String(palabrasClave || "").trim()) {
      setPruebaError("Escribe al menos el remitente o dominio del proveedor (ej. coraasan, claro, pepin).");
      return;
    }
    setProbando(true);
    setPruebaError("");
    setPruebaResultados(null);
    try {
      const token = await getOrRequestGmailReadAccessToken(false);
      const encontrados = await probarReglaGmail(
        token,
        { activo: true, remitente, palabrasClave, usarMontoCorreo },
        Number(montoReferencia) || null,
        90
      );
      setPruebaResultados(encontrados);
    } catch (err) {
      if (err?.status === 401 || err?.status === 403 || err?.code === "GMAIL_AUTH_EXPIRED") {
        clearCachedGmailAccessToken();
        setPruebaError("La sesión de Gmail expiró. Pulsa de nuevo para reconectar con Google.");
      } else if (err?.code === "auth/popup-closed-by-user") {
        setPruebaError("Cancelaste la ventana de conexión con Google.");
      } else {
        setPruebaError(err?.message || "No se pudo probar la regla en Gmail.");
      }
    } finally {
      setProbando(false);
    }
  };

  return (
    <div
      style={{
        border: "1px solid var(--line)",
        borderRadius: 10,
        padding: 12,
        marginBottom: 10,
        background: "var(--paper)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          marginBottom: mostrarMetodoPago || activo ? 10 : 0,
        }}
      >
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            cursor: "pointer",
            fontSize: 12.5,
            fontWeight: 600,
            color: "var(--ink)",
          }}
        >
          <Mail size={14} style={{ color: "var(--sage)", flexShrink: 0 }} />
          <span>{titulo}</span>
        </label>
        <input
          type="checkbox"
          checked={Boolean(activo)}
          onChange={(e) => {
            setPruebaResultados(null);
            setPruebaError("");
            onChangeRegla?.({
              activo: e.target.checked,
              remitente,
              palabrasClave,
              usarMontoCorreo,
            });
          }}
          style={{ width: 17, height: 17, accentColor: "var(--sage)", cursor: "pointer" }}
        />
      </div>

      {mostrarMetodoPago && (
        <div
          className="despensa-formgrid"
          style={{
            display: "grid",
            gridTemplateColumns: metodoPago === "Tarjeta de crédito" ? "1fr 1.2fr" : "1fr",
            gap: 8,
            marginBottom: activo ? 10 : 0,
          }}
        >
          <div>
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3, display: "flex", alignItems: "center", gap: 4 }}>
              <CreditCard size={11} /> Método de pago habitual / autopago
            </div>
            <select
              value={metodoPago || ""}
              onChange={(e) => onChangeMetodoPago?.(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 10px",
                border: "1px solid var(--line)",
                borderRadius: 8,
                fontSize: 13,
                background: "var(--card)",
              }}
            >
              <option value="">Sin especificar (elegir al pagar)</option>
              {METODOS_PAGO.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          {metodoPago === "Tarjeta de crédito" && (
            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>
                Tarjeta vinculada (ciclo y millas)
              </div>
              <select
                value={tarjetaId || ""}
                onChange={(e) => onChangeTarjetaId?.(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  fontSize: 13,
                  background: "var(--card)",
                }}
              >
                <option value="">Seleccionar tarjeta…</option>
                {tarjetasCredito.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.alias || t.nombre}
                    {t.ultimos4 ? ` •••• ${t.ultimos4}` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {activo && (
        <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          <div>
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 5 }}>
              Plantillas rápidas de proveedores (RD):
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {presetsMostrar.map((p) => {
                const selected =
                  String(remitente || "").trim().toLowerCase() === p.remitente.toLowerCase();
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => aplicarPreset(p)}
                    style={{
                      padding: "4px 9px",
                      fontSize: 11,
                      fontWeight: selected ? 600 : 500,
                      borderRadius: 6,
                      border: `1px solid ${selected ? "var(--sage)" : "var(--line)"}`,
                      background: selected ? "var(--sage-bg)" : "var(--card)",
                      color: selected ? "var(--sage)" : "var(--ink-soft)",
                      cursor: "pointer",
                    }}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="despensa-formgrid"
            style={{ display: "grid", gridTemplateColumns: "1fr 1.3fr", gap: 8 }}
          >
            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>
                Remitente o dominio (separado por comas)
              </div>
              <input
                placeholder="ej. coraasan, claro, pepin"
                value={remitente}
                onChange={(e) =>
                  onChangeRegla?.({
                    activo,
                    remitente: e.target.value,
                    palabrasClave,
                    usarMontoCorreo,
                  })
                }
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  fontSize: 12.5,
                  background: "var(--card)",
                }}
              />
            </div>
            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>
                Palabras de confirmación en asunto/cuerpo
              </div>
              <input
                placeholder="ej. pago recibido, comprobante, recibo"
                value={palabrasClave}
                onChange={(e) =>
                  onChangeRegla?.({
                    activo,
                    remitente,
                    palabrasClave: e.target.value,
                    usarMontoCorreo,
                  })
                }
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  fontSize: 12.5,
                  background: "var(--card)",
                }}
              />
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
                fontSize: 11.5,
                color: "var(--ink)",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={Boolean(usarMontoCorreo)}
                onChange={(e) =>
                  onChangeRegla?.({
                    activo,
                    remitente,
                    palabrasClave,
                    usarMontoCorreo: e.target.checked,
                  })
                }
                style={{ accentColor: "var(--sage)" }}
              />
              <span>Usar el monto real leído en el correo (si existe)</span>
            </label>

            <button
              type="button"
              disabled={probando}
              onClick={handleProbarRegla}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "5px 10px",
                borderRadius: 7,
                border: "1px solid var(--line)",
                background: "var(--card)",
                color: "var(--ink)",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: probando ? "not-allowed" : "pointer",
              }}
            >
              {probando ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <Search size={12} />
              )}
              {probando ? "Probando en Gmail…" : "Probar regla en Gmail"}
            </button>
          </div>

          {pruebaError && (
            <div
              style={{
                fontSize: 11.5,
                color: "var(--stamp)",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <AlertTriangle size={13} />
              <span>{pruebaError}</span>
            </div>
          )}

          {Array.isArray(pruebaResultados) && (
            <div
              style={{
                padding: "8px 10px",
                borderRadius: 8,
                background: "var(--card)",
                border: "1px solid var(--line-soft)",
                fontSize: 11.5,
              }}
            >
              {pruebaResultados.length === 0 ? (
                <span style={{ color: "var(--ink-soft)" }}>
                  No se encontraron correos que coincidan en los últimos 90 días. Revisa el remitente o usa palabras más generales.
                </span>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ color: "var(--sage)", fontWeight: 600, display: "flex", alignItems: "center", gap: 5 }}>
                    <CheckCircle2 size={13} />
                    Coincidencias recientes en tu Gmail ({pruebaResultados.length}):
                  </div>
                  {pruebaResultados.slice(0, 3).map((m) => (
                    <div
                      key={m.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        paddingTop: 4,
                        borderTop: "1px solid var(--line-soft)",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {m.subject}
                        </div>
                        <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                          {m.date} · {m.from}
                        </div>
                      </div>
                      {m.montoExtraido > 0 && (
                        <span className="despensa-mono" style={{ fontWeight: 600, color: "var(--sage)", whiteSpace: "nowrap" }}>
                          {formatMoney(m.montoExtraido)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
