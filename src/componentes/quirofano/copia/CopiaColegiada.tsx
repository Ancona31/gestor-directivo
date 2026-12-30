"use client";

import { tituloDeColegiada, type CopiaDeColegiada } from "@/lib/dominio/quirofano/copias";
import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { Contexto, type ContextoMesa } from "../mesa/contexto";
import { Pistas } from "../mesa/Pistas";
import { RejillaColegiada } from "../mesa/telefono/CalendarioColegiada";
import { claveTurno, mapaServicios } from "../mesa/util";
import { Rejilla } from "../mesa/VistaSemana";
import { CabeceraCopia, type CaminosDeCopia } from "./CabeceraCopia";
import { useAngosto } from "./useAngosto";
import "../mesa/mesa.css";
import "../mi-servicio/mi-servicio.css";
import "../mesa/telefono/telefono.css";

const NADA = () => undefined;
const nunca = () => Promise.reject(new Error("Una copia guardada no se cambia"));

/** El mismo contexto de la mesa, sin nada que hacer: la copia solo se ve. */
function contextoDe(l: LecturaMesa, copia: CopiaDeColegiada): ContextoMesa {
  return {
    lectura: l,
    cola: [],
    bandeja: { porAutorizar: [], mePiden: [], propuestas: [] },
    // Nada de la copia «ya pasó».
    hoy: copia.desde,
    zona: copia.zonaHoraria,
    servicios: mapaServicios(l),
    salas: new Map(l.salas.map((s) => [s.id, s])),
    turnos: new Map(l.turnos.map((t) => [claveTurno(t.salaId, t.fecha, t.turno), t])),
    borrador: new Map(),
    tomada: null,
    moviendo: null,
    resaltar: null,
    moderador: l.rol === "moderador",
    copia: true,
    servicioEnTurno: null,
    ocupado: false,
    borradorServicio: null,
    irADia: NADA,
    irASemana: NADA,
    resaltarServicio: NADA,
    ponerEnTurno: NADA,
    proponer: NADA,
    descartarBorrador: NADA,
    tocarEspacio: NADA,
    abrirFicha: NADA,
    abrir: NADA,
    tomar: NADA,
    avisar: NADA,
    refrescar: NADA,
    ejecutar: () => Promise.resolve(false),
    // En la copia nadie los llama: no hay «+», ni ficha, ni arrastre.
    lugares: {} as ContextoMesa["lugares"],
    claves: { enviar: nunca, olvidar: NADA },
    modoPanel: "fijo",
  };
}

/**
 * La copia guardada de una colegiada (1470): la misma mesa con los días que cubrió, en su orden y en
 * solo lectura. Bajo 700 px, como la mesa de siempre, va el calendario de teléfono.
 */
export function CopiaColegiada({
  copia,
  lectura,
  ...caminos
}: CaminosDeCopia & { copia: CopiaDeColegiada; lectura: LecturaMesa }) {
  const angosto = useAngosto(700);
  const cabecera = <CabeceraCopia titulo={tituloDeColegiada(copia)} copia={copia} {...caminos} />;
  return (
    <Contexto.Provider value={contextoDe(lectura, copia)}>
      {angosto ? (
        <div className="mt" data-copia-colegiada={copia.cicloId} data-rol={lectura.rol}>
          {cabecera}
          <div className="mt-lienzo">
            <RejillaColegiada
              semana={{ lectura, hoy: copia.desde, cargando: false, error: null }}
              vista="semana"
              dia={copia.desde}
              alDia={NADA}
              alVista={NADA}
              copia
            />
          </div>
        </div>
      ) : (
        <div className="mesa" data-copia-colegiada={copia.cicloId} data-rol={lectura.rol}>
          {cabecera}
          <div className="mesa-cuerpo">
            <section className="mesa-cen" aria-label="Copia de la colegiada">
              <div className="mesa-lienzo mesa-scroll" data-vista="semana">
                <Rejilla dias={lectura.dias} grande={false} />
              </div>
            </section>
          </div>
          <Pistas />
        </div>
      )}
    </Contexto.Provider>
  );
}
