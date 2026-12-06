"use client";

/**
 * Las piezas de «Agregar pendiente» en su diseño de lista de ajustes (z1, opción A que eligió
 * Ángel el 5 dic; docs/especificacion/agregar-pendiente.md): cada decisión es un renglón con su
 * valor a la derecha, como en Ajustes del iPad. Al tocar un renglón se abre en el sitio su lista;
 * solo uno abierto a la vez (`useRenglonAbierto`). Los interruptores van en su renglón.
 */
import {
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes,
} from "react";
import { clases, Icono, Interruptor, type PropsInterruptor } from "@/componentes/ui";

/**
 * Qué renglón está abierto (uno a la vez). Cada apertura del diálogo empieza con todos cerrados, o
 * con `inicial` abierto cuando la hoja existe para elegir eso (m3: «Para» en «Asignar», «Cada
 * cuánto» en «Cambiar serie»): así elegir sigue siendo de un toque, como con las pastillas.
 */
export function useRenglonAbierto(abierto: boolean, inicial: string | null = null) {
  const [renglon, setRenglon] = useState<string | null>(abierto ? inicial : null);
  const [abiertoAntes, setAbiertoAntes] = useState(abierto);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) setRenglon(inicial);
  }
  return {
    abierto: renglon,
    alternar: (k: string) => setRenglon((r) => (r === k ? null : k)),
    /** Abre ese renglón (n1: «Tipo» se abre solo al escribir la primera letra). */
    abrir: (k: string) => setRenglon(k),
    cerrar: () => setRenglon(null),
  };
}
export type RenglonAbierto = ReturnType<typeof useRenglonAbierto>;

/** El grupo de renglones: una tarjeta con separadores, como una Lista agrupada. */
export function GrupoAjustes({
  children,
  className,
  ...datos
}: {
  children: ReactNode;
  className?: string;
  [k: `data-${string}`]: string | undefined;
}) {
  return (
    <div
      {...datos}
      className={clases(
        "esquina-continua flex min-w-0 flex-col divide-y divide-separador overflow-hidden rounded-grupo bg-superficie",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Renglón que se abre en el sitio: etiqueta a la izquierda, su valor y el chevron a la derecha. */
export function RenglonElegir({
  clave,
  etiqueta,
  valor,
  resaltado,
  renglones,
  deshabilitado,
  children,
}: {
  clave: string;
  etiqueta: string;
  valor: ReactNode;
  /** El valor en acento (algo elegido distinto de lo de siempre). */
  resaltado?: boolean;
  renglones: RenglonAbierto;
  deshabilitado?: boolean;
  /** Lo que se ve al abrirlo (la lista de opciones). */
  children: ReactNode;
}) {
  const id = useId();
  const abierto = renglones.abierto === clave;
  return (
    <div className="flex min-w-0 flex-col" data-renglon={clave}>
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls={id}
        disabled={deshabilitado}
        onClick={() => renglones.alternar(clave)}
        className={clases(
          "flex min-h-12 w-full min-w-0 items-center justify-between gap-3 px-4 py-2 text-left",
          "active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60",
          "focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco",
          "disabled:opacity-50",
        )}
      >
        <span className="shrink-0 text-cuerpo text-texto">{etiqueta}</span>
        <span
          className={clases(
            "flex min-w-0 items-center gap-1.5 text-cuerpo",
            resaltado ? "text-acento" : "text-texto-secundario",
          )}
          data-valor=""
        >
          <span className="truncate">{valor}</span>
          <Icono
            nombre="chevron-derecha"
            tamano={15}
            grosor={2.6}
            className={clases(
              "shrink-0 text-texto-cuaternario transition-transform duration-(--duracion-rapida) ease-out",
              abierto && "rotate-90",
            )}
          />
        </span>
      </button>
      {abierto ? (
        <div id={id} className="animate-aparecer border-t border-separador">
          {children}
        </div>
      ) : null}
    </div>
  );
}

export interface OpcionAjuste {
  valor: string;
  titulo: ReactNode;
  /** Línea gris debajo (la ayuda de la categoría). */
  detalle?: ReactNode;
  /** Marca a la derecha del título («de guardia»). */
  marca?: string;
  /** Sangría extra: una opción dentro de otra. */
  dentro?: boolean;
  /** Mosaico a la izquierda del título (n1: el icono de cada tipo en la lista «Tipo»). */
  icono?: ReactNode;
  /** Se ve pero no se elige (con `marca` diciendo por qué: «Ya hay uno abierto»). */
  apagada?: boolean;
  datos?: Record<`data-${string}`, string>;
  tituloNativo?: string;
}

/** La lista de un renglón abierto: radios de un toque, la elegida con su palomita. */
export function ListaDeOpciones({
  etiqueta,
  opciones,
  elegida,
  alElegir,
  deshabilitado,
  aRas,
  modo = "radio",
  children,
}: {
  etiqueta: string;
  opciones: readonly OpcionAjuste[];
  elegida: string | null;
  alElegir: (valor: string) => void;
  deshabilitado?: boolean;
  /**
   * La lista va sola en su grupo, no bajo un renglón que la abre: sin la sangría de las opciones
   * de un renglón abierto («¿Quedó hecho?», la valoración, «No se pudo»).
   */
  aRas?: boolean;
  /**
   * `radio`: uno de N (lo normal). `boton`: cada opción es una acción de un toque que además se ve
   * marcada (aria-pressed): las frases de «¿Quedó hecho?» y «Apto», que guarda en ese toque.
   */
  modo?: "radio" | "boton";
  /** Algo más al final de la lista («Otros residentes · N», el contador de veces…). */
  children?: ReactNode;
}) {
  const radio = modo === "radio";
  return (
    <div className="flex flex-col divide-y divide-separador">
      <div
        role={radio ? "radiogroup" : "group"}
        aria-label={etiqueta}
        className="flex flex-col divide-y divide-separador"
      >
        {opciones.map((o) => {
          const marcada = o.valor === elegida;
          return (
            <button
              key={o.valor}
              type="button"
              role={radio ? "radio" : undefined}
              aria-checked={radio ? marcada : undefined}
              aria-pressed={radio ? undefined : marcada}
              title={o.tituloNativo}
              disabled={deshabilitado || o.apagada}
              aria-disabled={o.apagada || undefined}
              onClick={() => alElegir(o.valor)}
              {...o.datos}
              className={clases(
                "flex min-h-toque w-full items-center gap-3 py-2 pr-4 text-left",
                o.dentro ? "pl-12" : aRas || o.icono ? "pl-4" : "pl-8",
                "active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60",
                "focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco",
                "disabled:opacity-50",
              )}
            >
              {o.icono ? <span className="flex shrink-0 items-center">{o.icono}</span> : null}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className={clases("text-cuerpo text-texto", marcada && "font-semibold")}>
                    {o.titulo}
                  </span>
                  {o.marca ? (
                    <span className="rounded-md bg-relleno px-1.5 py-px text-leyenda text-texto-secundario">
                      {o.marca}
                    </span>
                  ) : null}
                </span>
                {o.detalle ? (
                  <span className="text-pie text-texto-secundario">{o.detalle}</span>
                ) : null}
              </span>
              <Icono
                nombre="cheque"
                tamano={18}
                grosor={2.6}
                className={clases("shrink-0 text-acento", !marcada && "invisible")}
              />
            </button>
          );
        })}
      </div>
      {children}
    </div>
  );
}

/** Renglón de acción dentro de una lista abierta («Otros residentes · 5»). */
export function AccionDeLista({
  children,
  onClick,
  ...datos
}: {
  children: ReactNode;
  onClick: () => void;
  [k: `data-${string}`]: string | undefined;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      {...datos}
      className="flex min-h-toque w-full items-center py-2 pr-4 pl-8 text-left text-cuerpo text-acento active:bg-resaltado focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco"
    >
      {children}
    </button>
  );
}

/** Renglón con interruptor: «Prioritario», «Se repite», «Foto en cada vuelta». */
export function RenglonInterruptor({
  etiqueta,
  ...resto
}: { etiqueta: string } & Omit<PropsInterruptor, "etiqueta" | "className">) {
  return <Interruptor etiqueta={etiqueta} className="min-h-12 px-4 py-1.5" {...resto} />;
}

// ── Piezas de los diálogos chicos del piso (m3; docs/especificacion/dialogos-del-piso.md) ───────

/** Título de un grupo, arriba de su tarjeta («¿Por qué?», «No se pudo, porque…»). */
export function TituloDeGrupo({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} className="-mb-1 px-4 pt-1 text-pie font-semibold text-texto-secundario">
      {children}
    </p>
  );
}

// El anillo de foco va por dentro y con la misma esquina que el grupo cuando el renglón es el primero
// o el último: así no se recorta en las esquinas redondeadas (n1).
const claseRenglonCampo = clases(
  "esquina-continua flex min-w-0 flex-col px-4 pt-2 pb-1",
  "first:rounded-t-grupo last:rounded-b-grupo",
  "focus-within:shadow-[inset_0_0_0_2px_var(--color-foco)]",
);
const claseControlDeRenglon = clases(
  "w-full min-w-0 border-0 bg-transparent p-0 text-cuerpo text-texto outline-none",
  "placeholder:text-texto-terciario disabled:opacity-60",
);

interface PropsRenglonCampo {
  etiqueta: string;
  /** Línea gris debajo, dentro del renglón (el contador de las recomendaciones). */
  ayuda?: ReactNode;
  obligatorio?: boolean;
}

function EtiquetaDeRenglon({
  id,
  etiqueta,
  obligatorio,
}: {
  id: string;
  etiqueta: string;
  obligatorio?: boolean;
}) {
  return (
    <label htmlFor={id} className="text-pie text-texto-secundario">
      {etiqueta}
      {obligatorio ? <span className="ml-1">(obligatorio)</span> : null}
    </label>
  );
}

/**
 * Un campo como renglón del grupo: la etiqueta chica arriba y el texto debajo, sin caja propia (el
 * grupo es la caja). Tocar la etiqueta también enfoca; con foco, el renglón se marca por dentro.
 */
export function RenglonCampo({
  etiqueta,
  ayuda,
  obligatorio,
  id: idDado,
  ref,
  ...resto
}: PropsRenglonCampo &
  Omit<InputHTMLAttributes<HTMLInputElement>, "className"> & { ref?: Ref<HTMLInputElement> }) {
  const idAuto = useId();
  const id = idDado ?? idAuto;
  return (
    <div className={claseRenglonCampo} data-renglon-campo="">
      <EtiquetaDeRenglon id={id} etiqueta={etiqueta} obligatorio={obligatorio} />
      <input
        {...resto}
        ref={ref}
        id={id}
        required={obligatorio}
        aria-describedby={ayuda ? `${id}-ayuda` : undefined}
        className={clases(claseControlDeRenglon, "h-9")}
      />
      {ayuda ? (
        <p id={`${id}-ayuda`} className="pb-1.5 text-pie text-texto-secundario">
          {ayuda}
        </p>
      ) : null}
    </div>
  );
}

/** Como `RenglonCampo`, para un texto de varias líneas (las recomendaciones de la valoración). */
export function RenglonArea({
  etiqueta,
  ayuda,
  obligatorio,
  id: idDado,
  rows,
  ...resto
}: PropsRenglonCampo & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className">) {
  const idAuto = useId();
  const id = idDado ?? idAuto;
  return (
    <div className={claseRenglonCampo} data-renglon-campo="">
      <EtiquetaDeRenglon id={id} etiqueta={etiqueta} obligatorio={obligatorio} />
      <textarea
        {...resto}
        id={id}
        rows={rows ?? 3}
        required={obligatorio}
        aria-describedby={ayuda ? `${id}-ayuda` : undefined}
        className={clases(claseControlDeRenglon, "resize-none py-1.5")}
      />
      {ayuda ? (
        <p id={`${id}-ayuda`} className="pb-1.5 text-pie text-texto-secundario">
          {ayuda}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Un renglón que es una acción de un toque: «Más tarde», «Terminar serie», la foto. La etiqueta a
 * la izquierda; a la derecha su valor o su estado.
 */
export function RenglonAccion({
  etiqueta,
  valor,
  tono,
  onClick,
  deshabilitado,
  ...datos
}: {
  etiqueta: ReactNode;
  valor?: ReactNode;
  /** `rojo`: lo que no se deshace («Terminar serie»). */
  tono?: "rojo";
  onClick: () => void;
  deshabilitado?: boolean;
  [k: `data-${string}`]: string | undefined;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={deshabilitado}
      {...datos}
      className={clases(
        "flex min-h-12 w-full min-w-0 items-center justify-between gap-3 px-4 py-2 text-left",
        "active:bg-resaltado disabled:opacity-50 [@media(hover:hover)]:hover:bg-superficie-presionada/60",
        "focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco",
      )}
    >
      <span
        className={clases(
          "shrink-0 text-cuerpo",
          tono === "rojo" ? "text-rojo-texto" : "text-texto",
        )}
      >
        {etiqueta}
      </span>
      {valor ? (
        <span className="flex min-w-0 items-center justify-end gap-1.5 text-right text-subencabezado text-texto-secundario">
          {valor}
        </span>
      ) : null}
    </button>
  );
}

/**
 * Opciones cortas en una línea, como un control segmentado (los paquetes de una transfusión). A
 * diferencia de `ControlSegmentado`, la elegida se suelta con otro toque (la respuesta es
 * opcional) y cada segmento es un botón (aria-pressed).
 */
export function RenglonSegmentos({
  etiqueta,
  opciones,
  elegida,
  alElegir,
  deshabilitado,
}: {
  etiqueta: string;
  opciones: readonly { valor: string; titulo: ReactNode }[];
  elegida: string | null;
  /** null: se soltó la elegida. */
  alElegir: (valor: string | null) => void;
  deshabilitado?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-2.5 px-4 pt-2 pb-3.5" data-renglon-segmentos="">
      <span id={id} className="text-pie text-texto-secundario">
        {etiqueta}
      </span>
      <div
        role="group"
        aria-labelledby={id}
        className="grid h-[34px] gap-[2px] rounded-[10px] bg-relleno p-[2px]"
        style={{ gridTemplateColumns: `repeat(${opciones.length}, minmax(0, 1fr))` }}
      >
        {opciones.map((o) => {
          const marcada = o.valor === elegida;
          return (
            <button
              key={o.valor}
              type="button"
              aria-pressed={marcada}
              disabled={deshabilitado}
              onClick={() => alElegir(marcada ? null : o.valor)}
              className={clases(
                "relative flex min-w-0 items-center justify-center rounded-[8px] text-[0.875rem] tracking-[-0.01em] whitespace-nowrap",
                // El área táctil llega a 44 px aunque el dibujo mida 30.
                "after:absolute after:inset-x-0 after:-inset-y-[7px] after:content-['']",
                "transition-[background-color,box-shadow] duration-(--duracion-rapida)",
                "focus-visible:outline-2 focus-visible:outline-foco disabled:opacity-50",
                marcada
                  ? "bg-superficie font-semibold text-texto shadow-[0_3px_8px_var(--sombra-1),0_0_0_0.5px_var(--vidrio-canto)] dark:bg-[#636366]"
                  : "font-medium text-texto active:opacity-60",
              )}
            >
              {o.titulo}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Opciones de un toque en rejilla de casillas iguales (dos columnas, mismo alto) dentro del grupo:
 * los motivos de «No ahora». Uno de N (radio).
 */
export function RejillaDeCasillas({
  etiqueta,
  opciones,
  elegida,
  alElegir,
  deshabilitado,
}: {
  etiqueta: string;
  opciones: readonly { valor: string; titulo: ReactNode }[];
  elegida: string | null;
  alElegir: (valor: string) => void;
  deshabilitado?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={etiqueta}
      className="grid auto-rows-fr grid-cols-2 gap-2 p-2.5"
      data-rejilla-casillas=""
    >
      {opciones.map((o) => {
        const marcada = o.valor === elegida;
        return (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={marcada}
            disabled={deshabilitado}
            onClick={() => alElegir(o.valor)}
            className={clases(
              "boton-resorte esquina-continua flex min-h-toque min-w-0 items-center rounded-[10px] px-3 py-1.5 text-left",
              "text-subencabezado leading-tight [overflow-wrap:anywhere] disabled:opacity-50",
              "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco",
              marcada
                ? "bg-acento-solido font-semibold text-sobre-acento"
                : "bg-relleno text-texto",
            )}
          >
            {o.titulo}
          </button>
        );
      })}
    </div>
  );
}
