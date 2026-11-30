import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Regresa a Ortopedia · Censo · Gestor Directivo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/regresa">) {
  return <PaginaSalida params={params} embudo="regresa" />;
}
