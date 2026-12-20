import type { ColaMs as DatosColaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";

/** La cola «Por programar»: fija (≥ 1500 px), tira con cajón u hoja (contrato S0; lo construye S1). */
export function ColaMs({ cola }: { cola: DatosColaMs }) {
  return <div data-ms-cola={cola.piso.length + cola.externa.length + cola.suspendidas.length} />;
}
