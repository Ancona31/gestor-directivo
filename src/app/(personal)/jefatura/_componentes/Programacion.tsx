import type { ReactNode } from "react";
import { clases, EnlaceTransicion, Icono } from "@/componentes/ui";
import {
  duracionCorta,
  haceCuanto,
  type Programacion,
  type RenglonProgramacion,
} from "@/lib/dominio/censo";
import { CLASE_TEXTO_CAMA_AJENA } from "../../_piso/piezas";
import { plural } from "../../_piso/formato";
import { Ir, Mosaico, TarjetaTablero } from "./piezas-tablero";

/**
 * Programación en el tablero del jefe (respuesta de Ángel del 30 nov y agregado del dueño): una
 * tarjeta con dos secciones, "Listos para programar" (a quién ya se puede programar) y
 * "Programación condicionada" (lo que le falta, quién lo pidió, desde cuándo y su nacimiento).
 * Cada renglón abre la ficha en ese pendiente. Sobria: ocupación y graves siguen siendo el
 * protagonista; el tono de atención (naranja) solo cuando un faltante pasa del umbral de
 * pendientes antiguos. Sin animación ni insignias.
 *
 * Enganche del bloque de Quirófano: `r.ruta` (rutaProgramar en el dominio). Hoy lleva a la ficha;
 * cuando exista el bloque, el renglón listo abrirá la solicitud de quirófano.
 */

const RUTA_POR_PROGRAMAR = "/hoy";
/** Renglones por sección en la tarjeta; el resto se cuenta y se ve en Hoy en el piso. */
const CUANTOS = 5;

export const textoListos = (n: number) => plural(n, "listo", "listos");
export const textoCondicionados = (n: number) => plural(n, "condicionado", "condicionados");

function Cama({ r }: { r: RenglonProgramacion }) {
  return (
    <span
      className={clases(
        "w-11 shrink-0 pt-px text-[0.8125rem] tabular-nums",
        r.camaAjena ? `font-semibold ${CLASE_TEXTO_CAMA_AJENA}` : "text-texto-secundario",
      )}
    >
      {r.cama ?? "—"}
    </span>
  );
}

const CLASE_RENGLON =
  "flex min-h-11 w-full items-start gap-2.5 px-3.5 py-[6px] text-[0.875rem] text-texto active:bg-relleno [@media(hover:hover)]:hover:bg-relleno-suave";

/** Renglón listo: cama, paciente, diagnóstico; a la derecha desde cuándo está listo. */
export function RenglonListo({ r, ahora }: { r: RenglonProgramacion; ahora: string }) {
  return (
    <li className="renglon-tablero relative [--sangria:14px]" data-listo-programar={r.pendienteId}>
      <EnlaceTransicion
        href={r.ruta}
        transicion="avanzar"
        aria-label={`${r.cama ? `Cama ${r.cama}` : "Sin cama"}, ${r.nombre}, ${r.diagnostico}. Listo para programar desde hace ${duracionCorta(r.desde, ahora)}.`}
        className={CLASE_RENGLON}
      >
        <Cama r={r} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{r.nombre}</span>
          <small className="block truncate text-[0.75rem] text-texto-secundario">
            {r.diagnostico}
          </small>
        </span>
        <span className="shrink-0 pt-px text-right text-[0.8125rem] whitespace-nowrap text-texto-secundario tabular-nums">
          {haceCuanto(r.desde, ahora).replace(/^hace /, "desde hace ")}
        </span>
      </EnlaceTransicion>
    </li>
  );
}

/**
 * Renglón condicionado: cama, paciente, diagnóstico; abajo qué le falta y quién lo pidió; a la
 * derecha desde cuándo está condicionado y, debajo, desde cuándo nació el "Programar".
 */
export function RenglonCondicionado({ r, ahora }: { r: RenglonProgramacion; ahora: string }) {
  const alerta = r.faltanteEnAlerta;
  return (
    <li
      className="renglon-tablero relative [--sangria:14px]"
      data-condicionado-programar={r.pendienteId}
    >
      <EnlaceTransicion
        href={r.ruta}
        transicion="avanzar"
        aria-label={`${r.cama ? `Cama ${r.cama}` : "Sin cama"}, ${r.nombre}, ${r.diagnostico}. Condicionado desde hace ${duracionCorta(r.desde, ahora)}: falta ${r.falta}${r.pidio ? `, lo pidió ${r.pidio}` : ""}. Por programar desde hace ${duracionCorta(r.nacioEn, ahora)}${alerta ? ". Un faltante pasa del umbral" : ""}.`}
        className={CLASE_RENGLON}
      >
        <Cama r={r} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{r.nombre}</span>
          <small className="block truncate text-[0.75rem] text-texto-secundario">
            {r.diagnostico}
          </small>
          <small className="mt-0.5 line-clamp-2 text-[0.75rem] text-texto">
            Falta: {r.falta}
            {r.pidio ? <span className="text-texto-secundario"> · pidió {r.pidio}</span> : null}
          </small>
        </span>
        <span className="flex shrink-0 flex-col items-end pt-px text-right tabular-nums">
          <span
            data-alerta={alerta ? "" : undefined}
            className={clases(
              "text-[0.8125rem] whitespace-nowrap",
              alerta ? "font-bold text-naranja-texto" : "text-texto-secundario",
            )}
          >
            {haceCuanto(r.desde, ahora)}
          </span>
          <small className="text-[0.71875rem] whitespace-nowrap text-texto-secundario">
            nació {haceCuanto(r.nacioEn, ahora)}
          </small>
        </span>
      </EnlaceTransicion>
    </li>
  );
}

function Seccion({
  titulo,
  cifra,
  children,
  vacio,
  resto,
  id,
}: {
  titulo: string;
  cifra: string;
  children: ReactNode;
  vacio: string | null;
  resto: number;
  id: string;
}) {
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col">
      <h3
        id={id}
        className="flex items-baseline justify-between gap-2 px-3.5 pt-1 pb-1 text-[0.78125rem] font-semibold text-texto-secundario"
      >
        {titulo}
        <span className="tabular-nums">{cifra}</span>
      </h3>
      {vacio ? (
        <p className="px-3.5 pb-2 text-[0.8125rem] text-texto-secundario">{vacio}</p>
      ) : (
        <ul role="list" className="list-none pl-0">
          {children}
        </ul>
      )}
      {resto > 0 ? (
        <p className="px-3.5 pt-0.5 pb-1 text-[0.75rem] text-texto-secundario">
          y {resto} más en Por programar
        </p>
      ) : null}
    </div>
  );
}

/** Tarjeta del tablero (escritorio). */
export function TarjetaProgramacion({ programacion: p }: { programacion: Programacion }) {
  return (
    <TarjetaTablero
      titulo="Programación"
      etiqueta="Programación"
      ir={
        <Ir href={RUTA_POR_PROGRAMAR} etiqueta="Por programar en Hoy en el piso">
          Piso
        </Ir>
      }
    >
      <div className="flex flex-col gap-1.5" data-tarjeta="programacion">
        <Seccion
          id="programacion-listos"
          titulo="Listos para programar"
          cifra={String(p.listos.length)}
          vacio={p.listos.length ? null : "Nadie listo por ahora."}
          resto={Math.max(0, p.listos.length - CUANTOS)}
        >
          {p.listos.slice(0, CUANTOS).map((r) => (
            <RenglonListo key={r.pendienteId} r={r} ahora={p.generadoEn} />
          ))}
        </Seccion>
        <div className="shadow-[inset_0_0.5px_0_var(--color-separador)]">
          <Seccion
            id="programacion-condicionada"
            titulo="Programación condicionada"
            cifra={textoCondicionados(p.condicionados.length)}
            vacio={p.condicionados.length ? null : "Ninguna programación condicionada."}
            resto={Math.max(0, p.condicionados.length - CUANTOS)}
          >
            {p.condicionados.slice(0, CUANTOS).map((r) => (
              <RenglonCondicionado key={r.pendienteId} r={r} ahora={p.generadoEn} />
            ))}
          </Seccion>
        </div>
      </div>
    </TarjetaTablero>
  );
}

/** Teléfono: la misma tarjeta, compacta, con un encabezado de lista como "Del servicio". */
export function ProgramacionTelefono({ programacion: p }: { programacion: Programacion }) {
  return (
    <section
      aria-label="Programación"
      data-tarjeta="programacion"
      className="esquina-continua mb-3 overflow-hidden rounded-[18px] bg-superficie pb-1 shadow-tarjeta"
    >
      <div className="flex items-center gap-2.5 px-3.5 pt-3 pb-1.5">
        <Mosaico icono="calendario" color="verde" />
        <h2 className="min-w-0 flex-1 text-[0.9375rem] text-texto">Programación</h2>
        <span className="text-[0.75rem] text-texto-secundario tabular-nums">
          {textoListos(p.listos.length)} · {textoCondicionados(p.condicionados.length)}
        </span>
      </div>
      {p.listos.length || p.condicionados.length ? (
        <div className="flex flex-col gap-1">
          {p.listos.length ? (
            <Seccion
              id="programacion-listos-tel"
              titulo="Listos para programar"
              cifra={String(p.listos.length)}
              vacio={null}
              resto={Math.max(0, p.listos.length - 3)}
            >
              {p.listos.slice(0, 3).map((r) => (
                <RenglonListo key={r.pendienteId} r={r} ahora={p.generadoEn} />
              ))}
            </Seccion>
          ) : null}
          {p.condicionados.length ? (
            <Seccion
              id="programacion-condicionada-tel"
              titulo="Programación condicionada"
              cifra={String(p.condicionados.length)}
              vacio={null}
              resto={Math.max(0, p.condicionados.length - 3)}
            >
              {p.condicionados.slice(0, 3).map((r) => (
                <RenglonCondicionado key={r.pendienteId} r={r} ahora={p.generadoEn} />
              ))}
            </Seccion>
          ) : null}
        </div>
      ) : (
        <p className="flex items-center gap-1.5 px-3.5 pb-2 text-[0.8125rem] text-texto-secundario">
          <Icono nombre="cheque" tamano={13} />
          Nadie por programar.
        </p>
      )}
    </section>
  );
}
