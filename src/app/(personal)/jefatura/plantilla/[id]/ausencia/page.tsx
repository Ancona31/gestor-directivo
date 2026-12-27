import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { leerPersonaParaAusencia } from "@/lib/datos/jefatura/lecturas";
import { fechaEn } from "@/lib/dominio/fechas";
import { rutaFichaPersona } from "@/lib/navegacion/configuracion";
import { jefeDeLaPeticion } from "../../../datos";
import { RegistrarAusencia } from "./RegistrarAusencia";

export const metadata: Metadata = { title: "Ausencia · Jefatura" };

export default function PaginaAusencia({
  params,
  searchParams,
}: PageProps<"/jefatura/plantilla/[id]/ausencia">) {
  return (
    <main
      data-ambiente="administrativo"
      className="lienzo-ambiente flex min-h-dvh flex-col px-4 sm:px-6"
    >
      <Suspense
        fallback={<Esqueleto forma="bloque" className="mx-auto mt-16 h-64 w-full max-w-2xl" />}
      >
        <Contenido params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Contenido({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { volver } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { cliente, jefe } = await jefeDeLaPeticion();
  const data = await leerPersonaParaAusencia(cliente, id);
  if (!data || !data.activo) notFound();
  return (
    <RegistrarAusencia
      persona={{ id: data.id, nombre: data.nombre_completo, esBase: data.tipo === "medico_base" }}
      hoy={fechaEn(new Date(), jefe.zonaHoraria)}
      desdeGuardias={volver === "guardias"}
      // Desde la ficha de Configuración › Personas y acceso: de vuelta a ella.
      volverA={
        volver === "configuracion"
          ? rutaFichaPersona(data.tipo === "medico_base" ? "medico_base" : "residente", data.id)
          : undefined
      }
    />
  );
}
