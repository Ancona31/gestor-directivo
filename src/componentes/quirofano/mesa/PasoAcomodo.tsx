"use client";

import type { ReactNode } from "react";
import { Boton } from "@/componentes/ui";
import { ordenarCola } from "@/lib/dominio/quirofano/mesa/cola";
import { permisosMesa } from "@/lib/dominio/quirofano/mesa/permisos";
import { ChipServicio } from "./ChipServicio";
import { useMesa } from "./contexto";
import { Equilibrio } from "./Equilibrio";
import { FilaCola, FilaPuesta } from "./Filas";
import { puestasDeLaSemana } from "./VistaTodos";

/**
 * Paso 3 del orden del día (y el panel del moderador fuera de la junta): el servicio en turno, su
 * cola (tomar una → se resalta dónde cabe → tocar el «+»), lo que ya tiene espacio y, en la junta,
 * «Proponer espacios» (borrador que se manda con «Enviar al jefe» desde la banda de la mesa).
 */
export function PasoAcomodo({ junta, arriba }: { junta: boolean; arriba?: ReactNode }) {
  const m = useMesa();
  const operan = m.lectura.servicios.filter((s) => s.opera);
  const conAlgo = operan.filter(
    (s) =>
      m.cola.some((i) => i.servicioHospitalId === s.id) ||
      puestasDeLaSemana(m).some((c) => c.servicioHospitalId === s.id),
  );
  const lista = conAlgo.length ? conAlgo : operan;
  const sh = m.servicioEnTurno ?? lista[0]?.id ?? null;
  const s = sh ? m.servicios.get(sh) : undefined;
  const cola = ordenarCola(m.cola.filter((i) => i.servicioHospitalId === sh));
  const puestas = puestasDeLaSemana(m)
    .filter((c) => c.servicioHospitalId === sh)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.inicioMin - b.inicioMin);
  const total = cola.length + puestas.length;
  const p = permisosMesa(m.lectura.fase, "moderador", { esSuyo: true, turnoDeSuServicio: false });
  const k = lista.findIndex((x) => x.id === sh);
  const siguiente = lista.length > 1 ? lista[(k + 1) % lista.length] : null;
  const conBorrador = m.borradorServicio === sh;
  const listas = cola.filter((i) => i.protocolo.completo).length;
  return (
    <div className="mesa-panel">
      <div className="mesa-ph">
        <h2>{junta ? `En turno: ${s?.nombre ?? "—"}` : "Turnos abiertos"}</h2>
        <small>
          {junta
            ? "Toma una de la cola y toca un «+»"
            : (p.motivo ?? "Toma una de la cola de cualquier servicio y toca un «+»")}
        </small>
      </div>
      <div className="mesa-stabs" role="group" aria-label="Servicios">
        {lista.map((x) => {
          const n = m.cola.filter((i) => i.servicioHospitalId === x.id).length;
          return (
            <button
              key={x.id}
              type="button"
              className="mesa-stab"
              aria-pressed={x.id === sh}
              onClick={() => m.ponerEnTurno(x.id)}
              aria-label={`${x.nombre}: ${n} en cola`}
              data-mesa-pista={`${x.nombre}: ${n} en cola`}
            >
              <ChipServicio servicio={x} tamano="semana" />
              <span className="mesa-cnt">{n}</span>
            </button>
          );
        })}
      </div>
      <div className="mesa-pb mesa-scroll">
        {arriba}
        {!junta ? <Equilibrio alTocar={(x) => m.ponerEnTurno(x)} /> : null}
        {s ? (
          <div className="mesa-carga">
            <div>
              <span>Con espacio</span>
              <b>
                {puestas.length} de {total}
              </b>
            </div>
            <div
              className="mesa-barra"
              aria-hidden="true"
              style={{ ["--mesa-serv" as string]: "var(--color-acento)" }}
            >
              <i style={{ width: `${total ? (puestas.length / total) * 100 : 0}%` }} />
            </div>
          </div>
        ) : null}
        <h3 className="mesa-sub">
          {junta ? "Cola · toma una y toca un «+»" : `Cola de ${s?.abreviatura ?? "—"}`}
          <span className="mesa-cnt">{cola.length}</span>
        </h3>
        {cola.length === 0 ? (
          <p className="mesa-calma">Todo lo de {s?.nombre ?? "este servicio"} tiene espacio.</p>
        ) : null}
        {cola.map((i, n) => (
          <FilaCola key={i.ref.id} item={i} orden={n + 1} puedeTomar={p.apartar} />
        ))}
        {puestas.length ? <h3 className="mesa-sub">Con espacio</h3> : null}
        {puestas.map((c) => (
          <FilaPuesta key={c.programacionId} c={c} />
        ))}
      </div>
      {junta ? (
        <div className="mesa-pf">
          {conBorrador ? (
            <Boton variante="gris" ancho="completo" onClick={m.descartarBorrador}>
              Descartar borrador
            </Boton>
          ) : (
            <Boton
              ancho="completo"
              icono="cuadricula"
              disabled={!sh || listas === 0 || m.ocupado}
              onClick={() => sh && m.proponer(sh)}
            >
              Proponer espacios
            </Boton>
          )}
          <Boton
            variante="gris"
            ancho="completo"
            icono="flecha-derecha"
            disabled={!siguiente}
            onClick={() => siguiente && m.ponerEnTurno(siguiente.id)}
          >
            Siguiente
          </Boton>
        </div>
      ) : null}
    </div>
  );
}
