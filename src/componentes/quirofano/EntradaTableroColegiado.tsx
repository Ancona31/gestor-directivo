import { Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import "./colegiada.css";

/** La ruta del tablero colegiado de la gente de la colegiada y del moderador sin jefatura (E4B). */
export const RUTA_TABLERO_COLEGIADO = "/colegiada/tablero";

/**
 * La entrada al tablero colegiado desde la pantalla de la colegiada (E4B): un renglón grande, un
 * toque. Lo pone Quirófano en el lugar reservado de Acceso (la vista de la persona) y junto al
 * encabezado del ciclo del moderador.
 */
export function EntradaTableroColegiado({ detalle }: { detalle?: string }) {
  return (
    <EnlaceTransicion
      href={RUTA_TABLERO_COLEGIADO}
      className="qc-entrada"
      data-entrada-tablero-colegiado=""
    >
      <span className="qc-entrada-ic" aria-hidden="true">
        <Icono nombre="columnas" tamano={20} />
      </span>
      <span className="qc-entrada-tx">
        <b>Tablero colegiado</b>
        <small>{detalle ?? "Todas las salas, con lo que programa cada servicio"}</small>
      </span>
      <Icono nombre="chevron-derecha" tamano={17} className="text-texto-terciario" />
    </EnlaceTransicion>
  );
}
