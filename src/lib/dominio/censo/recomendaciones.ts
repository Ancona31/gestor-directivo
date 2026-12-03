/**
 * «Programar con recomendaciones» y «Programar sin pregunta» (entregas 1 y 2 de
 * docs/propuestas/flujo-valoraciones-preoperatorias.md; decisiones del 3 dic).
 *
 *  - Recomendaciones: el texto que dejó la valoración «Apto con recomendaciones», escrito a mano
 *    (nunca catálogo). Se lee de la valoración vigente que ya trae la fila del censo; no bloquea.
 *  - Estado de «Programar»: listo (protocolo completo y nada que lo detenga) o «le falta» (lo que
 *    falta del protocolo y lo que lo detiene: piel o infección, otro). Nadie confirma.
 *  - Evidencia del renglón: «VPO apto 2 dic · VPA apto c/rec. 3 dic · labs vigentes hasta el 28 dic».
 *  - Aviso «Labs vencen en N días» antes de que venzan (vencidos, la base los saca sola).
 *  - Leyenda de lo que lo detiene sin sacarlo de Listos: «Espera material · 3 d».
 *
 * Espejo de la base: la condición viva es la de app.programar_condicion_con (0451).
 */
import { paredEnZona } from "../fechas";
import type { DetencionProgramar, FilaCenso, MotivoDetencion, ProgramarCirugia } from "./fila";
import type { ResultadoValoracion, ValoracionVigente } from "./tipos";
import { DIAS_POR_VENCER, type VigenciaLabs } from "./vigencia";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIA_MS = 86_400_000;

/** «3 dic» de una fecha AAAA-MM-DD. */
export function diaCorto(fecha: string): string {
  return `${Number(fecha.slice(8, 10))} ${MESES[Number(fecha.slice(5, 7)) - 1]}`;
}

export interface Recomendacion {
  tipo: "vpo" | "vpa";
  /** «VPO» · «VPA · Anestesiología» (quién da la VPO se anota en la entrega 4). */
  titulo: string;
  /** «3 dic». */
  dia: string;
  /** Lo escrito; null en las de antes de 0450 que no lo tenían («sin texto capturado»). */
  texto: string | null;
  valoracionId: string;
}

const TITULO: Record<"vpo" | "vpa", string> = { vpo: "VPO", vpa: "VPA · Anestesiología" };

/** Las recomendaciones vigentes (VPO y luego VPA). */
export function recomendacionesDe(
  v: FilaCenso["valoraciones"] | null | undefined,
): Recomendacion[] {
  const out: Recomendacion[] = [];
  for (const tipo of ["vpo", "vpa"] as const) {
    const x = v?.[tipo];
    if (x?.resultado !== "apto_con_recomendaciones") continue;
    out.push({
      tipo,
      titulo: TITULO[tipo],
      dia: diaCorto(x.fecha),
      texto: x.nota?.trim() || null,
      valoracionId: x.valoracion_id,
    });
  }
  return out;
}

/** Texto corrido para listas y el impreso: «VPO: … · VPA: …». */
export function textoRecomendaciones(r: readonly Recomendacion[]): string {
  return r.map((x) => `${x.tipo.toUpperCase()}: ${x.texto ?? "sin texto capturado"}`).join(" · ");
}

const RESULTADO_CORTO: Record<ResultadoValoracion, string> = {
  apto: "apto",
  apto_con_recomendaciones: "apto c/rec.",
  no_apto: "no apto",
};

/** «VPO apto 2 dic · VPA apto c/rec. 3 dic · labs vigentes hasta el 28 dic». */
export function evidenciaProgramar(f: {
  valoraciones: { vpo: ValoracionVigente | null; vpa: ValoracionVigente | null };
  vigencia_labs?: VigenciaLabs | null;
}): string {
  const partes: string[] = [];
  for (const tipo of ["vpo", "vpa"] as const) {
    const x = f.valoraciones[tipo];
    if (x)
      partes.push(`${tipo.toUpperCase()} ${RESULTADO_CORTO[x.resultado]} ${diaCorto(x.fecha)}`);
  }
  const vence = f.vigencia_labs?.aplica ? f.vigencia_labs.vence_el : null;
  if (vence) partes.push(`labs vigentes hasta el ${diaCorto(vence)}`);
  return partes.length ? partes.join(" · ") : "Protocolo completo";
}

/**
 * «Labs vencen en 3 días» · «Labs vencen mañana» · «Labs vencen hoy»: solo dentro del margen de
 * atención (≤ 3 días). Vencidos no: la base ya lo dejó en «le falta».
 */
export function avisoLabs(v: VigenciaLabs | null | undefined): string | null {
  if (!v?.aplica || typeof v.restantes !== "number") return null;
  if (v.restantes < 0 || v.restantes > DIAS_POR_VENCER) return null;
  if (v.restantes === 0) return "Labs vencen hoy";
  if (v.restantes === 1) return "Labs vencen mañana";
  return `Labs vencen en ${v.restantes} días`;
}

export const MOTIVOS_DETENCION: {
  motivo: MotivoDetencion;
  titulo: string;
  sub: string;
  pideTexto: boolean;
}[] = [
  {
    motivo: "material",
    titulo: "Material no disponible",
    sub: "Sigue en Listos · nace el vale de material",
    pideTexto: false,
  },
  {
    motivo: "tiempo_quirurgico",
    titulo: "Sin tiempo quirúrgico",
    sub: "Sigue en Listos, con la leyenda",
    pideTexto: false,
  },
  {
    motivo: "piel_infeccion",
    titulo: "Piel o infección en el sitio",
    sub: "Sale de Listos hasta que se resuelva",
    pideTexto: true,
  },
  { motivo: "otro", titulo: "Otro", sub: "Lo escribes", pideTexto: true },
];

const LEYENDA: Record<MotivoDetencion, string> = {
  material: "Espera material",
  tiempo_quirurgico: "Sin tiempo quirúrgico",
  piel_infeccion: "Piel o infección",
  otro: "Detenido",
};

/** Días de calendario en la zona de la unidad entre dos instantes. */
function diasDesde(desde: string, ahora: string, zona?: string | null): number {
  const dia = (x: string) => Date.parse(`${paredEnZona(new Date(x), zona).slice(0, 10)}T00:00:00Z`);
  return Math.max(0, Math.round((dia(ahora) - dia(desde)) / DIA_MS));
}

/** «Espera material · 3 d» · «Sin tiempo quirúrgico · hoy». */
export function leyendaDetencion(
  d: Pick<DetencionProgramar, "motivo" | "desde">,
  ahora: string,
  zona?: string | null,
): string {
  const n = diasDesde(d.desde, ahora, zona);
  return `${LEYENDA[d.motivo]} · ${n === 0 ? "hoy" : `${n} d`}`;
}

/** Texto de una detención para listas («Piel o infección en el sitio: curación diaria»). */
export function textoDetencion(d: Pick<DetencionProgramar, "motivo" | "texto">): string {
  if (d.motivo === "piel_infeccion")
    return `Piel o infección en el sitio${d.texto ? `: ${d.texto}` : ""}`;
  if (d.motivo === "otro") return d.texto ?? "Otro";
  return MOTIVOS_DETENCION.find((m) => m.motivo === d.motivo)!.titulo;
}

/**
 * Estado vivo de «Programar»: el guardado, o «le falta» si al leer ya no cumple (labs que vencen
 * con el reloj) o lo detiene algo que bloquea. `falta`: lo que le falta, sin repetir.
 */
export function estadoProgramar(
  p: Pick<ProgramarCirugia, "condicion" | "motivos" | "ahora"> & {
    detenciones?: ProgramarCirugia["detenciones"];
  },
): { condicion: "listo" | "le_falta"; falta: string[] } {
  const bloquean = (p.detenciones ?? []).filter((d) => d.bloquea);
  const falta = [
    ...new Set([...(p.ahora?.motivos ?? p.motivos ?? []), ...bloquean.map(textoDetencion)]),
  ];
  const leFalta =
    p.condicion === "le_falta" || (p.ahora ? !p.ahora.cumple : false) || bloquean.length > 0;
  return { condicion: leFalta ? "le_falta" : "listo", falta };
}

/** Lo que lo detiene sin sacarlo de Listos (material, tiempo), con su leyenda. */
export function leyendasDeListo(
  p: Pick<ProgramarCirugia, "detenciones">,
  ahora: string,
  zona?: string | null,
): string[] {
  return (p.detenciones ?? [])
    .filter((d) => !d.bloquea)
    .map((d) => leyendaDetencion(d, ahora, zona));
}
