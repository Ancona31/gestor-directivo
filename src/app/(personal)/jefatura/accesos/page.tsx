import type { Metadata } from "next";
import { Suspense } from "react";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { leerDispositivos } from "../datos";
import { Accesos } from "./Accesos";

export const metadata: Metadata = { title: "Dispositivos · Jefatura · Gestor Directivo" };

export default function PaginaAccesos() {
  return (
    <MarcoJefatura activo="/jefatura">
      <Suspense fallback={<CargandoPantalla titulo="Dispositivos" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  return <Accesos dispositivos={await leerDispositivos()} />;
}
