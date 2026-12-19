import type { Metadata } from "next";
import { ConfiguracionMesa } from "@/componentes/quirofano/mesa/configuracion/ConfiguracionMesa";
import { EstadoVacio } from "@/componentes/ui";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { leerSalasMesa } from "@/lib/datos/quirofano/mesa/configuracion";
import { leerConfiguracionMesa } from "@/lib/datos/quirofano/mesa/lecturas";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { grupoQuirofano } from "@/lib/navegacion/configuracion";
import { ActasYEnlace } from "../../../quirofano/configuracion/_configuracion/ActasYEnlace";
import { CicloColegiada } from "../../../quirofano/configuracion/_configuracion/CicloColegiada";
import {
  leerContexto,
  MarcoConfiguracion,
} from "../../../quirofano/configuracion/_configuracion/Marco";
import { PaginaDelJefe } from "../../_comun/piezas";
import { PantallaQuirofano } from "../_grupo";

const GRUPO = grupoQuirofano("colegiada");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/**
 * Quirófano › Colegiada (correcciones de Ángel, 19-dic): TODA la configuración de la colegiada en un
 * solo lugar. Antes eran dos grupos («Junta colegiada» y «Mesa de la colegiada»; la ruta
 * /configuracion/quirofano/mesa redirige aquí). De arriba abajo: la junta (días y horas, ciclo), la
 * mesa (horario del hospital, reglas de los espacios, salas con su horario propio, sus días y turnos
 * y los servicios que pueden usarlas —la única regla de la mesa, 1186—, servicios de apoyo e iconos)
 * y las actas con el enlace público. Todo jefe o suplente la ve; la editan los moderadores y la
 * jefatura del anfitrión (lo decide la base en cada guardado). El moderador sin jefatura llega a la
 * misma pieza por /colegiada/configuracion.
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
        Promise.all([leerConfiguracionMesa(ctx.cliente), leerSalasMesa(ctx.cliente)]),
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
          {estado ? (
            <CicloColegiada inicial={estado} />
          ) : (
            <EstadoVacio
              icono="candado"
              titulo="No se pudo abrir la junta"
              descripcion="Tu sesión no ve la colegiada del hospital."
            />
          )}
          <ConfiguracionMesa
            inicial={{ config: mesa?.[0] ?? null, salas: mesa?.[1] ?? [] }}
            rutaSalas={grupoQuirofano("salas").href}
          />
          {estado ? <ActasYEnlace cliente={ctx.cliente} estado={estado} /> : null}
        </div>
      )}
    </MarcoConfiguracion>
  );
}
