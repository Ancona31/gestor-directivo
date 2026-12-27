import type { Metadata } from "next";
import { leerCambiosDeFestivos } from "@/lib/datos/quirofano/festivos";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { grupoQuirofano } from "@/lib/navegacion/configuracion";
import { FestivosHospital } from "../../../quirofano/configuracion/_configuracion/FestivosHospital";
import { EnVivoConfiguracion } from "../../../quirofano/configuracion/_configuracion/EnVivoConfiguracion";
import {
  leerContexto,
  MarcoConfiguracion,
} from "../../../quirofano/configuracion/_configuracion/Marco";
import { PaginaDelJefe } from "../../_comun/piezas";
import { PantallaQuirofano } from "../_grupo";

const GRUPO = grupoQuirofano("festivos");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/** Quirófano › Festivos (la pieza de Q1P). `?anio=`: el año que se ve. */
export default function Pagina({ searchParams }: PageProps<"/configuracion/quirofano/festivos">) {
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
  // Lo mismo que /quirofano/configuracion/festivos: este año o el siguiente, o el que se pida.
  const actual = Number((ctx.config?.hoy ?? "").slice(0, 4)) || 2026;
  const pedido = Number(q.anio);
  const anio = Number.isInteger(pedido) && pedido >= 2000 && pedido <= 2199 ? pedido : actual;
  const anios = [...new Set([actual, actual + 1, anio])].sort((a, b) => a - b);
  const cambios =
    ctx.config?.puedeConfigurar && ctx.config.estrenado
      ? await leerCambiosDeFestivos(ctx.cliente, anio)
      : [];
  return (
    <MarcoConfiguracion
      seccion="festivos"
      ctx={ctx}
      subtitulo={GRUPO.etiqueta}
      marco={(cuerpo) => <PantallaQuirofano grupo="festivos">{cuerpo}</PantallaQuirofano>}
    >
      {(config) => (
        <>
          <EnVivoConfiguracion {...ctx.vigilado} />
          <FestivosHospital
            key={anio}
            anio={anio}
            anios={anios}
            cambios={cambios}
            hoy={config.hoy}
          />
        </>
      )}
    </MarcoConfiguracion>
  );
}
