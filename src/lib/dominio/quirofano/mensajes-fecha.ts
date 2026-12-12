/**
 * Mensajes de fecha que llegan de la base (`raise … hint = 'hoy' | 'pasado'`), en llano y sin
 * ambigüedad (QY, decisión del jefe, 11 dic): «Solo se desprograma de mañana en adelante» lo leyó
 * como «por la mañana». La base no cambia (sin migraciones): aquí se traduce por su `hint`.
 */

/** Día que ya pasó (programar, reprogramar, publicar). */
export const TEXTO_DIA_PASADO = "Ese día ya pasó.";
/** Mover una cirugía de hoy a otro día (`app.quirofano_puede_mover`). */
export const TEXTO_HOY_NO_CAMBIA_DE_DIA =
  "Las cirugías de hoy no cambian de día: solo de sala o de hora.";
/** Desprogramar una de hoy (`app.fn_desprogramar`). */
export const TEXTO_HOY_NO_SE_DESPROGRAMA =
  "Las cirugías de hoy no se desprograman: se suspenden al registrar cómo terminó.";
/** Mover una cirugía de un día que ya pasó. */
export const TEXTO_CIRUGIA_PASADA = "Esa cirugía es de un día que ya pasó: ya no se mueve.";

/**
 * El texto para la persona de un error de reglas de fecha de la base, o `null` si no es de fecha
 * (se queda el mensaje de la base).
 */
export function textoReglaDeFecha(
  hint: string | null | undefined,
  mensaje: string | null | undefined,
): string | null {
  const m = (mensaje ?? "").trim();
  if (hint === "hoy")
    return /desprograma/i.test(m) ? TEXTO_HOY_NO_SE_DESPROGRAMA : TEXTO_HOY_NO_CAMBIA_DE_DIA;
  if (hint === "pasado") return /cirug[ií]a/i.test(m) ? TEXTO_CIRUGIA_PASADA : TEXTO_DIA_PASADO;
  // Por si un mensaje viejo llega sin su `hint`: nunca «de mañana en adelante».
  if (/de mañana en adelante/i.test(m))
    return /desprograma/i.test(m) ? TEXTO_HOY_NO_SE_DESPROGRAMA : TEXTO_DIA_PASADO;
  return null;
}
