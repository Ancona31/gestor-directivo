/**
 * Otro servicio: manejo conjunto o pasa a su cargo (Ángel, 4 dic; 0555–0559;
 * docs/especificacion/origen/otro-servicio-conjunto-e-ingreso.md).
 *
 * «Si está a cargo de otro servicio, con manejo conjunto con ortopedia, se queda en el censo; pero si
 * pasa a cargo de Interna o de otro servicio saldrá del censo, es decir un egreso.»
 *
 *  · Manejo conjunto: una MARCA del paciente (no un pendiente). Sigue en el censo; no impide «Dar de
 *    alta». Se concluye: «Ortopedia termina: pasa a cargo de X» (egreso por cambio de servicio) o
 *    «Ya no hay manejo conjunto» (sigue en Ortopedia).
 *  · Pasa a su cargo: egreso con tipo propio (`cambio_servicio`), con el servicio que lo recibe y, si
 *    aplica, su cama. Sin «¿Cómo se va?»: sigue en el hospital.
 *  · Ingreso «De otro servicio»: pasa a cargo de Ortopedia (en su cama o en una nueva) o
 *    interconsulta (entra con la marca). Quien egresó por cambio de servicio y vuelve es reingreso.
 * Puro, sin red.
 */

/** La marca vigente, como la lee el censo (app.censo_filas, 0557). */
export interface ManejoConjunto {
  id: string;
  /** El otro servicio, por su nombre («Medicina Interna»). */
  servicio: string;
  motivo: string | null;
  origen: "pasa" | "ingreso" | "migrado";
  /** Desde cuándo (ISO). */
  desde: string;
  /** Quién lo inició (nombre), si se sabe. */
  por?: string | null;
}

/** «Manejo conjunto · Medicina Interna». */
export function textoManejoConjunto(m: Pick<ManejoConjunto, "servicio">): string {
  return `Manejo conjunto · ${m.servicio}`;
}

/** El motivo, sin repetir «manejo conjunto» (que es lo que ya dice la marca). */
export function motivoManejoConjunto(m: Pick<ManejoConjunto, "motivo">): string | null {
  const t = m.motivo?.trim();
  if (!t || t.toLowerCase() === "manejo conjunto") return null;
  return t;
}

/** El tipo de egreso por cambio de servicio (0555). */
export const EGRESO_CAMBIO_SERVICIO = "cambio_servicio" as const;

/** «Pasa a Medicina Interna · cama MI-214» (egresos de hoy, entrega, aviso). */
export function textoEgresoCambioServicio(destino: string | null, cama?: string | null): string {
  const s = destino?.trim();
  const c = cama?.trim();
  return [s ? `Pasa a ${s}` : "Pasa a otro servicio", c ? `cama ${c}` : null]
    .filter(Boolean)
    .join(" · ");
}

// ── Concluir el manejo conjunto ────────────────────────────────────────────────
export type SalidaConjunto = "pasa_a_cargo" | "sin_manejo_conjunto";

/** Las dos salidas de «Concluir manejo conjunto», con sus palabras. */
export function opcionesConcluir(servicio: string): {
  valor: SalidaConjunto;
  titulo: string;
  descripcion: string;
}[] {
  return [
    {
      valor: "pasa_a_cargo",
      titulo: `Ortopedia termina: pasa a cargo de ${servicio}`,
      descripcion: "Egreso por cambio de servicio · sale del censo",
    },
    {
      valor: "sin_manejo_conjunto",
      titulo: "Ya no hay manejo conjunto",
      descripcion: "Se quita la marca · sigue en Ortopedia",
    },
  ];
}

/** Dirección del egreso por cambio de servicio, con el servicio ya elegido si se sabe. */
export function rutaPasaASuCargo(estanciaId: string, servicio?: string | null): string {
  const q = new URLSearchParams({ tipo: EGRESO_CAMBIO_SERVICIO });
  if (servicio?.trim()) q.set("servicio", servicio.trim());
  return `/censo/${estanciaId}/egreso?${q.toString()}`;
}

// ── Ingreso «De otro servicio» ─────────────────────────────────────────────────
/** ¿Quién lo lleva? Pasa a cargo de Ortopedia, o interconsulta en manejo conjunto. */
export type CargoOtroServicio = "ortopedia" | "conjunto";

export const OPCIONES_CARGO: readonly {
  valor: CargoOtroServicio;
  titulo: string;
  descripcion: string;
}[] = [
  {
    valor: "ortopedia",
    titulo: "Pasa a cargo de Ortopedia",
    descripcion: "Deja de estar a cargo del otro servicio",
  },
  {
    valor: "conjunto",
    titulo: "Interconsulta · manejo conjunto",
    descripcion: "Sigue a cargo de ellos; Ortopedia lo valora y lo resuelve",
  },
];

/** La vuelta de quien egresó por cambio de servicio: a dónde se fue (para precargar). */
export interface VueltaDeOtroServicio {
  servicio: string;
  cama: string | null;
}

/**
 * Si su último egreso de Ortopedia fue «pasa a otro servicio», de dónde viene ahora: el servicio y
 * la cama a donde se fue. null si salió de otra forma.
 */
export function vueltaDeOtroServicio(u: {
  egresoTipo?: string | null;
  egresoDestino?: string | null;
  egresoCamaDestino?: string | null;
}): VueltaDeOtroServicio | null {
  if (u.egresoTipo !== EGRESO_CAMBIO_SERVICIO) return null;
  const servicio = u.egresoDestino?.trim();
  if (!servicio) return null;
  return { servicio, cama: u.egresoCamaDestino?.trim() || null };
}
