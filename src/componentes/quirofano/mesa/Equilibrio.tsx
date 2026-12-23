"use client";

import { useState } from "react";
import { Icono } from "@/componentes/ui";
import { libresEnLaMesa, ocupadosEnLaMesa } from "@/lib/dominio/quirofano/mesa/contadores";
import { equilibrio, ordenarEquilibrio } from "@/lib/dominio/quirofano/mesa/equilibrio";
import type { ItemCola, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { ChipServicio } from "./ChipServicio";
import { useMesa } from "./contexto";
import { estiloServicio } from "./Espacio";
import { PREF_EQUILIBRIO, usePreferencia } from "./preferencias";
import { plural } from "./util";

/** Cuántas cirugías hay en la cola de cada servicio. */
export function colasPorServicio(cola: ItemCola[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of cola) out[i.servicioHospitalId] = (out[i.servicioHospitalId] ?? 0) + 1;
  return out;
}

export function totalesSemana(lectura: LecturaMesa) {
  const n = lectura.reglas.espaciosPorTurno;
  let ocupados = 0;
  let libres = 0;
  for (const t of lectura.turnos) {
    ocupados += ocupadosEnLaMesa(t, n);
    libres += libresEnLaMesa(t, n);
  }
  return { ocupados, libres };
}

/**
 * Tabla «Equilibrio de cirugías» (paso 2 y vista Todos): por servicio, su parte de los espacios de
 * la semana frente a su parte de las pendientes. Informativa: sin topes ni cuotas. Tocar un servicio
 * lo resalta en la mesa.
 */
export function Equilibrio({
  alTocar,
  compacto = false,
  plegable = false,
  abiertoInicial,
}: {
  alTocar?(servicioHospitalId: string): void;
  /** En el panel del paso 2: renglones bajos y la leyenda en una línea. */
  compacto?: boolean;
  /** En el panel: un renglón con el resumen; la tabla al desplegarlo (se recuerda). */
  plegable?: boolean;
  /** Paso 2 de la junta: abre desplegado. */
  abiertoInicial?: boolean;
}) {
  const m = useMesa();
  const [pref, ponerPref] = usePreferencia(PREF_EQUILIBRIO);
  const [propio, setPropio] = useState<boolean | null>(abiertoInicial ?? null);
  const [orden, setOrden] = useState<"espacios" | "pendientes">("espacios");
  const abierto = !plegable || (propio ?? pref === "1");
  if (plegable && !abierto)
    return (
      <EquilibrioPlegado
        alAbrir={() => {
          setPropio(true);
          ponerPref("1");
        }}
      />
    );
  const filas = ordenarEquilibrio(equilibrio(m.lectura, colasPorServicio(m.cola)), orden);
  const { ocupados, libres } = totalesSemana(m.lectura);
  const max = Math.max(1, ...filas.map((f) => Math.max(f.pctEspacios, f.pctPendientes)));
  return (
    <section
      className="mesa-equi"
      data-compacto={compacto || plegable || undefined}
      data-mesa-equi-plegable={plegable || undefined}
      aria-label="Equilibrio de cirugías"
    >
      <div className="mesa-equi-h">
        {plegable ? (
          <button
            type="button"
            className="mesa-equi-pl"
            aria-expanded
            onClick={() => {
              setPropio(false);
              ponerPref("0");
            }}
          >
            <b>Equilibrio</b>
            <Icono nombre="chevron-arriba" tamano={15} />
          </button>
        ) : (
          <b>Equilibrio de cirugías</b>
        )}
        <div className="mesa-seg" role="group" aria-label="Ordenar">
          <button
            type="button"
            aria-pressed={orden === "espacios"}
            onClick={() => setOrden("espacios")}
          >
            % espacios
          </button>
          <button
            type="button"
            aria-pressed={orden === "pendientes"}
            onClick={() => setOrden("pendientes")}
          >
            Pendientes
          </button>
        </div>
      </div>
      <div className="mesa-equi-ley" aria-hidden="true">
        <span>
          <i data-k="1" />% de los espacios
        </span>
        <span>
          <i data-k="2" />% de las pendientes
        </span>
      </div>
      {filas.length === 0 ? (
        <p className="mesa-calma">Aún no hay nada apartado ni en cola.</p>
      ) : null}
      {filas.map((f) => {
        const s = m.servicios.get(f.servicioHospitalId);
        if (!s) return null;
        const pista = `${s.nombre}: ${f.espacios} ${plural(f.espacios, "espacio", "espacios")} (${Math.round(f.pctEspacios)} % de la semana) · ${f.pendientes} ${plural(f.pendientes, "pendiente", "pendientes")} (${Math.round(f.pctPendientes)} % del total)`;
        return (
          <button
            key={f.servicioHospitalId}
            type="button"
            className="mesa-equi-f"
            aria-pressed={m.resaltar === f.servicioHospitalId}
            onClick={() => alTocar?.(f.servicioHospitalId)}
            aria-label={`${pista}. Tocar para resaltarlo`}
            data-mesa-pista={pista}
          >
            <ChipServicio servicio={s} tamano="semana" />
            <span className="mesa-equi-b" style={estiloServicio(s)}>
              <span data-b="1">
                <i style={{ width: `${(f.pctEspacios / max) * 100}%` }} />
                <b>{Math.round(f.pctEspacios)} %</b>
              </span>
              <span data-b="2">
                <i style={{ width: `${(f.pctPendientes / max) * 100}%` }} />
                <b>{Math.round(f.pctPendientes)} %</b>
              </span>
            </span>
            <span className="mesa-equi-n">
              <b>{f.espacios}</b>
              <small>esp.</small>
              <b>{f.pendientes}</b>
              <small>pend.</small>
            </span>
          </button>
        );
      })}
      <div className="mesa-equi-pie">
        <span>
          Ocupados <b>{ocupados}</b> de {ocupados + libres}
        </span>
        <span>
          <b data-verde>{libres}</b> {plural(libres, "libre", "libres")}
        </span>
      </div>
    </section>
  );
}

/** El Equilibrio plegado: un renglón con el resumen de la semana. */
function EquilibrioPlegado({ alAbrir }: { alAbrir(): void }) {
  const m = useMesa();
  const { ocupados, libres } = totalesSemana(m.lectura);
  return (
    <section
      className="mesa-equi"
      data-plegado
      data-mesa-equi-plegable
      aria-label="Equilibrio de cirugías"
    >
      <button type="button" className="mesa-equi-pl" aria-expanded={false} onClick={alAbrir}>
        <b>Equilibrio</b>
        <span>
          {ocupados} de {ocupados + libres} ocupados
        </span>
        <Icono nombre="chevron-abajo" tamano={15} />
      </button>
    </section>
  );
}
