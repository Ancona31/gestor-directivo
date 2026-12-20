import type { PrestamoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";

/** «Prestado · libre en la mesa» / «Prestado a CG» con «Recuperar» (contrato S0; lo construye S4). */
export function FichaPrestado({ prestamo }: { prestamo: PrestamoMs }) {
  return <div data-ms-prestado={prestamo.id} data-estado={prestamo.tomado ? "tomado" : "libre"} />;
}
