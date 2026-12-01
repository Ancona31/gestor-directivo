/**
 * "Fuera de la unidad" (docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md,
 * última sección): un paciente internado sale a un estudio, interconsulta o procedimiento en otra
 * unidad y regresa. Su cama queda apartada (sigue ocupada); la salida abierta viene en la fila del
 * censo (`fuera`, 0167) y el historial en `salidas_unidad`.
 *
 * Una sola forma de decirlo en todas las pantallas: "Fuera · Estudio en HGZ 1 · desde 10:30". La
 * antigüedad se mide desde la hora de salida y la alerta usa la misma regla que los pendientes
 * (`pasaDelUmbral`) con su propio umbral (banderas.censo.fuera_alerta_horas, de fábrica 8 h). Puro:
 * los instantes entran como ISO o Date.
 */
import { paredMerida, instanteDesdeParedMerida } from "../fechas";
import { duracionCorta, haceCuanto, pasaDelUmbral } from "./antiguedad";

export type MotivoSalidaUnidad = "estudio" | "interconsulta" | "procedimiento" | "otro";
export type CierreSalidaUnidad = "regreso" | "egreso" | "otro_servicio" | "deshecho";

export interface SalidaDeUnidad {
  id: string;
  destino: string;
  motivo: MotivoSalidaUnidad;
  /** Solo con "otro": qué. */
  motivo_texto: string | null;
  salio_en: string;
  creado_en: string;
  /** null mientras está fuera. */
  cierre: CierreSalidaUnidad | null;
  /** Regreso: la hora en que regresó. Egreso: la del egreso. */
  cerrada_en: string | null;
  cierre_registrado_en: string | null;
  creado_por: { id: string; nombre: string | null } | null;
  cerrada_por: { id: string; nombre: string | null } | null;
}

/** Umbral de fábrica de "lleva mucho fuera" (banderas.censo.fuera_alerta_horas). */
export const UMBRAL_FUERA_FABRICA = 8;

/** Opciones de un toque del umbral en Configuración › Servicio. */
export const UMBRALES_FUERA = [4, 6, 8, 12, 24] as const;

export const ETIQUETA_MOTIVO_SALIDA: Record<MotivoSalidaUnidad, string> = {
  estudio: "Estudio",
  interconsulta: "Interconsulta",
  procedimiento: "Procedimiento",
  otro: "Otro",
};

export const MOTIVOS_SALIDA: readonly MotivoSalidaUnidad[] = [
  "estudio",
  "interconsulta",
  "procedimiento",
  "otro",
];

/** "Estudio" o lo escrito en "Otro". */
export function motivoDeSalida(s: Pick<SalidaDeUnidad, "motivo" | "motivo_texto">): string {
  return s.motivo === "otro" ? s.motivo_texto?.trim() || "Otro" : ETIQUETA_MOTIVO_SALIDA[s.motivo];
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "10:30" si es de hoy, "ayer 23:40" o "28 nov 23:40" (hora de Mérida). */
export function horaCorta(iso: string | Date, ahora: string | Date = new Date()): string {
  const pared = paredMerida(new Date(iso));
  const hoy = paredMerida(new Date(ahora)).slice(0, 10);
  const ayer = paredMerida(new Date(new Date(ahora).getTime() - 86_400_000)).slice(0, 10);
  const dia = pared.slice(0, 10);
  const hhmm = pared.slice(11, 16);
  if (dia === hoy) return hhmm;
  if (dia === ayer) return `ayer ${hhmm}`;
  return `${Number(dia.slice(8, 10))} ${MESES[Number(dia.slice(5, 7)) - 1]} ${hhmm}`;
}

/** "Estudio en HGZ 1" */
export function queYDonde(s: Pick<SalidaDeUnidad, "motivo" | "motivo_texto" | "destino">): string {
  return `${motivoDeSalida(s)} en ${s.destino}`;
}

/** La marca sobria: "Fuera · Estudio en HGZ 1 · desde 10:30". */
export function textoFuera(
  s: Pick<SalidaDeUnidad, "motivo" | "motivo_texto" | "destino" | "salio_en">,
  ahora: string | Date = new Date(),
): string {
  return `Fuera · ${queYDonde(s)} · desde ${horaCorta(s.salio_en, ahora)}`;
}

/** ¿Lleva fuera más del umbral? (misma regla que los pendientes antiguos). */
export function fueraPasaDelUmbral(
  s: Pick<SalidaDeUnidad, "salio_en"> | null | undefined,
  umbralHoras: number = UMBRAL_FUERA_FABRICA,
  ahora: string | Date = new Date(),
): boolean {
  if (!s) return false;
  const umbral =
    Number.isFinite(umbralHoras) && umbralHoras > 0 ? umbralHoras : UMBRAL_FUERA_FABRICA;
  return pasaDelUmbral(s.salio_en, umbral, ahora);
}

/** "hace 3 h" desde la salida. */
export function haceCuantoFuera(
  s: Pick<SalidaDeUnidad, "salio_en">,
  ahora: string | Date = new Date(),
): string {
  return haceCuanto(s.salio_en, ahora);
}

/** Cuánto estuvo fuera una salida cerrada ("2 h", "45 min"); "" si sigue fuera. */
export function duracionSalida(s: Pick<SalidaDeUnidad, "salio_en" | "cerrada_en">): string {
  return s.cerrada_en ? duracionCorta(s.salio_en, s.cerrada_en) : "";
}

/**
 * Una hora escrita ("23:40") al instante MÁS RECIENTE que no sea futuro con esa hora de pared en
 * Mérida: a las 00:10, "23:40" es la de ayer. Con un minuto de holgura ("ahora" redondeado).
 * null si no es una hora válida.
 */
export function instanteDeHoraPasada(hhmm: string, ahora: Date = new Date()): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  const hoy = paredMerida(ahora).slice(0, 10);
  const texto = `${hoy}T${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  let t = instanteDesdeParedMerida(texto);
  if (t.getTime() > ahora.getTime() + 60_000) t = new Date(t.getTime() - 86_400_000);
  return t.toISOString();
}

/** Salidas de la unidad que ocurrieron (historial): "Estudio en HGZ 1 · 30 nov 10:30–12:45 · 2 h". */
export function textoHistorialSalida(s: SalidaDeUnidad, ahora: string | Date = new Date()): string {
  const fin = s.cerrada_en ? horaCorta(s.cerrada_en, ahora) : null;
  const tramo = fin ? `${horaCorta(s.salio_en, ahora)} a ${fin}` : horaCorta(s.salio_en, ahora);
  const dur = duracionSalida(s);
  const cierre =
    s.cierre === "egreso"
      ? "egresó estando fuera"
      : s.cierre === "otro_servicio"
        ? "pasó a otro servicio estando fuera"
        : null;
  return [tramo, dur ? `fuera ${dur}` : null, cierre].filter(Boolean).join(" · ");
}
