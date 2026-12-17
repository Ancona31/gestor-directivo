"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useEsTelefono } from "@/componentes/quirofano";
import { clases, Icono, IconoRecuadro } from "@/componentes/ui";
import {
  armarTira,
  DIAS_TIRA,
  eventosDeHoy,
  HORA_FIN_LINEA,
  HORA_INICIO_LINEA,
  posicionEnLinea,
  textoHora,
  type EnTira,
  type EventoCalendario,
} from "@/lib/dominio/calendario-servicio/evento";
import { DIAS_SEMANA_CORTOS, fechaLarga, diaSemana, sumarDias } from "@/lib/dominio/quirofano/dia";
import { BurbujaEvento } from "./BurbujaEvento";
import { COLOR_PASTILLA, LEYENDA } from "./estilos";

/**
 * «Calendario del servicio» (acomodo «Híbrido»): arriba, hoy por hora (07:00–17:00, con la línea
 * de «Ahora»), con la franja «Todo el día», el carril «Servicio», sala por sala, la colegiada, las
 * urgencias y «Salen hoy»; abajo, la tira de los próximos 14 días (una columna por día, fines de
 * semana angostos). Todo es una pastilla «evento» y un toque abre su burbuja. En el teléfono la
 * línea y la tira se deslizan de lado dentro de la tarjeta (la página no).
 */
export function Calendario({
  eventos,
  hoy,
  ahoraMin,
  salas,
  guardias,
  resumenHoy,
}: {
  eventos: EventoCalendario[];
  hoy: string;
  ahoraMin: number;
  salas: string[];
  guardias: Record<string, string | null>;
  resumenHoy: string;
}) {
  const telefono = useEsTelefono();
  const [abierto, setAbierto] = useState<string | null>(null);
  const ancla = useRef<HTMLElement | null>(null);
  const dia = useMemo(() => eventosDeHoy(eventos, hoy, salas), [eventos, hoy, salas]);
  const tira = useMemo(() => armarTira(eventos, hoy, guardias), [eventos, hoy, guardias]);
  const elegido = eventos.find((e) => e.id === abierto) ?? null;

  const tocar = (e: EventoCalendario, boton: HTMLElement) => {
    if (abierto === e.id) {
      setAbierto(null);
      return;
    }
    ancla.current = boton;
    setAbierto(e.id);
  };
  const pastilla = (
    e: EventoCalendario,
    extra?: { className?: string; style?: CSSProperties; contenido?: ReactNode },
  ) => (
    <button
      key={e.id}
      type="button"
      data-evento={e.tipo}
      data-estado={e.estado}
      aria-haspopup="dialog"
      aria-expanded={abierto === e.id}
      aria-label={e.rotulo}
      onClick={(ev) => tocar(e, ev.currentTarget)}
      style={extra?.style}
      className={clases(
        "flex h-[23px] min-w-0 items-center gap-1 overflow-hidden rounded-[7px] border-[1.5px] border-transparent px-1.5 text-left text-[0.6875rem]/none whitespace-nowrap tabular-nums transition-transform duration-100 active:scale-[0.96] motion-reduce:transition-none",
        "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco",
        COLOR_PASTILLA[e.estado],
        abierto === e.id && "z-[4] shadow-[0_0_0_2px_var(--color-acento)]",
        extra?.className,
      )}
    >
      {extra?.contenido ?? <Etiqueta e={e} />}
    </button>
  );

  const ahoraVisible = ahoraMin >= HORA_INICIO_LINEA * 60 && ahoraMin <= HORA_FIN_LINEA * 60;
  const ahoraPct = posicionEnLinea(ahoraMin);
  const scroll = useRef<HTMLDivElement>(null);
  // En el teléfono la línea no cabe: se centra en «Ahora» al llegar.
  useEffect(() => {
    const s = scroll.current;
    if (!s || !ahoraVisible || s.scrollWidth <= s.clientWidth + 1) return;
    const etiqueta = 66;
    const x = etiqueta + ((s.scrollWidth - etiqueta) * ahoraPct) / 100;
    s.scrollLeft = Math.max(0, x - s.clientWidth * 0.35);
  }, [ahoraPct, ahoraVisible]);

  const horas: number[] = [];
  for (let h = HORA_INICIO_LINEA; h <= HORA_FIN_LINEA; h += 2) horas.push(h);
  const rejilla = (
    <>
      {Array.from({ length: HORA_FIN_LINEA - HORA_INICIO_LINEA + 1 }, (_, i) => (
        <i
          key={i}
          aria-hidden="true"
          className="absolute inset-y-0 w-px bg-separador"
          style={{ left: `${posicionEnLinea((HORA_INICIO_LINEA + i) * 60)}%` }}
        />
      ))}
      {ahoraVisible ? (
        <i
          aria-hidden="true"
          className="pointer-events-none absolute -inset-y-px z-[3] -ml-px w-0.5 rounded-[1px] bg-rojo"
          style={{ left: `${ahoraPct}%` }}
        />
      ) : null}
    </>
  );

  return (
    <section
      aria-label="Calendario del servicio"
      data-calendario-servicio=""
      className="esquina-continua @container min-w-0 overflow-hidden rounded-[18px] bg-superficie shadow-tarjeta md:rounded-[14px]"
    >
      <div className="flex items-center gap-2.5 px-3.5 pt-3 pb-1.5">
        <IconoRecuadro
          icono="calendario"
          color="rosa"
          className="size-[26px]! rounded-[8px]! [&_svg]:size-[15px]"
        />
        <h2 className="min-w-0 flex-1 text-[1rem] font-bold tracking-[-0.025em] text-texto">
          Calendario del servicio
        </h2>
      </div>

      {/* ── Hoy por hora ── */}
      <p className="flex flex-wrap items-baseline gap-x-2.5 px-3.5 pt-1 pb-1 text-[0.78125rem] text-texto-terciario">
        <b className="text-[0.84375rem] font-bold tracking-[-0.02em] text-texto">
          Hoy · {fechaLarga(hoy).replace(/ de \S+$/, "")}
        </b>
        {resumenHoy ? <span>{resumenHoy}</span> : null}
      </p>
      <div
        ref={scroll}
        data-hoy-por-hora=""
        className="overflow-x-auto overscroll-x-contain [scrollbar-width:thin]"
      >
        <div className="min-w-0 px-3.5 pb-1 @max-[519px]:w-[620px]">
          <Fila titulo="Todo el día" alto="min-h-[31px]" franja>
            <div className="flex min-h-[31px] flex-wrap items-center gap-[5px] py-[3px]">
              {dia.todoElDia.length ? (
                dia.todoElDia.map((e) => pastilla(e, { className: "max-w-full" }))
              ) : (
                <Vacio>Sin guardia ni ausencias registradas</Vacio>
              )}
            </div>
          </Fila>
          <div className="grid grid-cols-[66px_minmax(0,1fr)] @min-[520px]:grid-cols-[84px_minmax(0,1fr)]">
            <span className="sticky left-0 z-[5] bg-superficie" />
            <div className="relative h-5 text-[0.65625rem] text-texto-terciario tabular-nums">
              {horas.map((h) => (
                <span
                  key={h}
                  className={clases(
                    "absolute top-[3px] whitespace-nowrap",
                    h === HORA_INICIO_LINEA
                      ? ""
                      : h === HORA_FIN_LINEA
                        ? "-translate-x-full"
                        : "-translate-x-1/2",
                    ahoraVisible && Math.abs(posicionEnLinea(h * 60) - ahoraPct) < 7 && "invisible",
                  )}
                  style={{ left: `${posicionEnLinea(h * 60)}%` }}
                >
                  {textoHora(h * 60)}
                </span>
              ))}
              {ahoraVisible ? (
                <span
                  data-ahora=""
                  className="absolute top-0.5 z-[3] -translate-x-1/2 rounded-[5px] bg-rojo px-[5px] py-px text-[0.65625rem] font-bold whitespace-nowrap text-sobre-rojo"
                  style={{ left: `${ahoraPct}%` }}
                >
                  Ahora {textoHora(ahoraMin)}
                </span>
              ) : null}
            </div>
          </div>
          {dia.carriles.map((c) => (
            <Fila key={c.clave} titulo={c.titulo} subtitulo={c.subtitulo}>
              <div className="relative h-[29px] @max-[519px]:h-[34px]" data-carril={c.carril}>
                {rejilla}
                {c.eventos.map((e) => {
                  const izq = posicionEnLinea(e.hora!.inicio);
                  const ancho = Math.max(1.5, posicionEnLinea(e.hora!.fin) - izq);
                  return pastilla(e, {
                    className: clases(
                      "absolute top-[3px] bottom-[3px] h-auto!",
                      e.tachado && "[&>*]:line-through",
                      c.carril === "servicio" && "min-w-max",
                    ),
                    style: { left: `${izq}%`, width: `calc(${ancho}% - 3px)` },
                  });
                })}
              </div>
            </Fila>
          ))}
          <Fila titulo="Salen hoy" subtitulo="sin hora" franja>
            <div className="flex min-h-[31px] flex-wrap items-center gap-[5px] py-[3px]">
              {dia.salen.length ? dia.salen.map((e) => pastilla(e)) : <Vacio>Nadie sale hoy</Vacio>}
            </div>
          </Fila>
        </div>
      </div>

      {/* ── Próximos días ── */}
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2.5 px-3.5 pt-2 pb-1 text-[0.78125rem] text-texto-terciario shadow-[inset_0_0.5px_0_var(--color-separador)]">
        <b className="text-[0.84375rem] font-bold tracking-[-0.02em] text-texto">
          Próximos {DIAS_TIRA} días
        </b>
        <span>
          {fechaLarga(sumarDias(hoy, 1)).replace(/ de \S+$/, "")} al{" "}
          {fechaLarga(sumarDias(hoy, DIAS_TIRA)).replace(/ de \S+$/, "")}
          {Object.values(guardias).some(Boolean) ? " · la letra es la guardia del día" : ""}
        </span>
      </p>
      <Tira tira={tira} pastilla={pastilla} />

      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 px-3.5 pt-2 pb-2.5 text-[0.71875rem] text-texto-secundario shadow-[inset_0_0.5px_0_var(--color-separador)]">
        {(["cx", "ev"] as const).map((g) => (
          <span key={g} className="contents">
            <span className="font-semibold text-texto-terciario">
              {g === "cx" ? "Cirugías:" : "Eventos:"}
            </span>
            {LEYENDA.filter((l) => l.grupo === g).map((l) => (
              <span key={l.texto} className="inline-flex items-center gap-[5px] whitespace-nowrap">
                <i
                  aria-hidden="true"
                  className="inline-block size-2.5 rounded-[3px]"
                  style={{ background: l.color }}
                />
                {l.texto}
              </span>
            ))}
          </span>
        ))}
        <span className="text-texto-terciario @min-[520px]:ml-auto">
          Toca un evento para ver su resumen
        </span>
      </div>

      <BurbujaEvento
        evento={elegido}
        ancla={ancla}
        telefono={telefono}
        alCerrar={() => setAbierto(null)}
      />
    </section>
  );
}

function Etiqueta({ e }: { e: EventoCalendario }) {
  const conHora = /^(\d{2}:\d{2}) (.+)$/.exec(e.etiqueta);
  if (conHora)
    return (
      <>
        <span>{conHora[1]}</span>
        <b className="text-[0.71875rem] font-bold">{conHora[2]}</b>
      </>
    );
  if (e.tipo === "aviso" || e.tipo === "guardia_sin_entregar")
    return (
      <>
        <Icono nombre="atencion" tamano={11} grosor={2.6} className="shrink-0" />
        <span className="truncate">{e.etiqueta}</span>
      </>
    );
  if (e.tipo === "salida" && e.estado === "alta")
    return (
      <>
        <Icono nombre="cheque" tamano={11} grosor={2.8} className="shrink-0" />
        <b className="text-[0.71875rem] font-bold">{e.etiqueta}</b>
      </>
    );
  if (e.tipo === "cirugias_del_dia") {
    const [n] = e.etiqueta.split(" ");
    return (
      <>
        {e.estado === "sin_publicar" ? (
          <Icono nombre="atencion" tamano={11} grosor={2.6} className="shrink-0" />
        ) : e.estado === "publicada" ? (
          <Icono nombre="cheque" tamano={11} grosor={2.8} className="shrink-0" />
        ) : null}
        <b className="text-[0.6875rem] font-bold">{n}</b>
        <span>cx</span>
      </>
    );
  }
  return <span className="truncate">{e.etiqueta}</span>;
}

function Fila({
  titulo,
  subtitulo,
  franja = false,
  alto,
  children,
}: {
  titulo: string;
  subtitulo?: string;
  franja?: boolean;
  alto?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={clases(
        "grid grid-cols-[66px_minmax(0,1fr)] items-center border-t border-separador first:border-t-0 @min-[520px]:grid-cols-[84px_minmax(0,1fr)]",
        franja ? alto : "min-h-[29px]",
      )}
    >
      <span className="sticky left-0 z-[5] flex flex-col justify-center self-stretch bg-superficie pr-1.5 text-[0.75rem]/[1.15] font-semibold text-texto-secundario">
        {titulo}
        {subtitulo ? (
          <small className="block text-[0.65625rem] font-medium text-texto-terciario">
            {subtitulo}
          </small>
        ) : null}
      </span>
      {children}
    </div>
  );
}

function Vacio({ children }: { children: ReactNode }) {
  return <span className="text-[0.75rem] text-texto-terciario">{children}</span>;
}

function Tira({
  tira,
  pastilla,
}: {
  tira: ReturnType<typeof armarTira>;
  pastilla: (
    e: EventoCalendario,
    extra?: { className?: string; style?: CSSProperties; contenido?: ReactNode },
  ) => ReactNode;
}) {
  const columnas = tira.dias
    .map((d) => (d.finDeSemana ? "minmax(40px,.5fr)" : "minmax(74px,1fr)"))
    .join(" ");
  const filaDe = (p: EnTira) =>
    p.fila === "cirugias" ? 2 : p.fila === "avisos" ? 3 : 4 + p.renglon;
  const renglones = 3 + tira.renglonesEventos;
  return (
    <div data-tira-dias="" className="overflow-x-auto overscroll-x-contain [scrollbar-width:thin]">
      <div
        className="relative grid gap-y-[3px] px-3.5 pb-2"
        style={{
          gridTemplateColumns: columnas,
          gridTemplateRows: `38px repeat(${renglones - 1}, 22px)`,
        }}
      >
        {tira.dias.map((d, i) => (
          <i
            key={`c${d.fecha}`}
            aria-hidden="true"
            className={clases(
              "-mb-2 border-l border-separador",
              d.finDeSemana && "bg-superficie-hundida",
            )}
            style={{ gridColumn: i + 1, gridRow: `1 / -1` }}
          />
        ))}
        {tira.dias.map((d, i) => (
          <div
            key={`d${d.fecha}`}
            data-dia={d.fecha}
            className={clases(
              "z-[1] flex min-w-0 flex-col justify-center leading-[1.1]",
              d.finDeSemana ? "pr-0.5 pl-1" : "pr-1 pl-1.5",
            )}
            style={{ gridColumn: i + 1, gridRow: 1 }}
          >
            <small className="text-[0.625rem] font-bold tracking-[0.04em] text-texto-terciario uppercase">
              {DIAS_SEMANA_CORTOS[diaSemana(d.fecha)]}
            </small>
            <span
              className={clases(
                "flex items-center gap-1 font-semibold tracking-[-0.02em] text-texto tabular-nums",
                d.finDeSemana ? "text-[0.84375rem]" : "text-[0.9375rem]",
              )}
            >
              {Number(d.fecha.slice(8))}
              {d.guardia ? (
                <i
                  title={`Guardia ${d.guardia}`}
                  aria-label={`Guardia ${d.guardia}`}
                  className="inline-flex h-[15px] min-w-[15px] items-center justify-center rounded-[4px] bg-[color-mix(in_srgb,var(--color-sistema-indigo)_20%,transparent)] px-0.5 text-[0.625rem] font-extrabold tracking-normal text-texto not-italic"
                >
                  {d.guardia.slice(0, 2)}
                </i>
              ) : null}
            </span>
          </div>
        ))}
        {tira.piezas.map((p) =>
          pastilla(p.evento, {
            className: "z-[1] mx-0.5 h-[22px]! px-1! text-[0.65625rem]! tracking-[-0.025em]",
            style: { gridColumn: `${p.desde} / ${p.hasta + 1}`, gridRow: filaDe(p) },
          }),
        )}
        {!tira.piezas.length ? (
          <span
            className="z-[1] self-center px-1.5 text-[0.75rem] text-texto-terciario"
            style={{ gridColumn: "1 / -1", gridRow: 2 }}
          >
            Nada programado en estos días
          </span>
        ) : null}
      </div>
    </div>
  );
}
