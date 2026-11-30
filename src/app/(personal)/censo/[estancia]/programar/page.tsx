import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Programar cirugía · Censo · Gestor Directivo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/programar">) {
  return <PaginaSalida params={params} embudo="programar" />;
}
