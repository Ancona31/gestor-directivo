"use client";

import "./calendario.css";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import listPlugin from "@fullcalendar/list";
import interactionPlugin, {
  type DateClickArg,
  type EventResizeDoneArg,
} from "@fullcalendar/interaction";
import esLocale from "@fullcalendar/core/locales/es";
import type {
  DatesSetArg,
  EventClickArg,
  EventContentArg,
  EventDropArg,
  EventInput,
  FormatterInput,
  LocaleInput,
  PluginDef,
} from "@fullcalendar/core";

import {
  aparienciaDeEvento,
  descripcionDeEvento,
  esMovible,
  ETIQUETA_TIPO,
  ICONO_TIPO,
} from "./apariencia";
import { Boton, Insignia } from "@/componentes/ui";

import { Icono } from "./iconos";
import {
  CONSULTA_MOVIL,
  CONSULTA_SIN_MOVIMIENTO,
  useConsultaMedia,
  useRelojDelCalendario,
} from "./useConsultaMedia";
import {
  ahoraCalendario,
  desdeCalendario,
  fechaDesdeCalendario,
  haciaCalendario,
  ZONA_FULLCALENDAR,
} from "./zona";
import {
  TIPOS_EVENTO,
  type EventoCalendario,
  type FechaElegida,
  type MovimientoEvento,
  type TipoEvento,
  type VistaCalendario,
} from "./tipos";

/* ── Opciones a nivel de módulo ────────────────────────────────────────────
   Aprendido en Spinus: `@fullcalendar/react` vuelve a refinar cada opción cuya
   identidad cambia entre renders, y con una sola repinta todo. Arreglos y
   objetos van aquí para que sean siempre el mismo. */

const PLUGINS: PluginDef[] = [dayGridPlugin, timeGridPlugin, interactionPlugin, listPlugin];

/* El locale `es` de FullCalendar ya empieza la semana en lunes (`dow: 1`); el
   código `es-MX` hace que Intl formatee como en México. */
const LOCALE_MX: LocaleInput = { ...esLocale, code: "es-MX" };

const VISTA_FC: Record<VistaCalendario, string> = {
  mes: "dayGridMonth",
  semana: "timeGridWeek",
  agenda: "listWeek",
};

const ETIQUETA_VISTA: Record<VistaCalendario, string> = {
  mes: "Mes",
  semana: "Semana",
  agenda: "Agenda",
};
const VISTAS: VistaCalendario[] = ["mes", "semana", "agenda"];

const HORA_24: FormatterInput = { hour: "2-digit", minute: "2-digit", hour12: false };

/* Títulos por vista (de Spinus): el default de FullCalendar abrevia el mes y
   pone año donde no aporta. El rango lo compone FullCalendar solo. */
const VISTAS_ESCRITORIO = {
  dayGridMonth: {
    titleFormat: { month: "long", year: "numeric" },
    dayHeaderFormat: { weekday: "long" },
    eventDisplay: "block",
  },
  timeGridWeek: {
    titleFormat: { day: "numeric", month: "short", year: "numeric" },
    dayHeaderFormat: { weekday: "short", day: "numeric" },
  },
  listWeek: { titleFormat: { day: "numeric", month: "long" } },
} as const;

const VISTAS_MOVIL = {
  dayGridMonth: {
    titleFormat: { month: "long", year: "numeric" },
    dayHeaderFormat: { weekday: "narrow" },
    eventDisplay: "list-item",
    dayMaxEvents: 3,
    /* «+5» y no «+5 más»: en una celda de ~46 px no cabe la palabra. El
       nombre accesible («Mostrar 5 eventos más») lo sigue poniendo el locale. */
    moreLinkContent: (arg: { num: number }) => `+${arg.num}`,
  },
  timeGridWeek: {
    titleFormat: { day: "numeric", month: "short" },
    dayHeaderFormat: { weekday: "narrow", day: "numeric" },
  },
  listWeek: { titleFormat: { day: "numeric", month: "short" } },
} as const;

function eventoDe(arg: { event: { extendedProps: Record<string, unknown> } }): EventoCalendario {
  return arg.event.extendedProps.evento as EventoCalendario;
}

function detalleDe(evento: EventoCalendario): string | null {
  switch (evento.tipo) {
    case "cirugia":
      return `${evento.procedimiento} · ${evento.cirujano} · ${evento.quirofano}`;
    case "ausencia":
      return evento.suplente ? `Cubre ${evento.suplente}` : "Sin suplente";
    case "evento_servicio":
      return evento.lugar ?? null;
  }
}

function contenidoEvento(arg: EventContentArg) {
  const evento = eventoDe(arg);
  const ap = aparienciaDeEvento(evento);
  const enLista = arg.view.type.startsWith("list");
  const detalle = enLista ? detalleDe(evento) : null;
  return (
    <span className="cal-ev-contenido" title={descripcionDeEvento(evento)}>
      <Icono nombre={ap.icono} className="cal-ev-icono" />
      {!enLista && arg.timeText ? <span className="cal-ev-hora">{arg.timeText}</span> : null}
      <span className="cal-ev-texto">
        <span className="cal-ev-titulo">{evento.titulo}</span>
        {detalle ? <span className="cal-ev-detalle">{detalle}</span> : null}
      </span>
      {ap.iconoEstado ? <Icono nombre={ap.iconoEstado} className="cal-ev-estado" /> : null}
      <span className="cal-solo-lector">. {ap.etiquetaEstado}</span>
      {enLista ? (
        <span className="cal-ev-insignia" aria-hidden="true">
          <Insignia tono={ap.tono}>{ap.etiquetaEstado}</Insignia>
        </span>
      ) : null}
    </span>
  );
}

function clasesEvento(arg: { event: { extendedProps: Record<string, unknown> } }) {
  return aparienciaDeEvento(eventoDe(arg)).clases;
}

export interface PropsCalendario {
  /**
   * Eventos con hora: `inicio`/`fin` como instantes ISO con zona (los
   * `timestamptz` de la base). De todo el día: fechas del hospital AAAA-MM-DD.
   * Siempre se pintan en la hora del hospital, sea cual sea la del navegador.
   */
  eventos: EventoCalendario[];
  /** Vista al abrir en escritorio. En móvil siempre abre en agenda. */
  vistaInicial?: VistaCalendario;
  /** AAAA-MM-DD. Por omisión, hoy en el hospital. */
  fechaInicial?: string;
  /**
   * Fija el "hoy" (AAAA-MM-DD). Por omisión, el del reloj del
   * hospital (`useReloj`). La rejilla acepta el mismo prop: pásales el mismo valor
   * o ninguno, para que coincidan.
   */
  hoy?: string;
  /** Capas visibles al abrir. Por omisión, todas. */
  capasIniciales?: TipoEvento[];
  alElegirEvento?: (evento: EventoCalendario) => void;
  /**
   * Toque en un día u hora vacíos. Con teclado: el número del día (mes) y la
   * cabecera del día (semana) son enlaces que también lo disparan.
   */
  alElegirFecha?: (fecha: FechaElegida) => void;
  /**
   * Arrastre o cambio de duración. Devuelve `false` (o una promesa que
   * resuelva a `false`) para regresar el evento a su lugar.
   */
  alMoverEvento?: (movimiento: MovimientoEvento) => void | boolean | Promise<void | boolean>;
  /** Nombre accesible de la región. */
  etiqueta?: string;
}

export function Calendario({
  eventos,
  vistaInicial = "semana",
  fechaInicial,
  capasIniciales,
  hoy: hoyFijo,
  alElegirEvento,
  alElegirFecha,
  alMoverEvento,
  etiqueta = "Calendario",
}: PropsCalendario) {
  const esMovil = useConsultaMedia(CONSULTA_MOVIL);
  const sinMovimiento = useConsultaMedia(CONSULTA_SIN_MOVIMIENTO);
  const { ahora: ahoraDelHospital, zona, hoy } = useRelojDelCalendario(hoyFijo);
  /* FullCalendar corre en UTC con la hora de pared del hospital (ver
     zona.ts); su "ahora" sale del servidor y de la misma zona. */
  const ahora = useCallback(
    () => ahoraCalendario(ahoraDelHospital(), zona, hoyFijo),
    [ahoraDelHospital, zona, hoyFijo],
  );
  const calendario = useRef<FullCalendar>(null);
  const idTitulo = useId();

  const [vistaElegida, setVistaElegida] = useState<VistaCalendario | null>(null);
  const [titulo, setTitulo] = useState("");
  const [capas, setCapas] = useState<ReadonlySet<TipoEvento>>(
    () => new Set(capasIniciales ?? TIPOS_EVENTO),
  );

  const vista: VistaCalendario = vistaElegida ?? (esMovil ? "agenda" : vistaInicial);

  /* Si cambia el ancho y nadie eligió vista, la vista sigue al dispositivo.
     FullCalendar lee `initialView` una sola vez; después se cambia por su API. */
  useEffect(() => {
    const api = calendario.current?.getApi();
    if (api && api.view.type !== VISTA_FC[vista]) api.changeView(VISTA_FC[vista]);
  }, [vista]);

  const conteo = useMemo(() => {
    const c: Record<TipoEvento, number> = { cirugia: 0, ausencia: 0, evento_servicio: 0 };
    for (const e of eventos) c[e.tipo]++;
    return c;
  }, [eventos]);

  const entradas = useMemo<EventInput[]>(
    () =>
      eventos
        .filter((e) => capas.has(e.tipo))
        .map((e) => ({
          id: e.id,
          title: e.titulo,
          start: haciaCalendario(e.inicio, e.todoElDia ?? false, zona),
          end: e.fin ? haciaCalendario(e.fin, e.todoElDia ?? false, zona) : undefined,
          allDay: e.todoElDia ?? false,
          editable: alMoverEvento ? esMovible(e) : false,
          extendedProps: { evento: e },
        })),
    [eventos, capas, alMoverEvento, zona],
  );

  const alCambiarFechas = useCallback((arg: DatesSetArg) => setTitulo(arg.view.title), []);

  const alClicEvento = useCallback(
    (arg: EventClickArg) => {
      arg.jsEvent.preventDefault();
      alElegirEvento?.(eventoDe(arg));
    },
    [alElegirEvento],
  );

  const alClicFecha = useCallback(
    (arg: DateClickArg) =>
      alElegirFecha?.({
        fecha: fechaDesdeCalendario(arg.date),
        instante: arg.allDay ? null : desdeCalendario(arg.date, false, zona),
        todoElDia: arg.allDay,
      }),
    [alElegirFecha, zona],
  );

  const alClicDia = useCallback(
    (fecha: Date) =>
      alElegirFecha?.({ fecha: fechaDesdeCalendario(fecha), instante: null, todoElDia: true }),
    [alElegirFecha],
  );

  const alSoltar = useCallback(
    async (arg: EventDropArg | EventResizeDoneArg) => {
      if (!alMoverEvento || !arg.event.start) return arg.revert();
      const todoElDia = arg.event.allDay;
      const resultado = await alMoverEvento({
        evento: eventoDe(arg),
        inicio: desdeCalendario(arg.event.start, todoElDia, zona),
        fin: arg.event.end ? desdeCalendario(arg.event.end, todoElDia, zona) : null,
        todoElDia,
      });
      if (resultado === false) arg.revert();
    },
    [alMoverEvento, zona],
  );

  const mover = (paso: "prev" | "next" | "today") => {
    const api = calendario.current?.getApi();
    if (!api) return;
    if (paso === "prev") api.prev();
    else if (paso === "next") api.next();
    else api.today();
  };

  const alternarCapa = (tipo: TipoEvento) =>
    setCapas((previas) => {
      const nuevas = new Set(previas);
      if (nuevas.has(tipo)) nuevas.delete(tipo);
      else nuevas.add(tipo);
      return nuevas;
    });

  return (
    <section
      className="cal-raiz"
      aria-labelledby={idTitulo}
      data-vista={vista}
      data-movil={esMovil ? "" : undefined}
      data-hoy={hoy}
    >
      <div className="cal-barra">
        <div className="cal-navegacion">
          <Boton
            variante="secundario"
            tamano="compacto"
            icono="flecha-izquierda"
            aria-label="Periodo anterior"
            onClick={() => mover("prev")}
          />
          <Boton variante="secundario" tamano="compacto" onClick={() => mover("today")}>
            Hoy
          </Boton>
          <Boton
            variante="secundario"
            tamano="compacto"
            icono="flecha-derecha"
            aria-label="Periodo siguiente"
            onClick={() => mover("next")}
          />
          <h2 className="cal-titulo" id={idTitulo} aria-live="polite">
            <span className="cal-solo-lector">{etiqueta}: </span>
            {titulo}
          </h2>
        </div>
        <div className="cal-segmentado" role="group" aria-label="Vista">
          {VISTAS.map((v) => (
            <button
              key={v}
              type="button"
              className="cal-segmento"
              aria-pressed={vista === v}
              onClick={() => setVistaElegida(v)}
            >
              {ETIQUETA_VISTA[v]}
            </button>
          ))}
        </div>
      </div>

      <div className="cal-capas" role="group" aria-label="Capas visibles">
        {TIPOS_EVENTO.map((tipo) => (
          <button
            key={tipo}
            type="button"
            className={`cal-capa cal-capa--${tipo}`}
            aria-pressed={capas.has(tipo)}
            onClick={() => alternarCapa(tipo)}
          >
            <Icono nombre={ICONO_TIPO[tipo]} />
            <span>{ETIQUETA_TIPO[tipo]}</span>
            <span className="cal-capa-conteo">{conteo[tipo]}</span>
          </button>
        ))}
      </div>

      <div className="cal-lienzo">
        {esMovil === null ? (
          <div className="cal-esqueleto" aria-hidden="true" />
        ) : (
          <FullCalendar
            ref={calendario}
            plugins={PLUGINS}
            locale={LOCALE_MX}
            timeZone={ZONA_FULLCALENDAR}
            now={ahora}
            firstDay={1}
            initialView={VISTA_FC[vista]}
            initialDate={fechaInicial ?? hoy}
            headerToolbar={false}
            views={esMovil ? VISTAS_MOVIL : VISTAS_ESCRITORIO}
            titleRangeSeparator=" – "
            height="auto"
            allDaySlot
            slotMinTime="07:00:00"
            slotMaxTime="21:00:00"
            slotDuration="00:30:00"
            slotLabelFormat={HORA_24}
            eventTimeFormat={HORA_24}
            nowIndicator
            dayMaxEvents={esMovil ? 3 : 4}
            navLinks={Boolean(alElegirFecha)}
            navLinkDayClick={alClicDia}
            noEventsText="Sin eventos en este periodo"
            events={entradas}
            eventContent={contenidoEvento}
            eventClassNames={clasesEvento}
            eventClick={alClicEvento}
            dateClick={alElegirFecha ? alClicFecha : undefined}
            editable={Boolean(alMoverEvento)}
            eventDurationEditable={Boolean(alMoverEvento)}
            eventDrop={alSoltar}
            eventResize={alSoltar}
            dragRevertDuration={sinMovimiento ? 0 : 240}
            datesSet={alCambiarFechas}
          />
        )}
      </div>
    </section>
  );
}
