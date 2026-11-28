import type { Metadata } from "next";
import { Ingreso } from "./Ingreso";

export const metadata: Metadata = {
  title: "Ingreso de prueba · Muestra · Gestor Directivo",
  robots: { index: false },
};

/** Asistente de pantalla completa: se presenta sin barras de navegación, como en iOS. */
export default function PaginaIngreso() {
  return (
    <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col px-4 sm:px-6">
      <Ingreso />
    </main>
  );
}
