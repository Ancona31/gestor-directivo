"use client";

import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { Boton, Esqueleto, Hoja, Icono } from "@/componentes/ui";
import {
  archivoOficial,
  diasOficial,
  estadoImpresion,
  procedimientoOficial,
  semanaCorta,
  tiempoDeSala,
  turnoOficial,
} from "@/lib/dominio/quirofano/mesa/oficial";
import type { OficialMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccion } from "@/lib/navegacion/acciones";
import { leerOficialAccion } from "@/lib/servidor/quirofano/mesa/extemporanea";
import { useLectura } from "../autorizar/usar-lectura";
import "./impresos.css";

export interface PropsVistaPreviaOficial {
  /** Lunes de la semana («AAAA-MM-DD»). */
  lunes: string;
  abierta: boolean;
  alCerrar(): void;
  /** Después de imprimir (para refrescar «Última impresión» afuera). */
  alImprimir?: () => void;
}

/** La ruta del PDF de la oficial (la base registra la impresión y exige moderador). */
export const rutaOficial = (lunes: string) =>
  `/api/quirofano/pdf?tipo=programacion_oficial&semana=${lunes}`;

/**
 * Vista previa de la programación oficial (mesa-decisiones §13; maqueta «Programación oficial»):
 * arriba «Última impresión: … · N cambios autorizados desde entonces»; la hoja por día con sala,
 * turno, horario (minuto 59), tiempo de sala, servicio, paciente, código + complemento y cirujano.
 * «Imprimir» abre el PDF real (y registra la impresión; sin cambios, es la misma). Solo moderadores.
 */
export function VistaPreviaOficial({
  lunes,
  abierta,
  alCerrar,
  alImprimir,
}: PropsVistaPreviaOficial) {
  const [leida, cargar] = useLectura(
    () => leerOficialAccion({ lunes }).catch(fallaDeAccion),
    abierta,
    lunes,
  );
  const oficial: OficialMesa | null | "sin_permiso" =
    leida === undefined ? null : (leida ?? "sin_permiso");

  const o = oficial && oficial !== "sin_permiso" ? oficial : null;
  const estado = o ? estadoImpresion(o) : null;
  return (
    <Hoja
      abierto={abierta}
      alCerrar={alCerrar}
      titulo="Programación oficial"
      descripcion="Solo lo confirmado en la junta y lo extemporáneo autorizado"
      tamano="amplio"
      acciones={
        <div className="flex w-full flex-wrap items-center justify-end gap-3">
          <span className="mr-auto basis-full text-pie text-texto-secundario sm:basis-auto">
            Solo la imprimen los moderadores
          </span>
          <Boton variante="gris" onClick={alCerrar}>
            Cerrar
          </Boton>
          {o ? (
            <HojaImprimirPDF
              ruta={rutaOficial(lunes)}
              titulo={`Programación oficial · ${semanaCorta(lunes)}`}
              descripcion="La hoja oficial de la semana. Sin cambios desde la última impresión, sale la misma."
              orientacion="horizontal"
              sujeto="La programación"
              tituloVista={`Vista previa: programación oficial ${semanaCorta(lunes)}`}
              archivo={archivoOficial(lunes)}
              errorGenerico="No se pudo generar la programación. Vuelve a intentarlo."
              datosBoton={{ "data-imprimir-oficial": "" }}
              alCerrar={() => {
                cargar();
                alImprimir?.();
              }}
              disparador={
                <Boton variante="relleno" icono="imprimir" data-abrir-pdf-oficial="">
                  Imprimir
                </Boton>
              }
            />
          ) : null}
        </div>
      }
    >
      {oficial === null ? (
        <Esqueleto forma="bloque" className="h-64 w-full" />
      ) : oficial === "sin_permiso" ? (
        <p className="py-8 text-center text-cuerpo text-texto-secundario">
          Solo los moderadores ven la programación oficial.
        </p>
      ) : (
        <div className="flex flex-col gap-3" data-vista-oficial="">
          <div
            className="flex items-start gap-3 rounded-lg p-3"
            style={{
              background: estado?.nueva
                ? "var(--color-acento-suave)"
                : "var(--color-relleno-suave)",
            }}
            data-estado-impresion=""
          >
            <Icono nombre="documento" tamano={20} className="mt-0.5 flex-none text-acento" />
            <span className="flex min-w-0 flex-col">
              <b className="text-subencabezado">{estado?.titulo}</b>
              <span className="text-pie text-texto-secundario">
                {estado?.detalle}
                {estado?.nueva && o?.ultimaImpresion ? ": al imprimir sale la versión nueva." : "."}
              </span>
            </span>
          </div>
          <div className="mesa-papel">
            <div className="mesa-papel-encabezado">
              <div>
                <b className="text-encabezado">{o?.hospital}</b>
                <span className="text-subencabezado text-texto-secundario">
                  Programación quirúrgica oficial · semana {semanaCorta(lunes)}
                </span>
              </div>
            </div>
            {o && o.filas.length ? (
              diasOficial(o).map((d) => (
                <section key={d.fecha} className="flex flex-col gap-1">
                  <h4>{d.titulo}</h4>
                  <div className="mesa-of-tabla" role="table" aria-label={d.titulo}>
                    <div className="mesa-of-fila" data-cabeza="" role="row">
                      <span role="columnheader">Sala</span>
                      <span role="columnheader">Turno</span>
                      <span role="columnheader">Horario</span>
                      <span role="columnheader">T. de sala</span>
                      <span role="columnheader">Servicio</span>
                      <span role="columnheader">Paciente</span>
                      <span role="columnheader">Procedimiento</span>
                      <span role="columnheader">Cirujano</span>
                    </div>
                    {d.filas.map((f, i) => (
                      <div key={i} className="mesa-of-fila" role="row" data-fila-oficial="">
                        <span data-col="lugar" role="cell">
                          {f.sala} · {turnoOficial(f)} · {f.servicio}
                        </span>
                        <span data-col="sala" role="cell">
                          {f.sala}
                        </span>
                        <span data-col="turno" role="cell">
                          {turnoOficial(f)}
                        </span>
                        <span data-col="horario" role="cell" className="num">
                          {f.horario}
                        </span>
                        <span data-col="tsala" role="cell" className="num">
                          {tiempoDeSala(f.duracionMin)}
                        </span>
                        <span data-col="servicio" role="cell">
                          {f.servicio}
                        </span>
                        <span data-col="paciente" role="cell">
                          {f.paciente ?? "—"}
                          {f.nss ? (
                            <span className="block text-pie text-texto-secundario">
                              NSS {f.nss}
                            </span>
                          ) : null}
                        </span>
                        <span data-col="procedimiento" role="cell">
                          {f.codigo ? <span className="cod">{f.codigo}</span> : null}
                          {f.complemento || (f.codigo ? "" : procedimientoOficial(f))}
                        </span>
                        <span data-col="cirujano" role="cell" className="text-texto-secundario">
                          {f.cirujano ?? "—"}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              ))
            ) : (
              <p className="py-6 text-center text-cuerpo text-texto-secundario">
                Sin cirugías confirmadas esta semana.
              </p>
            )}
            <p className="text-pie text-texto-secundario">
              T. de sala: entrada del paciente, anestesia, cirugía, salida y aseo. La siguiente
              cirugía inicia al minuto siguiente (minuto 59).
            </p>
          </div>
        </div>
      )}
    </Hoja>
  );
}
