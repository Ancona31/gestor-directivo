import type { ClienteSupabase } from "@/lib/datos/cookies";

/**
 * Abrir un archivo con la sesión: la base comprueba el permiso de quien lo pide y lo anota en la bitácora
 * (`fn_abrir_archivo`). Dice dónde está; la dirección para bajarlo la firma el servidor
 * (privilegiado/lectura-de-archivos.ts).
 */
export type AccionDeLectura = "ver" | "exportar" | "reimprimir";

async function abrir(cliente: ClienteSupabase, archivoId: string, accion: AccionDeLectura) {
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_abrir_archivo", { p_archivo: archivoId, p_accion: accion });
  return { abierto: data?.[0] ?? null, error };
}

export async function abrirArchivo(
  cliente: ClienteSupabase,
  archivoId: string,
  accion: AccionDeLectura,
) {
  const { abierto, error } = await abrir(cliente, archivoId, accion);
  if (error || !abierto) {
    throw new Error(`Archivo no disponible: ${error?.message ?? "sin acceso"}`);
  }
  return abierto;
}

/**
 * Abre cada archivo por separado en la base: su RLS y su propia lectura «ver» en la bitácora. Lo que la
 * sesión no puede ver simplemente no viene.
 */
export async function abrirArchivos(cliente: ClienteSupabase, archivoIds: readonly string[]) {
  return (
    await Promise.all(
      archivoIds.map(async (id) => {
        const { abierto, error } = await abrir(cliente, id, "ver");
        // Sin acceso (o ya no está) no es una falla de los demás; sin respuesta de la base, sí.
        if (error && !error.code) throw new Error(`Archivo no disponible: ${error.message}`);
        return abierto ? { id, ...abierto } : null;
      }),
    )
  ).filter((a) => a !== null);
}
