/**
 * «Por completar»: el ingreso que nació solo al cerrar una cirugía de consulta externa (Quirófano,
 * 1261–1263) entra a la bitácora con datos que en quirófano no se preguntan. QUÉ falta lo dice la
 * base (`app.ingresos_por_completar`) y aquí está la única lectura de esa lista: la marca del
 * renglón, el botón azul, el pase, Resumen, Pendientes, la entrega y el impreso salen de estas
 * funciones. Es una marca que convive con lo de siempre: ni un grupo ni un estado. La cama no está
 * aquí: es la espera de cama de siempre. Puro.
 */
import { ladoDeTexto } from "./diagnostico";
import { ETIQUETA_LADO } from "./etiquetas";
import { motivoOtroValido, MOTIVOS_SIN_ESTUDIO, type MotivoSinEstudio } from "./estudios-de-imagen";
import type { SiguientePaso } from "./siguiente-paso";
import type { LadoDiagnostico } from "./tipos";

/** Lo que puede faltar, en el orden en que se pregunta (el de la base). */
export const FALTAS_INGRESO = [
  "lado",
  "cronicas",
  "alergias",
  "anticoagulante",
  "imagen",
  "tratante",
] as const;
export type FaltaIngreso = (typeof FALTAS_INGRESO)[number];

export const ETIQUETA_FALTA_INGRESO: Record<FaltaIngreso, string> = {
  lado: "Lado",
  cronicas: "Enfermedades crónicas",
  alergias: "Alergias",
  anticoagulante: "Anticoagulante",
  imagen: "Imagen de la lesión",
  tratante: "Médico tratante",
};

/** Un ingreso por completar, tal como lo dice la base. */
export interface IngresoPorCompletar {
  estanciaId: string;
  version: number;
  faltan: FaltaIngreso[];
  diagnostico: { cie10: string | null; texto: string | null };
}

const texto = (x: unknown): string | null => (typeof x === "string" && x ? x : null);

/**
 * El jsonb de `app.ingresos_por_completar()` por estancia. Lo mal formado se descarta y nunca
 * falla: sin Quirófano, o si la lectura no llegó, nadie tiene la marca y el censo se ve igual.
 */
export function porCompletarDesdeBase(crudo: unknown): Map<string, IngresoPorCompletar> {
  const m = new Map<string, IngresoPorCompletar>();
  const lista = (crudo as { por_completar?: unknown } | null)?.por_completar;
  if (!Array.isArray(lista)) return m;
  for (const x of lista as Record<string, unknown>[]) {
    const id = texto(x?.estancia_id);
    if (!id || !Array.isArray(x.faltan)) continue;
    const claves = x.faltan as unknown[];
    const faltan = FALTAS_INGRESO.filter((f) => claves.includes(f));
    if (!faltan.length) continue;
    const d = (x.diagnostico ?? {}) as Record<string, unknown>;
    m.set(id, {
      estanciaId: id,
      version: typeof x.version === "number" ? x.version : 0,
      faltan,
      diagnostico: { cie10: texto(d.cie10), texto: texto(d.texto) },
    });
  }
  return m;
}

/** Lo que falta de un renglón del censo o de la entrega; vacío si nada (o si no aplica). */
export const faltanDelIngreso = (f: {
  faltan_ingreso?: readonly FaltaIngreso[] | null;
}): readonly FaltaIngreso[] => f.faltan_ingreso ?? [];

/** «falta 1» · «faltan 4». */
export const textoFaltan = (n: number): string => (n === 1 ? "falta 1" : `faltan ${n}`);

/** La marca del renglón: «Por completar · faltan 4». null si no falta nada. */
export function textoPorCompletar(faltan: readonly FaltaIngreso[]): string | null {
  return faltan.length ? `Por completar · ${textoFaltan(faltan.length)}` : null;
}

/** «2 ingresos por completar»: el título de la lista en Resumen, en Pendientes y en su PDF. */
export const tituloPorCompletar = (n: number): string =>
  n === 1 ? "1 ingreso por completar" : `${n} ingresos por completar`;

/** «Faltan 2: lado, médico tratante»: su renglón en esas listas, en dos partes (cuántos y cuáles). */
export function renglonPorCompletar(faltan: readonly FaltaIngreso[]): [string, string] {
  return [
    textoFaltan(faltan.length).replace(/^f/, "F"),
    `: ${listaDeFaltas(faltan).toLowerCase()}`,
  ];
}

/** «Lado, enfermedades crónicas, médico tratante». */
export function listaDeFaltas(faltan: readonly FaltaIngreso[]): string {
  const t = faltan.map((f) => ETIQUETA_FALTA_INGRESO[f].toLowerCase()).join(", ");
  return t ? t[0].toUpperCase() + t.slice(1) : "";
}

export const LADO_POR_CONFIRMAR = "Lado por confirmar";
export const TRATANTE_POR_ELEGIR = "Tratante por elegir";

/**
 * Lo que se dice por su nombre donde no hay botón (entrega de guardia e impreso): lado y tratante
 * no son pendientes, así que ahí nadie más los diría. Lo demás ya va entre los pendientes.
 */
export function avisosDelIngreso(faltan: readonly FaltaIngreso[]): string[] {
  return [
    faltan.includes("lado") ? LADO_POR_CONFIRMAR : null,
    faltan.includes("tratante") ? TRATANTE_POR_ELEGIR : null,
  ].filter((x): x is string => x !== null);
}

/**
 * El botón azul de la tarjeta (Ángel, 23 dic): mientras falten datos del ingreso, completarlo va
 * antes que lo demás («Actualizar hoy» incluido), salvo en el paciente grave, que conserva su paso.
 * `siguientePaso` no cambia: de él viven «Sin actualizar hoy», el pase y el modo pendientes.
 */
export function pasoDeLaTarjeta(
  f: { grave: boolean; faltan_ingreso?: readonly FaltaIngreso[] | null },
  paso: SiguientePaso,
): SiguientePaso {
  const faltan = faltanDelIngreso(f);
  if (f.grave || !faltan.length) return paso;
  return {
    accion: "completar_ingreso",
    texto: `Completar ingreso · ${textoFaltan(faltan.length)}`,
    detalle: listaDeFaltas(faltan),
    accionable: true,
  };
}

/**
 * Enlace discreto «Actualizar hoy» de la tarjeta (Ángel, 23 dic): solo cuando completar el ingreso
 * le quitó el lugar en el botón azul. Así nunca sale repetido, ni en el paciente grave.
 */
export function enlaceActualizarHoy(
  f: Parameters<typeof pasoDeLaTarjeta>[0],
  paso: SiguientePaso,
): boolean {
  return (
    paso.accion === "actualizar_hoy" && pasoDeLaTarjeta(f, paso).accion === "completar_ingreso"
  );
}

// ── Contestar ────────────────────────────────────────────────────────────────────────

/** Lo que se guarda de un toque en la hoja (las fotos van por su propia subida). */
export type RespuestaIngreso =
  | {
      dato: "lado";
      lado: LadoDiagnostico;
      /** El diagnóstico que se tenía a la vista al confirmar: si cambió, se vuelve a mirar. */
      visto: { cie10: string | null; texto: string | null };
    }
  | { dato: "cronicas" | "alergias" | "anticoagulante"; respuesta: string[] }
  | {
      dato: "imagen";
      decision: "sin_estudio" | "no_aplica";
      motivo?: MotivoSinEstudio;
      texto?: string;
    }
  | { dato: "tratante"; medicoId: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Revisa la forma de lo que manda la pantalla; null si no se entiende. La regla es de la base. */
export function leerRespuestaIngreso(x: unknown): RespuestaIngreso | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  switch (r.dato) {
    case "lado": {
      const lado = (Object.keys(ETIQUETA_LADO) as LadoDiagnostico[]).find((l) => l === r.lado);
      const v = (r.visto ?? {}) as Record<string, unknown>;
      return lado
        ? { dato: "lado", lado, visto: { cie10: texto(v.cie10), texto: texto(v.texto) } }
        : null;
    }
    case "cronicas":
    case "alergias":
    case "anticoagulante":
      return Array.isArray(r.respuesta) && r.respuesta.every((y) => typeof y === "string")
        ? { dato: r.dato, respuesta: r.respuesta as string[] }
        : null;
    case "imagen": {
      if (r.decision === "no_aplica") return { dato: "imagen", decision: "no_aplica" };
      const motivo = MOTIVOS_SIN_ESTUDIO.find((m) => m.clave === r.motivo)?.clave;
      if (r.decision !== "sin_estudio" || !motivo) return null;
      if (motivo !== "otro") return { dato: "imagen", decision: "sin_estudio", motivo };
      const t = texto(r.texto);
      return motivoOtroValido(t)
        ? { dato: "imagen", decision: "sin_estudio", motivo, texto: t!.trim().replace(/\s+/g, " ") }
        : null;
    }
    case "tratante":
      return typeof r.medicoId === "string" && UUID.test(r.medicoId)
        ? { dato: "tratante", medicoId: r.medicoId }
        : null;
    default:
      return null;
  }
}

/**
 * El lado elegido contradice al que ya dice el diagnóstico escrito: en el censo se seguiría leyendo
 * el del texto. Se corrige el texto (y con él queda el lado), no se guardan dos lados distintos.
 */
export function ladoContradice(
  textoDiagnostico: string | null | undefined,
  lado: LadoDiagnostico,
): string | null {
  const dicho = ladoDeTexto(textoDiagnostico);
  if (!dicho || lado === "no_aplica" || dicho === lado) return null;
  return `El diagnóstico dice «${ETIQUETA_LADO[dicho].toLowerCase()}». Si es ${ETIQUETA_LADO[lado].toLowerCase()}, corrige el diagnóstico en su tarjeta: el lado queda con él.`;
}

/** Ese dato ya no falta: lo que se iba a contestar no se guarda. */
export const YA_LO_CONTESTARON = "Alguien más ya lo contestó. No se cambió nada.";
