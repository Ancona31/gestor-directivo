"use client";

import { useState } from "react";
import { Alerta, Boton, Icono, Interruptor } from "@/componentes/ui";
import type { ConfiguracionQuirofano } from "@/lib/datos/quirofano/configuracion";
import {
  casillasDelServicio,
  semanaIgualAlLunes,
  semanaYaIgual,
  serviciosDeLaSala,
  serviciosQueOperan,
  valoresEnSemana,
} from "@/lib/dominio/quirofano/pantalla-configuracion";
import type { ServicioHospital } from "@/lib/dominio/quirofano/servicios-hospital";
import { NOMBRE_TURNO, ORDEN_TURNOS, type TurnoQuirurgico } from "@/lib/dominio/quirofano/tiempo";
import {
  fijarSala,
  pasarALista,
  quitarPermitido,
  resumenSala,
  soltarSalaFija,
  yLista,
  type CasillaSemana,
  type SalaConfig,
} from "@/lib/dominio/quirofano/tramos";
import {
  cirugiasFuturasEnSalaAccion,
  guardarExcepcionAccion,
  guardarSalaAccion,
  guardarSemanaTipoAccion,
  quitarSalaAccion,
  type DatosSala,
} from "@/lib/servidor/quirofano/configuracion";
import { BuscadorServicio } from "./BuscadorServicio";
import type { DatosAviso } from "./estado";
import { Excepciones } from "./Excepciones";
import { Abreviatura, Pie, Segmentos, Titulo } from "./Piezas";
import { SemanaTipo } from "./SemanaTipo";

type Resultado = { ok: true } | { ok: false; error: string };

/**
 * Editor ancho de una sala (maqueta `cfgSalas`, opción A que eligió Ángel). Lo PRIMERO: «¿Esta
 * sala es fija de un solo servicio?». Sí → el servicio (toda la semana tipo suya, también sábado y
 * domingo; «Ofrecer los huecos libres a otros servicios» arranca apagado). No → «Todos
 * (colegiada)» o «Solo estos» con buscador. Después: turnos que opera, semana tipo, excepciones
 * por fecha y «Quitar sala».
 *
 * Cada cambio se ve al instante (la sala cambia en pantalla con la misma regla que aplica la base,
 * `tramos.ts`), se guarda y se vuelve a leer lo guardado.
 */
export function EditorSala({
  sala,
  config,
  ocupado,
  cambiar,
  avisar,
  alAtras,
  alQuitada,
}: {
  sala: SalaConfig;
  config: ConfiguracionQuirofano;
  ocupado: boolean;
  /** Cambio optimista de la sala (o null) y el trabajo que lo guarda. */
  cambiar: (optimista: SalaConfig | null, trabajo: () => Promise<Resultado | void>) => void;
  avisar: (a: DatosAviso) => void;
  alAtras: () => void;
  alQuitada: () => void;
}) {
  const servicios = config.servicios.filter((s) => !s.quitado);
  const porId = new Map(config.servicios.map((s) => [s.id, s]));
  const operan = serviciosQueOperan(servicios);
  const [nombre, setNombre] = useState(sala.nombre);
  const [nombreDe, setNombreDe] = useState(`${sala.id}:${sala.nombre}`);
  if (nombreDe !== `${sala.id}:${sala.nombre}`) {
    setNombreDe(`${sala.id}:${sala.nombre}`);
    setNombre(sala.nombre);
  }
  const [errorNombre, setErrorNombre] = useState<string | null>(null);
  const [eligiendoFija, setEligiendoFija] = useState(false);
  const [cambiandoFija, setCambiandoFija] = useState(false);
  const [confirmarFija, setConfirmarFija] = useState<string | null>(null);
  const [quitar, setQuitar] = useState<{ cirugias: number } | null>(null);

  const fija = sala.fija ? porId.get(sala.fija) : null;
  const pend = eligiendoFija && !sala.fija;
  const guardar = (d: DatosSala) => () => guardarSalaAccion(sala.id, d, null);
  const sv = (id: string) => porId.get(id)?.nombre ?? "el servicio";

  function renombrar() {
    const n = nombre.replace(/\s+/g, " ").trim();
    if (n === sala.nombre) return setErrorNombre(null);
    if (!n) {
      setNombre(sala.nombre);
      return setErrorNombre(null);
    }
    cambiar({ ...sala, nombre: n }, async () => {
      const r = await guardarSalaAccion(sala.id, { nombre: n }, null);
      if (!r.ok) {
        setErrorNombre(r.codigo === "repetido" ? `Ya hay una sala que se llama «${n}».` : r.error);
        setNombre(sala.nombre);
        return { ok: true };
      }
      setErrorNombre(null);
      return r;
    });
  }

  function aplicarFija(id: string) {
    const nueva = fijarSala(sala, id);
    setEligiendoFija(false);
    setCambiandoFija(false);
    setConfirmarFija(null);
    const era = sala.fija;
    cambiar(nueva, async () => {
      const r = await guardarSalaAccion(sala.id, { fija: id }, null);
      if (r.ok)
        avisar({
          titulo: era
            ? `La ${sala.nombre} pasó a ser fija de ${sv(id)}.`
            : `La ${sala.nombre} queda fija de ${sv(id)}.`,
          mensaje: era
            ? undefined
            : "Toda la semana tipo es suya. Sus huecos libres no se ofrecen.",
        });
      return r;
    });
  }

  function elegirFija(id: string) {
    if (id === sala.fija) return setCambiandoFija(false);
    if (!sala.fija && valoresEnSemana(sala).length >= 2) return setConfirmarFija(id);
    aplicarFija(id);
  }

  function noFija() {
    setEligiendoFija(false);
    if (!sala.fija) return;
    cambiar(soltarSalaFija(sala), guardar({ fija: null }));
  }

  function quitarDeLaLista(id: string) {
    const antes = sala;
    const { sala: nueva, casillas } = quitarPermitido(sala, id);
    const devolverCasillas = casillasDelServicio(antes, id).filter((c) =>
      antes.turnos.includes(c.turno),
    );
    const exs = config.excepciones.filter(
      (e) => e.salaId === sala.id && e.servicioHospitalId === id && e.asignacion === "servicio",
    );
    cambiar(nueva, async () => {
      const r = await guardarSalaAccion(sala.id, { permitidos: [...nueva.permitidos] }, null);
      if (!r.ok) return r;
      const n = casillas + exs.length;
      avisar({
        titulo: n
          ? `Se quitó ${sv(id)}. ${n === 1 ? "Su casilla pasó" : `Sus ${n} casillas pasaron`} a «Colegiada».`
          : `Se quitó ${sv(id)} de la ${sala.nombre}.`,
        tono: n ? "naranja" : "verde",
        deshacer: () =>
          cambiar(antes, async () => {
            const a = await guardarSalaAccion(sala.id, { permitidos: [...antes.permitidos] }, null);
            if (!a.ok) return a;
            if (devolverCasillas.length) {
              const b = await guardarSemanaTipoAccion(sala.id, devolverCasillas, null);
              if (!b.ok) return b;
            }
            for (const e of exs)
              await guardarExcepcionAccion(sala.id, {
                fecha: e.fecha,
                turno: e.turno,
                asignacion: "servicio",
                servicioHospitalId: id,
                motivo: e.motivo,
              });
            return { ok: true };
          }),
      });
      return r;
    });
  }

  function agregarALaLista(id: string) {
    if (sala.permitidos.includes(id)) return;
    const permitidos = [...sala.permitidos, id];
    cambiar({ ...sala, permitidos }, guardar({ permitidos }));
  }

  function turno(t: TurnoQuirurgico, si: boolean) {
    const turnos = ORDEN_TURNOS.filter((x) => (x === t ? si : sala.turnos.includes(x)));
    cambiar({ ...sala, turnos }, guardar({ turnos }));
  }

  function casilla(c: CasillaSemana) {
    const semana = sala.semana.filter((x) => !(x.dia === c.dia && x.turno === c.turno)).concat(c);
    cambiar({ ...sala, semana }, () => guardarSemanaTipoAccion(sala.id, [c], null));
  }

  function semanaIgual() {
    const copia = semanaIgualAlLunes(sala);
    const antes = sala.semana.filter((c) => c.dia !== 1);
    const semana = sala.semana.filter((c) => c.dia === 1).concat(copia);
    cambiar({ ...sala, semana }, async () => {
      const r = await guardarSemanaTipoAccion(sala.id, copia, null);
      if (r.ok)
        avisar({
          titulo: "El lunes se copió a toda la semana",
          deshacer: antes.length
            ? () =>
                cambiar({ ...sala, semana: sala.semana }, () =>
                  guardarSemanaTipoAccion(sala.id, antes, null),
                )
            : undefined,
        });
      return r;
    });
  }

  async function pedirQuitar() {
    const n = await cirugiasFuturasEnSalaAccion(sala.id);
    setQuitar({ cirugias: n ?? 0 });
  }

  function quitarSala() {
    setQuitar(null);
    cambiar(null, async () => {
      const r = await quitarSalaAccion(sala.id);
      if (r.ok) {
        alQuitada();
        avisar({ titulo: `Se quitó la ${sala.nombre}.` });
      } else avisar({ titulo: "No se puede quitar", mensaje: r.error, tono: "rojo" });
      return { ok: true };
    });
  }

  const conServicio = valoresEnSemana(sala).some((v) => v !== "colegiada");
  const permitidos = sala.permitidos
    .map((id) => porId.get(id))
    .filter((s): s is ServicioHospital => Boolean(s));
  const resumen = resumenSala(sala, porId);
  const elegibles = serviciosDeLaSala(sala, servicios);

  return (
    <section className="cq-editor" aria-label={`Configuración de la ${sala.nombre}`}>
      <button type="button" className="cq-atras" onClick={alAtras}>
        <Icono nombre="chevron-derecha" tamano={20} grosor={2.6} className="rotate-180" />
        Salas
      </button>
      <div className="cq-editor-h">
        <label className="sr-only" htmlFor="cq-nombre-sala">
          Nombre de la sala
        </label>
        <input
          id="cq-nombre-sala"
          value={nombre}
          maxLength={40}
          autoComplete="off"
          aria-invalid={errorNombre ? true : undefined}
          aria-describedby={errorNombre ? "cq-nombre-error" : undefined}
          onChange={(e) => setNombre(e.target.value)}
          onBlur={renombrar}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              setNombre(sala.nombre);
              setErrorNombre(null);
            }
          }}
        />
        <small>{resumen}</small>
        {errorNombre ? (
          <p id="cq-nombre-error" className="cq-error" role="alert" style={{ margin: 0 }}>
            {errorNombre}
          </p>
        ) : null}
      </div>

      <Titulo>Quién la usa</Titulo>
      <div className="cq-grupo">
        <div className="cq-fila">
          <span className="cq-k">
            <b>¿Esta sala es fija de un solo servicio?</b>
            <small>
              {fija
                ? `Toda la semana tipo es de ${fija.nombre}.`
                : pend
                  ? "Elige el servicio."
                  : "La pueden usar varios servicios."}
            </small>
          </span>
          <Segmentos
            etiqueta="¿Esta sala es fija de un solo servicio?"
            opciones={[
              { valor: "si", texto: "Sí" },
              { valor: "no", texto: "No" },
            ]}
            valor={fija || pend ? "si" : "no"}
            deshabilitado={ocupado}
            alCambiar={(v) => (v === "si" ? setEligiendoFija(true) : noFija())}
          />
        </div>
        {fija || pend ? (
          <>
            <div className="cq-fila">
              <span className="cq-k">¿De qué servicio?</span>
              {fija ? (
                <>
                  <span className="cq-chip">
                    <Abreviatura servicio={fija} />
                    <span>{fija.nombre}</span>
                  </span>
                  <Boton
                    variante="plano"
                    tamano="compacto"
                    aria-expanded={cambiandoFija}
                    onClick={() => setCambiandoFija(!cambiandoFija)}
                  >
                    {cambiandoFija ? "Cancelar" : "Cambiar"}
                  </Boton>
                </>
              ) : null}
            </div>
            {pend || cambiandoFija ? (
              <BuscadorServicio
                servicios={operan.filter((s) => s.id !== sala.fija)}
                marcador="Busca el servicio: orto, gine, ORL…"
                abierto
                primero={valoresEnSemana(sala)}
                alElegir={elegirFija}
                deshabilitado={ocupado}
              />
            ) : null}
            {fija ? (
              <div className="cq-fila">
                <span className="cq-k">
                  Ofrecer los huecos libres a otros servicios
                  <small>
                    {sala.ofreceHuecos
                      ? `Lo que ${fija.nombre} no llene sale «Disponible».`
                      : `Apagado: solo ${fija.nombre} programa aquí.`}
                  </small>
                </span>
                <Interruptor
                  etiquetaAccesible="Ofrecer los huecos libres a otros servicios"
                  checked={sala.ofreceHuecos}
                  disabled={ocupado}
                  onChange={(e) => {
                    const v = e.target.checked;
                    cambiar({ ...sala, ofreceHuecos: v }, guardar({ ofreceHuecos: v }));
                  }}
                />
              </div>
            ) : null}
          </>
        ) : (
          <>
            <div className="cq-fila">
              <span className="cq-k">
                <b>¿Qué servicios pueden usarla?</b>
                <small>
                  {sala.admite === "todos"
                    ? "Cualquier servicio carga en lo que sea colegiada."
                    : "Solo estos cargan o piden huecos aquí."}
                </small>
              </span>
              <Segmentos
                etiqueta="¿Qué servicios pueden usarla?"
                opciones={[
                  { valor: "todos", texto: "Todos (colegiada)" },
                  { valor: "lista", texto: "Solo estos" },
                ]}
                valor={sala.admite}
                deshabilitado={ocupado}
                alCambiar={(v) =>
                  v === "lista"
                    ? cambiar(pasarALista(sala), guardar({ admite: "lista" }))
                    : cambiar({ ...sala, admite: "todos" }, guardar({ admite: "todos" }))
                }
              />
            </div>
            {sala.admite === "lista" ? (
              <>
                <div className="cq-chips" aria-label="Servicios elegidos">
                  {permitidos.length ? (
                    permitidos.map((s) => (
                      <span key={s.id} className="cq-chip">
                        <Abreviatura servicio={s} />
                        <span>{s.nombre}</span>
                        <button
                          type="button"
                          className="cq-x"
                          aria-label={`Quitar ${s.nombre}`}
                          title={`Quitar ${s.nombre}`}
                          disabled={ocupado}
                          onClick={() => quitarDeLaLista(s.id)}
                        >
                          <Icono nombre="cruz" tamano={13} grosor={2.6} />
                        </button>
                      </span>
                    ))
                  ) : (
                    <small className="cq-pie" style={{ margin: 0 }}>
                      Elige al menos un servicio.
                    </small>
                  )}
                </div>
                <BuscadorServicio
                  servicios={operan.filter((s) => !sala.permitidos.includes(s.id))}
                  marcador="Agregar servicio: escribe para buscar"
                  alElegir={agregarALaLista}
                  deshabilitado={ocupado}
                />
              </>
            ) : null}
            {conServicio ? (
              <div className="cq-fila">
                <span className="cq-k">
                  Ofrecer los huecos libres a otros servicios
                  <small>Lo que no llene el servicio de una casilla sale «Disponible».</small>
                </span>
                <Interruptor
                  etiquetaAccesible="Ofrecer los huecos libres a otros servicios"
                  checked={sala.ofreceHuecos}
                  disabled={ocupado}
                  onChange={(e) => {
                    const v = e.target.checked;
                    cambiar({ ...sala, ofreceHuecos: v }, guardar({ ofreceHuecos: v }));
                  }}
                />
              </div>
            ) : null}
          </>
        )}
      </div>

      <Titulo>Turnos que opera</Titulo>
      <div className="cq-tgs">
        {ORDEN_TURNOS.map((t) => {
          const h = config.turnos.find((x) => x.turno === t);
          return (
            <label key={t} className="cq-tg">
              <span>
                {NOMBRE_TURNO[t]}
                {h ? (
                  <small>
                    {h.inicio}–{h.fin}
                  </small>
                ) : null}
              </span>
              <Interruptor
                etiquetaAccesible={`${sala.nombre} opera el turno ${NOMBRE_TURNO[t].toLowerCase()}`}
                checked={sala.turnos.includes(t)}
                disabled={ocupado}
                onChange={(e) => turno(t, e.target.checked)}
              />
            </label>
          );
        })}
        <label className="cq-tg">
          <span>
            Sábado y domingo
            <small>con los mismos turnos</small>
          </span>
          <Interruptor
            etiquetaAccesible={`${sala.nombre} opera sábado y domingo`}
            checked={sala.operaFinDeSemana}
            disabled={ocupado}
            onChange={(e) => {
              const v = e.target.checked;
              cambiar({ ...sala, operaFinDeSemana: v }, guardar({ operaFinDeSemana: v }));
            }}
          />
        </label>
      </div>
      <Pie>Un turno apagado sale «Sin turno».</Pie>

      <div className="cq-semana-h">
        <span>
          <b>Semana tipo</b>
          <small>
            {fija
              ? `Toda de ${fija.nombre}. Para dejar un turno libre, apágalo o agrega una excepción.`
              : `Toca una casilla: ${
                  sala.admite === "lista"
                    ? elegibles.length
                      ? yLista(elegibles.map((s) => s.abreviatura))
                      : "elige servicios arriba"
                    : "un servicio"
                }, «Colegiada» o «Sin turno».`}
          </small>
        </span>
        {fija ? null : (
          <Boton
            variante="tintado"
            tamano="compacto"
            icono="copiar"
            disabled={ocupado || semanaYaIgual(sala)}
            onClick={semanaIgual}
          >
            Toda la semana igual
          </Boton>
        )}
      </div>
      <SemanaTipo
        sala={sala}
        servicios={servicios}
        turnos={config.turnos}
        deshabilitada={ocupado}
        alElegir={casilla}
      />
      <Pie>Una excepción por fecha manda sobre la semana tipo.</Pie>

      <Titulo>Excepciones por fecha</Titulo>
      <Excepciones
        sala={sala}
        excepciones={config.excepciones}
        servicios={servicios}
        hoy={config.hoy}
        ocupado={ocupado}
        alCambiar={(trabajo) => cambiar(null, trabajo)}
        avisar={avisar}
      />

      <div className="cq-quitar">
        <Boton variante="peligro" tamano="compacto" disabled={ocupado} onClick={pedirQuitar}>
          Quitar {sala.nombre}
        </Boton>
        <p>Desaparece de la configuración y del tablero. Con cirugías programadas no se puede.</p>
      </div>

      <Alerta
        abierto={confirmarFija !== null}
        alCerrar={() => setConfirmarFija(null)}
        titulo="Hacer fija la sala"
        mensaje={
          confirmarFija
            ? `La semana tipo quedará toda de ${sv(confirmarFija)}. Sus huecos libres no se ofrecerán; lo puedes encender después.`
            : undefined
        }
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmarFija(null) },
          {
            etiqueta: confirmarFija
              ? `Fijarla a ${porId.get(confirmarFija)?.abreviatura}`
              : "Fijar",
            alElegir: () => confirmarFija && aplicarFija(confirmarFija),
          },
        ]}
      />
      <Alerta
        abierto={quitar !== null}
        alCerrar={() => setQuitar(null)}
        icono={quitar?.cirugias ? "atencion" : "basura"}
        tonoIcono="rojo"
        titulo={quitar?.cirugias ? "No se puede quitar" : `¿Quitar la ${sala.nombre}?`}
        mensaje={
          quitar?.cirugias
            ? `La ${sala.nombre} tiene ${quitar.cirugias === 1 ? "1 cirugía programada" : `${quitar.cirugias} cirugías programadas`}; ${quitar.cirugias === 1 ? "muévela o cancélala" : "muévelas o cancélalas"} primero.`
            : "Desaparece de la configuración, el tablero, «Mover a», el acta y el enlace público."
        }
        acciones={
          quitar?.cirugias
            ? [{ etiqueta: "Entendido", estilo: "cancelar", alElegir: () => setQuitar(null) }]
            : [
                { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setQuitar(null) },
                { etiqueta: "Quitar sala", estilo: "destructiva", alElegir: quitarSala },
              ]
        }
      />
    </section>
  );
}
