"use client";

import { useState } from "react";
import { Hoja, Icono } from "@/componentes/ui";
import { RUTA_MI_ACCESO_COLEGIADA } from "@/lib/acceso/colegiada";
import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { RUTA_CONFIGURACION_MESA_COLEGIADA } from "@/lib/navegacion/configuracion";
import { BotonOficial } from "../impresos/BotonOficial";
import { EnPantallaGrande, FilaMenu } from "./piezas";

/**
 * «Más opciones» de la colegiada. Solo lo que quien mira puede abrir: las colegiadas anteriores; el
 * moderador, la oficial, las
 * actas, las personas y los ajustes; la persona de la colegiada (`propia`: entra con nombre y PIN y
 * no tiene más app que /colegiada), anotar cirugía y su acceso.
 */
export function HojaMas({
  abierta,
  lectura,
  enlaceSubir,
  propia,
  rutaConfiguracion = RUTA_CONFIGURACION_MESA_COLEGIADA,
  rutaAnteriores,
  alCerrar,
}: {
  abierta: boolean;
  lectura: LecturaMesa;
  enlaceSubir: string | null;
  propia: boolean;
  rutaConfiguracion?: string;
  /** Las copias guardadas de las colegiadas, según por dónde se entró. */
  rutaAnteriores: string;
  alCerrar: () => void;
}) {
  const [leyenda, setLeyenda] = useState(false);
  const moderador = lectura.rol === "moderador";
  const anteriores = <FilaMenu icono="reloj" texto="Colegiadas anteriores" href={rutaAnteriores} />;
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
                <div className="mt-rens">
                  <FilaMenu
                    icono="documento"
                    texto="Actas y enlace público"
                    href="/colegiada/actas"
                  />
                  {anteriores}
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
            {moderador ? null : <div className="mt-rens">{anteriores}</div>}
            {enlaceSubir || propia ? (
              <div className="mt-rens">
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
            <div className="mt-rens">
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
      <div className="mt-rens">
        {(
          [
            ["matutino", "Matutino"],
            ["vespertino", "Vespertino"],
            ["nocturno", "Nocturno"],
          ] as const
        ).map(([t, x]) => (
          <div key={t} className="mt-ren" data-quieta="">
            <span className="mt-ley" data-turno={t} aria-hidden="true" />
            <span className="mt-ren-t">{x}</span>
          </div>
        ))}
      </div>
      <div className="mt-rens">
        <div className="mt-ren" data-quieta="">
          <span className="mt-ley" data-estado="por_autorizar" aria-hidden="true" />
          <span className="mt-ren-t">Rayada: cambio por autorizar</span>
        </div>
        <div className="mt-ren" data-quieta="">
          <span className="mt-pil" data-estado="propuesto">
            Propuesta
          </span>
          <span className="mt-ren-t">La propone el moderador; falta que la acepten</span>
        </div>
      </div>
      <div className="mt-rens">
        <div className="mt-ren" data-quieta="">
          <Icono nombre="atencion" tamano={21} className="mt-ren-ic" />
          <span className="mt-ren-t">Tiene un aviso (ver la ficha)</span>
        </div>
        <div className="mt-ren" data-quieta="">
          <Icono nombre="gota" tamano={21} className="mt-ren-ic" />
          <span className="mt-ren-t">Compromisos de la cirugía</span>
        </div>
        <div className="mt-ren" data-quieta="">
          <Icono nombre="candado" tamano={21} className="mt-ren-ic" />
          <span className="mt-ren-t">Sala de un servicio, o lugar guardado mientras se decide</span>
        </div>
      </div>
    </>
  );
}
