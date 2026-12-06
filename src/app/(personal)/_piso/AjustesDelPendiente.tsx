"use client";

/**
 * Las piezas de «Agregar pendiente» en su diseño de lista de ajustes (z1, opción A que eligió
 * Ángel el 5 dic; docs/especificacion/agregar-pendiente.md): cada decisión es un renglón con su
 * valor a la derecha, como en Ajustes del iPad. Al tocar un renglón se abre en el sitio su lista;
 * solo uno abierto a la vez (`useRenglonAbierto`). Los interruptores van en su renglón.
 */
import { useId, useState, type ReactNode } from "react";
import { clases, Icono, Interruptor, type PropsInterruptor } from "@/componentes/ui";

/** Qué renglón está abierto (uno a la vez). Cada apertura del diálogo empieza con todos cerrados. */
export function useRenglonAbierto(abierto: boolean) {
  const [renglon, setRenglon] = useState<string | null>(null);
  const [abiertoAntes, setAbiertoAntes] = useState(abierto);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) setRenglon(null);
  }
  return {
    abierto: renglon,
    alternar: (k: string) => setRenglon((r) => (r === k ? null : k)),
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
  /** Sangría extra: una opción dentro de otra (la Hb dentro de Laboratorio). */
  dentro?: boolean;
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
  children,
}: {
  etiqueta: string;
  opciones: readonly OpcionAjuste[];
  elegida: string | null;
  alElegir: (valor: string) => void;
  deshabilitado?: boolean;
  /** Algo más al final de la lista («Otros residentes · N», el contador de veces…). */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col divide-y divide-separador">
      <div
        role="radiogroup"
        aria-label={etiqueta}
        className="flex flex-col divide-y divide-separador"
      >
        {opciones.map((o) => {
          const marcada = o.valor === elegida;
          return (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={marcada}
              title={o.tituloNativo}
              disabled={deshabilitado}
              onClick={() => alElegir(o.valor)}
              {...o.datos}
              className={clases(
                "flex min-h-toque w-full items-center gap-3 py-2 pr-4 text-left",
                o.dentro ? "pl-12" : "pl-8",
                "active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60",
                "focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco",
                "disabled:opacity-50",
              )}
            >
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
