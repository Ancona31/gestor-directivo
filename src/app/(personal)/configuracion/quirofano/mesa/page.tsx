import type { Metadata } from "next";
import { ConfiguracionMesa } from "@/componentes/quirofano/mesa/configuracion/ConfiguracionMesa";
import { leerSalasMesa } from "@/lib/datos/quirofano/mesa/configuracion";
import { leerConfiguracionMesa } from "@/lib/datos/quirofano/mesa/lecturas";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { grupoQuirofano } from "@/lib/navegacion/configuracion";
import {
  leerContexto,
  MarcoConfiguracion,
} from "../../../quirofano/configuracion/_configuracion/Marco";
import { PaginaDelJefe } from "../../_comun/piezas";
import { PantallaQuirofano } from "../_grupo";

const GRUPO = grupoQuirofano("mesa");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/**
 * Quirófano › Mesa de la colegiada (P5): horario del hospital por turno, reglas de los espacios,
 * salas, servicios de apoyo e iconos. Todo jefe o suplente la ve; la editan los moderadores y la
 * jefatura del anfitrión (lo decide la base en cada guardado).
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
  const datos = ctx.config?.estrenado
    ? await Promise.all([leerConfiguracionMesa(ctx.cliente), leerSalasMesa(ctx.cliente)])
    : null;
  return (
    <MarcoConfiguracion
      seccion="colegiada"
      ctx={ctx}
      subtitulo={GRUPO.etiqueta}
      abierta
      marco={(cuerpo) => <PantallaQuirofano grupo="mesa">{cuerpo}</PantallaQuirofano>}
    >
      {() => (
        <ConfiguracionMesa inicial={{ config: datos?.[0] ?? null, salas: datos?.[1] ?? [] }} />
      )}
    </MarcoConfiguracion>
  );
}
