"use client";

/**
 * Histórico de laboratorios (Ángel, 9 dic; maqueta aprobada
 * docs/especificacion/origen/maquetas/historico-de-laboratorios.html; base 0710).
 *
 * Una hoja sobre la ficha o el pase (no se sale de donde se estaba) con dos vistas:
 * - Gráfica: un parámetro a la vez sobre un eje de tiempo real, su rango normal sombreado, los
 *   cortes del servicio punteados, la cirugía como línea vertical, y cada punto fuera del normal
 *   con triángulo (forma y color, no solo color). La glucosa además lleva su banda amarilla de
 *   alerta (0711: del normal al corte de no operable) y sus puntos ahí son rombos ámbar. Tocar un
 *   punto dice valor, fecha, estado y el anterior. Debajo, «Todas de un vistazo» (minigráficas).
 * - Tabla: lo más reciente a la izquierda, la primera columna fija con el rango, ↑ ↓ fuera del
 *   normal, ▴ ▾ la tendencia, lo anulado tachado y lo corregido marcado. «Imprimir o PDF»: carta
 *   horizontal (el mismo mecanismo que el censo impreso).
 *
 * Los «otros» de texto libre: los reconocidos por su nombre (PCR, creatinina…) entran a la línea
 * de su parámetro marcados «capturado como otro»; los demás, con números, gráfica simple sin banda,
 * y siempre en la tabla. Se vuelve a leer en vivo cuando alguien cambia algo de este paciente.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Boton, ControlSegmentado, Esqueleto, Icono, Modal, clases } from "@/componentes/ui";
import { HojaDeImpresion } from "@/componentes/impresion/HojaDeImpresion";
import {
  CLAVES_PARAMETRO,
  ETIQUETA_PERIODO,
  FLECHA_TENDENCIA,
  PARAMETROS,
  armarHistorico,
  cortesDeParametro,
  cortesRebasados,
  diaCorto,
  diasDelEje,
  dominioDe,
  escalaY,
  estadoValor,
  fechaToma,
  formatoValor,
  limitesGlucosaDe,
  marcasEje,
  nivelValor,
  tendencia,
  tendenciaEnFila,
  textoEstado,
  textoRango,
  unidadDe,
  type ClaveParametro,
  type ConfigLabs,
  type Estado,
  type Historico,
  type Medicion,
  type Nivel,
  type Periodo,
} from "@/lib/dominio/historico-labs";
import { useVersionEnVivo } from "./EnVivo";
import { ErrorDeLectura, sinRespuesta } from "./HistorialPendientes";
import { AnotadosComoTexto } from "./TextosDeLaboratorio";
import { leerAparte } from "@/lib/navegacion/fila";

type Seleccion = ClaveParametro | `otro:${string}`;

/** Una línea graficable: un parámetro con clave o un «otro» con números. */
interface Serie {
  id: Seleccion;
  clave: ClaveParametro | null;
  nombre: string;
  corto: string;
  unidad: string;
  puntos: Medicion[];
}

function seriesDe(h: Historico, incluir?: Seleccion | null): Serie[] {
  const conClave = CLAVES_PARAMETRO.filter(
    (k) => h.series[k].length > 0 || k === incluir,
  ).map<Serie>((k) => ({
    id: k,
    clave: k,
    nombre: PARAMETROS[k].nombre,
    corto: PARAMETROS[k].corto,
    unidad: unidadDe(k, h.config),
    puntos: h.series[k],
  }));
  const otros = h.otros.map<Serie>((o) => ({
    id: o.id as Seleccion,
    clave: null,
    nombre: o.nombre,
    corto: o.nombre,
    unidad: o.unidad,
    puntos: o.puntos,
  }));
  return [...conClave, ...otros];
}

const formatoSerie = (s: Serie, v: number, cfg: ConfigLabs) =>
  s.clave ? formatoValor(s.clave, v, cfg) : v.toLocaleString("es-MX", { maximumFractionDigits: 3 });

const estadoDe = (s: Serie, v: number, cfg: ConfigLabs): Estado =>
  s.clave ? estadoValor(s.clave, v, cfg) : 0;

const FLECHA_ESTADO: Record<Estado, string> = { [-1]: "↓", 0: "", 1: "↑" };

/** Rojo, amarillo (solo la glucosa: 0711) o normal. */
const nivelDe = (s: Serie, v: number, cfg: ConfigLabs): Nivel =>
  s.clave ? nivelValor(s.clave, v, cfg) : "normal";

/** Texto del valor según su nivel (tokens del sistema: rojo y amarillo). */
const TEXTO_NIVEL: Record<Nivel, string> = {
  normal: "text-texto",
  alerta: "font-semibold text-amarillo-texto",
  rojo: "font-semibold text-rojo-texto",
};

/** Color de la marca en la gráfica. */
const COLOR_NIVEL: Record<Nivel, string> = {
  normal: "var(--color-acento-solido)",
  alerta: "var(--color-amarillo-texto)",
  rojo: "var(--color-rojo)",
};

/** La banda amarilla de la glucosa: del máximo del normal al corte de no operable. */
function bandaAlerta(s: Serie, cfg: ConfigLabs): { desde: number; hasta: number } | null {
  if (s.clave !== "glucosa") return null;
  const l = limitesGlucosaDe(cfg);
  return l.noOperable > l.max ? { desde: l.max, hasta: l.noOperable } : null;
}

export function HistoricoLaboratorios({
  abierto,
  alCerrar,
  estanciaId,
  inicial,
  paciente,
}: {
  abierto: boolean;
  alCerrar: () => void;
  estanciaId: string;
  /** El parámetro que se tocó (mosaico de la ficha o laboratorio del pase). */
  inicial?: ClaveParametro | null;
  /** «Paciente Prueba Uno», «204»: para el encabezado mientras carga. */
  paciente?: { nombre: string; cama: string | null };
}) {
  const vivo = useVersionEnVivo(estanciaId);
  const [datos, setDatos] = useState<{ h: Historico; ahora: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const [vista, setVista] = useState<"grafica" | "tabla">("grafica");
  const [sel, setSel] = useState<Seleccion | null>(inicial ?? null);
  const [periodo, setPeriodo] = useState<Periodo>("estancia");
  const [imprimir, setImprimir] = useState(false);

  // Cada vez que se abre: la gráfica del parámetro que se tocó.
  const [abiertoAntes, setAbiertoAntes] = useState(false);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) {
      setVista("grafica");
      setSel(inicial ?? null);
      setPeriodo("estancia");
    }
  }

  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    leerAparte("historicoDeLaboratorios", { estanciaId }).then(
      (r) => {
        if (!vigente) return;
        if (!r.ok) return setError(r.error);
        if (!r.valor) return setError("Este internamiento no es de tu servicio.");
        setDatos({ h: armarHistorico(r.valor), ahora: Date.now() });
        setError(null);
      },
      (e: unknown) => {
        if (vigente) setError(sinRespuesta(e));
      },
    );
    return () => {
      vigente = false;
    };
  }, [abierto, estanciaId, vivo, vuelta]);

  const h = datos?.h ?? null;
  const series = useMemo(() => (h ? seriesDe(h, inicial) : []), [h, inicial]);
  const actual = series.find((s) => s.id === sel) ?? series[0] ?? null;
  const nombre = h?.paciente ?? paciente?.nombre ?? "";
  const cama = h?.cama ?? paciente?.cama ?? null;
  const convertidos =
    !!h && h.filas.some((f) => Object.values(f.celdas).some((cs) => cs.some((c) => c.convertido)));
  return (
    <>
      <Modal
        abierto={abierto}
        alCerrar={alCerrar}
        titulo="Histórico de laboratorios"
        descripcion={
          [cama ? `Cama ${cama}` : null, nombre || null, h ? resumenTomas(h) : null]
            .filter(Boolean)
            .join(" · ") || undefined
        }
        tamano="grande"
      >
        <div className="flex min-w-0 flex-col gap-4" data-historico-labs="">
          <ControlSegmentado
            etiqueta="Vista"
            opciones={[
              { valor: "grafica", etiqueta: "Gráfica" },
              { valor: "tabla", etiqueta: "Tabla" },
            ]}
            valor={vista}
            alCambiar={(v) => setVista(v as "grafica" | "tabla")}
            anchoCompleto
          />
          {error ? (
            <ErrorDeLectura
              que="los laboratorios"
              error={error}
              alReintentar={() => setVuelta((v) => v + 1)}
            />
          ) : !h || !datos ? (
            <Esqueleto forma="linea" lineas={6} etiqueta="Cargando el histórico" />
          ) : h.tomas.length === 0 ? (
            <p className="px-1 text-subencabezado text-texto-secundario">
              Sin laboratorios capturados en este internamiento.
            </p>
          ) : vista === "grafica" ? (
            <VistaGrafica
              h={h}
              series={series}
              actual={actual}
              alElegir={setSel}
              periodo={periodo}
              alPeriodo={setPeriodo}
              ahora={datos.ahora}
            />
          ) : (
            <VistaTabla h={h} alImprimir={() => setImprimir(true)} />
          )}
          {h ? (
            <AnotadosComoTexto
              estanciaId={estanciaId}
              textos={h.enTexto}
              ingresoEn={h.ingresoEn}
              paciente={nombre}
              soloVer
            />
          ) : null}
          {h && convertidos ? (
            <p className="px-1 text-pie text-texto-secundario" data-pcr-convertida="">
              PCR capturada en {h.config.pcrUnidad === "mg/L" ? "mg/dL" : "mg/L"} se muestra
              convertida a {h.config.pcrUnidad} (1 mg/dL = 10 mg/L). Lo capturado no cambia.
            </p>
          ) : null}
        </div>
      </Modal>
      <HojaDeImpresion
        abierto={imprimir}
        alCerrar={() => setImprimir(false)}
        ruta={`/api/laboratorios/historico/impreso?estancia=${encodeURIComponent(estanciaId)}`}
        titulo="Imprimir histórico de laboratorios"
        descripcion="Carta horizontal, en blanco y negro: la misma tabla, con nombre, cama y el rango normal de cada laboratorio."
        orientacion="horizontal"
        nombre="historico-de-laboratorios.pdf"
      />
    </>
  );
}

function resumenTomas(h: Historico): string {
  // Como el renglón de la ficha: una toma anulada entera sigue en la tabla (tachada) pero no cuenta.
  const vivas = h.tomas.filter((t) =>
    h.filas.some((f) => (f.celdas[t.id] ?? []).some((c) => !c.anulado)),
  );
  const n = vivas.length;
  if (!n) return "sin tomas";
  return `${n} ${n === 1 ? "toma" : "tomas"} desde el ${diaCorto(vivas[0].tomadoEn, h.zona)}`;
}

/** Cuántas tomas lleva el internamiento (renglón de la ficha). */
export const textoTomas = (n: number) => `${n} ${n === 1 ? "toma" : "tomas"}`;

// ── Gráfica ────────────────────────────────────────────────────────────────────
function VistaGrafica({
  h,
  series,
  actual,
  alElegir,
  periodo,
  alPeriodo,
  ahora,
}: {
  h: Historico;
  series: Serie[];
  actual: Serie | null;
  alElegir: (s: Seleccion) => void;
  periodo: Periodo;
  alPeriodo: (p: Periodo) => void;
  ahora: number;
}) {
  const cfg = h.config;
  const ultimo = actual?.puntos.at(-1) ?? null;
  const previo = actual?.puntos.at(-2) ?? null;
  const e = actual && ultimo ? estadoDe(actual, ultimo.valor, cfg) : 0;
  const nivel = actual && ultimo ? nivelDe(actual, ultimo.valor, cfg) : "normal";
  const t = ultimo ? tendencia(ultimo.valor, previo?.valor) : null;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div
        role="radiogroup"
        aria-label="Laboratorio"
        className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]"
      >
        {series.map((s) => {
          const marcado = s.id === actual?.id;
          return (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={marcado}
              data-chip={s.id}
              onClick={() => alElegir(s.id)}
              className={clases(
                "boton-resorte inline-flex min-h-9 shrink-0 items-center rounded-full px-3.5 text-subencabezado font-semibold transition-[background-color,color] duration-150",
                marcado
                  ? "bg-acento-solido text-sobre-acento"
                  : "bg-relleno text-texto hover:bg-relleno-fuerte",
              )}
            >
              {s.clave ? s.corto : s.nombre}
            </button>
          );
        })}
      </div>
      <ControlSegmentado
        etiqueta="Periodo"
        opciones={(["estancia", "7d", "72h"] as const).map((p) => ({
          valor: p,
          etiqueta: ETIQUETA_PERIODO[p],
        }))}
        valor={periodo}
        alCambiar={(v) => alPeriodo(v as Periodo)}
        className="self-start"
      />
      {actual ? (
        <>
          <div
            className="flex flex-col gap-0.5 px-1"
            data-ultimo={actual.id}
            data-nivel={ultimo ? nivel : undefined}
          >
            <p
              className={clases(
                "text-titulo-2 font-bold tabular-nums",
                nivel === "rojo"
                  ? "text-rojo-texto"
                  : nivel === "alerta"
                    ? "text-amarillo-texto"
                    : "text-texto",
              )}
            >
              {ultimo ? (
                <>
                  {FLECHA_ESTADO[e]}
                  {formatoSerie(actual, ultimo.valor, cfg)}
                  <span className="ml-1 text-subencabezado font-normal text-texto-secundario">
                    {actual.unidad}
                  </span>
                </>
              ) : (
                <span className="text-texto-secundario">Sin valores</span>
              )}
            </p>
            <p className="text-pie text-texto-secundario">
              {actual.nombre}
              {ultimo ? ` · ${fechaToma(ultimo.tomadoEn, ultimo.conHora, h.zona)}` : ""}
              {t && previo
                ? ` · ${FLECHA_TENDENCIA[t]} desde ${formatoSerie(actual, previo.valor, cfg)}`
                : ""}
              {actual.clave ? ` · normal ${textoRango(actual.clave, cfg)}` : " · sin rango"}
            </p>
          </div>
          <Grafica
            key={`${actual.id}:${periodo}`}
            h={h}
            serie={actual}
            periodo={periodo}
            ahora={ahora}
          />
          <Leyenda h={h} serie={actual} />
        </>
      ) : null}
      <section aria-labelledby="minis-titulo" className="flex flex-col gap-2">
        <h3 id="minis-titulo" className="px-1 text-pie font-semibold text-texto-secundario">
          Todas de un vistazo
        </h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {series
            .filter((s) => s.puntos.length > 0)
            .map((s) => (
              <Mini key={s.id} h={h} s={s} marcado={s.id === actual?.id} alElegir={alElegir} />
            ))}
        </div>
      </section>
    </div>
  );
}

function useAncho<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [ancho, setAncho] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setAncho(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setAncho(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, ancho] as const;
}

const ALTO = 248;
const M = { izq: 40, der: 14, arriba: 22, abajo: 26 };

/** Rombo: la glucosa en alerta (amarillo); forma además de color. */
function rombo(x: number, y: number, r = 6): string {
  return `M${x},${y - r} L${x + r},${y} L${x},${y + r} L${x - r},${y} Z`;
}

/** Triángulo con la punta hacia donde se salió (▲ arriba del normal, ▼ abajo). */
function triangulo(x: number, y: number, arriba: boolean, r = 6): string {
  return arriba
    ? `M${x},${y - r} L${x + r},${y + r * 0.8} L${x - r},${y + r * 0.8} Z`
    : `M${x},${y + r} L${x + r},${y - r * 0.8} L${x - r},${y - r * 0.8} Z`;
}

function Grafica({
  h,
  serie,
  periodo,
  ahora,
}: {
  h: Historico;
  serie: Serie;
  periodo: Periodo;
  ahora: number;
}) {
  const cfg = h.config;
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const [x0, x1] = dominioDe(periodo, h, new Date(ahora));
  const puntos = serie.puntos.filter((p) => {
    const t = Date.parse(p.tomadoEn);
    return t >= x0 && t <= x1;
  });
  const [elegido, setElegido] = useState<number | null>(puntos.length ? puntos.length - 1 : null);
  const rango = serie.clave ? cfg.rangos[serie.clave] : null;
  const alerta = bandaAlerta(serie, cfg);
  const cortes = serie.clave ? cortesDeParametro(serie.clave, cfg) : [];
  const [y0, y1] = escalaY(
    puntos.map((p) => p.valor),
    rango,
    cortes.map((c) => c.valor),
  );
  const W = Math.max(ancho, 280);
  const X = (t: number) => M.izq + ((t - x0) / (x1 - x0 || 1)) * (W - M.izq - M.der);
  const Y = (v: number) => M.arriba + (1 - (v - y0) / (y1 - y0 || 1)) * (ALTO - M.arriba - M.abajo);
  const fmt = (v: number) =>
    serie.clave
      ? formatoValor(serie.clave, v, cfg)
      : v.toLocaleString("es-MX", { maximumFractionDigits: 2 });
  const marcas = marcasEje(y0, y1, 4).filter((v) => v >= y0 && v <= y1);
  const dias = diasDelEje(x0, x1, h.zona);
  const pxDia = dias.length > 1 ? X(dias[1]) - X(dias[0]) : W;
  const cadaDias = Math.max(1, Math.ceil(52 / Math.max(1, pxDia)));
  const cirugias = h.cirugias.filter((c) => {
    const t = Date.parse(c.en);
    return t >= x0 && t <= x1;
  });
  const p = elegido !== null ? puntos[elegido] : null;
  const anterior = elegido !== null && elegido > 0 ? puntos[elegido - 1] : null;

  const mover = (d: number) => {
    if (!puntos.length) return;
    setElegido((i) => Math.min(puntos.length - 1, Math.max(0, (i ?? puntos.length - 1) + d)));
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={ref}
        className="esquina-continua relative min-w-0 overflow-hidden rounded-[14px] bg-superficie"
        data-grafica={serie.id}
      >
        {ancho > 0 ? (
          <svg
            width={W}
            height={ALTO}
            viewBox={`0 0 ${W} ${ALTO}`}
            role="group"
            aria-label={`Gráfica de ${serie.nombre}${rango ? `, normal ${textoRango(serie.clave!, cfg)}` : ""}`}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
              e.preventDefault();
              mover(e.key === "ArrowLeft" ? -1 : 1);
            }}
            className="block outline-none focus-visible:shadow-[inset_0_0_0_3px_var(--color-foco)]"
          >
            {/* Rejilla recesiva y eje y. */}
            {marcas.map((v) => (
              <g key={v}>
                <line
                  x1={M.izq}
                  x2={W - M.der}
                  y1={Y(v)}
                  y2={Y(v)}
                  stroke="var(--color-separador)"
                  strokeWidth={1}
                />
                <text
                  x={M.izq - 6}
                  y={Y(v)}
                  dy="0.32em"
                  textAnchor="end"
                  fontSize={11}
                  fill="var(--color-texto-terciario)"
                  className="tabular-nums"
                >
                  {fmt(v)}
                </text>
              </g>
            ))}
            {/* Glucosa: banda amarilla de alerta (del normal al corte de no operable). */}
            {alerta
              ? (() => {
                  const arriba = Y(Math.min(alerta.hasta, y1));
                  const abajo = Y(Math.max(alerta.desde, y0));
                  if (abajo - arriba <= 0) return null;
                  return (
                    <g data-banda-alerta="">
                      <rect
                        x={M.izq}
                        y={arriba}
                        width={W - M.izq - M.der}
                        height={abajo - arriba}
                        fill="var(--color-amarillo-suave)"
                        opacity={0.9}
                      />
                      {abajo - arriba > 30 ? (
                        <text
                          x={W - M.der - 6}
                          y={abajo - 5}
                          textAnchor="end"
                          fontSize={11}
                          fill="var(--color-amarillo-texto)"
                        >
                          Alerta
                        </text>
                      ) : null}
                    </g>
                  );
                })()
              : null}
            {/* Rango normal sombreado. */}
            {rango && serie.clave
              ? (() => {
                  const arriba = Y(Math.min(rango.max ?? y1, y1));
                  const abajo = Y(Math.max(rango.min ?? y0, y0));
                  if (abajo - arriba <= 0) return null;
                  return (
                    <g data-banda="">
                      <rect
                        x={M.izq}
                        y={arriba}
                        width={W - M.izq - M.der}
                        height={abajo - arriba}
                        fill="var(--color-verde-suave)"
                        opacity={0.9}
                      />
                      {abajo - arriba > 16 ? (
                        <text
                          x={W - M.der - 6}
                          y={arriba + 13}
                          textAnchor="end"
                          fontSize={11}
                          fill="var(--color-verde-texto)"
                        >
                          Normal {textoRango(serie.clave, cfg)}
                        </text>
                      ) : null}
                    </g>
                  );
                })()
              : null}
            {/* Días (zona de la unidad). */}
            {dias.map((d, i) =>
              i % cadaDias === 0 ? (
                <g key={d}>
                  <line
                    x1={X(d)}
                    x2={X(d)}
                    y1={ALTO - M.abajo}
                    y2={ALTO - M.abajo + 4}
                    stroke="var(--color-borde)"
                  />
                  <text
                    x={X(d)}
                    y={ALTO - 8}
                    textAnchor="middle"
                    fontSize={11}
                    fill="var(--color-texto-terciario)"
                  >
                    {diaCorto(d, h.zona)}
                  </text>
                </g>
              ) : null,
            )}
            <line
              x1={M.izq}
              x2={W - M.der}
              y1={ALTO - M.abajo}
              y2={ALTO - M.abajo}
              stroke="var(--color-borde)"
            />
            {/* Cortes del servicio. */}
            {cortes
              .filter((c) => c.valor >= y0 && c.valor <= y1)
              .map((c) => (
                <g key={c.clave} data-corte={c.clave}>
                  <line
                    x1={M.izq}
                    x2={W - M.der}
                    y1={Y(c.valor)}
                    y2={Y(c.valor)}
                    stroke="var(--color-texto-secundario)"
                    strokeWidth={1.25}
                    strokeDasharray="4 3"
                  />
                  <text
                    x={M.izq + 6}
                    y={Y(c.valor) - 4}
                    fontSize={11}
                    fill="var(--color-texto-secundario)"
                    stroke="var(--color-superficie)"
                    strokeWidth={3}
                    paintOrder="stroke"
                  >
                    {c.etiqueta}
                  </text>
                </g>
              ))}
            {/* Cirugía: el único evento (decisión del 9 dic). */}
            {cirugias.map((c) => (
              <g key={c.id} data-cirugia="">
                <line
                  x1={X(Date.parse(c.en))}
                  x2={X(Date.parse(c.en))}
                  y1={M.arriba - 4}
                  y2={ALTO - M.abajo}
                  stroke="var(--color-texto-terciario)"
                  strokeWidth={1}
                  strokeDasharray="1.5 3"
                />
                <text
                  x={Math.min(W - M.der - 24, Math.max(M.izq + 24, X(Date.parse(c.en))))}
                  y={13}
                  textAnchor="middle"
                  fontSize={11}
                  fill="var(--color-texto-secundario)"
                >
                  Cirugía
                </text>
              </g>
            ))}
            {/* La línea. */}
            {puntos.length > 1 ? (
              <polyline
                points={puntos.map((m) => `${X(Date.parse(m.tomadoEn))},${Y(m.valor)}`).join(" ")}
                fill="none"
                stroke="var(--color-acento-solido)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : null}
            {/* Los puntos: círculo dentro, rombo en alerta (glucosa), triángulo fuera; hueco si
                vino de un «otro». */}
            {puntos.map((m, i) => {
              const x = X(Date.parse(m.tomadoEn));
              const y = Y(m.valor);
              const e = estadoDe(serie, m.valor, cfg);
              const nivel = nivelDe(serie, m.valor, cfg);
              const color = COLOR_NIVEL[nivel];
              const relleno = m.otro ? "var(--color-superficie)" : color;
              return (
                <g
                  key={`${m.toma}:${i}`}
                  data-punto={i}
                  data-estado={e > 0 ? "arriba" : e < 0 ? "abajo" : "dentro"}
                  data-nivel={nivel}
                  data-otro={m.otro ? "" : undefined}
                  role="button"
                  tabIndex={-1}
                  aria-label={`${serie.nombre} ${fmt(m.valor)} ${serie.unidad}, ${fechaToma(m.tomadoEn, m.conHora, h.zona)}`}
                  aria-pressed={elegido === i}
                  onClick={() => setElegido(i)}
                  className="cursor-pointer outline-none"
                >
                  {elegido === i ? (
                    <circle
                      cx={x}
                      cy={y}
                      r={11}
                      fill="none"
                      stroke="var(--color-texto)"
                      strokeWidth={1.5}
                    />
                  ) : null}
                  {nivel === "normal" ? (
                    <circle
                      cx={x}
                      cy={y}
                      r={4.5}
                      fill={relleno}
                      stroke={m.otro ? color : "var(--color-superficie)"}
                      strokeWidth={2}
                    />
                  ) : nivel === "alerta" ? (
                    <path
                      d={rombo(x, y)}
                      fill={relleno}
                      stroke={m.otro ? color : "var(--color-superficie)"}
                      strokeWidth={2}
                      strokeLinejoin="round"
                    />
                  ) : (
                    <path
                      d={triangulo(x, y, e > 0)}
                      fill={relleno}
                      stroke={m.otro ? color : "var(--color-superficie)"}
                      strokeWidth={2}
                      strokeLinejoin="round"
                    />
                  )}
                  {/* Blanco del dedo, mayor que la marca. */}
                  <circle cx={x} cy={y} r={16} fill="transparent" />
                </g>
              );
            })}
          </svg>
        ) : (
          <div style={{ height: ALTO }} />
        )}
        {puntos.length === 0 ? (
          <p className="absolute inset-0 flex items-center justify-center text-pie text-texto-secundario">
            Sin valores en{" "}
            {ETIQUETA_PERIODO[periodo] === "Estancia"
              ? "la estancia"
              : `las últimas ${ETIQUETA_PERIODO[periodo]}`}
          </p>
        ) : null}
      </div>
      {p ? <Lectura h={h} serie={serie} p={p} anterior={anterior} /> : null}
    </div>
  );
}

/** Lo que dice el punto tocado: valor, fecha, estado (y qué cortes rebasa) y el anterior. */
function Lectura({
  h,
  serie,
  p,
  anterior,
}: {
  h: Historico;
  serie: Serie;
  p: Medicion;
  anterior: Medicion | null;
}) {
  const cfg = h.config;
  const e = estadoDe(serie, p.valor, cfg);
  const nivel = nivelDe(serie, p.valor, cfg);
  const rebasa = serie.clave ? cortesRebasados(serie.clave, p.valor, cfg) : [];
  const v = formatoSerie(serie, p.valor, cfg);
  return (
    <div
      aria-live="polite"
      data-lectura=""
      className="esquina-continua rounded-[12px] bg-relleno px-3.5 py-2.5 text-subencabezado text-texto"
    >
      <span className="font-semibold tabular-nums">
        {serie.corto} {v} {serie.unidad}
      </span>
      {" · "}
      {fechaToma(p.tomadoEn, p.conHora, h.zona)}
      {serie.clave ? (
        <>
          {" · "}
          <span
            data-lectura-nivel={nivel}
            className={nivel === "normal" ? "text-texto-secundario" : TEXTO_NIVEL[nivel]}
          >
            {FLECHA_ESTADO[e]}
            {textoEstado(serie.clave, p.valor, cfg).toLowerCase()}
          </span>{" "}
          <span className="text-texto-secundario">(normal {textoRango(serie.clave, cfg)})</span>
        </>
      ) : null}
      {rebasa.length && serie.clave !== "hb" ? (
        <span className="text-texto-secundario">
          {" · rebasa: "}
          {rebasa.map((c) => c.etiqueta).join(", ")}
        </span>
      ) : null}
      {anterior ? (
        <span className="text-texto-secundario">
          {" · antes "}
          <span className="tabular-nums">{formatoSerie(serie, anterior.valor, cfg)}</span> (
          {fechaToma(anterior.tomadoEn, anterior.conHora, h.zona)})
        </span>
      ) : (
        <span className="text-texto-secundario"> · primera toma</span>
      )}
      {p.otro ? (
        <span className="block text-pie text-texto-secundario" data-capturado-como-otro="">
          Capturado como otro{p.capturado ? `: ${p.capturado}` : ""}
          {p.convertido ? `, convertido a ${serie.unidad}` : ""}
        </span>
      ) : p.convertido ? (
        <span className="block text-pie text-texto-secundario">
          Capturado {p.capturado}, convertido a {serie.unidad}
        </span>
      ) : null}
    </div>
  );
}

function Leyenda({ h, serie }: { h: Historico; serie: Serie }) {
  const item = (icono: ReactNode, texto: string) => (
    <span className="inline-flex items-center gap-1.5">
      <svg width={16} height={12} aria-hidden="true" className="shrink-0">
        {icono}
      </svg>
      {texto}
    </span>
  );
  const hayOtro = serie.puntos.some((m) => m.otro);
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-pie text-texto-secundario">
      {serie.clave
        ? item(
            <rect width={16} height={12} rx={2} fill="var(--color-verde-suave)" />,
            "Rango normal",
          )
        : null}
      {bandaAlerta(serie, h.config)
        ? item(<rect width={16} height={12} rx={2} fill="var(--color-amarillo-suave)" />, "Alerta")
        : null}
      {item(<circle cx={8} cy={6} r={4.5} fill="var(--color-acento-solido)" />, "Dentro")}
      {bandaAlerta(serie, h.config)
        ? item(<path d={rombo(8, 6, 5)} fill="var(--color-amarillo-texto)" />, "En alerta")
        : null}
      {serie.clave
        ? item(<path d={triangulo(8, 6, true, 5)} fill="var(--color-rojo)" />, "Fuera del normal")
        : null}
      {serie.clave && cortesDeParametro(serie.clave, h.config).length
        ? item(
            <line
              x1={0}
              x2={16}
              y1={6}
              y2={6}
              stroke="var(--color-texto-secundario)"
              strokeDasharray="4 3"
              strokeWidth={1.5}
            />,
            "Corte del servicio",
          )
        : null}
      {hayOtro
        ? item(
            <circle
              cx={8}
              cy={6}
              r={4}
              fill="var(--color-superficie)"
              stroke="var(--color-acento-solido)"
              strokeWidth={2}
            />,
            "Capturado como otro",
          )
        : null}
      {h.cirugias.length
        ? item(
            <line
              x1={8}
              x2={8}
              y1={0}
              y2={12}
              stroke="var(--color-texto-terciario)"
              strokeDasharray="1.5 3"
            />,
            "Cirugía",
          )
        : null}
    </div>
  );
}

/** Minigráfica de «Todas de un vistazo»: toca para verla grande. */
function Mini({
  h,
  s,
  marcado,
  alElegir,
}: {
  h: Historico;
  s: Serie;
  marcado: boolean;
  alElegir: (s: Seleccion) => void;
}) {
  const cfg = h.config;
  const ult = s.puntos.at(-1)!;
  const ant = s.puntos.at(-2);
  const e = estadoDe(s, ult.valor, cfg);
  const nivel = nivelDe(s, ult.valor, cfg);
  const t = tendencia(ult.valor, ant?.valor);
  const rango = s.clave ? cfg.rangos[s.clave] : null;
  const alerta = bandaAlerta(s, cfg);
  const [y0, y1] = escalaY(
    s.puntos.map((p) => p.valor),
    rango,
    [],
  );
  const [x0, x1] = dominioDe("estancia", h, new Date(Date.parse(ult.tomadoEn)));
  const W = 140;
  const A = 36;
  const X = (x: number) => 2 + ((x - x0) / (x1 - x0 || 1)) * (W - 4);
  const Y = (v: number) => 3 + (1 - (v - y0) / (y1 - y0 || 1)) * (A - 6);
  return (
    <button
      type="button"
      data-mini={s.id}
      onClick={() => {
        alElegir(s.id);
        document.querySelector("[data-historico-labs]")?.scrollIntoView({ block: "start" });
      }}
      aria-label={`${s.nombre} ${formatoSerie(s, ult.valor, cfg)} ${s.unidad}${nivel === "alerta" ? ", en alerta" : e ? `, ${e > 0 ? "arriba" : "abajo"} del normal` : ""}. Ver su gráfica`}
      className={clases(
        "boton-resorte esquina-continua flex min-w-0 flex-col gap-1 rounded-[12px] bg-superficie p-2.5 text-left",
        marcado && "shadow-[inset_0_0_0_2px_var(--color-acento-solido)]",
      )}
    >
      <span className="truncate text-pie text-texto-secundario">
        {s.clave ? s.nombre : s.nombre}
      </span>
      <span
        className={clases("text-cuerpo font-semibold tabular-nums", TEXTO_NIVEL[nivel])}
        data-mini-nivel={nivel}
      >
        {FLECHA_ESTADO[e]}
        {formatoSerie(s, ult.valor, cfg)}
        {t ? (
          <span className="ml-1 text-pie font-normal text-texto-terciario">
            {FLECHA_TENDENCIA[t]}
          </span>
        ) : null}
      </span>
      <svg
        viewBox={`0 0 ${W} ${A}`}
        preserveAspectRatio="none"
        className="h-9 w-full"
        aria-hidden="true"
      >
        {alerta ? (
          <rect
            x={0}
            width={W}
            y={Y(Math.min(alerta.hasta, y1))}
            height={Math.max(0, Y(Math.max(alerta.desde, y0)) - Y(Math.min(alerta.hasta, y1)))}
            fill="var(--color-amarillo-suave)"
          />
        ) : null}
        {rango && (rango.min !== null || rango.max !== null) ? (
          <rect
            x={0}
            width={W}
            y={Y(Math.min(rango.max ?? y1, y1))}
            height={Math.max(
              0,
              Y(Math.max(rango.min ?? y0, y0)) - Y(Math.min(rango.max ?? y1, y1)),
            )}
            fill="var(--color-verde-suave)"
          />
        ) : null}
        <polyline
          points={s.puntos.map((p) => `${X(Date.parse(p.tomadoEn))},${Y(p.valor)}`).join(" ")}
          fill="none"
          stroke="var(--color-acento-solido)"
          strokeWidth={1.75}
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
        />
        {/* El último valor, como punto (con una sola toma es lo único que se ve). Una línea de
            largo cero con remate redondo: no se deforma con preserveAspectRatio="none". */}
        <line
          x1={X(Date.parse(ult.tomadoEn))}
          x2={X(Date.parse(ult.tomadoEn))}
          y1={Y(ult.valor)}
          y2={Y(ult.valor)}
          stroke={COLOR_NIVEL[nivel]}
          strokeWidth={6}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </button>
  );
}

// ── Tabla ──────────────────────────────────────────────────────────────────────
function VistaTabla({ h, alImprimir }: { h: Historico; alImprimir: () => void }) {
  const cfg = h.config;
  const tomas = [...h.tomas].reverse();
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p className="px-1 text-pie text-texto-secundario">
        Lo más reciente a la izquierda; desliza para ver tomas anteriores. ↑ ↓ en rojo: fuera del
        rango normal; en ámbar, glucosa en alerta. ▴ ▾ en gris: sube o baja respecto a la toma
        anterior.
      </p>
      <div
        className="esquina-continua max-h-[60dvh] overflow-auto rounded-[14px] bg-superficie"
        data-tabla-labs=""
        tabIndex={0}
        aria-label="Tabla de laboratorios"
      >
        <table className="min-w-full border-separate border-spacing-0 text-subencabezado">
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky top-0 left-0 z-20 min-w-36 border-b border-separador bg-superficie px-3 py-2 text-left align-bottom font-semibold text-texto-secundario"
              >
                Laboratorio
                <span className="block text-leyenda font-normal">rango normal</span>
              </th>
              {tomas.map((t) => (
                <th
                  key={t.id}
                  scope="col"
                  data-columna-toma={t.id}
                  className="sticky top-0 z-10 min-w-20 border-b border-separador bg-superficie px-3 py-2 text-right align-bottom font-semibold whitespace-nowrap text-texto"
                >
                  {diaCorto(t.tomadoEn, h.zona)}
                  <span className="block text-leyenda font-normal text-texto-secundario">
                    {t.conHora ? fechaToma(t.tomadoEn, true, h.zona).split(" ").pop() : " "}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {h.filas.map((f) => (
              <tr key={f.id} data-fila={f.id}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-b border-separador bg-superficie px-3 py-2 text-left align-top font-semibold text-texto"
                >
                  {f.nombre}
                  {f.unidad ? (
                    <span className="ml-1 text-leyenda font-normal text-texto-secundario">
                      {f.unidad}
                    </span>
                  ) : null}
                  <span className="block text-leyenda font-normal text-texto-secundario">
                    {f.rango ?? "sin rango"}
                  </span>
                </th>
                {tomas.map((t) => {
                  const cs = f.celdas[t.id] ?? [];
                  const td = tendenciaEnFila(f, h.tomas, t.id);
                  const primera = cs.findIndex((c) => !c.anulado);
                  return (
                    <td
                      key={t.id}
                      data-celda={`${f.id}|${t.id}`}
                      className="border-b border-separador px-3 py-2 text-right align-top whitespace-nowrap tabular-nums"
                    >
                      {cs.length === 0 ? (
                        <span className="text-texto-cuaternario">—</span>
                      ) : (
                        cs.map((c, i) => {
                          const e =
                            f.clave && c.valor !== null ? estadoValor(f.clave, c.valor, cfg) : 0;
                          const nivel: Nivel =
                            f.clave && c.valor !== null
                              ? nivelValor(f.clave, c.valor, cfg)
                              : "normal";
                          if (c.anulado)
                            return (
                              <span
                                key={i}
                                data-anulado=""
                                title={c.motivo ? `Anulado: ${c.motivo}` : "Anulado"}
                                className="block text-pie text-texto-terciario"
                              >
                                <s>{c.texto}</s> anulado
                              </span>
                            );
                          return (
                            <span key={i} className="block">
                              {c.corregido || c.convertido ? (
                                <span
                                  data-corregido={c.corregido ? "" : undefined}
                                  className="block text-leyenda text-texto-secundario"
                                >
                                  {[
                                    c.corregido ? "corregido" : null,
                                    c.convertido ? "convertido" : null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              ) : null}
                              <span
                                data-fuera={e !== 0 ? (e > 0 ? "arriba" : "abajo") : undefined}
                                data-nivel={nivel !== "normal" ? nivel : undefined}
                                className={TEXTO_NIVEL[nivel]}
                              >
                                {FLECHA_ESTADO[e]}
                                {c.texto}
                              </span>
                              {i === primera && td ? (
                                <span
                                  className="ml-1 text-leyenda text-texto-terciario"
                                  aria-label={td}
                                >
                                  {FLECHA_TENDENCIA[td]}
                                </span>
                              ) : null}
                            </span>
                          );
                        })
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Boton variante="gris" onClick={alImprimir} data-imprimir-historico="" className="self-start">
        <Icono nombre="imprimir" tamano={16} grosor={2.1} />
        Imprimir o PDF
      </Boton>
    </div>
  );
}
