import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Esqueleto, MarcaAutoria } from "@/componentes/ui";
import { destinoTrasDesbloquear, RUTA_SIN_ACCESO } from "@/lib/acceso/canje";
import { clienteServidor } from "@/lib/datos/servidor";
import { estadoDispositivo } from "@/lib/datos/sesion";
import { Desbloquear } from "./Desbloquear";

export const metadata: Metadata = { title: "Desbloquear" };

/**
 * Desbloqueo (0080–0081): el teléfono con su huella o cara (o su PIN si no tiene), y la
 * computadora del piso con nombre + PIN. La base no reconoce la sesión hasta que se desbloquea.
 */
export default function PaginaDesbloquear({ searchParams }: PageProps<"/desbloquear">) {
  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-gutter py-10">
        <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
          <Contenido searchParams={searchParams} />
        </Suspense>
      </main>
      <MarcaAutoria lugar="entrada" />
    </>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const parametros = await searchParams;
  const siguiente = destinoTrasDesbloquear(
    typeof parametros.siguiente === "string" ? parametros.siguiente : null,
  );
  const cliente = await clienteServidor();
  const estado = await estadoDispositivo(cliente).catch(() => null);
  if (!estado || estado.estado === "cerrada") redirect(RUTA_SIN_ACCESO);
  const destino = estado.compartida && siguiente === "/inicio" ? "/hoy" : siguiente;
  if (estado.estado === "vigente") redirect(destino);

  let personas: { id: string; nombre: string; tipo: string; detalle: string | null }[] = [];
  if (estado.compartida) {
    const { data } = await cliente.schema("app").rpc("personal_para_piso");
    personas = (data ?? []).map((p) => ({
      id: p.id,
      nombre: p.nombre_completo,
      tipo: p.tipo,
      detalle: p.detalle,
    }));
  }
  return (
    <Desbloquear
      modo={
        estado.compartida
          ? "piso"
          : estado.tienePasskey
            ? "passkey"
            : estado.tienePin
              ? "pin"
              : "sin_proteccion"
      }
      nombre={estado.personaNombre}
      personas={personas}
      siguiente={destino}
    />
  );
}
