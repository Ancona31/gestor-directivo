import type { Metadata } from "next";
import { Suspense } from "react";
import { leerConfigTurnos } from "@/lib/dominio/turnos";
import { NOMBRE_HORARIO_JEFATURA } from "@/lib/navegacion/configuracion";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { leerConfiguracion, leerTurnosDeHoy } from "../datos";
import { Turnos } from "./Turnos";

export const metadata: Metadata = { title: "Horario de atención de la jefatura" };

export default function PaginaTurnos() {
  return (
    <MarcoJefatura activo="/jefatura/turnos">
      <Suspense fallback={<CargandoPantalla titulo={NOMBRE_HORARIO_JEFATURA} />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  const [config, turnos] = await Promise.all([leerConfiguracion(), leerTurnosDeHoy()]);
  return (
    <Turnos
      version={config?.version ?? 0}
      config={leerConfigTurnos(config?.turnos_atencion)}
      turnos={turnos}
    />
  );
}
