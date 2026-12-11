import type { Metadata } from "next";
import { leerContexto, MarcoConfiguracion, PaginaConfiguracion } from "../_configuracion/Marco";
import { ServiciosHospital } from "../_configuracion/ServiciosHospital";

export const metadata: Metadata = { title: "Servicios · Quirófano" };

/**
 * Quirófano › Configuración › Servicios del hospital (Q1P; maqueta quirofano-colegiada.html,
 * `vSvPrimera` y `cfgServicios`). `?primera=1`: recién estrenado, se eligen los servicios.
 */
export default function Pagina({ searchParams }: PageProps<"/quirofano/configuracion/servicios">) {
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
  const primeraVez = q.primera === "1";
  return (
    <MarcoConfiguracion seccion="servicios" ctx={ctx} subtitulo="Servicios del hospital">
      {(config) => <ServiciosHospital inicial={config} primeraVez={primeraVez} />}
    </MarcoConfiguracion>
  );
}
