/**
 * Camino 2: «Programar sin protocolo / de urgencia» (0632), la única salida de lo que detiene el
 * camino normal (falta o vence algo, VPO/VPA «no apto», grave). Ángel: «la excepción la pueden usar
 * el jefe y los médicos de base, y el motivo sí obligatorio». Puro.
 */
import type { JuicioProtocolo } from "./fila";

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

/**
 * ¿Se ofrece el camino 2? Solo con protocolo, cuando la base dice que NO está listo, sin una
 * excepción vigente, y a quien puede.
 */
export function ofrecerSinProtocolo(
  juicio: JuicioProtocolo | null | undefined,
  rol: string | null | undefined,
): boolean {
  return (
    puedeProgramarSinProtocolo(rol) &&
    !!juicio &&
    juicio.requiere !== false &&
    !juicio.listo &&
    !juicio.sin_protocolo_completo &&
    juicio.motivos.some((m) => m.clave !== "estado" && m.clave !== "detencion")
  );
}

/** «Sin protocolo completo · Urgencia · Dra. X» (la marca visible). */
export function leyendaSinProtocolo(juicio: JuicioProtocolo | null | undefined): string | null {
  const s = juicio?.sin_protocolo_completo;
  if (!s) return null;
  return ["Sin protocolo completo", s.motivo_texto, s.nota, s.por].filter(Boolean).join(" · ");
}
