/**
 * Encabezado del censo (especificación §14): hospitalizados, ingresos, egresos, pendientes de
 * egresar, estancia prolongada (número y %), cirugías realizadas y ocupación sobre camas
 * censables. Los pacientes a cargo que están en cama de OTRO servicio se cuentan aparte y no
 * suman a la ocupación (precisión del 28-nov-2026; misma cuenta que app.ocupacion_servicio). Los
 * que están fuera de la unidad sin cama (0191) tampoco ocupan ni esperan cama mientras están fuera.
 */
import { CONFIG_CENSO_FABRICA, type ConfigCenso } from "./config";
import { fueraSinCama } from "./fuera";
import { camaAjena, estadoEfectivo, estanciaProlongada } from "./reglas";
import type { EstadoEstancia, ViaIngreso } from "./tipos";

export interface FilaParaContar {
  estado: EstadoEstancia;
  prealta_hasta: string | null;
  dias_estancia: number;
  via_ingreso: ViaIngreso;
  /** Cama de otro servicio (0151). */
  cama_ajena?: boolean;
  cama: string | null;
  grave: boolean;
  /** Fuera de la unidad (0166); fuera y sin cama no ocupa cama (0191). */
  fuera?: { salio_en: string } | null;
}

export interface ContadoresEncabezado {
  /** A cargo del servicio, incluidos los que están en cama de otro servicio. */
  hospitalizados: number;
  enCamaAjena: number;
  enEsperaDeCama: number;
  /** Fuera de la unidad sin cama (se liberó): no ocupa cama ni la espera mientras está fuera. */
  fueraSinCama: number;
  ingresos: number;
  egresos: number;
  /** Listos para alta (incluye demorados y prealtas cumplidas) que siguen en piso. */
  pendientesDeEgresar: number;
  estanciaProlongada: { numero: number; porcentaje: number | null };
  cirugiasRealizadas: number;
  graves: number;
  listosParaProgramar: number;
  programados: number;
  /**
   * Ocupadas = a cargo del servicio fuera de cama ajena (el que espera cama ocupa cama).
   * sobreocupacion: puntos sobre 100 % (0 si no se pasa).
   */
  ocupacion: {
    ocupadas: number;
    camas: number | null;
    porcentaje: number | null;
    sobreocupacion: number | null;
  };
}

const porcentaje = (parte: number, total: number) =>
  total > 0 ? Math.round((1000 * parte) / total) / 10 : null;

export function contadoresEncabezado(
  filas: readonly FilaParaContar[],
  base: { ingresos: number; egresos: number; cirugiasRealizadas: number },
  camasCensables: number | null,
  ahora: Date,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): ContadoresEncabezado {
  let enCamaAjena = 0;
  let enEspera = 0;
  let sinCamaFuera = 0;
  let pendientesDeEgresar = 0;
  let prolongada = 0;
  let graves = 0;
  let listos = 0;
  let programados = 0;
  for (const f of filas) {
    const estado = estadoEfectivo(f.estado, f.prealta_hasta, ahora);
    if (camaAjena(f)) enCamaAjena++;
    else if (fueraSinCama(f)) sinCamaFuera++;
    else if (f.cama === null) enEspera++;
    if (estado === "listo_para_alta" || estado === "alta_demorada") pendientesDeEgresar++;
    if (estanciaProlongada(f.dias_estancia, cfg)) prolongada++;
    if (f.grave) graves++;
    if (estado === "listo_para_programar") listos++;
    if (estado === "programado") programados++;
  }
  const hospitalizados = filas.length;
  const ocupadas = hospitalizados - enCamaAjena - sinCamaFuera;
  const camas = camasCensables && camasCensables > 0 ? camasCensables : null;
  return {
    hospitalizados,
    enCamaAjena,
    enEsperaDeCama: enEspera,
    fueraSinCama: sinCamaFuera,
    ingresos: base.ingresos,
    egresos: base.egresos,
    pendientesDeEgresar,
    estanciaProlongada: { numero: prolongada, porcentaje: porcentaje(prolongada, hospitalizados) },
    cirugiasRealizadas: base.cirugiasRealizadas,
    graves,
    listosParaProgramar: listos,
    programados,
    ocupacion: {
      ocupadas,
      camas,
      porcentaje: camas ? porcentaje(ocupadas, camas) : null,
      sobreocupacion: camas
        ? Math.max(0, Math.round(((porcentaje(ocupadas, camas) ?? 0) - 100) * 10) / 10)
        : null,
    },
  };
}
