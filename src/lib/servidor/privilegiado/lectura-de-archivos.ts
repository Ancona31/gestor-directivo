import { segundosDeLectura } from "@/lib/archivos/reglas";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { abrirArchivo, abrirArchivos, type AccionDeLectura } from "@/lib/servidor/abrir-archivos";
import { clientePrivilegiado } from "./cliente";

/**
 * Leer un archivo clínico (1533): siempre por aquí. La sesión lo abre en la base (`fn_abrir_archivo`, que
 * comprueba el permiso y lo anota en la bitácora) y la clave firma esa ruta por poco tiempo. Las sesiones no
 * leen de Storage ni firman.
 */

/**
 * URL firmada de lectura de corta vida (60 s por omisión, 10 s a 5 min). La base comprueba la
 * RLS de la fila dueña y registra la apertura en auditoria.lecturas; solo entonces la clave firma la ruta
 * que dijo la base.
 */
export async function urlDeLectura(
  cliente: ClienteSupabase,
  archivoId: string,
  opciones: {
    segundos?: number;
    accion?: AccionDeLectura;
    descarga?: boolean;
  } = {},
): Promise<{ url: string; mime: string; caducaEn: Date }> {
  const segundos = segundosDeLectura(opciones.segundos);
  const abierto = await abrirArchivo(cliente, archivoId, opciones.accion ?? "ver");
  const { data: firmada, error: errorFirma } = await clientePrivilegiado()
    .storage.from(abierto.bucket)
    .createSignedUrl(abierto.ruta, segundos, opciones.descarga ? { download: true } : undefined);
  if (errorFirma || !firmada) {
    throw new Error(`Storage no firmó la lectura: ${errorFirma?.message ?? "sin URL"}`);
  }
  return {
    url: firmada.signedUrl,
    mime: abierto.mime,
    caducaEn: new Date(Date.now() + segundos * 1000),
  };
}

/** Una dirección firmada, lista para bajar el archivo. */
export interface DireccionDeArchivo {
  url: string;
  mime: string;
}

/** Varias URL firmadas de lectura de una vez (60 s): `abrirArchivos` y Storage las firma juntas. */
export async function urlsDeLectura(
  cliente: ClienteSupabase,
  archivoIds: readonly string[],
): Promise<Record<string, DireccionDeArchivo>> {
  const abiertos = await abrirArchivos(cliente, archivoIds);
  if (abiertos.length === 0) return {};
  const almacen = clientePrivilegiado().storage;
  const direcciones: Record<string, DireccionDeArchivo> = {};
  await Promise.all(
    [...new Set(abiertos.map((a) => a.bucket))].map(async (bucket) => {
      const suyos = abiertos.filter((a) => a.bucket === bucket);
      const { data, error } = await almacen.from(bucket).createSignedUrls(
        suyos.map((a) => a.ruta),
        segundosDeLectura(undefined),
      );
      if (error) throw new Error(`Storage no firmó la lectura: ${error.message}`);
      for (const f of data ?? []) {
        const a = suyos.find((x) => x.ruta === f.path);
        if (a && f.signedUrl) direcciones[a.id] = { url: f.signedUrl, mime: a.mime };
      }
    }),
  );
  return direcciones;
}
