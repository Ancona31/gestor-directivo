import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Salida del operado · Censo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/salida">) {
  return <PaginaSalida params={params} embudo="salida" />;
}
