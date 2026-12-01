import type { Database } from "@/tipos/bd";
import type { ClienteSupabase } from "./cookies";

export type SesionDispositivo = Database["public"]["Tables"]["sesiones_dispositivo"]["Row"];

/**
 * Sesión de dispositivo vigente de quien llama (app.sesion(): existe, no está revocada y su
 * servicio está activo), o null. Es la misma comprobación en la que se apoya la RLS.
 */
export async function sesionVigente(cliente: ClienteSupabase): Promise<SesionDispositivo | null> {
  const { data: claims } = await cliente.auth.getClaims();
  if (!claims?.claims?.sub) return null;
  const { data, error } = await cliente.schema("app").rpc("sesion");
  if (error) throw new Error(`No se pudo leer la sesión de dispositivo: ${error.message}`);
  // Una función que devuelve una fila compuesta nula llega como null o con todo en null.
  return data && data.id ? data : null;
}

/** El jefe de servicio con su cuenta (app.jefe()): lo mínimo que las pantallas necesitan. */
export interface JefeVigente {
  id: string;
  nombre: string;
  servicioId: string;
  unidadId: string;
}

/**
 * Jefe autenticado (cuenta con login, no anónima, ligada a personal.tipo = 'jefe' activo), o
 * null. Es la misma comprobación de app.es_jefe() en la que se apoya la RLS.
 */
export async function jefeVigente(cliente: ClienteSupabase): Promise<JefeVigente | null> {
  const { data: claims } = await cliente.auth.getClaims();
  if (!claims?.claims?.sub || claims.claims.is_anonymous) return null;
  const { data, error } = await cliente.schema("app").rpc("jefe");
  if (error) throw new Error(`No se pudo leer la cuenta del jefe: ${error.message}`);
  if (!data?.id) return null;
  return {
    id: data.id,
    nombre: data.nombre_completo,
    servicioId: data.servicio_id,
    unidadId: data.unidad_id,
  };
}

/** Estado del dispositivo de quien llama, aunque esté bloqueado (app.fn_estado_sesion, 0081). */
export interface EstadoDispositivo {
  estado: "vigente" | "bloqueada" | "cerrada";
  ambito: string;
  compartida: boolean;
  nombreFijo: boolean;
  personaId: string | null;
  personaNombre: string | null;
  tienePasskey: boolean;
  tienePin: boolean;
  bloqueoMin: number | null;
}

/**
 * Estado del dispositivo (marca actividad si está vigente). null si quien llama no tiene sesión
 * de dispositivo (sin sesión o cuenta del jefe). `marcar: false` solo lee (0216): lo que el
 * navegador pide por su cuenta (precargas, la lectura de estado) no es uso y no rejuvenece la
 * sesión.
 */
export async function estadoDispositivo(
  cliente: ClienteSupabase,
  { marcar = true }: { marcar?: boolean } = {},
): Promise<EstadoDispositivo | null> {
  const { data: claims } = await cliente.auth.getClaims();
  if (!claims?.claims?.sub || !claims.claims.is_anonymous) return null;
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_estado_sesion", marcar ? {} : { p_marcar: false });
  if (error) throw new Error(`No se pudo leer el estado del dispositivo: ${error.message}`);
  const fila = data?.[0];
  if (!fila) return null;
  return {
    estado: fila.estado as EstadoDispositivo["estado"],
    ambito: fila.ambito,
    compartida: fila.compartida,
    nombreFijo: fila.nombre_fijo,
    personaId: fila.personal_id,
    personaNombre: fila.personal_nombre,
    tienePasskey: fila.tiene_passkey,
    tienePin: fila.tiene_pin,
    bloqueoMin: fila.bloqueo_min,
  };
}

/** Cuenta con contraseña de quien llama (jefe o suplente), aunque aún falte su segundo factor. */
export interface EstadoCuenta {
  personaId: string;
  nombre: string;
  titular: boolean;
  suplenciaVigente: boolean;
  requiereSegundoFactor: boolean;
  tienePasskey: boolean;
  verificada: boolean;
}

export async function estadoCuenta(cliente: ClienteSupabase): Promise<EstadoCuenta | null> {
  const { data: claims } = await cliente.auth.getClaims();
  if (!claims?.claims?.sub || claims.claims.is_anonymous) return null;
  const { data, error } = await cliente.schema("app").rpc("fn_estado_cuenta");
  if (error) throw new Error(`No se pudo leer la cuenta: ${error.message}`);
  const fila = data?.[0];
  if (!fila) return null;
  return {
    personaId: fila.personal_id,
    nombre: fila.nombre,
    titular: fila.titular,
    suplenciaVigente: fila.suplencia_vigente,
    requiereSegundoFactor: fila.requiere_segundo_factor,
    tienePasskey: fila.tiene_passkey,
    verificada: fila.verificada,
  };
}

/** Pantalla que le toca a una cuenta que entró con contraseña pero aún no es jefe vigente. */
export function pasoDeCuenta(
  cuenta: EstadoCuenta,
): "/entrar/segundo-factor" | "/entrar/verificar" | null {
  if (!cuenta.titular && !cuenta.suplenciaVigente) return null;
  if (cuenta.requiereSegundoFactor && !cuenta.tienePasskey) return "/entrar/segundo-factor";
  if (cuenta.requiereSegundoFactor && !cuenta.verificada) return "/entrar/verificar";
  return null;
}
