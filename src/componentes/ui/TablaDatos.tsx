"use client";

import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { useArrastreColumnas } from "./arrastre-columnas";
import { clases } from "./clases";
import { Icono } from "./Icono";
import { ordenarFilas, siguienteOrden, type Orden, type ValorOrdenable } from "./tabla-orden";

export interface ColumnaDatos<T> {
  clave: string;
  titulo: string;
  /** Ancho en px (las columnas fijas lo necesitan para calcular su posición). */
  ancho: number;
  /** Valor para ordenar, mostrar (si no hay `celda`) y copiar (si no hay `texto`). */
  valor?: (fila: T) => ValorOrdenable;
  celda?: (fila: T) => ReactNode;
  /** Texto que se copia de esta celda. */
  texto?: (fila: T) => string;
  alinear?: "inicio" | "centro" | "fin";
  /**
   * Fija a la izquierda al desplazar a los lados (deben ir al principio del
   * arreglo). Se dibujan antes de la casilla de selección, pegadas al borde
   * izquierdo; la casilla y el resto se desplazan. Nunca se oculta.
   */
  fija?: boolean;
  /** Botón de copiar dentro de la celda (nombre, NSS). */
  copiable?: boolean;
  /** Por omisión true salvo en columnas fijas. */
  ocultable?: boolean;
  /** Números alineados (tabular-nums). */
  numerica?: boolean;
  /** Texto atenuado (diagnóstico, médico). */
  secundaria?: boolean;
  /**
   * El contenido se parte en varias líneas dentro del ancho de la columna (sin recortar con «…»
   * ni ensanchar la columna): la fila crece lo que haga falta (diagnóstico, pendientes).
   */
  envolver?: boolean;
  /**
   * Se puede mover arrastrando su encabezado (o con ← → desde él) cuando la tabla recibe
   * `alMoverColumna`. Las movibles deben ir juntas, después de las que no se mueven.
   */
  movible?: boolean;
}

export interface PropsTablaDatos<T> {
  /** Nombre accesible de la tabla. */
  titulo: string;
  columnas: ColumnaDatos<T>[];
  filas: readonly T[];
  claveFila: (fila: T) => string;
  /** Claves de columnas ocultas (las fijas se ignoran). */
  ocultas?: readonly string[];
  /** compacta: filas de 34 px · comoda: 40 px. Texto de 13 px en ambas. */
  densidad?: "compacta" | "comoda";
  /** Selección múltiple (controlada). */
  seleccion: ReadonlySet<string>;
  alCambiarSeleccion: (seleccion: Set<string>) => void;
  /** Fila abierta en el inspector. */
  activa?: string | null;
  alActivar?: (fila: T) => void;
  /** Texto de "Copiar datos" de una fila (campos separados por tabulador). */
  textoFila: (fila: T) => string;
  /** Encabezados de la copia de varias filas (separados por tabulador). */
  encabezadoCopia?: string;
  /** Aviso tras copiar ("Copiado: …"). */
  alCopiar?: (mensaje: string) => void;
  /** Etiqueta de fila para lectores de pantalla (p. ej. "Paciente Prueba 07, cama 07"). */
  etiquetaFila?: (fila: T) => string;
  ordenInicial?: Orden | null;
  /**
   * Alto máximo del área con scroll (el encabezado de vidrio queda fijo). "none": la tabla crece
   * con sus filas y NO tiene scroll vertical propio (solo el de la página); si no cabe a lo ancho,
   * se desplaza solo en horizontal sin capturar la rueda vertical (varias tablas seguidas, como los
   * residentes por guardia).
   */
  altoMaximo?: string;
  vacio?: ReactNode;
  /**
   * Reordenar columnas (solo quien puede: sin esto los encabezados no se arrastran). `destino`
   * es el índice nuevo entre las columnas `movible` visibles.
   */
  alMoverColumna?: (clave: string, destino: number) => void;
  /**
   * Orden controlado (quien lo guarda, p. ej. «Mi vista»). Sin `alCambiarOrden`, la tabla lleva
   * su propio orden desde `ordenInicial`.
   */
  orden?: Orden | null;
  alCambiarOrden?: (orden: Orden | null) => void;
  /** Columnas colapsadas: franja angosta con su inicial (doble clic o doble toque la alterna). */
  colapsadas?: readonly string[];
  /** Doble clic o doble toque en el encabezado: colapsa o expande. Sin esto no se colapsa. */
  alAlternarColapso?: (clave: string) => void;
  /** Control extra al final del encabezado de cada columna (p. ej. el menú de filtro). */
  accionEncabezado?: (columna: ColumnaDatos<T>) => ReactNode;
}

/** Ancho de una columna colapsada (la inicial y nada más). */
export const ANCHO_COLAPSADA = 30;
/** Dos clics (o toques) en el mismo encabezado dentro de esto: doble. */
const DOBLE_MS = 380;

const ANCHO_CASILLA = 36;
const SIN_COLAPSADAS: readonly string[] = [];
const ANCHO_ACCION = 40;

export async function copiarTexto(texto: string) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = texto;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

/** Ancho fijo del contenido que se envuelve: así la columna no crece con el texto largo. */
function anchoEnvuelto<T>(c: ColumnaDatos<T>) {
  return c.envolver ? { width: c.ancho - 20 } : undefined;
}

function textoValor(v: ValorOrdenable): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toLocaleDateString("es-MX");
  if (typeof v === "boolean") return v ? "Sí" : "No";
  return String(v);
}

/**
 * Tabla de datos densa de escritorio (estilo macOS / herramientas para
 * programadores): filas de 34 px y texto de 13 px, encabezado de vidrio fijo,
 * columnas fijas a la izquierda, selección de filas (clic en la casilla,
 * ⇧ clic para rango, ⌘/Ctrl clic para sumar), texto seleccionable, botón de
 * copiar en las celdas copiables, "Copiar datos" por fila y ⌘C para copiar la
 * selección separada por tabuladores (lista para una hoja de cálculo).
 * Teclado: ↑ ↓ mueven la fila activa, Enter la abre, Espacio la selecciona,
 * ⌘A selecciona todo y Escape limpia la selección.
 */
export function TablaDatos<T>({
  titulo,
  columnas,
  filas,
  claveFila,
  ocultas = [],
  densidad = "compacta",
  seleccion,
  alCambiarSeleccion,
  activa = null,
  alActivar,
  textoFila,
  encabezadoCopia,
  alCopiar,
  etiquetaFila,
  ordenInicial = null,
  altoMaximo = "calc(100dvh - 9rem)",
  vacio,
  alMoverColumna,
  orden: ordenControlado,
  alCambiarOrden,
  colapsadas = SIN_COLAPSADAS,
  alAlternarColapso,
  accionEncabezado,
}: PropsTablaDatos<T>) {
  const [ordenPropio, setOrdenPropio] = useState<Orden | null>(ordenInicial);
  const sinAltoMaximo = altoMaximo === "none";
  const controlado = alCambiarOrden !== undefined;
  const orden = controlado ? (ordenControlado ?? null) : ordenPropio;
  const setOrden = (o: Orden | null) => (controlado ? alCambiarOrden(o) : setOrdenPropio(o));
  /** Último clic en un encabezado: dos seguidos en el mismo = doble (colapsar o expandir). */
  const ultimoClic = useRef<{ clave: string; t: number; orden: Orden | null } | null>(null);
  const colapsada = (c: ColumnaDatos<T>) => !!alAlternarColapso && colapsadas.includes(c.clave);
  const ancho = (c: ColumnaDatos<T>) => (colapsada(c) ? ANCHO_COLAPSADA : c.ancho);
  const contenedor = useRef<HTMLDivElement>(null);
  const tabla = useRef<HTMLTableElement>(null);
  const [anuncio, setAnuncio] = useState("");
  const idAyudaMover = useId();
  /** Encabezado que recupera el foco tras moverlo con el teclado (React lo cambia de lugar). */
  const enfocar = useRef<string | null>(null);
  const ancla = useRef<string | null>(null);
  /** Dónde se presionó la fila (para distinguir un clic de arrastrar para seleccionar texto). */
  const presion = useRef<{ x: number; y: number } | null>(null);
  const cuerpo = useRef<HTMLTableSectionElement>(null);

  const visibles = useMemo(
    () => columnas.filter((c) => c.fija || c.ocultable === false || !ocultas.includes(c.clave)),
    [columnas, ocultas],
  );
  // Las fijas (prefijo del arreglo) van antes de la casilla, desde el borde izquierdo.
  const { fijas, libres, izquierdas } = useMemo(() => {
    const m = new Map<string, number>();
    let x = 0;
    let n = 0;
    for (const c of visibles) {
      if (!c.fija) break;
      m.set(c.clave, x);
      x += colapsadas.includes(c.clave) && alAlternarColapso ? ANCHO_COLAPSADA : c.ancho;
      n++;
    }
    return { fijas: visibles.slice(0, n), libres: visibles.slice(n), izquierdas: m };
  }, [visibles, colapsadas, alAlternarColapso]);
  const ultimaFija = fijas.at(-1)?.clave;
  const movibles = useMemo(
    () => (alMoverColumna ? libres.filter((c) => c.movible).map((c) => c.clave) : []),
    [alMoverColumna, libres],
  );
  const { alPresionar, suprimirClic, asentar } = useArrastreColumnas({
    tabla,
    contenedor,
    movibles,
    alSoltar: (clave, destino) => {
      alMoverColumna?.(clave, destino);
      anunciarPosicion(clave, destino);
    },
  });
  const firmaColumnas = visibles.map((c) => c.clave).join("|");
  useLayoutEffect(() => {
    asentar();
    const clave = enfocar.current;
    if (!clave) return;
    enfocar.current = null;
    tabla.current
      ?.querySelector<HTMLElement>(`thead th[data-columna="${CSS.escape(clave)}"] button`)
      ?.focus({ preventScroll: true });
  }, [firmaColumnas, asentar]);

  function anunciarPosicion(clave: string, destino: number) {
    const c = columnas.find((x) => x.clave === clave);
    if (c) setAnuncio(`${c.titulo}: columna ${destino + 1} de ${movibles.length}.`);
  }

  function moverConTeclado(e: KeyboardEvent<HTMLElement>, clave: string) {
    if (!alMoverColumna || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const i = movibles.indexOf(clave);
    if (i < 0) return;
    e.preventDefault();
    e.stopPropagation();
    const j = Math.max(0, Math.min(movibles.length - 1, i + (e.key === "ArrowLeft" ? -1 : 1)));
    if (j === i) return;
    enfocar.current = clave;
    alMoverColumna(clave, j);
    anunciarPosicion(clave, j);
  }

  const ordenadas = useMemo(() => {
    if (!orden) return filas;
    const col = columnas.find((c) => c.clave === orden.clave);
    return col?.valor ? ordenarFilas(filas, col.valor, orden.direccion) : filas;
  }, [filas, orden, columnas]);
  const claves = useMemo(() => ordenadas.map(claveFila), [ordenadas, claveFila]);

  const todas = claves.length > 0 && claves.every((k) => seleccion.has(k));
  const algunas = !todas && claves.some((k) => seleccion.has(k));

  function alternar(clave: string, rango: boolean, sumar: boolean) {
    const nueva = new Set(sumar || rango ? seleccion : seleccion);
    if (rango && ancla.current && claves.includes(ancla.current)) {
      const a = claves.indexOf(ancla.current);
      const b = claves.indexOf(clave);
      const [i, j] = a < b ? [a, b] : [b, a];
      for (let k = i; k <= j; k++) nueva.add(claves[k]);
    } else if (nueva.has(clave)) nueva.delete(clave);
    else nueva.add(clave);
    ancla.current = clave;
    alCambiarSeleccion(nueva);
  }

  async function copiarFilas(lista: readonly T[], mensaje: string) {
    const texto = [encabezadoCopia, ...lista.map(textoFila)].filter(Boolean).join("\n");
    if (await copiarTexto(texto)) alCopiar?.(mensaje);
  }

  function copiarSeleccion() {
    const lista = ordenadas.filter((f) => seleccion.has(claveFila(f)));
    if (lista.length === 0) return false;
    void copiarFilas(
      lista,
      lista.length === 1
        ? "Copiada 1 fila (separada por tabuladores)"
        : `Copiadas ${lista.length} filas (separadas por tabuladores)`,
    );
    return true;
  }

  function enfocarFila(clave: string) {
    cuerpo.current
      ?.querySelector<HTMLTableRowElement>(`tr[data-clave="${CSS.escape(clave)}"]`)
      ?.focus({ preventScroll: false });
  }

  function alTeclear(e: KeyboardEvent<HTMLDivElement>) {
    const objetivo = e.target as HTMLElement;
    if (objetivo.closest("input, textarea, select, [contenteditable='true']")) return;
    const mando = e.metaKey || e.ctrlKey;
    const fila = objetivo.closest<HTMLTableRowElement>("tr[data-clave]");
    const clave = fila?.dataset.clave ?? activa ?? null;
    const i = clave ? claves.indexOf(clave) : -1;
    if (mando && e.key.toLowerCase() === "a") {
      e.preventDefault();
      alCambiarSeleccion(new Set(claves));
    } else if (mando && e.key.toLowerCase() === "c") {
      // Si hay texto seleccionado, se copia el texto (comportamiento normal).
      if (!window.getSelection()?.isCollapsed) return;
      if (copiarSeleccion()) e.preventDefault();
      else if (clave) {
        e.preventDefault();
        const f = ordenadas[i];
        if (f) void copiarFilas([f], "Copiados los datos de la fila");
      }
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const j = Math.max(0, Math.min(claves.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
      const k = claves[i < 0 ? 0 : j];
      if (!k) return;
      if (e.shiftKey) alternar(k, true, true);
      enfocarFila(k);
      if (activa !== null) {
        const f = ordenadas[claves.indexOf(k)];
        if (f) alActivar?.(f);
      }
    } else if (e.key === " " && clave && fila) {
      e.preventDefault();
      alternar(clave, e.shiftKey, true);
    } else if (e.key === "Enter" && clave && fila) {
      e.preventDefault();
      const f = ordenadas[i];
      if (f) alActivar?.(f);
    } else if (e.key === "Escape" && seleccion.size > 0) {
      e.preventDefault();
      alCambiarSeleccion(new Set());
    }
  }

  function alClicFila(e: MouseEvent<HTMLTableRowElement>, f: T, clave: string) {
    const objetivo = e.target as HTMLElement;
    if (objetivo.closest("button, a, input, label")) return;
    // Arrastrar para seleccionar texto no abre nada. Solo cuenta si ESTE clic arrastró: una
    // selección que quedó de antes (doble clic en un nombre, texto de la ficha) no puede dejar
    // las filas sin abrir.
    const p0 = presion.current;
    presion.current = null;
    const arrastro = !p0 || Math.hypot(e.clientX - p0.x, e.clientY - p0.y) > 4;
    if (arrastro && !window.getSelection()?.isCollapsed) return;
    if (e.shiftKey) {
      e.preventDefault();
      alternar(clave, true, true);
      return;
    }
    if (e.metaKey || e.ctrlKey) {
      alternar(clave, false, true);
      return;
    }
    ancla.current = clave;
    alActivar?.(f);
  }

  const altoFila = densidad === "compacta" ? "h-[2.125rem]" : "h-10";
  const estiloFija = (c: ColumnaDatos<T>) =>
    izquierdas.has(c.clave)
      ? { left: izquierdas.get(c.clave), position: "sticky" as const }
      : undefined;
  const alineacion = (c: ColumnaDatos<T>) =>
    c.alinear === "fin" ? "text-right" : c.alinear === "centro" ? "text-center" : "text-left";

  /**
   * Clic en un encabezado. Dos seguidos en el mismo (doble clic con ratón o doble toque) colapsan
   * o expanden la columna y devuelven el orden que tenía antes del primero (el primero ya había
   * ordenado). Uno solo ordena, como siempre; en una colapsada, uno solo no hace nada.
   */
  function clicEncabezado(c: ColumnaDatos<T>, ordenable: boolean, ahora: number) {
    const previo = ultimoClic.current;
    if (alAlternarColapso && previo && previo.clave === c.clave && ahora - previo.t < DOBLE_MS) {
      ultimoClic.current = null;
      if (ordenable && !colapsada(c)) setOrden(previo.orden);
      alAlternarColapso(c.clave);
      return;
    }
    ultimoClic.current = { clave: c.clave, t: ahora, orden };
    if (suprimirClic() || colapsada(c) || !ordenable) return;
    setOrden(siguienteOrden(orden, c.clave));
  }

  function encabezado(c: ColumnaDatos<T>) {
    const ordenable = !!c.valor;
    const actual = orden?.clave === c.clave ? orden.direccion : null;
    const mueve = movibles.includes(c.clave);
    const angosta = colapsada(c);
    const extra = angosta ? null : accionEncabezado?.(c);
    return (
      <th
        key={c.clave}
        scope="col"
        data-columna={c.clave}
        data-movible={mueve || undefined}
        data-colapsada={angosta || undefined}
        aria-sort={actual === "asc" ? "ascending" : actual === "desc" ? "descending" : undefined}
        style={estiloFija(c)}
        onPointerDown={mueve && !angosta ? (e) => alPresionar(e, c.clave) : undefined}
        className={clases(
          "encabezado-vidrio top-0 border-b border-separador text-leyenda font-semibold whitespace-nowrap text-texto-secundario",
          angosta ? "px-0 text-center" : "px-2.5",
          alAlternarColapso && "touch-manipulation",
          izquierdas.has(c.clave) ? "z-30" : "z-20",
          c.clave === ultimaFija && "sombra-columna-fija",
          mueve && "encabezado-movible select-none",
          !angosta && alineacion(c),
        )}
      >
        {angosta ? (
          <button
            type="button"
            aria-label={`${c.titulo}: columna colapsada. Doble clic o doble toque para expandirla`}
            title={`${c.titulo} · doble clic para expandir`}
            onClick={(e) => clicEncabezado(c, ordenable, e.timeStamp)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                alAlternarColapso?.(c.clave);
              }
            }}
            className="inline-flex h-7 w-full items-center justify-center rounded-[5px] text-texto hover:bg-relleno"
          >
            {c.titulo.trim().charAt(0) || "·"}
          </button>
        ) : (
          <span
            className={clases(
              "inline-flex items-center gap-0.5",
              c.alinear === "fin" && "flex-row-reverse",
            )}
          >
            {ordenable ? (
              <button
                type="button"
                aria-describedby={mueve ? idAyudaMover : undefined}
                onKeyDown={mueve ? (e) => moverConTeclado(e, c.clave) : undefined}
                onClick={(e) => clicEncabezado(c, true, e.timeStamp)}
                title={alAlternarColapso ? "Doble clic para colapsar" : undefined}
                className={clases(
                  "inline-flex items-center gap-1 rounded-[5px] py-0.5 hover:text-texto",
                  c.alinear === "fin" && "flex-row-reverse",
                  actual && "text-texto",
                )}
              >
                {c.titulo}
                <Icono
                  nombre={
                    actual === "desc"
                      ? "chevron-abajo"
                      : actual === "asc"
                        ? "chevron-arriba"
                        : "ordenar"
                  }
                  tamano={11}
                  grosor={2.4}
                  className={actual ? "" : "opacity-40"}
                />
              </button>
            ) : mueve || alAlternarColapso ? (
              <span
                tabIndex={0}
                role="button"
                aria-describedby={mueve ? idAyudaMover : undefined}
                onKeyDown={mueve ? (e) => moverConTeclado(e, c.clave) : undefined}
                onClick={(e) => clicEncabezado(c, false, e.timeStamp)}
                className="rounded-[5px] py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-foco"
              >
                {c.titulo}
              </span>
            ) : (
              c.titulo
            )}
            {extra}
          </span>
        )}
      </th>
    );
  }

  function celda(c: ColumnaDatos<T>, f: T) {
    if (colapsada(c)) {
      return (
        <td
          key={c.clave}
          data-columna={c.clave}
          data-colapsada=""
          style={estiloFija(c)}
          className={clases(
            "border-b border-separador bg-relleno-suave/40",
            altoFila,
            izquierdas.has(c.clave) && "z-10",
            c.clave === ultimaFija && "sombra-columna-fija",
          )}
        />
      );
    }
    const contenido = c.celda ? c.celda(f) : textoValor(c.valor?.(f));
    const copia = c.copiable ? (c.texto?.(f) ?? textoValor(c.valor?.(f))) : "";
    return (
      <td
        key={c.clave}
        data-columna={c.clave}
        style={estiloFija(c)}
        className={clases(
          "border-b border-separador px-2.5 whitespace-nowrap select-text",
          altoFila,
          izquierdas.has(c.clave) && "z-10",
          c.clave === ultimaFija && "sombra-columna-fija",
          alineacion(c),
          c.numerica && "tabular-nums",
          c.secundaria && "text-texto-secundario",
        )}
      >
        {c.copiable ? (
          <span
            className={clases("flex items-center gap-1.5", c.envolver && "py-1")}
            style={anchoEnvuelto(c)}
          >
            <span
              className={
                c.envolver ? "min-w-0 flex-1 break-words whitespace-normal" : "min-w-0 truncate"
              }
            >
              {contenido}
            </span>
            <button
              type="button"
              aria-label={`Copiar ${c.titulo.toLowerCase()}: ${copia}`}
              title={`Copiar ${c.titulo.toLowerCase()}`}
              onClick={async () => {
                if (await copiarTexto(copia)) alCopiar?.(`Copiado: ${copia}`);
              }}
              className="boton-copiar relative inline-flex size-5 shrink-0 items-center justify-center rounded-[5px] text-texto-secundario after:absolute after:-inset-2 after:content-[''] hover:bg-relleno hover:text-acento focus-visible:opacity-100"
            >
              <Icono nombre="copiar" tamano={12} grosor={2.2} />
            </button>
          </span>
        ) : c.envolver ? (
          <div className="py-1 break-words whitespace-normal" style={anchoEnvuelto(c)}>
            {contenido}
          </div>
        ) : (
          contenido
        )}
      </td>
    );
  }

  return (
    <div
      ref={contenedor}
      role="region"
      aria-label={titulo}
      onKeyDown={alTeclear}
      className={clases(
        "relative isolate rounded-[1rem] bg-superficie shadow-tarjeta [scrollbar-width:thin]",
        // Sin alto máximo: nada de scroll vertical interno. Un píxel de sobra (bordes de la última
        // fila) bastaba para que cada tabla atrapara la rueda del ratón y, con overscroll-contain,
        // la página no se moviera (punto 31 del 2-dic).
        sinAltoMaximo
          ? "overflow-x-auto overflow-y-hidden overscroll-x-contain"
          : "overflow-auto overscroll-contain",
      )}
      style={sinAltoMaximo ? undefined : { maxHeight: altoMaximo }}
    >
      {movibles.length > 0 ? (
        <>
          <span id={idAyudaMover} className="sr-only">
            Arrastra el encabezado o usa las flechas izquierda y derecha para mover la columna. El
            orden es del servicio.
          </span>
          <span aria-live="polite" className="sr-only">
            {anuncio}
          </span>
        </>
      ) : null}
      <table
        ref={tabla}
        aria-multiselectable="true"
        className="w-max min-w-full border-separate border-spacing-0 text-pie text-texto"
      >
        <caption className="sr-only">{titulo}</caption>
        <colgroup>
          {fijas.map((c) => (
            <col key={c.clave} style={{ width: ancho(c) }} />
          ))}
          <col style={{ width: ANCHO_CASILLA }} />
          {libres.map((c) => (
            <col key={c.clave} style={{ width: ancho(c) }} />
          ))}
          <col style={{ width: ANCHO_ACCION }} />
        </colgroup>
        <thead>
          <tr className="h-8">
            {fijas.map(encabezado)}
            <th scope="col" className="encabezado-vidrio top-0 z-20 border-b border-separador pl-3">
              <input
                type="checkbox"
                aria-label={todas ? "Quitar la selección" : "Seleccionar todas las filas"}
                checked={todas}
                ref={(el) => {
                  if (el) el.indeterminate = algunas;
                }}
                onChange={() => alCambiarSeleccion(todas ? new Set() : new Set(claves))}
                className="casilla-densa"
              />
            </th>
            {libres.map(encabezado)}
            <th scope="col" className="encabezado-vidrio top-0 z-20 border-b border-separador">
              <span className="sr-only">Copiar</span>
            </th>
          </tr>
        </thead>
        <tbody ref={cuerpo}>
          {ordenadas.length === 0 ? (
            <tr>
              <td colSpan={visibles.length + 2} className="p-6">
                {vacio}
              </td>
            </tr>
          ) : (
            ordenadas.map((f) => {
              const clave = claveFila(f);
              const sel = seleccion.has(clave);
              const act = activa === clave;
              return (
                <tr
                  key={clave}
                  data-clave={clave}
                  data-sel={sel || undefined}
                  data-activa={act || undefined}
                  aria-selected={sel}
                  aria-label={etiquetaFila?.(f)}
                  tabIndex={act || (activa === null && clave === claves[0]) ? 0 : -1}
                  onPointerDown={(e) => (presion.current = { x: e.clientX, y: e.clientY })}
                  onClick={(e) => alClicFila(e, f, clave)}
                  className="fila-datos group outline-none"
                >
                  {fijas.map((c) => celda(c, f))}
                  <td className={clases("border-b border-separador pl-3", altoFila)}>
                    <input
                      type="checkbox"
                      aria-label={`Seleccionar ${etiquetaFila?.(f) ?? "fila"}`}
                      checked={sel}
                      onClick={(e) => {
                        e.stopPropagation();
                        alternar(clave, e.shiftKey, true);
                      }}
                      onChange={() => {}}
                      className="casilla-densa"
                    />
                  </td>
                  {libres.map((c) => celda(c, f))}
                  <td className={clases("border-b border-separador pr-1.5 text-right", altoFila)}>
                    <button
                      type="button"
                      aria-label={`Copiar datos de ${etiquetaFila?.(f) ?? "la fila"}`}
                      title="Copiar datos (nombre, NSS, agregado, edad, género, cama, diagnóstico)"
                      onClick={() => void copiarFilas([f], "Copiados los datos de la fila")}
                      className="boton-copiar relative inline-flex size-6 items-center justify-center rounded-[6px] text-texto-secundario after:absolute after:-inset-1.5 after:content-[''] hover:bg-relleno hover:text-acento focus-visible:opacity-100"
                    >
                      <Icono nombre="copiar" tamano={14} grosor={2.1} />
                    </button>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
