import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Iniciar protocolo quirúrgico · Censo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/iniciar-protocolo">) {
  return <PaginaSalida params={params} embudo="iniciar-protocolo" />;
}
