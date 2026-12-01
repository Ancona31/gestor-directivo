import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Regresó · Censo · Gestor Directivo" };

export default function Pagina({
  params,
  searchParams,
}: PageProps<"/censo/[estancia]/regreso">) {
  return <PaginaSalida params={params} embudo="regreso" busqueda={searchParams} />;
}
