"use client";

import { aMano, type ColaAcomodable } from "@/lib/dominio/quirofano/mi-servicio/cola";
import { textoSuspension } from "../util";
import { useState, type ReactNode } from "react";
import { Boton, Hoja, Icono, Interruptor } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { fechaLarga, mayuscula } from "@/lib/dominio/quirofano/dia";
import { hhmm, textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import { textoQuedan } from "@/lib/dominio/quirofano/mesa/suma";
import { destinosDeTurno } from "@/lib/dominio/quirofano/mi-servicio/destinos";
import { claveDestino } from "@/lib/dominio/quirofano/mi-servicio/filas";
import { textoColocada, textoMarca, textoSubida } from "@/lib/dominio/quirofano/mi-servicio/fechas";
import type {
  CirugiaMs,
  ColaMs,
  ItemColaMs,
  LecturaMiServicio,
  TurnoMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { RUTA_CIERRE } from "@/lib/navegacion/bloques";
import { RanuraRequisitos } from "../../mesa/RanuraRequisitos";
import { BotonTurnoCompleto, PasoDuracion } from "../../mesa/TiempoDeSala";
import {
  CodigoFichaMs,
  DatosFichaMs,
  FaltaComoSaleMs,
  FaltaIngresarMs,
  PedirMaterialMs,
} from "../DatosFichaMs";
import { RetirarMs } from "../RetirarMs";
import { HojaPrestar } from "../prestamos/HojaPrestar";
import {
  colaVisible,
  diaCorto,
  duracionDeItem,
  editable,
  marcasDeItem,
  ordenAlSubirBajar,
  porQueNoSeToma,
  totalCola,
  turnoDeProgramacion,
  unicaDelTurno,
  type FiltroCola,
  type PestanaCola,
} from "./logica";

const PESTANAS: { valor: PestanaCola; texto: string }[] = [
  { valor: "piso", texto: "Piso" },
  { valor: "externa", texto: "Externa" },
  { valor: "suspendidas", texto: "Suspendidas" },
];

const pdf = (q: Record<string, string>) =>
  `/api/quirofano/pdf?${new URLSearchParams(q).toString()}`;

/** «Sala 1 · mié 23 dic · Matutino» (+ el espacio o «turno completo»). */
export function textoLugar(
  l: LecturaMiServicio,
  t: Pick<TurnoMs, "salaId" | "fecha" | "turno" | "jornada">,
  extra?: string,
): string {
  const sala = l.salas.find((s) => s.id === t.salaId)?.nombre ?? "Sala";
  return [sala, `${diaCorto(t.fecha).toLowerCase()}`, rotuloTurno(t.turno, t.jornada), extra]
    .filter(Boolean)
    .join(" · ");
}

// ── Un renglón de la cola ─────────────────────────────────────────────────────

function RenglonCola({
  i,
  zona,
  estado,
  alElegir,
  deshabilitado,
  arrastrable = false,
  soltar,
  alGuardar,
}: {
  /** Al arrastrar otra de su cola: soltarla aquí la acomoda. */
  soltar?: string;
  i: ItemColaMs;
  /** En «Por programar»: pulsación larga la levanta. */
  arrastrable?: boolean;
  /** Tras pedir el material que la detenía. */
  alGuardar?: () => void;
  zona: string;
  /** «Cabe · 10:30–12:29» o el motivo de no (hoja «Elige la cirugía»). */
  estado?: { ok: boolean; texto: string } | null;
  alElegir: () => void;
  deshabilitado: boolean;
}) {
  const no = porQueNoSeToma(i);
  const marcas = marcasDeItem(i);
  const subida = textoSubida(i.subidaEn, zona);
  const dur = duracionDeItem(i);
  const n3 =
    i.cola === "piso"
      ? [i.cama ? `Cama ${i.cama}` : null, i.diasEstancia !== null ? `${i.diasEstancia} d` : null]
      : i.cola === "externa"
        ? [
            i.incapacidad === "RT"
              ? "Riesgo de trabajo"
              : i.incapacidad === "EG"
                ? "Enf. general"
                : null,
            i.esperaDias !== null ? `Espera ${i.esperaDias} d` : null,
          ]
        : [textoSuspension(i) ?? "Suspendida"];
  const boton = (
    <button
      type="button"
      className="mt-item mst-q"
      data-ms-cola-item={i.ref.id}
      data-ms-arrastrable={arrastrable && !deshabilitado && !no ? `cola:${i.ref.id}` : undefined}
      data-ms-soltar={soltar}
      data-ms-suspension={i.suspension ? "" : undefined}
      data-detenido={no ? "" : undefined}
      disabled={deshabilitado || !!no}
      onClick={alElegir}
      aria-label={[
        i.paciente.nombre ?? i.paciente.iniciales,
        i.paciente.edad !== null ? `${i.paciente.edad} años` : null,
        i.codigo,
        i.complemento,
        textoQuedan(dur),
        no,
        estado?.texto,
        ...marcas.map((m) => m.texto),
        subida,
      ]
        .filter(Boolean)
        .join(" · ")}
    >
      <span className="mt-item-t">
        <span className="mst-q-n">
          <b>{i.paciente.nombre ?? i.paciente.iniciales}</b>
          {i.paciente.edad !== null ? <small> {i.paciente.edad} a</small> : null}
        </span>
        <span className="mt-l3">
          {i.codigo ? <b className="mst-cod">{i.codigo} </b> : null}
          {i.complemento}
        </span>
        <span className="mst-q-3">
          {n3.filter(Boolean).join(" · ")}
          {marcas.length ? (
            <span className="mst-q-marcas" aria-hidden="true">
              {marcas.map((m) =>
                m.clave === "codigo" || m.clave === "reloj" ? (
                  <span key={m.clave} className="mst-mk" data-pista={m.texto}>
                    {m.clave === "reloj" ? m.texto : "Sin código"}
                  </span>
                ) : (
                  <span
                    key={m.clave}
                    className="mst-mk-ic"
                    data-marca={m.clave}
                    data-pista={m.texto}
                  >
                    <Icono
                      nombre={
                        m.clave === "material"
                          ? "bandeja"
                          : m.clave === "protocolo"
                            ? "documento"
                            : m.clave === "labs"
                              ? "matraz"
                              : "atencion"
                      }
                      tamano={12}
                    />
                  </span>
                ),
              )}
            </span>
          ) : null}
        </span>
        {no ? <span className="mt-falta">{no}</span> : null}
        {!no && estado ? (
          <span className={estado.ok ? "mt-cabe" : "mt-falta"}>{estado.texto}</span>
        ) : null}
        {subida ? <span className="mst-q-sub">{subida}</span> : null}
      </span>
      <span className="mt-item-du">{textoQuedan(dur)}</span>
    </button>
  );
  if (alGuardar && no && i.cola === "externa")
    return (
      <>
        {boton}
        <div className="mst-q-pedir">
          <RetirarMs item={i} alHecho={alGuardar} />
        </div>
      </>
    );
  if (alGuardar && i.material === "falta_pedir" && i.ref.tipo === "estancia")
    return (
      <>
        {boton}
        <div className="mst-q-pedir">
          <PedirMaterialMs estanciaId={i.ref.id} alGuardar={alGuardar} />
        </div>
      </>
    );
  return boton;
}

function FiltrosCola({
  pestana,
  filtro,
  alFiltro,
  cola,
}: {
  pestana: PestanaCola;
  filtro: FiltroCola;
  alFiltro: (f: FiltroCola) => void;
  cola: ColaMs;
}) {
  if (pestana === "suspendidas") return null;
  const sugerido = aMano(cola[pestana]) ? "A mano" : "Sugerido";
  const boton = (activo: boolean, texto: string, al: () => void, pista?: string) => (
    <button
      key={texto}
      type="button"
      className="mst-fb"
      aria-pressed={activo}
      onClick={al}
      data-pista={pista}
      aria-label={pista ? `${texto}: ${pista}` : undefined}
    >
      {texto}
    </button>
  );
  if (pestana === "piso")
    return (
      <div className="mst-fl" role="group" aria-label="Orden">
        <span>Orden</span>
        {boton(filtro.piso === "sugerido", sugerido, () =>
          alFiltro({ ...filtro, piso: "sugerido" }),
        )}
        {boton(filtro.piso === "estancia", "Estancia", () =>
          alFiltro({ ...filtro, piso: "estancia" }),
        )}
      </div>
    );
  const rt = cola.externa.filter((i) => i.incapacidad === "RT").length;
  const eg = cola.externa.filter((i) => i.incapacidad === "EG").length;
  return (
    <>
      <div className="mst-fl" role="group" aria-label="Orden">
        <span>Orden</span>
        {boton(filtro.externa === "sugerido", sugerido, () =>
          alFiltro({ ...filtro, externa: "sugerido" }),
        )}
        {boton(filtro.externa === "incapacidad", "Incapacidad", () =>
          alFiltro({ ...filtro, externa: "incapacidad" }),
        )}
        {boton(filtro.externa === "espera", "Espera", () =>
          alFiltro({ ...filtro, externa: "espera" }),
        )}
      </div>
      <div className="mst-fl" role="group" aria-label="Incapacidad">
        <span>Incapacidad</span>
        {boton(
          filtro.rt,
          `RT ${rt}`,
          () => alFiltro({ ...filtro, rt: !filtro.rt }),
          "Riesgo de trabajo",
        )}
        {boton(
          filtro.eg,
          `EG ${eg}`,
          () => alFiltro({ ...filtro, eg: !filtro.eg }),
          "Enfermedad general",
        )}
      </div>
    </>
  );
}

function PestanasCola({
  cola,
  pestana,
  alCambiar,
}: {
  cola: ColaMs;
  pestana: PestanaCola;
  alCambiar: (p: PestanaCola) => void;
}) {
  return (
    <div className="mst-tabs" role="tablist" aria-label="Cola">
      {PESTANAS.map((p) => (
        <button
          key={p.valor}
          type="button"
          role="tab"
          className="mst-tab"
          aria-selected={pestana === p.valor}
          onClick={() => alCambiar(p.valor)}
          data-ms-pestana={p.valor}
        >
          {p.texto} <b>{cola[p.valor].length}</b>
        </button>
      ))}
    </div>
  );
}

// ── «Por programar» (hoja desde abajo) ────────────────────────────────────────

export function HojaPorProgramar({
  abierta,
  alCerrar,
  cola,
  pestana,
  alPestana,
  filtro,
  alFiltro,
  zona,
  puedeProgramar,
  alTomar,
  alGuardar,
  arrastrandoId,
  alSugerido,
}: {
  /** La de la cola que se está arrastrando. */
  arrastrandoId: string | null;
  alSugerido: (p: ColaAcomodable) => void;
  abierta: boolean;
  alCerrar: () => void;
  cola: ColaMs;
  pestana: PestanaCola;
  alPestana: (p: PestanaCola) => void;
  filtro: FiltroCola;
  alFiltro: (f: FiltroCola) => void;
  zona: string;
  puedeProgramar: boolean;
  alTomar: (i: ItemColaMs) => void;
  alGuardar: () => void;
}) {
  const lista = colaVisible(cola, pestana, filtro);
  const [acomodar, setAcomodar] = useState(false);
  const acomodando = acomodar && pestana !== "suspendidas";
  return (
    <Hoja
      abierto={abierta}
      alCerrar={alCerrar}
      titulo="Por programar"
      descripcion={
        puedeProgramar
          ? "Toca una y luego un espacio verde, o mantenla apretada y arrástrala."
          : "Solo el jefe y su suplente programan."
      }
      detentes={["media", "completa"]}
      tamano="mediano"
    >
      <div
        className="mt-hoja mst-hoja"
        data-ms-cola={totalCola(cola)}
        data-ms-cajon=""
        data-ms-acomodar={acomodando || undefined}
      >
        <PestanasCola cola={cola} pestana={pestana} alCambiar={alPestana} />
        <FiltrosCola pestana={pestana} filtro={filtro} alFiltro={alFiltro} cola={cola} />
        {puedeProgramar && pestana !== "suspendidas" && lista.length > 1 ? (
          <div className="mst-fl">
            <button
              type="button"
              className="mst-fb"
              aria-pressed={acomodando}
              onClick={() => setAcomodar(!acomodar)}
              data-ms-acomodar-boton=""
            >
              Acomodar
            </button>
            {aMano(cola[pestana]) ? (
              <button
                type="button"
                className="mst-fb"
                data-ms-volver-sugerido=""
                onClick={() => {
                  alFiltro({ ...filtro, [pestana]: "sugerido" });
                  alSugerido(pestana);
                }}
              >
                Volver al sugerido
              </button>
            ) : null}
            {acomodando ? <span>Mantén apretada una y súbela o bájala.</span> : null}
          </div>
        ) : null}
        {lista.length === 0 ? <p className="mt-calma">Nadie aquí.</p> : null}
        {lista.map((i) => (
          <RenglonCola
            key={`${i.ref.tipo}:${i.ref.id}`}
            i={i}
            zona={zona}
            deshabilitado={!puedeProgramar}
            alElegir={() => alTomar(i)}
            arrastrable
            soltar={
              acomodando && arrastrandoId && arrastrandoId !== i.ref.id
                ? `cola|${pestana}|${i.ref.id}`
                : undefined
            }
            alGuardar={puedeProgramar ? alGuardar : undefined}
          />
        ))}
      </div>
    </Hoja>
  );
}

// ── «Elige la cirugía» (tocar un «+» sin tener una tomada) ────────────────────

export interface LugarElegir {
  turno: TurnoMs;
  espacio: number;
  extra: boolean;
}

export function HojaElegir({
  lugar,
  lectura,
  cola,
  ocupado,
  alCerrar,
  alElegir,
}: {
  lugar: LugarElegir | null;
  lectura: LecturaMiServicio;
  cola: ColaMs;
  ocupado: boolean;
  alCerrar: () => void;
  alElegir: (i: ItemColaMs, completo: boolean) => void;
}) {
  const [completo, setCompleto] = useState(false);
  const [pestana, setPestana] = useState<PestanaCola | null>(null);
  const t = lugar?.turno ?? null;
  const vacio =
    !!t && t.espacios.every((e) => !e.cirugia && !e.prestamo && !e.bloqueo) && !lugar?.extra;
  const usarCompleto = vacio && completo;
  const p: PestanaCola =
    pestana ?? (PESTANAS.find((x) => cola[x.valor].length)?.valor as PestanaCola) ?? "piso";
  const cerrar = () => {
    setCompleto(false);
    setPestana(null);
    alCerrar();
  };
  return (
    <Hoja
      abierto={!!lugar}
      alCerrar={cerrar}
      titulo="Elige la cirugía"
      descripcion={
        t && lugar
          ? textoLugar(lectura, t, usarCompleto ? "turno completo" : `espacio ${lugar.espacio}`)
          : undefined
      }
      detentes={["media", "completa"]}
      tamano="mediano"
    >
      {t && lugar ? (
        <div
          className="mt-hoja mst-hoja"
          data-ms-elegir={claveDestino(t.salaId, t.fecha, t.turno, lugar.espacio)}
        >
          {/* Ranura de S4: «Prestar este espacio» / «Prestar el turno completo». */}
          <HojaPrestar turno={t} espacio={lugar.espacio} />
          {vacio ? (
            <div className="mt-op">
              <Interruptor
                className="flex-1"
                etiqueta="Turno completo"
                descripcion={`Junta los ${lectura.reglas.espaciosPorTurno} espacios en uno`}
                checked={completo}
                onChange={(ev) => setCompleto(ev.currentTarget.checked)}
              />
            </div>
          ) : null}
          <p className="mt-quedan">
            <Icono nombre="reloj" tamano={15} />
            <span>
              Quedan <b>{textoQuedan(t.quedanMin)}</b> · {hhmm(t.horario.P)}–{hhmm(t.horario.F)}
            </span>
          </p>
          <PestanasCola cola={cola} pestana={p} alCambiar={setPestana} />
          {cola[p].length === 0 ? <p className="mt-calma">Nadie aquí.</p> : null}
          {cola[p].map((i) => {
            const dur = duracionDeItem(i);
            const d = destinosDeTurno(t, lectura, dur, usarCompleto ? "completo" : "espacio").get(
              claveDestino(t.salaId, t.fecha, t.turno, usarCompleto ? 1 : lugar.espacio),
            );
            const estado = d
              ? d.ok
                ? { ok: true, texto: "Cabe" }
                : { ok: false, texto: d.motivo }
              : { ok: false, texto: "No disponible" };
            return (
              <RenglonCola
                key={`${i.ref.tipo}:${i.ref.id}`}
                i={i}
                zona={lectura.zona}
                estado={estado}
                deshabilitado={ocupado || !estado.ok}
                alElegir={() => alElegir(i, usarCompleto)}
              />
            );
          })}
        </div>
      ) : null}
    </Hoja>
  );
}

// ── Ficha de una cirugía ──────────────────────────────────────────────────────

export interface AccionesFicha {
  alMover: () => void;
  alSubirBajar: (paso: -1 | 1) => void;
  alDesprogramar: () => void;
  alDuracion: (min: number) => void;
  alCompleto: (v: boolean) => void;
  /** Se guardó algo desde la ficha (código, material, cirujano, sangre, notas). */
  alGuardar: () => void;
}

const ORIGEN: Record<CirugiaMs["origenCola"], string> = {
  piso: "Piso",
  externa: "Consulta externa",
  urgencia: "Urgencia",
};
const ESTADO: Record<CirugiaMs["estadoChip"], string> = {
  programada: "Programada",
  operada: "Operada",
  suspendida: "Suspendida",
  cancelada: "Cancelada",
};

function Dato({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="mt-dato">
      <span>{k}</span>
      <span>{children}</span>
    </div>
  );
}

export function FichaTel({
  cirugia: c,
  lectura,
  ocupado,
  error,
  alCerrar,
  acciones,
  cirujanos,
  sinComoSale,
  sinIngresar,
}: {
  sinComoSale: readonly string[];
  sinIngresar: readonly string[];
  cirujanos: readonly { id: string; nombre: string }[];
  cirugia: CirugiaMs | null;
  lectura: LecturaMiServicio;
  ocupado: boolean;
  error: string | null;
  alCerrar: () => void;
  acciones: AccionesFicha;
}) {
  const lugar = c ? turnoDeProgramacion(lectura, c.programacionId) : null;
  const suya = !!c && c.servicioHospitalId === lectura.servicio.id;
  const puede = suya && editable(lectura, c);
  const n = lectura.reglas.espaciosPorTurno;
  const zona = lectura.zona;
  const subir = c && lugar ? ordenAlSubirBajar(lugar.turno, c.programacionId, -1) : null;
  const bajar = c && lugar ? ordenAlSubirBajar(lugar.turno, c.programacionId, 1) : null;
  const unica = !!c && !!lugar && unicaDelTurno(lugar.turno, c.programacionId);
  const pasadoOHoy = !!c && c.fecha <= lectura.hoy;
  const desdeManana = !!c && c.fecha > lectura.hoy;
  const subida = c ? textoMarca(c.subidaEn, zona) : "";
  const colocada = c ? textoColocada(c.colocadaEn, c.colocadaPor, zona) : "";
  return (
    <Hoja
      abierto={!!c}
      alCerrar={alCerrar}
      titulo={
        c
          ? `${c.paciente.nombre ?? c.paciente.iniciales}${c.paciente.edad !== null ? ` · ${c.paciente.edad} a` : ""}`
          : ""
      }
      descripcion={
        c && lugar
          ? `${textoLugar(lectura, lugar.turno)} · ${textoHoras(c.inicioMin, c.finMin)}`
          : c
            ? `${mayuscula(fechaLarga(c.fecha))} · ${textoHoras(c.inicioMin, c.finMin)}`
            : undefined
      }
      detentes={["completa"]}
      tituloLargo
      tamano="grande"
    >
      {c ? (
        <div
          className="mt-hoja mst-hoja"
          data-ms-ficha={c.programacionId}
          data-estado={c.estadoChip}
        >
          <div className="mst-est-f">
            <span className="mst-tag" data-tono={c.estadoChip}>
              {ESTADO[c.estadoChip]}
              {c.fecha === lectura.hoy ? " · hoy" : ""}
            </span>
            {c.turnoCompleto ? <span className="mst-tag">Turno completo</span> : null}
            {c.horaFija ? (
              <span
                className="mst-tag"
                data-pista="Programada por horas antes del cambio: al moverla entra a la cadena"
              >
                <Icono nombre="reloj" tamano={12} /> Hora fija
              </span>
            ) : null}
          </div>
          {error ? (
            <p className="mt-aviso" data-tono="error" role="alert">
              {error}
            </p>
          ) : null}
          {c.protocoloIncompleto.length ? (
            <p className="mt-aviso" data-ms-aviso="protocolo">
              <Icono nombre="atencion" tamano={16} />
              <span>
                Protocolo incompleto: falta {c.protocoloIncompleto.join(", ").toLowerCase()}. En tu
                sala propia queda programada con este aviso.
              </span>
            </p>
          ) : null}
          <FaltaComoSaleMs cirugia={c} sinComoSale={sinComoSale} />
          <FaltaIngresarMs cirugia={c} sinIngresar={sinIngresar} />
          {suya ? (
            <CodigoFichaMs
              cirugia={c}
              puede={lectura.puedeProgramar && c.estadoChip === "programada"}
              alGuardar={acciones.alGuardar}
            />
          ) : null}
          <div>
            <Dato k="Procedimiento">
              {c.codigo ? <b className="mst-cod">{c.codigo} </b> : null}
              {c.complemento || "—"}
            </Dato>
            <Dato k="Origen">
              {ORIGEN[c.origenCola]}
              {c.cama ? ` · cama ${c.cama}` : ""}
            </Dato>
            {subida ? <Dato k="Subida a la cola">{subida}</Dato> : null}
            {colocada ? <Dato k="Colocada">{colocada.replace(/^Programada /, "")}</Dato> : null}
            <div className="mt-dato">
              <span>Tiempo de sala</span>
              {puede ? (
                <PasoDuracion valor={c.duracionMin} alCambiar={acciones.alDuracion} />
              ) : (
                <b className="tabular-nums">{textoQuedan(c.duracionMin)}</b>
              )}
            </div>
            {puede && unica ? (
              <div className="mt-dato">
                <span>Turno completo</span>
                <BotonTurnoCompleto
                  activo={c.turnoCompleto}
                  alCambiar={acciones.alCompleto}
                  n={n}
                />
              </div>
            ) : null}
          </div>
          {suya ? (
            <DatosFichaMs
              cirugia={c}
              cirujanos={cirujanos}
              editable={puede}
              alGuardar={acciones.alGuardar}
            />
          ) : null}
          <div className="mst-req">
            <b>Requisitos</b>
            <RanuraRequisitos
              cirugia={c.ref}
              servicioHospitalId={c.servicioHospitalId}
              protocolo={c.protocolo}
              version={c.version}
              compacto
              soloLectura
            />
          </div>
          <div className="mst-acs" data-ocupado={ocupado || undefined}>
            {puede ? (
              <>
                <Boton
                  variante="primario"
                  tamano="normal"
                  icono="flecha-derecha"
                  onClick={acciones.alMover}
                  disabled={ocupado}
                >
                  Mover a…
                </Boton>
                {subir || bajar ? (
                  <span className="mst-acs-par">
                    <Boton
                      variante="gris"
                      tamano="normal"
                      icono="chevron-arriba"
                      onClick={() => acciones.alSubirBajar(-1)}
                      disabled={ocupado || !subir}
                      aria-label="Subir en el turno"
                    >
                      Subir
                    </Boton>
                    <Boton
                      variante="gris"
                      tamano="normal"
                      icono="chevron-abajo"
                      onClick={() => acciones.alSubirBajar(1)}
                      disabled={ocupado || !bajar}
                      aria-label="Bajar en el turno"
                    >
                      Bajar
                    </Boton>
                  </span>
                ) : null}
              </>
            ) : null}
            {c.estadoChip === "programada" ? (
              <HojaImprimirPDF
                ruta={pdf({
                  tipo: "hoja_quirurgica",
                  fecha: c.fecha,
                  programaciones: c.programacionId,
                })}
                titulo={c.hojaImpresa ? "Reimprimir su hoja" : "Imprimir su hoja"}
                descripcion={
                  c.hojaImpresa
                    ? "Lleva la marca «Reimpresa»: sustituye a la que ya se entregó."
                    : "Carta vertical, con su QR para registrar cómo terminó."
                }
                orientacion="vertical"
                sujeto="La hoja"
                tituloVista="Vista previa de la hoja quirúrgica"
                archivo={`hoja-quirurgica-${c.fecha}.pdf`}
                errorGenerico="No se pudo generar la hoja quirúrgica. Vuelve a intentarlo."
                disparador={
                  <Boton variante="gris" tamano="normal" icono="imprimir">
                    {c.hojaImpresa ? "Reimprimir hoja" : "Imprimir hoja"}
                  </Boton>
                }
                datosBoton={{ "data-ms-imprimir": c.programacionId }}
              />
            ) : null}
            {suya && c.estadoChip === "programada" && pasadoOHoy ? (
              <EnlaceTransicion
                href={`${RUTA_CIERRE}/${c.cirugiaId}`}
                transicion="avanzar"
                className="mst-enlace-b"
                data-ms-cierre={c.cirugiaId}
                aria-label="Cierre: cómo terminó, suspendida o cancelada"
              >
                <Icono nombre="sello" tamano={17} />
                Cierre
              </EnlaceTransicion>
            ) : null}
            {puede && desdeManana ? (
              <Boton
                variante="gris"
                tamano="normal"
                icono="deshacer"
                onClick={acciones.alDesprogramar}
                disabled={ocupado}
              >
                Desprogramar
              </Boton>
            ) : null}
          </div>
        </div>
      ) : null}
    </Hoja>
  );
}

// ── Leyenda y hojas del día ───────────────────────────────────────────────────

export function HojaLeyenda({ abierta, alCerrar }: { abierta: boolean; alCerrar: () => void }) {
  const fila = (muestra: ReactNode, texto: string) => (
    <div className="mst-ley">
      {muestra}
      <span>{texto}</span>
    </div>
  );
  return (
    <Hoja abierto={abierta} alCerrar={alCerrar} titulo="Qué significa" tamano="chico">
      <div className="mt-hoja mst-hoja">
        {fila(
          <span className="mst-ley-m" data-estado="programada" />,
          "Programada (color del servicio)",
        )}
        {fila(<span className="mst-ley-m" data-estado="operada" />, "Operada")}
        {fila(
          <span className="mst-ley-m" data-estado="suspendida" />,
          "Suspendida o cancelada (no ocupa)",
        )}
        {fila(<span className="mst-ley-m" data-estado="libre" />, "Libre: toca para programar")}
        {fila(<Icono nombre="reloj" tamano={15} />, "Hora fija: se programó por horas")}
        {fila(
          <Icono nombre="atencion" tamano={15} className="mst-ic-nar" />,
          "Le falta código o protocolo",
        )}
        {fila(<Icono nombre="candado" tamano={15} />, "En la colegiada: solo lectura")}
      </div>
    </Hoja>
  );
}

/** «Hoja del día» y «Hojas quirúrgicas» de una fecha (botones que abren su vista previa). */
export function BotonesHojasDelDia({
  fecha,
  puedePublicar,
  soloIconos,
}: {
  fecha: string;
  puedePublicar: boolean;
  soloIconos: boolean;
}) {
  const largo = mayuscula(fechaLarga(fecha));
  return (
    <>
      <HojaImprimirPDF
        ruta={pdf({ tipo: "hoja_dia", fecha })}
        titulo="Hoja del día"
        descripcion={`Carta horizontal · ${largo}. Por sala y turno.`}
        orientacion="horizontal"
        sujeto="La hoja del día"
        tituloVista="Vista previa de la hoja del día"
        archivo={`hoja-del-dia-${fecha}.pdf`}
        errorGenerico="No se pudo generar la hoja del día. Vuelve a intentarlo."
        disparador={
          soloIconos ? (
            <button
              type="button"
              className="mt-ib"
              aria-label="Hoja del día"
              data-pista="Hoja del día"
            >
              <Icono nombre="documento" tamano={19} />
            </button>
          ) : (
            <Boton variante="gris" tamano="normal" icono="documento" ancho="completo">
              Hoja del día
            </Boton>
          )
        }
        datosBoton={{ "data-imprimir-hoja-dia": "" }}
      />
      {puedePublicar ? (
        <HojaImprimirPDF
          ruta={pdf({ tipo: "hoja_quirurgica", fecha })}
          titulo="Hojas quirúrgicas"
          descripcion={`Una por cirugía · carta vertical · ${largo}.`}
          orientacion="vertical"
          sujeto="Las hojas"
          tituloVista="Vista previa de las hojas quirúrgicas"
          archivo={`hojas-quirurgicas-${fecha}.pdf`}
          errorGenerico="No se pudieron generar las hojas quirúrgicas. Vuelve a intentarlo."
          disparador={
            soloIconos ? (
              <button
                type="button"
                className="mt-ib"
                aria-label="Hojas quirúrgicas"
                data-pista="Hojas quirúrgicas"
              >
                <Icono nombre="imprimir" tamano={19} />
              </button>
            ) : (
              <Boton variante="gris" tamano="normal" icono="imprimir" ancho="completo">
                Hojas quirúrgicas
              </Boton>
            )
          }
          datosBoton={{ "data-imprimir-hojas-quirurgicas": "" }}
        />
      ) : null}
    </>
  );
}

export function HojaHojasDelDia({
  fecha,
  alCerrar,
  puedePublicar,
}: {
  fecha: string | null;
  alCerrar: () => void;
  puedePublicar: boolean;
}) {
  return (
    <Hoja
      abierto={!!fecha}
      alCerrar={alCerrar}
      titulo="Hojas"
      descripcion={fecha ? mayuscula(fechaLarga(fecha)) : undefined}
      tamano="chico"
    >
      {fecha ? (
        <div className="mt-hoja mst-hoja">
          <BotonesHojasDelDia fecha={fecha} puedePublicar={puedePublicar} soloIconos={false} />
        </div>
      ) : null}
    </Hoja>
  );
}
