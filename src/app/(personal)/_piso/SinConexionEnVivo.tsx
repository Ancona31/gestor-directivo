import { clases } from "@/componentes/ui";

/**
 * «Sin conexión en vivo» (u4): discreto, gris, solo cuando el canal lleva un rato caído. La
 * pantalla sigue sirviendo (se pone al día con el sondeo de respaldo y al volver a la pestaña).
 */
export function SinConexionEnVivo({
  visible,
  className,
}: {
  visible: boolean;
  className?: string;
}) {
  return (
    <span role="status" aria-live="polite" className={clases(!visible && "sr-only", className)}>
      {visible ? (
        <span
          data-sin-conexion-en-vivo=""
          title="Los cambios de los demás pueden tardar unos segundos en aparecer."
          className="inline-flex items-center gap-1.5 text-leyenda text-texto-secundario"
        >
          <i aria-hidden="true" className="size-1.5 rounded-full bg-naranja" />
          Sin conexión en vivo
        </span>
      ) : null}
    </span>
  );
}
