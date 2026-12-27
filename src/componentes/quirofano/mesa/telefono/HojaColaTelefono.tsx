"use client";

import { TextoSuspendida } from "../../TextoSuspendida";
import { IconoTurnoCompleto } from "../TiempoDeSala";
import { useState } from "react";
import { Hoja, Interruptor } from "@/componentes/ui";
import { textoDeSuspendida } from "@/lib/dominio/quirofano/mesa/cola";
import { textoQuedan } from "@/lib/dominio/quirofano/mesa/suma";
import { lugarTexto } from "@/lib/dominio/quirofano/mesa/textos";
import type { ItemCola, LecturaMesa, TurnoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import {
  colaPara,
  duracionDe,
  encaje,
  faltaDe,
  servicioDe,
  textoDuracion,
  textoEncaje,
  turnoVacio,
} from "./logica";
import { quienEs, Siglas } from "./piezas";

export interface DestinoCola {
  t: TurnoMesa;
  espacio: number;
}

/**
 * «¿A quién pones?» (tocar «+»): la cola de su servicio en un paso. Cada cirugía dice si cabe en
 * ese espacio (con su horario) o cuánto se pasaría; la que no tiene protocolo sale deshabilitada
 * con «Falta: …». Arriba, «Turno completo» si el turno está vacío. El moderador ve la de todos los
 * servicios que la sala admite y puede pasarse (lo confirma después).
 */
export function HojaColaTelefono({
  lectura,
  cola,
  destino,
  error,
  ocupado,
  alElegir,
  alCerrar,
}: {
  lectura: LecturaMesa;
  cola: ItemCola[];
  destino: DestinoCola | null;
  error: string | null;
  ocupado: boolean;
  alElegir: (item: ItemCola, completo: boolean) => void;
  alCerrar: () => void;
}) {
  const [completo, setCompleto] = useState(false);
  const [elegida, setElegida] = useState<string | null>(null);
  const n = lectura.reglas.espaciosPorTurno;
  const t = destino?.t ?? null;
  const espacio = destino?.espacio ?? null;
  const extra = !!t?.espacios.find((x) => x.espacio === espacio)?.extra;
  const sala = lectura.salas.find((x) => x.id === t?.salaId)?.nombre ?? "Sala";
  const moderador = lectura.rol === "moderador";
  const items = colaPara(lectura, cola, t, espacio);
  const ofreceCompleto = !!t && !extra && turnoVacio(t);
  const usarCompleto = ofreceCompleto && completo;
  return (
    <Hoja
      abierto={!!destino}
      alCerrar={() => {
        setCompleto(false);
        alCerrar();
      }}
      titulo="¿A quién pones?"
      descripcion={
        t
          ? `${lugarTexto(sala, t.fecha, t.turno, t.jornada, null, false, usarCompleto)} · quedan ${textoQuedan(t.quedanMin)}`
          : undefined
      }
      estiloTitulo="grande"
      detentes={["media", "completa"]}
      tamano="mediano"
    >
      {t && espacio !== null ? (
        <div className="mt-hoja" data-hoja-cola="">
          {error ? (
            <p className="mt-aviso" data-tono="error" role="alert">
              {error}
            </p>
          ) : null}
          {ofreceCompleto ? (
            <div className="mt-op">
              <IconoTurnoCompleto activo={completo} n={n} />
              <Interruptor
                className="flex-1"
                etiqueta="Turno completo"
                descripcion={`Junta los ${n} espacios en uno, para una cirugía larga`}
                checked={completo}
                onChange={(ev) => setCompleto(ev.currentTarget.checked)}
              />
            </div>
          ) : null}
          {items.length === 0 ? (
            <p className="mt-calma">
              {!moderador
                ? "No tienes cirugías en cola."
                : cola.length
                  ? "Las cirugías en cola son de servicios que esta sala no admite ese turno (se cambia en la configuración de la colegiada)."
                  : "No hay cirugías en la cola de ningún servicio."}
            </p>
          ) : null}
          {items.map((i) => {
            const dur = duracionDe(i);
            const falta = faltaDe(i);
            const x = encaje(t, n, usarCompleto ? { completo: true } : { espacio }, dur);
            const deshabilitada = ocupado || !!falta || (!x.cabe && !moderador);
            const s = servicioDe(lectura, i.servicioHospitalId);
            return (
              <button
                key={`${i.ref.tipo}:${i.ref.id}`}
                type="button"
                className="mt-item"
                disabled={deshabilitada}
                data-item-cola={i.ref.id}
                onClick={() => {
                  setElegida(i.ref.id);
                  alElegir(i, usarCompleto);
                }}
                aria-label={`${i.paciente.iniciales}, ${i.complemento || i.codigo || "cirugía"}, ${textoDuracion(dur)}: ${falta ?? textoEncaje(x)}`}
              >
                <span className="mt-item-t">
                  <span className="mt-l2">
                    {moderador ? <Siglas servicio={s} /> : null} {quienEs(i.paciente)}{" "}
                    {i.pediatrico ? (
                      <span className="mt-p" role="img" aria-label="Pediátrico">
                        P
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-l3">
                    {i.complemento || (i.codigo ? "Sin complemento" : "Sin código")}
                    {i.codigo ? <span className="mt-cod"> {i.codigo}</span> : null}
                  </span>
                  {i.suspendida ? (
                    <span className="mt-l3" data-suspendida="">
                      <TextoSuspendida texto={textoDeSuspendida(i.suspendida)} />
                    </span>
                  ) : null}
                  {ocupado && elegida === i.ref.id ? (
                    <span className="mt-cabe">Guardando…</span>
                  ) : falta ? (
                    <span className="mt-falta">{falta}</span>
                  ) : (
                    <span className={x.cabe ? "mt-cabe" : "mt-falta"}>{textoEncaje(x)}</span>
                  )}
                </span>
                <span className="mt-item-du">{textoDuracion(dur)}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </Hoja>
  );
}
