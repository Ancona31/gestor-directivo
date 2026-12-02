import { redirect } from "next/navigation";
import { RUTA_ENTRAR_JEFE } from "@/lib/acceso/canje";

/**
 * Portada: no tiene contenido propio (punto 36 del 2-dic). El proxy manda a cada quien a su
 * pantalla según su sesión (destinoDePortada): el jefe a su tablero, el personal a Hoy en el piso
 * y, sin sesión, a entrar. Esta página solo es el respaldo si la petición no pasó por el proxy.
 */
export default function Portada() {
  redirect(RUTA_ENTRAR_JEFE);
}
