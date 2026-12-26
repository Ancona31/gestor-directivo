import type { Metadata } from "next";
import { SalasYHorario } from "@/componentes/quirofano/mesa/configuracion/SalasYHorario";
import { leerVersionQuirofano } from "@/lib/datos/quirofano/en-vivo";
import { leerSalasMesa } from "@/lib/datos/quirofano/mesa/configuracion";
import { leerConfiguracionMesa } from "@/lib/datos/quirofano/mesa/lecturas";
import { sumarDias } from "@/lib/dominio/quirofano/dia";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { grupoQuirofano } from "@/lib/navegacion/configuracion";
import { EnVivoConfiguracion } from "../../../quirofano/configuracion/_configuracion/EnVivoConfiguracion";
import {
  leerContexto,
  MarcoConfiguracion,
} from "../../../quirofano/configuracion/_configuracion/Marco";
import { PaginaDelJefe } from "../../_comun/piezas";
import { PantallaQuirofano } from "../_grupo";

const GRUPO = grupoQuirofano("salas");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/**
 * Quirófano › Salas y horario (S5; miservicio-decisiones §11): UNA sola configuración de salas para
 * «Mi servicio» y la mesa (horario del hospital, reglas y cada sala). Reemplaza a «Salas y turnos
 * del quirófano / De quién es en "Mi servicio"» (sala fija, semana tipo, excepciones para prestar,
 * preparación de 45 min) y a lo que de esto había en Colegiada. Todo jefe o suplente la ve una vez
 * estrenado el quirófano; la editan la jefatura del anfitrión y los moderadores (lo decide la base
 * en cada guardado); agregar, renombrar y quitar salas, solo la jefatura del anfitrión. El moderador
 * sin jefatura llega a la misma pieza por /colegiada/configuracion.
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
  // Antes que los datos: lo que cambie mientras se leen también se nota al compararla.
  // El rango es por los cierres por fecha: de hoy a lo más que cuenta la huella (62 días).
  const desde = ctx.config?.hoy ?? "";
  const hasta = desde && sumarDias(desde, 62);
  const huella = await leerVersionQuirofano(ctx.cliente, desde, hasta);
  const [config, salas] = ctx.config?.estrenado
    ? await Promise.all([leerConfiguracionMesa(ctx.cliente), leerSalasMesa(ctx.cliente)])
    : [null, []];
  return (
    <MarcoConfiguracion
      seccion="salas"
      ctx={ctx}
      subtitulo={GRUPO.etiqueta}
      abierta
      marco={(cuerpo) => <PantallaQuirofano grupo="salas">{cuerpo}</PantallaQuirofano>}
    >
      {(c) => (
        <>
          <EnVivoConfiguracion huella={huella} desde={desde} hasta={hasta} />
          <SalasYHorario inicial={{ config, salas }} gestionaSalas={c.puedeConfigurar} />
        </>
      )}
    </MarcoConfiguracion>
  );
}
