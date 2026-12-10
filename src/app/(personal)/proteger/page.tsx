import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Esqueleto, MarcaAutoria } from "@/componentes/ui";
import { destinoTrasCanje, RUTA_SIN_ACCESO } from "@/lib/acceso/canje";
import { clienteServidor } from "@/lib/datos/servidor";
import { estadoDispositivo } from "@/lib/datos/sesion";
import { Proteger } from "./Proteger";

export const metadata: Metadata = { title: "Protege tu teléfono" };

/** Al dar de alta un dispositivo personal: huella, cara o código del equipo (o PIN si no hay). */
export default function PaginaProteger() {
  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-gutter py-10">
        <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
          <Contenido />
        </Suspense>
      </main>
      <MarcaAutoria lugar="entrada" />
    </>
  );
}

async function Contenido() {
  await connection();
  const estado = await estadoDispositivo(await clienteServidor()).catch(() => null);
  if (!estado?.nombreFijo || estado.estado === "cerrada") redirect(RUTA_SIN_ACCESO);
  if (estado.estado === "bloqueada" || estado.estado === "requiere_pin") redirect("/desbloquear");
  // Directo a su pantalla (/hoy para el personal): /inicio solo reenviaba allá con una redirección
  // del cliente que llegaba tarde, y con la máquina ocupada chocaba con lo siguiente
  // (f1-cierre-piso: el latido de esa navegación tardía rejuvenecía la sesión ya bloqueada).
  const destino = destinoTrasCanje(estado.ambito, estado.personaId);
  if (estado.tienePasskey && estado.tienePin) redirect(destino);
  return (
    <Proteger
      destino={destino}
      nombre={estado.personaNombre ?? ""}
      tienePasskey={estado.tienePasskey}
      tienePin={estado.tienePin}
    />
  );
}
