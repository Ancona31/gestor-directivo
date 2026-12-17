import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { EmbudoPendiente } from "@/componentes/quirofano/pendientes/EmbudoPendiente";
import { RUTA_COLEGIADA } from "@/lib/acceso/colegiada";
import { exigirGrupo } from "@/lib/datos/acceso";
import { leerMisPendientes } from "@/lib/datos/quirofano/colegiada-pendientes-operaciones";

export const metadata: Metadata = { title: "Anotar cirugía" };

/**
 * «Anotar cirugía» del médico de la colegiada (E4K): sus cirugías sin fecha, para programarlas
 * después en el tablero colegiado. `?editar=<id>` edita una de las pendientes de su servicio. Quien
 * no anota pendientes (asistente, sin servicio del hospital, moderador) vuelve a la colegiada.
 */
export default function PaginaAnotarCirugia({ searchParams }: PageProps<"/colegiada/anotar">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-gutter py-6">
      <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ cliente, contexto }, busqueda] = await Promise.all([
    exigirGrupo(["colegiada_medico"]),
    searchParams,
  ]);
  const datos = await leerMisPendientes(cliente);
  if (!datos) redirect(RUTA_COLEGIADA);
  const idEditar = typeof busqueda.editar === "string" ? busqueda.editar : null;
  const editar = idEditar ? (datos.pendientes.find((p) => p.id === idEditar) ?? null) : null;
  if (idEditar && (!editar || editar.solicitada)) redirect(RUTA_COLEGIADA);
  return (
    <EmbudoPendiente
      // Cada visita empieza en limpio (Next 16 conserva el estado de la pantalla al volver).
      key={`${editar?.id ?? "nueva"}:${crypto.randomUUID()}`}
      servicio={datos.servicio}
      hoy={datos.hoy}
      cirujanoInicial={contexto.nombre}
      cirujanos={datos.pendientes.map((p) => p.cirujano)}
      anotadasHoy={datos.anotadasHoy}
      pendientesInicial={datos.pendientes.length}
      editar={editar}
    />
  );
}
