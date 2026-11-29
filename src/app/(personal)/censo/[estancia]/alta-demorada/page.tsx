import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Alta demorada · Censo · Gestor Directivo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/alta-demorada">) {
  return <PaginaSalida params={params} embudo="alta-demorada" />;
}
