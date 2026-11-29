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
  /**
   * Bloque de color sólido (rojo para error, naranja para atención) que entra
   * con una sacudida y un brillo, UNA sola vez. Jerarquía visual (29-nov): solo
   * para el momento de riesgo, dentro del paso donde importa (p. ej. "Valorar
   * transfusión" al indicar). En reposo usa el aviso normal, que pesa menos.
   */
  llamativo?: boolean;
  className?: string;
}

const solidos: Record<TonoAviso, string> = {
  info: "bg-acento-solido text-sobre-acento shadow-[0_10px_24px_-10px_var(--color-acento-solido)]",
  exito: "bg-verde text-sobre-verde shadow-[0_10px_24px_-10px_var(--color-verde)]",
  atencion: "bg-sistema-naranja text-black shadow-[0_14px_30px_-10px_var(--color-sistema-naranja)]",
  error: "bg-clinica text-white shadow-[0_10px_24px_-10px_var(--color-clinica)]",
};

/** Mensaje en línea: info, éxito, atención o error. Ícono + texto, nunca solo color. */
export function Aviso({
  tono = "info",
  titulo,
  children,
  accion,
  anunciar,
  llamativo = false,
  className,
}: PropsAviso) {
  const e = estilos[tono];
  if (llamativo)
    return (
      <div
        role={anunciar === "urgente" ? "alert" : anunciar === "cortes" ? "status" : undefined}
        className={clases(
          "alerta-llamativa esquina-continua flex flex-wrap items-start gap-x-3 gap-y-2 rounded-[1.25rem] px-4 py-3.5",
          solidos[tono],
          className,
        )}
      >
        <span className="flex size-[2.125rem] shrink-0 items-center justify-center rounded-[10px] bg-[color-mix(in_srgb,currentColor_22%,transparent)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,currentColor_35%,transparent)]">
          <Icono nombre={e.icono} tamano={19} grosor={2.3} />
        </span>
        <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5 pt-0.5">
          <span className="sr-only">{e.prefijo}: </span>
          {titulo ? <p className="text-encabezado font-bold">{titulo}</p> : null}
          {children ? <div className="text-pie opacity-90">{children}</div> : null}
        </div>
        {accion ? <div className="shrink-0 self-center">{accion}</div> : null}
      </div>
    );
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
