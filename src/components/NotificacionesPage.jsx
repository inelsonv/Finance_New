import React, { useEffect, useState } from "react";
import { MessageCircle, Check, MoreHorizontal, Pill, Plus, Wallet } from "lucide-react";
import {
  useNotificaciones,
  tiempoRelativoNotificacion,
  NOTIF_LEIDAS_EVENT,
  NOTIF_ABIERTAS_EVENT,
  firmaNotificacion,
  leerNotifLeidas,
  leerNotifAbiertas,
  marcarNotifComoAbierta,
  alternarNotifAbierta,
  marcarTodasNotifComoLeidas,
  marcarTodasNotifComoAbiertas,
} from "./NotificationBell.jsx";
import { formatWhatsappUrl, construirMensajePedidoFarmacia } from "../lib/inventario";
import { obtenerAgenteDeNotificacion, obtenerBadgeDeNotificacion } from "../lib/agentesConfig";
import EmpleadoAvatar from "./EmpleadoAvatar.jsx";
import ModalPresupuestarServicio from "./ModalPresupuestarServicio.jsx";
import ModalAprobarPedidoFarmacia from "./ModalAprobarPedidoFarmacia.jsx";
import ModalReportarIngresoQuincena from "./ModalReportarIngresoQuincena.jsx";

function Fila({ n, yaAbierta, nowMs, onOpen, onToggleAbierta, onWhatsapp, onPresupuestar, onAprobarPedido, onReportarIngreso, onOpenAgentProfile }) {
  const agente = obtenerAgenteDeNotificacion(n);
  const badge = obtenerBadgeDeNotificacion(n);
  const rowBg = yaAbierta ? "transparent" : "var(--notif-unread-bg)";

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === "Enter" && onOpen()}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 11,
        width: "100%",
        minHeight: 88,
        padding: "10px 14px 10px 16px",
        background: rowBg,
        border: "none",
        borderBottom: "1px solid var(--line-soft)",
        cursor: "pointer",
        textAlign: "left",
        transition: "background-color 150ms ease",
      }}
    >
      <EmpleadoAvatar
        agente={agente}
        size={56}
        interactive
        badge={{
          Icon: badge.Icon,
          bgColor: badge.bgColor,
          borderColor: yaAbierta ? "var(--paper)" : "var(--notif-unread-bg)",
        }}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 13.5,
            fontWeight: yaAbierta ? 600 : 700,
            color: "var(--ink)",
            lineHeight: 1.28,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {n.titulo}
        </div>
        {n.subtitulo && (
          <div
            style={{
              fontSize: 12.2,
              lineHeight: 1.32,
              marginTop: 2,
              color: n.noPresupuestado ? "var(--amber)" : "var(--ink-soft)",
              fontWeight: n.noPresupuestado ? 600 : 400,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {n.subtitulo}
          </div>
        )}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 6,
            marginTop: 4,
          }}
        >
          <span
            style={{
              fontSize: 12,
              fontWeight: yaAbierta ? 400 : 600,
              color: yaAbierta ? "var(--ink-soft)" : "var(--blue)",
            }}
          >
            {tiempoRelativoNotificacion(n.timestampMs, nowMs)}
          </span>
          <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>
            ·{" "}
            {onOpenAgentProfile ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenAgentProfile(agente.id);
                }}
                style={{
                  border: "none",
                  background: "transparent",
                  padding: 0,
                  color: agente.colorAcento,
                  fontWeight: 600,
                  fontSize: "inherit",
                  cursor: "pointer",
                }}
                title={`Ver perfil de ${agente.nombreCorto}`}
              >
                {agente.nombreCorto}
              </button>
            ) : (
              <span style={{ color: agente.colorAcento, fontWeight: 500 }}>{agente.nombreCorto}</span>
            )}
          </span>
          {n.esReportarIngresoQuincena && n.reporteIngresoData && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onReportarIngreso?.(n.reporteIngresoData);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "2px 8px",
                fontSize: 11,
                fontWeight: 700,
                background: "var(--sage)",
                color: "#fff",
                border: "none",
                borderRadius: 6,
                cursor: "pointer",
              }}
              title="Reportar ingreso neto definitivo para el presupuesto"
            >
              <Wallet size={11} /> Reportar ingreso
            </button>
          )}
          {n.noPresupuestado && n.contrato && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onPresupuestar?.(n.contrato);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "2px 8px",
                fontSize: 11,
                fontWeight: 600,
                background: "var(--amber-bg)",
                color: "var(--amber)",
                border: "1px solid var(--amber)",
                borderRadius: 6,
                cursor: "pointer",
              }}
              title="Definir monto estimado para este servicio en el presupuesto"
            >
              <Plus size={11} /> Presupuestar
            </button>
          )}
          {n.aprobarPedido && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onAprobarPedido?.(n.aprobarPedido);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "2px 8px",
                fontSize: 11,
                fontWeight: 700,
                background: "var(--sage)",
                color: "#fff",
                border: "none",
                borderRadius: 6,
                cursor: "pointer",
              }}
              title="Aprobar pedido y generar compra prorateada en 4 quincenas (nómina)"
            >
              <Check size={11} /> Aprobar pedido
            </button>
          )}
          {n.whatsapp && (
            <button
              onClick={(e) => onWhatsapp(n, e)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "2px 8px",
                fontSize: 11,
                fontWeight: 500,
                background: "var(--sage)",
                color: "#fff",
                border: "none",
                borderRadius: 6,
                cursor: "pointer",
              }}
            >
              {n.whatsapp.esFarmacia ? <Pill size={11} /> : <MessageCircle size={11} />}
              WhatsApp
            </button>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleAbierta?.();
        }}
        title={yaAbierta ? "Marcar como no leída" : "Marcar como leída"}
        aria-label={yaAbierta ? "Marcar como no leída" : "Marcar como leída"}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 22,
          height: 22,
          flexShrink: 0,
          background: "transparent",
          border: "none",
          color: "var(--ink-soft)",
          cursor: "pointer",
          padding: 0,
        }}
      >
        <MoreHorizontal size={16} />
      </button>
    </div>
  );
}

export default function NotificacionesPage({
  prestamos,
  tarjetas,
  membresias,
  contratos,
  movimientos,
  products,
  entidades,
  fuentesIngreso,
  eventos,
  presupuesto,
  presupuestoYear,
  seguros,
  onNavigate,
  categoriasGasto,
  ingresosPuntuales,
  ingresosReportados = [],
  ajustesPresupuesto,
  sugerenciasInversion,
  diasCobro,
  habitosPenalizaciones,
  versiculoHoy,
  habitos,
  habitosRegistro,
  estrategiaDeudas,
  tipoCambio,
  isOwner = false,
  checklistTodos,
  saludControles = [],
  comprasProrateadas = [],
  renovaciones = [],
  liquidezTarjetaConfig = null,
  planCombustible = null,
  onOpenAgentProfile,
}) {
  const [contratoParaPresupuestar, setContratoParaPresupuestar] = useState(null);
  const [pedidoAprobar, setPedidoAprobar] = useState(null);
  const [reporteIngresoModal, setReporteIngresoModal] = useState(null);
  const [leidas, setLeidas] = useState(() => leerNotifLeidas());
  const [abiertas, setAbiertas] = useState(() => leerNotifAbiertas());
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);

  const notificaciones = useNotificaciones({
    prestamos,
    tarjetas,
    membresias,
    contratos,
    movimientos,
    products,
    entidades,
    eventos,
    fuentesIngreso,
    presupuesto,
    presupuestoYear,
    seguros,
    categoriasGasto,
    ingresosPuntuales,
    ingresosReportados,
    ajustesPresupuesto,
    sugerenciasInversion,
    diasCobro,
    habitosPenalizaciones,
    versiculoHoy,
    habitos,
    habitosRegistro,
    estrategiaDeudas,
    tipoCambio,
    isOwner,
    checklistTodos,
    saludControles,
    renovaciones,
    liquidezTarjetaConfig,
    planCombustible,
  });

  useEffect(() => {
    const syncLeidas = () => setLeidas(leerNotifLeidas());
    const syncAbiertas = () => setAbiertas(leerNotifAbiertas());
    window.addEventListener(NOTIF_LEIDAS_EVENT, syncLeidas);
    window.addEventListener(NOTIF_ABIERTAS_EVENT, syncAbiertas);
    window.addEventListener("storage", syncLeidas);
    window.addEventListener("storage", syncAbiertas);
    return () => {
      window.removeEventListener(NOTIF_LEIDAS_EVENT, syncLeidas);
      window.removeEventListener(NOTIF_ABIERTAS_EVENT, syncAbiertas);
      window.removeEventListener("storage", syncLeidas);
      window.removeEventListener("storage", syncAbiertas);
    };
  }, []);

  // Limpia el contador rojo de la campana al abrir la bandeja,
  // pero conserva el fondo resaltado en cada notificación a la que aún no has entrado.
  useEffect(() => {
    if (notificaciones.length === 0) return;
    const haySinVerEnCampana = notificaciones.some((n) => !leidas.has(firmaNotificacion(n)));
    if (haySinVerEnCampana) {
      const actualizadas = marcarTodasNotifComoLeidas(notificaciones);
      setLeidas(actualizadas);
    }
  }, [notificaciones, leidas]);

  const codigoEmpleado = (fuentesIngreso || []).find((f) => f.estado === "Activo" && f.codigoEmpleado)?.codigoEmpleado || "";
  const firma = firmaNotificacion;
  const cantidadSinAbrir = notificaciones.filter((n) => !abiertas.has(firma(n))).length;

  const marcarTodasLeidas = () => {
    const { leidas: nextLeidas, abiertas: nextAbiertas } = marcarTodasNotifComoAbiertas(notificaciones);
    setLeidas(nextLeidas);
    setAbiertas(nextAbiertas);
  };

  const pedirPorWhatsapp = (n, e) => {
    e.stopPropagation();
    const nextAbiertas = marcarNotifComoAbierta(n);
    setAbiertas(nextAbiertas);
    if (!n.whatsapp?.telefono) return;
    const msg = n.whatsapp.esFarmacia
      ? construirMensajePedidoFarmacia(
          { name: n.whatsapp.producto, cantidadPedidoAuto: n.whatsapp.cantidad },
          { name: n.whatsapp.entidadNombre },
          { cantidad: n.whatsapp.cantidad, codigoEmpleado }
        )
      : (() => {
          const partes = [`Hola, quisiera pedir: ${n.whatsapp.producto}.`];
          if (codigoEmpleado) partes.push(`Código de empleado: ${codigoEmpleado}.`);
          return partes.join(" ");
        })();

    window.open(formatWhatsappUrl(n.whatsapp.telefono, msg), "_blank");
  };

  const abrir = (n) => {
    const nextAbiertas = marcarNotifComoAbierta(n);
    setAbiertas(nextAbiertas);
    if (n.esReportarIngresoQuincena && n.reporteIngresoData) {
      setReporteIngresoModal(n.reporteIngresoData);
      return;
    }
    onNavigate(n.tab, n.periodoObjetivo, n.productId);
  };

  const toggleAbierta = (n) => {
    const nextAbiertas = alternarNotifAbierta(n);
    setAbiertas(nextAbiertas);
  };

  return (
    <div>
      {notificaciones.length > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 8,
            padding: "0 2px",
          }}
        >
          <div className="despensa-tab-font" style={{ fontSize: 16, fontWeight: 700 }}>
            Recientes
          </div>
          {cantidadSinAbrir > 0 && (
            <button
              onClick={marcarTodasLeidas}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                padding: "5px 8px",
                fontSize: 12,
                fontWeight: 600,
                background: "transparent",
                color: "var(--blue)",
                border: "none",
                cursor: "pointer",
              }}
            >
              <Check size={13} /> Marcar todas como leídas
            </button>
          )}
        </div>
      )}

      {notificaciones.length === 0 ? (
        <div style={{ textAlign: "center", padding: "3rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
          No tienes alertas próximas por ahora.
        </div>
      ) : (
        <div className="despensa-notif-list">
          {notificaciones.map((n) => (
            <Fila
              key={n.id}
              n={n}
              yaAbierta={abiertas.has(firma(n))}
              nowMs={nowMs}
              onOpen={() => abrir(n)}
              onToggleAbierta={() => toggleAbierta(n)}
              onWhatsapp={pedirPorWhatsapp}
              onPresupuestar={(contrato) => {
                setAbiertas(marcarNotifComoAbierta(n));
                setContratoParaPresupuestar(contrato);
              }}
              onAprobarPedido={(pedido) => {
                setAbiertas(marcarNotifComoAbierta(n));
                setPedidoAprobar(pedido);
              }}
              onReportarIngreso={(data) => {
                setAbiertas(marcarNotifComoAbierta(n));
                setReporteIngresoModal(data);
              }}
              onOpenAgentProfile={onOpenAgentProfile}
            />
          ))}
        </div>
      )}

      {contratoParaPresupuestar && (
        <ModalPresupuestarServicio
          isOpen={!!contratoParaPresupuestar}
          onClose={() => setContratoParaPresupuestar(null)}
          contrato={contratoParaPresupuestar}
          year={presupuestoYear}
        />
      )}
      {pedidoAprobar && (
        <ModalAprobarPedidoFarmacia
          producto={pedidoAprobar.producto}
          entidadNombre={pedidoAprobar.entidadNombre}
          categoriasGasto={categoriasGasto}
          comprasProrateadas={comprasProrateadas}
          onClose={() => setPedidoAprobar(null)}
        />
      )}
      {reporteIngresoModal && (
        <ModalReportarIngresoQuincena
          isOpen={!!reporteIngresoModal}
          onClose={() => setReporteIngresoModal(null)}
          periodo={reporteIngresoModal.periodo}
          fechaCobro={reporteIngresoModal.fechaCobro}
          montoEstimado={reporteIngresoModal.montoEstimado}
          reporteExistente={(ingresosReportados || []).find(
            (r) => r && r.periodoKey === reporteIngresoModal.periodoKey
          )}
        />
      )}
    </div>
  );
}
