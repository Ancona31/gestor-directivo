import { instalacionVigente } from "@/lib/servidor/privilegiado/credenciales";

/**
 * Para la pantalla /instalar/[token] (lectura del servidor, no es una acción): ¿el enlace de
 * instalación sigue sirviendo, y para quién? Sin consumirlo.
 */
export async function consultarInstalacion(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return instalacionVigente(token).catch(() => null);
}
