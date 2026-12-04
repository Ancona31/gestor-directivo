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
