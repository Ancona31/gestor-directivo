import { anotarNavegacion } from "@/lib/navegacion/direccion-de-la-pantalla";
import { ponerIdDeAccion } from "@/lib/navegacion/fila";
import { decirDeQuienEs } from "@/lib/navegacion/persona-de-la-peticion";
import { idDeAccion } from "./id-de-accion";

ponerIdDeAccion(idDeAccion);
decirDeQuienEs();

/** Next avisa aquí de cada navegación al empezar (enlaces, `push`, `replace`, «atrás»). */
export function onRouterTransitionStart(url: string, tipo: string) {
  anotarNavegacion(url, tipo);
}
