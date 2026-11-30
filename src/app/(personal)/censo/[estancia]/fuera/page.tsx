import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Sale de la unidad · Censo · Gestor Directivo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/fuera">) {
  return <PaginaSalida params={params} embudo="fuera" />;
}
