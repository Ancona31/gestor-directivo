"use client";

import type { VistoAnestesiologo } from "@/lib/datos/quirofano/mesa/oficial";
import type { Visto } from "@/lib/dominio/guardado";
import { useState } from "react";
import { Boton, Hoja, Icono } from "@/componentes/ui";
import {
  contar,
  diaMes,
  momentoOficial,
  nssOficial,
  turnoOficial,
  type CambioOficial,
  type DiaOficial,
  type FilaOficial,
  type VersionOficial,
} from "@/lib/dominio/quirofano/mesa/oficial";
import { textoPublicar } from "@/lib/dominio/quirofano/mesa/franja";
import type { Turno } from "@/lib/dominio/quirofano/mesa/tipos";
import { BurbujaAlergias } from "../../alergias/BurbujaAlergias";

/** A quién se le pone el anestesiólogo: a todo el turno o a una sola cirugía. */
export interface DestinoAnestesiologo {
  fecha: string;
  salaId: string;
  sala: string;
  turno: Turno | null;
  /** Una sola cirugía. */
  fila: FilaOficial | null;
  actual: string | null;
  cirugias: number;
  /** Lo que se veía al abrir. */
  visto: Visto<VistoAnestesiologo>;
}

const sinAcentos = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Elegir de los ya usados con un toque, o escribir otro nombre. */
export function HojaAnestesiologo({
  destino: d,
  nombres,
  ocupado,
  alPoner,
  alCerrar,
}: {
  destino: DestinoAnestesiologo;
  nombres: readonly string[];
  ocupado: boolean;
  alPoner: (nombre: string) => void;
  alCerrar: () => void;
}) {
  const [q, setQ] = useState("");
  const texto = q.replace(/\s+/g, " ").trim();
  const hay = nombres.filter((n) => sinAcentos(n).includes(sinAcentos(texto)));
  const nuevo = texto && !nombres.some((n) => sinAcentos(n) === sinAcentos(texto)) ? texto : "";
  return (
    <Hoja
      abierto
      alCerrar={alCerrar}
      titulo="Anestesiólogo"
      descripcion={
        d.fila
          ? `Solo esta cirugía: ${d.fila.paciente ?? "sin nombre"}`
          : `${d.sala} · ${turnoOficial(d.fecha, d.turno)}: ${
              d.cirugias === 1 ? "su cirugía" : `las ${d.cirugias} cirugías`
            }`
      }
    >
      <form
        className="po-hoja"
        data-hoja-anestesiologo=""
        onSubmit={(e) => {
          e.preventDefault();
          if (texto && !ocupado) alPoner(nuevo || hay[0] || texto);
        }}
      >
        <input
          className="po-busca"
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          maxLength={120}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="done"
          placeholder={nombres.length ? "Buscar o escribir un nombre" : "Escribe el nombre"}
          aria-label="Buscar o escribir un nombre"
        />
        <div className="po-op">
          {hay.map((n) => (
            <button
              key={n}
              type="button"
              disabled={ocupado}
              aria-pressed={n === d.actual}
              onClick={() => alPoner(n)}
            >
              <span>{n}</span>
              {n === d.actual ? <Icono nombre="cheque" tamano={18} /> : null}
            </button>
          ))}
          {nuevo ? (
            <button
              type="button"
              disabled={ocupado}
              onClick={() => alPoner(nuevo)}
              data-poner-nuevo=""
            >
              <span>Poner «{nuevo}»</span>
            </button>
          ) : null}
          {d.actual && !texto ? (
            <button type="button" disabled={ocupado} data-tono="rojo" onClick={() => alPoner("")}>
              <span>Dejar en blanco</span>
            </button>
          ) : null}
        </div>
      </form>
    </Hoja>
  );
}

const Falta = () => <em className="po-mk">Falta</em>;

/** Todo lo de una cirugía como sale en la hoja, con lo que falta y lo que cambió. */
export function HojaFicha({
  fecha,
  fila: f,
  cambio,
  rutaMesa,
  ocupado,
  alAnestesiologo,
  alProcedencia,
  alCerrar,
}: {
  fecha: string;
  fila: FilaOficial;
  cambio: CambioOficial | null;
  rutaMesa: string;
  ocupado: boolean;
  alAnestesiologo: () => void;
  /**
   * Completar cama o externo (servicios sin Argus); null: se sabe por Piso. Va con lo que se veía. «sigue»: lo escrito no
   * se guardó y se conserva.
   */
  alProcedencia:
    ((texto: string, vista: string | null) => Promise<"quedo" | "dejo" | "sigue">) | null;
  alCerrar: () => void;
}) {
  // Lo escrito y lo que se veía al empezar: sigue aquí aunque otra persona la ponga mientras tanto.
  const [cama, setCama] = useState<{
    texto: string;
    vista: string | null;
    quedo?: boolean;
  } | null>(null);
  const dato = (k: string, v: React.ReactNode, ancho = false) => (
    <div data-ancho={ancho || undefined}>
      <dt>{k}</dt>
      <dd>{v || <Falta />}</dd>
    </div>
  );
  return (
    <Hoja
      abierto
      alCerrar={alCerrar}
      titulo={
        <>
          {f.paciente ?? "Sin nombre"}
          <BurbujaAlergias alergias={f.alergias} lugar="titulo" />
        </>
      }
      tituloLargo
      acciones={
        <a className="po-btn" href={`${rutaMesa}?vista=dia&dia=${fecha}`}>
          Corregir en la mesa
        </a>
      }
    >
      <div className="po-hoja" data-ficha-oficial={f.programacionId}>
        {cambio ? (
          <p className="po-paq" data-tono="naranja">
            <b>
              {cambio.tipo === "nueva"
                ? "Se agregó después de liberar"
                : "Cambió después de liberar"}
            </b>
            {cambio.tipo === "cambio" ? (
              <>
                <br />
                Antes: {cambio.de}
                <br />
                Ahora: {cambio.a}
              </>
            ) : null}
          </p>
        ) : null}
        <button type="button" className="po-fila po-sola" onClick={alAnestesiologo}>
          <Icono nombre="persona" tamano={20} />
          <span className="po-t">
            <small>Anestesiólogo</small>
            <b data-acento={!f.anestesiologo || undefined}>{f.anestesiologo ?? "Poner"}</b>
          </span>
          <Icono nombre="chevron-derecha" tamano={15} />
        </button>
        <dl className="po-datos">
          {dato(
            "Lugar",
            <>
              {f.sala} · {turnoOficial(fecha, f.turno)} ·{" "}
              <span className="tabular-nums">
                {f.inicio}–{f.fin}
              </span>
            </>,
            true,
          )}
          {(f.procedencia && (!cama || cama.quedo)) || !alProcedencia ? (
            dato("Procedencia", f.procedencia)
          ) : (
            <div data-ancho="">
              <dt>Procedencia</dt>
              <dd className="po-proc" data-poner-procedencia="">
                {!cama ? (
                  <>
                    <button
                      type="button"
                      className="po-btn"
                      disabled={ocupado}
                      onClick={() => void alProcedencia("Externo", f.procedencia)}
                    >
                      Externo
                    </button>
                    <button
                      type="button"
                      className="po-btn"
                      onClick={() => setCama({ texto: "", vista: f.procedencia })}
                    >
                      En cama
                    </button>
                  </>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const n = cama.texto.trim();
                      if (n && !ocupado)
                        void alProcedencia(`Cama ${n}`, cama.vista).then((x) => {
                          if (x !== "sigue")
                            setCama(x === "dejo" ? null : { ...cama, quedo: true });
                        });
                    }}
                  >
                    <input
                      className="po-busca"
                      autoFocus
                      autoComplete="off"
                      maxLength={20}
                      placeholder="218"
                      aria-label="Número de cama"
                      value={cama.texto}
                      onChange={(e) => setCama({ ...cama, texto: e.target.value })}
                    />
                    <button
                      type="submit"
                      className="po-btn"
                      disabled={!cama.texto.trim() || ocupado}
                    >
                      Guardar
                    </button>
                  </form>
                )}
              </dd>
            </div>
          )}
          {dato("Servicio", f.servicio)}
          {dato("Afiliación", <span className="tabular-nums">{nssOficial(f.nss)}</span>)}
          {dato("Agregado", f.agregado)}
          {dato("Edad", f.edad === null ? null : `${f.edad} años`)}
          {dato("Sexo", f.sexo)}
          {dato(
            "Diagnóstico",
            <>
              {f.cie10 ? <b>{f.cie10}</b> : <em className="po-mk">Falta CIE-10</em>}{" "}
              {f.diagnostico ?? <em className="po-mk">Falta el texto</em>}
            </>,
            true,
          )}
          {dato(
            "Procedimiento",
            <>
              {f.cie9 ? <b>{f.cie9}</b> : <em className="po-mk">Falta CIE-9</em>}{" "}
              {f.procedimiento ?? <em className="po-mk">Falta el texto</em>}
            </>,
            true,
          )}
          {dato("Cirujano", f.cirujano, true)}
        </dl>
      </div>
    </Hoja>
  );
}

/** Las cirugías a las que les falta algo; cada una abre su ficha. */
export function HojaFaltan({
  que,
  filas,
  alVer,
  alCerrar,
}: {
  que: string;
  filas: { fecha: string; fila: FilaOficial }[];
  alVer: (fecha: string, fila: FilaOficial) => void;
  alCerrar: () => void;
}) {
  return (
    <Hoja abierto alCerrar={alCerrar} titulo={`Sin ${que}`}>
      <div className="po-hoja">
        <div className="po-op">
          {filas.map(({ fecha, fila }) => (
            <button key={fila.programacionId} type="button" onClick={() => alVer(fecha, fila)}>
              <span>
                <b>{fila.paciente ?? "Sin nombre"}</b>
                <small>
                  {diaMes(fecha)} · {fila.sala} · {fila.inicio} · {fila.servicio}
                </small>
              </span>
              <Icono nombre="chevron-derecha" tamano={15} />
            </button>
          ))}
        </div>
      </div>
    </Hoja>
  );
}

/** Qué cambió, antes de publicar la versión nueva. */
export function HojaCambios({
  dias,
  ocupado,
  alPublicar,
  alVersiones,
  alCerrar,
}: {
  dias: readonly DiaOficial[];
  ocupado: boolean;
  /** Sin él solo se ve: ese día ya no se publica. */
  alPublicar: (() => void) | null;
  alVersiones: () => void;
  alCerrar: () => void;
}) {
  const varios = dias.length > 1;
  return (
    <Hoja
      abierto
      alCerrar={alCerrar}
      titulo={`${contar(
        dias.reduce((n, d) => n + d.cambios.length, 0),
        "cambio",
      )} sin publicar`}
      descripcion={
        varios
          ? "Las versiones de antes no se alteran"
          : `La versión ${dias[0].versiones[0]?.version ?? 1} no se altera`
      }
      acciones={
        alPublicar ? (
          <Boton
            icono="cheque"
            ancho="movil"
            cargando={ocupado}
            onClick={alPublicar}
            data-publicar=""
          >
            {textoPublicar(dias)}
          </Boton>
        ) : null
      }
    >
      <div className="po-hoja">
        <div className="po-op" data-lista-cambios="">
          {dias.flatMap((d) =>
            d.cambios.map((c) => (
              <div key={`${d.fecha}|${c.clave}`} className="po-camb">
                <b>{c.paciente ?? "Sin nombre"}</b>
                {varios ? <small>{diaMes(d.fecha)}</small> : null}
                {c.tipo === "cambio" ? (
                  <>
                    <small>Antes: {c.de}</small>
                    <small>Ahora: {c.a}</small>
                  </>
                ) : (
                  <small>{c.tipo === "nueva" ? `Se agregó: ${c.a}` : `Ya no va: ${c.de}`}</small>
                )}
              </div>
            )),
          )}
        </div>
        <div className="po-op">
          <button type="button" onClick={alVersiones} data-ver-versiones="">
            <span>Ver las versiones publicadas</span>
            <Icono nombre="chevron-derecha" tamano={15} />
          </button>
        </div>
      </div>
    </Hoja>
  );
}

export function HojaVersiones({
  versiones,
  zona,
  alVer,
  alCerrar,
}: {
  versiones: readonly VersionOficial[];
  zona: string;
  alVer: (version: number) => void;
  alCerrar: () => void;
}) {
  return (
    <Hoja abierto alCerrar={alCerrar} titulo="Versiones">
      <div className="po-hoja">
        <div className="po-op">
          {versiones.map((v) => (
            <button key={v.version} type="button" onClick={() => alVer(v.version)}>
              <span>
                <b>Versión {v.version}</b>
                <small>
                  {momentoOficial(v.en, zona)} · {v.por}
                </small>
              </span>
              <Icono nombre="chevron-derecha" tamano={15} />
            </button>
          ))}
        </div>
      </div>
    </Hoja>
  );
}
