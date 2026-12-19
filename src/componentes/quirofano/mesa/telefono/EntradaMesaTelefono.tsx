import { Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import "./telefono.css";

/** La mesa de la colegiada en el teléfono (P2). */
export const RUTA_MESA_TELEFONO = "/colegiada/mesa";

/**
 * Un renglón, un toque: abre la mesa del teléfono (espacios por día, su cola y lo que le piden).
 * Va en la pantalla de la colegiada del médico de otro servicio.
 */
export function EntradaMesaTelefono() {
  return (
    <EnlaceTransicion href={RUTA_MESA_TELEFONO} className="mt-entrada" data-entrada-mesa="">
      <span className="mt-apoyo-ic" aria-hidden="true">
        <Icono nombre="columnas" tamano={20} />
      </span>
      <span className="mt-cab-t">
        <b>Mesa de la colegiada</b>
        <small>Aparta espacios y responde lo que te piden</small>
      </span>
      <Icono nombre="chevron-derecha" tamano={17} className="text-texto-terciario" />
    </EnlaceTransicion>
  );
}
