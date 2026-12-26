/**
 * El paciente de un aviso, aparte: los mensajes terminan con su nombre («Cambiar férula · Ana Pérez») y así se
 * lee completo aunque el pendiente sea largo. Si no se reconoce, el mensaje va entero.
 */
export function partirAviso(
  mensaje: string | undefined,
  nombres: readonly string[],
): { mensaje?: string; deQuien?: string } {
  if (!mensaje) return {};
  const suyo = nombres
    .filter((n) => n && (mensaje === n || mensaje.endsWith(` · ${n}`)))
    .sort((a, b) => b.length - a.length)[0];
  if (!suyo) return { mensaje };
  return { mensaje: mensaje.slice(0, -suyo.length - 3) || undefined, deQuien: suyo };
}

/** «Cambiar férula · Ana Pérez»; si el texto ya trae al paciente, no se repite. */
export const conSuPaciente = (texto: string, paciente: string | null | undefined) =>
  paciente && !texto.endsWith(paciente) ? `${texto} · ${paciente}` : texto;
