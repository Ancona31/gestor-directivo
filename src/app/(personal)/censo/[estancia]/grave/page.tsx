import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Marcar grave · Censo · Gestor Directivo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/grave">) {
  return <PaginaSalida params={params} embudo="grave" />;
}
