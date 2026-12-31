import { anotarNavegacion } from "@/lib/navegacion/direccion-de-la-pantalla";
import { ponerIdDeAccion } from "@/lib/navegacion/fila";
import { idDeAccion } from "./id-de-accion";

ponerIdDeAccion(idDeAccion);

/** Next avisa aquí de cada navegación al empezar (enlaces, `push`, `replace`, «atrás»). */
export function onRouterTransitionStart(url: string, tipo: string) {
  anotarNavegacion(url, tipo);
}
