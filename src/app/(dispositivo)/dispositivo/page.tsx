import type { Metadata } from "next";
import { Suspense } from "react";
import { EstadoVacio, Esqueleto } from "@/componentes/ui";
import { exigirSesion } from "@/lib/datos/exigir-sesion";

export const metadata: Metadata = {
  title: "Dispositivo · Gestor Directivo",
  robots: { index: false, follow: false },
};

/**
 * Marcador de los ámbitos kiosko (tablet de turnos) y pantalla (tele): exige una sesión
 * vigente de esos ámbitos y no muestra ningún dato.
 */
export default function PaginaDispositivo() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Suspense fallback={<Esqueleto forma="bloque" className="h-40 w-full max-w-sm" />}>
        <Marcador />
      </Suspense>
    </main>
  );
}

async function Marcador() {
  await exigirSesion({ conNombre: false });
  return (
    <EstadoVacio
      titulo="Este dispositivo no tiene pantallas todavía"
      descripcion="El enlace quedó registrado. Cuando haya algo que mostrar aquí, aparecerá solo."
    />
  );
}
