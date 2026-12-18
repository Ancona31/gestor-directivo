"use client";

import type { CSSProperties, ReactNode } from "react";
import { Icono } from "@/componentes/ui";
import { fechaLarga, mayuscula } from "@/lib/dominio/quirofano/dia";
import { tipoDeLaFranja } from "@/lib/dominio/quirofano/tablero/no-realizadas";
import type { CirugiaTablero, SalaTablero } from "@/lib/dominio/quirofano/tablero/tipos";
import { horaDeMinuto } from "@/lib/dominio/quirofano/tiempo";
import { CodigoYTexto } from "./CodigoYTexto";
import { Fila, IconoConBurbuja, Resultado } from "./Piezas";

/**
 * Suspendidas y canceladas en el tablero (1139; Ángel, 18-dic: «Atenuadas en su hueco»). Solo
 * informativas: nunca se arrastran ni reciben nada. Se dibujan como una FRANJA compacta en el borde
 * de lo que hay en su lugar (la cirugía real manda y se ve completa; el hueco «Libre» sigue
 * tocable), o sola en su hora si su lugar ya no se dibuja (un día que ya pasó). La franja dice la
 * primera (hora y paciente) y «+N» con las demás; tocarla abre el detalle de todas.
 *
 * Suspendida: rojo atenuado, icono de pausa. Cancelada: rojo atenuado, texto tachado, icono de
 * tache. La palabra va en el icono (burbuja) y en la etiqueta accesible; el texto es AA.
 */

const PALABRA = { suspendida: "Suspendida", cancelada: "Cancelada" } as const;
const ICONO = { suspendida: "pausa", cancelada: "cruz" } as const;

const tipoDe = (c: CirugiaTablero): "suspendida" | "cancelada" =>
  c.noRealizada?.tipo ?? (c.estado === "cancelada" ? "cancelada" : "suspendida");

function etiqueta(c: CirugiaTablero) {
  const col = c.colegiada ? `${c.colegiada.servicio}, ` : "";
  return `${PALABRA[tipoDe(c)]}: ${horaDeMinuto(c.inicioMin)} a ${horaDeMinuto(c.inicioMin + c.duracionMin)}, ${col}${c.paciente}`;
}

export function FranjaNoRealizadas({
  lista,
  sola,
  alTocar,
}: {
  lista: readonly CirugiaTablero[];
  /** Ocupa su hora ella sola (nada más a la vista en su lugar). */
  sola?: boolean;
  alTocar: (lista: CirugiaTablero[], ancla: HTMLElement) => void;
}) {
  if (!lista.length) return null;
  const [c, ...resto] = lista;
  const t = tipoDe(c);
  const col = c.colegiada ?? null;
  return (
    <button
      type="button"
      className="qx-nr"
      data-no-realizada={tipoDeLaFranja(lista)}
      data-tipo-primera={t}
      data-sola={sola ? "" : undefined}
      data-cuantas={lista.length}
      data-cirugia-no-realizada={lista.map((x) => x.id).join(" ")}
      data-burbuja-fila=""
      aria-label={`${lista.map(etiqueta).join(". ")}. No ocupa el lugar. Ver detalle`}
      style={
        col
          ? ({
              ["--qc-serv" as string]: `light-dark(${col.claro}, ${col.oscuro})`,
            } as CSSProperties)
          : undefined
      }
      onClick={(e) => alTocar([...lista], e.currentTarget)}
    >
      <IconoConBurbuja titulo={PALABRA[t]} tono="rojo">
        <Icono nombre={ICONO[t]} />
      </IconoConBurbuja>
      <span className="qx-nr-t">{horaDeMinuto(c.inicioMin)}</span>
      {col ? <span className="qc-ab">{col.abreviatura}</span> : null}
      <span className="qx-nr-n">{c.paciente}</span>
      {resto.length ? (
        <span className="qx-nr-mas" aria-hidden="true">
          +{resto.length}
        </span>
      ) : null}
    </button>
  );
}

/** Título del detalle: «Suspendida», «Cancelada» o «3 que no se realizaron». */
export function tituloNoRealizadas(lista: readonly CirugiaTablero[]) {
  const c = lista[0];
  if (lista.length === 1)
    return {
      titulo: PALABRA[tipoDe(c)],
      subtitulo: `${mayuscula(fechaLarga(c.fecha))} · ${horaDeMinuto(c.inicioMin)}–${horaDeMinuto(c.inicioMin + c.duracionMin)}`,
    };
  return {
    titulo: `${lista.length} que no se realizaron`,
    subtitulo: mayuscula(fechaLarga(c.fecha)),
  };
}

/**
 * El detalle: de cada una, su lugar, el paciente y la operación, la causa (y qué falta), quién la
 * registró y cuándo; y, si se puede, el acceso a reprogramar la suspendida (`acciones`).
 */
export function DetalleNoRealizadas({
  lista,
  salas,
  accion,
}: {
  lista: readonly CirugiaTablero[];
  salas: readonly SalaTablero[];
  /** El botón de cada una (p. ej. «Reprogramar»), o null. */
  accion?: (c: CirugiaTablero) => ReactNode;
}) {
  return (
    <div data-detalle-no-realizadas="">
      {lista.map((c, i) => {
        const n = c.noRealizada;
        const t = tipoDe(c);
        const sala =
          c.salaColegiada ?? salas.find((s) => s.id === c.salaId)?.nombre ?? "Sala del servicio";
        return (
          <section
            key={c.id}
            data-no-realizada-detalle={t}
            style={i ? { marginTop: 14 } : undefined}
          >
            <Resultado
              tono="mal"
              titulo={`${PALABRA[t]}${n?.causa ? ` · ${n.causa}` : ""}`}
              icono={ICONO[t]}
            >
              {[n?.detalle, n?.queFalta ? `Falta: ${n.queFalta}` : null]
                .filter(Boolean)
                .join(". ") || "Sin nota."}
            </Resultado>
            <div className="qx-grp" style={{ marginTop: 8 }}>
              <Fila k="Lugar">
                {sala} · {horaDeMinuto(c.inicioMin)}–{horaDeMinuto(c.inicioMin + c.duracionMin)}
              </Fila>
              {c.colegiada ? <Fila k="Servicio">{c.colegiada.servicio}</Fila> : null}
              <Fila k="Paciente">
                <span className={t === "cancelada" ? "qx-tachado" : undefined}>{c.paciente}</span>
              </Fila>
              <Fila k="Operación planeada">
                <CodigoYTexto codigo={c.procedimientoCie9} texto={c.procedimiento} />
              </Fila>
              {c.cirujano ? <Fila k="Cirujano">{c.cirujano}</Fila> : null}
              <Fila k="Lo registró">
                {[n?.quien, n?.cuando].filter(Boolean).join(" · ") || "—"}
              </Fila>
              {t === "suspendida" && n && !n.reprogramable ? (
                <Fila k="Ahora">Ya tiene otra fecha</Fila>
              ) : null}
            </div>
            <p className="qx-nr-nota">
              {t === "suspendida"
                ? "Su lugar quedó libre: se puede programar otra cirugía ahí."
                : "No se reprograma. Su lugar quedó libre."}
            </p>
            {accion ? accion(c) : null}
          </section>
        );
      })}
    </div>
  );
}
