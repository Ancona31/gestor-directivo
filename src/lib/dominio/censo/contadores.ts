/**
 * Encabezado del censo (especificación §14): hospitalizados, ingresos, egresos, pendientes de
 * egresar, estancia prolongada (número y %), cirugías realizadas y ocupación sobre camas
 * censables. La ocupación (camas propias, carga real, en cama ajena, en espera, fuera sin cama) NO
 * se cuenta aquí: sale de la definición única de la base (app.ocupacion_servicio, 0243) por
 * `ocupacionDe`, la misma que leen el tablero, Hoy en el piso y la foto diaria.
 */
import { CONFIG_CENSO_FABRICA, type ConfigCenso } from "./config";
import type { OcupacionCruda } from "./fila";
import { ocupacionDe } from "./ocupacion";
import { estadoEfectivo, estanciaProlongada } from "./reglas";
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
  /** Espera cama, en cualquier lugar (urgencias, recuperación u otro; 0410). */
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
   * Ocupadas = camas propias ocupadas (el que espera cama no ocupa una; cama fuera del catálogo =
   * prestada). cargaReal: a cargo ÷ camas, puede pasar de 100 %. sobreocupacion: puntos de la carga
   * real sobre 100 % (0 si no se pasa). Todo de app.ocupacion_servicio.
   */
  ocupacion: {
    ocupadas: number;
    camas: number | null;
    porcentaje: number | null;
    cargaReal: number | null;
    sobreocupacion: number | null;
  };
}

const porcentaje = (parte: number, total: number) =>
  total > 0 ? Math.round((1000 * parte) / total) / 10 : null;

export function contadoresEncabezado(
  filas: readonly FilaParaContar[],
  base: { ingresos: number; egresos: number; cirugiasRealizadas: number },
  ocupacion: OcupacionCruda | null,
  ahora: Date,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): ContadoresEncabezado {
  let pendientesDeEgresar = 0;
  let prolongada = 0;
  let graves = 0;
  let listos = 0;
  let programados = 0;
  for (const f of filas) {
    const estado = estadoEfectivo(f.estado, f.prealta_hasta, ahora);
    if (estado === "listo_para_alta" || estado === "alta_demorada") pendientesDeEgresar++;
    if (estanciaProlongada(f.dias_estancia, cfg)) prolongada++;
    if (f.grave) graves++;
    if (estado === "listo_para_programar") listos++;
    if (estado === "programado") programados++;
  }
  const hospitalizados = filas.length;
  const oc = ocupacionDe(ocupacion, hospitalizados);
  const camas = oc.censables;
  return {
    hospitalizados,
    enCamaAjena: oc.enCamaAjena,
    enEsperaDeCama: oc.esperanCama,
    fueraSinCama: oc.fueraSinCama,
    ingresos: base.ingresos,
    egresos: base.egresos,
    pendientesDeEgresar,
    estanciaProlongada: { numero: prolongada, porcentaje: porcentaje(prolongada, hospitalizados) },
    cirugiasRealizadas: base.cirugiasRealizadas,
    graves,
    listosParaProgramar: listos,
    programados,
    ocupacion: {
      ocupadas: oc.camasPropias,
      camas,
      porcentaje: camas ? oc.porcentaje : null,
      cargaReal: oc.cargaRealPct,
      sobreocupacion: camas ? oc.sobreocupacion : null,
    },
  };
}
