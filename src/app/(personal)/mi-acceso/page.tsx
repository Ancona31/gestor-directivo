import type { Metadata } from "next";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { leerMiAcceso } from "./datos";
import { MiAcceso } from "./MiAcceso";

export const metadata: Metadata = { title: "Mi cuenta" };

/**
 * «Mi acceso» (docs/especificacion/acceso.md §6 bis; maqueta H1): la foto, el PIN, la huella o cara
 * de este equipo, los equipos propios, bloquear ahora y cerrar todos los accesos. Desde el equipo
 * propio desbloqueado; la base decide de quién es todo (0806).
 */
export default function PaginaMiAcceso() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 p-gutter py-8">
      <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  // «Mi cuenta» (Configuración, entrega 2A): el proveedor sigue aquí, con el nombre nuevo.
  return <MiAcceso {...await leerMiAcceso()} titulo="Mi cuenta" />;
}
