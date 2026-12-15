"use client";

import { useState } from "react";
import { TableroServicio, type AccionesTablero } from "@/componentes/quirofano";
import { revisarProgramacion } from "@/lib/dominio/quirofano/tablero/ocupacion";
import type {
  CirugiaTablero,
  ColasTablero,
  LugarSala,
} from "@/lib/dominio/quirofano/tablero/tipos";
import {
  CONTEXTO_MUESTRA,
  cirugiasMuestra,
  colasMuestra,
  SALAS_MUESTRA,
  SEMANA_INICIAL,
} from "./datos";

/**
 * Estado local de la muestra: las acciones hacen en memoria lo que harán `fn_programar` y
 * `fn_mover_programacion` (Q2A), con la misma regla de oro del dominio.
 */
export function Muestra() {
  const [numSalas, setNumSalas] = useState<1 | 2>(1);
  const [cirugias, setCirugias] = useState<CirugiaTablero[]>(cirugiasMuestra);
  const [colas, setColas] = useState<ColasTablero>(colasMuestra);
  const salas = SALAS_MUESTRA.slice(0, numSalas);
  const visibles = cirugias.filter(
    (c) => c.salaId === null || salas.some((s) => s.id === c.salaId),
  );

  const revisar = (id: string | undefined, l: LugarSala, duracionMin: number) => {
    const sala = salas.find((s) => s.id === l.salaId);
    if (!sala) return "Esa sala no es del servicio.";
    return revisarProgramacion(CONTEXTO_MUESTRA, sala, cirugias, { ...l, duracionMin }, id).bloqueo;
  };

  const moverA = (id: string, l: LugarSala, deshacer: boolean) => {
    const c = cirugias.find((x) => x.id === id);
    if (!c) return Promise.resolve({ ok: false as const, mensaje: "Esa cirugía ya no está." });
    const bloqueo = revisar(id, l, c.duracionMin);
    if (bloqueo)
      return Promise.resolve({
        ok: false as const,
        mensaje: deshacer ? "Ya no se puede deshacer: ese lugar se ocupó." : bloqueo,
      });
    const cambiaFecha = c.fecha !== l.fecha;
    const regresaMaterial = cambiaFecha && c.material?.estado === "confirmado" && !deshacer;
    setCirugias((L) =>
      L.map((x) =>
        x.id === id
          ? {
              ...x,
              ...l,
              cambioEnColegiada: null,
              version: x.version + 1,
              material:
                regresaMaterial && x.material
                  ? { ...x.material, estado: "solicitado" }
                  : x.material,
            }
          : x,
      ),
    );
    return Promise.resolve({
      ok: true as const,
      avisos: regresaMaterial
        ? ["el material vuelve a Solicitado: el proveedor debe reconfirmar"]
        : [],
    });
  };

  const acciones: AccionesTablero = {
    programar: (d) => {
      const p = [...colas.piso, ...colas.externa, ...colas.suspendidas].find(
        (x) => x.id === d.pacienteId,
      );
      if (!p) return Promise.resolve({ ok: false, mensaje: "Ese paciente ya no está en la cola." });
      const bloqueo = revisar(undefined, d, d.duracionMin);
      if (bloqueo) return Promise.resolve({ ok: false, mensaje: "Ese horario se acaba de ocupar" });
      setCirugias((L) => [
        ...L,
        {
          id: `prog-n-${p.id}-${L.length}`,
          salaId: d.salaId,
          fecha: d.fecha,
          inicioMin: d.inicioMin,
          duracionMin: d.duracionMin,
          estado: "programada",
          origen: p.origen,
          paciente: p.paciente,
          edad: p.edad,
          nss: p.nss,
          agregado: p.agregado,
          diagnostico: p.diagnostico,
          diagnosticoCie10: p.diagnosticoCie10,
          procedimiento: p.procedimiento,
          procedimientoCie9: p.procedimientoCie9,
          cirujano: d.cirujano,
          cama: p.cama,
          diasEstancia: p.diasEstancia,
          mandadaPor: p.mandadaPor,
          material: p.material,
          sangre: d.sangre,
          notas: d.notas,
          version: 1,
        },
      ]);
      setColas((C) => ({
        piso: C.piso.filter((x) => x.id !== p.id),
        externa: C.externa.filter((x) => x.id !== p.id),
        suspendidas: C.suspendidas.filter((x) => x.id !== p.id),
      }));
      return Promise.resolve({ ok: true });
    },
    mover: (id, l) => moverA(id, l, false),
    deshacerMover: (id, l) => moverA(id, l, true),
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-titulo-1 text-texto">Mi servicio</h2>
          <p className="text-pie text-texto-secundario">
            Traumatología y Ortopedia · Hospital de ejemplo
          </p>
        </div>
        <div
          className="flex items-center gap-2 text-pie text-texto-secundario"
          role="group"
          aria-label="Salas del servicio"
        >
          Salas del servicio
          {([1, 2] as const).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={numSalas === n}
              onClick={() => setNumSalas(n)}
              className="h-8 min-w-8 rounded-full bg-relleno px-3 font-semibold text-texto aria-pressed:bg-acento-solido aria-pressed:text-sobre-acento"
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      {/* El tablero llena el alto que queda (QY): la muestra le da su caja. */}
      <div className="flex h-[calc(100dvh-10.5rem)] min-h-[30rem] flex-col max-sm:h-[68dvh] max-sm:min-h-0">
        <TableroServicio
          contexto={CONTEXTO_MUESTRA}
          salas={salas}
          cirugias={visibles}
          colas={colas}
          acciones={acciones}
          fechaInicial={SEMANA_INICIAL}
          titulo="Tablero"
        />
      </div>
    </>
  );
}
