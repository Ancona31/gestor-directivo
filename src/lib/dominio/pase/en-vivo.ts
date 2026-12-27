/**
 * Pase de visita en vivo (u4; Ángel, 4 dic): qué renglones resaltar cuando llegan datos frescos
 * por un cambio de OTRA persona. El aviso del canal solo dice qué paciente cambió (sin datos
 * clínicos); aquí se compara lo que había con lo que llegó, solo en esos pacientes.
 *
 * Puro.
 */

interface PacienteConPendientes {
  estancia_id: string;
  pendientes: readonly { id: string }[];
  pendientesTexto?: readonly string[];
}

/** Firma de cada pendiente abierto: id → paciente y su contenido (estado, tiempo, quién, texto). */
export type FirmasPase = ReadonlyMap<string, { estancia: string; firma: string }>;

export function firmasDePendientes(pacientes: readonly PacienteConPendientes[]): FirmasPase {
  const m = new Map<string, { estancia: string; firma: string }>();
  for (const p of pacientes)
    p.pendientes.forEach((x, i) =>
      m.set(x.id, {
        estancia: p.estancia_id,
        firma: JSON.stringify([x, p.pendientesTexto?.[i] ?? null]),
      }),
    );
  return m;
}

export interface CambiosPase {
  /** Pendientes nuevos o distintos en los pacientes que cambió otra persona. */
  renglones: ReadonlySet<string>;
  /** Esos pacientes, si algo de sus pendientes cambió (entró, cambió o salió). */
  estancias: ReadonlySet<string>;
}

export const SIN_CAMBIOS: CambiosPase = { renglones: new Set(), estancias: new Set() };

export function cambiosDePase(
  antes: FirmasPase,
  despues: FirmasPase,
  deOtros: ReadonlySet<string> | ReadonlyMap<string, unknown>,
): CambiosPase {
  if (deOtros.size === 0 || antes === despues) return SIN_CAMBIOS;
  const renglones = new Set<string>();
  const estancias = new Set<string>();
  for (const [id, d] of despues) {
    if (!deOtros.has(d.estancia)) continue;
    if (antes.get(id)?.firma !== d.firma) {
      renglones.add(id);
      estancias.add(d.estancia);
    }
  }
  // Lo que salió (otro lo cerró): el paciente cambió aunque no quede renglón que resaltar.
  for (const [id, a] of antes)
    if (deOtros.has(a.estancia) && !despues.has(id)) estancias.add(a.estancia);
  return renglones.size || estancias.size ? { renglones, estancias } : SIN_CAMBIOS;
}

/**
 * El paciente actual tras datos frescos: el mismo por su id, aunque otros entren o salgan de la
 * lista. Si ya no está (egresó, cambió de filtro por otro), se queda en el mismo lugar. El final
 * (la tarjeta «Fin») sigue siendo el final.
 */
export function indiceTrasCambio(
  antes: readonly string[],
  despues: readonly string[],
  indice: number,
): number {
  if (indice >= antes.length) return despues.length;
  const j = despues.indexOf(antes[indice]);
  return j >= 0 ? j : Math.min(indice, despues.length);
}

/**
 * La lista con quien se está viendo, aunque ya no venga en la lectura (egresó, lo reasignaron): se
 * queda después del último de antes que siga. La pantalla solo cambia de paciente cuando la persona
 * escoge a otro. Si no hace falta, devuelve la misma `despues`.
 */
export function conElQueSeVe<P extends { estancia_id: string }>(
  antes: readonly P[],
  despues: readonly P[],
  seVe: string | null,
): readonly P[] {
  const i = seVe === null ? -1 : antes.findIndex((p) => p.estancia_id === seVe);
  if (i < 0 || despues.some((p) => p.estancia_id === seVe)) return despues;
  const lugar = new Map(despues.map((p, n) => [p.estancia_id, n]));
  const previo = antes.slice(0, i).findLast((p) => lugar.has(p.estancia_id));
  const n = previo ? lugar.get(previo.estancia_id)! + 1 : 0;
  return [...despues.slice(0, n), antes[i], ...despues.slice(n)];
}

/** Los mismos pacientes en el mismo orden, cada uno como viene en la última lectura que lo trajo. */
export function alDia<P extends { estancia_id: string }>(
  lista: readonly P[],
  lectura: readonly P[],
): readonly P[] {
  const porId = new Map(lectura.map((p) => [p.estancia_id, p]));
  const nueva = lista.map((p) => porId.get(p.estancia_id) ?? p);
  return nueva.some((p, n) => p !== lista[n]) ? nueva : lista;
}

/** Egresó mientras se veía: lo que dicen su tarjeta, lo escrito y el lector de pantalla. */
export const yaEgreso = (nombre: string) =>
  `${nombre} ya egresó. Escoge a otro paciente para seguir.`;
