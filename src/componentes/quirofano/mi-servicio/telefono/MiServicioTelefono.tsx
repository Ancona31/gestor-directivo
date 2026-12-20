import type { CargaMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";

/** «Mi servicio» en el teléfono y el plegable cerrado (< 700 px). Contrato S0; lo construye S3. */
export function MiServicioTelefono({ carga }: { carga: CargaMiServicio }) {
  return <section data-ms="telefono" data-ms-vista={carga.vista} aria-label="Mi servicio" />;
}
