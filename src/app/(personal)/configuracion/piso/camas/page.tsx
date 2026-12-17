import type { Metadata } from "next";
import { grupoPiso } from "@/lib/navegacion/configuracion";
import { CensoServicio } from "../../../jefatura/servicio/CensoServicio";
import { Servicio } from "../../../jefatura/servicio/Servicio";
import { PaginaDelJefe, PantallaDeConfiguracion, SinConfiguracion } from "../../_comun/piezas";
import { leerServicioDelPiso } from "../../_comun/piso";

const GRUPO = grupoPiso("camas");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/** Piso › Camas y censo: camas censables y carga, catálogo de camas, médico tratante y destinos. */
export default function PaginaCamas() {
  return (
    <PaginaDelJefe activo={GRUPO.href} titulo={GRUPO.etiqueta}>
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const { config, ocupacion, versiones, censo, tipo, carga } = await leerServicioDelPiso();
  if (!config) return <SinConfiguracion titulo={GRUPO.etiqueta} />;
  return (
    <PantallaDeConfiguracion titulo={GRUPO.etiqueta}>
      <Servicio
        grupo="camas"
        config={{
          version: config.version,
          camas: config.camas_censables,
          umbrales: config.umbrales,
        }}
        ocupacion={ocupacion}
        carga={carga}
        versiones={versiones}
        censo={<CensoServicio {...censo} esperaDelTipo={tipo.umbralUrgenciasHoras} grupo="camas" />}
      />
    </PantallaDeConfiguracion>
  );
}
