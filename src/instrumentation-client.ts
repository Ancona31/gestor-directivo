import { anotarNavegacion } from "@/lib/navegacion/direccion-de-la-pantalla";

/** Next avisa aquí de cada navegación al empezar (enlaces, `push`, `replace`, «atrás»). */
export function onRouterTransitionStart(url: string, tipo: string) {
  anotarNavegacion(url, tipo);
}
