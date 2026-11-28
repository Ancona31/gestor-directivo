import type { ReactNode } from "react";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";

export type TonoAviso = "info" | "exito" | "atencion" | "error";

const estilos: Record<TonoAviso, { caja: string; icono: NombreIcono; prefijo: string }> = {
  info: { caja: "text-acento", icono: "info", prefijo: "Información" },
  exito: { caja: "text-verde-texto", icono: "exito", prefijo: "Listo" },
  atencion: { caja: "text-naranja-texto", icono: "atencion", prefijo: "Atención" },
  error: { caja: "text-rojo-texto", icono: "error", prefijo: "Error" },
};

const fondos: Record<TonoAviso, string> = {
  info: "bg-acento-suave",
  exito: "bg-verde-suave",
  atencion: "bg-naranja-suave",
  error: "bg-rojo-suave",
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
export function Aviso({
  tono = "info",
  titulo,
  children,
  accion,
  anunciar,
  className,
}: PropsAviso) {
  const e = estilos[tono];
  return (
    <div
      role={anunciar === "urgente" ? "alert" : anunciar === "cortes" ? "status" : undefined}
      className={clases(
        "esquina-continua flex flex-wrap items-start gap-x-3 gap-y-2 rounded-grupo bg-superficie px-4 py-3.5",
        e.caja,
        className,
      )}
    >
      <span
        className={clases(
          "flex size-8 shrink-0 items-center justify-center rounded-full",
          fondos[tono],
        )}
      >
        <Icono nombre={e.icono} tamano={19} grosor={2.2} />
      </span>
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5 pt-1">
        <span className="sr-only">{e.prefijo}: </span>
        {titulo ? <p className="text-encabezado text-texto">{titulo}</p> : null}
        {children ? (
          <div className="text-subencabezado text-texto-secundario">{children}</div>
        ) : null}
      </div>
      {accion ? <div className="shrink-0 self-center">{accion}</div> : null}
    </div>
  );
}
