import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Egreso · Censo" };

export default function Pagina({ params, searchParams }: PageProps<"/censo/[estancia]/egreso">) {
  return <PaginaSalida params={params} embudo="egreso" busqueda={searchParams} />;
}
