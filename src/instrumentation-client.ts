import { anotarNavegacion } from "@/lib/navegacion/en-camino";

/** Next avisa aquí de cada navegación al empezar (enlaces, `push` y `replace`). */
export function onRouterTransitionStart(url: string) {
  anotarNavegacion(url);
}
