import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "¿Va a requerir cirugía? · Censo · Gestor Directivo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/requiere-cirugia">) {
  return <PaginaSalida params={params} embudo="requiere-cirugia" />;
}
