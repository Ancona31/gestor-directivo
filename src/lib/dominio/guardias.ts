/**
 * Guardias de residentes: espejo de dominio de 0174 (app.dia_de_guardia, app.guardia_del_dia,
 * app.cobertura_guardia y el relevo de app.guardia_en). Mismas reglas y los mismos casos de
 * prueba que supabase/tests/170_residentes_guardias.sql.
 *
 * - Día de guardia: de 07:00 a 07:00 de Mérida; se nombra por la fecha en que empieza.
 * - Guardia del día: la fila de rotación vigente (la de "desde" más reciente que no sea posterior;
 *   antes de todas, la primera), en orden fijo y sin saltar: orden[(día − ancla) mod n], con
 *   módulo positivo. El ancla (0186) es solo la fase: el ciclo se extiende hacia adelante y hacia
 *   atrás («Las guardias en Argus arrancan el 1 dic con la B»).
 * - Quién cubre: los residentes activos asignados a esa guardia ese día, con rotación vigente; quien
 *   tiene una ausencia ese día no cubre: "falta", con su motivo.
 * - Relevo: el corte de las 07:00 más cercano (de 19:00 a 19:00); entrega la guardia del día
 *   anterior al corte y recibe la del día del corte.
 */
import { fechaMerida } from "./fechas";

const HORA = 3_600_000;

/** Día de guardia (AAAA-MM-DD) de un instante. */
export function diaDeGuardia(instante: Date): string {
  return fechaMerida(new Date(instante.getTime() - 7 * HORA));
}

/** Día del corte de las 07:00 más cercano al instante (el relevo de la entrega). */
export function diaDelRelevo(instante: Date): string {
  return fechaMerida(new Date(instante.getTime() + 5 * HORA));
}

/** Suma días a una fecha AAAA-MM-DD (calendario, sin zona). */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Días entre dos fechas AAAA-MM-DD (b − a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / (24 * HORA));
}

export interface Rotacion {
  /** Día desde el que rige la fila. */
  desde: string;
  /** Día que cubre orden[0] (fase del ciclo); sin ancla, "desde". */
  ancla?: string | null;
  orden: string[];
}

/** Módulo siempre positivo (el ciclo hacia atrás). */
const modulo = (a: number, n: number) => ((a % n) + n) % n;

/** Id de la guardia que cubre un día, o null si no hay rotación. */
export function guardiaDelDia(rotaciones: readonly Rotacion[], dia: string): string | null {
  const conOrden = rotaciones.filter((r) => r.orden.length > 0);
  const vigente =
    conOrden.filter((r) => r.desde <= dia).sort((a, b) => (a.desde < b.desde ? 1 : -1))[0] ??
    // Antes de la primera fila: la misma rotación hacia atrás.
    [...conOrden].sort((a, b) => (a.desde < b.desde ? -1 : 1))[0];
  if (!vigente) return null;
  return guardiaPorAncla(vigente.orden, vigente.ancla ?? vigente.desde, dia);
}

/** Guardia de `dia` en un ciclo cuyo orden[0] cubre `ancla` (hacia adelante y hacia atrás). */
export function guardiaPorAncla<T>(orden: readonly T[], ancla: string, dia: string): T {
  return orden[modulo(diasEntre(ancla, dia), orden.length)];
}

/** El mismo ciclo empezando k lugares después (k en cualquier signo). */
export function rotarOrden<T>(orden: readonly T[], k: number): T[] {
  if (!orden.length) return [];
  const i = modulo(k, orden.length);
  return [...orden.slice(i), ...orden.slice(0, i)];
}

/**
 * Orden para guardar con un ancla: `ordenDesdeHoy[0]` cubre `hoy`; devuelve el mismo ciclo con
 * orden[0] en el día `ancla` (así la fecha del ancla que ve el jefe no cambia).
 */
export function ordenDesdeAncla<T>(ordenDesdeHoy: readonly T[], hoy: string, ancla: string): T[] {
  return rotarOrden(ordenDesdeHoy, diasEntre(hoy, ancla));
}

export interface AsignacionGuardia {
  residenteId: string;
  guardiaId: string;
  desde: string;
  hasta: string | null;
}

export interface ResidenteGuardia {
  id: string;
  nombre: string;
  grado: string | null;
  activo: boolean;
  finRotacion: string | null;
}

export interface AusenciaGuardia {
  personaId: string;
  tipo: string;
  desde: string;
  hasta: string;
}

export interface Cobertura {
  cubren: ResidenteGuardia[];
  faltan: (ResidenteGuardia & { motivo: string; hasta: string })[];
}

const porGrado = (a: ResidenteGuardia, b: ResidenteGuardia) =>
  (b.grado ?? "").localeCompare(a.grado ?? "") || a.nombre.localeCompare(b.nombre, "es");

/** Quién cubre la guardia `guardiaId` el día `dia` y quién falta por ausencia. */
export function cobertura(
  guardiaId: string | null,
  dia: string,
  asignaciones: readonly AsignacionGuardia[],
  residentes: readonly ResidenteGuardia[],
  ausencias: readonly AusenciaGuardia[],
): Cobertura {
  if (!guardiaId) return { cubren: [], faltan: [] };
  const ids = new Set(
    asignaciones
      .filter(
        (a) => a.guardiaId === guardiaId && a.desde <= dia && (a.hasta === null || a.hasta >= dia),
      )
      .map((a) => a.residenteId),
  );
  const miembros = residentes.filter(
    (r) => ids.has(r.id) && r.activo && (r.finRotacion === null || r.finRotacion >= dia),
  );
  const cubren: ResidenteGuardia[] = [];
  const faltan: Cobertura["faltan"] = [];
  for (const r of miembros) {
    const ausencia = ausencias.find(
      (a) => a.personaId === r.id && a.desde <= dia && dia <= a.hasta,
    );
    if (ausencia) faltan.push({ ...r, motivo: ausencia.tipo, hasta: ausencia.hasta });
    else cubren.push(r);
  }
  return { cubren: cubren.sort(porGrado), faltan: faltan.sort(porGrado) };
}

/** Días de guardia de quien entrega y de quien recibe en el relevo más cercano al instante. */
export function diasDelRelevo(instante: Date): { entrega: string; recibe: string } {
  const recibe = diaDelRelevo(instante);
  return { entrega: sumarDias(recibe, -1), recibe };
}

/** "R2 · Guardia A" (lo que acompaña al nombre de un residente); null si no hay nada que decir. */
export function detalleResidente(grado: string | null, guardia: string | null): string | null {
  const partes = [grado, guardia ? `Guardia ${guardia}` : null].filter(Boolean);
  return partes.length ? partes.join(" · ") : null;
}

/** Orden que hace que `primera` cubra el día de arranque, conservando el ciclo. */
export function ordenQueEmpiezaEn(orden: readonly string[], primera: string): string[] {
  const i = orden.indexOf(primera);
  return i < 0 ? [...orden] : [...orden.slice(i), ...orden.slice(0, i)];
}

/** Nombres sugeridos para las guardias nuevas: A, B, C… sin repetir los existentes. */
export function siguienteNombreGuardia(existentes: readonly string[]): string {
  const usadas = new Set(existentes.map((n) => n.trim().toUpperCase()));
  for (let i = 0; i < 26; i++) {
    const letra = String.fromCharCode(65 + i);
    if (!usadas.has(letra)) return letra;
  }
  return `G${existentes.length + 1}`;
}

/** «Hoy cubre la A; mañana, la B». Antes de las 07:00 el relevo es hoy mismo. Sin rotación, eso dice. */
export function quienCubre(
  cubre: string | null | undefined,
  sigue: string | null | undefined,
  relevoHoy: boolean,
): string {
  if (!cubre) return "Sin rotación";
  if (!sigue) return `Hoy cubre la ${cubre}`;
  return relevoHoy
    ? `Cubre la ${cubre}; hoy a las 07:00, la ${sigue}`
    : `Hoy cubre la ${cubre}; mañana, la ${sigue}`;
}

/**
 * Los residentes por guardia, en el orden del catálogo: en cada una, quienes la integran hoy y, después, quienes entran a
 * ella sin tener otra (`cuenta` son solo los de hoy). «Sin guardia» va primero y solo si a alguien le falta. Una guardia
 * vacía sale si está activa y `vacias`.
 */
export function gruposPorGuardia<
  P extends { guardia: { id: string } | null; proximaGuardia: { id: string } | null },
  G extends { id: string; activa: boolean },
>(
  personas: readonly P[],
  guardias: readonly G[],
  vacias = true,
): { guardia: G | null; personas: P[]; cuenta: number }[] {
  const sin = personas.filter((p) => !p.guardia && !p.proximaGuardia);
  return [
    ...(sin.length ? [{ guardia: null, personas: sin, cuenta: sin.length }] : []),
    ...guardias.flatMap((guardia) => {
      const hoy = personas.filter((p) => p.guardia?.id === guardia.id);
      const entran = personas.filter((p) => !p.guardia && p.proximaGuardia?.id === guardia.id);
      return hoy.length || entran.length || (vacias && guardia.activa)
        ? [{ guardia, personas: [...hoy, ...entran], cuenta: hoy.length }]
        : [];
    }),
  ];
}
