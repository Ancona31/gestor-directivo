import type { Metadata } from "next";
import { Suspense } from "react";
import { PersonasDeLaColegiada } from "@/app/(personal)/quirofano/configuracion/_configuracion/PersonasDeLaColegiada";
import { Esqueleto } from "@/componentes/ui";
import { exigirGrupo } from "@/lib/datos/acceso";
import { MarcoQuirofanoColegiada } from "../_quirofano/MarcoQuirofanoColegiada";
import "@/componentes/quirofano/quirofano.css";
import "@/app/(personal)/quirofano/configuracion/_configuracion/configuracion.css";

export const metadata: Metadata = { title: "Personas de la colegiada" };

/**
 * Personas de la colegiada para el moderador que no tiene jefatura (E4C): el mismo panel de
 * Quirófano › Configuración › Personas. La base decide (solo el moderador lee el directorio).
 */
export default function Pagina() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 p-gutter py-6">
      <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  const { cliente } = await exigirGrupo(["moderador", "jefe"]);
  return (
    <MarcoQuirofanoColegiada titulo="Personas de la colegiada" actual="personas">
      <PersonasDeLaColegiada cliente={cliente} />
    </MarcoQuirofanoColegiada>
  );
}
