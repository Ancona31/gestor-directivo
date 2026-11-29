import type { Metadata } from "next";
import { PaginaSalida } from "@/componentes/censo/salidas/PaginaSalida";

export const metadata: Metadata = { title: "A cargo de otro servicio · Censo · Gestor Directivo" };

export default function Pagina({ params }: PageProps<"/censo/[estancia]/otro-servicio">) {
  return <PaginaSalida params={params} embudo="otro-servicio" />;
}
