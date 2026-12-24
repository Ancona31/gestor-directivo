/**
 * Junta en UNA petición lo que varias piezas de la pantalla piden casi al mismo tiempo (las fotos de
 * una tarjeta). Cada quien pide lo suyo por id y recibe solo lo suyo; un id que la respuesta no trae
 * llega como `undefined`. Si la petición falla, fallan los de ese viaje y el siguiente intento va en
 * otro.
 */
export function crearLote<T>(
  pedir: (ids: string[]) => Promise<Record<string, T>>,
  { esperaMs = 16, tope = 24 }: { esperaMs?: number; tope?: number } = {},
): (id: string) => Promise<T | undefined> {
  let viaje: { ids: Set<string>; respuesta: Promise<Record<string, T>> } | null = null;
  return async (id) => {
    if (!viaje || (viaje.ids.size >= tope && !viaje.ids.has(id))) {
      const ids = new Set<string>();
      const este = {
        ids,
        respuesta: new Promise<void>((listo) => setTimeout(listo, esperaMs)).then(() => {
          // Ya salió: lo que llegue después va en otro.
          if (viaje === este) viaje = null;
          return pedir([...ids]);
        }),
      };
      viaje = este;
    }
    viaje.ids.add(id);
    return (await viaje.respuesta)[id];
  };
}
