import { clases } from "./clases";

export interface PropsBarraProgreso {
  /** 0–100. */
  valor: number;
  /** Nombre accesible (p. ej. "Configurando el lector"). */
  etiqueta: string;
  /** Muestra el porcentaje en número junto a la barra. */
  conNumero?: boolean;
  /** "claro" sobre fondo claro (por omisión) · "oscuro" sobre capas oscuras. */
  tono?: "claro" | "oscuro";
  className?: string;
}

/**
 * Barra de progreso sobria (estilo iOS: pista fina, relleno de acento). El avance se desliza
 * suave; con movimiento reducido salta sin animación (regla global de globals.css).
 */
export function BarraProgreso({
  valor,
  etiqueta,
  conNumero = true,
  tono = "claro",
  className,
}: PropsBarraProgreso) {
  const v = Math.max(0, Math.min(100, Math.round(valor)));
  return (
    <div className={clases("flex w-full items-center gap-3", className)}>
      <div
        role="progressbar"
        aria-label={etiqueta}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v}
        className={clases(
          "h-1.5 flex-1 overflow-hidden rounded-full",
          tono === "oscuro" ? "bg-white/15" : "bg-relleno",
        )}
      >
        <div
          className={clases(
            "h-full rounded-full transition-[width] duration-(--duracion-media) ease-out",
            tono === "oscuro" ? "bg-white/85" : "bg-acento-solido",
          )}
          style={{ width: `${v}%` }}
        />
      </div>
      {conNumero ? (
        <span
          aria-hidden="true"
          data-prueba="porcentaje"
          className={clases(
            "w-10 text-right text-pie tabular-nums",
            tono === "oscuro" ? "text-white/80" : "text-texto-secundario",
          )}
        >
          {v} %
        </span>
      ) : null}
    </div>
  );
}
