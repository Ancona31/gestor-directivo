/**
 * "Fuera de la unidad" (docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md,
 * última sección): un paciente internado sale a un estudio, interconsulta o procedimiento en otra
 * unidad y regresa. Al salir se decide si su cama se guarda (apartada: sigue ocupada) o se libera
 * (0191: queda libre para otro paciente; él sigue en el censo, fuera y sin cama). La salida abierta
 * viene en la fila del censo (`fuera`, 0167) y el historial en `salidas_unidad`.
 *
 * Una sola forma de decirlo en todas las pantallas: "Fuera · Estudio en HGZ 1 · desde 10:30". La
 * antigüedad se mide desde la hora de salida y la alerta usa la misma regla que los pendientes
 * (`pasaDelUmbral`) con su propio umbral (banderas.censo.fuera_alerta_horas, de fábrica 8 h). Puro:
 * los instantes entran como ISO o Date.
 */
import { instanteDePared } from "../corte-guardia";
import { fechaEnZona, paredEnZona } from "../fechas";
import { ahoraDelServidor } from "../reloj";
import { sumarDias } from "./alta";
import { duracionCorta, haceCuanto, pasaDelUmbral } from "./antiguedad";
import { camaAjena } from "./reglas";
import type { ViaIngreso } from "./tipos";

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
  /** 0191: la cama que se liberó (al salir o después); null si se guardó. */
  cama_liberada?: string | null;
  cama_liberada_en?: string | null;
  cama_liberada_por?: { id: string; nombre: string | null } | null;
  /** 0191: la cama que tomó al regresar porque la suya se había liberado. */
  cama_al_regresar?: string | null;
}

/** Lo de la fila del censo que decide si está fuera sin cama. */
export interface FilaFuera {
  fuera?: Pick<SalidaDeUnidad, "salio_en"> | null;
  cama: string | null;
  cama_ajena?: boolean | null;
  via_ingreso: ViaIngreso;
}

/**
 * Fuera de la unidad y sin cama (se liberó, o ya estaba en espera): no ocupa cama ni espera cama
 * mientras está fuera (misma regla que app.fuera_sin_cama).
 */
export function fueraSinCama(f: FilaFuera): boolean {
  return !!f.fuera && f.cama === null && !camaAjena(f);
}

/** "Fuera · 3 · sin cama 2" (tablero y Hoy en el piso): cuántos fuera y cuántos de ellos sin cama. */
export function cuentaFuera(filas: readonly FilaFuera[]): { total: number; sinCama: number } {
  const fuera = filas.filter((f) => f.fuera);
  return { total: fuera.length, sinCama: fuera.filter(fueraSinCama).length };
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

/** "10:30" si es de hoy, "ayer 23:40" o "28 nov 23:40" (zona de la unidad). */
export function horaCorta(
  iso: string | Date,
  ahora: string | Date = ahoraDelServidor(),
  zona?: string | null,
): string {
  const pared = paredEnZona(new Date(iso), zona);
  const hoy = fechaEnZona(new Date(ahora), zona);
  const ayer = sumarDias(hoy, -1);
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

/** La marca sobria: "Fuera · Estudio en HGZ 1 · desde 10:30" (y " · sin cama" si no tiene). */
export function textoFuera(
  s: Pick<SalidaDeUnidad, "motivo" | "motivo_texto" | "destino" | "salio_en">,
  ahora: string | Date = ahoraDelServidor(),
  sinCama = false,
  zona?: string | null,
): string {
  return `Fuera · ${queYDonde(s)} · desde ${horaCorta(s.salio_en, ahora, zona)}${sinCama ? " · sin cama" : ""}`;
}

/**
 * Lo de su cama mientras está fuera, para la ficha y la entrega: "cama 104 apartada", "su cama 104
 * se liberó" o "sin cama". `cama` es la de la estancia ahora.
 */
export function textoCamaFuera(
  s: Pick<SalidaDeUnidad, "cama_liberada">,
  cama: string | null,
): string {
  if (cama) return `cama ${cama} apartada`;
  if (s.cama_liberada) return `su cama ${s.cama_liberada} se liberó`;
  return "sin cama";
}

/** ¿Se puede deshacer la liberación de su cama? (10 minutos desde que se liberó). */
export function liberacionDeshacible(
  s: Pick<SalidaDeUnidad, "cama_liberada_en" | "cierre">,
  ahora: string | Date = ahoraDelServidor(),
): boolean {
  if (!s.cama_liberada_en || s.cierre) return false;
  return new Date(ahora).getTime() - Date.parse(s.cama_liberada_en) < 10 * 60_000;
}

/** ¿Lleva fuera más del umbral? (misma regla que los pendientes antiguos). */
export function fueraPasaDelUmbral(
  s: Pick<SalidaDeUnidad, "salio_en"> | null | undefined,
  umbralHoras: number = UMBRAL_FUERA_FABRICA,
  ahora: string | Date = ahoraDelServidor(),
): boolean {
  if (!s) return false;
  const umbral =
    Number.isFinite(umbralHoras) && umbralHoras > 0 ? umbralHoras : UMBRAL_FUERA_FABRICA;
  return pasaDelUmbral(s.salio_en, umbral, ahora);
}

/** "hace 3 h" desde la salida. */
export function haceCuantoFuera(
  s: Pick<SalidaDeUnidad, "salio_en">,
  ahora: string | Date = ahoraDelServidor(),
): string {
  return haceCuanto(s.salio_en, ahora);
}

/** Cuánto estuvo fuera una salida cerrada ("2 h", "45 min"); "" si sigue fuera. */
export function duracionSalida(s: Pick<SalidaDeUnidad, "salio_en" | "cerrada_en">): string {
  return s.cerrada_en ? duracionCorta(s.salio_en, s.cerrada_en) : "";
}

/**
 * Una hora escrita ("23:40") al instante MÁS RECIENTE que no sea futuro con esa hora de pared en
 * la zona de la unidad: a las 00:10, "23:40" es la de ayer. Con un minuto de holgura ("ahora" redondeado).
 * null si no es una hora válida.
 */
export function instanteDeHoraPasada(
  hhmm: string,
  ahora: Date = ahoraDelServidor(),
  zona?: string | null,
): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  const hoy = fechaEnZona(ahora, zona);
  const hora = `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  let t = instanteDePared(hoy, hora, zona);
  if (t.getTime() > ahora.getTime() + 60_000) {
    const ayer = sumarDias(hoy, -1);
    t = instanteDePared(ayer, hora, zona);
  }
  return t.toISOString();
}

/** Salidas de la unidad que ocurrieron (historial): "Estudio en HGZ 1 · 30 nov 10:30–12:45 · 2 h". */
export function textoHistorialSalida(
  s: SalidaDeUnidad,
  ahora: string | Date = ahoraDelServidor(),
  zona?: string | null,
): string {
  const fin = s.cerrada_en ? horaCorta(s.cerrada_en, ahora, zona) : null;
  const tramo = fin
    ? `${horaCorta(s.salio_en, ahora, zona)} a ${fin}`
    : horaCorta(s.salio_en, ahora, zona);
  const dur = duracionSalida(s);
  const cierre =
    s.cierre === "egreso"
      ? "egresó estando fuera"
      : s.cierre === "otro_servicio"
        ? "pasó a otro servicio estando fuera"
        : null;
  const cama = s.cama_liberada
    ? [
        `cama ${s.cama_liberada} liberada${s.cama_liberada_en ? ` ${horaCorta(s.cama_liberada_en, ahora, zona)}` : ""}`,
        s.cama_al_regresar ? `regresó a la ${s.cama_al_regresar}` : null,
      ]
        .filter(Boolean)
        .join(", ")
    : null;
  return [tramo, dur ? `fuera ${dur}` : null, cierre, cama].filter(Boolean).join(" · ");
}
