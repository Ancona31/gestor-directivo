import type { Metadata } from "next";
import { grupoPiso } from "@/lib/navegacion/configuracion";
import { leerCatalogos } from "@/lib/servidor/formatos";
import { jefeDeLaPeticion } from "../../../jefatura/datos";
import { CatalogosFormatos } from "../../../jefatura/identidad/CatalogosFormatos";
import { CensoServicio } from "../../../jefatura/servicio/CensoServicio";
import { leerCensoServicio } from "../../../jefatura/servicio/censo-datos";
import { PaginaDelJefe, PantallaDeConfiguracion } from "../../_comun/piezas";

const GRUPO = grupoPiso("impresos");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/** Piso › Impresos y formatos: cómo abre el censo impreso y los catálogos de los formatos. */
export default function PaginaImpresos() {
  return (
    <PaginaDelJefe activo={GRUPO.href} titulo={GRUPO.etiqueta}>
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const { cliente } = await jefeDeLaPeticion();
  const [censo, catalogos] = await Promise.all([leerCensoServicio(), leerCatalogos(cliente)]);
  return (
    <PantallaDeConfiguracion titulo={GRUPO.etiqueta}>
      <CensoServicio {...censo} grupo="impresos" />
      <CatalogosFormatos
        catalogos={{
          laboratorio: catalogos.laboratorio,
          prequirurgicos: catalogos.prequirurgicos,
          riesgos: catalogos.riesgos,
          beneficios: catalogos.beneficios,
        }}
      />
    </PantallaDeConfiguracion>
  );
}
