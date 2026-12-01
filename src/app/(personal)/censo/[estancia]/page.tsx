import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { capturaDeLaPeticion } from "../../_piso/datos";

export const metadata: Metadata = { title: "Censo" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * /censo/<estancia>: enlace directo a la ficha (abre el censo con ella). Cualquier otra palabra
 * no existe (las rutas fijas, como ingresar, tienen prioridad): no se encontró.
 */
export default function PaginaEstancia({ params }: PageProps<"/censo/[estancia]">) {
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

async function Contenido({
  params,
}: {
  params: Promise<{ estancia: string }>;
}): Promise<React.ReactNode> {
  const { estancia } = await params;
  await capturaDeLaPeticion();
  if (UUID.test(estancia)) redirect(`/censo?paciente=${estancia}`);
  notFound();
}
