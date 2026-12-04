import { clases, Icono } from "@/componentes/ui";

/**
 * Marca «Recién ingresado» (Ángel, 4 dic): desde que la guardia lo ingresa, lo que resta de ese día
 * de guardia más el día de guardia siguiente (`esRecienIngresado`, dominio/corte-guardia.ts).
 * Convive con el estado real, así que no es un chip de estado: contorno fino en cian, sin mosaico,
 * con su ícono y su palabra (el color nunca va solo). `corto` la deja en «Nuevo» donde no cabe.
 */
export function MarcaRecienIngresado({
  corto = false,
  className,
}: {
  corto?: boolean;
  className?: string;
}) {
  return (
    <span
      data-marca-recien-ingresado=""
      title={corto ? "Recién ingresado" : undefined}
      className={clases(
        "inline-flex shrink-0 items-center gap-1 rounded-[7px] px-1.5 text-pie leading-[18px] font-semibold whitespace-nowrap",
        "text-[color:color-mix(in_srgb,var(--color-sistema-cian)_62%,var(--color-texto))]",
        "shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-sistema-cian)_55%,transparent)]",
        className,
      )}
    >
      <Icono nombre="persona-mas" tamano={11} grosor={2.6} />
      {corto ? "Nuevo" : "Recién ingresado"}
    </span>
  );
}
