import React, { useMemo } from "react";
import { Award, ChevronRight, Coins, Plus } from "lucide-react";
import {
  construirResumenLealtad,
  describirReglaLealtad,
  formatearSaldoLealtad,
} from "../lib/programasLealtad";
import MiniTarjetaLogoBadge from "./MiniTarjetaLogoBadge.jsx";

function formatMoneyRD(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "RD$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function InicioPuntosLealtadCard({
  programasLealtad = [],
  entidades = [],
  tarjetas = [],
  membresias = [],
  onNavigate,
}) {
  const items = useMemo(
    () =>
      construirResumenLealtad({
        programasLealtad,
        entidades,
        tarjetas,
        membresias,
      }).filter((it) => it.activo || it.saldo > 0),
    [programasLealtad, entidades, tarjetas, membresias]
  );

  const totalEquivalenciaRD = useMemo(
    () => items.reduce((s, it) => s + (Number(it.equivalenciaRD) || 0), 0),
    [items]
  );

  return (
    <section
      className="despensa-perfil-card despensa-inicio-lealtad-card"
      aria-label="Puntos y millas de programas de lealtad"
    >
      <div className="despensa-inicio-lealtad-head">
        <div className="despensa-inicio-lealtad-title-wrap">
          <div className="despensa-tab-font despensa-perfil-kpi-title">
            Programas de lealtad
          </div>
          <div className="despensa-perfil-kpi-sub">
            {items.length > 0
              ? totalEquivalenciaRD > 0
                ? `${items.length} ${items.length === 1 ? "programa activo" : "programas activos"} · Valor estimado ${formatMoneyRD(totalEquivalenciaRD)}`
                : `${items.length} ${items.length === 1 ? "programa activo" : "programas activos"}`
              : "Puntos y millas acumulados automáticamente al pagar"}
          </div>
        </div>
        {onNavigate && (
          <button
            type="button"
            className="despensa-inicio-lealtad-action"
            onClick={() => onNavigate("lealtad")}
          >
            {items.length > 0 ? (
              <>
                <span>Gestionar</span>
                <ChevronRight size={14} />
              </>
            ) : (
              <>
                <Plus size={14} />
                <span>Agregar</span>
              </>
            )}
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="despensa-inicio-lealtad-empty">
          <Coins size={18} style={{ color: "var(--amber)", flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
              Aún no tienes programas de lealtad configurados
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 2 }}>
              Asocia planes como Millas Popular o Club Bravísimo a tus tarjetas o entidades para acumular puntos al pagar.
            </div>
          </div>
          {onNavigate && (
            <button
              type="button"
              className="despensa-perfil-kpi-empty-btn"
              onClick={() => onNavigate("lealtad")}
            >
              <span>Configurar</span>
              <ChevronRight size={14} />
            </button>
          )}
        </div>
      ) : (
        <div className="despensa-inicio-lealtad-grid">
          {items.map((item) => {
            const subtextoPartes = [
              item.entidad?.name || item.entidadName,
              item.tarjeta
                ? item.tarjeta.ultimos4
                  ? `•••• ${item.tarjeta.ultimos4}`
                  : item.tarjeta.nombre
                : item.esGratis
                  ? "Membresía gratis"
                  : item.membresia?.nombre || item.membresiaNombre || null,
            ].filter(Boolean);

            const IconPuntos = item.unidad === "millas" ? Award : Coins;

            return (
              <button
                key={item.id}
                type="button"
                className="despensa-inicio-lealtad-tile"
                onClick={() => onNavigate && onNavigate("lealtad")}
                title={`${item.nombre} · ${describirReglaLealtad(item)}`}
              >
                <div className="despensa-inicio-lealtad-tile-visual">
                  <MiniTarjetaLogoBadge
                    programa={item}
                    tarjeta={item.tarjeta}
                    entidad={item.entidad}
                    entidades={entidades}
                    width={112}
                  />
                </div>

                <div className="despensa-inicio-lealtad-tile-info">
                  <div className="despensa-inicio-lealtad-name">{item.nombre}</div>
                  <div className="despensa-inicio-lealtad-meta">
                    {subtextoPartes.join(" · ")}
                  </div>
                </div>

                <div className="despensa-inicio-lealtad-tile-points">
                  <div className="despensa-inicio-lealtad-pts-row">
                    <IconPuntos size={15} className="despensa-inicio-lealtad-pts-icon" aria-hidden="true" />
                    <span className="despensa-mono despensa-inicio-lealtad-pts">
                      {formatearSaldoLealtad(item.saldo, item.unidad)}
                    </span>
                  </div>
                  {item.equivalenciaRD > 0 && item.unidad !== "cashback" && (
                    <div className="despensa-mono despensa-inicio-lealtad-eq">
                      ≈ {formatMoneyRD(item.equivalenciaRD)}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
