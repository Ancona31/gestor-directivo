import { comprobar, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { esModerador } from "@/lib/datos/acceso";
import { jefeVigente } from "@/lib/datos/sesion";
import { clientePrivilegiado } from "./cliente";

/** ¿Modera la colegiada o es la jefatura? Si no se pudo leer, no (null). */
async function puedePonerVersion(cliente: ClienteSupabase): Promise<true | null> {
  if (await esModerador(cliente).catch(() => false)) return true;
  const jefe = await comprobar(jefeVigente(cliente));
  if (!jefe || jefe === SIN_COMPROBAR) return null;
  return true;
}

/**
 * Tras un alta en bloque de colegiada o proveedores (tercera y cuarta auditoría, E y H): pone la
 * versión de la pimienta de este servidor a los códigos que se acaban de crear
 * (app.version_de_codigos_nuevos, 0824, solo con la clave de servicio: nadie con sesión puede marcar
 * una versión falsa). Las funciones del alta no cambian (contrato con Quirófano: «huella» de 64 hex).
 * Primero la sesión: quien llama modera la colegiada o es la jefatura; luego la clave, sin ids (las
 * huellas, que solo este servidor calcula). Si falla, los códigos quedan sin versión y sirven igual
 * (como antes): nunca falla hacia arriba.
 */
export async function ponerVersion(
  cliente: ClienteSupabase,
  codigos: readonly { huellaHex: string; version: number }[],
): Promise<void> {
  const version = codigos[0]?.version;
  if (!version) return;
  if (!(await puedePonerVersion(cliente))) return;
  await clientePrivilegiado()
    .schema("app")
    .rpc("version_de_codigos_nuevos", {
      p_huellas: codigos.map((c) => `\\x${c.huellaHex}`),
      p_version: version,
    })
    .then(
      () => undefined,
      () => undefined,
    );
}
