import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Completar ingreso · Censo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/completar">) {
  return <PaginaSalida params={params} embudo="completar" />;
}
