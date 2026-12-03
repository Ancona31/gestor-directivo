import type { Metadata } from "next";
import { Suspense } from "react";
import { IDENTIDAD_VACIA } from "@/lib/dominio/identidad";
import { leerIdentidad } from "@/lib/servidor/identidad";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { jefeDeLaPeticion } from "../datos";
import { Identidad } from "./Identidad";

export const metadata: Metadata = { title: "Identidad de la unidad · Jefatura" };

export default function PaginaIdentidad() {
  return (
    <MarcoJefatura activo="/jefatura/identidad">
      <Suspense fallback={<CargandoPantalla titulo="Identidad de la unidad" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  const { cliente } = await jefeDeLaPeticion();
  const identidad = (await leerIdentidad(cliente)) ?? IDENTIDAD_VACIA;
  return <Identidad identidad={identidad} />;
}
