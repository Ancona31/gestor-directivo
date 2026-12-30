/**
 * Camino 2: «Programar sin protocolo / de urgencia» (0641), la única salida de lo que detiene el
 * camino normal (falta o vence algo, VPO/VPA «no apto», grave). Ángel: «la excepción la pueden usar
 * el jefe y los médicos de base, y el motivo sí obligatorio». Puro.
 *
 * «Programar de todos modos» (0960; Ángel, 11 dic) es el mismo camino para la Hb menor del corte de
 * transfusión y la glucosa no operable: los mismos de 0641 (jefe y base, no el residente), motivo
 * obligatorio de un toque, y queda registrado con el valor. Si además falta protocolo, la misma
 * decisión pone las dos marcas.
 *
 * Desde 1509 (Ángel, 30 dic) lo que falta del protocolo ya no pide motivo: el paciente grave va
 * directo a «Solicitar urgencia» y los demás, también el operado, a una advertencia y a «Mi servicio».
 */
import type { FilaCenso, JuicioProtocolo, MotivoProtocolo } from "./fila";
import { esGraveDelProtocolo } from "./motivos-protocolo";

export const MOTIVOS_SIN_PROTOCOLO = [
  "urgencia",
  "indicacion",
  "sin_especialista",
  "otro",
] as const;
export type MotivoSinProtocolo = (typeof MOTIVOS_SIN_PROTOCOLO)[number];

/** Los motivos de un toque (mismo texto que app.motivo_sin_protocolo_texto). */
export const ETIQUETA_MOTIVO_SIN_PROTOCOLO: Record<MotivoSinProtocolo, string> = {
  urgencia: "Urgencia",
  indicacion: "Indicación de la dirección o del servicio",
  sin_especialista: "No hay especialista en la unidad",
  otro: "Otro",
};

/** ¿Quien mira puede usar el camino 2? Solo para mostrar la acción: la base lo comprueba. */
export function puedeProgramarSinProtocolo(rol: string | null | undefined): boolean {
  return rol === "jefe" || rol === "medico_base";
}

/** Los valores graves que hoy detienen (sin «Programar de todos modos» que los cubra). */
export function gravesSinCubrir(juicio: JuicioProtocolo | null | undefined): MotivoProtocolo[] {
  if (!juicio || juicio.requiere === false) return [];
  return juicio.motivos.filter((m) => esGraveDelProtocolo(m.clave));
}

/** Por dónde se programa sin protocolo (1509): `urgencia` abre «Solicitar urgencia»; `directo`, la advertencia. */
export type CaminoSinProtocolo = "urgencia" | "directo";

/**
 * La acción de la ficha, o null si no hay nada que hacer por aquí: quien no puede, quien ya tiene
 * cirugía programada, quien ya está listo (sigue el camino normal) o ya la tiene puesta. El grave
 * siempre puede pedir su urgencia, esté como esté.
 */
export function caminoSinProtocolo(
  f: Pick<FilaCenso, "grave" | "estado" | "programar_directo"> & {
    cirugia: Pick<NonNullable<FilaCenso["cirugia"]>, "estado"> | null;
  },
  rol: string | null | undefined,
): CaminoSinProtocolo | null {
  if (!puedeProgramarSinProtocolo(rol)) return null;
  if (f.grave) return "urgencia";
  if (
    f.programar_directo ||
    f.cirugia?.estado === "programada" ||
    f.estado === "programado" ||
    f.estado === "listo_para_programar"
  )
    return null;
  return "directo";
}

/** «Darle día y sala» de la marca: al grave no, su camino es la urgencia; al dejar de estarlo, vuelve. */
export function puedeDarDia(
  f: Pick<FilaCenso, "grave" | "programar_directo">,
  esJefe: boolean,
): boolean {
  const d = f.programar_directo;
  return esJefe && !!d && !f.grave && !d.programada && !d.detenido;
}

/** «Programar sin protocolo · Dra. X» (la marca de la ficha; 1509). */
export function leyendaProgramarDirecto(f: Pick<FilaCenso, "programar_directo">): string | null {
  const d = f.programar_directo;
  if (!d) return null;
  return [d.programada ? "Programado sin protocolo" : "Programar sin protocolo", d.quien]
    .filter(Boolean)
    .join(" · ");
}

/**
 * ¿Se ofrece el camino 2? Solo con protocolo, cuando la base dice que NO está listo, a quien puede,
 * y con algo que la excepción cubra: un valor grave sin cubrir («Programar de todos modos») o lo que
 * falta sin la marca de 0641.
 */
export function ofrecerSinProtocolo(
  juicio: JuicioProtocolo | null | undefined,
  rol: string | null | undefined,
): boolean {
  if (!puedeProgramarSinProtocolo(rol) || !juicio || juicio.requiere === false || juicio.listo) {
    return false;
  }
  if (gravesSinCubrir(juicio).length > 0) return true;
  return (
    !juicio.sin_protocolo_completo &&
    juicio.motivos.some((m) => m.clave !== "estado" && m.clave !== "detencion")
  );
}

/** El nombre de la acción: con valores graves, «Programar de todos modos». */
export function accionSinProtocolo(juicio: JuicioProtocolo | null | undefined): string {
  return gravesSinCubrir(juicio).length > 0
    ? "Programar de todos modos"
    : "Programar sin protocolo";
}

/** «Sin protocolo completo · Urgencia · Dra. X» (la marca visible). */
export function leyendaSinProtocolo(juicio: JuicioProtocolo | null | undefined): string | null {
  const s = juicio?.sin_protocolo_completo;
  if (!s) return null;
  return ["Sin protocolo completo", s.motivo_texto, s.nota, s.por].filter(Boolean).join(" · ");
}

/** «Programar con labs alterados · Hb 7.5 · Urgencia · Dra. X» (la marca visible; 0960). */
export function leyendaLabsAlterados(juicio: JuicioProtocolo | null | undefined): string | null {
  const l = juicio?.labs_alterados;
  if (!l) return null;
  const valores = l.registrado.map((r) => r.texto).join(", ");
  return ["Programar con labs alterados", valores, l.motivo_texto, l.nota, l.por]
    .filter(Boolean)
    .join(" · ");
}
