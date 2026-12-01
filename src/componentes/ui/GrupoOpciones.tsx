"use client";

import { useId, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { clases } from "./clases";
import { Icono } from "./Icono";

export interface OpcionGrupo {
  valor: string;
  etiqueta: string;
  descripcion?: string;
  deshabilitada?: boolean;
}

interface PropsBase {
  /** Pregunta del grupo (se vuelve el <legend>). */
  etiqueta: ReactNode;
  etiquetaOculta?: boolean;
  ayuda?: ReactNode;
  error?: ReactNode;
  opciones: OpcionGrupo[];
  /** name de los inputs; si se omite se genera uno. */
  nombre?: string;
  /** Columnas desde pantallas medianas (solo apariencia "tarjetas"). */
  columnas?: 1 | 2 | 3;
  /**
   * lista (por omisión): filas agrupadas de iOS con palomita a la derecha
   * (única) o círculo marcado a la izquierda (múltiple) · tarjetas: botones
   * grandes en rejilla.
   */
  apariencia?: "lista" | "tarjetas";
  /**
   * Se dispara cuando la persona elige con el dedo o el ratón (no con flechas
   * del teclado). El Embudo lo usa para avanzar solo.
   */
  alElegirConToque?: (valor: string) => void;
  className?: string;
}

interface PropsUnica extends PropsBase {
  multiple?: false;
  valor?: string | null;
  valorInicial?: string;
  alCambiar?: (valor: string) => void;
}

interface PropsMultiple extends PropsBase {
  multiple: true;
  valor?: string[];
  valorInicial?: string[];
  alCambiar?: (valor: string[]) => void;
}

export type PropsGrupoOpciones = PropsUnica | PropsMultiple;

const rejilla = {
  1: "grid-cols-1",
  2: "grid-cols-1 min-[400px]:grid-cols-2",
  3: "grid-cols-1 min-[400px]:grid-cols-2 md:grid-cols-3",
} as const;

/**
 * Botones grandes de elección única (radio) o múltiple (casillas), hechos para
 * responder con un toque. Usa inputs nativos: flechas, espacio y Tab funcionan
 * como en cualquier formulario.
 */
export function GrupoOpciones(props: PropsGrupoOpciones) {
  const idAuto = useId();
  const nombre = props.nombre ?? idAuto;
  const {
    etiqueta,
    etiquetaOculta,
    ayuda,
    error,
    opciones,
    columnas = 1,
    alElegirConToque,
    className,
    apariencia = "lista",
  } = props;

  const [interno, setInterno] = useState<string[]>(() => {
    if (props.multiple) return props.valorInicial ?? [];
    return props.valorInicial ? [props.valorInicial] : [];
  });
  const controlado = props.valor !== undefined;
  const seleccion: string[] = controlado
    ? props.multiple
      ? (props.valor ?? [])
      : props.valor
        ? [props.valor]
        : []
    : interno;

  function cambiar(valor: string, marcado: boolean) {
    let nueva: string[];
    if (props.multiple) {
      nueva = marcado
        ? [...seleccion.filter((v) => v !== valor), valor]
        : seleccion.filter((v) => v !== valor);
      // Respeta el orden de las opciones.
      nueva = opciones.map((o) => o.valor).filter((v) => nueva.includes(v));
      if (!controlado) setInterno(nueva);
      props.alCambiar?.(nueva);
    } else {
      nueva = [valor];
      if (!controlado) setInterno(nueva);
      props.alCambiar?.(valor);
    }
  }

  // Toque reciente sobre una opción (dedo, ratón o lápiz). En WebKit (Safari, iPhone) tocar el
  // TEXTO de la etiqueta reenvía al input un clic con detail = 0, igual que el teclado: sin esta
  // marca, la pregunta de un toque no guardaba sola. Con ella, tocar cualquier parte de la opción
  // cuenta como toque; las flechas y el espacio siguen sin avanzar solos.
  const toque = useRef<{ valor: string; en: number } | null>(null);
  function alTocar(evento: PointerEvent<HTMLLabelElement>, valor: string) {
    if (evento.isPrimary && evento.button === 0) toque.current = { valor, en: evento.timeStamp };
  }

  function alHacerClic(evento: MouseEvent<HTMLInputElement>, valor: string) {
    const t = toque.current;
    toque.current = null;
    // detail === 0 cuando el clic lo generó el teclado (flechas, espacio) o, en WebKit, cuando lo
    // reenvió la etiqueta: por eso también cuenta un toque reciente sobre esta misma opción.
    const tocada = t !== null && t.valor === valor && evento.timeStamp - t.en < 1500;
    if (evento.detail > 0 || tocada) alElegirConToque?.(valor);
  }

  const idAyuda = ayuda ? `${nombre}-ayuda` : undefined;
  const idError = error ? `${nombre}-error` : undefined;

  return (
    <fieldset
      // Una tecla anula un toque que quedó a medias (el dedo se fue sin soltar sobre la opción).
      onKeyDown={() => (toque.current = null)}
      className={clases("flex min-w-0 flex-col", className)}
      aria-describedby={clases(idError, idAyuda) || undefined}
      aria-invalid={error ? true : undefined}
    >
      <legend
        className={clases(
          "mb-1.5 px-4 text-pie text-texto-secundario uppercase",
          etiquetaOculta && "sr-only",
        )}
      >
        {etiqueta}
      </legend>
      {apariencia === "lista" ? (
        <div className="esquina-continua overflow-hidden rounded-grupo bg-superficie">
          {opciones.map((opcion) => {
            const marcada = seleccion.includes(opcion.valor);
            return (
              <label
                key={opcion.valor}
                onPointerDown={(e) => alTocar(e, opcion.valor)}
                className={clases(
                  "group/opcion relative flex min-h-toque-grande cursor-pointer items-center gap-3 px-4 py-2.5 select-none",
                  "active:bg-resaltado has-focus-visible:z-[1] has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-foco",
                  "has-disabled:cursor-not-allowed has-disabled:opacity-40",
                  "after:absolute after:right-0 after:bottom-0 after:h-px after:bg-separador last:after:hidden",
                  props.multiple ? "after:left-[3.25rem]" : "after:left-4",
                )}
              >
                <input
                  type={props.multiple ? "checkbox" : "radio"}
                  name={nombre}
                  value={opcion.valor}
                  checked={marcada}
                  disabled={opcion.deshabilitada}
                  onChange={(e) => cambiar(opcion.valor, e.currentTarget.checked)}
                  onClick={(e) => alHacerClic(e, opcion.valor)}
                  className="sr-only"
                />
                {props.multiple ? (
                  <span
                    aria-hidden="true"
                    className={clases(
                      "flex size-6 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors duration-(--duracion-rapida)",
                      marcada
                        ? "border-acento-solido bg-acento-solido text-sobre-acento"
                        : "border-borde-control",
                    )}
                  >
                    {marcada ? <Icono nombre="cheque" tamano={14} grosor={3.2} /> : null}
                  </span>
                ) : null}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-cuerpo text-texto">{opcion.etiqueta}</span>
                  {opcion.descripcion ? (
                    <span className="text-subencabezado text-texto-secundario">
                      {opcion.descripcion}
                    </span>
                  ) : null}
                </span>
                {!props.multiple ? (
                  <Icono
                    nombre="cheque"
                    tamano={20}
                    grosor={2.6}
                    className={clases(
                      "text-acento transition-opacity duration-(--duracion-rapida)",
                      marcada ? "opacity-100" : "opacity-0",
                    )}
                  />
                ) : null}
              </label>
            );
          })}
        </div>
      ) : (
        <div className={clases("grid gap-2", rejilla[columnas])}>
          {opciones.map((opcion) => {
            const marcada = seleccion.includes(opcion.valor);
            return (
              <label
                key={opcion.valor}
                onPointerDown={(e) => alTocar(e, opcion.valor)}
                className={clases(
                  "relative flex min-h-toque-grande cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 select-none",
                  "transition-[background-color,border-color,transform] duration-(--duracion-rapida) ease-salida",
                  "boton-resorte",
                  "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-foco",
                  "has-disabled:cursor-not-allowed has-disabled:opacity-50",
                  marcada
                    ? "border-acento-solido bg-acento-suave"
                    : "border-transparent bg-superficie active:bg-resaltado",
                )}
              >
                <input
                  type={props.multiple ? "checkbox" : "radio"}
                  name={nombre}
                  value={opcion.valor}
                  checked={marcada}
                  disabled={opcion.deshabilitada}
                  onChange={(e) => cambiar(opcion.valor, e.currentTarget.checked)}
                  onClick={(e) => alHacerClic(e, opcion.valor)}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={clases(
                    "flex size-6 shrink-0 items-center justify-center border-2",
                    props.multiple ? "rounded-[7px]" : "rounded-full",
                    marcada
                      ? "border-acento-solido bg-acento-solido text-sobre-acento"
                      : "border-borde-control",
                  )}
                >
                  {marcada ? <Icono nombre="cheque" tamano={16} grosor={3} /> : null}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span
                    className={clases(
                      "text-cuerpo leading-snug text-texto",
                      marcada && "font-semibold",
                    )}
                  >
                    {opcion.etiqueta}
                  </span>
                  {opcion.descripcion ? (
                    <span className="text-nota text-texto-secundario">{opcion.descripcion}</span>
                  ) : null}
                </span>
              </label>
            );
          })}
        </div>
      )}
      {error ? (
        <p
          id={idError}
          className="flex items-start gap-1.5 px-4 pt-1 text-pie font-medium text-rojo-texto"
        >
          <Icono nombre="error" tamano={16} className="mt-px" />
          <span>{error}</span>
        </p>
      ) : null}
      {ayuda ? (
        <p id={idAyuda} className="px-4 pt-1 text-pie text-texto-secundario">
          {ayuda}
        </p>
      ) : null}
    </fieldset>
  );
}
