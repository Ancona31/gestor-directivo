"use client";

import { useState } from "react";
import { BurbujaIcono, Icono } from "@/componentes/ui";
import {
  JORNADAS,
  NOMBRE_JORNADA,
  opcionesHora,
  textoAprovechable,
  type HorariosPorTurno,
} from "@/lib/dominio/quirofano/mesa/configuracion";
import { rotuloTurno, TURNOS, validarHorario } from "@/lib/dominio/quirofano/mesa/horario";
import type { HorarioTurno, Jornada, Turno } from "@/lib/dominio/quirofano/mesa/tipos";

/** Qué es cada hora (burbuja de su encabezado). */
export const AYUDA_HORARIO: Record<
  keyof HorarioTurno | "papel",
  { titulo: string; texto: string }
> = {
  papel: {
    titulo: "En papel",
    texto: "El horario oficial del turno. Es el que sale impreso.",
  },
  papelInicio: { titulo: "En papel: empieza", texto: "Inicio oficial del turno." },
  papelFin: { titulo: "En papel: termina", texto: "Fin oficial del turno." },
  primera: {
    titulo: "Primera cirugía",
    texto: "Hora a la que entra la cirugía del espacio 1.",
  },
  fin: {
    titulo: "Fin aprovechable",
    texto:
      "Lo puesto en el turno debe haber terminado a esta hora. La suma de los tiempos de sala no puede pasarla.",
  },
  segundo: {
    titulo: "2.º no antes de",
    texto: "Si el espacio 1 está vacío, el espacio 2 empieza a esta hora.",
  },
};

const COLUMNAS: { clave: keyof HorarioTurno; corta: string }[] = [
  { clave: "primera", corta: "Primera cirugía" },
  { clave: "fin", corta: "Fin aprovechable" },
  { clave: "segundo", corta: "2.º no antes de" },
];

function Ayuda({ clave }: { clave: keyof typeof AYUDA_HORARIO }) {
  const a = AYUDA_HORARIO[clave];
  return (
    <BurbujaIcono titulo={a.titulo} texto={a.texto} className="cm-ayuda">
      <Icono nombre="info" tamano={14} />
    </BurbujaIcono>
  );
}

function Hora({
  valor,
  etiqueta,
  deshabilitado,
  alCambiar,
}: {
  valor: string;
  etiqueta: string;
  deshabilitado: boolean;
  alCambiar(v: string): void;
}) {
  return (
    <select
      className="cm-hora"
      aria-label={etiqueta}
      value={valor}
      disabled={deshabilitado}
      onChange={(e) => alCambiar(e.target.value)}
    >
      {opcionesHora(valor).map((h) => (
        <option key={h} value={h}>
          {h}
        </option>
      ))}
    </select>
  );
}

/**
 * Los seis horarios (entre semana y jornada acumulada × tres turnos) con selectores de media hora:
 * en papel, primera cirugía, fin aprovechable y «2.º no antes de». En escritorio es una tabla; en
 * el teléfono, un renglón por turno con sus horas, que se abre al tocarlo (maqueta de celular,
 * 23-dic): solo entonces salen sus campos.
 */
export function EditorHorario({
  valor,
  alCambiar,
  soloLectura = false,
  prefijo,
}: {
  valor: HorariosPorTurno;
  alCambiar(h: HorariosPorTurno): void;
  soloLectura?: boolean;
  /** Para los nombres accesibles («Sala 3 · Matutino: primera cirugía»). */
  prefijo?: string;
}) {
  // Teléfono: el turno abierto (en escritorio la hoja de estilos muestra siempre todos).
  const [abierto, setAbierto] = useState<string | null>(null);
  const cambiar = (j: Jornada, t: Turno, k: keyof HorarioTurno, v: string) =>
    alCambiar({ ...valor, [j]: { ...valor[j], [t]: { ...valor[j][t], [k]: v } } });
  const nombre = (j: Jornada, t: Turno, que: string) =>
    `${prefijo ? `${prefijo} · ` : ""}${rotuloTurno(t, j)}: ${que}`;

  return (
    <div className="cm-horario">
      {JORNADAS.map((j) => (
        <div key={j} className="cm-jornada" role="group" aria-label={NOMBRE_JORNADA[j]}>
          <div className="cm-fila cm-encabezado">
            <span className="cm-jornada-nombre">{NOMBRE_JORNADA[j]}</span>
            <span className="cm-col cm-col-papel">
              En papel <Ayuda clave="papel" />
            </span>
            {COLUMNAS.map((c) => (
              <span key={c.clave} className="cm-col">
                {c.corta} <Ayuda clave={c.clave} />
              </span>
            ))}
          </div>
          {TURNOS.map((t) => {
            const h = valor[j][t];
            const error = validarHorario(h);
            return (
              <div
                key={t}
                className="cm-fila"
                data-turno={t}
                data-jornada={j}
                data-plegada={abierto === `${j}-${t}` || error ? undefined : ""}
              >
                <span className="cm-turno">
                  <b>{rotuloTurno(t, j)}</b>
                  <small>{error ? null : textoAprovechable(h)}</small>
                </span>
                <button
                  type="button"
                  className="cm-abrir"
                  aria-expanded={abierto === `${j}-${t}`}
                  aria-label={nombre(j, t, `${h.primera} a ${h.fin}`)}
                  onClick={() => setAbierto((a) => (a === `${j}-${t}` ? null : `${j}-${t}`))}
                >
                  <span>
                    {h.primera}–{h.fin}
                  </span>
                  <Icono nombre="chevron-abajo" tamano={14} grosor={2.4} />
                </button>
                <span className="cm-campo cm-col-papel">
                  <span className="cm-etq" aria-hidden="true">
                    En papel
                  </span>
                  <span className="cm-papel">
                    <Hora
                      valor={h.papelInicio}
                      etiqueta={nombre(j, t, "en papel empieza")}
                      deshabilitado={soloLectura}
                      alCambiar={(v) => cambiar(j, t, "papelInicio", v)}
                    />
                    <span aria-hidden="true">–</span>
                    <Hora
                      valor={h.papelFin}
                      etiqueta={nombre(j, t, "en papel termina")}
                      deshabilitado={soloLectura}
                      alCambiar={(v) => cambiar(j, t, "papelFin", v)}
                    />
                  </span>
                </span>
                {COLUMNAS.map((c) => (
                  <span key={c.clave} className="cm-campo">
                    <span className="cm-etq" aria-hidden="true">
                      {c.corta}
                    </span>
                    <Hora
                      valor={h[c.clave]}
                      etiqueta={nombre(j, t, c.corta.toLowerCase())}
                      deshabilitado={soloLectura}
                      alCambiar={(v) => cambiar(j, t, c.clave, v)}
                    />
                  </span>
                ))}
                {error ? (
                  <p className="cm-error-fila" role="alert">
                    {error}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
