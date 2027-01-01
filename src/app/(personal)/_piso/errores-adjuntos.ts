/**
 * Mensaje para la persona cuando falla guardar un adjunto (estudio o documento), y la línea que
 * queda en el registro del servidor (Vercel) para saber en qué paso y por qué. Antes todo error
 * que dijera "permission" se mostraba como "Tu sesión no tiene permiso para este paciente.",
 * aunque viniera de un permiso que le faltaba al servidor (p. ej. "permission denied for table
 * …" con la clave de servicio) y sin decir el paso: en la prueba 1 de Ángel (staging) eso no se
 * pudo diagnosticar. Ahora se distingue:
 *   - la sesión ya no puede capturar (la base: "Sin sesión con permiso de captura") → sesión
 *     vencida: la pantalla lleva a desbloquear o a entrar de nuevo;
 *   - a la base o a Storage les falta un permiso → problema de configuración, no de la persona;
 *   - lo demás → genérico, con el paso.
 * Siempre con una referencia corta (paso y código) que la persona puede dictar. Sin datos del
 * paciente: los mensajes de la base y de Storage no los llevan.
 */

export type PasoAdjunto = "reserva" | "firma" | "confirmacion" | "lectura";

export interface DiagnosticoAdjunto {
  paso: PasoAdjunto;
  /** SQLSTATE o estado HTTP si se reconoce; si no, "?". */
  codigo: string;
  error: string;
  sesionVencida?: boolean;
  cuota?: boolean;
}

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";

/** El paso sale del prefijo que ponen prepararSubidaAdjunto / confirmarSubida. */
export function pasoDeError(texto: string, porOmision: PasoAdjunto): PasoAdjunto {
  if (/^No se pudo reservar el adjunto/i.test(texto)) return "reserva";
  if (/^Storage no firmó la subida/i.test(texto)) return "firma";
  if (
    /^(No se pudo leer el archivo|Archivo no encontrado|El archivo no está en Storage|fn_confirmar_archivo)/i.test(
      texto,
    )
  )
    return "confirmacion";
  return porOmision;
}

export function diagnosticarAdjunto(texto: string, porOmision: PasoAdjunto): DiagnosticoAdjunto {
  const paso = pasoDeError(texto, porOmision);
  const http = /\b(4\d\d|5\d\d)\b/.exec(texto)?.[1];
  const sql = /\b(42501|22023|P0001|P0002|55000|28000)\b/.exec(texto)?.[1];
  const ref = (codigo: string) => ` (ref.: ${paso} · ${codigo})`;

  if (/límite de adjuntos/i.test(texto)) {
    return {
      paso,
      codigo: "cuota",
      error: texto.replace(/^No se pudo reservar el adjunto: /, ""),
      cuota: true,
    };
  }
  if (/Sin sesión con permiso de captura/i.test(texto)) {
    return { paso, codigo: "42501", error: SESION_VENCIDA, sesionVencida: true };
  }
  if (/permission denied for (table|function|schema|sequence|relation|view)/i.test(texto)) {
    const codigo = "42501";
    return {
      paso,
      codigo,
      error: `No se pudo guardar: a la base le falta un permiso para esta operación (no es tu sesión). Avisa al responsable de la plataforma; lo capturado se conserva.${ref(codigo)}`,
    };
  }
  if (paso === "firma" && /row-level security|AccessDenied|Unauthorized|403/i.test(texto)) {
    const codigo = "403";
    return {
      paso,
      codigo,
      error: `Storage no aceptó la subida de esta sesión. Avisa al responsable de la plataforma; lo capturado se conserva.${ref(codigo)}`,
    };
  }
  if (/permission|permiso|42501/i.test(texto)) {
    const codigo = "42501";
    return {
      paso,
      codigo,
      error: `Tu sesión no tiene permiso para este paciente.${ref(codigo)}`,
    };
  }
  // El tope de archivos en 24 horas (1548): se puede reintentar más tarde.
  const tope = /Demasiados archivos seguidos/i.test(texto) ? "54000" : undefined;
  const codigo = tope ?? sql ?? http ?? "?";
  return {
    paso,
    codigo,
    error: `No se pudo completar. Revisa la conexión y vuelve a intentarlo.${ref(codigo)}`,
  };
}
