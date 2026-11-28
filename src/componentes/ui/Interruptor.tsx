import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { clases } from "./clases";

export interface PropsInterruptor extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "className"
> {
  /** Etiqueta visible. Si va dentro de una FilaLista, pásala como etiquetaAccesible y deja esta vacía. */
  etiqueta?: ReactNode;
  etiquetaAccesible?: string;
  descripcion?: ReactNode;
  className?: string;
}

/**
 * Interruptor de iOS (role="switch"), estilo 5C "sobrio": la perilla corre con
 * un resorte crítico rápido (1 · 0.24 s, curva --ease-control) y sin rebote ni
 * estiramiento. Lleva las marcas I / O de "Etiquetas de activado/desactivado"
 * para no depender solo del color.
 */
export function Interruptor({
  etiqueta,
  etiquetaAccesible,
  descripcion,
  className,
  id: idDado,
  ...resto
}: PropsInterruptor) {
  const idAuto = useId();
  const id = idDado ?? idAuto;
  const control = (
    <span className="relative inline-flex h-[31px] w-[51px] shrink-0 items-center">
      <input
        {...resto}
        id={id}
        type="checkbox"
        role="switch"
        aria-label={etiqueta ? undefined : etiquetaAccesible}
        aria-describedby={descripcion ? `${id}-desc` : undefined}
        className={clases(
          "peer absolute inset-0 m-0 cursor-pointer appearance-none rounded-full bg-relleno-fuerte",
          "transition-colors duration-(--duracion-control) ease-(--ease-control) checked:bg-interruptor",
          "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco",
          "disabled:cursor-not-allowed disabled:opacity-40",
          // Área táctil de 44 px.
          "after:absolute after:-inset-[7px] after:content-['']",
        )}
      />
      {/* Marcas I/O */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-[13px] h-2.5 w-[1.5px] rounded bg-white opacity-0 peer-checked:opacity-100"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-[9px] size-2.5 rounded-full border-[1.5px] border-texto-secundario peer-checked:opacity-0"
      />
      <span
        aria-hidden="true"
        className={clases(
          "pointer-events-none absolute left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-perilla",
          "transition-transform duration-(--duracion-control) ease-(--ease-control)",
          "peer-checked:translate-x-5",
        )}
      />
    </span>
  );
  if (!etiqueta) return <span className={className}>{control}</span>;
  return (
    <label
      htmlFor={id}
      className={clases(
        "flex min-h-toque cursor-pointer items-center justify-between gap-4",
        className,
      )}
    >
      <span className="flex flex-col">
        <span className="text-cuerpo text-texto">{etiqueta}</span>
        {descripcion ? (
          <span id={`${id}-desc`} className="text-subencabezado text-texto-secundario">
            {descripcion}
          </span>
        ) : null}
      </span>
      {control}
    </label>
  );
}
