import { Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import "../colegiada.css";

/**
 * La mesa de la colegiada de la gente de la colegiada (nombre y PIN) y del moderador sin jefatura.
 * El jefe con cuenta entra por Quirófano › Colegiada (`/quirofano/colegiada`), la misma mesa.
 */
export const RUTA_MESA_COLEGIADA = "/colegiada/tablero";

/**
 * La entrada a la mesa desde la pantalla de la colegiada: un renglón grande, un toque. Una sola por
 * rol (moderador junto al ciclo; persona de la colegiada en el lugar de Quirófano de su pantalla).
 * `href`: el moderador con jefatura va a la mesa del bloque Quirófano (dentro de la app).
 */
export function EntradaMesa({ detalle, href }: { detalle?: string; href?: string }) {
  return (
    <EnlaceTransicion
      href={href ?? RUTA_MESA_COLEGIADA}
      className="qc-entrada"
      data-entrada-mesa=""
    >
      <span className="qc-entrada-ic" aria-hidden="true">
        <Icono nombre="columnas" tamano={20} />
      </span>
      <span className="qc-entrada-tx">
        <b>Mesa de la colegiada</b>
        <small>{detalle ?? "Todas las salas y los espacios de cada servicio"}</small>
      </span>
      <Icono nombre="chevron-derecha" tamano={17} className="text-texto-terciario" />
    </EnlaceTransicion>
  );
}
