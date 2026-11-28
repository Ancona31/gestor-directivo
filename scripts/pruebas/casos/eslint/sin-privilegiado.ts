// Caso sembrado: nombres parecidos que NO son el módulo privilegiado; no debe disparar.
import { leerSesion } from "@/lib/servidor/sesion";
import { clienteNavegador } from "@/lib/datos/cliente";
import { privilegiadoComoTexto } from "@/lib/dominio/privilegiados";
import { Boton } from "@/componentes/ui/servidor-privilegiado";

export const nota = "Ver src/lib/servidor/privilegiado/ para la clave de servicio.";

export function usar() {
  return [leerSesion, clienteNavegador, privilegiadoComoTexto, Boton, nota];
}
