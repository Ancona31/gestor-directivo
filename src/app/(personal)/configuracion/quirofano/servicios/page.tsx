import type { Metadata } from "next";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { grupoQuirofano } from "@/lib/navegacion/configuracion";
import { EnVivoConfiguracion } from "../../../quirofano/configuracion/_configuracion/EnVivoConfiguracion";
import {
  leerContexto,
  MarcoConfiguracion,
} from "../../../quirofano/configuracion/_configuracion/Marco";
import { ServiciosHospital } from "../../../quirofano/configuracion/_configuracion/ServiciosHospital";
import { PaginaDelJefe } from "../../_comun/piezas";
import { PantallaQuirofano } from "../_grupo";

const GRUPO = grupoQuirofano("servicios");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/**
 * Quirófano › Servicios del hospital (la pieza de Q1P). `?primera=1`: recién estrenado el
 * quirófano, se eligen los servicios.
 */
export default function Pagina({ searchParams }: PageProps<"/configuracion/quirofano/servicios">) {
  return (
    <PaginaDelJefe activo={GRUPO.href} titulo={GRUPO.etiqueta} siNoEsJefe={RUTA_QUIROFANO}>
      <Contenido busqueda={searchParams} />
    </PaginaDelJefe>
  );
}

async function Contenido({
  busqueda,
}: {
  busqueda: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [ctx, q] = await Promise.all([leerContexto(), busqueda]);
  return (
    <MarcoConfiguracion
      seccion="servicios"
      ctx={ctx}
      subtitulo={GRUPO.etiqueta}
      marco={(cuerpo) => <PantallaQuirofano grupo="servicios">{cuerpo}</PantallaQuirofano>}
    >
      {(config) => (
        <>
          <EnVivoConfiguracion {...ctx.vigilado} />
          <ServiciosHospital inicial={config} primeraVez={q.primera === "1"} />
        </>
      )}
    </MarcoConfiguracion>
  );
}
