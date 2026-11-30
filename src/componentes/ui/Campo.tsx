import {
  useId,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { clases } from "./clases";
import { Icono } from "./Icono";

/** Clases del control (input, textarea, select). 16 px para que iOS no haga zoom. */
export const clasesControl = clases(
  "w-full min-h-toque rounded-md border-0 bg-relleno px-3.5 py-2.5 text-cuerpo text-texto",
  "placeholder:text-texto-terciario",
  "transition-[box-shadow,background-color] duration-(--duracion-rapida)",
  "focus-visible:outline-none focus-visible:bg-superficie focus-visible:ring-2 focus-visible:ring-foco",
  "disabled:cursor-not-allowed disabled:opacity-60",
  "aria-invalid:bg-rojo-suave aria-invalid:ring-2 aria-invalid:ring-rojo",
);

interface PropsEnvoltura {
  id: string;
  etiqueta: ReactNode;
  ayuda?: ReactNode;
  error?: ReactNode;
  obligatorio?: boolean;
  /** Oculta la etiqueta a la vista (sigue disponible para lectores de pantalla). */
  etiquetaOculta?: boolean;
  className?: string;
  children: ReactNode;
}

export function idsDescripcion(id: string, ayuda: ReactNode, error: ReactNode) {
  return clases(error ? `${id}-error` : null, ayuda ? `${id}-ayuda` : null) || undefined;
}

/** Etiqueta + control + ayuda + error. Uso interno de Campo y Selector. */
export function EnvolturaCampo({
  id,
  etiqueta,
  ayuda,
  error,
  obligatorio,
  etiquetaOculta,
  className,
  children,
}: PropsEnvoltura) {
  return (
    // min-w-0: dentro de una rejilla o un flex, el campo se encoge con su columna (fecha y hora
    // en iOS traen un ancho mínimo propio).
    <div className={clases("flex min-w-0 flex-col gap-1.5", className)}>
      <label
        htmlFor={id}
        className={clases(
          "px-1 text-pie font-semibold text-texto-secundario",
          etiquetaOculta && "sr-only",
        )}
      >
        {etiqueta}
        {obligatorio ? (
          <span className="ml-1 font-normal text-texto-secundario">(obligatorio)</span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p
          id={`${id}-error`}
          className="flex items-start gap-1.5 px-1 text-pie font-medium text-rojo-texto"
        >
          <Icono nombre="error" tamano={16} className="mt-px" />
          <span>{error}</span>
        </p>
      ) : null}
      {ayuda ? (
        <p id={`${id}-ayuda`} className="px-1 text-pie text-texto-secundario">
          {ayuda}
        </p>
      ) : null}
    </div>
  );
}

interface PropsComunes {
  etiqueta: ReactNode;
  ayuda?: ReactNode;
  error?: ReactNode;
  obligatorio?: boolean;
  etiquetaOculta?: boolean;
  /** Clases del contenedor (no del control). */
  className?: string;
}

type PropsTexto = PropsComunes &
  Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "type"> & {
    variante?: "texto";
    type?: "text" | "email" | "tel" | "search" | "password" | "date" | "time" | "url";
  };

type PropsNumero = PropsComunes &
  Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "type"> & {
    variante: "numero";
    /** Unidad que se muestra pegada al campo, p. ej. "g/dL". */
    sufijo?: string;
  };

type PropsArea = PropsComunes &
  Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className"> & {
    variante: "area";
  };

export type PropsCampo = PropsTexto | PropsNumero | PropsArea;

const clavesPropias = [
  "etiqueta",
  "ayuda",
  "error",
  "obligatorio",
  "etiquetaOculta",
  "className",
  "variante",
  "sufijo",
  "type",
] as const;
type ClavePropia = (typeof clavesPropias)[number];

/** Quita las props de diseño para pasar el resto al elemento nativo. */
function sinComunes<P extends object>(props: P): Omit<P, ClavePropia> {
  const copia = { ...props } as Record<string, unknown>;
  for (const clave of clavesPropias) delete copia[clave];
  return copia as Omit<P, ClavePropia>;
}

/**
 * Campo de captura con etiqueta, ayuda y error.
 * `variante`: "texto" (por omisión) · "numero" · "area".
 */
export function Campo(props: PropsCampo) {
  const idAuto = useId();
  const id = props.id ?? idAuto;
  const { etiqueta, ayuda, error, obligatorio, etiquetaOculta, className } = props;
  const descrito = idsDescripcion(id, ayuda, error);
  const comunes = {
    id,
    required: obligatorio,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": descrito,
  } as const;

  let control: ReactNode;
  if (props.variante === "area") {
    const resto = sinComunes(props);
    control = (
      <textarea
        {...resto}
        {...comunes}
        rows={resto.rows ?? 3}
        className={clases(clasesControl, "resize-y py-2.5")}
      />
    );
  } else if (props.variante === "numero") {
    const { sufijo } = props;
    const resto = sinComunes(props);
    const entrada = (
      <input
        {...resto}
        {...comunes}
        type="number"
        inputMode={resto.inputMode ?? "decimal"}
        className={clases(clasesControl, "tabular-nums", sufijo && "pr-16")}
      />
    );
    control = sufijo ? (
      <div className="relative">
        {entrada}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-cuerpo text-texto-secundario"
        >
          {sufijo}
        </span>
      </div>
    ) : (
      entrada
    );
  } else {
    const resto = sinComunes(props);
    control = (
      <input {...resto} {...comunes} type={props.type ?? "text"} className={clasesControl} />
    );
  }

  return (
    <EnvolturaCampo
      id={id}
      etiqueta={etiqueta}
      ayuda={ayuda}
      error={error}
      obligatorio={obligatorio}
      etiquetaOculta={etiquetaOculta}
      className={className}
    >
      {control}
    </EnvolturaCampo>
  );
}

/**
 * Dos o más campos lado a lado (p. ej. fecha y hora) que se apilan solos cuando no caben: cada
 * uno pide al menos `minimo` (8.5rem por omisión) y nunca se encima ni se sale del contenedor.
 */
export function FilaCampos({
  children,
  minimo = "8.5rem",
  className,
}: {
  children: ReactNode;
  minimo?: string;
  className?: string;
}) {
  return (
    <div
      className={clases(
        "grid gap-2 grid-cols-[repeat(auto-fit,minmax(min(100%,var(--minimo-campo)),1fr))]",
        className,
      )}
      style={{ "--minimo-campo": minimo } as CSSProperties}
    >
      {children}
    </div>
  );
}
