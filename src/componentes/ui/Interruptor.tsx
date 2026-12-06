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
  /** Color encendido: verde (el de iOS) o rojo (p. ej. «Prioritario»). */
  tono?: "verde" | "rojo";
  className?: string;
}

/**
 * Interruptor de iOS (role="switch"), estilo 5C "sobrio": la perilla corre con
 * un resorte crítico rápido (1 · 0.24 s, curva --ease-control) y sin rebote ni
 * estiramiento. Lleva las marcas I / O de "Etiquetas de activado/desactivado"
 * para no depender solo del color.
 *
 * El dibujo (riel, marcas y perilla) son `span`, y el `input` va invisible encima con ancho y alto
 * explícitos (65 × 45: el área táctil de 44 px). Antes el `input` era el riel, con `appearance-none`
 * y `absolute inset-0`: es un elemento reemplazado y Safari de iPad no lo estira con `inset` (se
 * quedaba en su tamaño propio: el riel se encogía a un puntito verde y la perilla quedaba suelta).
 * Tampoco dependemos de `::after` sobre un `input`, que WebKit no siempre pinta.
 */
export function Interruptor({
  etiqueta,
  etiquetaAccesible,
  descripcion,
  tono = "verde",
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
          // Ancho y alto explícitos: un elemento reemplazado no se estira con `inset`.
          "peer absolute -top-[7px] -left-[7px] m-0 h-[45px] w-[65px] cursor-pointer appearance-none rounded-full opacity-0",
          "disabled:cursor-not-allowed",
        )}
      />
      {/* Riel: un span sí se estira con inset-0. */}
      <span
        aria-hidden="true"
        className={clases(
          "pointer-events-none absolute inset-0 rounded-full bg-relleno-fuerte",
          "transition-colors duration-(--duracion-control) ease-(--ease-control)",
          tono === "rojo" ? "peer-checked:bg-rojo" : "peer-checked:bg-interruptor",
          "peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-foco",
          "peer-disabled:opacity-40",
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
          "peer-checked:translate-x-5 peer-disabled:opacity-60",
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
      <span className="flex min-w-0 flex-col">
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
