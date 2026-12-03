import type { ReactNode } from "react";
import { clases, Icono } from "@/componentes/ui";
import type { Recomendacion } from "@/lib/dominio/censo";

/**
 * «Con recomendaciones» (entrega 1 de docs/propuestas/flujo-valoraciones-preoperatorias.md, maqueta
 * A1): el texto que dejó cada valoración «Apto con recomendaciones», escrito a mano, tal cual. Va
 * arriba en la ficha y en la tarjeta de la entrega; las listas usan su versión corta. Sin alarma:
 * fondo verde suave (es un paciente apto), el texto en el tamaño de lectura.
 */
export function Recomendaciones({
  recomendaciones,
  acciones,
  compacta = false,
  className,
}: {
  recomendaciones: readonly Recomendacion[];
  /** Abajo, a la derecha: «Editar recomendaciones» en la ficha. */
  acciones?: ReactNode;
  /** En la tarjeta de la entrega: sin título grande. */
  compacta?: boolean;
  className?: string;
}) {
  if (!recomendaciones.length) return null;
  return (
    <section
      data-recomendaciones=""
      aria-label="Con recomendaciones"
      className={clases(
        "esquina-continua flex flex-col gap-2.5 rounded-[16px] bg-verde-suave px-3.5 py-3",
        className,
      )}
    >
      <header className="flex items-center gap-1.5 text-pie font-semibold text-verde-texto">
        <Icono nombre="estetoscopio" tamano={14} grosor={2.2} />
        Con recomendaciones
      </header>
      {recomendaciones.map((r) => (
        <div key={r.tipo} data-recomendacion={r.tipo} className="flex flex-col gap-0.5">
          <span className="text-pie text-texto-secundario">
            {r.titulo} · {r.dia}
          </span>
          {r.texto ? (
            <p
              className={clases(
                "whitespace-pre-line text-texto",
                compacta ? "text-cuerpo" : "text-[17px] leading-[24px] tracking-[-0.01em]",
              )}
            >
              {r.texto}
            </p>
          ) : (
            <p className="text-cuerpo text-texto-secundario italic">Sin texto capturado</p>
          )}
        </div>
      ))}
      {acciones ? <div className="flex flex-wrap justify-end gap-2">{acciones}</div> : null}
    </section>
  );
}
