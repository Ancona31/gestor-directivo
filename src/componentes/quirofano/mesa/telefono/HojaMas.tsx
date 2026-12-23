"use client";

import { useState } from "react";
import { Hoja, Icono } from "@/componentes/ui";
import { RUTA_MI_ACCESO_COLEGIADA } from "@/lib/acceso/colegiada";
import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { RUTA_CONFIGURACION_MESA_COLEGIADA } from "@/lib/navegacion/configuracion";
import { BotonOficial } from "../impresos/BotonOficial";
import { EnPantallaGrande, FilaMenu } from "./piezas";

/**
 * «Más opciones» de la colegiada. Solo lo que quien mira puede abrir: el moderador, la oficial, las
 * actas, las personas y los ajustes; la persona de la colegiada (`propia`: entra con nombre y PIN y
 * no tiene más app que /colegiada), anotar cirugía y su acceso.
 */
export function HojaMas({
  abierta,
  lectura,
  enlaceSubir,
  propia,
  rutaConfiguracion = RUTA_CONFIGURACION_MESA_COLEGIADA,
  alCerrar,
}: {
  abierta: boolean;
  lectura: LecturaMesa;
  enlaceSubir: string | null;
  propia: boolean;
  rutaConfiguracion?: string;
  alCerrar: () => void;
}) {
  const [leyenda, setLeyenda] = useState(false);
  const moderador = lectura.rol === "moderador";
  return (
    <Hoja
      abierto={abierta}
      alCerrar={() => {
        setLeyenda(false);
        alCerrar();
      }}
      titulo={leyenda ? "Qué significa" : "Más opciones"}
      estiloTitulo="grande"
      detentes={[moderador || leyenda ? "completa" : "media"]}
      tamano="mediano"
    >
      <div className="mt-hoja" data-hoja-mas="">
        {leyenda ? (
          <Leyenda />
        ) : (
          <>
            {moderador ? (
              <>
                <BotonOficial lunes={lectura.lunes} variante="tarjeta" />
                <div className="mt-filas">
                  <FilaMenu
                    icono="documento"
                    texto="Actas y enlace público"
                    href="/colegiada/actas"
                  />
                  <FilaMenu
                    icono="personas"
                    texto="Personas de la colegiada"
                    href="/colegiada/personas"
                  />
                  <FilaMenu
                    icono="engrane"
                    texto="Días, hora y servicios"
                    href={rutaConfiguracion}
                  />
                </div>
              </>
            ) : null}
            {enlaceSubir || propia ? (
              <div className="mt-filas">
                {enlaceSubir ? (
                  <FilaMenu icono="mas" texto="Anotar cirugía" href={enlaceSubir} />
                ) : null}
                {propia ? (
                  <FilaMenu
                    icono="candado"
                    texto="Mi acceso"
                    detalle="PIN, huella y equipos"
                    href={RUTA_MI_ACCESO_COLEGIADA}
                  />
                ) : null}
              </div>
            ) : null}
            <div className="mt-filas">
              <FilaMenu
                icono="info"
                texto="Qué significa cada color"
                alTocar={() => setLeyenda(true)}
                datos={{ "data-leyenda": "" }}
              />
            </div>
            {moderador ? (
              <EnPantallaGrande>
                El orden del día completo, los presentes y proponer espacios se llevan en pantalla
                grande.
              </EnPantallaGrande>
            ) : null}
          </>
        )}
      </div>
    </Hoja>
  );
}

function Leyenda() {
  return (
    <>
      <div className="mt-filas">
        {(
          [
            ["matutino", "Matutino"],
            ["vespertino", "Vespertino"],
            ["nocturno", "Nocturno"],
          ] as const
        ).map(([t, x]) => (
          <div key={t} className="mt-fila" data-quieta="">
            <span className="mt-ley" data-turno={t} aria-hidden="true" />
            <span className="mt-fila-t">{x}</span>
          </div>
        ))}
      </div>
      <div className="mt-filas">
        <div className="mt-fila" data-quieta="">
          <span className="mt-ley" data-estado="por_autorizar" aria-hidden="true" />
          <span className="mt-fila-t">Rayada: cambio por autorizar</span>
        </div>
        <div className="mt-fila" data-quieta="">
          <span className="mt-pil" data-estado="propuesto">
            Propuesta
          </span>
          <span className="mt-fila-t">La propone el moderador; falta que la acepten</span>
        </div>
      </div>
      <div className="mt-filas">
        <div className="mt-fila" data-quieta="">
          <Icono nombre="atencion" tamano={21} className="mt-fila-ic" />
          <span className="mt-fila-t">Tiene un aviso (ver la ficha)</span>
        </div>
        <div className="mt-fila" data-quieta="">
          <Icono nombre="gota" tamano={21} className="mt-fila-ic" />
          <span className="mt-fila-t">Compromisos de la cirugía</span>
        </div>
        <div className="mt-fila" data-quieta="">
          <Icono nombre="candado" tamano={21} className="mt-fila-ic" />
          <span className="mt-fila-t">
            Sala de un servicio, o lugar guardado mientras se decide
          </span>
        </div>
      </div>
    </>
  );
}
