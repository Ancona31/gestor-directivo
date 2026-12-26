import type { Metadata } from "next";
import { Suspense } from "react";
import { EstadoVacio, MarcaAutoria } from "@/componentes/ui";
import { PestanaSinSesion } from "@/app/CuidaPestana";
import { DEMASIADAS_ENTRADAS } from "@/lib/acceso/configuracion-acceso";

export const metadata: Metadata = {
  title: "Pide el enlace",
  robots: { index: false, follow: false },
};

/**
 * Página única para "sin sesión", "sesión revocada", "enlace no válido" y "demasiados
 * intentos": no revela cuál de ellos fue. Única excepción (`?motivo=limite`): Supabase rechazó la
 * sesión por su límite de inicios anónimos; eso no depende de la persona y se le dice que espere.
 * El motivo se lee dentro de un Suspense: el resto de la página sigue siendo estático.
 */
export default function SinAcceso({ searchParams }: PageProps<"/sin-acceso">) {
  return (
    <>
      <main className="flex flex-1 items-center justify-center p-6">
        <Suspense fallback={null}>
          <AvisoSegunMotivo searchParams={searchParams} />
        </Suspense>
      </main>
      <PestanaSinSesion />
      <MarcaAutoria lugar="entrada" />
    </>
  );
}

async function AvisoSegunMotivo({
  searchParams,
}: {
  searchParams: PageProps<"/sin-acceso">["searchParams"];
}) {
  const { motivo } = await searchParams;
  return <Aviso limite={motivo === "limite"} />;
}

function Aviso({ limite }: { limite: boolean }) {
  return (
    <EstadoVacio
      icono={limite ? "reloj" : "persona"}
      titulo={limite ? "Espera un minuto" : "Pide el enlace a tu jefe de servicio"}
      descripcion={
        limite
          ? DEMASIADAS_ENTRADAS
          : "Para entrar necesitas el enlace vigente de tu servicio. Ábrelo desde este dispositivo."
      }
    />
  );
}
