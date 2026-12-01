import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Cambiar estado · Censo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/estado">) {
  return <PaginaSalida params={params} embudo="estado" />;
}
