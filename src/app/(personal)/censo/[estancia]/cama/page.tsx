import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Cambio de cama · Censo · Gestor Directivo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/cama">) {
  return <PaginaSalida params={params} embudo="cama" />;
}
