/** Un JPG de los nuestros, sin caché y sin que el navegador lo tome por otra cosa. */
export const imagenJpg = (jpg: ArrayBuffer, cabeceras: Record<string, string> = {}) =>
  new Response(jpg, {
    headers: {
      ...cabeceras,
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });

/** Lo que mandan, sin leer de más aunque no digan cuánto pesa; null, se pasó de `tope`. */
export async function cuerpoHasta(
  cuerpo: ReadableStream<Uint8Array> | null,
  tope: number,
): Promise<Uint8Array | null> {
  const partes: Uint8Array[] = [];
  let llevan = 0;
  const lector = cuerpo?.getReader();
  for (let p = await lector?.read(); p && !p.done; p = await lector!.read()) {
    llevan += p.value.length;
    if (llevan > tope) {
      await lector!.cancel();
      return null;
    }
    partes.push(p.value);
  }
  return Buffer.concat(partes);
}
