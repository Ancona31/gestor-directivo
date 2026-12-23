"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import { Icono } from "@/componentes/ui";
import { altoDeMinutos, columnaVisible } from "./logica";
import { Tarjeta } from "./Tarjeta";
import type { CeldaCal, ColumnaCal, DatosCal, GrupoCal, LibreCal, PiezaCal } from "./tipos";
import "./telefono.css";

export interface PropsCalendarioTelefono {
  etiqueta: string;
  /** Día: las salas. Semana: los días. */
  columnas: ColumnaCal[];
  /** Día: un solo grupo. Semana: uno por sala. */
  grupos: GrupoCal[];
  /** Parte del ancho visible que ocupa una columna: 0.86 deja ver la orilla de la siguiente. */
  ancho: number;
  /** La columna que debe estar a la vista (Semana: el día elegido). */
  activa?: string | null;
  /** Al deslizar de lado, la columna que quedó a la vista. */
  alVer?: (clave: string) => void;
  /** Al cambiar (se tomó algo): si no se ve ningún lugar verde, lleva al primero. */
  enfocar?: string | null;
  datos?: DatosCal;
}

/**
 * El calendario del bloque Quirófano en el teléfono (maqueta «Quirófano en celular», 23-dic): columnas
 * anchas que se deslizan POR DENTRO (la página nunca de lado), los turnos en renglones con su color y
 * su riel fijo, y cada cirugía tan alta como su duración. No sabe de Mi servicio ni de la colegiada:
 * recibe lo que se pinta y las marcas del arrastre (`useArrastreMs`).
 */
export function CalendarioTelefono({
  etiqueta,
  columnas,
  grupos,
  ancho,
  activa = null,
  alVer,
  enfocar = null,
  datos,
}: PropsCalendarioTelefono) {
  const caja = useRef<HTMLDivElement>(null);
  const vista = useRef<string | null>(null);
  const n = columnas.length;
  const fraccion = n <= 1 ? 1 : ancho;
  const anchoColumna = () =>
    caja.current?.querySelector<HTMLElement>("[data-qt-columna]")?.offsetWidth ?? 0;

  // Al abrir y al elegir otra columna desde fuera (la tira de días), se lleva a la vista.
  const claves = columnas.map((c) => c.clave).join(",");
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el || !activa) return;
    const k = columnas.findIndex((c) => c.clave === activa);
    const w = anchoColumna();
    if (k < 0 || !w) return;
    const primera = vista.current === null || !columnas.some((c) => c.clave === vista.current);
    if (vista.current === activa) return;
    vista.current = activa;
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: k * w, behavior: primera || reducido ? "instant" : "smooth" });
    // `claves` resume las columnas (cada lectura trae arreglos nuevos).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activa, claves]);

  // Deslizar de lado: avisa qué columna quedó a la vista (cuando se detiene).
  const alVerRef = useRef(alVer);
  useEffect(() => {
    alVerRef.current = alVer;
  });
  useEffect(() => {
    const el = caja.current;
    if (!el || !activa) return;
    const lista = claves.split(",");
    let espera = 0;
    const alDeslizar = () => {
      window.clearTimeout(espera);
      espera = window.setTimeout(() => {
        const maximo = el.scrollWidth - el.clientWidth;
        const w = anchoColumna();
        // Al fondo a la derecha, la última elegida se queda aunque no llegue a la orilla.
        const actual = lista.indexOf(vista.current ?? "");
        if (el.scrollLeft >= maximo - 2 && actual * w >= maximo - 2) return;
        const clave = lista[columnaVisible(el.scrollLeft, w, lista.length)];
        if (!clave || clave === vista.current) return;
        vista.current = clave;
        alVerRef.current?.(clave);
      }, 90);
    };
    el.addEventListener("scroll", alDeslizar, { passive: true });
    return () => {
      window.clearTimeout(espera);
      el.removeEventListener("scroll", alDeslizar);
    };
  }, [activa, claves]);

  // Se tomó algo: que se vea al menos un lugar verde.
  useEffect(() => {
    const el = caja.current;
    if (!el || !enfocar) return;
    const verdes = [...el.querySelectorAll<HTMLElement>("[data-qt-celda][data-destino='ok']")];
    if (!verdes.length) return;
    const b = el.getBoundingClientRect();
    const seVe = (x: HTMLElement) => {
      const r = x.getBoundingClientRect();
      return (
        r.left >= b.left && r.left < b.right - 120 && r.top < b.bottom - 60 && r.bottom > b.top + 90
      );
    };
    if (verdes.some(seVe)) return;
    const misma = verdes.find((x) => {
      const r = x.getBoundingClientRect();
      return r.left >= b.left && r.left < b.left + 60;
    });
    const r = (misma ?? verdes[0]).getBoundingClientRect();
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({
      top: r.top - b.top - 60,
      left: misma ? 0 : r.left - b.left - 24,
      behavior: reducido ? "instant" : "smooth",
    });
  }, [enfocar]);

  return (
    <div
      ref={caja}
      className="qt qt-cal"
      role="region"
      aria-label={etiqueta}
      tabIndex={0}
      data-ms-desplaza=""
      data-qt-calendario=""
      style={
        {
          "--qt-n": Math.max(1, n),
          "--qt-parte": fraccion,
        } as CSSProperties
      }
      {...datos}
    >
      <div className="qt-rejilla">
        <div className="qt-esq" aria-hidden="true" />
        {columnas.map((c) => (
          <Encabezado key={c.clave} c={c} />
        ))}
        {grupos.map((g) => (
          <Fragment key={g.clave}>
            {g.titulo ? (
              <div className="qt-franja" {...g.datos}>
                <span>
                  <b>{g.titulo}</b>
                  {g.sub ? <small>{g.sub}</small> : null}
                </span>
              </div>
            ) : null}
            {g.filas.map((f) => (
              <Fragment key={f.clave}>
                <div className="qt-riel" data-turno={f.turno ?? "ninguno"}>
                  <span>{f.rotulo}</span>
                </div>
                {f.celdas.map((c, k) =>
                  c ? (
                    <Celda key={c.clave} c={c} turno={f.turno} />
                  ) : (
                    <div
                      key={`${f.clave}-${columnas[k]?.clave ?? k}`}
                      className="qt-celda"
                      data-hueco=""
                    />
                  ),
                )}
              </Fragment>
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function Encabezado({ c }: { c: ColumnaCal }) {
  const dentro = (
    <>
      <b>{c.titulo}</b>
      {c.sub ? <small>{c.sub}</small> : null}
      {c.libres ? <span className="qt-col-l">{c.libres}</span> : null}
      {c.alTocar ? <Icono nombre="chevron-derecha" tamano={14} /> : null}
    </>
  );
  const comunes = {
    className: "qt-col",
    "data-qt-columna": c.clave,
    "data-hoy": c.hoy ? "" : undefined,
    ...c.datos,
  };
  return c.alTocar ? (
    <button type="button" {...comunes} aria-label={c.etiqueta} onClick={c.alTocar}>
      {dentro}
    </button>
  ) : (
    <div {...comunes}>{dentro}</div>
  );
}

function Celda({ c, turno }: { c: CeldaCal; turno: string | null }) {
  const comunes = {
    className: "qt-celda",
    "data-qt-celda": c.clave,
    "data-ms-turno": c.clave,
    "data-turno": turno ?? "ninguno",
    "data-destino": c.destino,
    // Se suelta en cualquier parte del turno, no solo en el «+».
    "data-ms-soltar": c.soltar ? `espacio|${c.soltar}` : undefined,
  };
  if (!c.abierto)
    return (
      <div {...comunes} data-cerrada="">
        <span>{c.motivo ?? "Sin turno"}</span>
        {c.piezas.map((p) => (
          <Pieza key={p.clave} p={p} />
        ))}
      </div>
    );
  return (
    <div {...comunes}>
      {c.rotulo ? <div className="qt-celda-t">{c.rotulo}</div> : null}
      {c.piezas.map((p) => (
        <Pieza key={p.clave} p={p} />
      ))}
    </div>
  );
}

function Pieza({ p }: { p: PiezaCal }) {
  if (p.tipo === "tarjeta") return <Tarjeta t={p} />;
  if (p.tipo === "nodo")
    return (
      <div className="qt-nodo" style={{ flexGrow: Math.max(1, p.minutos) }}>
        {p.nodo}
      </div>
    );
  return <Libre p={p} />;
}

function Libre({ p }: { p: LibreCal }) {
  const estilo = {
    flexGrow: Math.max(1, p.minutos),
    // Lo libre también crece con su tiempo, sin comerse la pantalla.
    minHeight: Math.min(96, Math.max(44, altoDeMinutos(p.minutos) - 14)),
  };
  if (!p.alTocar)
    return (
      <div
        className="qt-libre"
        data-quieto=""
        role="img"
        aria-label={p.etiqueta}
        style={{ ...estilo, minHeight: 44 }}
        {...p.datos}
      >
        {p.texto}
      </div>
    );
  return (
    <button
      type="button"
      className="qt-libre"
      data-destino={p.destino}
      aria-label={p.etiqueta}
      onClick={p.alTocar}
      style={estilo}
      {...p.datos}
    >
      <Icono nombre="mas" tamano={18} />
      <span>{p.texto}</span>
    </button>
  );
}
