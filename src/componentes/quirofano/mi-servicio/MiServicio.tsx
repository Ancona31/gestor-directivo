import type { ReactNode } from "react";
import type { CargaMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";
import "./mi-servicio.css";

/**
 * «Mi servicio» por bloques en escritorio y plegable abierto (≥ 700 px; debajo monta
 * `telefono/MiServicioTelefono`). Contrato S0; lo construye S1 (barra, Semana | Día | Mes, cola,
 * ficha, arrastre). Este marcador solo deja la forma y los atributos de prueba.
 */
export function MiServicio({
  carga,
  urgencias,
  extrasBarra,
}: {
  carga: CargaMiServicio;
  urgencias: ReactNode;
  extrasBarra: ReactNode;
}) {
  return (
    <section data-ms="tablero" data-ms-vista={carga.vista} aria-label="Mi servicio">
      {urgencias}
      {extrasBarra}
    </section>
  );
}
