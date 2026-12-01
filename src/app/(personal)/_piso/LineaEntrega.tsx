import { Icono, clases } from "@/componentes/ui";
import type { GuardiaEn } from "@/lib/datos/guardias";
import { estadoDeLaEntrega } from "@/lib/dominio/tablero";

/**
 * Una línea sobria con la entrega del relevo de ahora (app.estado_entrega, 0187, 0219): pendiente y
 * a qué guardia le toca cerrarla, cerrada de guardia a guardia y a qué hora (y si la cerró quien
 * recibía), o «No se entregó · le tocaba a la Guardia A» pasada la hora de corte, en el tono de
 * atención. Sin guardias no se muestra. Solo informa: quién la cierra lo decide la base.
 */
export function LineaEntrega({
  guardia,
  ahora,
  className,
}: {
  guardia: GuardiaEn | null;
  /** Instante de la lectura (no el reloj del navegador, para que servidor y cliente coincidan). */
  ahora: string;
  className?: string;
}) {
  const e = estadoDeLaEntrega(guardia?.entrega, new Date(ahora));
  if (!e) return null;
  const [estado, resto] = e.cerrada
    ? [e.texto, null]
    : e.noSeEntrego
      ? ["No se entregó", `le tocaba a la Guardia ${e.laCierra}`]
      : ["pendiente", `la cierra la Guardia ${e.laCierra}`];
  return (
    <p
      data-entrega-estado={e.cerrada ? "cerrada" : e.noSeEntrego ? "no-entregada" : "pendiente"}
      className={clases(
        "flex flex-wrap items-center gap-x-2 gap-y-1 text-subencabezado text-texto-secundario",
        className,
      )}
    >
      <Icono
        nombre={e.cerrada ? "cheque" : e.noSeEntrego ? "atencion" : "portapapeles"}
        tamano={16}
        grosor={2}
        className={
          e.cerrada ? "text-verde-texto" : e.noSeEntrego ? "text-naranja-texto" : undefined
        }
      />
      <span>
        {e.titulo}:{" "}
        <b className={clases("font-semibold", e.noSeEntrego ? "text-naranja-texto" : "text-texto")}>
          {estado}
        </b>
      </span>
      {resto ? (
        <>
          <span aria-hidden="true">·</span>
          <span>{resto}</span>
        </>
      ) : null}
    </p>
  );
}
