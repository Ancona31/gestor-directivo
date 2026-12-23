import type { Metadata } from "next";
import { leerConfigTurnos } from "@/lib/dominio/turnos";
import { NOMBRE_HORARIO_JEFATURA, RUTA_HORARIO_JEFATURA } from "@/lib/navegacion/configuracion";
import { leerConfiguracion, leerTurnosDeHoy } from "../../../jefatura/datos";
import { Turnos } from "../../../jefatura/turnos/Turnos";
import { PaginaDelJefe } from "../../_comun/piezas";

export const metadata: Metadata = { title: `${NOMBRE_HORARIO_JEFATURA} · Configuración` };

/** Hospital e identidad › Horario de atención de la jefatura (la pantalla de antes «Turnos»). */
export default function PaginaHorario() {
  return (
    <PaginaDelJefe activo={RUTA_HORARIO_JEFATURA} titulo={NOMBRE_HORARIO_JEFATURA}>
      <Contenido />
    </PaginaDelJefe>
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
