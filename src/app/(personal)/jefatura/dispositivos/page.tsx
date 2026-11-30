import type { Metadata } from "next";
import { Suspense } from "react";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { leerDispositivos } from "../datos";
import { Dispositivos } from "./Dispositivos";

export const metadata: Metadata = { title: "Dispositivos · Jefatura · Gestor Directivo" };

export default function PaginaDispositivos() {
  return (
    <MarcoJefatura activo="/jefatura/dispositivos">
      <Suspense fallback={<CargandoPantalla titulo="Dispositivos" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  return <Dispositivos dispositivos={await leerDispositivos()} />;
}
