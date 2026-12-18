import { leerCamas, type Cama } from "@/lib/datos/censo/camas";
import {
  leerCargaPorMedico,
  leerEstanciasInvalidadas,
  type CargaPorMedico,
  type EstanciaInvalidada,
} from "@/lib/datos/censo";
import { leerEstiloImpreso } from "@/lib/datos/censo/estilo-impreso";
import { leerAlmacenamientoCensos } from "@/lib/datos/censo/historial";
import { normalizarConfig, umbralEsperaCama } from "@/lib/dominio/censo";
import { ESTILO_IMPRESO_FABRICA, type EstiloImpreso } from "@/lib/dominio/censo/opciones-impreso";
import type { SesionJefe } from "./comun";
import { leerConfigCenso } from "./lecturas";

export interface LecturaCensoServicio {
  camas: Cama[];
  carga: CargaPorMedico | null;
  invalidadas: EstanciaInvalidada[];
  unidades: string[];
  alertaHoras: number;
  fueraHoras: number;
  esperaHoras: number;
  corteEntrega: string;
  vigenciaDias: number;
  /** Espacio de adjuntos por internamiento (f1, 0660). */
  espacioArchivos: number;
  espacioMb: number;
  /** Estilo con que abre «Imprimir» para todo el servicio (0360). */
  estiloImpreso: EstiloImpreso;
  /** Límite del archivo de censos (m1, 0691); undefined: el de fábrica. */
  limiteCensosMb: number | undefined;
}

/**
 * Lo del censo que configura el jefe en Servicio: catálogo de camas, cómo se asigna el médico
 * tratante con la carga de cada médico, las unidades de destino de los traslados y los ingresos
 * retirados o anulados. Con su sesión (el servicio sale de `s.jefe`).
 */
export async function leerCensoServicio(s: SesionJefe): Promise<LecturaCensoServicio> {
  const { cliente } = s;
  const [camas, carga, invalidadas, config, impreso, archivo] = await Promise.all([
    leerCamas(cliente),
    leerCargaPorMedico(cliente).catch(() => null),
    leerEstanciasInvalidadas(cliente),
    leerConfigCenso(s),
    leerEstiloImpreso(cliente).catch(() => null),
    leerAlmacenamientoCensos(cliente).catch(() => null),
  ]);
  const cfg = normalizarConfig(config);
  return {
    camas,
    carga,
    invalidadas,
    unidades: cfg.unidades_destino,
    alertaHoras: cfg.alerta_pendiente_horas,
    fueraHoras: cfg.fuera_alerta_horas,
    esperaHoras: umbralEsperaCama(cfg),
    corteEntrega: cfg.entrega_hora_corte,
    vigenciaDias: cfg.vigencia_labs_dias,
    espacioArchivos: cfg.adjuntos_max_por_estancia,
    espacioMb: cfg.adjuntos_mb_por_estancia,
    estiloImpreso: impreso?.servicio ?? ESTILO_IMPRESO_FABRICA,
    limiteCensosMb: archivo?.limiteMb,
  };
}
