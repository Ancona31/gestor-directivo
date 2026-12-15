"use client";

import { useRef, useState, type ReactNode } from "react";
import { Aviso, Boton, BurbujaIcono, Icono, clasesBoton } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { BuscadorCie } from "@/componentes/quirofano/BuscadorCie";
import type { CierreBd } from "@/lib/datos/quirofano/cierre";
import {
  CAUSAS_CANCELACION,
  GRUPOS_SUSPENSION,
  causaConGrupo,
  esInherente,
  regresaACola,
  type GrupoCausa,
} from "@/lib/dominio/quirofano/causas";
import {
  AYUDA_HERIDA,
  HERIDAS,
  PASO_MINUTOS,
  RAZONES_EVOLUCION,
  SALIDAS_OPERADO,
  SANGRADO_RAPIDO,
  datosCierre,
  datosNoRealizada,
  estadoInicial,
  faltan,
  pideHb,
  sangradoMl,
  todoLoPedido,
  type EstadoCierre,
} from "@/lib/dominio/quirofano/cierre";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import {
  buscarCie9Cierre,
  cerrarCirugiaAccion,
  noRealizadaAccion,
  type ResultadoCerrar,
} from "@/lib/servidor/quirofano/cierre";
import "./cierre.css";

/**
 * Cierre de una cirugía (quirofano-dia.md §3 y §4; maqueta «Cierre por QR»): el mismo formulario
 * para el QR de la hoja y para «Cerrar a mano». En orden y con el menor número de toques (caso
 * normal: 7; internado, 8: «¿Cómo sale?», 0964). El tipo de herida nunca viene marcado. Si no se
 * realizó: suspendida (se reprograma) o cancelada (ya no se opera) con su causa oficial, en dos toques
 * (grupo y motivo).
 */

type Fin =
  | { tipo: "cerrada"; r: ResultadoCerrar; sangrado: number }
  | { tipo: "suspendida" | "cancelada"; causa: string; inherente: boolean };

const hora = (ms: number, zona: string) =>
  new Intl.DateTimeFormat("es-MX", {
    timeZone: zona,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(ms));

function Pregunta({
  titulo,
  nota,
  pendiente,
  falta,
  children,
  id,
}: {
  titulo: ReactNode;
  nota?: ReactNode;
  pendiente?: boolean;
  /** Mensaje en rojo (solo tras intentar guardar). */
  falta?: string | null;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section
      className="cz-qb"
      data-pendiente={pendiente ? "" : undefined}
      data-falta={falta ? "" : undefined}
      data-pregunta={id}
    >
      <h3 className="cz-qt">
        {titulo}
        {nota ? <small>{nota}</small> : null}
      </h3>
      {children}
      {falta ? (
        <p className="cz-qf" role="alert">
          <Icono nombre="atencion" tamano={15} />
          {falta}
        </p>
      ) : null}
    </section>
  );
}

function SiNo({
  valor,
  alElegir,
  etiqueta,
  si = "Sí",
  no = "No",
  noPrimero = false,
  siDeshabilitado = false,
}: {
  valor: boolean | null;
  alElegir: (v: boolean) => void;
  etiqueta: string;
  si?: string;
  no?: string;
  noPrimero?: boolean;
  siDeshabilitado?: boolean;
}) {
  const b = (v: boolean) => (
    <button
      key={String(v)}
      type="button"
      aria-pressed={valor === v}
      disabled={v && siDeshabilitado}
      onClick={() => alElegir(v)}
    >
      {v ? si : no}
    </button>
  );
  return (
    <div className="cz-yn" role="group" aria-label={etiqueta}>
      {noPrimero ? [b(false), b(true)] : [b(true), b(false)]}
    </div>
  );
}

export function FormularioCierre({
  c,
  via,
  ahora,
  nombre,
}: {
  c: CierreBd;
  via: "qr" | "mano";
  /** Instante del servidor (las horas de una urgencia sin programación arrancan de aquí). */
  ahora: number;
  /** Quién llena (queda a su nombre). */
  nombre: string | null;
}) {
  const [e, setE] = useState<EstadoCierre>(() =>
    estadoInicial({
      inicio: c.inicio,
      fin: c.fin,
      cirujanoId: c.cirujano_id,
      mayor: c.mayor,
      material: c.material.map((m) => ({
        clave: m.clave,
        descripcion: m.descripcion,
        cantidad: m.cantidad,
      })),
      ahora,
      internado: c.internado === true,
    }),
  );
  const [intento, setIntento] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cambiarCirujano, setCambiarCirujano] = useState(false);
  const [fin, setFin] = useState<Fin | null>(null);
  const clave = useRef<string | null>(null);
  const cambiar = (f: (x: EstadoCierre) => EstadoCierre) => {
    setError(null);
    setE(f);
  };
  const lista = faltan(e);
  const marca = (k: string) => intento && lista.includes(k);

  if (fin) return <Terminado c={c} fin={fin} via={via} nombre={nombre} />;

  const cirujano = c.cirujanos.find((x) => x.id === e.cirujanoId)?.nombre ?? "Sin asignar";
  const sangrado = sangradoMl(e);

  async function guardar() {
    if (lista.length) {
      setIntento(true);
      document
        .querySelector("[data-falta]")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setGuardando(true);
    setError(null);
    clave.current ??= crypto.randomUUID();
    if (e.realizada) {
      const r = await cerrarCirugiaAccion(c.cirugia_id, datosCierre(e), via, clave.current).catch(
        fallaDeAccionCallada,
      );
      setGuardando(false);
      if (!r) return setError("No se pudo guardar. Vuelve a intentarlo.");
      if (!r.ok) return setError(r.mensaje);
      setFin({ tipo: "cerrada", r, sangrado: sangrado ?? 0 });
    } else {
      const d = datosNoRealizada(e);
      const r = await noRealizadaAccion(
        c.cirugia_id,
        { tipo: d.tipo!, causa: d.causa!, detalle: d.detalle, queFalta: d.queFalta },
        via,
        clave.current,
      ).catch(fallaDeAccionCallada);
      setGuardando(false);
      if (!r) return setError("No se pudo guardar. Vuelve a intentarlo.");
      if (!r.ok) return setError(r.mensaje);
      setFin({
        tipo: d.tipo!,
        causa: r.causaTexto || causaConGrupo(d.causa!) || "",
        inherente: esInherente(d.causa!),
      });
    }
  }

  const grupo = GRUPOS_SUSPENSION.find((g) => g.clave === e.grupo) ?? null;

  return (
    <div className="cz" data-cierre={c.cirugia_id}>
      <header className="cz-top">
        <b>{c.paciente}</b>
        <small>
          {[
            c.origen === "urgencia" ? "Urgencia" : c.sala,
            c.inicio ? hora(Date.parse(c.inicio), c.zona) : null,
            c.procedimiento,
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </header>

      {!c.cerrable ? (
        <Aviso tono="info" titulo="Todavía no es su día" className="mt-3">
          Se cierra el día de la cirugía. Si no se va a realizar, regístralo aquí.
        </Aviso>
      ) : null}

      <Pregunta
        titulo="¿Se realizó la cirugía?"
        pendiente={e.realizada === null}
        falta={marca("si se realizó") ? "Falta decir si se realizó." : null}
        id="realizada"
      >
        <SiNo
          etiqueta="¿Se realizó la cirugía?"
          valor={e.realizada}
          siDeshabilitado={!c.cerrable}
          alElegir={(v) => cambiar((x) => ({ ...x, realizada: v }))}
        />
      </Pregunta>

      {e.realizada ? (
        <>
          <Pregunta
            titulo="¿Fue la planeada?"
            nota={c.procedimiento}
            pendiente={e.planeada === null || (e.planeada === false && !e.realizadaCie9)}
            falta={
              marca("cirugía realizada")
                ? e.planeada === false
                  ? "Falta buscar la cirugía que se hizo."
                  : "Falta decir si fue la planeada."
                : null
            }
            id="planeada"
          >
            <SiNo
              etiqueta="¿Fue la planeada?"
              valor={e.planeada}
              alElegir={(v) =>
                cambiar((x) => ({ ...x, planeada: v, realizadaCie9: v ? null : x.realizadaCie9 }))
              }
            />
            {e.planeada === false ? (
              <div className="cz-grp mt-2 p-3">
                <BuscadorCie
                  catalogo="cie9"
                  buscar={buscarCie9Cierre}
                  codigo={
                    e.realizadaCie9
                      ? { codigo: e.realizadaCie9.codigo, descripcion: e.realizadaCie9.texto }
                      : null
                  }
                  texto={e.realizadaCie9?.texto ?? ""}
                  maxTexto={300}
                  autoFocus
                  alCambiar={(v) =>
                    cambiar((x) => ({
                      ...x,
                      realizadaCie9: v.codigo
                        ? { codigo: v.codigo.codigo, texto: v.texto || v.codigo.descripcion }
                        : null,
                    }))
                  }
                />
              </div>
            ) : null}
          </Pregunta>

          <Pregunta
            titulo="Complicaciones"
            pendiente={e.complicaciones === null}
            falta={
              marca("complicaciones")
                ? e.complicaciones
                  ? "Escribe cuál complicación."
                  : "Falta decir si hubo complicaciones."
                : null
            }
            id="complicaciones"
          >
            <SiNo
              etiqueta="Complicaciones"
              valor={e.complicaciones}
              noPrimero
              alElegir={(v) => cambiar((x) => ({ ...x, complicaciones: v }))}
            />
            {e.complicaciones ? (
              <div className="cz-grp mt-2">
                <div className="cz-set">
                  <input
                    className="cz-in"
                    value={e.complicacionesTexto}
                    maxLength={300}
                    placeholder="Cuál, en pocas palabras"
                    aria-label="Cuál complicación"
                    onChange={(ev) =>
                      cambiar((x) => ({ ...x, complicacionesTexto: ev.target.value }))
                    }
                  />
                </div>
              </div>
            ) : null}
          </Pregunta>

          <Pregunta
            titulo="Sangrado"
            nota={pideHb(sangrado) ? "se pedirá Hb de control" : undefined}
            pendiente={sangrado === null}
            falta={marca("sangrado") ? "Falta el sangrado." : null}
            id="sangrado"
          >
            <div className="cz-quick" role="group" aria-label="Sangrado">
              {SANGRADO_RAPIDO.map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={e.sangrado === v}
                  onClick={() => cambiar((x) => ({ ...x, sangrado: v }))}
                >
                  {v} ml
                </button>
              ))}
              <button
                type="button"
                aria-pressed={e.sangrado === "otro"}
                onClick={() => cambiar((x) => ({ ...x, sangrado: "otro" }))}
              >
                Otro
              </button>
            </div>
            {e.sangrado === "otro" ? (
              <div className="cz-grp mt-2">
                <label className="cz-set">
                  <span className="cz-k">Mililitros</span>
                  <input
                    className="cz-in cz-num"
                    inputMode="numeric"
                    autoFocus
                    value={e.sangradoOtro}
                    aria-label="Sangrado en mililitros"
                    onChange={(ev) =>
                      cambiar((x) => ({ ...x, sangradoOtro: ev.target.value.replace(/\D/g, "") }))
                    }
                  />
                </label>
              </div>
            ) : null}
          </Pregunta>

          <Pregunta
            titulo="Entrada y salida de quirófano"
            nota={
              c.inicio ? (
                <span className="cz-pre">
                  <Icono nombre="reloj" tamano={13} />
                  precargadas con la hora programada
                </span>
              ) : undefined
            }
            falta={marca("horas") ? "La salida debe ser después de la entrada." : null}
            id="horas"
          >
            <div className="cz-hrs">
              {(["entrada", "salida"] as const).map((k) => (
                <div className="cz-hr" key={k}>
                  <span>{k === "entrada" ? "Entró" : "Salió"}</span>
                  <div className="cz-stp">
                    <button
                      type="button"
                      aria-label={`${k === "entrada" ? "Entrada" : "Salida"}: ${PASO_MINUTOS} minutos antes`}
                      onClick={() => cambiar((x) => ({ ...x, [k]: x[k] - PASO_MINUTOS * 60_000 }))}
                    >
                      −
                    </button>
                    <b data-hora={k}>{hora(e[k], c.zona)}</b>
                    <button
                      type="button"
                      aria-label={`${k === "entrada" ? "Entrada" : "Salida"}: ${PASO_MINUTOS} minutos después`}
                      onClick={() => cambiar((x) => ({ ...x, [k]: x[k] + PASO_MINUTOS * 60_000 }))}
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Pregunta>

          <Pregunta titulo="Quién operó" nota={<span className="cz-pre">precargado</span>}>
            <div className="cz-grp">
              <div className="cz-set">
                <span className="cz-k">{cirujano}</span>
                <Boton
                  variante="plano"
                  tamano="compacto"
                  onClick={() => setCambiarCirujano((v) => !v)}
                >
                  {cambiarCirujano ? "Listo" : "Cambiar"}
                </Boton>
              </div>
              {cambiarCirujano ? (
                <div className="cz-set">
                  <div className="cz-quick" role="group" aria-label="Quién operó">
                    {c.cirujanos.map((x) => (
                      <button
                        key={x.id}
                        type="button"
                        aria-pressed={e.cirujanoId === x.id}
                        onClick={() => {
                          cambiar((y) => ({ ...y, cirujanoId: x.id }));
                          setCambiarCirujano(false);
                        }}
                      >
                        {x.nombre}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </Pregunta>

          <Pregunta titulo="Cirugía mayor" nota={<span className="cz-pre">precargada</span>}>
            <SiNo
              etiqueta="Cirugía mayor"
              valor={e.mayor}
              si="Mayor"
              no="Menor"
              alElegir={(v) => cambiar((x) => ({ ...x, mayor: v }))}
            />
          </Pregunta>

          <Pregunta
            titulo={
              <>
                Tipo de herida
                <BurbujaIcono titulo="Tipo de herida" texto={AYUDA_HERIDA}>
                  <Icono nombre="pregunta" tamano={18} />
                </BurbujaIcono>
              </>
            }
            nota="siempre se elige"
            pendiente={e.herida === null}
            falta={marca("tipo de herida") ? "Falta elegir el tipo de herida." : null}
            id="herida"
          >
            <div className="cz-yn" role="group" aria-label="Tipo de herida">
              {HERIDAS.map((h) => (
                <button
                  key={h.clave}
                  type="button"
                  aria-pressed={e.herida === h.clave}
                  onClick={() => cambiar((x) => ({ ...x, herida: h.clave }))}
                >
                  {h.texto}
                </button>
              ))}
            </div>
          </Pregunta>

          <Pregunta
            titulo="Material usado"
            nota={e.material.length ? undefined : undefined}
            pendiente={e.material.length > 0 && !e.material.some((m) => m.usado)}
            falta={marca("material usado") ? "Falta palomear el material usado." : null}
            id="material"
          >
            {e.material.length ? (
              <>
                <div className="cz-grp">
                  {e.material.map((m, i) => (
                    <div className="cz-mr" key={i}>
                      <button
                        type="button"
                        className="cz-mk"
                        role="checkbox"
                        aria-checked={m.usado}
                        aria-label={`Usé ${m.descripcion}`}
                        onClick={() =>
                          cambiar((x) => ({
                            ...x,
                            material: x.material.map((y, j) =>
                              j === i
                                ? { ...y, usado: !y.usado, cantidad: y.cantidad || y.pedido || 1 }
                                : y,
                            ),
                          }))
                        }
                      >
                        {m.usado ? <Icono nombre="cheque" tamano={16} /> : null}
                      </button>
                      <span className="cz-d">
                        {m.descripcion}
                        <small>{[m.clave, `pedido ${m.pedido}`].filter(Boolean).join(" · ")}</small>
                      </span>
                      <div className="cz-stp cz-chico">
                        <button
                          type="button"
                          aria-label={`${m.descripcion}: uno menos`}
                          disabled={m.cantidad <= 0}
                          onClick={() =>
                            cambiar((x) => ({
                              ...x,
                              material: x.material.map((y, j) =>
                                j === i
                                  ? {
                                      ...y,
                                      cantidad: Math.max(0, y.cantidad - 1),
                                      usado: y.cantidad - 1 > 0,
                                    }
                                  : y,
                              ),
                            }))
                          }
                        >
                          −
                        </button>
                        <b>{m.cantidad}</b>
                        <button
                          type="button"
                          aria-label={`${m.descripcion}: uno más`}
                          disabled={m.cantidad >= 999}
                          onClick={() =>
                            cambiar((x) => ({
                              ...x,
                              material: x.material.map((y, j) =>
                                j === i ? { ...y, cantidad: y.cantidad + 1, usado: true } : y,
                              ),
                            }))
                          }
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="cz-yn cz-1 mt-2">
                  <button
                    type="button"
                    aria-pressed={todoLoPedido(e)}
                    onClick={() =>
                      cambiar((x) => ({
                        ...x,
                        material: x.material.map((y) => ({
                          ...y,
                          usado: true,
                          cantidad: y.pedido,
                        })),
                      }))
                    }
                  >
                    Usé todo lo pedido
                  </button>
                </div>
              </>
            ) : (
              <div className="cz-grp">
                <div className="cz-set">
                  <span className="cz-k text-texto-secundario">
                    No se pidió material de osteosíntesis.
                  </span>
                </div>
              </div>
            )}
          </Pregunta>

          {e.internado ? (
            <>
              <Pregunta
                titulo="¿Cómo sale?"
                pendiente={e.sale === null}
                falta={marca("cómo sale") ? "Falta decir cómo sale." : null}
                id="sale"
              >
                <div className="cz-yn cz-3" role="group" aria-label="¿Cómo sale?">
                  {SALIDAS_OPERADO.map((o) => (
                    <button
                      key={o.clave}
                      type="button"
                      aria-pressed={e.sale === o.clave}
                      onClick={() => cambiar((x) => ({ ...x, sale: o.clave }))}
                    >
                      {o.texto}
                      <small>{o.nota}</small>
                    </button>
                  ))}
                </div>
              </Pregunta>
              {e.sale === "en_evolucion" ? (
                <Pregunta
                  titulo="¿Por qué sigue en evolución?"
                  pendiente={
                    e.razon === null || (e.razon === "peticion_base" && !e.razonTexto.trim())
                  }
                  falta={
                    marca("por qué sigue en evolución")
                      ? e.razon === "peticion_base"
                        ? "Escribe la razón del médico de base."
                        : "Falta decir por qué."
                      : null
                  }
                  id="razon"
                >
                  <div className="cz-ml" role="group" aria-label="¿Por qué sigue en evolución?">
                    {RAZONES_EVOLUCION.map((r) => (
                      <button
                        key={r.clave}
                        type="button"
                        className="cz-op"
                        aria-pressed={e.razon === r.clave}
                        onClick={() => cambiar((x) => ({ ...x, razon: r.clave }))}
                      >
                        <span className="cz-ck" aria-hidden="true" />
                        {r.texto}
                      </button>
                    ))}
                  </div>
                  {e.razon === "peticion_base" ? (
                    <div className="cz-grp mt-2">
                      <div className="cz-set">
                        <input
                          className="cz-in"
                          value={e.razonTexto}
                          maxLength={250}
                          autoFocus
                          placeholder="La razón, en pocas palabras"
                          aria-label="Razón del médico de base"
                          onChange={(ev) => cambiar((x) => ({ ...x, razonTexto: ev.target.value }))}
                        />
                      </div>
                    </div>
                  ) : null}
                </Pregunta>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}

      {e.realizada === false ? (
        <>
          <Pregunta
            titulo="¿Qué pasó?"
            pendiente={!e.tipo}
            falta={
              marca("suspendida o cancelada") ? "Falta decir si se suspendió o se canceló." : null
            }
            id="tipo"
          >
            <div className="cz-yn" role="group" aria-label="¿Qué pasó?">
              {(
                [
                  ["suspendida", "Suspendida", "se reprograma"],
                  ["cancelada", "Cancelada", "ya no se opera"],
                ] as const
              ).map(([v, t, s]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={e.tipo === v}
                  onClick={() => cambiar((x) => ({ ...x, tipo: v, grupo: null, causa: null }))}
                >
                  {t}
                  <small>{s}</small>
                </button>
              ))}
            </div>
          </Pregunta>

          {e.tipo === "suspendida" ? (
            <>
              <Pregunta
                titulo="Causa"
                nota={e.grupo ? undefined : "primero el grupo"}
                pendiente={!e.grupo}
                falta={marca("la causa") && !e.grupo ? "Falta la causa." : null}
                id="grupo"
              >
                <div className="cz-gr" role="group" aria-label="Grupo de la causa">
                  {GRUPOS_SUSPENSION.map((g) => (
                    <button
                      key={g.clave}
                      type="button"
                      className="cz-op"
                      aria-pressed={e.grupo === g.clave}
                      onClick={() =>
                        cambiar((x) => ({
                          ...x,
                          grupo: g.clave as GrupoCausa,
                          causa: g.causas.length === 1 ? g.causas[0].clave : null,
                        }))
                      }
                    >
                      <Icono nombre={g.icono} tamano={20} />
                      {g.nombre}
                    </button>
                  ))}
                </div>
              </Pregunta>
              {grupo ? (
                <Pregunta
                  titulo={`Motivo · ${grupo.nombre}`}
                  pendiente={!e.causa}
                  falta={marca("la causa") ? "Falta el motivo." : null}
                  id="causa"
                >
                  <div className="cz-ml" role="group" aria-label="Motivo">
                    {grupo.causas.map((m) => (
                      <button
                        key={m.clave}
                        type="button"
                        className="cz-op"
                        aria-pressed={e.causa === m.clave}
                        onClick={() => cambiar((x) => ({ ...x, causa: m.clave }))}
                      >
                        <span className="cz-ck" aria-hidden="true" />
                        {m.texto}
                      </button>
                    ))}
                  </div>
                </Pregunta>
              ) : null}
            </>
          ) : null}

          {e.tipo === "cancelada" ? (
            <Pregunta
              titulo="Motivo"
              pendiente={!e.causa}
              falta={marca("la causa") ? "Falta el motivo." : null}
              id="causa"
            >
              <div className="cz-ml" role="group" aria-label="Motivo">
                {CAUSAS_CANCELACION.map((m) => (
                  <button
                    key={m.clave}
                    type="button"
                    className="cz-op"
                    aria-pressed={e.causa === m.clave}
                    onClick={() => cambiar((x) => ({ ...x, causa: m.clave }))}
                  >
                    <span className="cz-ck" aria-hidden="true" />
                    {m.texto}
                  </button>
                ))}
              </div>
            </Pregunta>
          ) : null}

          {e.tipo ? (
            <Pregunta titulo="Nota" nota="opcional">
              <textarea
                className="cz-ta"
                value={e.nota}
                maxLength={300}
                placeholder={
                  e.tipo === "suspendida" ? "Lo que falta para reprogramarla" : "Lo que pasó"
                }
                aria-label="Nota"
                onChange={(ev) => cambiar((x) => ({ ...x, nota: ev.target.value }))}
              />
            </Pregunta>
          ) : null}
        </>
      ) : null}

      <footer className="cz-g">
        {error ? (
          <p className="cz-qf mb-2" role="alert">
            <Icono nombre="error" tamano={15} />
            {error}
          </p>
        ) : null}
        <Boton
          variante="relleno"
          tamano="grande"
          ancho="completo"
          disabled={e.realizada === null || guardando}
          cargando={guardando}
          onClick={() => void guardar()}
        >
          Guardar
        </Boton>
        <small>
          {lista.length && e.realizada !== null
            ? `Falta: ${lista.join(", ")}`
            : nombre
              ? `Queda a nombre de ${nombre}`
              : "Queda a tu nombre"}
        </small>
      </footer>
    </div>
  );
}

function Terminado({
  c,
  fin,
  via,
  nombre,
}: {
  c: CierreBd;
  fin: Fin;
  via: "qr" | "mano";
  nombre: string | null;
}) {
  const ok = fin.tipo === "cerrada";
  const renglones: { icono: "cheque" | "candado"; texto: string; detalle?: string }[] = ok
    ? [
        {
          icono: "cheque",
          texto: fin.r.hbControl
            ? "Se pidió radiografía de control y Hb de control"
            : fin.r.rxControl
              ? "Se pidió radiografía de control"
              : "Cirugía registrada",
          detalle: fin.r.hbControl
            ? `Sangrado de ${fin.sangrado} ml: más de 100 ml`
            : c.origen === "piso"
              ? `Hb de control: no, sangrado de ${fin.sangrado} ml`
              : undefined,
        },
        ...(fin.r.sale
          ? [
              {
                icono: "cheque" as const,
                texto: `Sale: ${SALIDAS_OPERADO.find((o) => o.clave === fin.r.sale)?.texto ?? fin.r.sale}`,
                detalle: fin.r.saleMotivo ?? "Queda registrado en Piso",
              },
            ]
          : []),
        ...(fin.r.material
          ? [{ icono: "cheque" as const, texto: `Material registrado: ${fin.r.material}` }]
          : []),
        ...(fin.r.tardio
          ? [{ icono: "cheque" as const, texto: "Queda marcada como captura tardía" }]
          : []),
      ]
    : [
        {
          icono: "cheque",
          texto:
            fin.tipo === "suspendida"
              ? "Regresa a Suspendidas con su causa"
              : "Sale de la programación",
          detalle: fin.causa,
        },
        ...(c.origen === "piso"
          ? [
              {
                icono: "cheque" as const,
                // La cancelación es definitiva (el jefe, 11-dic): no regresa a ninguna cola.
                texto: !regresaACola(fin.tipo)
                  ? "En Piso sigue en evolución, sin cirugía pendiente"
                  : fin.inherente
                    ? "En Piso queda detenido hasta completar lo que falte"
                    : "En Piso vuelve a listo para programar",
                detalle: !regresaACola(fin.tipo)
                  ? "Si después se decide operar, Piso reabre su protocolo"
                  : fin.inherente
                    ? "Causa del paciente"
                    : undefined,
              },
            ]
          : []),
      ];
  renglones.push({ icono: "candado", texto: "El QR de su hoja ya no sirve" });
  return (
    <div className="cz" data-cierre-terminado={fin.tipo}>
      <div className="cz-fin">
        <span
          className="cz-okc"
          data-tono={ok ? undefined : fin.tipo === "suspendida" ? "naranja" : "gris"}
          aria-hidden="true"
        >
          <Icono
            nombre={ok ? "cheque" : fin.tipo === "suspendida" ? "pausa" : "cruz"}
            tamano={30}
          />
        </span>
        <h2>{ok ? "Cirugía cerrada" : fin.tipo === "suspendida" ? "Suspendida" : "Cancelada"}</h2>
        <p>
          {c.paciente}
          {nombre ? ` · a nombre de ${nombre}` : ""}
        </p>
      </div>
      <div className="cz-grp mt-3">
        {renglones.map((r, i) => (
          <div className="cz-set" key={i}>
            <span className="cz-mi" data-tono={r.icono === "candado" ? "gris" : undefined}>
              <Icono nombre={r.icono} tamano={16} />
            </span>
            <span className="cz-k">
              {r.texto}
              {r.detalle ? <small>{r.detalle}</small> : null}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-5 grid">
        <EnlaceTransicion
          href={RUTA_QUIROFANO}
          transicion="volver"
          className={clasesBoton({ variante: via === "qr" ? "relleno" : "gris", tamano: "grande" })}
        >
          {via === "qr" ? "Listo" : "Volver a Mi servicio"}
        </EnlaceTransicion>
      </div>
    </div>
  );
}
