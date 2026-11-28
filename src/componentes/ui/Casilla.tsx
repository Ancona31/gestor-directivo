import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { clases } from "./clases";

export interface PropsCasilla extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "className"
> {
  etiqueta: ReactNode;
  descripcion?: ReactNode;
  className?: string;
}

/**
 * Casilla de verificación, estilo 5C "sobrio": cuadrada (radio 7 px); al
 * marcarla, el relleno azul aparece creciendo de 0.8 a 1 con un resorte
 * crítico (1 · 0.20 s). Toda la fila es tocable (≥ 44 px) y la palomita se
 * dibuja: no depende solo del color.
 */
export function Casilla({ etiqueta, descripcion, className, id: idDado, ...resto }: PropsCasilla) {
  const idAuto = useId();
  const id = idDado ?? idAuto;
  return (
    <label
      htmlFor={id}
      className={clases(
        "group flex min-h-toque cursor-pointer items-start gap-3 rounded-md py-2.5 select-none",
        "has-disabled:cursor-not-allowed has-disabled:opacity-50",
        className,
      )}
    >
      <span className="relative mt-px flex size-6 shrink-0 items-center justify-center">
        <input
          {...resto}
          id={id}
          type="checkbox"
          aria-describedby={descripcion ? `${id}-desc` : undefined}
          className={clases(
            "peer size-6 cursor-[inherit] appearance-none rounded-[7px] border-2 border-borde-control bg-transparent",
            "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco",
          )}
        />
        <span
          aria-hidden="true"
          className={clases(
            "pointer-events-none absolute inset-0 rounded-[7px] bg-acento-solido opacity-0 scale-80",
            "transition-[opacity,scale] duration-(--duracion-casilla) ease-(--ease-casilla)",
            "peer-checked:scale-100 peer-checked:opacity-100",
          )}
        />
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="pointer-events-none absolute size-3.5 scale-80 text-sobre-acento opacity-0 transition-[opacity,scale] duration-(--duracion-casilla) ease-(--ease-casilla) peer-checked:scale-100 peer-checked:opacity-100"
          fill="none"
          stroke="currentColor"
          strokeWidth={3.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 12.5 10 17.5 19 7" />
        </svg>
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-cuerpo text-texto">{etiqueta}</span>
        {descripcion ? (
          <span id={`${id}-desc`} className="text-subencabezado text-texto-secundario">
            {descripcion}
          </span>
        ) : null}
      </span>
    </label>
  );
}
