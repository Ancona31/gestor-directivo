import { redirect } from "next/navigation";
import { connection } from "next/server";
import {
  esDeLaColegiada,
  esGrupoAcceso,
  RUTA_COLEGIADA,
  type GrupoAcceso,
} from "@/lib/acceso/colegiada";
import { RUTA_PROVEEDOR } from "@/lib/acceso/proveedor";
import { RUTA_ENTRAR_JEFE } from "@/lib/acceso/rutas-acceso";
import { comprobar, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { fueraSinSesion } from "@/lib/datos/exigir-sesion";
import { clienteServidor } from "@/lib/datos/servidor";
import {
  estadoCuenta,
  pasoDeCuenta,
  sesionVigente,
  type SesionDispositivo,
} from "@/lib/datos/sesion";

/**
 * Quién entró y a qué grupo pertenece: el contrato de Acceso con los demás bloques (plan técnico
 * de Acceso §8 «Contrato (definitivo)»; especificación docs/especificacion/acceso.md §1 y §9;
 * base: app.contexto_acceso() y app.es_moderador() de 0810). Es lo que usa Quirófano para decidir
 * qué muestra a cada quien; la base vuelve a comprobarlo todo (RLS y funciones security definer):
 * esto solo decide la pantalla.
 *
 * Uso desde Quirófano (Server Components y acciones del servidor, nunca en el navegador):
 *
 *   // Una página solo para la colegiada y su moderador:
 *   const { cliente, contexto } = await exigirGrupo([
 *     "colegiada_medico", "colegiada_asistente", "moderador",
 *   ]);
 *   // contexto.grupo, contexto.servicioAnfitrionId (la colegiada de su hospital),
 *   // contexto.servicioOrigenNombre («Anestesiología»), contexto.esModerador.
 *
 *   // Solo leer (sin redirigir), con el cliente de la petición:
 *   const contexto = await contextoAcceso(cliente);       // null: sin acceso vigente
 *   if (await esModerador(cliente)) { … }
 *
 *   // La página del proveedor de material (/proveedor, 0819; plan técnico §9.2):
 *   const { cliente, contexto } = await exigirGrupo(["proveedor"]);
 *   // contexto.referencia (el id de la empresa en la tabla de proveedores de Quirófano, o null),
 *   // contexto.empresa («Implantes del Sur»). Sus filas, con app.servicio_proveedor() en la base.
 *
 * Reglas del contrato (0810):
 *  - Cero o un contexto. Sin sesión, sesión bloqueada o cerrada, cuenta sin su segundo factor o
 *    persona dada de baja: null.
 *  - `grupo`: medico_base | residente (su teléfono o la computadora del piso) | colegiada_medico |
 *    colegiada_asistente (sesión de ámbito colegiada) | jefe | suplente (cuenta con jefatura) |
 *    moderador (cuenta sin jefatura, con membresía vigente) | proveedor (sesión de ámbito
 *    proveedor, 0819).
 *  - `servicioId`: el servicio de Piso. NULO para la colegiada, el moderador sin jefatura y el
 *    proveedor (no tienen Piso: la base les devuelve cero filas de Piso).
 *  - `servicioAnfitrionId`: el servicio que hospeda la colegiada del hospital, para la colegiada,
 *    el moderador y quien sea del servicio anfitrión; nulo para los demás.
 *  - `esModerador`: el moderador (con o sin jefatura; el jefe titular del anfitrión lo es de
 *    fábrica) con su segundo factor vigente.
 *  - `referencia`: la uuid opaca de Quirófano (la colegiada: la suya; el proveedor: la de su
 *    empresa en la tabla de proveedores de Quirófano), o null. `empresa`: la del proveedor.
 *  - La unidad, el servicio y la persona salen SIEMPRE de la sesión; nunca de la URL, un
 *    parámetro ni un campo del formulario. Nada de esto se guarda en caché.
 */

export interface ContextoAcceso {
  personalId: string;
  nombre: string;
  unidadId: string;
  grupo: GrupoAcceso;
  /** Servicio de Piso; nulo para la colegiada y el moderador sin jefatura. */
  servicioId: string | null;
  /** Servicio anfitrión de la colegiada del hospital (ver arriba). */
  servicioAnfitrionId: string | null;
  /** Colegiada: el servicio de donde viene; moderador sin jefatura: el suyo si no es el anfitrión. */
  servicioOrigenNombre: string | null;
  /** 'sesion': su teléfono o la computadora del piso; 'cuenta': correo, contraseña y huella. */
  via: "sesion" | "cuenta";
  esModerador: boolean;
  /** La `referencia` uuid opaca de Quirófano (colegiada y proveedor); null si no hay. */
  referencia: string | null;
  /** Proveedor: el nombre de su empresa; null para los demás. */
  empresa: string | null;
  /** Zona IANA de su unidad. */
  zonaHoraria: string;
}

/**
 * Los datos firmados de la sesión de quien llama, o null si no trae o ya no sirve. Si el servicio de
 * cuentas no contestó, lanza (el mismo criterio que las lecturas de sesion.ts): no es «sin sesión».
 */
export async function identidadLeida(cliente: ClienteSupabase) {
  const { data, error } = await cliente.auth.getClaims();
  const estado = error?.status ?? 0;
  const rechazada = estado >= 400 && estado < 500 && ![408, 409, 429].includes(estado);
  if (error && !rechazada) throw new Error(`No se pudo leer la sesión: ${error.message}`);
  return data?.claims?.sub ? data.claims : null;
}

/**
 * El dispositivo que entraba antes en este navegador, para reemplazarlo al entrar de nuevo. Si no se
 * pudo leer, null: se entra igual y lo de antes no se toca.
 */
export async function sesionAnterior(cliente: ClienteSupabase): Promise<SesionDispositivo | null> {
  const sesion = await comprobar(sesionVigente(cliente));
  if (!sesion || sesion === SIN_COMPROBAR) return null;
  return sesion;
}

/**
 * El paso del segundo factor que le falta a la cuenta que acaba de entrar, o null. Si no se pudo
 * leer, también null: la pantalla a la que va lo vuelve a comprobar antes de mostrar nada.
 */
export async function pasoPendiente(cliente: ClienteSupabase) {
  const cuenta = await comprobar(estadoCuenta(cliente));
  if (!cuenta || cuenta === SIN_COMPROBAR) return null;
  return pasoDeCuenta(cuenta);
}

/** El contexto de acceso de quien llama (app.contexto_acceso()), o null sin acceso vigente. */
export async function contextoAcceso(cliente: ClienteSupabase): Promise<ContextoAcceso | null> {
  const { data: claims } = await cliente.auth.getClaims();
  if (!claims?.claims?.sub) return null;
  const { data, error } = await cliente.schema("app").rpc("contexto_acceso");
  if (error) throw new Error(`No se pudo leer el contexto de acceso: ${error.message}`);
  const fila = data?.[0];
  if (!fila?.personal_id || !esGrupoAcceso(fila.grupo)) return null;
  return {
    personalId: fila.personal_id,
    nombre: fila.nombre,
    unidadId: fila.unidad_id,
    grupo: fila.grupo,
    servicioId: fila.servicio_id ?? null,
    servicioAnfitrionId: fila.servicio_anfitrion_id ?? null,
    servicioOrigenNombre: fila.servicio_origen_nombre ?? null,
    via: fila.via === "cuenta" ? "cuenta" : "sesion",
    esModerador: fila.es_moderador === true,
    referencia: fila.referencia ?? null,
    empresa: fila.empresa ?? null,
    zonaHoraria: fila.zona_horaria,
  };
}

/**
 * ¿Quien llama modera la colegiada de su hospital? (app.es_moderador(): con segundo factor.) Lanza si
 * no se pudo leer.
 */
export async function esModerador(cliente: ClienteSupabase): Promise<boolean> {
  const identidad = await identidadLeida(cliente);
  if (!identidad || identidad.is_anonymous) return false;
  const { data, error } = await cliente.schema("app").rpc("es_moderador");
  if (error) throw new Error(`No se pudo leer si modera: ${error.message}`);
  return data === true;
}

/** La pantalla de cada grupo: a donde se manda a quien abre una que no es para él. */
export function pantallaDelGrupo(contexto: Pick<ContextoAcceso, "grupo" | "esModerador">): string {
  if (esDeLaColegiada(contexto.grupo) || contexto.grupo === "moderador") return RUTA_COLEGIADA;
  if (contexto.grupo === "proveedor") return RUTA_PROVEEDOR;
  if (contexto.grupo === "jefe" || contexto.grupo === "suplente") return "/jefatura";
  return "/hoy";
}

/** ¿El contexto es de uno de esos grupos? 'moderador' admite a todo moderador (también al jefe). */
export function dentroDeGrupos(
  contexto: Pick<ContextoAcceso, "grupo" | "esModerador">,
  grupos: readonly GrupoAcceso[],
): boolean {
  return grupos.includes(contexto.grupo) || (grupos.includes("moderador") && contexto.esModerador);
}

/**
 * Para las páginas de un grupo: cliente de la petición y el contexto de quien llama. Sin acceso
 * vigente, fuera (teléfono bloqueado: a desbloquear; cuenta: a entrar); de otro grupo, a su
 * pantalla (pantallaDelGrupo). Solo en la petición real, nunca en un prerender.
 */
export async function exigirGrupo(grupos: readonly GrupoAcceso[]) {
  await connection();
  const cliente = await clienteServidor();
  const contexto = await contextoAcceso(cliente);
  if (!contexto) {
    const { data } = await cliente.auth.getClaims();
    if (data?.claims && !data.claims.is_anonymous) redirect(RUTA_ENTRAR_JEFE);
    return fueraSinSesion(cliente);
  }
  if (!dentroDeGrupos(contexto, grupos)) redirect(pantallaDelGrupo(contexto));
  return { cliente, contexto };
}
