import { clases } from "./clases";

export type TipoAlertaClinica = "alergia" | "anticoagulante";

const textos: Record<TipoAlertaClinica, string> = {
  alergia: "Alergia",
  anticoagulante: "Anticoagulante",
};

function Simbolo({
  tipo,
  className = "size-[70%]",
}: {
  tipo: TipoAlertaClinica;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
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

/** Símbolo en línea: escudo con "!" (alergia) o gota (anticoagulante), del alto del texto. */
function SimboloLinea({ tipo }: { tipo: TipoAlertaClinica }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-[1.05em] shrink-0"
    >
      {tipo === "alergia" ? (
        <>
          <path d="M12 3.2 19 6v5.6c0 4.4-3 7.7-7 9.2-4-1.5-7-4.8-7-9.2V6Z" />
          <path d="M12 8.2v4.4M12 15.8v.01" />
        </>
      ) : (
        <path d="M12 3.6c3 3.6 5.6 6.8 5.6 9.9a5.6 5.6 0 0 1-11.2 0c0-3.1 2.6-6.3 5.6-9.9Z" />
      )}
    </svg>
  );
}

export interface PropsAlertaClinica {
  tipo: TipoAlertaClinica;
  /** Qué alergia o qué anticoagulante, p. ej. "Penicilina". */
  detalle?: string;
  /**
   * Jerarquía visual (29-nov): la alerta permanente pesa poco y nunca se mueve.
   *   linea (por omisión): ícono + texto corto en rojo, en una sola línea junto al nombre
   *          (listas, ficha, tarjetas). Siempre visible, sin bloque ni animación.
   *   icono: cuadro rojo de 22–28 px, solo símbolo (celdas de tabla densa) · sin animación.
   *   etiqueta: cápsula roja sólida con texto · sin animación.
   *   franja: momento de riesgo en versión compacta (p. ej. "Toma apixabán · suspender antes de
   *          la cirugía" al preparar la cirugía de mañana): franja tenue con borde rojo.
   *   bloque: tarjeta de color sólido SOLO para el momento de riesgo (programar cirugía,
   *          indicar, transfundir, suspender antes de operar). Se anima una sola vez al aparecer.
   */
  forma?: "linea" | "icono" | "etiqueta" | "franja" | "bloque";
  /** Línea pequeña bajo el detalle en la forma "bloque" (p. ej. "Reacción: urticaria"). */
  nota?: string;
  /** @deprecated Ya nada late: se conserva para no romper llamadas viejas. */
  quieta?: boolean;
  /** chico: texto de pie (filas densas) y cuadro de 22 px. */
  tamano?: "normal" | "chico";
  /** Sin el `title` del navegador: lo explica una BurbujaIcono alrededor. */
  sinTitulo?: boolean;
  className?: string;
}

const rotulos: Record<TipoAlertaClinica, string> = {
  alergia: "Alergia",
  anticoagulante: "Anticoagulado",
};

/**
 * Marca roja de seguridad clínica. Símbolo distinto por tipo (escudo o "¡" para alergia, gota
 * para anticoagulante) y texto accesible: nunca depende solo del color. Por omisión va en línea
 * y quieta (`docs/decisiones/2026-11-29-jerarquia-visual.md`); el bloque llamativo es la
 * variante explícita del momento de riesgo y se anima una sola vez.
 */
export function AlertaClinica({
  tipo,
  detalle,
  forma = "linea",
  tamano = "normal",
  nota,
  sinTitulo = false,
  className,
}: PropsAlertaClinica) {
  const texto = detalle ? `${textos[tipo]}: ${detalle}` : textos[tipo];
  if (forma === "linea") {
    return (
      <span
        title={texto}
        className={clases(
          "inline-flex max-w-full min-w-0 items-center gap-1 font-semibold text-rojo-texto",
          tamano === "chico" ? "text-pie" : "text-subencabezado",
          className,
        )}
      >
        <SimboloLinea tipo={tipo} />
        <span className="sr-only">{textos[tipo]}: </span>
        <span className="truncate">{detalle ?? textos[tipo]}</span>
      </span>
    );
  }
  if (forma === "franja") {
    // Momento de riesgo, en su versión compacta (preparar la cirugía de mañana): franja tenue
    // con borde rojo y texto en una línea. Sin animación.
    return (
      <p
        role="note"
        className={clases(
          "esquina-continua flex min-w-0 items-center gap-2 rounded-[0.75rem] border border-[color-mix(in_srgb,var(--color-clinica)_55%,transparent)] bg-rojo-suave px-3 py-2 text-subencabezado font-semibold text-rojo-texto",
          className,
        )}
      >
        <SimboloLinea tipo={tipo} />
        <span className="sr-only">{textos[tipo]}: </span>
        <span className="min-w-0">
          {detalle ?? textos[tipo]}
          {nota ? <span className="font-normal"> · {nota}</span> : null}
        </span>
      </p>
    );
  }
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
  if (forma === "icono") {
    return (
      <span
        role="img"
        aria-label={texto}
        title={sinTitulo ? undefined : texto}
        className={clases("inline-flex", className)}
      >
        <span
          className={clases(
            "inline-flex shrink-0 items-center justify-center bg-clinica text-white",
            tamano === "chico" ? "size-[18px] rounded-[5px]" : "size-6 rounded-[7px]",
          )}
        >
          <Simbolo tipo={tipo} />
        </span>
      </span>
    );
  }
  return (
    <span
      className={clases(
        "inline-flex max-w-full items-center gap-2 rounded-full bg-clinica py-1 pr-3.5 pl-1 text-white",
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
