import type { ReactNode } from "react";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";

export type TonoAviso = "info" | "exito" | "atencion" | "error";

const estilos: Record<TonoAviso, { caja: string; icono: NombreIcono; prefijo: string }> = {
  info: { caja: "bg-acento-suave border-acento-borde text-acento", icono: "info", prefijo: "Información" },
  exito: { caja: "bg-verde-suave border-verde-borde text-verde-texto", icono: "exito", prefijo: "Listo" },
  atencion: { caja: "bg-amarillo-suave border-amarillo-borde text-amarillo-texto", icono: "atencion", prefijo: "Atención" },
  error: { caja: "bg-rojo-suave border-rojo-borde text-rojo-texto", icono: "error", prefijo: "Error" },
};

export interface PropsAviso {
  tono?: TonoAviso;
  titulo?: ReactNode;
  children?: ReactNode;
  /** Botón o enlace de acción (p. ej. "Reintentar"). */
  accion?: ReactNode;
  /**
   * Anunciar a lectores de pantalla al aparecer: "cortes" (status) o
   * "urgente" (alert). Úsalo solo para avisos que aparecen tras una acción.
   */
  anunciar?: "cortes" | "urgente";
  className?: string;
}

/** Mensaje en línea: info, éxito, atención o error. Ícono + texto, nunca solo color. */
export function Aviso({ tono = "info", titulo, children, accion, anunciar, className }: PropsAviso) {
  const e = estilos[tono];
  return (
    <div
      role={anunciar === "urgente" ? "alert" : anunciar === "cortes" ? "status" : undefined}
      className={clases("flex flex-wrap items-start gap-x-3 gap-y-2 rounded-md border px-4 py-3", e.caja, className)}
    >
      <Icono nombre={e.icono} tamano={22} className="mt-px" />
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5 text-nota">
        <span className="sr-only">{e.prefijo}: </span>
        {titulo ? <p className="font-semibold">{titulo}</p> : null}
        {children ? <div className="text-texto">{children}</div> : null}
      </div>
      {accion ? <div className="shrink-0 self-center">{accion}</div> : null}
    </div>
  );
}
