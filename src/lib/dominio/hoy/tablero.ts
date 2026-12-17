/**
 * Resumen de piso como tablero (propuesta A, aprobada por el jefe el 16 dic): reglas puras de lo
 * que se pinta arriba (avance de la guardia de 07:00 a 07:00, marcas de hora, mosaicos) y de la
 * pestaña de Quirófano que se abre primero. Sin reloj propio: el instante es el de la lectura
 * (`generado_en`), nunca la hora del aparato.
 */

const HORA = 3_600_000;

/** Qué tanto de la guardia (de `desde` a `hasta`) ha pasado en `instante`: de 0 a 1. */
export function fraccionDeGuardia(desde: string, hasta: string, instante: string): number {
  const d = Date.parse(desde);
  const h = Date.parse(hasta);
  const t = Date.parse(instante);
  if (!Number.isFinite(d) || !Number.isFinite(t)) return 0;
  const fin = Number.isFinite(h) && h > d ? h : d + 24 * HORA;
  return Math.min(1, Math.max(0, (t - d) / (fin - d)));
}

/**
 * Las marcas de la regla de la guardia: `pasos + 1` instantes repartidos de `desde` a `hasta`
 * (de fábrica, cada 6 h: 07 · 13 · 19 · 01 · 07). La hora se escribe en la pantalla con la zona del
 * servicio; aquí solo se dice dónde va cada una.
 */
export function marcasDeGuardia(
  desde: string,
  hasta: string,
  pasos = 4,
): { fraccion: number; iso: string }[] {
  const d = Date.parse(desde);
  const h = Date.parse(hasta);
  if (!Number.isFinite(d)) return [];
  const fin = Number.isFinite(h) && h > d ? h : d + 24 * HORA;
  return Array.from({ length: pasos + 1 }, (_, i) => ({
    fraccion: i / pasos,
    iso: new Date(d + ((fin - d) * i) / pasos).toISOString(),
  }));
}

/**
 * Los sucesos de la guardia (ingresos y egresos) sobre la regla: solo los que caen dentro de la
 * guardia y ya ocurrieron a la hora de la lectura, en orden.
 */
export function sucesosEnLaRegla<T extends { en: string }>(
  sucesos: readonly T[],
  desde: string,
  hasta: string,
  instante: string,
): (T & { fraccion: number })[] {
  const d = Date.parse(desde);
  const t = Date.parse(instante);
  return sucesos
    .filter((s) => {
      const x = Date.parse(s.en);
      return Number.isFinite(x) && x >= d && (!Number.isFinite(t) || x <= t);
    })
    .map((s) => ({ ...s, fraccion: fraccionDeGuardia(desde, hasta, s.en) }))
    .filter((s) => s.fraccion <= 1)
    .sort((a, b) => a.fraccion - b.fraccion);
}

/** Las pestañas de Quirófano, en el orden de la maqueta. */
export const PESTANAS_QUIROFANO = ["manana", "programados", "listos", "les-falta"] as const;
export type PestanaQuirofano = (typeof PESTANAS_QUIROFANO)[number];

/**
 * La pestaña que se abre al entrar: la primera con algo urgente (nada rojo se queda detrás de una
 * pestaña cerrada sin que se note); si no hay, la primera que tiene algo; si todas están vacías,
 * «Mañana».
 */
export function pestanaInicial(
  p: readonly { clave: PestanaQuirofano; rojo: boolean; vacia: boolean }[],
): PestanaQuirofano {
  return (p.find((x) => x.rojo) ?? p.find((x) => !x.vacia) ?? p[0])?.clave ?? "manana";
}

/** «312 · 322 · 326 y 2 más»: las camas de una fila de Salidas, en una línea corta. */
export function camasEnLinea(camas: readonly (string | null)[], max = 4): string {
  const c = camas.map((x) => x ?? "s/c");
  if (c.length <= max) return c.join(" · ");
  return `${c.slice(0, max).join(" · ")} y ${c.length - max} más`;
}

/**
 * La ocupación del mosaico: el porcentaje (si la base dio camas) y «carga/camas». Si la base no dio
 * camas censables, solo la cifra de pacientes.
 */
export function ocupacionCompacta(o: {
  carga: number;
  camas: number | null;
  porcentaje: number | null;
}): { porcentaje: number | null; detalle: string } {
  if (!o.camas) return { porcentaje: null, detalle: o.carga === 1 ? "paciente" : "pacientes" };
  const pct =
    o.porcentaje !== null && Number.isFinite(o.porcentaje)
      ? Math.round(o.porcentaje)
      : Math.round((o.carga / o.camas) * 100);
  return { porcentaje: pct, detalle: `${o.carga}/${o.camas}` };
}
