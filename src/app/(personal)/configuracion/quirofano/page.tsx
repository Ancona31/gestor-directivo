import type { Metadata } from "next";
import { GRUPOS_QUIROFANO, RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { jefeDeLaPeticion } from "../../jefatura/datos";
import { ListaGrupos, PaginaDelJefe, PantallaDeConfiguracion } from "../_comun/piezas";

export const metadata: Metadata = { title: "Quirófano · Configuración" };

/**
 * Quirófano (entrega 2A): sus cinco grupos dentro del marco de Configuración, cada uno con la
 * pieza de siempre de Quirófano. «Ajustes de quirófano» del bloque Quirófano lleva aquí. Salas,
 * servicios y festivos son del hospital: sus pantallas deciden quién los cambia (la jefatura del
 * servicio anfitrión), como hasta hoy.
 */
export default function PaginaQuirofano() {
  return (
    <PaginaDelJefe activo={RUTA_PARTE.quirofano} titulo="Quirófano">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  await jefeDeLaPeticion();
  return (
    <PantallaDeConfiguracion titulo="Quirófano">
      <ListaGrupos grupos={GRUPOS_QUIROFANO} />
    </PantallaDeConfiguracion>
  );
}
