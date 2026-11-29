import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Actualizar hoy · Censo · Gestor Directivo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/actualizar">) {
  return <PaginaSalida params={params} embudo="actualizar" />;
}
