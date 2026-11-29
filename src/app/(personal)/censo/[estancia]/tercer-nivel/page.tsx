import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "Envío a tercer nivel · Censo · Gestor Directivo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/tercer-nivel">) {
  return <PaginaSalida params={params} embudo="tercer-nivel" />;
}
