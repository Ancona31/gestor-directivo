import type { Metadata } from "next";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { grupoQuirofano } from "@/lib/navegacion/configuracion";
import {
  leerContexto,
  MarcoConfiguracion,
} from "../../../quirofano/configuracion/_configuracion/Marco";
import { SalasYTurnos } from "../../../quirofano/configuracion/_configuracion/SalasYTurnos";
import { PaginaDelJefe } from "../../_comun/piezas";
import { PantallaQuirofano } from "../_grupo";

const GRUPO = grupoQuirofano("salas");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/**
 * Quirófano › Salas y turnos del quirófano: la misma pieza de Quirófano (Q1P), con su puerta de
 * siempre (estreno, servicio anfitrión), dentro del marco de Configuración.
 */
export default function Pagina() {
  return (
    <PaginaDelJefe activo={GRUPO.href} titulo={GRUPO.etiqueta} siNoEsJefe={RUTA_QUIROFANO}>
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const ctx = await leerContexto();
  return (
    <MarcoConfiguracion
      seccion="salas"
      ctx={ctx}
      subtitulo={GRUPO.etiqueta}
      marco={(cuerpo) => <PantallaQuirofano grupo="salas">{cuerpo}</PantallaQuirofano>}
    >
      {(config) => <SalasYTurnos inicial={config} />}
    </MarcoConfiguracion>
  );
}
