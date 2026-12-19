import type { Metadata } from "next";
import { Suspense } from "react";
import { EstadoVacio, Esqueleto } from "@/componentes/ui";
import { exigirGrupo } from "@/lib/datos/acceso";
import { leerMesaSemana } from "@/lib/datos/quirofano/mesa/lecturas";
import { hoyEnZona } from "@/lib/dominio/censo/alta";
import { esFecha, lunesDe } from "@/lib/dominio/quirofano/dia";
import { MarcoQuirofanoColegiada } from "../_quirofano/MarcoQuirofanoColegiada";
import { PorAutorizarModerador } from "./PorAutorizarModerador";
import "@/componentes/quirofano/quirofano.css";
import "@/app/(personal)/quirofano/configuracion/_configuracion/configuracion.css";

export const metadata: Metadata = { title: "Por autorizar y programación oficial" };

/**
 * Lo del moderador después del cierre de la junta (mesa de la colegiada, P4): sus avisos, la
 * bandeja «Por autorizar» (lo que un jefe apartó, movió o liberó), el cierre y el acta de la junta y
 * la programación oficial de la semana. `?semana=AAAA-MM-DD` (un lunes). Solo moderadores: la base
 * no le da nada de esto a nadie más. La mesa (P1) monta las mismas piezas.
 */
export default function Pagina({ searchParams }: PageProps<"/colegiada/autorizar">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 p-gutter py-6">
      <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ cliente }, busqueda] = await Promise.all([
    exigirGrupo(["colegiada_medico", "colegiada_asistente", "moderador", "jefe"]),
    searchParams,
  ]);
  const pedida = typeof busqueda.semana === "string" ? busqueda.semana : null;
  const lunes = lunesDe(pedida && esFecha(pedida) ? pedida : hoyEnZona(new Date()));
  const lectura = await leerMesaSemana(cliente, { lunes });
  return (
    <MarcoQuirofanoColegiada titulo="Por autorizar y oficial" actual="autorizar">
      {lectura?.rol === "moderador" ? (
        <PorAutorizarModerador lectura={lectura} />
      ) : (
        <EstadoVacio
          icono="candado"
          titulo="Solo para moderadores"
          descripcion="Lo que se autoriza después del cierre, el acta y la programación oficial los ven los moderadores."
        />
      )}
    </MarcoQuirofanoColegiada>
  );
}
