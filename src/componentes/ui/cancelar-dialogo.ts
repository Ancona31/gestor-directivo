/**
 * ¿El `cancel` (Escape) es de este <dialog> y no de uno abierto encima?
 *
 * El `cancel` nativo no burbujea, pero el `onCancel` de React sí sube por el árbol de componentes:
 * una capa (hoja, visor, antes y después) montada dentro de la tarjeta recibe el Escape y, sin esta
 * guarda, el `onCancel` de la tarjeta también se ejecutaba y la cerraba junto con la capa.
 */
export function cancelPropio(e: { target: EventTarget | null; currentTarget: EventTarget | null }) {
  return e.target === e.currentTarget;
}
