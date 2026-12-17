import type { ReactNode } from "react";
import { Pantalla } from "@/componentes/ui";
import { grupoQuirofano, type ClaveGrupoQuirofano } from "@/lib/navegacion/configuracion";

/**
 * La pantalla de un grupo de Configuración › Quirófano (entrega 2A): el título del grupo y, debajo,
 * la pieza de siempre de Quirófano (`.qx .cq`, sin sus pestañas: aquí la lista de grupos es la
 * página de la parte). En el teléfono, «‹ Quirófano» vuelve a esa lista.
 */
export function PantallaQuirofano({
  grupo,
  children,
}: {
  grupo: ClaveGrupoQuirofano;
  children: ReactNode;
}) {
  return (
    <Pantalla titulo={grupoQuirofano(grupo).etiqueta} ancho="amplio">
      {children}
    </Pantalla>
  );
}
