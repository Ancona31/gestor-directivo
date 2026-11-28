import type { Metadata } from "next";

import { Demostracion } from "./Demostracion";
import "./muestra.css";

export const metadata: Metadata = {
  title: "Muestra del calendario · Gestor Directivo",
  description: "Página de muestra con datos ficticios del calendario y la rejilla de quirófano.",
  robots: { index: false, follow: false },
};

export default function MuestraCalendario() {
  return (
    <main className="muestra-pagina">
      <header className="muestra-cabecera">
        <h1>Calendario y quirófano</h1>
        <p>
          Página de muestra con <strong>datos ficticios</strong>. Ningún nombre corresponde a una persona real.
        </p>
      </header>
      <Demostracion />
    </main>
  );
}
