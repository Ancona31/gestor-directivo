"use client";

import { useState, type ReactNode } from "react";
import { Alerta, Boton, Icono } from "@/componentes/ui";
import { fechaCorta, fechaDiaMes, mayuscula, sumarDias } from "@/lib/dominio/quirofano/dia";
import {
  CAUSAS_SUSPENDIDA,
  MOTIVOS_RECHAZO,
  RAPIDOS_COMPROMISO,
  servicioDe,
  type MotivoRechazo,
  type TableroColegiado,
} from "@/lib/dominio/quirofano/colegiada/tablero";
import {
  TEXTO_ESTADO_COMPROMISO,
  type Compromiso,
  type PanelColegiada,
  type SolicitudCambio,
} from "@/lib/dominio/quirofano/colegiada/panel";
import { horaDeMinuto } from "@/lib/dominio/quirofano/tiempo";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  anotarSuspendidaAccion,
  anularCompromisoAccion,
  anularSuspendidaAccion,
  cerrarJuntaAccion,
  guardarCompromisoAccion,
  marcarAsistenciaAccion,
  resolverCambioAccion,
  revisarCompromisoAccion,
  type ResultadoColegiada,
} from "@/lib/servidor/quirofano/colegiada-tablero";
import { Desplazable } from "./Desplazable";
import type { EnlaceTrasCierre } from "@/lib/dominio/quirofano/acta-colegiada";
import { ResumenCierre } from "./CompartirEnlace";
import { Resultado } from "./Piezas";

export type PestanaJunta = "compromisos" | "asistentes" | "pendientes" | "solicitudes";

interface Aviso {
  titulo: string;
  tono: "verde" | "naranja";
}

/**
 * El panel de la junta (quirofano-colegiada.md §5, §5.1, §6.3 y §6.4; origen §6 y §10): a un lado el
 * tablero, al otro sus listas, en el mismo cajón que «Por programar» de «Mi servicio».
 *
 *  - Compromisos: quién (persona o servicio), a qué (rápidos), para cuándo (de fábrica, el día de la
 *    cirugía) y de qué cirugía (opcional). Al iniciar la junta, primero se revisan los de la sesión
 *    pasada (cumplido o no cumplido): solo el moderador.
 *  - Asistentes: el directorio con la palomita del moderador.
 *  - Pendientes del ciclo anterior: suspendidas de la semana pasada (las del servicio dueño salen
 *    solas; las de otros servicios las anota a mano el moderador).
 *  - Solicitudes de cambio después del cierre: aprobar o rechazar con un toque.
 *  - «Cerrar colegiada»: resume cuántas quedan autorizadas, cuántos compromisos y quiénes asistieron.
 *
 * Todos los de la colegiada la ven; solo el moderador escribe (lo impone la base).
 */
export function PanelJunta({
  panel,
  tablero: t,
  pestana,
  alCambiarPestana,
  alCambio,
  alAviso,
  alOcultar,
}: {
  panel: PanelColegiada;
  tablero: TableroColegiado;
  pestana: PestanaJunta;
  alCambiarPestana: (p: PestanaJunta) => void;
  /** Algo cambió: leer de nuevo. */
  alCambio: () => void;
  alAviso: (a: Aviso) => void;
  alOcultar?: () => void;
}) {
  const mod = t.sesion.moderador;
  const fase = panel.ciclo.fase;
  const enJunta = fase === "en_sesion" || fase === "congelada";
  const [cerrando, setCerrando] = useState(false);
  const [cerrada, setCerrada] = useState<{
    autorizadas: number;
    enlace: EnlaceTrasCierre;
    cicloId: string;
  } | null>(null);
  const pendientes = panel.solicitudes.filter((s) => s.estado === "pendiente").length;
  const porRevisar = panel.revision.filter((k) => k.estado === "pendiente").length;

  const correr = async (
    accion: () => Promise<ResultadoColegiada>,
    hecho?: string,
  ): Promise<boolean> => {
    const r = await accion().catch(fallaDeAccionCallada);
    if (!r || !r.ok) {
      alAviso({ titulo: r?.mensaje ?? "No se pudo. Vuelve a intentarlo.", tono: "naranja" });
      return false;
    }
    if (hecho) alAviso({ titulo: hecho, tono: "verde" });
    alCambio();
    return true;
  };

  const pestanas: [PestanaJunta, string, number][] = [
    ["compromisos", "Compromisos", panel.compromisos.length + porRevisar],
    ["asistentes", "Asistentes", panel.directorio.filter((d) => d.presente).length],
    ["pendientes", "Pendientes", panel.suspendidas.length],
    ["solicitudes", "Solicitudes", pendientes],
  ];

  let cuerpo: ReactNode;
  if (pestana === "asistentes")
    cuerpo = (
      <div className="qx-grp" data-junta-asistentes="">
        {panel.directorio.length ? (
          panel.directorio.map((d) => (
            <label key={d.personalId} className="qx-set qc-fila">
              <span className="qx-k">
                {d.nombre}
                <small>
                  {[d.cargo, d.servicioNombre].filter(Boolean).join(" · ")}
                  {d.moderador ? " · moderador" : ""}
                </small>
              </span>
              {mod ? (
                <input
                  type="checkbox"
                  className="qc-check"
                  aria-label={`${d.nombre}: presente`}
                  checked={d.presente}
                  onChange={(e) =>
                    void correr(() =>
                      marcarAsistenciaAccion(panel.ciclo.id, d.personalId, e.target.checked),
                    )
                  }
                />
              ) : (
                <span className="qx-v">{d.presente ? "Presente" : "—"}</span>
              )}
            </label>
          ))
        ) : (
          <div className="qx-qempty">Aún no hay personas en el directorio.</div>
        )}
      </div>
    );
  else if (pestana === "pendientes")
    cuerpo = <Pendientes panel={panel} tablero={t} correr={correr} />;
  else if (pestana === "solicitudes")
    cuerpo = <Solicitudes panel={panel} tablero={t} correr={correr} />;
  else cuerpo = <Compromisos panel={panel} tablero={t} correr={correr} />;

  return (
    <aside className="qx-cola" aria-label="Junta de la colegiada" data-panel-junta="">
      <div className="qx-qh">
        <div className="qx-qh2">
          <h2>{mod ? "Junta" : "Compromisos"}</h2>
          {alOcultar ? (
            <button
              type="button"
              className="qx-cnb qy-ocultar"
              onClick={alOcultar}
              aria-label="Ocultar la junta"
              data-pista="Ocultar"
              data-ocultar-cajon=""
            >
              <Icono nombre="cruz" tamano={15} />
            </button>
          ) : null}
        </div>
        <div className="qx-tabs qc-tabs" role="group" aria-label="Junta">
          {pestanas.map(([k, txt, n]) => (
            <button
              key={k}
              type="button"
              aria-pressed={pestana === k}
              onClick={() => alCambiarPestana(k)}
            >
              {txt}
              <i>{n}</i>
            </button>
          ))}
        </div>
      </div>
      <Desplazable className="min-h-0 flex-1" claseInterior="qx-qsc">
        {cuerpo}
      </Desplazable>
      {mod && enJunta ? (
        <div className="qc-pie">
          <Boton className="w-full" onClick={() => setCerrando(true)} data-cerrar-colegiada="">
            Cerrar colegiada
          </Boton>
        </div>
      ) : null}
      <Alerta
        abierto={cerrando}
        alCerrar={() => setCerrando(false)}
        titulo="¿Cerrar la colegiada?"
        mensaje={
          <span data-resumen-cierre="">
            Quedan autorizadas {panel.resumen.autorizar}{" "}
            {panel.resumen.autorizar === 1 ? "cirugía" : "cirugías"}, con{" "}
            {panel.resumen.compromisos}{" "}
            {panel.resumen.compromisos === 1 ? "compromiso" : "compromisos"}.{" "}
            {panel.resumen.presentes.length
              ? `Asistieron: ${panel.resumen.presentes.join(", ")}.`
              : "Nadie marcado como presente."}
          </span>
        }
        icono="candado"
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCerrando(false) },
          {
            etiqueta: "Cerrar y autorizar",
            alElegir: () => {
              setCerrando(false);
              void correr(async () => {
                const r = await cerrarJuntaAccion(panel.ciclo.id, panel.ciclo.version);
                if (r.ok)
                  setCerrada({
                    autorizadas: r.autorizadas,
                    enlace: r.enlace,
                    cicloId: panel.ciclo.id,
                  });
                return r;
              });
            },
          },
        ]}
      />
      <ResumenCierre
        abierto={!!cerrada}
        autorizadas={cerrada?.autorizadas ?? 0}
        cicloId={cerrada?.cicloId ?? null}
        enlace={cerrada?.enlace ?? null}
        alCerrar={() => setCerrada(null)}
        alAviso={(titulo, tono = "verde") =>
          alAviso({ titulo, tono: tono === "verde" ? "verde" : "naranja" })
        }
      />
    </aside>
  );
}

type Correr = (accion: () => Promise<ResultadoColegiada>, hecho?: string) => Promise<boolean>;

function lugarDeCompromiso(k: Compromiso): string {
  return k.programacion
    ? `${k.programacion.paciente} · ${k.programacion.sala} ${mayuscula(fechaCorta(k.programacion.fecha))} ${horaDeMinuto(k.programacion.inicioMin)}`
    : "General";
}

function Compromisos({
  panel,
  tablero: t,
  correr,
}: {
  panel: PanelColegiada;
  tablero: TableroColegiado;
  correr: Correr;
}) {
  const mod = t.sesion.moderador;
  const [anotando, setAnotando] = useState(false);
  return (
    <div data-junta-compromisos="">
      {panel.revision.length ? (
        <>
          <div className="qx-gt">Revisar los de la sesión pasada</div>
          <div className="qx-grp">
            {panel.revision.map((k) => (
              <div key={k.id} className="qx-set qc-fila" data-columna="">
                <span className="qx-k">
                  {k.responsable}: {k.texto}
                  <small>
                    {fechaDiaMes(k.paraFecha)} · {lugarDeCompromiso(k)}
                  </small>
                </span>
                {mod ? (
                  <div className="qx-quick" role="group" aria-label={`Resultado: ${k.texto}`}>
                    {(["cumplido", "no_cumplido"] as const).map((e) => (
                      <button
                        key={e}
                        type="button"
                        aria-pressed={k.estado === e}
                        onClick={() =>
                          void correr(() =>
                            revisarCompromisoAccion(
                              k.id,
                              k.estado === e ? "pendiente" : e,
                              k.version,
                            ),
                          )
                        }
                      >
                        {TEXTO_ESTADO_COMPROMISO[e]}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="qx-v">{TEXTO_ESTADO_COMPROMISO[k.estado]}</span>
                )}
              </div>
            ))}
          </div>
        </>
      ) : null}
      <div className="qx-gt">De esta junta</div>
      <div className="qx-grp">
        {panel.compromisos.length ? (
          panel.compromisos.map((k) => (
            <div key={k.id} className="qx-set qc-fila">
              <span className="qx-k">
                {k.responsable}: {k.texto}
                <small>
                  Para el {fechaDiaMes(k.paraFecha)} · {lugarDeCompromiso(k)}
                </small>
              </span>
              {mod && k.estado === "pendiente" ? (
                <button
                  type="button"
                  className="qx-cnb"
                  aria-label={`Quitar el compromiso: ${k.texto}`}
                  data-pista="Quitar"
                  onClick={() => void correr(() => anularCompromisoAccion(k.id, k.version))}
                >
                  <Icono nombre="cruz" tamano={14} />
                </button>
              ) : (
                <span className="qx-v">{TEXTO_ESTADO_COMPROMISO[k.estado]}</span>
              )}
            </div>
          ))
        ) : (
          <div className="qx-qempty">Sin compromisos todavía.</div>
        )}
      </div>
      {mod ? (
        anotando ? (
          <NuevoCompromiso
            panel={panel}
            tablero={t}
            alCancelar={() => setAnotando(false)}
            alGuardar={async (d) => {
              const ok = await correr(
                () => guardarCompromisoAccion(null, d, null, crypto.randomUUID()),
                "Compromiso anotado",
              );
              if (ok) setAnotando(false);
            }}
          />
        ) : (
          <div className="mt-3 px-1">
            <Boton
              variante="gris"
              tamano="compacto"
              icono="mas"
              onClick={() => setAnotando(true)}
              data-anotar-compromiso=""
            >
              Anotar compromiso
            </Boton>
          </div>
        )
      ) : null}
    </div>
  );
}

function NuevoCompromiso({
  panel,
  tablero: t,
  alCancelar,
  alGuardar,
}: {
  panel: PanelColegiada;
  tablero: TableroColegiado;
  alCancelar: () => void;
  alGuardar: (d: {
    cicloId: string;
    responsablePersonalId: string | null;
    responsableServicioHospitalId: string | null;
    texto: string;
    paraFecha: string;
    programacionId: string | null;
  }) => Promise<void>;
}) {
  const [quien, setQuien] = useState("");
  const [texto, setTexto] = useState("");
  const [cirugia, setCirugia] = useState("");
  const cirugias = t.cirugias.filter(
    (c) => c.fecha >= panel.ciclo.desde && c.fecha <= panel.ciclo.hasta,
  );
  const deCirugia = cirugias.find((c) => c.id === cirugia) ?? null;
  const [fecha, setFecha] = useState(panel.ciclo.desde);
  const [ocupado, setOcupado] = useState(false);
  const [tipo, id] = quien.split(":");
  const listo = !!quien && texto.trim().length > 0 && !!fecha && !ocupado;
  return (
    <div className="mt-3" data-nuevo-compromiso="">
      <div className="qx-grp">
        <label className="qx-set">
          <span className="qx-k">Quién</span>
          <select
            aria-label="Quién se compromete"
            value={quien}
            onChange={(e) => setQuien(e.target.value)}
          >
            <option value="">Elige</option>
            <optgroup label="Personas">
              {panel.directorio.map((d) => (
                <option key={d.personalId} value={`p:${d.personalId}`}>
                  {d.nombre}
                </option>
              ))}
            </optgroup>
            <optgroup label="Servicios">
              {t.servicios.map((s) => (
                <option key={s.id} value={`s:${s.id}`}>
                  {s.nombre}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <div className="qx-set" data-columna="">
          <span className="qx-k">A qué</span>
          <div className="qx-quick" role="group" aria-label="Rápidos">
            {RAPIDOS_COMPROMISO.map((r) => (
              <button key={r} type="button" aria-pressed={texto === r} onClick={() => setTexto(r)}>
                {r}
              </button>
            ))}
          </div>
          <input
            className="qx-campo"
            aria-label="A qué se compromete"
            maxLength={200}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </div>
        <label className="qx-set">
          <span className="qx-k">De qué cirugía</span>
          <select
            aria-label="De qué cirugía"
            value={cirugia}
            onChange={(e) => {
              setCirugia(e.target.value);
              const c = cirugias.find((x) => x.id === e.target.value);
              if (c) setFecha(c.fecha);
            }}
          >
            <option value="">General</option>
            {cirugias.map((c) => (
              <option key={c.id} value={c.id}>
                {servicioDe(t, c.servicioHospitalId)?.abreviatura ?? ""} · {c.paciente} ·{" "}
                {mayuscula(fechaCorta(c.fecha))} {horaDeMinuto(c.inicioMin)}
              </option>
            ))}
          </select>
        </label>
        <label className="qx-set">
          <span className="qx-k">
            Para cuándo
            {deCirugia ? <small>De fábrica, el día de la cirugía</small> : null}
          </span>
          <input
            type="date"
            className="qx-campo"
            aria-label="Para cuándo"
            min={sumarDias(panel.ciclo.desde, -7)}
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
          />
        </label>
      </div>
      <div className="mt-3 flex justify-end gap-2 px-1">
        <Boton variante="gris" tamano="compacto" onClick={alCancelar}>
          Cancelar
        </Boton>
        <Boton
          tamano="compacto"
          disabled={!listo}
          cargando={ocupado}
          onClick={async () => {
            setOcupado(true);
            await alGuardar({
              cicloId: panel.ciclo.id,
              responsablePersonalId: tipo === "p" ? id : null,
              responsableServicioHospitalId: tipo === "s" ? id : null,
              texto: texto.trim(),
              paraFecha: fecha,
              programacionId: cirugia || null,
            });
            setOcupado(false);
          }}
        >
          Anotar
        </Boton>
      </div>
    </div>
  );
}

function Pendientes({
  panel,
  tablero: t,
  correr,
}: {
  panel: PanelColegiada;
  tablero: TableroColegiado;
  correr: Correr;
}) {
  const mod = t.sesion.moderador;
  const [anotando, setAnotando] = useState(false);
  const [servicio, setServicio] = useState("");
  const [paciente, setPaciente] = useState("");
  const [operacion, setOperacion] = useState("");
  const [causa, setCausa] = useState("");
  // Solo de servicios que no usan la app (los de Argus registran las suyas: salen solas).
  const sinApp = t.servicios.filter((s) => s.opera && !s.argus);
  return (
    <div data-junta-pendientes="">
      <div className="qx-gt">Suspendidas de la semana pasada</div>
      <div className="qx-grp">
        {panel.suspendidas.length ? (
          panel.suspendidas.map((s) => (
            <div key={s.id} className="qx-set qc-fila">
              <span className="qx-k">
                {servicioDe(t, s.servicioHospitalId)?.abreviatura ?? ""} · {s.paciente}
                <small>
                  {[s.procedimiento, s.causa, s.deLaApp ? null : "anotada a mano"]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              {mod && !s.deLaApp ? (
                <button
                  type="button"
                  className="qx-cnb"
                  aria-label={`Quitar la suspendida de ${s.paciente}`}
                  data-pista="Quitar"
                  onClick={() => void correr(() => anularSuspendidaAccion(s.id))}
                >
                  <Icono nombre="cruz" tamano={14} />
                </button>
              ) : null}
            </div>
          ))
        ) : (
          <div className="qx-qempty">Ninguna.</div>
        )}
      </div>
      {mod && sinApp.length ? (
        anotando ? (
          <div className="mt-3">
            <div className="qx-grp">
              <label className="qx-set">
                <span className="qx-k">Servicio</span>
                <select
                  aria-label="Servicio"
                  value={servicio}
                  onChange={(e) => setServicio(e.target.value)}
                >
                  <option value="">Elige</option>
                  {sinApp.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label className="qx-set">
                <span className="qx-k">Paciente</span>
                <input
                  className="qx-campo"
                  aria-label="Paciente"
                  maxLength={120}
                  value={paciente}
                  onChange={(e) => setPaciente(e.target.value)}
                />
              </label>
              <label className="qx-set">
                <span className="qx-k">Operación</span>
                <input
                  className="qx-campo"
                  aria-label="Operación"
                  maxLength={200}
                  value={operacion}
                  onChange={(e) => setOperacion(e.target.value)}
                />
              </label>
              <div className="qx-set" data-columna="">
                <span className="qx-k">Causa</span>
                <div className="qx-quick" role="group" aria-label="Causa">
                  {CAUSAS_SUSPENDIDA.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={causa === c}
                      onClick={() => setCausa(c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-3 flex justify-end gap-2 px-1">
              <Boton variante="gris" tamano="compacto" onClick={() => setAnotando(false)}>
                Cancelar
              </Boton>
              <Boton
                tamano="compacto"
                disabled={!servicio || paciente.trim().length < 3 || !causa}
                onClick={async () => {
                  const ok = await correr(
                    () =>
                      anotarSuspendidaAccion(
                        panel.ciclo.id,
                        { servicioHospitalId: servicio, paciente, operacion, causa },
                        crypto.randomUUID(),
                      ),
                    "Suspendida anotada",
                  );
                  if (ok) {
                    setAnotando(false);
                    setPaciente("");
                    setOperacion("");
                    setCausa("");
                  }
                }}
              >
                Anotar
              </Boton>
            </div>
          </div>
        ) : (
          <div className="mt-3 px-1">
            <Boton variante="gris" tamano="compacto" icono="mas" onClick={() => setAnotando(true)}>
              Anotar una de otro servicio
            </Boton>
          </div>
        )
      ) : null}
    </div>
  );
}

function textoSolicitud(s: SolicitudCambio): string {
  const lugar = (l: SolicitudCambio["antes"]) =>
    l ? `${l.sala} ${mayuscula(fechaCorta(l.fecha))} ${horaDeMinuto(l.inicioMin)}` : "";
  if (s.tipo === "cancelar") return `Cancelar a ${s.antes?.paciente ?? ""} (${lugar(s.antes)})`;
  if (s.tipo === "mover")
    return `Mover a ${s.antes?.paciente ?? ""}: de ${lugar(s.antes)} a ${lugar(s.propuesta)}`;
  return `Agregar a ${s.propuesta?.paciente ?? ""} en ${lugar(s.propuesta)}`;
}

function Solicitudes({
  panel,
  tablero: t,
  correr,
}: {
  panel: PanelColegiada;
  tablero: TableroColegiado;
  correr: Correr;
}) {
  const mod = t.sesion.moderador;
  const [rechazando, setRechazando] = useState<string | null>(null);
  const lista = mod ? panel.solicitudes : panel.solicitudes.filter((s) => s.mia);
  if (!lista.length)
    return (
      <div className="qx-qempty" data-junta-solicitudes="">
        {mod ? "Sin solicitudes de cambio." : "No has pedido cambios."}
      </div>
    );
  return (
    <div className="qx-grp" data-junta-solicitudes="">
      {lista.map((s) => (
        <div key={s.id} className="qx-set qc-fila" data-columna="">
          <span className="qx-k">
            {servicioDe(t, s.servicioHospitalId)?.abreviatura ?? ""} · {textoSolicitud(s)}
            <small>
              {s.motivo} · {s.solicitante}
              {s.estado !== "pendiente"
                ? ` · ${s.estado === "aprobada" ? "aprobada" : `rechazada: ${MOTIVOS_RECHAZO.find((m) => m.clave === s.rechazo)?.texto ?? ""}`}`
                : ""}
            </small>
          </span>
          {mod && s.estado === "pendiente" ? (
            rechazando === s.id ? (
              <div className="qx-quick" role="group" aria-label="Motivo del rechazo">
                {MOTIVOS_RECHAZO.map((m) => (
                  <button
                    key={m.clave}
                    type="button"
                    onClick={() => {
                      setRechazando(null);
                      void correr(
                        () =>
                          resolverCambioAccion(
                            s.id,
                            false,
                            m.clave as MotivoRechazo,
                            null,
                            s.version,
                          ),
                        "Solicitud rechazada",
                      );
                    }}
                  >
                    {m.texto}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Boton
                  tamano="compacto"
                  onClick={() =>
                    void correr(
                      () => resolverCambioAccion(s.id, true, null, null, s.version),
                      "Cambio aprobado: queda marcado como posterior",
                    )
                  }
                >
                  Aprobar
                </Boton>
                <Boton variante="gris" tamano="compacto" onClick={() => setRechazando(s.id)}>
                  Rechazar
                </Boton>
              </div>
            )
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** Un aviso corto para cuando no hay junta que mostrar. */
export function SinJunta() {
  return (
    <Resultado tono="gris" titulo="Sin junta por ahora">
      La junta de esta semana aún no abre.
    </Resultado>
  );
}
