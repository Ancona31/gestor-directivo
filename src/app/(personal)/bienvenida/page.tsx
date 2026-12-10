import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Esqueleto, MarcaAutoria } from "@/componentes/ui";
import { destinoTrasCanje, RUTA_DESBLOQUEAR, RUTA_SIN_ACCESO } from "@/lib/acceso/canje";
import { clienteServidor } from "@/lib/datos/servidor";
import { estadoDispositivo } from "@/lib/datos/sesion";
import { Bienvenida } from "./Bienvenida";

export const metadata: Metadata = { title: "Bienvenida" };

/**
 * Primer ingreso (docs/especificacion/acceso.md §3.4): quien entró con el código de su hoja crea
 * su PIN de 6, activa su huella o cara y listo. El proxy trae aquí a toda sesión del acceso nuevo
 * que aún no tiene PIN de 6. (La foto de perfil, entre el PIN y la huella, llega en la tanda 3.)
 */
export default function PaginaBienvenida() {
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
  if (estado.estado !== "vigente") redirect(RUTA_DESBLOQUEAR);
  const destino = destinoTrasCanje(estado.ambito, estado.personaId);
  if (estado.tienePin6) redirect(destino);
  return (
    <Bienvenida
      nombre={estado.personaNombre ?? ""}
      destino={destino}
      recordado={estado.recordado}
      tienePasskey={estado.tienePasskey}
    />
  );
}
