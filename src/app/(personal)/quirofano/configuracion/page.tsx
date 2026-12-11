import type { Metadata } from "next";
import { leerContexto, MarcoConfiguracion, PaginaConfiguracion } from "./_configuracion/Marco";
import { SalasYTurnos } from "./_configuracion/SalasYTurnos";

export const metadata: Metadata = { title: "Salas y turnos · Quirófano" };

/** Quirófano › Configuración › Salas y turnos (Q1P; maqueta quirofano-colegiada.html, `cfgSalas`). */
export default function Pagina() {
  return (
    <PaginaConfiguracion>
      <Contenido />
    </PaginaConfiguracion>
  );
}

async function Contenido() {
  const ctx = await leerContexto();
  return (
    <MarcoConfiguracion seccion="salas" ctx={ctx} subtitulo="Salas y turnos del hospital">
      {(config) => <SalasYTurnos inicial={config} />}
    </MarcoConfiguracion>
  );
}
