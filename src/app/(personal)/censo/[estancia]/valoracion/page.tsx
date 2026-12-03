import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Valoración · Censo" };

/** «No apto», «¿Qué contestó …?» y «Agregar algo que pidieron» (?pendiente=…&modo=agregar). */
export default function Pagina({
  params,
  searchParams,
}: PageProps<"/censo/[estancia]/valoracion">) {
  return <PaginaSalida params={params} embudo="valoracion" busqueda={searchParams} />;
}
