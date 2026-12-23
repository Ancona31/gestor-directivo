import type { Metadata } from "next";
import { grupoPiso } from "@/lib/navegacion/configuracion";
import { CensoServicio } from "../../../jefatura/servicio/CensoServicio";
import { leerCensoServicio } from "../../../jefatura/servicio/censo-datos";
import { RangosLaboratorio } from "../../../jefatura/servicio/RangosLaboratorio";
import { PaginaDelJefe, PantallaDeConfiguracion } from "../../_comun/piezas";
import { leerConfigLabs } from "../../_comun/piso";

const GRUPO = grupoPiso("laboratorios");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/** Piso › Laboratorios: rangos, cortes, la tarjeta del pase y la vigencia de los prequirúrgicos. */
export default function PaginaLaboratorios() {
  return (
    <PaginaDelJefe activo={GRUPO.href} titulo={GRUPO.etiqueta}>
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const [configLabs, censo] = await Promise.all([leerConfigLabs(), leerCensoServicio()]);
  return (
    <PantallaDeConfiguracion titulo={GRUPO.etiqueta}>
      <RangosLaboratorio config={configLabs} />
      <CensoServicio {...censo} grupo="laboratorios" />
    </PantallaDeConfiguracion>
  );
}
