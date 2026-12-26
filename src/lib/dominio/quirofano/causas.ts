/**
 * Causas oficiales de suspensión y cancelación de una cirugía (procedimiento IMSS 2430-003-006,
 * 5.2.12 y 5.2.13; quirofano-dia.md §4). Espejo EXACTO de `app.causas_oficiales()` (0940): mismas
 * claves, textos, grupos y orden (lo comprueba `causas.test.ts`). No son editables.
 *
 * Suspendida: no se realizó y se reprograma (19 causas en los cinco grupos de Ángel, para elegir en
 * dos toques: grupo y motivo). Cancelada: ya no se opera (5 causas, un toque).
 */
import type { NombreIcono } from "@/lib/dominio/iconos";

export type TipoNoRealizada = "suspendida" | "cancelada";
export type GrupoCausa = "material" | "paciente" | "valoracion" | "recursos" | "fuerza_mayor";

export interface Causa {
  clave: string;
  texto: string;
}

export interface GrupoSuspension {
  clave: GrupoCausa;
  nombre: string;
  icono: NombreIcono;
  causas: readonly Causa[];
}

export const GRUPOS_SUSPENSION: readonly GrupoSuspension[] = [
  {
    clave: "material",
    nombre: "Material",
    icono: "clip",
    causas: [
      { clave: "falta_osteosintesis", texto: "Falta de material de osteosíntesis y endoprótesis" },
      { clave: "falta_insumos", texto: "Falta de insumos" },
      { clave: "falta_instrumental", texto: "Falta de instrumental" },
      { clave: "falta_hemocomponentes", texto: "Falta de hemocomponentes" },
    ],
  },
  {
    clave: "paciente",
    nombre: "Paciente",
    icono: "persona",
    causas: [
      { clave: "no_se_presento", texto: "No se presentó el paciente" },
      { clave: "patologia_agregada", texto: "Patología agregada" },
      { clave: "preparacion_inadecuada", texto: "Preparación inadecuada" },
      { clave: "sin_vigencia_derechos", texto: "Sin vigencia de derechos" },
    ],
  },
  {
    clave: "valoracion",
    nombre: "Valoración",
    icono: "estetoscopio",
    causas: [
      { clave: "indicacion_medica", texto: "Por indicación médica" },
      { clave: "protocolo_incompleto", texto: "Protocolo administrativo incompleto" },
      { clave: "mal_programado", texto: "Mal programado" },
    ],
  },
  {
    clave: "recursos",
    nombre: "Recursos del hospital",
    icono: "edificio",
    causas: [
      { clave: "falta_personal", texto: "Falta de cobertura de personal" },
      { clave: "falta_camas", texto: "Falta de camas" },
      { clave: "falta_equipamiento", texto: "Falta de equipamiento" },
      { clave: "falta_servicios_integrales", texto: "Falta de servicios integrales" },
      { clave: "falta_tiempo_quirurgico", texto: "Falta de tiempo quirúrgico" },
      { clave: "quirofano_no_funcional", texto: "Quirófano no funcional" },
      { clave: "remodelacion_quirofano", texto: "Remodelación de quirófano" },
    ],
  },
  {
    clave: "fuerza_mayor",
    nombre: "Fuerza mayor",
    icono: "ambulancia",
    causas: [{ clave: "por_urgencia", texto: "Por urgencia" }],
  },
];

export const CAUSAS_CANCELACION: readonly Causa[] = [
  { clave: "ya_operado", texto: "El paciente ya se operó" },
  { clave: "defuncion", texto: "Defunción" },
  {
    clave: "sin_vigencia_o_adscripcion",
    texto: "Sin vigencia de derechos o cambio de adscripción",
  },
  { clave: "negativa_paciente", texto: "Negativa del paciente" },
  { clave: "cambio_indicacion", texto: "Cambio en la indicación terapéutica" },
];

/** Todas, en el orden de la base: (tipo, grupo, clave, texto). */
export const CAUSAS_OFICIALES: readonly {
  tipo: TipoNoRealizada;
  grupo: GrupoCausa | null;
  clave: string;
  texto: string;
}[] = [
  ...GRUPOS_SUSPENSION.flatMap((g) =>
    g.causas.map((c) => ({ tipo: "suspendida" as const, grupo: g.clave, ...c })),
  ),
  ...CAUSAS_CANCELACION.map((c) => ({ tipo: "cancelada" as const, grupo: null, ...c })),
];

/**
 * Motivos de la cirugía que quitó un egreso (1369): espejo de `app.causas_de_egreso()`. No son causas
 * oficiales: no se eligen al suspender ni cuentan en su lista.
 */
export const CAUSAS_DE_EGRESO: readonly Causa[] = [
  { clave: "egreso_no_quiere", texto: "Egresó: ya no se quiere operar" },
  { clave: "egreso_alta_voluntaria", texto: "Egresó: alta voluntaria" },
  { clave: "egreso_no_necesita", texto: "Egresó: ya no necesita cirugía" },
  { clave: "egreso_traslado", texto: "Egresó: traslado a otra unidad" },
  { clave: "egreso_cambio_servicio", texto: "Egresó: pasa a otro servicio" },
  { clave: "egreso_otra", texto: "Egresó: otra causa" },
];

/** La quitó un egreso: no espera reprogramarse. */
export const esDeEgreso = (clave: string) => CAUSAS_DE_EGRESO.some((c) => c.clave === clave);

export function causasDe(tipo: TipoNoRealizada): readonly string[] {
  return CAUSAS_OFICIALES.filter((c) => c.tipo === tipo).map((c) => c.clave);
}

export function grupoDeCausa(clave: string): GrupoSuspension | null {
  return GRUPOS_SUSPENSION.find((g) => g.causas.some((c) => c.clave === clave)) ?? null;
}

/** «Material · falta de insumos» (suspendida) o «Negativa del paciente» (cancelada); como `app.causa_con_grupo`. */
export function causaConGrupo(clave: string): string | null {
  const c = CAUSAS_OFICIALES.find((x) => x.clave === clave);
  if (!c) return CAUSAS_DE_EGRESO.find((x) => x.clave === clave)?.texto ?? null;
  const g = grupoDeCausa(clave);
  return g ? `${g.nombre} · ${c.texto.charAt(0).toLowerCase()}${c.texto.slice(1)}` : c.texto;
}

/**
 * Causas INHERENTES al paciente (el jefe, 11-dic: «si fue por causa del paciente —requiere
 * valoraciones, labs o intervenciones— NO queda listo»). Espejo de `app.causa_inherente` (0941).
 * Confirmada por el jefe (11-dic): todo «Paciente» (incluidas «No se presentó» y «Sin vigencia de
 * derechos»), «Valoración» salvo «Mal programado», y las 5 de cancelación. SUSPENDIDA por una de
 * estas: el internado vuelve a la cola de Piso DETENIDO; por las demás (material —también
 * hemocomponentes—, recursos, urgencia, mal programado), listo. CANCELADA (cualquier causa): es
 * definitiva y no regresa a ninguna cola (0953): el internado sigue en el censo «En evolución», sin
 * cirugía pendiente ni detención; Piso reabre su protocolo si después se decide operar.
 */
export const CAUSAS_INHERENTES: readonly string[] = [
  "no_se_presento",
  "patologia_agregada",
  "preparacion_inadecuada",
  "sin_vigencia_derechos",
  "indicacion_medica",
  "protocolo_incompleto",
  "ya_operado",
  "defuncion",
  "sin_vigencia_o_adscripcion",
  "negativa_paciente",
  "cambio_indicacion",
];

export const esInherente = (clave: string) => CAUSAS_INHERENTES.includes(clave);

/** ¿Regresa a alguna cola? Solo la suspendida (la cancelación es definitiva, 0953). */
export const regresaACola = (tipo: "suspendida" | "cancelada") => tipo === "suspendida";
