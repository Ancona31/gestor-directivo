import { unstable_isUnrecognizedActionError } from "next/navigation";
import { ocupar } from "./momento-seguro";
import { avisarVersionNueva, esClienteDesactualizado } from "./version-nueva";

/**
 * Ayudante ÚNICO para llamar acciones de servidor desde el cliente (fallas de fondo del 6 dic,
 * punto 4). Antes, ~46 llamadas hacían `.catch(() => null)`: si la PWA quedó abierta durante un
 * despliegue, la acción ya no existe en el servidor y la interfaz fallaba en silencio. Ahora:
 *
 * - Cliente desactualizado (acción inexistente, fragmento que ya no está): «hay versión nueva»,
 *   y la app se recarga sola en el siguiente momento seguro (AvisoVersionNueva).
 * - Cualquier otro error (sin red, el servidor tronó): queda un aviso visible («No se pudo
 *   completar…»), salvo en lecturas de fondo (fallaDeAccionCallada) o cuando quien llama ya
 *   muestra su propio mensaje (siFallaLaAccion).
 *
 * La guarda src/lib/navegacion/sin-errores-mudos.test.ts impide volver a `.catch(() => …)`.
 */

/** Evento de ventana con el que se pide el aviso de «no se pudo completar». */
export const EVENTO_FALLO_ACCION = "gestor:fallo-accion";

/** ¿Es el error de un cliente de otra versión? */
export function esErrorDeVersion(error: unknown): boolean {
  return unstable_isUnrecognizedActionError(error) || esClienteDesactualizado(error);
}

/** Si el error es de versión, lo atiende (recarga segura) y dice true. */
function atenderVersion(error: unknown): boolean {
  if (!esErrorDeVersion(error)) return false;
  avisarVersionNueva();
  return true;
}

function avisarFallo() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO_FALLO_ACCION));
}

/**
 * Para `.catch(fallaDeAccion)` donde antes había `.catch(() => null)`: devuelve null como antes,
 * pero el error ya no se calla.
 */
export function fallaDeAccion(error: unknown): null {
  if (!atenderVersion(error)) {
    console.error(error);
    avisarFallo();
  }
  return null;
}

/**
 * Lecturas de fondo (sondeos, latidos, precargas que se reintentan solas): un fallo pasajero no
 * merece aviso, pero el cliente desactualizado sí se atiende.
 */
export function fallaDeAccionCallada(error: unknown): null {
  atenderVersion(error);
  return null;
}

/**
 * Para quien ya muestra su propio mensaje de error con el valor de respaldo
 * (`.catch(siFallaLaAccion(() => ({ ok: false, error: "No hubo conexión." })))`): el cliente
 * desactualizado se atiende y no se repite el aviso genérico.
 */
export function siFallaLaAccion<T>(respaldo: () => T): (error: unknown) => T {
  return (error: unknown) => {
    atenderVersion(error);
    return respaldo();
  };
}

/**
 * Llama una acción ya iniciada (`await llamarAccion(guardarAccion(x))`): mientras está en curso,
 * la app no se recarga sola (es un «envío en curso»). Si falla, como fallaDeAccion (o callada).
 */
export async function llamarAccion<T>(
  promesa: Promise<T>,
  opciones: { callada?: boolean } = {},
): Promise<T | null> {
  const soltar = ocupar("envio");
  try {
    return await promesa;
  } catch (error) {
    return opciones.callada ? fallaDeAccionCallada(error) : fallaDeAccion(error);
  } finally {
    soltar();
  }
}
