import type { Metadata } from "next";
import { ConfiguracionMesa } from "@/componentes/quirofano/mesa/configuracion/ConfiguracionMesa";
import { EstadoVacio } from "@/componentes/ui";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { leerConfiguracionMesa } from "@/lib/datos/quirofano/mesa/lecturas";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { grupoQuirofano } from "@/lib/navegacion/configuracion";
import { ActasYEnlace } from "../../../quirofano/configuracion/_configuracion/ActasYEnlace";
import { CicloColegiada } from "../../../quirofano/configuracion/_configuracion/CicloColegiada";
import { EnVivoConfiguracion } from "../../../quirofano/configuracion/_configuracion/EnVivoConfiguracion";
import {
  leerContexto,
  MarcoConfiguracion,
} from "../../../quirofano/configuracion/_configuracion/Marco";
import { PaginaDelJefe } from "../../_comun/piezas";
import { PantallaQuirofano } from "../_grupo";

const GRUPO = grupoQuirofano("colegiada");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/**
 * Quirófano › Colegiada: lo de la junta en un solo lugar. De arriba abajo: la junta (días, horas y
 * ciclo), un renglón que lleva a «Salas y horario» (el horario del hospital, las reglas de los
 * espacios y las salas ya no se repiten aquí: S5, una sola configuración de salas), los servicios de
 * apoyo, los iconos y siglas, y las actas con el enlace público. Todo jefe o suplente la ve; la
 * editan los moderadores y la jefatura del anfitrión (lo decide la base en cada guardado). El
 * moderador sin jefatura llega a lo mismo por /colegiada/configuracion.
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
  const [estado, mesa] = ctx.config?.estrenado
    ? await Promise.all([
        leerEstadoColegiada(ctx.cliente).catch(() => null),
        Promise.all([leerConfiguracionMesa(ctx.cliente)]),
      ])
    : [null, null];
  return (
    <MarcoConfiguracion
      seccion="colegiada"
      ctx={ctx}
      subtitulo={GRUPO.etiqueta}
      abierta
      marco={(cuerpo) => <PantallaQuirofano grupo="colegiada">{cuerpo}</PantallaQuirofano>}
    >
      {() => (
        <div className="flex flex-col gap-8" data-configuracion-colegiada="">
          <EnVivoConfiguracion {...ctx.vigilado} />
          {estado ? (
            <CicloColegiada inicial={estado} enVivo />
          ) : (
            <EstadoVacio
              icono="candado"
              titulo="No se pudo abrir la junta"
              descripcion="Tu sesión no ve la colegiada del hospital."
            />
          )}
          <ConfiguracionMesa
            inicial={{ config: mesa?.[0] ?? null, salas: [] }}
            rutaSalas={grupoQuirofano("salas").href}
          />
          {estado ? <ActasYEnlace cliente={ctx.cliente} estado={estado} /> : null}
        </div>
      )}
    </MarcoConfiguracion>
  );
}
