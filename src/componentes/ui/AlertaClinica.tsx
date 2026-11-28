import { clases } from "./clases";

export type TipoAlertaClinica = "alergia" | "anticoagulante";

const textos: Record<TipoAlertaClinica, string> = {
  alergia: "Alergia",
  anticoagulante: "Anticoagulante",
};

function Simbolo({ tipo }: { tipo: TipoAlertaClinica }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-[70%]"
    >
      {tipo === "alergia" ? (
        <path d="M12 4.5v9.5M12 19.2v.01" />
      ) : (
        <path
          d="M12 4c3 3.7 5.5 6.8 5.5 9.8a5.5 5.5 0 0 1-11 0C6.5 10.8 9 7.7 12 4Z"
          fill="currentColor"
        />
      )}
    </svg>
  );
}

export interface PropsAlertaClinica {
  tipo: TipoAlertaClinica;
  /** Qué alergia o qué anticoagulante, p. ej. "Penicilina". */
  detalle?: string;
  /**
   * icono: cuadro rojo de 28 px, solo símbolo (para filas de tabla y
   *        tarjetas; siempre visible aunque la columna esté oculta) ·
   * etiqueta: cápsula roja sólida con texto ·
   * bloque: tarjeta de color sólido para la ficha del paciente (8B), con
   *         rótulo, detalle y nota.
   */
  forma?: "icono" | "etiqueta" | "bloque";
  /** Línea pequeña bajo el detalle en la forma "bloque" (p. ej. "Reacción: urticaria"). */
  nota?: string;
  /** Sin pulso (p. ej. dentro de tablas densas con muchas filas). */
  quieta?: boolean;
  /** chico: 22 px, para filas de lista. */
  tamano?: "normal" | "chico";
  className?: string;
}

const rotulos: Record<TipoAlertaClinica, string> = {
  alergia: "Alergia",
  anticoagulante: "Anticoagulado",
};

/**
 * Marca roja de seguridad clínica, estilo 8B "llamativo": bloque de color
 * sólido, entrada con sacudida, brillo que recorre y pulso continuo. Símbolo
 * distinto por tipo (¡ para alergia, gota para anticoagulante) y texto
 * accesible: nunca depende solo del color. Con movimiento reducido queda quieta.
 */
export function AlertaClinica({
  tipo,
  detalle,
  forma = "icono",
  tamano = "normal",
  nota,
  quieta = false,
  className,
}: PropsAlertaClinica) {
  const texto = detalle ? `${textos[tipo]}: ${detalle}` : textos[tipo];
  if (forma === "bloque") {
    return (
      <div
        role="alert"
        className={clases(
          "alerta-llamativa esquina-continua flex items-start gap-3 rounded-[1.25rem] py-3.5 pr-3.5 pl-4 text-white",
          "bg-[linear-gradient(135deg,var(--color-clinica),color-mix(in_srgb,var(--color-clinica)_80%,black))]",
          "shadow-[0_10px_24px_-10px_var(--color-clinica)]",
          className,
        )}
      >
        <span className="flex size-[2.125rem] shrink-0 items-center justify-center rounded-[10px] bg-white/22 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.35)]">
          <span className="flex size-6 items-center justify-center">
            <Simbolo tipo={tipo} />
          </span>
        </span>
        <div className="min-w-0">
          <b className="block text-pie font-bold tracking-[0.02em] uppercase opacity-95">
            {rotulos[tipo]}
          </b>
          {detalle ? <p className="text-llamada font-semibold">{detalle}</p> : null}
          {nota ? <small className="mt-0.5 block text-pie opacity-95">{nota}</small> : null}
        </div>
      </div>
    );
  }
  const cuadro = (
    <span className="relative inline-flex shrink-0">
      <span
        className={clases(
          tamano === "chico" && "size-[22px]! rounded-[7px]!",
          "alerta-llamativa inline-flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-clinica text-white",
          "shadow-[0_0_0_2px_var(--color-superficie),0_0_0_3.5px_var(--color-clinica),0_2px_8px_-1px_var(--color-clinica)]",
        )}
      >
        <Simbolo tipo={tipo} />
      </span>
      {!quieta ? (
        <span
          className={clases(
            "alerta-pulso",
            tamano === "chico" ? "rounded-[10px]" : "rounded-[12px]",
          )}
        />
      ) : null}
    </span>
  );
  if (forma === "icono") {
    return (
      <span
        role="img"
        aria-label={texto}
        title={texto}
        className={clases("inline-flex", className)}
      >
        {cuadro}
      </span>
    );
  }
  return (
    <span
      className={clases(
        "alerta-llamativa inline-flex max-w-full items-center gap-2 rounded-full bg-clinica py-1 pr-3.5 pl-1 text-white shadow-[0_8px_20px_-10px_var(--color-clinica)]",
        className,
      )}
    >
      <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-white/22 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.35)]">
        <Simbolo tipo={tipo} />
      </span>
      <span className="min-w-0 text-subencabezado font-bold">
        {textos[tipo]}
        {detalle ? <span className="font-semibold">: {detalle}</span> : null}
      </span>
    </span>
  );
}
