/**
 * En vivo (u4; Ángel, 4 dic): el canal es solo una SEÑAL de «algo cambió en tu servicio». Lo que
 * viaja (0590, `app.en_vivo_avisar`) es el id del internamiento y el id de quien lo cambió: nada
 * del paciente. Los datos frescos llegan por el camino de siempre (`router.refresh`, con RLS).
 */

/** Lo que la acción del servidor entrega para abrir el canal privado del servicio. */
export interface CanalEnVivo {
  /** «en-vivo:<servicio>»: lo decide la base con la sesión; el cliente no lo elige. */
  topico: string;
  /** El token de la sesión de quien mira (el mismo de sus cookies). */
  token: string;
  /** Cuándo vence el token (ms desde la época). */
  expira: number;
}

/** Un aviso del canal. */
export interface AvisoEnVivo {
  /** Internamiento que cambió (null si el cambio no es de un paciente). */
  estancia: string | null;
  /** Quién lo cambió (personal), o null si fue el sistema o no se sabe. */
  por: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lee el aviso sin fiarse de su forma: cualquier otra cosa queda en «algo cambió». */
export function leerAviso(x: unknown): AvisoEnVivo {
  const o = x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
  const id = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
  return { estancia: id(o.estancia), por: id(o.por) };
}
