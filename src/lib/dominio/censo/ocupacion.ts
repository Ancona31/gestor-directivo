/**
 * Ocupación del servicio tal como la define la base (app.ocupacion_servicio sobre app.ocupacion_en,
 * 0243). Aquí NO se cuenta nada: solo se renombra lo que llega para el tablero, el encabezado del
 * censo, el impreso y Hoy en el piso, así las cuatro pantallas dicen lo mismo que la foto diaria
 * (0244). Las reglas viven en la base:
 *  - cama escrita fuera del catálogo = prestada;
 *  - el que espera cama (en urgencias, recuperación u otro lugar) no ocupa cama propia (sí cuenta
 *    en la carga real); `enUrgencias` es solo urgencias (lo que alimenta indicadores, 0410);
 *  - fuera de la unidad con su cama liberada no cuenta en la carga real;
 *  - «a cargo de otro servicio» va aparte (app.ocupacion_cuenta_a_cargo_de_otro decide si cuenta).
 */
import type { OcupacionCruda } from "./fila";

export interface Ocupacion {
  /** null: el servicio aún no tiene camas censables. */
  censables: number | null;
  /** Todos los pacientes a cargo (incluye fuera sin cama). */
  pacientes: number;
  /** Carga real: a cargo ÷ camas censables, puede pasar de 100 %. */
  cargaReal: number;
  cargaRealPct: number | null;
  /** Camas propias ocupadas (en cama del catálogo o fuera con la suya apartada). */
  camasPropias: number;
  camasPropiasPct: number | null;
  /** Camas propias ocupadas ÷ camas censables, con un decimal. */
  porcentaje: number | null;
  /** Puntos de la carga real sobre 100 (0 si no se pasa). */
  sobreocupacion: number;
  /** Prestadas: cama de otro servicio (incluye a cargo de otro) y cama fuera del catálogo. */
  prestadas: number;
  /** En cama de otro servicio (prestadas de otro servicio + a cargo de otro servicio). */
  enCamaAjena: number;
  aCargoDeOtro: number;
  /** Espera cama en urgencias (la cifra de los indicadores). */
  enUrgencias: number;
  /** Espera cama en recuperación y en otro lugar (0410), aparte. */
  enRecuperacion: number;
  enOtroLugar: number;
  /** Todos los que esperan cama, en cualquier lugar. */
  esperanCama: number;
  fueraSinCama: number;
}

export function ocupacionDe(oc: OcupacionCruda | null | undefined, pacientes = 0): Ocupacion {
  const censables = oc?.camas_censables ? oc.camas_censables : null;
  const total = oc?.pacientes ?? pacientes;
  const fueraSinCama = oc?.fuera_sin_cama ?? 0;
  const camasPropias = oc?.camas_propias_ocupadas ?? oc?.estancias_activas ?? 0;
  const cargaReal = oc?.carga_real ?? total - fueraSinCama;
  const enCamaAjena = oc?.en_cama_ajena ?? 0;
  return {
    censables,
    pacientes: total,
    cargaReal,
    cargaRealPct: censables
      ? (oc?.carga_real_pct ?? Math.round((100 * cargaReal) / censables))
      : null,
    camasPropias,
    camasPropiasPct: censables
      ? (oc?.camas_propias_pct ?? Math.round((100 * camasPropias) / censables))
      : null,
    porcentaje: censables ? (oc?.porcentaje ?? null) : null,
    sobreocupacion: Math.max(0, Math.round(oc?.sobreocupacion ?? 0)),
    prestadas: enCamaAjena + (oc?.fuera_de_catalogo ?? 0),
    enCamaAjena,
    aCargoDeOtro: oc?.a_cargo_de_otro ?? 0,
    enUrgencias: oc?.en_espera_cama ?? 0,
    enRecuperacion: oc?.en_espera_recuperacion ?? 0,
    enOtroLugar: oc?.en_espera_otro_lugar ?? 0,
    esperanCama:
      (oc?.en_espera_cama ?? 0) +
      (oc?.en_espera_recuperacion ?? 0) +
      (oc?.en_espera_otro_lugar ?? 0),
    fueraSinCama,
  };
}
