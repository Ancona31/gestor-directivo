import type { Metadata } from "next";
import { EstadoVacio, MarcaAutoria } from "@/componentes/ui";
import { DEMASIADAS_ENTRADAS } from "@/lib/acceso/configuracion-acceso";

export const metadata: Metadata = {
  title: "Pide el enlace",
  robots: { index: false, follow: false },
};

/**
 * Página única para "sin sesión", "sesión revocada", "enlace no válido" y "demasiados
 * intentos": no revela cuál de ellos fue. Única excepción (`?motivo=limite`): Supabase rechazó la
 * sesión por su límite de inicios anónimos; eso no depende de la persona y se le dice que espere.
 */
export default async function SinAcceso({ searchParams }: PageProps<"/sin-acceso">) {
  const { motivo } = await searchParams;
  const limite = motivo === "limite";
  return (
    <>
      <main className="flex flex-1 items-center justify-center p-6">
        <EstadoVacio
          icono={limite ? "reloj" : "persona"}
          titulo={limite ? "Espera un minuto" : "Pide el enlace a tu jefe de servicio"}
          descripcion={
            limite
              ? DEMASIADAS_ENTRADAS
              : "Para entrar necesitas el enlace vigente de tu servicio. Ábrelo desde este dispositivo."
          }
        />
      </main>
      <MarcaAutoria lugar="entrada" />
    </>
  );
}
