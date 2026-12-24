import type { CatalogoCie, OpcionCie } from "@/lib/dominio/quirofano/cie";

/**
 * De dónde salen las opciones del buscador CIE en la solicitud externa, urgencias y el cierre: la
 * ruta /api/quirofano/cie, que se cancela al seguir escribiendo. null = no se pudo buscar ahora.
 */
async function pedir(
  catalogo: CatalogoCie,
  texto: string,
  senal: AbortSignal,
): Promise<OpcionCie[] | null> {
  const r = await fetch(
    `/api/quirofano/cie?${new URLSearchParams({ catalogo, q: texto }).toString()}`,
    { signal: senal, cache: "no-store", headers: { Accept: "application/json" } },
  );
  const cuerpo = r.ok ? ((await r.json()) as { ok: boolean; valor?: OpcionCie[] }) : null;
  return cuerpo?.valor ?? null;
}

export const buscarDiagnosticoCie = (texto: string, senal: AbortSignal) =>
  pedir("cie10", texto, senal);

/** Solo cirugías, con el diccionario del cirujano (QB). */
export const buscarOperacionCie = (texto: string, senal: AbortSignal) =>
  pedir("cie9", texto, senal);
