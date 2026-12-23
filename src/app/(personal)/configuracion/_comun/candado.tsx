import { BurbujaIcono, Icono } from "@/componentes/ui";

/** Lo que cambia solo el jefe titular: candado con su burbuja (al pasar el cursor o al tocarlo). */
export function CandadoTitular() {
  return (
    <BurbujaIcono
      titulo="Solo el jefe titular"
      texto="Tú lo ves; lo cambia el jefe titular."
      datos={{ "data-candado-titular": "" }}
    >
      <Icono nombre="candado" tamano={16} titulo="Solo el jefe titular" />
    </BurbujaIcono>
  );
}
