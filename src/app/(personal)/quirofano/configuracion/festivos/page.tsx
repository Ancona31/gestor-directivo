import type { Metadata } from "next";
import { leerCambiosDeFestivos } from "@/lib/datos/quirofano/festivos";
import { leerContexto, MarcoConfiguracion, PaginaConfiguracion } from "../_configuracion/Marco";
import { FestivosHospital } from "../_configuracion/FestivosHospital";

export const metadata: Metadata = { title: "Festivos · Quirófano" };

/**
 * Quirófano › Configuración › Festivos (Q1P; maqueta quirofano-dia-y-hojas.html, «Festivos»).
 * `?anio=`: el año que se ve (este o el siguiente, o el que se pida).
 */
export default function Pagina({ searchParams }: PageProps<"/quirofano/configuracion/festivos">) {
  return (
    <PaginaConfiguracion>
      <Contenido busqueda={searchParams} />
    </PaginaConfiguracion>
  );
}

async function Contenido({
  busqueda,
}: {
  busqueda: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [ctx, q] = await Promise.all([leerContexto(), busqueda]);
  const actual = Number((ctx.config?.hoy ?? "").slice(0, 4)) || 2026;
  const pedido = Number(q.anio);
  const anio = Number.isInteger(pedido) && pedido >= 2000 && pedido <= 2199 ? pedido : actual;
  const anios = [...new Set([actual, actual + 1, anio])].sort((a, b) => a - b);
  const cambios =
    ctx.config?.puedeConfigurar && ctx.config.estrenado
      ? await leerCambiosDeFestivos(ctx.cliente, anio)
      : [];
  return (
    <MarcoConfiguracion seccion="festivos" ctx={ctx} subtitulo="Festivos del hospital">
      {(config) => (
        <FestivosHospital key={anio} anio={anio} anios={anios} cambios={cambios} hoy={config.hoy} />
      )}
    </MarcoConfiguracion>
  );
}
