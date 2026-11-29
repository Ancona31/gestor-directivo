import type { Metadata } from "next";
import { Demostracion } from "./Demostracion";

export const metadata: Metadata = {
  title: "Embudo guiado · Muestra · Gestor Directivo",
  robots: { index: false },
};

export default function PaginaEmbudo() {
  return (
    <main className="flex min-h-dvh flex-col bg-fondo px-4 sm:px-6">
      <Demostracion />
    </main>
  );
}
