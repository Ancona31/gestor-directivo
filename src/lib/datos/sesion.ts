import type { Database } from "@/tipos/bd";
import type { ClienteSupabase } from "./cookies";

export type SesionDispositivo = Database["public"]["Tables"]["sesiones_dispositivo"]["Row"];

/**
 * Quién dice ser la petición (los datos firmados de su sesión), o null si no trae sesión o la que
 * trae ya no sirve. «No pude leerla» NO es «no hay sesión»: si el servicio de cuentas no contestó
 * (sin red, saturado, tronó), lanza, para que quien llama no confunda una falla con alguien sin
 * acceso.
 */
async function identidadDe(cliente: ClienteSupabase) {
  const { data, error } = await cliente.auth.getClaims();
  if (error && !sesionInservible(error.status))
    throw new Error(`No se pudo leer la sesión: ${error.message}`);
  return data?.claims?.sub ? data.claims : null;
}

/** Rechazo definitivo (vencida, revocada, mal firmada); una espera o un choque no lo es. */
function sesionInservible(estado: number | undefined): boolean {
  return estado !== undefined && estado >= 400 && estado < 500 && ![408, 409, 429].includes(estado);
}

/**
 * Sesión de dispositivo vigente de quien llama (app.sesion(): existe, no está revocada y su
 * servicio está activo), o null. Es la misma comprobación en la que se apoya la RLS.
 */
export async function sesionVigente(cliente: ClienteSupabase): Promise<SesionDispositivo | null> {
  if (!(await identidadDe(cliente))) return null;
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
  /** El jefe titular (no su suplente): solo él cambia la dirección del hospital (0822). */
  titular: boolean;
}

/**
 * Jefe autenticado (cuenta con login, no anónima, ligada a personal.tipo = 'jefe' activo), o
 * null. Es la misma comprobación de app.es_jefe() en la que se apoya la RLS.
 */
export async function jefeVigente(cliente: ClienteSupabase): Promise<JefeVigente | null> {
  const identidad = await identidadDe(cliente);
  if (!identidad || identidad.is_anonymous) return null;
  const { data, error } = await cliente.schema("app").rpc("jefe");
  if (error) throw new Error(`No se pudo leer la cuenta del jefe: ${error.message}`);
  if (!data?.id) return null;
  return {
    id: data.id,
    nombre: data.nombre_completo,
    servicioId: data.servicio_id,
    unidadId: data.unidad_id,
    titular: data.tipo === "jefe",
  };
}

/** Estado del dispositivo de quien llama, aunque esté bloqueado (app.fn_estado_sesion, 0081). */
export interface EstadoDispositivo {
  /** requiere_pin (0803): equipo recordado 30 días sin entrar; solo su PIN lo abre. */
  estado: "vigente" | "bloqueada" | "requiere_pin" | "cerrada";
  ambito: string;
  compartida: boolean;
  nombreFijo: boolean;
  personaId: string | null;
  personaNombre: string | null;
  tienePasskey: boolean;
  tienePin: boolean;
  bloqueoMin: number | null;
  /** Sesión del acceso nuevo (entró con PIN, huella o código; o enlace ya migrado). 0811. */
  porPersona: boolean;
  /** Equipo recordado (false: «Entrar solo esta vez»). */
  recordado: boolean;
  /** PIN de 6 encendido (tienePin también cuenta el de 4 de antes). */
  tienePin6: boolean;
}

/**
 * Estado del dispositivo. null si quien llama no tiene sesión de dispositivo (sin sesión o cuenta
 * del jefe). Por omisión solo lee: únicamente el uso real de la persona cuenta como actividad
 * (0216), y eso lo dicen dos lugares, con `marcar: true`: abrir una pantalla (el proxy, en la carga
 * de la página) y el latido tras un toque, una tecla o un desplazamiento (POST /api/actividad).
 */
export async function estadoDispositivo(
  cliente: ClienteSupabase,
  { marcar = false }: { marcar?: boolean } = {},
): Promise<EstadoDispositivo | null> {
  const identidad = await identidadDe(cliente);
  if (!identidad?.is_anonymous) return null;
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
    porPersona: fila.por_persona,
    recordado: fila.recordado,
    tienePin6: fila.tiene_pin_6,
  };
}

/**
 * Cuenta con contraseña de quien llama (jefe, suplente o moderador de la colegiada), aunque aún
 * falte su segundo factor.
 */
export interface EstadoCuenta {
  personaId: string;
  nombre: string;
  titular: boolean;
  suplenciaVigente: boolean;
  requiereSegundoFactor: boolean;
  tienePasskey: boolean;
  verificada: boolean;
  /** 'jefe' | 'suplente' | 'moderador' (sin jefatura, 0810) | el tipo de la persona. */
  grupo: string;
}

export async function estadoCuenta(cliente: ClienteSupabase): Promise<EstadoCuenta | null> {
  const identidad = await identidadDe(cliente);
  if (!identidad || identidad.is_anonymous) return null;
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
    grupo: fila.grupo,
  };
}

/** Ventana del segundo factor de la cuenta (0603): 12 h desde el último uso, tope de 7 días. */
export interface UsoSegundoFactor {
  /** La cuenta exige segundo factor (si no, no hay ventana que vigilar). */
  requerido: boolean;
  /** Segundos que le quedan a la verificación de ESTA sesión (0: vencida o sin confirmar). */
  restanteS: number;
  /** Vence por el tope de 7 días desde que confirmó, no por falta de uso. */
  porTope: boolean;
}

/**
 * Lee (y con `renovar`, registra como uso) la ventana del segundo factor de la sesión de quien
 * llama: app.fn_segundo_factor_uso toma la cuenta y la sesión del JWT, nunca del cliente, y
 * escribe como mucho cada 5 min. null: no es una cuenta con contraseña ligada a una persona.
 */
export async function usoSegundoFactor(
  cliente: ClienteSupabase,
  { renovar = false }: { renovar?: boolean } = {},
): Promise<UsoSegundoFactor | null> {
  const identidad = await identidadDe(cliente);
  if (!identidad || identidad.is_anonymous) return null;
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_segundo_factor_uso", { p_renovar: renovar });
  if (error) throw new Error(`No se pudo leer el segundo factor: ${error.message}`);
  const fila = data?.[0];
  if (!fila) return null;
  return {
    requerido: fila.requerido,
    restanteS: fila.restante_s ?? 0,
    porTope: fila.por_tope,
  };
}

/** Pantalla que le toca a una cuenta que entró con contraseña pero aún no es jefe vigente. */
export function pasoDeCuenta(
  cuenta: EstadoCuenta,
): "/entrar/segundo-factor" | "/entrar/verificar" | null {
  // El moderador de la colegiada sin jefatura (0810) pasa por el mismo segundo factor que el jefe.
  if (!cuenta.titular && !cuenta.suplenciaVigente && cuenta.grupo !== "moderador") return null;
  if (cuenta.requiereSegundoFactor && !cuenta.tienePasskey) return "/entrar/segundo-factor";
  if (cuenta.requiereSegundoFactor && !cuenta.verificada) return "/entrar/verificar";
  return null;
}
