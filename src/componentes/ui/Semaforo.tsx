import { clases } from "./clases";

export type EstadoSemaforo = "verde" | "amarillo" | "rojo" | "gris";

export const textosSemaforo: Record<EstadoSemaforo, string> = {
  verde: "Listo",
  amarillo: "Le falta algo",
  rojo: "No operable",
  gris: "Sin datos",
};

const estilos: Record<EstadoSemaforo, { punto: string; suave: string }> = {
  verde: { punto: "bg-verde", suave: "bg-verde-suave text-verde-texto" },
  amarillo: { punto: "bg-amarillo", suave: "bg-amarillo-suave text-amarillo-texto" },
  rojo: { punto: "bg-rojo", suave: "bg-rojo-suave text-rojo-texto" },
  gris: { punto: "bg-gris", suave: "bg-gris-suave text-gris-texto" },
};

/**
 * Símbolos rellenos al estilo SF Symbols. Cada estado tiene silueta propia
 * (círculo, triángulo, octágono, círculo con raya) además del color.
 */
const rellenos: Record<EstadoSemaforo, string> = {
  verde: "text-verde",
  amarillo: "text-amarillo",
  rojo: "text-rojo",
  gris: "text-gris",
};
const glifos: Record<EstadoSemaforo, string> = {
  verde: "text-sobre-verde",
  amarillo: "text-sobre-amarillo",
  rojo: "text-sobre-rojo",
  gris: "text-sobre-gris",
};

export function SimboloSemaforo({
  estado,
  className,
}: {
  estado: EstadoSemaforo;
  className?: string;
}) {
  const trazo = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={clases("shrink-0", className)}>
      <g className={rellenos[estado]} fill="currentColor">
        {estado === "verde" || estado === "gris" ? <circle cx="12" cy="12" r="11" /> : null}
        {estado === "amarillo" ? (
          <path d="M10.2 2.6a2.1 2.1 0 0 1 3.6 0l9.4 16.6a2.1 2.1 0 0 1-1.8 3.1H2.6a2.1 2.1 0 0 1-1.8-3.1Z" />
        ) : null}
        {estado === "rojo" ? <path d="M7.6 1h8.8L23 7.6v8.8L16.4 23H7.6L1 16.4V7.6Z" /> : null}
      </g>
      <g className={glifos[estado]} {...trazo}>
        {estado === "verde" ? <path d="m7 12.4 3.3 3.3L17 9" /> : null}
        {estado === "amarillo" ? <path d="M12 9v5M12 18.2v.01" /> : null}
        {estado === "rojo" ? <path d="m8.2 8.2 7.6 7.6M15.8 8.2l-7.6 7.6" /> : null}
        {estado === "gris" ? <path d="M7.5 12h9" /> : null}
      </g>
    </svg>
  );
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
export function Semaforo({
  estado,
  etiqueta,
  faltantes,
  forma = "pastilla",
  className,
}: PropsSemaforo) {
  const texto = etiqueta ?? textosSemaforo[estado];
  const listaFaltantes = faltantes && faltantes.length > 0 ? faltantes : null;
  const textoAccesible = listaFaltantes
    ? `${texto}. Le falta: ${listaFaltantes.join(", ")}`
    : texto;

  if (forma === "punto") {
    return (
      <span
        role="img"
        aria-label={`Semáforo: ${textoAccesible}`}
        title={textoAccesible}
        className={clases("inline-flex size-6 shrink-0", className)}
      >
        <SimboloSemaforo estado={estado} className="size-full" />
      </span>
    );
  }

  const pastilla = (
    <span
      className={clases(
        "inline-flex min-h-7 items-center gap-1.5 rounded-full py-1 pr-3 pl-1.5 text-pie font-semibold whitespace-nowrap",
        estilos[estado].suave,
        forma === "pastilla" && className,
      )}
    >
      <SimboloSemaforo estado={estado} className="size-[18px]" />
      <span>
        <span className="sr-only">Semáforo: </span>
        {texto}
        {forma === "pastilla" && listaFaltantes ? (
          <span className="sr-only">. Le falta: {listaFaltantes.join(", ")}</span>
        ) : null}
      </span>
    </span>
  );

  if (forma === "pastilla") return pastilla;

  return (
    <div className={clases("flex flex-col items-start gap-2", className)}>
      {pastilla}
      {listaFaltantes ? (
        <div className="w-full text-subencabezado text-texto">
          <p className="text-pie font-semibold text-texto-secundario uppercase">Le falta</p>
          <ul className="mt-1.5 flex list-none flex-col pl-0">
            {listaFaltantes.map((f) => (
              <li
                key={f}
                className="flex items-center gap-2.5 border-b border-separador py-2 last:border-b-0"
              >
                <span
                  aria-hidden="true"
                  className={clases("size-2 shrink-0 rounded-full", estilos[estado].punto)}
                />
                <span>{f}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
