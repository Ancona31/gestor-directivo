import { clases } from "./clases";

export interface PropsEsqueleto {
  /** linea: renglones de texto · bloque: rectángulo · circulo: avatar. */
  forma?: "linea" | "bloque" | "circulo";
  /** Número de renglones (solo forma "linea"). El último sale más corto. */
  lineas?: number;
  /** Clases de tamaño, p. ej. "h-24 w-full" o "size-10". */
  className?: string;
  /** Texto para lector de pantalla. */
  etiqueta?: string;
}

const brillo =
  "animate-brillo bg-[linear-gradient(90deg,var(--color-relleno-fuerte)_0%,var(--color-relleno)_50%,var(--color-relleno-fuerte)_100%)] bg-size-[200%_100%]";

/** Marcador de carga. El brillo se apaga con movimiento reducido. */
export function Esqueleto({
  forma = "linea",
  lineas = 1,
  className,
  etiqueta = "Cargando…",
}: PropsEsqueleto) {
  let contenido;
  if (forma === "linea") {
    contenido = (
      <span className="flex flex-col gap-2">
        {Array.from({ length: lineas }, (_, i) => (
          <span
            key={i}
            className={clases(
              "block h-4 rounded-[5px]",
              brillo,
              i === lineas - 1 && lineas > 1 ? "w-3/5" : "w-full",
            )}
          />
        ))}
      </span>
    );
  } else {
    contenido = (
      <span
        className={clases(
          "block",
          brillo,
          forma === "circulo" ? "size-10 rounded-full" : "h-20 w-full rounded-xl",
        )}
      />
    );
  }
  return (
    <span role="status" data-esqueleto="" className={clases("block", className)}>
      <span className="sr-only">{etiqueta}</span>
      <span aria-hidden="true">{contenido}</span>
    </span>
  );
}
