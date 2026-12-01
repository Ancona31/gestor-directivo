import type { Metadata } from "next";
import { EstadoVacio, MarcaAutoria } from "@/componentes/ui";

export const metadata: Metadata = {
  title: "Pide el enlace",
  robots: { index: false, follow: false },
};

/**
 * Página única para "sin sesión", "sesión revocada", "enlace no válido" y "demasiados
 * intentos": no revela cuál de ellos fue.
 */
export default function SinAcceso() {
  return (
    <>
      <main className="flex flex-1 items-center justify-center p-6">
        <EstadoVacio
          icono="persona"
          titulo="Pide el enlace a tu jefe de servicio"
          descripcion="Para entrar necesitas el enlace vigente de tu servicio. Ábrelo desde este dispositivo."
        />
      </main>
      <MarcaAutoria lugar="entrada" />
    </>
  );
}
