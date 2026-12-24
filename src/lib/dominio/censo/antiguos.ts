/**
 * Pendientes más antiguos del servicio (docs/decisiones/2026-11-30-historial-de-pendientes.md,
 * "alerta de 72 horas"): lo que devuelve app.pendientes_antiguos() (0142, solo el jefe) y cómo se
 * arma la tarjeta del tablero y la vista completa. Puro y probado (antiguos.test.ts). Si un
 * pendiente pasa del umbral lo decide SOLO `pasaDelUmbral` (antiguedad.ts).
 */
import type { SolicitudPendiente } from "./ciclo";
import type { NodoHilo } from "./hilo";
import { pasaDelUmbral, UMBRAL_ANTIGUEDAD_FABRICA } from "./antiguedad";
import type { GrupoPendiente } from "./etiquetas";
import type { TipoPendiente } from "./tipos";

export interface PendienteAntiguoCrudo {
  pendiente_id: string;
  estancia_id: string;
  cama: string | null;
  nombre: string;
  tipo: TipoPendiente;
  grupo: string;
  descripcion: string | null;
  /** Lo propio del pendiente (1303): sin ellos, lo escrito a mano pierde su nombre. */
  datos?: unknown;
  origen: string;
  del_jefe: boolean;
  creado_en: string;
  nacio_en: string;
  nacio_de: string | null;
  proceso_desde: string;
  creado_por: { id: string; nombre: string | null } | null;
  /** Solo "Programar cirugía" (0156): su condición calculada al leer. */
  condicion?: "listo" | "le_falta" | null;
  /** Primer tiempo cumplido de una solicitud (0401; lo junta la lectura). */
  solicitud?: SolicitudPendiente | null;
  /** Su lugar en una valoración viva (0462; lo junta la lectura). */
  hilo?: NodoHilo | null;
}

export interface PendientesAntiguosCrudo {
  generado_en: string;
  umbral_horas: number | null;
  pendientes: PendienteAntiguoCrudo[];
}

export interface PendienteAntiguo extends PendienteAntiguoCrudo {
  /** Pasa del umbral (alerta). */
  alerta: boolean;
}

export interface PendientesAntiguos {
  generadoEn: string;
  umbralHoras: number;
  /** Del más viejo al más nuevo (todos los sin resolver del servicio). */
  lista: PendienteAntiguo[];
  /** Cuántos pasan del umbral. */
  enAlerta: number;
  /** Grupos presentes, en el orden en que aparecen (filtro de la vista completa). */
  grupos: GrupoPendiente[];
}

/** Arma la lista: orden del más viejo al más nuevo, alerta por umbral, conteo y grupos. */
export function armarAntiguos(
  crudo: PendientesAntiguosCrudo,
  ahora: string | Date = crudo.generado_en,
): PendientesAntiguos {
  const umbralHoras =
    typeof crudo.umbral_horas === "number" && crudo.umbral_horas > 0
      ? crudo.umbral_horas
      : UMBRAL_ANTIGUEDAD_FABRICA;
  const lista = [...(crudo.pendientes ?? [])]
    .sort(
      (a, b) =>
        Date.parse(a.nacio_en) - Date.parse(b.nacio_en) ||
        a.pendiente_id.localeCompare(b.pendiente_id),
    )
    .map((p) => ({
      ...p,
      // «Programar» al que le falta algo no alerta por sí mismo: alerta lo que falta, por su
      // propia antigüedad (decisión del dueño, 30 nov).
      alerta: !sinAlertaPropia(p) && pasaDelUmbral(p.nacio_en, umbralHoras, ahora),
    }));
  const grupos: GrupoPendiente[] = [];
  for (const p of lista) {
    const g = p.grupo as GrupoPendiente;
    if (!grupos.includes(g)) grupos.push(g);
  }
  return {
    generadoEn: crudo.generado_en,
    umbralHoras,
    lista,
    enAlerta: lista.filter((p) => p.alerta).length,
    grupos,
  };
}

/** «Programar cirugía» al que le falta algo: se ve, pero no se pinta como alerta de antigüedad. */
export function sinAlertaPropia(p: Pick<PendienteAntiguoCrudo, "tipo" | "condicion">): boolean {
  return p.tipo === "programar_cirugia" && p.condicion === "le_falta";
}

/** Filtra por grupo ("todos" = sin filtro); conserva el orden. */
export function filtrarAntiguos(
  lista: readonly PendienteAntiguo[],
  grupo: GrupoPendiente | "todos" | null | undefined,
): PendienteAntiguo[] {
  return !grupo || grupo === "todos" ? [...lista] : lista.filter((p) => p.grupo === grupo);
}

/** Ruta de la ficha del paciente abierta en ese pendiente. */
export function rutaFichaPendiente(p: Pick<PendienteAntiguoCrudo, "estancia_id" | "pendiente_id">) {
  return `/censo?paciente=${encodeURIComponent(p.estancia_id)}&pendiente=${encodeURIComponent(p.pendiente_id)}`;
}
