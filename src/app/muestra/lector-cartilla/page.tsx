import type { Metadata } from "next";
import { MuestraLector } from "./MuestraLector";

export const metadata: Metadata = {
  title: "Lector de cartilla · Muestra · Gestor Directivo",
  robots: { index: false },
};

export default function PaginaLectorCartilla() {
  return (
    <main className="flex min-h-dvh flex-col bg-fondo px-4 sm:px-6">
      <MuestraLector />
    </main>
  );
}
