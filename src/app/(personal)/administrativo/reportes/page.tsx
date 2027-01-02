import type { Metadata } from "next";
import { Suspense } from "react";
import { leerReportesDelJefe } from "@/lib/datos/reportes-del-jefe";
import { esReporte, mesDeLaDireccion } from "@/lib/dominio/reportes-del-jefe";
import { RUTA_REPORTES } from "@/lib/navegacion/bloques";
import { jefeDeLaPeticion } from "../../jefatura/datos";
import { AlInstante } from "../../_piso/AlInstante";
import { leerQuien } from "../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../_piso/MarcoPiso";
import { Reportes } from "./Reportes";

const TITULO = "Reportes";
export const metadata: Metadata = { title: TITULO };

/**
 * Administrativo · Reportes (docs/especificacion/administrativo.md): estancia prolongada, en espera de cirugía, procedimientos
 * del mes y suspendidas. Solo el jefe y su suplente; la base lo vuelve a decidir. `?mes=2026-12&reporte=suspendidas`.
 */
export default function PaginaReportes({ searchParams }: PageProps<"/administrativo/reportes">) {
  const cargando = (
    <MarcoPiso activo={RUTA_REPORTES} quien={null}>
      <CargandoPiso titulo={TITULO} />
    </MarcoPiso>
  );
  return (
    <Suspense fallback={cargando}>
      <AlInstante modulo={RUTA_REPORTES} respaldo={cargando}>
        <Contenido searchParams={searchParams} />
      </AlInstante>
    </Suspense>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const jefe = await jefeDeLaPeticion();
  // La huella del en vivo se lee antes que los reportes.
  const [quien, { mes, reporte }] = await Promise.all([leerQuien(), searchParams]);
  const reportes = await leerReportesDelJefe(jefe, mesDeLaDireccion(mes));
  return (
    <MarcoPiso activo={RUTA_REPORTES} quien={quien} enVivo={{}}>
      <Reportes reportes={reportes} inicial={esReporte(reporte) ? reporte : "estancia"} />
    </MarcoPiso>
  );
}
