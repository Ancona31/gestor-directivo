import type { Metadata } from "next";
import { grupoPiso } from "@/lib/navegacion/configuracion";
import { Servicio } from "../../../jefatura/servicio/Servicio";
import { PaginaDelJefe, PantallaDeConfiguracion, SinConfiguracion } from "../../_comun/piezas";
import { leerServicioDelPiso } from "../../_comun/piso";

const GRUPO = grupoPiso("historial");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/** Piso › Historial de cambios: cada versión de la configuración, con lo que cambió. */
export default function PaginaHistorial() {
  return (
    <PaginaDelJefe activo={GRUPO.href} titulo={GRUPO.etiqueta}>
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const { config, ocupacion, versiones, carga } = await leerServicioDelPiso();
  if (!config) return <SinConfiguracion titulo={GRUPO.etiqueta} />;
  return (
    <PantallaDeConfiguracion titulo={GRUPO.etiqueta}>
      <Servicio
        grupo="historial"
        config={{
          version: config.version,
          camas: config.camas_censables,
          umbrales: config.umbrales,
        }}
        ocupacion={ocupacion}
        carga={carga}
        versiones={versiones}
      />
    </PantallaDeConfiguracion>
  );
}
