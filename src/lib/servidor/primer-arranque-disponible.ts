import { codigoConfigurado, huellaCodigo } from "@/lib/acceso/primer-arranque";
import { hayCuentaLigada } from "@/lib/servidor/privilegiado/primer-arranque";
import { recuperacionDisponible } from "@/lib/servidor/privilegiado/recuperacion-jefe";

/**
 * Para el proxy y las pantallas (lecturas del servidor, no son acciones). Ante cualquier duda (la
 * base no responde), la pantalla no existe.
 */

/** /instalar: solo con INSTALACION_CODIGO puesta y mientras no haya ninguna cuenta ligada. */
export async function primerArranqueDisponible(): Promise<boolean> {
  if (!codigoConfigurado(process.env.INSTALACION_CODIGO)) return false;
  return !(await hayCuentaLigada().catch(() => true));
}

/** /recuperar-jefe: solo con RECUPERACION_CODIGO sin usar y un jefe titular con cuenta. */
export async function recuperacionJefeDisponible(): Promise<boolean> {
  const codigo = codigoConfigurado(process.env.RECUPERACION_CODIGO);
  if (!codigo) return false;
  return recuperacionDisponible(huellaCodigo(codigo)).catch(() => false);
}
