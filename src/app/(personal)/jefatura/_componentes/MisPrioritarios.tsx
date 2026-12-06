"use client";

import { useState, useTransition } from "react";
import { clases, EnlaceTransicion, Icono } from "@/componentes/ui";
import { textoBasePendiente } from "@/lib/dominio/censo";
import {
  colaDe,
  corto,
  dondeEsta,
  estadoParaJefe,
  textoCerrado,
  type LecturaPrioritarios,
  type Prioritario,
} from "@/lib/dominio/prioritarios";
import {
  dirigirPrioritarioAccion,
  prepararPrioritarioAccion,
  quitarPrioridadAccion,
  reintentarPrioritarioAccion,
} from "../../_piso/acciones-prioritarios";
import type { ResidenteParaPedir } from "../../_piso/residentes-para-asignar";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";

/**
 * «Mis prioritarios» del tablero (celda de «Solo tú lo resuelves»; 0380): cada prioritario abierto
 * con su estado (sin ver · visto por N · sin tomar, destacado a los 15 min · lo tomó X hace N min ·
 * no se pudo y por qué) y sus acciones (dirigir, reintentar, quitar prioridad); debajo, los hechos
 * del día con cuánto tardaron y el acumulado del mes (mediana de minutos a resolverse).
 */
export function resumenMisPrioritarios(l: LecturaPrioritarios, ahora: string) {
  const activos = l.activos;
  const estados = activos.map((p) => estadoParaJefe(p, ahora, l.sinTomarMin));
  const sinTomar = estados.filter((e) => e.sinTomar).length;
  const noSePudo = activos.filter((p) => p.noSePudo).length;
  const hechos = (l.delDia ?? []).filter((c) => c.estado === "resuelto").length;
  return {
    hay: activos.length > 0 || (l.delDia ?? []).length > 0,
    titulo:
      activos.length === 0
        ? "Mis prioritarios · al corriente"
        : activos.length === 1
          ? "1 prioritario abierto"
          : `${activos.length} prioritarios abiertos`,
    detalle:
      [
        noSePudo ? `${noSePudo} no se pudo` : null,
        sinTomar ? `${sinTomar} sin tomar` : null,
        hechos ? `${hechos} ${hechos === 1 ? "hecho" : "hechos"} hoy` : null,
      ]
        .filter(Boolean)
        .join(" · ") || "en curso",
    atencion: noSePudo > 0 || sinTomar > 0,
  };
}

export function MisPrioritarios({
  lectura,
  ahora,
}: {
  lectura: LecturaPrioritarios;
  ahora: string;
}) {
  const cola = colaDe(lectura);
  const del = lectura.delDia ?? [];
  return (
    <div className="flex flex-col gap-1 px-3.5 pt-1 pb-2.5" data-mis-prioritarios="">
      {cola.length === 0 ? (
        <p className="text-[0.8125rem] text-texto-secundario">Ningún prioritario abierto.</p>
      ) : (
        <ol className="flex list-none flex-col pl-0">
          {cola.map((p, i) => (
            <RenglonJefe
              key={p.id}
              p={p}
              ahora={ahora}
              sinTomarMin={lectura.sinTomarMin}
              primero={i === 0}
            />
          ))}
        </ol>
      )}
      {del.length ? (
        <div className="mt-1.5 flex flex-col gap-0.5" data-prioritarios-del-dia="">
          <p className="text-[0.75rem] font-semibold text-texto-secundario">Hoy</p>
          {del.map((c) => (
            <p key={c.id} className="flex items-center gap-1.5 text-[0.8125rem] text-texto">
              <Icono
                nombre={c.estado === "resuelto" ? "cheque" : "cruz"}
                tamano={12}
                grosor={2.6}
                className={
                  c.estado === "resuelto"
                    ? "shrink-0 text-verde-texto"
                    : "shrink-0 text-texto-terciario"
                }
              />
              <span className="min-w-0 truncate">
                {textoBasePendiente(c)} · {dondeEsta(c)} ·{" "}
                <span className="text-texto-secundario">{textoCerrado(c)}</span>
              </span>
            </p>
          ))}
        </div>
      ) : null}
      {lectura.mes?.n ? (
        <p className="mt-1 text-[0.75rem] text-texto-secundario" data-prioritarios-mes="">
          Últimos 30 días: {lectura.mes.n} {lectura.mes.n === 1 ? "resuelto" : "resueltos"}
          {lectura.mes.medianaMin !== null
            ? ` · mediana ${lectura.mes.medianaMin} min de marcado a hecho`
            : ""}
        </p>
      ) : null}
    </div>
  );
}

function RenglonJefe({
  p,
  ahora,
  sinTomarMin,
  primero,
}: {
  p: Prioritario;
  ahora: string;
  sinTomarMin: number;
  primero: boolean;
}) {
  const e = estadoParaJefe(p, ahora, sinTomarMin);
  const [ocupado, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [dirigiendo, setDirigiendo] = useState<ResidenteParaPedir[] | null>(null);
  const hacer = (f: () => Promise<{ ok: boolean; error?: string }>) =>
    iniciar(async () => {
      setError(null);
      const r = await f().catch(siFallaLaAccion(() => ({ ok: false, error: "No hubo conexión." })));
      if (!r.ok) setError(r.error ?? "No se pudo.");
      else setDirigiendo(null);
    });
  const accion =
    "boton-resorte inline-flex h-8 items-center rounded-full bg-relleno px-3 text-[0.78125rem] font-semibold text-acento disabled:opacity-50";
  return (
    <li
      data-prioritario-jefe={p.pendienteId}
      data-estado-jefe={
        p.noSePudo ? "no-se-pudo" : p.loTiene ? "tomado" : e.sinTomar ? "sin-tomar" : "abierto"
      }
      className={clases(
        "flex flex-col gap-1.5 py-2",
        !primero && "shadow-[inset_0_0.5px_0_var(--color-separador)]",
      )}
    >
      <EnlaceTransicion
        href={`/censo?paciente=${p.estanciaId}&pendiente=${p.pendienteId}`}
        transicion="avanzar"
        className="flex min-w-0 flex-col"
      >
        <span className="truncate text-[0.875rem] font-semibold text-texto">
          {textoBasePendiente(p)} · {dondeEsta(p)}
        </span>
        <span
          className={clases(
            "text-[0.8125rem]",
            e.tono === "rojo"
              ? "font-semibold text-rojo-texto"
              : e.tono === "naranja"
                ? "font-semibold text-naranja-texto"
                : "text-texto-secundario",
          )}
        >
          {e.texto}
          {p.para && !p.noSePudo && !p.loTiene ? ` · para ${corto(p.para)}` : ""}
        </span>
        {p.vistos && p.vistos.sinVer.length && !p.loTiene && !p.noSePudo ? (
          <span className="truncate text-[0.75rem] text-texto-terciario">
            Sin ver: {p.vistos.sinVer.slice(0, 4).join(", ")}
            {p.vistos.sinVer.length > 4 ? ` y ${p.vistos.sinVer.length - 4} más` : ""}
          </span>
        ) : null}
      </EnlaceTransicion>
      <div className="flex flex-wrap items-center gap-1.5">
        {p.noSePudo ? (
          <button
            type="button"
            className={accion}
            disabled={ocupado}
            data-reintentar=""
            onClick={() => hacer(() => reintentarPrioritarioAccion(p.id))}
          >
            Reintentar
          </button>
        ) : null}
        <button
          type="button"
          className={accion}
          disabled={ocupado}
          data-dirigir=""
          aria-expanded={dirigiendo !== null}
          onClick={() =>
            dirigiendo
              ? setDirigiendo(null)
              : iniciar(async () => {
                  const r = await prepararPrioritarioAccion().catch(siFallaLaAccion(() => null));
                  if (r?.ok) setDirigiendo(r.valor.residentes);
                  else setError(r && !r.ok ? r.error : "No hubo conexión.");
                })
          }
        >
          {p.noSePudo ? "Reasignar" : "Dirigir"}
        </button>
        <button
          type="button"
          className={accion}
          disabled={ocupado}
          data-quitar-prioridad={p.id}
          onClick={() => hacer(() => quitarPrioridadAccion(p.id))}
        >
          Quitar prioridad
        </button>
      </div>
      {dirigiendo ? (
        <div role="radiogroup" aria-label="Dirigir a" className="flex flex-wrap gap-1.5">
          <button
            type="button"
            role="radio"
            aria-checked={!p.para}
            className={clases(accion, !p.para && "bg-acento-suave")}
            onClick={() => hacer(() => dirigirPrioritarioAccion(p.id, null))}
          >
            A quien lo tome
          </button>
          {dirigiendo.map((r) => (
            <button
              key={r.id}
              type="button"
              role="radio"
              aria-checked={p.para?.id === r.id}
              className={clases(accion, p.para?.id === r.id && "bg-acento-suave")}
              title={[r.nombre, r.guardia ? `Guardia ${r.guardia}` : null]
                .filter(Boolean)
                .join(" · ")}
              onClick={() => hacer(() => dirigirPrioritarioAccion(p.id, r.id))}
            >
              {corto(r)}
              {r.deGuardia ? " · de guardia" : ""}
            </button>
          ))}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-[0.75rem] text-rojo-texto">
          {error}
        </p>
      ) : null}
    </li>
  );
}
