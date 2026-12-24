import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { RUTA_COLEGIADA } from "@/lib/acceso/colegiada";
import { exigirGrupo } from "@/lib/datos/acceso";
import { cargarOficial } from "@/lib/datos/quirofano/mesa/oficial";
import { RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import { OficialConectada } from "../../../quirofano/colegiada/OficialConectada";
import { conJefatura } from "../../_quirofano/MarcoQuirofanoColegiada";

export const metadata: Metadata = { title: "Programación oficial" };

const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);

/** Programación oficial del moderador sin jefatura: la misma pantalla, desde su mesa. */
export default function PaginaOficialTablero({
  searchParams,
}: PageProps<"/colegiada/tablero/oficial">) {
  return (
    <main className="flex min-h-dvh flex-col">
      <Suspense
        fallback={
          <Esqueleto forma="bloque" className="h-64 w-full" etiqueta="Cargando la programación" />
        }
      >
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
  const [{ cliente, contexto }, busqueda] = await Promise.all([
    exigirGrupo(["moderador", "jefe"]),
    searchParams,
  ]);
  const pedido = { dia: texto(busqueda.dia), semana: texto(busqueda.semana) };
  if (conJefatura(contexto))
    redirect(
      `${RUTA_QUIROFANO_COLEGIADA}/oficial${pedido.dia ? `?dia=${encodeURIComponent(pedido.dia)}` : ""}`,
    );
  const carga = await cargarOficial(cliente, pedido);
  if (!carga) redirect(`${RUTA_COLEGIADA}/tablero`);
  return (
    <OficialConectada
      carga={carga}
      rutaMesa={`${RUTA_COLEGIADA}/tablero`}
      yo={contexto.personalId}
    />
  );
}
