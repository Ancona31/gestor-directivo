/**
 * ¿Va en camino una navegación que aún no se ve? Mientras tanto la dirección sigue siendo la de antes:
 * releer «esta dirección» regresaría a la persona a la pantalla que acaba de dejar. La anota
 * src/instrumentation-client.ts.
 */
let ultima: { desde: string; a: string } | null = null;

export function anotarNavegacion(url: string) {
  const desde = window.location.href;
  ultima = { desde, a: new URL(url, desde).href };
}

/** Si la dirección ya cambió (llegó, o la llevaron a otra), terminó. */
export const hayNavegacionEnCamino = () =>
  ultima !== null && ultima.a !== ultima.desde && window.location.href === ultima.desde;
