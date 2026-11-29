import type { Metadata } from "next";
import { Suspense } from "react";
import { fechaMerida } from "@/lib/dominio/fechas";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { leerRol } from "../datos";
import { Rol } from "./Rol";

export const metadata: Metadata = { title: "Rol de médico tratante · Jefatura · Gestor Directivo" };

export default function PaginaRol() {
  return (
    <MarcoJefatura activo="/jefatura/rol">
      <Suspense fallback={<CargandoPantalla titulo="Rol" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  const lugares = await leerRol();
  return <Rol lugares={lugares} hoy={fechaMerida(new Date())} />;
}
