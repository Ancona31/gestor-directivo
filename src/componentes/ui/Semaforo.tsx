import { clases } from "./clases";

export type EstadoSemaforo = "verde" | "amarillo" | "rojo" | "gris";

export const textosSemaforo: Record<EstadoSemaforo, string> = {
  verde: "Listo",
  amarillo: "Le falta algo",
  rojo: "No operable",
  gris: "Sin datos",
};

const estilos: Record<EstadoSemaforo, { punto: string; suave: string }> = {
  verde: { punto: "bg-verde text-sobre-verde", suave: "bg-verde-suave text-verde-texto border-verde-borde" },
  amarillo: {
    punto: "bg-amarillo text-sobre-amarillo",
    suave: "bg-amarillo-suave text-amarillo-texto border-amarillo-borde",
  },
  rojo: { punto: "bg-rojo text-sobre-rojo", suave: "bg-rojo-suave text-rojo-texto border-rojo-borde" },
  gris: { punto: "bg-gris text-sobre-gris", suave: "bg-gris-suave text-gris-texto border-gris-borde" },
};

/** Cada estado tiene su propia forma de ícono, para no depender del color. */
function Simbolo({ estado }: { estado: EstadoSemaforo }) {
  const comun = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 3.2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "size-[62%]",
  };
  switch (estado) {
    case "verde":
      return (
        <svg {...comun}>
          <path d="M5 12.5 10 17.5 19 7" />
        </svg>
      );
    case "amarillo":
      return (
        <svg {...comun}>
          <path d="M12 5v8.5M12 19v.01" />
        </svg>
      );
    case "rojo":
      return (
        <svg {...comun}>
          <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
        </svg>
      );
    case "gris":
      return (
        <svg {...comun}>
          <path d="M6 12h12" />
        </svg>
      );
  }
}

export interface PropsSemaforo {
  estado: EstadoSemaforo;
  /** Texto visible. Por omisión: Listo / Le falta algo / No operable / Sin datos. */
  etiqueta?: string;
  /** Lo que falta para estar en verde. Se muestra como "Le falta: …". */
  faltantes?: string[];
  /**
   * punto: solo el círculo con símbolo (el texto queda para lector de pantalla
   *        y como tooltip) · pastilla: círculo + texto · detalle: pastilla y
   *        lista de faltantes debajo.
   */
  forma?: "punto" | "pastilla" | "detalle";
  className?: string;
}

/**
 * Semáforo de estado. Nunca depende solo del color: cada estado tiene forma
 * propia y texto (visible o accesible).
 */
export function Semaforo({ estado, etiqueta, faltantes, forma = "pastilla", className }: PropsSemaforo) {
  const texto = etiqueta ?? textosSemaforo[estado];
  const listaFaltantes = faltantes && faltantes.length > 0 ? faltantes : null;
  const textoAccesible = listaFaltantes ? `${texto}. Le falta: ${listaFaltantes.join(", ")}` : texto;

  if (forma === "punto") {
    return (
      <span
        role="img"
        aria-label={`Semáforo: ${textoAccesible}`}
        title={textoAccesible}
        className={clases("inline-flex size-6 shrink-0 items-center justify-center rounded-full", estilos[estado].punto, className)}
      >
        <Simbolo estado={estado} />
      </span>
    );
  }

  const pastilla = (
    <span
      className={clases(
        "inline-flex min-h-7 items-center gap-1.5 rounded-full border py-0.5 pr-3 pl-1 text-nota font-semibold",
        estilos[estado].suave,
        forma === "pastilla" && className,
      )}
    >
      <span className={clases("inline-flex size-5 shrink-0 items-center justify-center rounded-full", estilos[estado].punto)}>
        <Simbolo estado={estado} />
      </span>
      <span>
        <span className="sr-only">Semáforo: </span>
        {texto}
        {forma === "pastilla" && listaFaltantes ? <span className="sr-only">. Le falta: {listaFaltantes.join(", ")}</span> : null}
      </span>
    </span>
  );

  if (forma === "pastilla") return pastilla;

  return (
    <div className={clases("flex flex-col items-start gap-2", className)}>
      {pastilla}
      {listaFaltantes ? (
        <div className="text-nota text-texto">
          <p className="font-semibold">Le falta:</p>
          <ul className="mt-1 flex list-none flex-col gap-1 pl-0">
            {listaFaltantes.map((f) => (
              <li key={f} className="flex items-start gap-2">
                <span aria-hidden="true" className={clases("mt-[0.45em] size-1.5 shrink-0 rounded-full", estilos[estado].punto)} />
                <span>{f}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
