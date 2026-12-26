import { leer } from "@/lib/acceso/sin-comprobar";
import { instalacionVigente } from "@/lib/servidor/privilegiado/credenciales";

/**
 * Para la pantalla /instalar/[token] (lectura del servidor, no es una acción): ¿el enlace de
 * instalación sigue sirviendo, y para quién? Sin consumirlo. `SIN_LEER` si la
 * base no contestó.
 */
export async function consultarInstalacion(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return leer(instalacionVigente(token));
}
