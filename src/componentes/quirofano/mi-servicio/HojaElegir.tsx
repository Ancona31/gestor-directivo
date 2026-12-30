"use client";

import { useState } from "react";
import { Modal } from "@/componentes/ui";
import { hhmm } from "@/lib/dominio/quirofano/mesa/cadena";
import { rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import { destinosDeTurno } from "@/lib/dominio/quirofano/mi-servicio/destinos";
import { claveDestino } from "@/lib/dominio/quirofano/mi-servicio/filas";
import type { ItemColaMs, LugarMs, TurnoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { BotonTurnoCompleto } from "../mesa/TiempoDeSala";
import { diaCortoTitulo, jornadaDeFecha } from "../mesa/util";
import { TextoSuspendida } from "../TextoSuspendida";
import { useMiServicio } from "./contexto";
import { HojaPrestar } from "./prestamos/HojaPrestar";
import { duracionCorta, duracionDeItem, porQueNoSeToma } from "./util";

const ORIGEN: Record<ItemColaMs["cola"], string> = {
  piso: "Piso",
  externa: "Externa",
  suspendidas: "Suspendida",
};

/**
 * «Elige la cirugía» (tocar un «+» sin nada tomado): arriba la ranura «Prestar este espacio» (S4) y,
 * con el turno vacío, «Turno completo»; debajo, la cola de las tres pestañas: cada renglón dice si
 * cabe o por qué no, y un toque la programa ahí.
 */
export function HojaElegir({
  turno: t,
  lugar,
  alCerrar,
}: {
  turno: TurnoMs;
  lugar: LugarMs;
  alCerrar(): void;
}) {
  const m = useMiServicio();
  const l = m.lectura!;
  const [completo, setCompleto] = useState(false);
  const vacio = !t.espacios.some((e) => e.cirugia || e.prestamo || e.bloqueo);
  const sala = l.salas.find((s) => s.id === t.salaId)?.nombre ?? "Sala";
  const e = t.espacios.find((x) => x.espacio === lugar.espacio);
  const desde = e?.inicioMin != null ? ` · desde ${hhmm(e.inicioMin)}` : "";
  const items = [...m.cola.piso, ...m.cola.externa, ...m.cola.suspendidas];
  const clave = claveDestino(t.salaId, t.fecha, t.turno, completo ? 1 : lugar.espacio);
  const revisar = (i: ItemColaMs): string | null => {
    const no = porQueNoSeToma(i);
    if (no) return no;
    const d = destinosDeTurno(t, l, duracionDeItem(i), completo ? "completo" : "espacio").get(
      clave,
    );
    return !d ? "No se puede aquí" : d.ok ? null : d.motivo;
  };
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo="Elige la cirugía"
      descripcion={`${sala} · ${diaCortoTitulo(t.fecha).toLowerCase()} · ${rotuloTurno(t.turno, jornadaDeFecha(t.fecha))}${desde}`}
    >
      <div className="ms-hoja" data-ms-hoja="elegir">
        <HojaPrestar turno={t} espacio={lugar.espacio} alHecho={alCerrar} />
        {vacio ? (
          <div className="ms-hoja-fila">
            <span>Ocupar el turno completo</span>
            <BotonTurnoCompleto
              activo={completo}
              alCambiar={setCompleto}
              n={l.reglas.espaciosPorTurno}
            />
          </div>
        ) : null}
        <p className="ms-hoja-sub">Programa una de tu cola</p>
        {items.length ? (
          <ul className="ms-elegir">
            {items.map((i) => {
              const no = revisar(i);
              const nombre = i.paciente.nombre ?? i.paciente.iniciales;
              return (
                <li key={i.ref.id}>
                  <button
                    type="button"
                    disabled={!!no}
                    data-ms-elegir={i.ref.id}
                    onClick={() => {
                      alCerrar();
                      void m.ejecutar(
                        {
                          op: "programar",
                          ref: i.ref,
                          item: i,
                          lugar: { ...lugar, espacio: completo ? 1 : lugar.espacio, completo },
                          duracionMin: duracionDeItem(i),
                        },
                        {},
                      );
                    }}
                  >
                    <span className="ms-elegir-t">
                      <span>
                        <b>{nombre}</b> · <TextoSuspendida texto={ORIGEN[i.cola]} />
                      </span>
                      <small data-no={no ? "" : undefined}>
                        {no ?? [i.codigo, i.complemento].filter(Boolean).join(" ")}
                      </small>
                    </span>
                    <b className="ms-elegir-d">{duracionCorta(duracionDeItem(i))}</b>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mesa-calma">No hay cirugías por programar.</p>
        )}
      </div>
    </Modal>
  );
}
