"use client";

import { useId, useState, type MouseEvent, type ReactNode } from "react";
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
  /** Columnas desde pantallas medianas; en móvil siempre una o dos. */
  columnas?: 1 | 2 | 3;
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
  const { etiqueta, etiquetaOculta, ayuda, error, opciones, columnas = 1, alElegirConToque, className } = props;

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
      nueva = marcado ? [...seleccion.filter((v) => v !== valor), valor] : seleccion.filter((v) => v !== valor);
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

  function alHacerClic(evento: MouseEvent<HTMLInputElement>, valor: string) {
    // detail === 0 cuando el clic lo generó el teclado (flechas, espacio).
    if (evento.detail > 0) alElegirConToque?.(valor);
  }

  const idAyuda = ayuda ? `${nombre}-ayuda` : undefined;
  const idError = error ? `${nombre}-error` : undefined;

  return (
    <fieldset
      className={clases("flex min-w-0 flex-col gap-2", className)}
      aria-describedby={clases(idError, idAyuda) || undefined}
      aria-invalid={error ? true : undefined}
    >
      <legend className={clases("mb-2 text-nota font-semibold text-texto", etiquetaOculta && "sr-only")}>
        {etiqueta}
      </legend>
      {ayuda ? (
        <p id={idAyuda} className="-mt-1 mb-1 text-nota text-texto-secundario">
          {ayuda}
        </p>
      ) : null}
      <div className={clases("grid gap-2", rejilla[columnas])}>
        {opciones.map((opcion) => {
          const marcada = seleccion.includes(opcion.valor);
          return (
            <label
              key={opcion.valor}
              className={clases(
                "relative flex min-h-toque-grande cursor-pointer items-center gap-3 rounded-lg border-2 px-4 py-3 select-none",
                "transition-[background-color,border-color,transform] duration-(--duracion-rapida) ease-salida",
                "motion-safe:active:scale-[0.98]",
                "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-foco",
                "has-disabled:cursor-not-allowed has-disabled:opacity-50",
                marcada
                  ? "border-acento-solido bg-acento-suave"
                  : "border-borde bg-superficie hover:border-borde-control active:bg-superficie-presionada",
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
                  marcada ? "border-acento-solido bg-acento-solido text-sobre-acento" : "border-borde-control",
                )}
              >
                {marcada ? <Icono nombre="cheque" tamano={16} grosor={3} /> : null}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className={clases("text-cuerpo leading-snug text-texto", marcada && "font-semibold")}>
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
      {error ? (
        <p id={idError} className="flex items-start gap-1.5 text-nota font-medium text-rojo-texto">
          <Icono nombre="error" tamano={18} className="mt-px" />
          <span>{error}</span>
        </p>
      ) : null}
    </fieldset>
  );
}
