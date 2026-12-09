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
 * Desbloqueo (0080–0081, 0802): el teléfono con su huella o cara (o su PIN si no tiene), y la
 * computadora del piso con nombre (se escribe y se elige entre las coincidencias, nunca de una
 * lista completa) + PIN. La base no reconoce la sesión hasta que se desbloquea.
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

  // Tras 30 días sin entrar en este equipo (0803) solo lo abre el PIN, aunque tenga huella.
  const requierePin = estado.estado === "requiere_pin";
  return (
    <Desbloquear
      modo={
        estado.compartida
          ? "piso"
          : estado.tienePasskey && !requierePin
            ? "passkey"
            : estado.tienePin || requierePin
              ? "pin"
              : "sin_proteccion"
      }
      nombre={estado.personaNombre}
      siguiente={destino}
      porPersona={estado.porPersona}
      requierePin={requierePin}
      tienePasskey={estado.tienePasskey}
    />
  );
}
