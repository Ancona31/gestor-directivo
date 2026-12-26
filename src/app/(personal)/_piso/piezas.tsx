"use client";

import type { ReactNode } from "react";
import {
  AlertaClinica,
  clases,
  EnlaceTransicion,
  Icono,
  SimboloSemaforo,
  type NombreIcono,
} from "@/componentes/ui";
import {
  abreviaturaEspera,
  duracionCorta,
  escalonCama,
  haceCuanto,
  lugarDe,
  pasaDelUmbral,
  type AccionPrincipal,
  type EsperaCama,
  type SiguientePaso,
} from "@/lib/dominio/censo";

export { textoCama } from "@/lib/dominio/censo";
import { TextoCama } from "@/componentes/censo/TextoCama";
import { fechaCorta, fechaLarga, hora, ICONO_GRUPO, iconoDePendiente, plural } from "./formato";

// Formato y mosaicos de grupo: viven en ./formato (sin "use client") para que también los usen
// los componentes del servidor (el tablero del jefe).
export { fechaCorta, fechaLarga, hora, ICONO_GRUPO, iconoDePendiente, plural };

export function textoSexo(sexo: "M" | "F" | null, largo = false): string {
  if (!sexo) return "";
  if (largo) return sexo === "F" ? "Mujer" : "Hombre";
  return sexo;
}

/** Color "cama de otro servicio" (morado del sistema, en tokens): texto, fondo y borde. */
export const CLASE_TEXTO_CAMA_AJENA =
  "text-[color-mix(in_srgb,var(--color-sistema-morado)_85%,var(--color-texto))]";

// ── Cama ───────────────────────────────────────────────────────────────────────
type ConCamaCompartida = { cama: string | null; comparteCama: string | null };

/** «Comparte la S6 con Paciente de ejemplo» (1359): se corrige cambiando de cama a uno. */
export function MarcaComparteCama({ p }: { p: ConCamaCompartida }) {
  return p.comparteCama ? (
    <span
      data-comparte-cama=""
      className="self-start text-pie font-semibold wrap-anywhere text-naranja-texto"
    >
      Comparte la {p.cama} con {p.comparteCama}
    </span>
  ) : null;
}

/** La línea de datos de una fila, con el aviso de la cama compartida arriba si lo hay. */
export function conComparteCama(p: ConCamaCompartida, detalle: ReactNode): ReactNode {
  return p.comparteCama ? (
    <span className="flex min-w-0 flex-col items-start gap-0.5">
      <MarcaComparteCama p={p} />
      {detalle}
    </span>
  ) : (
    detalle
  );
}

/**
 * Recuadro de la cama como en la maqueta: número grande y letra abajo ("305 / B"); reloj de
 * arena si espera cama; en cama de otro servicio, su color propio con el edificio y la cama real
 * escrita (o "Sin cama"). Con el semáforo prequirúrgico en la esquina cuando aplica.
 */
export function CajaCama({
  cama,
  ajena = false,
  semaforo,
  tamano = "normal",
  fuera = false,
  espera = false,
}: {
  cama: string | null;
  /** La cama es de otro servicio (camaAjena de la fila). */
  ajena?: boolean;
  /** Fuera de la unidad (0191): sin cama no "espera" cama; se dice "Fuera", en gris. */
  fuera?: boolean;
  /** Espera cama (0193, 0410): se lee "URG", "REC" o lo escrito en «otro». */
  espera?: Pick<EsperaCama, "lugar" | "detalle"> | boolean | null;
  semaforo?: "verde" | "amarillo" | "rojo" | null;
  tamano?: "normal" | "chico";
}) {
  const otro = ajena;
  const [numero, letra] = (() => {
    if (!cama || otro) return [cama ?? "", ""];
    const i = cama.lastIndexOf("-");
    return i > 0 && cama.length - i <= 2 ? [cama.slice(0, i), cama.slice(i + 1)] : [cama, ""];
  })();
  // Una cama ancha (hasta 8 caracteres, 0500: «AISLADO3») ensancha el recuadro en vez de salirse.
  const ancha = !!cama && !otro && escalonCama(numero) !== "normal";
  return (
    <span
      aria-hidden="true"
      data-caja-cama=""
      className={clases(
        "esquina-continua relative inline-flex shrink-0 flex-col items-center justify-center leading-none tabular-nums",
        tamano === "chico" ? "h-10 min-w-10 rounded-[10px]" : "h-11 min-w-11 rounded-[12px]",
        ancha ? "max-w-[6.25rem] px-1" : tamano === "chico" ? "w-10" : "w-11",
        otro
          ? "border border-[color-mix(in_srgb,var(--color-sistema-morado)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-sistema-morado)_12%,var(--color-superficie))] text-[color-mix(in_srgb,var(--color-sistema-morado)_85%,var(--color-texto))]"
          : !cama
            ? fuera
              ? "bg-relleno text-texto-secundario"
              : "bg-naranja-suave text-naranja-texto"
            : "bg-relleno text-texto",
      )}
    >
      {otro ? (
        <>
          <Icono nombre="edificio" tamano={cama ? 12 : 13} grosor={2} />
          <span
            className={clases(
              "mt-0.5 max-w-full truncate px-0.5 font-semibold",
              cama && cama.length <= 5 ? "text-[11px]" : "text-[9px]",
            )}
          >
            {cama ?? "Sin cama"}
          </span>
        </>
      ) : !cama && fuera ? (
        <>
          <Icono nombre="salir" tamano={14} grosor={2.2} />
          <span className="mt-0.5 text-[9px] font-semibold">Fuera</span>
        </>
      ) : !cama ? (
        <>
          <Icono nombre="reloj" tamano={14} grosor={2.2} />
          <span
            data-caja-espera={espera && typeof espera === "object" ? lugarDe(espera) : undefined}
            className="mt-0.5 max-w-full truncate px-0.5 text-[9px] font-semibold"
          >
            {espera && typeof espera === "object"
              ? abreviaturaEspera(espera)
              : espera
                ? "URG"
                : "Espera"}
          </span>
        </>
      ) : (
        <>
          <TextoCama
            cama={numero}
            className="font-bold tracking-[-0.02em]"
            tamanos={{
              normal: tamano === "chico" ? "text-pie" : "text-subencabezado",
              media: "text-[12px]",
              chica: "text-[10.5px]",
            }}
          />
          {letra ? (
            <span className="mt-0.5 text-[9px] font-semibold text-texto-secundario">{letra}</span>
          ) : null}
        </>
      )}
      {semaforo ? (
        <SimboloSemaforo
          estado={semaforo}
          className="absolute -top-1 -right-1 size-3.5 rounded-full ring-2 ring-superficie"
        />
      ) : null}
    </span>
  );
}

// ── Alertas en línea ───────────────────────────────────────────────────────────
/** Alergia y anticoagulante compactos, en una línea junto al nombre (jerarquía 29-nov). */
export function AlertasEnLinea({
  alergias,
  anticoagulante,
  anticoagulanteDetalle,
  tamano = "chico",
  completas = false,
  soloIcono = false,
}: {
  alergias: readonly string[];
  anticoagulante: boolean;
  anticoagulanteDetalle: string | null;
  tamano?: "normal" | "chico";
  /** Todas las alergias (ficha) o solo la primera con "+N" (listas). */
  completas?: boolean;
  /** Solo los símbolos (filas angostas del teléfono); el texto queda accesible y como tooltip. */
  soloIcono?: boolean;
}) {
  if (alergias.length === 0 && !anticoagulante) return null;
  if (soloIcono) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1">
        {alergias.length > 0 ? (
          <AlertaClinica
            forma="icono"
            tamano="chico"
            tipo="alergia"
            detalle={alergias.join(", ")}
          />
        ) : null}
        {anticoagulante ? (
          <AlertaClinica
            forma="icono"
            tamano="chico"
            tipo="anticoagulante"
            detalle={anticoagulanteDetalle ?? undefined}
          />
        ) : null}
      </span>
    );
  }
  const alergia =
    alergias.length === 0
      ? null
      : completas || alergias.length === 1
        ? alergias.join(", ")
        : `${alergias[0]} +${alergias.length - 1}`;
  return (
    <span className="inline-flex min-w-0 shrink items-center gap-2.5">
      {alergia ? <AlertaClinica tipo="alergia" detalle={alergia} tamano={tamano} /> : null}
      {anticoagulante ? (
        <AlertaClinica
          tipo="anticoagulante"
          detalle={anticoagulanteDetalle ?? "Anticoagulante"}
          tamano={tamano}
        />
      ) : null}
    </span>
  );
}

// ── Siguiente paso ─────────────────────────────────────────────────────────────
/**
 * Ruta del embudo de cada acción principal (todas existen: /censo/[estancia]/<embudo>).
 * "resolver_pendientes" se resuelve aquí mismo (un toque o la lista de abajo).
 */
export function rutaSiguientePaso(accion: AccionPrincipal, estanciaId: string): string | null {
  const embudo: Partial<Record<AccionPrincipal, string>> = {
    completar_ingreso: "completar",
    actualizar_hoy: "actualizar",
    marcar_salida: "salida",
    resolver_impedimento: "protocolo",
    completar_protocolo: "protocolo",
    programar: "programar",
    egresar: "egreso",
  };
  const e = embudo[accion];
  return e ? `/censo/${estanciaId}/${e}` : null;
}

const ICONO_ACCION: Record<AccionPrincipal, NombreIcono> = {
  completar_ingreso: "lista",
  actualizar_hoy: "lapiz",
  marcar_salida: "salir",
  resolver_impedimento: "atencion",
  completar_protocolo: "lista",
  programar: "calendario",
  esperar_cirugia: "bisturi",
  resolver_pendientes: "cheque",
  al_corriente: "cheque",
  esperar_prealta: "reloj",
  esperar_salida: "pausa",
  egresar: "salir",
};

const clasesPaso =
  "boton-resorte esquina-continua flex min-h-[3.75rem] w-full items-center gap-3 rounded-[1.125rem] px-3.5 py-3 text-left";

/** El botón principal de la ficha: UNA sola acción, la que calcula el dominio. */
export function BotonSiguientePaso({
  paso,
  estanciaId,
  alTocar,
  ocupado = false,
}: {
  paso: SiguientePaso;
  estanciaId: string;
  /** Para acciones que se hacen aquí mismo (resolver pendientes). */
  alTocar?: () => void;
  ocupado?: boolean;
}) {
  const contenido = (
    <>
      <span
        className={clases(
          "flex size-9 shrink-0 items-center justify-center rounded-[10px]",
          paso.accionable ? "bg-white/20" : "bg-relleno-fuerte text-texto-secundario",
        )}
      >
        <Icono nombre={ICONO_ACCION[paso.accion]} tamano={19} grosor={2.3} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-encabezado font-semibold">{paso.texto}</span>
        {paso.detalle ? (
          <span
            className={clases(
              "truncate text-pie",
              paso.accionable ? "text-sobre-acento/85" : "text-texto-secundario",
            )}
          >
            {paso.detalle}
          </span>
        ) : null}
      </span>
      {paso.accionable ? (
        <Icono nombre="chevron-derecha" tamano={18} grosor={2.6} className="opacity-80" />
      ) : null}
    </>
  );
  if (!paso.accionable) {
    return (
      <div className={clases(clasesPaso, "bg-superficie text-texto")} role="status">
        {contenido}
      </div>
    );
  }
  const ruta = rutaSiguientePaso(paso.accion, estanciaId);
  const estilo = clases(
    clasesPaso,
    "bg-acento-solido text-sobre-acento shadow-[0_10px_24px_-14px_var(--color-acento-solido)]",
    ocupado && "pointer-events-none opacity-70",
  );
  if (ruta) {
    return (
      <EnlaceTransicion href={ruta} transicion="presentar" className={estilo}>
        {contenido}
      </EnlaceTransicion>
    );
  }
  return (
    <button type="button" onClick={alTocar} className={estilo} aria-busy={ocupado || undefined}>
      {contenido}
    </button>
  );
}

// ── Cifras de "Cómo va la guardia" ─────────────────────────────────────────────
/** "4 ingresos": cifra en azul, que se toca para ver los pacientes. */
export function CifraToque({
  n,
  texto,
  alTocar,
}: {
  n: number;
  texto: string;
  alTocar?: () => void;
}) {
  const cuerpo = (
    <>
      <b className="text-titulo-3 font-bold text-acento tabular-nums">{n}</b>
      <span className="text-cuerpo text-texto">{texto}</span>
    </>
  );
  if (!alTocar || n === 0) {
    return <span className="inline-flex items-baseline gap-1.5">{cuerpo}</span>;
  }
  return (
    <button
      type="button"
      onClick={alTocar}
      className="boton-resorte -mx-1 inline-flex items-baseline gap-1.5 rounded-[8px] px-1 [@media(hover:hover)]:hover:bg-relleno"
    >
      {cuerpo}
    </button>
  );
}

// ── Antigüedad de un pendiente abierto ─────────────────────────────────────────
/**
 * "hace 3 h" desde el NACIMIENTO del pendiente (0141: deshacer o volver a pedirlo enseguida no lo
 * reinicia). Si pasa del umbral del jefe (pasaDelUmbral, la regla única), en negritas con el tono
 * de atención (naranja; el rojo queda para graves y riesgo). Sin animación ni insignias.
 */
export function TextoAntiguedad({
  nacio,
  umbral,
  sinAlerta = false,
}: {
  nacio: string;
  umbral: number;
  /** No se resalta aunque pase del umbral («Completar protocolo»: alerta lo que falta). */
  sinAlerta?: boolean;
}) {
  const alerta = !sinAlerta && pasaDelUmbral(nacio, umbral);
  return (
    <span
      data-antiguedad=""
      data-alerta={alerta ? "" : undefined}
      className={alerta ? "font-bold text-naranja-texto" : undefined}
      suppressHydrationWarning
    >
      {haceCuanto(nacio)}
    </span>
  );
}

/**
 * Eslabón de una cadena ("¿ya se tomaron?" tras pedir labs): cada eslabón tiene su nacimiento, y
 * además se dice desde cuándo está en proceso (el nacimiento del primero). Nulo si es el mismo.
 */
export function textoEnProceso(
  nacio: string,
  procesoDesde: string | null | undefined,
): string | null {
  if (!procesoDesde || Date.parse(nacio) - Date.parse(procesoDesde) < 60_000) return null;
  return `en proceso desde hace ${duracionCorta(procesoDesde, new Date())}`;
}
