import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { cargarOficial } from "@/lib/datos/quirofano/mesa/oficial";
import { RUTA_QUIROFANO, RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import { capturaDeLaPeticion, leerQuien } from "../../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../../_piso/MarcoPiso";
import { OficialConectada } from "../OficialConectada";

export const metadata: Metadata = { title: "Programación oficial" };

const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);

/**
 * Programación oficial desde el bloque Quirófano: solo moderadores (quien no modera vuelve a la
 * mesa). `?dia=` abre ese día; `?semana=` (el lunes que se veía en la mesa), esa semana.
 */
export default function PaginaOficialQuirofano({
  searchParams,
}: PageProps<"/quirofano/colegiada/oficial">) {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={null}>
          <CargandoPiso titulo="Programación oficial" />
        </MarcoPiso>
      }
    >
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [quien, { cliente, captura }, busqueda] = await Promise.all([
    leerQuien(),
    capturaDeLaPeticion(),
    searchParams,
  ]);
  if (!quien.esJefe) redirect(RUTA_QUIROFANO);
  const carga = await cargarOficial(cliente, {
    dia: texto(busqueda.dia),
    semana: texto(busqueda.semana),
  });
  if (!carga) redirect(RUTA_QUIROFANO_COLEGIADA);
  return (
    <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={quien} enVivo={{ enQuirofano: carga }}>
      <OficialConectada carga={carga} rutaMesa={RUTA_QUIROFANO_COLEGIADA} yo={captura.personalId} />
    </MarcoPiso>
  );
}
