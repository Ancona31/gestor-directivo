import { redirect } from "next/navigation";
import { connection } from "next/server";
import { SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { destinoTrasCanje } from "@/lib/acceso/canje";
import { fueraSinSesion } from "@/lib/datos/exigir-sesion";
import { clienteServidor } from "@/lib/datos/servidor";
import { sesionVigente } from "@/lib/datos/sesion";
import { sesionDeCaptura, type SesionDeCaptura } from "./sesion";

/**
 * Guarda de las pantallas del piso (Hoy en el piso, Censo): dispositivo del personal con nombre
 * elegido, o el jefe con su cuenta. No cambia el modelo de acceso: es `sesionDeCaptura` (la
 * misma regla que `app.exigir_captura` en la base, que sigue siendo la barrera real). A
 * diferencia de `exigirSesion`, NO manda al jefe a /jefatura.
 *
 *  - sin sesión (o revocada) → /sin-acceso; dispositivo bloqueado (0080) → /desbloquear;
 *  - dispositivo de otro ámbito (quirófano, kiosko, pantalla) → a lo suyo;
 *  - personal sin nombre elegido → /elige-nombre;
 *  - no se pudo leer la sesión → lanza: la pantalla de error, con «Reintentar».
 */
export async function exigirCaptura(): Promise<{
  cliente: Awaited<ReturnType<typeof clienteServidor>>;
  captura: SesionDeCaptura;
}> {
  await connection();
  const cliente = await clienteServidor();
  const captura = await sesionDeCaptura(cliente);
  if (!captura) {
    const sesion = await sesionVigente(cliente);
    if (sesion) redirect(destinoTrasCanje(sesion.ambito, sesion.personal_declarado_id));
    return fueraSinSesion(cliente);
  }
  if (captura.tipo === "dispositivo" && !captura.personalId) redirect("/elige-nombre");
  return { cliente, captura };
}

/**
 * Quién captura, para la acción del servidor. Tres casos, y solo el primero deja seguir:
 *  - `{ cliente, captura }`: sesión buena;
 *  - `null`: la sesión ya no sirve (terminada, revocada o bloqueada);
 *  - `SIN_COMPROBAR`: no se pudo leer. No se hace nada y se contesta `NO_SE_PUDO_COMPROBAR` (o 503
 *    con `TEXTO_SIN_COMPROBAR` en una ruta), nunca «tu sesión terminó».
 */
export async function capturaVigente() {
  const cliente = await clienteServidor();
  const captura = await comprobar(sesionDeCaptura(cliente));
  return captura && captura !== SIN_COMPROBAR ? { cliente, captura } : captura;
}

/** El cliente de una captura buena. */
export type ClienteDeCaptura = Awaited<ReturnType<typeof clienteServidor>>;

/**
 * Para las acciones que capturan: un dispositivo sin nombre elegido va a «Elige tu nombre» en vez
 * de recibir un error. La base tampoco lo deja (0252: app.exigir_captura pide persona declarada,
 * pista «sin_nombre»); esto solo evita el viaje y el mensaje raro.
 */
export function exigirNombre(captura: SesionDeCaptura): void {
  if (captura.tipo === "dispositivo" && !captura.personalId) redirect("/elige-nombre");
}

/** `capturaVigente` para acciones que escriben: además exige el nombre (ver `exigirNombre`). */
export async function capturaConNombre() {
  const s = await capturaVigente();
  if (s && s !== SIN_COMPROBAR) exigirNombre(s.captura);
  return s;
}
