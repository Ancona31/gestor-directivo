import type { Metadata } from "next";
import { Suspense } from "react";
import { EstadoVacio, Pantalla } from "@/componentes/ui";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { leerQuien } from "../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";

export const metadata: Metadata = { title: "Quirófano" };

/**
 * Quirófano · Mi servicio (plan técnico de Quirófano §4.1). En el contrato (Q0) es solo la pantalla
 * con su navegación por bloques: el tablero, las colas y programar llegan con los paquetes que
 * siguen. Mientras tanto, un estado vacío en llano que no parece roto.
 */
export default function PaginaQuirofano() {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_QUIROFANO} quien={null}>
          <CargandoPiso titulo="Mi servicio" />
        </MarcoPiso>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const quien = await leerQuien();
  return (
    <MarcoPiso activo={RUTA_QUIROFANO} quien={quien}>
      <Pantalla titulo="Mi servicio" subtitulo="Quirófano">
        <EstadoVacio
          icono="bisturi"
          titulo="Todavía no hay cirugías que mostrar"
          descripcion="Aquí verás las salas, los turnos y las cirugías de tu servicio en cuanto el quirófano del hospital esté listo."
        />
      </Pantalla>
    </MarcoPiso>
  );
}
