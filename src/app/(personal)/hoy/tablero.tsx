"use client";

import { useId, type ReactNode } from "react";
import { clases, Icono, type NombreIcono } from "@/componentes/ui";
import {
  fraccionDeGuardia,
  marcasDeGuardia,
  sucesosEnLaRegla,
  type PestanaQuirofano,
} from "@/lib/dominio/hoy/tablero";
import type { ResumenSeccion } from "@/lib/dominio/hoy/secciones";
import { hora } from "../_piso/piezas";
import { TARJETA } from "./piezas-hoy";

/**
 * Piezas del Resumen de piso como tablero (propuesta A, 16 dic): bloques con su título corto,
 * mosaicos de cifras, la regla de la guardia de 07:00 a 07:00, el anillo de avance y las pestañas
 * de Quirófano. Ninguna lee datos: reciben lo ya armado en `HoyEnElPiso`.
 */

// ── Línea de resumen de una pestaña ────────────────────────────────────────────

/**
 * La línea que antes iba bajo el título de cada sección plegada («3 esperan decisión de jefatura ·
 * 1 a un solo paso»): arriba de su pestaña, para no perderla. Lo rojo, en rojo; del médico de base,
 * «N son tus pacientes» al final, en acento.
 */
export function LineaResumen({
  resumen,
  tusPacientes = 0,
}: {
  resumen: ResumenSeccion;
  tusPacientes?: number;
}) {
  const { partes, rojo } = resumen;
  if (partes.length === 0) return null;
  const ultima = tusPacientes > 0 ? partes.length - 1 : -1;
  return (
    <p
      data-linea=""
      className={clases(
        "px-3.5 py-1.5 text-pie lg:px-3",
        rojo ? "font-semibold text-rojo-texto" : "text-texto-secundario",
      )}
    >
      {partes.map((t, i) => {
        const texto = i === 0 ? t[0].toUpperCase() + t.slice(1) : t;
        return (
          <span key={i}>
            {i > 0 ? " · " : null}
            {i === ultima ? (
              <span data-tus-pacientes="" className="font-semibold text-acento">
                {texto}
              </span>
            ) : (
              texto
            )}
          </span>
        );
      })}
    </p>
  );
}

// ── Bloque ─────────────────────────────────────────────────────────────────────
/**
 * Un bloque del tablero: título corto arriba (fuera de la tarjeta, como los grupos de Ajustes) y el
 * contenido a la vista, sin plegar. `data-seccion` y `#cuerpo-<clave>` se conservan para las pruebas
 * y para «nada urgente escondido»: si algo de adentro es urgente, el título lleva su punto rojo.
 */
export function Bloque({
  clave,
  titulo,
  cuenta,
  derecha,
  rojo = false,
  vacia = false,
  id,
  sinSeccion = false,
  className,
  children,
}: {
  clave: string;
  /** Un bloque que solo agrupa (Quirófano): sus secciones son las pestañas de adentro. */
  sinSeccion?: boolean;
  titulo: string;
  cuenta?: ReactNode;
  derecha?: ReactNode;
  rojo?: boolean;
  vacia?: boolean;
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      data-seccion={sinSeccion ? undefined : clave}
      data-bloque-tablero={clave}
      data-rojo={rojo ? "si" : undefined}
      data-vacia={vacia ? "si" : undefined}
      aria-labelledby={`titulo-${clave}`}
      className={clases("flex min-w-0 scroll-mt-4 flex-col gap-1.5", className)}
    >
      <h2
        id={`titulo-${clave}`}
        className="flex min-h-6 items-center gap-2 px-1 text-pie font-semibold tracking-[0.03em] text-texto-secundario uppercase"
      >
        {rojo ? <i aria-hidden className="block size-2 shrink-0 rounded-full bg-rojo" /> : null}
        <span className="truncate">{titulo}</span>
        {cuenta !== undefined && cuenta !== null ? (
          <span data-cuenta="" className="font-medium text-texto-terciario tabular-nums">
            {cuenta}
          </span>
        ) : null}
        {derecha ? (
          <span className="ml-auto shrink-0 tracking-normal normal-case">{derecha}</span>
        ) : null}
      </h2>
      <div id={sinSeccion ? undefined : `cuerpo-${clave}`} className="flex min-w-0 flex-col gap-2">
        {children}
      </div>
    </section>
  );
}

// ── Mosaico de cifra clave ─────────────────────────────────────────────────────
/**
 * Un mosaico de cifra: rótulo con ícono, la cifra grande (botón o enlace que abre su lista o su
 * pantalla) y una línea corta debajo. El mosaico entero no es botón: adentro puede haber más de una
 * cifra tocable.
 */
export function Mosaico({
  icono,
  rotulo,
  valor,
  linea,
  extra,
  alerta = false,
  id,
  className,
  ...datos
}: {
  id?: string;
  icono: NombreIcono;
  rotulo: string;
  valor: ReactNode;
  linea?: ReactNode;
  extra?: ReactNode;
  alerta?: boolean;
  className?: string;
} & Record<`data-${string}`, string | number | undefined>) {
  return (
    <div
      {...datos}
      id={id}
      data-mosaico=""
      data-alerta={alerta ? "" : undefined}
      className={clases(TARJETA, "flex min-w-0 flex-col gap-0.5 px-3 py-2.5", className)}
    >
      <span className="flex min-w-0 items-start gap-1.5 text-pie font-semibold text-texto-secundario">
        <span className="flex h-[1lh] shrink-0 items-center">
          <Icono nombre={icono} tamano={13} grosor={2.2} />
        </span>
        {/* Si no cabe, baja de renglón: nunca se recorta. */}
        <span className="min-w-0 break-words">{rotulo}</span>
      </span>
      {valor}
      {extra}
      {linea ? <span className="text-pie leading-snug text-texto-secundario">{linea}</span> : null}
    </div>
  );
}

/** La cifra grande de un mosaico: número y su unidad chica («7 ingresos»). */
export function CifraGrande({
  n,
  unidad,
  alerta = false,
}: {
  n: ReactNode;
  unidad?: ReactNode;
  alerta?: boolean;
}) {
  return (
    <span className="flex flex-wrap items-baseline gap-x-1 leading-tight">
      <b
        className={clases(
          "text-[1.625rem] font-bold tracking-[-0.03em] tabular-nums",
          alerta ? "text-rojo-texto" : "text-texto",
        )}
      >
        {n}
      </b>
      {unidad ? (
        <span className="text-pie font-semibold text-texto-secundario">{unidad}</span>
      ) : null}
    </span>
  );
}

/** Clase de lo tocable dentro de un mosaico (la cifra grande o una cifra chica). */
export const TOCABLE =
  "boton-resorte -mx-1 rounded-[8px] px-1 text-left [@media(hover:hover)]:hover:bg-relleno";

/** «2 con pend.»: cifra chica tocable de una línea (abre su lista); en cero, sin toque. */
export function CifraChica({
  n,
  texto,
  alTocar,
  rojo = false,
}: {
  n: number;
  texto: string;
  alTocar?: () => void;
  rojo?: boolean;
}) {
  const cuerpo = (
    <>
      <b
        className={clases(
          "font-bold tabular-nums",
          n === 0 ? "text-texto-terciario" : rojo ? "text-rojo-texto" : "text-texto",
        )}
      >
        {n}
      </b>{" "}
      <span className={rojo && n > 0 ? "font-semibold text-rojo-texto" : undefined}>{texto}</span>
    </>
  );
  if (!alTocar || n === 0) return <span className="whitespace-nowrap">{cuerpo}</span>;
  return (
    <button type="button" onClick={alTocar} className={clases(TOCABLE, "whitespace-nowrap")}>
      {cuerpo}
    </button>
  );
}

// ── Anillo de avance ───────────────────────────────────────────────────────────
export function Anillo({
  valor,
  total,
  color,
  tamano = 34,
}: {
  valor: number;
  total: number;
  color: string;
  tamano?: number;
}) {
  const r = (tamano - 6) / 2;
  const c = 2 * Math.PI * r;
  const f = total > 0 ? Math.min(1, valor / total) : 0;
  const m = tamano / 2;
  return (
    <svg
      aria-hidden="true"
      width={tamano}
      height={tamano}
      viewBox={`0 0 ${tamano} ${tamano}`}
      className="shrink-0"
    >
      <circle
        cx={m}
        cy={m}
        r={r}
        fill="none"
        strokeWidth={5}
        stroke="var(--color-relleno-fuerte)"
      />
      <circle
        cx={m}
        cy={m}
        r={r}
        fill="none"
        strokeWidth={5}
        stroke={color}
        strokeLinecap="round"
        strokeDasharray={c.toFixed(1)}
        strokeDashoffset={(c * (1 - f)).toFixed(1)}
        transform={`rotate(-90 ${m} ${m})`}
        className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-(--duracion-lenta) motion-safe:ease-(--ease-resorte)"
      />
    </svg>
  );
}

// ── Regla de la guardia ────────────────────────────────────────────────────────
/**
 * La guardia de 07:00 a 07:00: lo que va (relleno), la hora de la lectura (marca) y cada ingreso
 * (punto blanco con borde azul) y egreso (punto verde) donde ocurrió. Congelada (la guardia pasada
 * sin entregar), llena y sin la marca de ahora.
 */
export function ReglaGuardia({
  desde,
  hasta,
  instante,
  sucesos,
  congelada = false,
}: {
  desde: string;
  hasta: string;
  instante: string;
  sucesos: { en: string; tipo: "ingreso" | "egreso"; nombre: string }[];
  congelada?: boolean;
}) {
  const f = congelada ? 1 : fraccionDeGuardia(desde, hasta, instante);
  const pct = `${(f * 100).toFixed(2)}%`;
  const marcas = marcasDeGuardia(desde, hasta);
  const puntos = sucesosEnLaRegla(sucesos, desde, hasta, congelada ? hasta : instante);
  return (
    <div data-regla-guardia="" className="mt-2.5 mb-0.5">
      <div
        role="img"
        aria-label={
          congelada
            ? "Guardia terminada"
            : `Van ${Math.round(f * 100)} % de la guardia, son las ${hora(instante)}`
        }
        className="relative h-2.5 rounded-full bg-relleno"
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-[linear-gradient(90deg,var(--color-sistema-indigo),var(--color-sistema-azul))] motion-safe:transition-[width] motion-safe:duration-(--duracion-lenta) motion-safe:ease-(--ease-resorte)"
          style={{ width: pct }}
        />
        {puntos.map((s, i) => (
          <i
            key={`${s.en}-${i}`}
            title={`${s.tipo === "ingreso" ? "Ingreso" : "Egreso"} ${hora(s.en)} · ${s.nombre}`}
            className={clases(
              "absolute top-[2px] block size-1.5 -translate-x-1/2 rounded-full shadow-[0_0_0_1.5px_var(--color-superficie)]",
              s.tipo === "ingreso"
                ? "bg-white outline-2 -outline-offset-1 outline-[var(--color-sistema-azul)]"
                : "bg-[var(--color-sistema-verde)]",
            )}
            style={{ left: `${(s.fraccion * 100).toFixed(2)}%` }}
          />
        ))}
        {congelada ? null : (
          <i
            aria-hidden
            className="absolute -top-1 block h-[18px] w-[3px] -translate-x-1/2 rounded-full bg-texto"
            style={{ left: pct }}
          />
        )}
      </div>
      <div
        aria-hidden
        className="relative mt-1 h-3.5 text-[10.5px] text-texto-terciario tabular-nums"
      >
        {marcas.map((m, i) => (
          <span
            key={m.iso}
            className={clases(
              "absolute",
              i === 0 ? "" : i === marcas.length - 1 ? "-translate-x-full" : "-translate-x-1/2",
            )}
            style={{ left: `${m.fraccion * 100}%` }}
          >
            {hora(m.iso).slice(0, 2)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Una cifra de «Cómo va la guardia» (Ingresos, Egresos, Cirugías, Pase): fondo hundido. */
export function CeldaGuardia({
  icono,
  rotulo,
  children,
  linea,
  className,
  ...datos
}: {
  icono: NombreIcono;
  rotulo: string;
  children: ReactNode;
  linea?: ReactNode;
  className?: string;
} & Record<`data-${string}`, string | number | undefined>) {
  return (
    <div
      {...datos}
      className={clases(
        "flex min-w-0 flex-col gap-0.5 rounded-[12px] bg-superficie-hundida px-2.5 py-2",
        className,
      )}
    >
      <span className="flex min-w-0 items-start gap-1.5 text-pie font-semibold text-texto-secundario">
        <span className="flex h-[1lh] shrink-0 items-center">
          <Icono nombre={icono} tamano={13} grosor={2.2} />
        </span>
        {/* Si no cabe, baja de renglón: nunca se recorta. */}
        <span className="min-w-0 break-words">{rotulo}</span>
      </span>
      {children}
      {linea ? (
        <span className="flex flex-wrap gap-x-2 text-pie text-texto-secundario">{linea}</span>
      ) : null}
    </div>
  );
}

// ── Pestañas de Quirófano ──────────────────────────────────────────────────────
export interface Pestana {
  clave: PestanaQuirofano;
  etiqueta: string;
  cuenta: string | null;
  rojo: boolean;
}

/**
 * Las pestañas de Quirófano (segmentado de iOS que cabe a 390 px). Una pestaña con algo urgente
 * lleva su punto rojo aunque no esté elegida: nada urgente se queda detrás sin avisar.
 */
export function PestanasQuirofano({
  pestanas,
  elegida,
  alElegir,
}: {
  pestanas: Pestana[];
  elegida: PestanaQuirofano;
  alElegir: (p: PestanaQuirofano) => void;
}) {
  const base = useId();
  return (
    <div
      role="tablist"
      aria-label="Quirófano"
      data-pestanas-quirofano={base}
      className="flex gap-0.5 rounded-[10px] bg-relleno p-0.5"
      onKeyDown={(e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        const i = pestanas.findIndex((p) => p.clave === elegida);
        const j = (i + (e.key === "ArrowRight" ? 1 : -1) + pestanas.length) % pestanas.length;
        alElegir(pestanas[j].clave);
        (
          e.currentTarget.querySelector(
            `[data-pestana="${pestanas[j].clave}"]`,
          ) as HTMLButtonElement | null
        )?.focus();
      }}
    >
      {pestanas.map((p) => {
        const si = p.clave === elegida;
        return (
          <button
            key={p.clave}
            type="button"
            role="tab"
            id={`pestana-${p.clave}`}
            data-pestana={p.clave}
            data-rojo={p.rojo ? "si" : undefined}
            aria-selected={si}
            aria-controls={`cuerpo-${p.clave}`}
            tabIndex={si ? 0 : -1}
            onClick={() => alElegir(p.clave)}
            className={clases(
              "relative flex min-h-[30px] min-w-0 flex-auto items-center justify-center gap-1 rounded-[8px] px-1.5 text-[0.8125rem] whitespace-nowrap transition-[background-color,box-shadow] duration-(--duracion-rapida)",
              "after:absolute after:inset-x-0 after:-inset-y-[7px] after:content-['']",
              si
                ? "bg-superficie font-semibold text-texto shadow-[0_3px_8px_var(--sombra-1),0_0_0_0.5px_var(--vidrio-canto)] dark:bg-[#636366]"
                : "font-medium text-texto active:opacity-60",
            )}
          >
            {p.rojo ? (
              <i aria-hidden className="block size-1.5 shrink-0 rounded-full bg-rojo" />
            ) : null}
            {p.etiqueta}
            {p.cuenta ? (
              <span className="font-medium text-texto-terciario tabular-nums">{p.cuenta}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

// ── Guardia de hoy: una letra que despliega los nombres ───────────────────────
export function ChipGuardia({
  letra,
  abierto,
  alTocar,
  idPanel,
}: {
  letra: string | null;
  abierto: boolean;
  alTocar: () => void;
  idPanel: string;
}) {
  return (
    <button
      type="button"
      data-chip-guardia={letra ?? ""}
      aria-expanded={abierto}
      aria-controls={idPanel}
      onClick={alTocar}
      className="boton-resorte inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-superficie py-0 pr-2.5 pl-1 align-middle text-subencabezado font-semibold whitespace-nowrap text-texto shadow-[0_0_0_0.5px_var(--color-separador)]"
    >
      <span className="inline-flex size-6 items-center justify-center rounded-[7px] bg-[var(--color-sistema-indigo)] text-pie font-extrabold text-white">
        {letra ? letra.slice(0, 2) : "—"}
      </span>
      {letra ? `Guardia ${letra}` : "Sin rol de guardias"}
      <Icono
        nombre="chevron-abajo"
        tamano={13}
        grosor={2.6}
        className={clases(
          "text-texto-terciario motion-safe:transition-transform motion-safe:duration-(--duracion-media)",
          abierto && "rotate-180",
        )}
      />
    </button>
  );
}
