import type { Metadata } from "next";
import { FilaLista, Lista } from "@/componentes/ui";
import { grupoPiso, RUTA_ROL_TRATANTE } from "@/lib/navegacion/configuracion";
import { leerRol } from "../../../jefatura/datos";
import { CensoServicio } from "../../../jefatura/servicio/CensoServicio";
import { leerCensoServicio } from "../../../jefatura/servicio/censo-datos";
import { PaginaDelJefe, PantallaDeConfiguracion } from "../../_comun/piezas";

const GRUPO = grupoPiso("guardias");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/**
 * Piso › Rol y entrega: el rol de médico tratante (su pantalla de siempre, un toque más adentro) y la
 * hora de corte de la entrega de guardia. Las guardias de los residentes viven en Personas y acceso.
 */
export default function PaginaRolYEntrega() {
  return (
    <PaginaDelJefe activo={GRUPO.href} titulo={GRUPO.etiqueta}>
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const [rol, censo] = await Promise.all([leerRol(), leerCensoServicio()]);
  const sigue = rol.find((r) => r.siguiente);
  return (
    <PantallaDeConfiguracion titulo={GRUPO.etiqueta}>
      <Lista>
        <FilaLista
          href={RUTA_ROL_TRATANTE}
          icono="calendario"
          colorIcono="indigo"
          titulo="Rol de médico tratante"
          detalle={sigue ? `Sigue: ${sigue.nombre}` : "Nadie disponible en el rol"}
        />
      </Lista>
      <CensoServicio {...censo} grupo="guardias" />
    </PantallaDeConfiguracion>
  );
}
