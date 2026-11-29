import type { Metadata } from "next";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { capturaDeLaPeticion } from "../../../_piso/datos";
import { Proximamente } from "../../../_piso/Proximamente";

export const metadata: Metadata = { title: "Censo · Gestor Directivo" };

/**
 * Embudos del paciente que aún no están en esta rama (salida, egreso, actualización diaria,
 * cambio de cama…): "Próximamente" claro, sin romper. Cuando un embudo existe como ruta fija
 * (p. ej. /censo/[estancia]/protocolo), Next la prefiere a esta.
 */
export default function PaginaEmbudo({ params }: PageProps<"/censo/[estancia]/[embudo]">) {
  return (
    <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
      <Suspense
        fallback={<Esqueleto forma="bloque" className="mx-auto mt-16 h-64 w-full max-w-2xl" />}
      >
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: Promise<{ estancia: string; embudo: string }> }) {
  const { estancia, embudo } = await params;
  await capturaDeLaPeticion();
  return <Proximamente clave={embudo} paciente={estancia} />;
}
