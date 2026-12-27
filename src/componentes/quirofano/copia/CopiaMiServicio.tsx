"use client";

import type { CSSProperties } from "react";
import type { CargaMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import { tituloDelDia, type CopiaDeDia } from "@/lib/dominio/quirofano/copias";
import type { ColaMs, LecturaMiServicio } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { Pistas } from "../mesa/Pistas";
import { ContextoMs, type ContextoMiServicio } from "../mi-servicio/contexto";
import { calendarioDelDia, type PropsCalendarioMs } from "../mi-servicio/telefono/Calendario";
import { mapaTurnos } from "../mi-servicio/util";
import { VistaDiaMs } from "../mi-servicio/VistaDiaMs";
import { CalendarioTelefono } from "../telefono";
import { CabeceraCopia, type CaminosDeCopia } from "./CabeceraCopia";
import { useAngosto } from "./useAngosto";
import "../quirofano.css";
import "../mesa/mesa.css";
import "../mi-servicio/mi-servicio.css";
import "../mesa/telefono/telefono.css";
import "../mi-servicio/telefono/telefono.css";

const NADA = () => undefined;
const SIN_COLA: ColaMs = { piso: [], externa: [], suspendidas: [] };

/** El mismo contexto de «Mi servicio», sin nada que hacer: la copia solo se ve. */
function contextoDe(l: LecturaMiServicio, fecha: string): ContextoMiServicio {
  const carga: CargaMiServicio = {
    lectura: l,
    cola: SIN_COLA,
    vista: "dia",
    dia: fecha,
    hoy: fecha,
    zona: l.zona,
    huella: null,
    urgencias: null,
    sinCierre: [],
    sinCodigo: [],
    faltaUsado: [],
    cirujanos: [],
    hojasImpresas: [],
    sinComoSale: [],
    sinIngresar: [],
  };
  return {
    lectura: l,
    cola: SIN_COLA,
    carga,
    vista: "dia",
    dia: fecha,
    hoy: fecha,
    zona: l.zona,
    turnos: mapaTurnos(l),
    puede: false,
    copia: true,
    tomada: null,
    hoja: null,
    pilaDeshacer: [],
    ocupado: false,
    guardando: false,
    destinos: null,
    destinosCompleto: null,
    arrastrando: null,
    tomar: NADA,
    abrir: NADA,
    ejecutar: () => Promise.reject(new Error("Una copia guardada no se cambia")),
    deshacerUltimo: () => Promise.resolve(),
    avisar: NADA,
    refrescar: NADA,
    irADia: NADA,
    irAVista: NADA,
    tocarLibre: NADA,
    tocarCompleto: NADA,
    cirugiaDe: () => null,
  };
}

const enTelefono = (lectura: LecturaMiServicio): PropsCalendarioMs => ({
  lectura,
  modo: "telefono",
  destinos: null,
  completo: false,
  moviendo: null,
  faltaUsado: new Set(),
  arrastrada: null,
  alTocarChip: NADA,
  alTocarLibre: NADA,
  alTocarPrestado: NADA,
  alVerColegiada: NADA,
  copia: true,
});

/**
 * La copia guardada de un día de «Mi servicio» (1572): la misma rejilla del Día, en solo lectura. Bajo
 * 1000 px, como la pantalla de siempre, va el calendario de teléfono.
 */
export function CopiaMiServicio({
  copia,
  lectura,
  ...caminos
}: CaminosDeCopia & { copia: CopiaDeDia; lectura: LecturaMiServicio }) {
  const angosto = useAngosto(1000);
  const cabecera = <CabeceraCopia titulo={tituloDelDia(copia.fecha)} copia={copia} {...caminos} />;
  const color = colorDe({ color: lectura.servicio.color, opera: lectura.servicio.opera });
  const cal = angosto ? calendarioDelDia(enTelefono(lectura), copia.fecha) : null;
  return (
    <ContextoMs.Provider value={contextoDe(lectura, copia.fecha)}>
      {cal ? (
        <section
          className="mt mst"
          data-ms-modo="telefono"
          data-copia-dia={copia.fecha}
          aria-label="Copia de la programación"
          style={{ ["--mst-serv"]: `light-dark(${color.claro}, ${color.oscuro})` } as CSSProperties}
        >
          {cabecera}
          {cal.columnas.length ? (
            <CalendarioTelefono
              etiqueta="Salas del día: desliza para ver las demás"
              columnas={cal.columnas}
              grupos={cal.grupos}
              ancho={0.8}
            />
          ) : (
            <p className="mt-calma">Ninguna sala propia abrió ese día.</p>
          )}
        </section>
      ) : (
        <div className="mesa ms" data-ms-escritorio="" data-copia-dia={copia.fecha}>
          {cabecera}
          <div className="mesa-cuerpo">
            <section className="mesa-cen" aria-label="Copia de la programación">
              <div className="mesa-lienzo mesa-scroll ms-lienzo" data-vista="dia">
                <VistaDiaMs />
              </div>
            </section>
          </div>
          <Pistas />
        </div>
      )}
    </ContextoMs.Provider>
  );
}
