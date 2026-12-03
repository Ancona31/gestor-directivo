import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";

export type TonoIndicador =
  "verde" | "amarillo" | "naranja" | "rojo" | "gris" | "indigo" | "acento";

const fondos: Record<TonoIndicador, string> = {
  verde: "bg-verde-suave text-verde-texto",
  amarillo: "bg-amarillo-suave text-amarillo-texto",
  naranja: "bg-naranja-suave text-naranja-texto",
  rojo: "bg-rojo-suave text-rojo-texto",
  gris: "bg-gris-suave text-gris-texto",
  indigo:
    "bg-[color-mix(in_srgb,var(--color-sistema-indigo)_16%,var(--color-superficie))] text-[color-mix(in_srgb,var(--color-sistema-indigo)_80%,var(--color-texto))]",
  acento: "bg-acento-suave text-acento",
};
const solidos: Record<TonoIndicador, string> = {
  verde: "bg-verde text-sobre-verde",
  amarillo: "bg-amarillo text-sobre-amarillo",
  naranja: "bg-naranja text-sobre-naranja",
  rojo: "bg-rojo text-sobre-rojo",
  gris: "bg-gris text-sobre-gris",
  indigo: "bg-sistema-indigo text-white",
  acento: "bg-acento-solido text-sobre-acento",
};

export interface PropsIndicador {
  icono: NombreIcono;
  texto: string;
  tono?: TonoIndicador;
  /** Solo el ícono (el texto queda accesible y como tooltip). */
  soloIcono?: boolean;
  /**
   * Un solo pulso alrededor del ícono al aparecer (anillo que se expande una vez; nada con
   * movimiento reducido). Jerarquía visual 29-nov: nada late de forma continua.
   */
  latido?: boolean;
  /** Contorno punteado: "falta algo" (p. ej. cama en espera de asignación). */
  punteado?: boolean;
  /** Sin el `title` del navegador: lo explica una BurbujaIcono alrededor. */
  sinTitulo?: boolean;
  className?: string;
}

/**
 * Indicador de estado con ícono en recuadro de color + texto: "sin actualizar
 * hoy", "traslado a otra unidad", "cama en espera", "listo para alta · 2 días"…
 * Nunca depende solo del color: ícono propio y texto.
 */
export function Indicador({
  icono,
  texto,
  tono = "gris",
  soloIcono,
  latido,
  punteado,
  sinTitulo = false,
  className,
}: PropsIndicador) {
  const cuadro = (
    <span
      aria-hidden="true"
      className={clases(
        "relative inline-flex size-[22px] shrink-0 items-center justify-center rounded-[7px]",
        punteado ? "border-[1.5px] border-dashed border-current bg-transparent" : solidos[tono],
      )}
    >
      <Icono nombre={icono} tamano={14} grosor={2.4} />
      {latido ? (
        <span className="alerta-pulso" style={{ ["--pulso-color" as string]: "currentColor" }} />
      ) : null}
    </span>
  );
  if (soloIcono) {
    return (
      <span
        role="img"
        aria-label={texto}
        title={sinTitulo ? undefined : texto}
        className={clases("inline-flex", punteado && fondos[tono].split(" ")[1], className)}
      >
        {cuadro}
      </span>
    );
  }
  return (
    <span
      className={clases(
        "inline-flex h-7 items-center gap-1.5 rounded-full py-0.5 pr-3 pl-1 text-pie font-semibold whitespace-nowrap",
        fondos[tono],
        className,
      )}
    >
      {cuadro}
      {texto}
    </span>
  );
}

export interface PropsRelojFractura {
  /** Horas desde el ingreso a piso. */
  horas: number;
  /** Umbrales (de fábrica 24 h amarillo, 48 h rojo). */
  amarillo?: number;
  rojo?: number;
  tamano?: number;
}

/**
 * Reloj de fractura de cadera: anillo que se llena hacia el umbral rojo y
 * cambia verde → amarillo → rojo. Texto "31 h" al centro y etiqueta accesible.
 */
export function RelojFractura({
  horas,
  amarillo = 24,
  rojo = 48,
  tamano = 56,
}: PropsRelojFractura) {
  const estado = horas >= rojo ? "rojo" : horas >= amarillo ? "amarillo" : "verde";
  const color = { verde: "text-verde", amarillo: "text-amarillo", rojo: "text-rojo" }[estado];
  const r = 21;
  const c = 2 * Math.PI * r;
  const fraccion = Math.min(1, horas / rojo);
  const texto = `Fractura de cadera: ${horas} h desde el ingreso a piso (${estado === "verde" ? "en tiempo" : estado === "amarillo" ? "más de 24 h" : "más de 48 h"})`;
  return (
    <span
      role="img"
      aria-label={texto}
      title={texto}
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: tamano, height: tamano }}
    >
      <svg viewBox="0 0 50 50" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle
          cx="25"
          cy="25"
          r={r}
          fill="none"
          stroke="var(--color-relleno-fuerte)"
          strokeWidth="5"
        />
        <circle
          cx="25"
          cy="25"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={`${c * fraccion} ${c}`}
          className={clases(
            color,
            "transition-[stroke-dasharray] duration-(--duracion-lenta) ease-resorte",
          )}
        />
      </svg>
      <span
        className={clases(
          "relative text-pie font-bold tabular-nums",
          estado === "rojo"
            ? "text-rojo-texto"
            : estado === "amarillo"
              ? "text-amarillo-texto"
              : "text-verde-texto",
        )}
      >
        {horas}
        <span className="text-leyenda-2 font-semibold">h</span>
      </span>
    </span>
  );
}
