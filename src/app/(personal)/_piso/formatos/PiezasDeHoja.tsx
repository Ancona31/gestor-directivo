"use client";

/**
 * Piezas de las hojas de «Imprimir» ordenadas (m2, modales ordenados del 5–6 dic; maqueta
 * `docs/especificacion/origen/maquetas/modales/antes-y-despues.html`, secciones 1–5 y 14–16). Siguen
 * el lenguaje de «Agregar pendiente» (`../AjustesDelPendiente.tsx`, que se reutiliza sin cambios):
 * grupos con título, renglones dentro de tarjeta, listas con palomita que se abren en el sitio (una
 * a la vez), sí/no con interruptor. Aquí van solo las piezas que faltaban:
 *  - `SeccionHoja`: título del grupo + tarjeta de renglones + nota al pie.
 *  - `RenglonSegmentado` / `Segmentado`: «elige uno» de pocas opciones cortas, con un toque. Admite
 *    «nada elegido» (p. ej. la prioridad de la hoja quirúrgica sin cirugía programada), cosa que
 *    `ControlSegmentado` no.
 *  - `RejillaCasillas` + `CasillaRejilla`: «elige varios» con un toque (aria-pressed, palomita).
 *  - `RenglonAbre`: como `RenglonElegir`, pero el valor puede ocupar dos líneas (aquí los valores
 *    son largos: «Medicina Interna · valoración preoperatoria», «6. Tratamiento especializado»).
 *  - `RenglonLista` (uno, se cierra al elegir) y `RenglonVarios` (varios, queda abierta).
 *  - `RenglonCampo` y `RenglonFecha`: campos con su etiqueta visible dentro del renglón.
 *  - `RenglonFijo`: un dato fijo del paciente (diagnóstico, procedimiento proyectado), no editable.
 */
import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { clases, Icono } from "@/componentes/ui";
import {
  GrupoAjustes,
  ListaDeOpciones,
  type OpcionAjuste,
  type RenglonAbierto,
} from "../AjustesDelPendiente";

/** Un grupo con título (versalitas chicas, como «Laboratorios» de la ficha) y su nota al pie. */
export function SeccionHoja({
  titulo,
  pie,
  children,
  ...datos
}: {
  titulo?: string;
  pie?: ReactNode;
  children: ReactNode;
  [k: `data-${string}`]: string | undefined;
}) {
  const id = useId();
  return (
    <section
      {...datos}
      aria-labelledby={titulo ? id : undefined}
      className="flex min-w-0 flex-col gap-1.5"
    >
      {titulo ? (
        <h3 id={id} className="px-4 text-pie text-texto-secundario uppercase">
          {titulo}
        </h3>
      ) : null}
      <GrupoAjustes>{children}</GrupoAjustes>
      {pie ? (
        <div className="flex flex-col gap-1 px-4 text-pie text-texto-secundario">{pie}</div>
      ) : null}
    </section>
  );
}

export interface OpcionSegmento {
  valor: string;
  etiqueta: string;
  etiquetaAccesible?: string;
}

/**
 * Control segmentado (el mismo dibujo y movimiento que `ControlSegmentado`: píldora con resorte
 * crítico rápido, radios nativos por dentro) que admite no tener nada elegido: sin valor, no hay
 * píldora. Siempre ocupa el ancho que le den.
 */
export function Segmentado({
  etiqueta,
  opciones,
  valor,
  alCambiar,
}: {
  etiqueta: string;
  opciones: readonly OpcionSegmento[];
  valor: string | undefined;
  alCambiar: (v: string) => void;
}) {
  const nombre = useId();
  const indice = opciones.findIndex((o) => o.valor === valor);
  const n = opciones.length;
  return (
    <div
      role="radiogroup"
      aria-label={etiqueta}
      className="relative isolate grid h-[34px] w-full rounded-[10px] bg-relleno p-[2px] select-none"
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
    >
      {indice >= 0 ? (
        <span
          aria-hidden="true"
          className="absolute inset-y-[2px] left-[2px] -z-10 rounded-[8px] bg-superficie shadow-[0_3px_8px_var(--sombra-1),0_3px_1px_rgb(0_0_0/0.04),0_0_0_0.5px_var(--vidrio-canto)] transition-transform duration-(--duracion-control) ease-(--ease-control) dark:bg-[#636366]"
          style={{ width: `calc((100% - 4px) / ${n})`, transform: `translateX(${indice * 100}%)` }}
        />
      ) : null}
      {opciones.map((o, i) => {
        const marcada = i === indice;
        return (
          <label
            key={o.valor}
            className={clases(
              "relative flex min-w-0 cursor-pointer items-center justify-center rounded-[8px] px-2 text-[0.875rem] font-medium tracking-[-0.01em] whitespace-nowrap",
              "transition-[color,font-weight] duration-(--duracion-rapida)",
              // El área táctil llega a 44 px aunque el dibujo mida 30.
              "after:absolute after:inset-x-0 after:-inset-y-[7px] after:content-['']",
              "has-focus-visible:outline-2 has-focus-visible:outline-foco",
              marcada ? "font-semibold text-texto" : "text-texto active:opacity-60",
            )}
          >
            <input
              type="radio"
              name={nombre}
              value={o.valor}
              checked={marcada}
              onChange={() => alCambiar(o.valor)}
              aria-label={o.etiquetaAccesible}
              className="sr-only"
            />
            <span className="truncate">{o.etiqueta}</span>
          </label>
        );
      })}
    </div>
  );
}

/**
 * Renglón con un segmentado. En tableta y escritorio: la etiqueta a la izquierda y el control a la
 * derecha si cabe; si no cabe (o `apilado`), el control baja a todo el ancho, debajo de la
 * etiqueta (lo decide el navegador con flex-wrap y la base del control en su ancho natural, sin
 * medir nada). En el teléfono siempre apilado, con la etiqueta chica arriba: así todos los
 * renglones se ven iguales y ninguna opción se corta.
 */
export function RenglonSegmentado({
  etiqueta,
  etiquetaAccesible,
  opciones,
  valor,
  alCambiar,
  apilado = false,
  ...datos
}: {
  etiqueta: string;
  /** Nombre del grupo para lectores de pantalla si difiere de la etiqueta («Se ve en» → «Color»). */
  etiquetaAccesible?: string;
  opciones: readonly OpcionSegmento[];
  valor: string | undefined;
  alCambiar: (v: string) => void;
  apilado?: boolean;
  [k: `data-${string}`]: string | undefined;
}) {
  return (
    <div
      {...datos}
      className={clases(
        "flex min-h-12 min-w-0 flex-wrap items-center px-4",
        apilado ? "gap-1.5 pt-2 pb-3" : "gap-1.5 pt-2 pb-3 sm:gap-x-3 sm:gap-y-2 sm:py-[7px]",
      )}
    >
      <span
        aria-hidden={etiquetaAccesible ? undefined : "true"}
        className={clases(
          "min-w-0",
          apilado
            ? "w-full text-pie text-texto-secundario"
            : "w-full text-pie text-texto-secundario sm:w-auto sm:text-cuerpo sm:text-texto",
        )}
      >
        {etiqueta}
      </span>
      <div className={clases("min-w-0 grow", apilado ? "basis-full" : "basis-full sm:basis-auto")}>
        <Segmentado
          etiqueta={etiquetaAccesible ?? etiqueta}
          opciones={opciones}
          valor={valor}
          alCambiar={alCambiar}
        />
      </div>
    </div>
  );
}

/** Rejilla de casillas iguales para «elige varios» con un toque (estudios, proyecciones). */
export function RejillaCasillas({
  etiqueta,
  titulo,
  columnas = 2,
  children,
}: {
  /** Nombre del grupo (lectores de pantalla). */
  etiqueta: string;
  /** Rótulo visible arriba de la rejilla. */
  titulo?: ReactNode;
  columnas?: 2 | 4;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 px-3 pt-2 pb-3">
      {titulo ? <span className="px-1 text-pie text-texto-secundario">{titulo}</span> : null}
      <div
        role="group"
        aria-label={etiqueta}
        className={clases("grid gap-1.5", columnas === 4 ? "grid-cols-4" : "grid-cols-2")}
      >
        {children}
      </div>
    </div>
  );
}

/** Una casilla de la rejilla: marcada en acento con su palomita (no depende solo del color). */
export function CasillaRejilla({
  activo,
  onClick,
  children,
  punteado = false,
  centrado = false,
}: {
  activo: boolean;
  onClick: () => void;
  children: ReactNode;
  /** «Otro…»: abre un campo; borde punteado mientras está apagado. */
  punteado?: boolean;
  centrado?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={clases(
        "boton-resorte esquina-continua flex min-h-11 min-w-0 items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-subencabezado leading-tight",
        "transition-colors duration-(--duracion-rapida)",
        "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco",
        centrado ? "justify-center text-center" : "justify-between text-left",
        activo
          ? "bg-acento-solido font-semibold text-sobre-acento"
          : punteado
            ? "border border-dashed border-borde-control text-texto-secundario"
            : "bg-relleno text-texto",
      )}
    >
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
      {activo && !centrado ? (
        <Icono nombre="cheque" tamano={15} grosor={2.8} className="shrink-0" />
      ) : null}
    </button>
  );
}

/** Renglón que se abre en el sitio: etiqueta a la izquierda, su valor (hasta dos líneas) y chevron. */
export function RenglonAbre({
  clave,
  etiqueta,
  valor,
  renglones,
  children,
}: {
  clave: string;
  etiqueta: string;
  valor: ReactNode;
  renglones: RenglonAbierto;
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
        onClick={() => renglones.alternar(clave)}
        className={clases(
          "flex min-h-12 w-full min-w-0 items-center justify-between gap-3 px-4 py-2 text-left",
          "active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60",
          "focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco",
        )}
      >
        <span className="shrink-0 text-cuerpo text-texto">{etiqueta}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-cuerpo text-acento" data-valor="">
          <span className="line-clamp-2 text-right [overflow-wrap:anywhere]">{valor}</span>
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

/** Renglón con su valor que abre en el sitio una lista de «elige uno»; elegir la cierra. */
export function RenglonLista({
  clave,
  etiqueta,
  valor,
  opciones,
  elegida,
  alElegir,
  renglones,
  children,
}: {
  clave: string;
  etiqueta: string;
  /** Lo que se ve a la derecha. */
  valor: ReactNode;
  opciones: readonly OpcionAjuste[];
  elegida: string | null;
  alElegir: (v: string) => void;
  renglones: RenglonAbierto;
  /** Algo debajo de la lista, dentro del renglón abierto. */
  children?: ReactNode;
}) {
  return (
    <RenglonAbre clave={clave} etiqueta={etiqueta} valor={valor} renglones={renglones}>
      <ListaDeOpciones
        etiqueta={etiqueta}
        opciones={opciones}
        elegida={elegida}
        alElegir={(v) => {
          alElegir(v);
          renglones.cerrar();
        }}
      >
        {children}
      </ListaDeOpciones>
    </RenglonAbre>
  );
}

/** Renglón que abre una lista de «elige varios» (casillas con palomita); queda abierta al marcar. */
export function RenglonVarios({
  clave,
  etiqueta,
  valor,
  opciones,
  marcadas,
  alAlternar,
  renglones,
}: {
  clave: string;
  etiqueta: string;
  valor: ReactNode;
  opciones: readonly { valor: string; titulo: string }[];
  marcadas: readonly string[];
  alAlternar: (v: string) => void;
  renglones: RenglonAbierto;
}) {
  return (
    <RenglonAbre clave={clave} etiqueta={etiqueta} valor={valor} renglones={renglones}>
      <div role="group" aria-label={etiqueta} className="flex flex-col divide-y divide-separador">
        {opciones.map((o) => {
          const marcada = marcadas.includes(o.valor);
          return (
            <button
              key={o.valor}
              type="button"
              role="checkbox"
              aria-checked={marcada}
              onClick={() => alAlternar(o.valor)}
              className={clases(
                "flex min-h-toque w-full items-center gap-3 py-2 pr-4 pl-8 text-left",
                "active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60",
                "focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco",
              )}
            >
              <span
                className={clases(
                  "min-w-0 flex-1 text-cuerpo text-texto",
                  marcada && "font-semibold",
                )}
              >
                {o.titulo}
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
    </RenglonAbre>
  );
}

type PropsEntrada = Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "value" | "onChange">;

/**
 * Campo dentro del renglón: la etiqueta visible arriba, chica; el texto debajo, sin caja (la
 * tarjeta ya es la caja). `filas` lo vuelve área de texto. La ayuda va debajo, en gris.
 */
export function RenglonCampo({
  etiqueta,
  valor,
  alCambiar,
  filas,
  ayuda,
  ...resto
}: {
  etiqueta: string;
  valor: string;
  alCambiar: (v: string) => void;
  /** Área de texto con estas filas. */
  filas?: number;
  ayuda?: ReactNode;
} & PropsEntrada) {
  const id = useId();
  const comunes = {
    id,
    "aria-describedby": ayuda ? `${id}-ayuda` : undefined,
    className:
      "w-full min-w-0 border-0 bg-transparent p-0 text-cuerpo text-texto outline-none placeholder:text-texto-terciario",
  };
  return (
    <div className="flex min-w-0 flex-col gap-0.5 px-4 pt-2 pb-2.5 focus-within:ring-2 focus-within:ring-foco focus-within:ring-inset">
      <label htmlFor={id} className="text-pie text-texto-secundario">
        {etiqueta}
      </label>
      {filas ? (
        <textarea
          {...comunes}
          rows={filas}
          maxLength={resto.maxLength}
          placeholder={resto.placeholder}
          value={valor}
          onChange={(e) => alCambiar(e.currentTarget.value)}
          className={clases(comunes.className, "resize-none")}
        />
      ) : (
        <input
          {...resto}
          {...comunes}
          value={valor}
          onChange={(e) => alCambiar(e.currentTarget.value)}
          className={clases(comunes.className, "min-h-7")}
        />
      )}
      {ayuda ? (
        <p id={`${id}-ayuda`} className="text-pie text-texto-secundario">
          {ayuda}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Dato FIJO del paciente en su renglón (1137): la etiqueta arriba, chica, y el valor debajo, sin
 * poder editarlo (no es texto libre: sale del expediente). Un campo de solo lectura, para que los
 * lectores de pantalla lo anuncien con su etiqueta. La ayuda dice de dónde sale.
 */
export function RenglonFijo({
  etiqueta,
  valor,
  ayuda,
  vacio = "—",
}: {
  etiqueta: string;
  valor: string;
  ayuda?: ReactNode;
  vacio?: string;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-0.5 px-4 pt-2 pb-2.5" data-fijo="">
      <label htmlFor={id} className="text-pie text-texto-secundario">
        {etiqueta}
      </label>
      <textarea
        id={id}
        readOnly
        aria-readonly="true"
        rows={1}
        value={valor || vacio}
        aria-describedby={ayuda ? `${id}-ayuda` : undefined}
        className="w-full min-w-0 resize-none border-0 bg-transparent p-0 text-cuerpo text-texto outline-none [field-sizing:content]"
      />
      {ayuda ? (
        <p id={`${id}-ayuda`} className="text-pie text-texto-secundario">
          {ayuda}
        </p>
      ) : null}
    </div>
  );
}

/** Fecha u hora en su renglón: etiqueta a la izquierda, el selector nativo a la derecha. */
export function RenglonFecha({
  etiqueta,
  tipo,
  valor,
  alCambiar,
}: {
  etiqueta: string;
  tipo: "date" | "time";
  valor: string;
  alCambiar: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-h-12 min-w-0 items-center justify-between gap-3 px-4 py-1">
      <label htmlFor={id} className="min-w-0 text-cuerpo text-texto">
        {etiqueta}
      </label>
      <input
        id={id}
        type={tipo}
        value={valor}
        onChange={(e) => alCambiar(e.currentTarget.value)}
        className={clases(
          "min-h-toque min-w-0 shrink rounded-md border-0 bg-relleno px-2.5 text-cuerpo text-texto",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foco",
        )}
      />
    </div>
  );
}
