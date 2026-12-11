import type { ClienteSupabase } from "@/lib/datos/cookies";

/**
 * Tras un alta en bloque de colegiada o proveedores (tercera auditoría, E): pone la versión de la
 * pimienta a los códigos que se acaban de crear (app.fn_version_de_codigos, 0824). Las funciones
 * del alta no cambian (contrato con Quirófano: «huella» de 64 hex). Con la sesión de quien dio el
 * alta: la base solo marca los códigos que esa persona creó en los últimos 10 minutos. Si falla,
 * los códigos quedan sin versión y sirven igual (como antes): nunca falla hacia arriba.
 */
export async function ponerVersion(
  cliente: ClienteSupabase,
  codigos: readonly { huellaHex: string; version: number }[],
): Promise<void> {
  const version = codigos[0]?.version;
  if (!version) return;
  await cliente
    .schema("app")
    .rpc("fn_version_de_codigos", {
      p_huellas: codigos.map((c) => `\\x${c.huellaHex}`),
      p_version: version,
    })
    .then(
      () => undefined,
      () => undefined,
    );
}
