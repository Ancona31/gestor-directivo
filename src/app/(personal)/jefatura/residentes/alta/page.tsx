import type { Metadata } from "next";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { RelojDelServicio } from "../../_componentes/RelojDelServicio";
import { leerGuardias } from "../../datos";
import { AltaPersonal } from "../../plantilla/alta/AltaPersonal";

export const metadata: Metadata = { title: "Alta de residente · Jefatura" };

/** Asistente de pantalla completa: se presenta sin barras de navegación, como en iOS. */
export default function PaginaAlta() {
  return (
    <main
      data-ambiente="administrativo"
      className="lienzo-ambiente flex min-h-dvh flex-col px-4 sm:px-6"
    >
      <Suspense
        fallback={<Esqueleto forma="bloque" className="mx-auto mt-16 h-64 w-full max-w-2xl" />}
      >
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  const { catalogo } = await leerGuardias(1);
  return (
    <RelojDelServicio>
      <AltaPersonal clase="residentes" guardias={catalogo} />
    </RelojDelServicio>
  );
}
