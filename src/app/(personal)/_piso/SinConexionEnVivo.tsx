import { clases } from "@/componentes/ui";

/**
 * «Sin conexión en vivo» (u4): discreto, gris, solo cuando el canal lleva un rato caído. La
 * pantalla sigue sirviendo (se pone al día con el sondeo de respaldo y al volver a la pestaña).
 * En el resto de la app (l1) flota en una cápsula de vidrio, sin empujar nada.
 */
export function SinConexionEnVivo({
  visible,
  className,
  flotante = false,
}: {
  visible: boolean;
  className?: string;
  /** Cápsula de vidrio (el aviso flotante de las pantallas que no le dan un lugar propio). */
  flotante?: boolean;
}) {
  return (
    <span role="status" aria-live="polite" className={clases(!visible && "sr-only", className)}>
      {visible ? (
        <span
          data-sin-conexion-en-vivo=""
          title="Los cambios de los demás pueden tardar unos segundos en aparecer."
          className={clases(
            "inline-flex items-center gap-1.5 text-leyenda text-texto-secundario",
            flotante && "vidrio vidrio-menu texto-sobre-vidrio rounded-full px-3 py-1",
          )}
        >
          <i aria-hidden="true" className="size-1.5 rounded-full bg-naranja" />
          Sin conexión en vivo
        </span>
      ) : null}
    </span>
  );
}
