"use client";

import { useEffect, useMemo, useState } from "react";
import { copiarTexto, Icono } from "@/componentes/ui";
import {
  datosParaCopiar,
  diasDelRango,
  estadoCaptura,
  huellaCaptura,
  momentoLargo,
  textoCambio,
  textoCopiarTodo,
  textoSangreLargo,
  semanaCorta,
  textoSemana,
  type CirugiaColegiada,
  type SemanaPublica,
} from "@/lib/dominio/quirofano/acta-colegiada";
import { fechaLarga, mayuscula } from "@/lib/dominio/quirofano/dia";
import { duracionCorta } from "@/lib/dominio/quirofano/tiempo";
import { PALETA_SERVICIOS } from "@/lib/dominio/quirofano/colores";
import { codigoConTexto } from "@/lib/dominio/quirofano/cie";
import { casilla } from "@/lib/navegacion/pestana";

/** Lo que se está viendo; `dia` y `semana` sin elegir: la primera semana y su primer día con cirugías. */
export interface VistaPublica {
  semana: string | null;
  vista: "semana" | "dia";
  dia: string | null;
  sel: string | null;
  ficha: boolean;
  servicio: string;
  sala: string;
}
export const INICIO: VistaPublica = {
  semana: null,
  vista: "dia",
  dia: null,
  sel: null,
  ficha: false,
  servicio: "",
  sala: "",
};

/** Las palomitas «Ya lo capturé» de este equipo (solo aquí: nunca salen del navegador). */
const CAPTURADAS = casilla("argus-programacion-capturadas");

function leerCapturadas(): Record<string, string> {
  try {
    const t = CAPTURADAS.leer();
    const o = t ? (JSON.parse(t) as unknown) : null;
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, string>) : {};
  } catch {
    return {};
  }
}
function guardarCapturadas(c: Record<string, string>) {
  // Sin almacenamiento (ventana privada): la palomita dura mientras la página esté abierta.
  CAPTURADAS.poner(JSON.stringify(c));
}

function estiloColor(c: CirugiaColegiada) {
  const p = PALETA_SERVICIOS[c.servicio.color] ?? PALETA_SERVICIOS[0];
  return { "--sc": `light-dark(${p.claro}, ${p.oscuro})` } as React.CSSProperties;
}

function BotonCopiar({
  valor,
  etiqueta,
  texto = "Copiar",
}: {
  valor: string;
  etiqueta: string;
  texto?: string;
}) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!ok) return;
    const t = window.setTimeout(() => setOk(false), 1400);
    return () => window.clearTimeout(t);
  }, [ok]);
  return (
    <button
      type="button"
      className="pp-copiar"
      data-ok={ok ? "" : undefined}
      aria-label={`Copiar ${etiqueta}`}
      disabled={!valor}
      onClick={async () => setOk(await copiarTexto(valor))}
    >
      <Icono nombre={ok ? "cheque" : "copiar"} tamano={15} />
      <span>{ok ? "Copiado" : texto}</span>
    </button>
  );
}

/**
 * La programación autorizada de la semana (maqueta `vPub`): encabezado con quién y cuándo la
 * autorizó y cuánto lleva capturado este equipo; los cambios posteriores resaltados; Semana | Día;
 * en el día, la lista por sala y la ficha de cada cirugía con un botón de copiar por dato y «Copiar
 * todo». Nada se envía: todo es copiar y pegar a mano. Con más de una semana autorizada, abre la primera sin
 * terminar y se puede elegir la otra.
 */
export function ProgramacionPublica({
  semanas,
  ver,
  alVer,
}: {
  semanas: readonly SemanaPublica[];
  ver: VistaPublica;
  alVer: (d: Partial<VistaPublica>) => void;
}) {
  const datos = semanas.find((s) => s.desde === ver.semana) ?? semanas[0];
  const dias = useMemo(() => diasDelRango(datos.desde, datos.hasta), [datos.desde, datos.hasta]);
  const conCirugias = dias.find((d) => datos.cirugias.some((c) => c.fecha === d)) ?? dias[0];
  const { vista, sel, ficha } = ver;
  const dia = ver.dia && dias.includes(ver.dia) ? ver.dia : conCirugias;
  const [capturadas, setCapturadas] = useState<Record<string, string>>({});
  useEffect(() => {
    // Las palomitas viven solo en este equipo: se leen al montar (el servidor no las conoce).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCapturadas(leerCapturadas());
  }, []);

  const zona = datos.zona;
  const servicios = useMemo(() => {
    const m = new Map<string, CirugiaColegiada["servicio"]>();
    for (const c of datos.cirugias) m.set(c.servicio.abreviatura, c.servicio);
    return [...m.values()].sort((a, b) => a.abreviatura.localeCompare(b.abreviatura, "es"));
  }, [datos.cirugias]);
  // Lo elegido, si esta semana lo tiene.
  const servicio = servicios.some((s) => s.abreviatura === ver.servicio) ? ver.servicio : "";
  const sala = datos.salas.some((s) => s.id === ver.sala) ? ver.sala : "";
  const filtradas = datos.cirugias.filter(
    (c) => (!servicio || c.servicio.abreviatura === servicio) && (!sala || c.salaId === sala),
  );
  const delDia = filtradas
    .filter((c) => c.fecha === dia)
    .sort(
      (a, b) =>
        datos.salas.findIndex((s) => s.id === a.salaId) -
          datos.salas.findIndex((s) => s.id === b.salaId) ||
        a.horaInicio.localeCompare(b.horaInicio),
    );
  const actual = delDia.find((c) => c.id === sel) ?? delDia[0] ?? null;
  const base =
    vista === "semana" ? filtradas.filter((c) => !c.cancelada) : delDia.filter((c) => !c.cancelada);
  const hechas = base.filter((c) => estadoCaptura(c, capturadas) === "ok").length;
  const revisar = base.filter((c) => estadoCaptura(c, capturadas) === "revisar").length;
  const cambiosDe = (c: CirugiaColegiada) => datos.cambios.filter((k) => k.programacionId === c.id);

  function marcar(c: CirugiaColegiada) {
    const e = estadoCaptura(c, capturadas);
    const nuevas = { ...capturadas };
    if (e === "ok") delete nuevas[c.id];
    else nuevas[c.id] = huellaCaptura(c);
    setCapturadas(nuevas);
    guardarCapturadas(nuevas);
    if (e !== "ok") {
      // «Ya lo capturé» pasa a la siguiente.
      const i = delDia.findIndex((x) => x.id === c.id);
      const sig = delDia.slice(i + 1).find((x) => !x.cancelada);
      if (sig) alVer({ sel: sig.id });
    }
  }

  function abrir(c: CirugiaColegiada) {
    alVer({ dia: c.fecha, sel: c.id, vista: "dia", ficha: true });
  }

  const iDia = dias.indexOf(dia);
  const semana = textoSemana(datos.desde, datos.hasta);

  return (
    <div className="pp-cuerpo">
      <header className="pp-h">
        <div className="pp-h-t">
          <small>{datos.unidad}</small>
          <h1>Programación quirúrgica</h1>
          <p>{mayuscula(semana)} · solo lectura</p>
          <p className="pp-aut">
            <Icono nombre="cheque" tamano={15} />
            <span>
              Autorizada el {momentoLargo(datos.autorizadaEn, zona)}
              {datos.autorizadaPor ? ` por ${datos.autorizadaPor}` : ""}
            </span>
          </p>
        </div>
        <div className="pp-cuenta" role="status">
          <span>
            <b>
              {hechas} de {base.length}
            </b>{" "}
            capturadas {vista === "semana" ? "esta semana" : "este día"}
            {revisar ? <span className="pp-revisar"> · {revisar} por revisar</span> : null}
          </span>
          <div className="pp-barra-avance">
            <i
              style={{ width: `${base.length ? Math.round((hechas / base.length) * 100) : 0}%` }}
            />
          </div>
        </div>
      </header>

      {semanas.length > 1 ? (
        <div className="pp-seg pp-semanas" role="radiogroup" aria-label="Semana">
          {semanas.map((s) => (
            <button
              key={s.desde}
              type="button"
              role="radio"
              aria-checked={s === datos}
              onClick={() => alVer({ ...INICIO, semana: s.desde, vista })}
            >
              {semanaCorta(s.desde, s.hasta)}
            </button>
          ))}
        </div>
      ) : null}

      {datos.cambios.length ? (
        <div className="pp-cambios" role="note">
          <Icono nombre="lapiz" tamano={18} />
          <div>
            <b>
              {datos.cambios.length === 1
                ? "1 cambio después de la autorización"
                : `${datos.cambios.length} cambios después de la autorización`}
            </b>
            {datos.cambios.map((k, i) => {
              const c = datos.cirugias.find((x) => x.id === k.programacionId);
              return (
                <button
                  key={`${k.programacionId}-${i}`}
                  type="button"
                  className="pp-cambio"
                  disabled={!c}
                  onClick={() => c && abrir(c)}
                >
                  {textoCambio(k, zona)} · {k.paciente}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="pp-herr">
        <div className="pp-seg" role="radiogroup" aria-label="Vista">
          {(["semana", "dia"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={vista === v}
              onClick={() => alVer({ vista: v, ficha: false })}
            >
              {v === "semana" ? "Semana" : "Día"}
            </button>
          ))}
        </div>
        {vista === "dia" ? (
          <div className="pp-dias">
            <button
              type="button"
              className="pp-flecha"
              aria-label="Día anterior"
              disabled={iDia <= 0}
              onClick={() => alVer({ dia: dias[iDia - 1], ficha: false })}
            >
              <Icono nombre="chevron-derecha" tamano={18} className="rotate-180" />
            </button>
            <b>{mayuscula(fechaLarga(dia))}</b>
            <button
              type="button"
              className="pp-flecha"
              aria-label="Día siguiente"
              disabled={iDia >= dias.length - 1}
              onClick={() => alVer({ dia: dias[iDia + 1], ficha: false })}
            >
              <Icono nombre="chevron-derecha" tamano={18} />
            </button>
          </div>
        ) : null}
        <div className="pp-filtros">
          <select
            aria-label="Servicio"
            value={servicio}
            onChange={(e) => alVer({ servicio: e.target.value })}
          >
            <option value="">Servicios</option>
            {servicios.map((s) => (
              <option key={s.abreviatura} value={s.abreviatura}>
                {s.abreviatura} · {s.nombre}
              </option>
            ))}
          </select>
          <select aria-label="Sala" value={sala} onChange={(e) => alVer({ sala: e.target.value })}>
            <option value="">Salas</option>
            {datos.salas.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </div>
      </div>

      {vista === "semana" ? (
        <div className="pp-semana">
          {dias.map((d) => {
            const L = filtradas
              .filter((c) => c.fecha === d)
              .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
            return (
              <section key={d} className="pp-sem-dia" aria-label={fechaLarga(d)}>
                <button
                  type="button"
                  className="pp-sem-t"
                  onClick={() => alVer({ dia: d, vista: "dia", ficha: false })}
                >
                  <b>{mayuscula(fechaLarga(d))}</b>
                  <span>{L.length === 1 ? "1 cirugía" : `${L.length} cirugías`}</span>
                </button>
                {L.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="pp-sem-c"
                    data-cancelada={c.cancelada ? "" : undefined}
                    onClick={() => abrir(c)}
                  >
                    <Marca c={c} capturadas={capturadas} />
                    <b>{c.horaInicio}</b>
                    <span className="pp-ab" style={estiloColor(c)}>
                      {c.servicio.abreviatura}
                    </span>
                    <span className="pp-nm">{c.paciente}</span>
                    <small>{c.salaId}</small>
                  </button>
                ))}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="pp-dia" data-ficha={ficha ? "" : undefined}>
          <div className="pp-lista" aria-label="Cirugías del día">
            {datos.salas.map((s) => {
              const G = delDia.filter((c) => c.salaId === s.id);
              if (!G.length) return null;
              return (
                <div key={s.id}>
                  <div className="pp-lista-h">
                    <span>{s.nombre}</span>
                    <span>{G.length}</span>
                  </div>
                  {G.map((c) => {
                    const e = estadoCaptura(c, capturadas);
                    return (
                      <div
                        key={c.id}
                        className="pp-r"
                        aria-current={c.id === actual?.id ? "true" : undefined}
                        data-cancelada={c.cancelada ? "" : undefined}
                      >
                        <button
                          type="button"
                          className="pp-ck"
                          data-estado={e || undefined}
                          aria-pressed={Boolean(e)}
                          aria-label={`Ya lo capturé: ${c.paciente}`}
                          onClick={() => marcar(c)}
                        >
                          <i>
                            {e === "ok" ? (
                              <Icono nombre="cheque" tamano={13} />
                            ) : e === "revisar" ? (
                              "!"
                            ) : null}
                          </i>
                        </button>
                        <button
                          type="button"
                          className="pp-rb"
                          onClick={() => alVer({ sel: c.id, ficha: true })}
                        >
                          <span className="pp-l1">
                            <b>{c.horaInicio}</b>
                            {duracionCorta(c.duracionMin)}
                            <span className="pp-ab" style={estiloColor(c)}>
                              {c.servicio.abreviatura}
                            </span>
                            {c.cancelada ? (
                              <span className="pp-chip" data-tono="rojo">
                                Cancelada
                              </span>
                            ) : e === "revisar" ? (
                              <span className="pp-chip" data-tono="naranja">
                                Revisar
                              </span>
                            ) : cambiosDe(c).length ? (
                              <span className="pp-chip" data-tono="naranja">
                                Cambió
                              </span>
                            ) : null}
                          </span>
                          <span className="pp-nm">{c.paciente}</span>
                          <small>
                            {codigoConTexto(c.procedimientoCie9, c.procedimiento, null)}
                          </small>
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {!delDia.length ? (
              <p className="pp-nada">Sin cirugías este día con estos filtros.</p>
            ) : null}
          </div>
          {actual ? (
            <Ficha
              c={actual}
              indice={delDia.indexOf(actual)}
              total={delDia.length}
              cambios={cambiosDe(actual)}
              zona={zona}
              estado={estadoCaptura(actual, capturadas)}
              alMarcar={() => marcar(actual)}
              alMover={(d) => {
                const otra = delDia[delDia.indexOf(actual) + d];
                if (otra) alVer({ sel: otra.id });
              }}
              alLista={() => alVer({ ficha: false })}
            />
          ) : null}
        </div>
      )}

      <footer className="pp-pie">
        <b>La app no envía nada a otros sistemas; la captura es a mano.</b>
        <span>
          Solo lectura · cada semana deja de verse cuando termina · las palomitas se guardan solo en
          este equipo.
        </span>
        <button
          type="button"
          className="pp-limpiar"
          onClick={() => {
            setCapturadas({});
            guardarCapturadas({});
          }}
        >
          Quitar mis palomitas
        </button>
      </footer>
    </div>
  );
}

function Marca({ c, capturadas }: { c: CirugiaColegiada; capturadas: Record<string, string> }) {
  const e = estadoCaptura(c, capturadas);
  return (
    <span className="pp-ck-mini" data-estado={e || undefined} aria-hidden="true">
      {e === "ok" ? <Icono nombre="cheque" tamano={11} /> : e === "revisar" ? "!" : null}
    </span>
  );
}

function Ficha({
  c,
  indice,
  total,
  cambios,
  zona,
  estado,
  alMarcar,
  alMover,
  alLista,
}: {
  c: CirugiaColegiada;
  indice: number;
  total: number;
  cambios: SemanaPublica["cambios"];
  zona: string;
  estado: "" | "ok" | "revisar";
  alMarcar: () => void;
  alMover: (d: -1 | 1) => void;
  alLista: () => void;
}) {
  const datos = datosParaCopiar(c, c.salaId);
  return (
    <section className="pp-ficha" aria-label={`Datos de la cirugía de ${c.paciente}`}>
      <div className="pp-ficha-nav">
        <button type="button" className="pp-volver" onClick={alLista}>
          <Icono nombre="chevron-derecha" tamano={16} className="rotate-180" />
          Lista
        </button>
        <span className="pp-n">
          {indice + 1} de {total}
        </span>
        <button
          type="button"
          className="pp-flecha"
          aria-label="Cirugía anterior"
          disabled={indice <= 0}
          onClick={() => alMover(-1)}
        >
          <Icono nombre="chevron-derecha" tamano={16} className="rotate-180" />
        </button>
        <button
          type="button"
          className="pp-flecha"
          aria-label="Cirugía siguiente"
          disabled={indice >= total - 1}
          onClick={() => alMover(1)}
        >
          <Icono nombre="chevron-derecha" tamano={16} />
        </button>
      </div>
      <div className="pp-ficha-h">
        <span className="pp-ab" style={estiloColor(c)}>
          {c.servicio.abreviatura}
        </span>
        <div className="pp-quien">
          <h2>{c.paciente}</h2>
          <small>
            {c.servicio.nombre} · {c.salaId} · {c.horaInicio}–{c.horaFin} · Sangre:{" "}
            {textoSangreLargo(c.sangre)}
          </small>
        </div>
        <div className="pp-acciones">
          <BotonCopiar valor={textoCopiarTodo(datos)} etiqueta="todo" texto="Copiar todo" />
          {c.cancelada && !estado ? null : (
            <button
              type="button"
              className="pp-capturar"
              data-estado={estado || undefined}
              onClick={alMarcar}
            >
              {estado === "revisar" ? (
                "Ya lo corregí"
              ) : (
                <>
                  <Icono nombre="cheque" tamano={15} />
                  {estado === "ok" ? "Capturada" : "Ya lo capturé"}
                </>
              )}
            </button>
          )}
        </div>
      </div>
      {cambios.length || c.cancelada ? (
        <div className="pp-aviso" data-tono={c.cancelada ? "rojo" : "naranja"}>
          {cambios.map((k, i) => (
            <b key={i}>{textoCambio(k, zona)}.</b>
          ))}
          {cambios.find((k) => k.motivo) ? (
            <small>Motivo: {cambios.findLast((k) => k.motivo)?.motivo}.</small>
          ) : null}
          {c.cancelada ? (
            <small>Si ya la capturaste, cancélala también en el sistema institucional.</small>
          ) : estado === "revisar" ? (
            <small>
              La capturaste antes de este cambio: corrígela en el sistema institucional y toca «Ya
              lo corregí».
            </small>
          ) : null}
        </div>
      ) : null}
      <div className="pp-datos">
        {datos.map((d) => (
          <div className="pp-dato" key={d.etiqueta}>
            <span className="pp-k">
              {d.etiqueta}
              <b className="pp-v">{d.valor || "—"}</b>
              {d.detalle ? <small>{d.detalle}</small> : null}
            </span>
            <BotonCopiar valor={d.copia ?? d.valor} etiqueta={d.etiqueta} />
          </div>
        ))}
      </div>
      <p className="pp-nota">
        «Ya lo capturé» se guarda solo en este equipo y pasa a la siguiente.
      </p>
    </section>
  );
}
