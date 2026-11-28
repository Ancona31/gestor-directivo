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
   * etiqueta: cuadro + texto.
   */
  forma?: "icono" | "etiqueta";
  /** chico: 22 px, para filas de lista. */
  tamano?: "normal" | "chico";
  className?: string;
}

/**
 * Marca roja de seguridad clínica. Rojo sólido, contorno, símbolo distinto
 * por tipo (¡ para alergia, gota para anticoagulante) y texto accesible.
 * No parpadea: se ve por contraste, no por movimiento.
 */
export function AlertaClinica({
  tipo,
  detalle,
  forma = "icono",
  tamano = "normal",
  className,
}: PropsAlertaClinica) {
  const texto = detalle ? `${textos[tipo]}: ${detalle}` : textos[tipo];
  const cuadro = (
    <span
      className={clases(
        forma === "etiqueta" && "rounded-full! shadow-none!",
        tamano === "chico" && "size-[22px]! rounded-[7px]!",
        "inline-flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-clinica text-white",
        "shadow-[0_0_0_2px_var(--color-superficie),0_0_0_3.5px_var(--color-clinica),0_2px_8px_-1px_var(--color-clinica)]",
      )}
    >
      <Simbolo tipo={tipo} />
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
        "inline-flex max-w-full items-center gap-2 rounded-full bg-rojo-suave py-1 pr-3.5 pl-1 ring-2 ring-clinica",
        className,
      )}
    >
      {cuadro}
      <span className="min-w-0 text-subencabezado font-bold text-rojo-texto">
        {textos[tipo]}
        {detalle ? <span className="font-semibold">: {detalle}</span> : null}
      </span>
    </span>
  );
}
