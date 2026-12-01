import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Traslado a otra unidad · Censo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/tercer-nivel">) {
  return <PaginaSalida params={params} embudo="tercer-nivel" />;
}
