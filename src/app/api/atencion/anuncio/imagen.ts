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
