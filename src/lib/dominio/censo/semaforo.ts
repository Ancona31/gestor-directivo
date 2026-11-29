/**
 * Semáforo de "listo para programar" (especificación §4). Equivale a
 * `app.semaforo_prequirurgico` (0041_censo_reglas.sql): mismas claves, mismos textos y mismo
 * orden (primero lo rojo, luego lo amarillo). Nunca bloquea nada; solo deduce el estado.
 *
 * - Rojo (no operable): grave, TCE sin resolver, derrame pleural, glucosa > 200, VPO o VPA
 *   "no apto".
 * - Amarillo (le falta algo): Hb, TP o plaquetas sin capturar o fuera de rango; glucosa del
 *   diabético; TSH del tiroideo; ECG, tele de tórax, VPO o VPA con pendiente abierto.
 * - Verde: listo.
 *
 * Turno, cirujano y material son de la programación, no del censo.
 */
import { CONFIG_CENSO_FABRICA, type ConfigCenso } from "./config";
import type {
  ColorSemaforo,
  Impedimento,
  LabsVigentes,
  ResultadoValoracion,
  TipoPendiente,
} from "./tipos";

export interface MotivoSemaforo {
  clave: string;
  nivel: "rojo" | "amarillo";
  texto: string;
}

export interface Semaforo {
  color: ColorSemaforo;
  motivos: MotivoSemaforo[];
}

export interface EntradaSemaforo {
  grave: boolean;
  graveMotivo?: string | null;
  impedimentos: readonly Impedimento[] | readonly string[];
  comorbilidades: readonly string[];
  /** Solo se lee `valor` de cada estudio. */
  labs: Partial<Record<keyof LabsVigentes, { valor: number } | null>>;
  valoraciones: { vpo?: ResultadoValoracion | null; vpa?: ResultadoValoracion | null };
  /** Tipos de los pendientes abiertos de la estancia. */
  pendientesAbiertos: readonly TipoPendiente[];
}

const miles = (n: number) => n.toLocaleString("en-US");

export function semaforoPrequirurgico(
  e: EntradaSemaforo,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): Semaforo {
  const motivos: MotivoSemaforo[] = [];
  const rojo = (clave: string, texto: string) => motivos.push({ clave, nivel: "rojo", texto });
  const amarillo = (clave: string, texto: string) =>
    motivos.push({ clave, nivel: "amarillo", texto });
  const valor = (k: keyof LabsVigentes) => e.labs[k]?.valor ?? null;

  if (e.grave) {
    const m = e.graveMotivo?.trim();
    rojo("grave", m ? `Grave: ${m}` : "Grave");
  }
  if (e.impedimentos.includes("tce_sin_resolver")) rojo("tce_sin_resolver", "TCE sin resolver");
  if (e.impedimentos.includes("derrame_pleural")) rojo("derrame_pleural", "Derrame pleural");
  const glucosa = valor("glucosa");
  if (glucosa !== null && glucosa > cfg.glucosa_no_operable) {
    rojo("glucosa_alta", `Glucosa mayor de ${cfg.glucosa_no_operable} mg/dL`);
  }
  if (e.valoraciones.vpo === "no_apto") rojo("vpo_no_apto", "VPO: no apto");
  if (e.valoraciones.vpa === "no_apto") rojo("vpa_no_apto", "VPA: no apto");
  const hayRojo = motivos.length > 0;

  const hb = valor("hb");
  if (hb === null) amarillo("falta_hb", "Falta hemoglobina");
  else if (hb < cfg.hb_baja) amarillo("hb_baja", `Hb menor de ${cfg.hb_baja} g/dL`);
  const tp = valor("tp");
  if (tp === null) amarillo("falta_tp", "Falta tiempo de protrombina");
  else if (tp > cfg.tp_prolongado_seg) {
    amarillo("tp_prolongado", `TP mayor de ${cfg.tp_prolongado_seg} s`);
  }
  const plaquetas = valor("plaquetas");
  if (plaquetas === null) amarillo("falta_plaquetas", "Faltan plaquetas");
  else if (plaquetas < cfg.plaquetas_bajas) {
    amarillo("plaquetas_bajas", `Plaquetas menores de ${miles(cfg.plaquetas_bajas)}`);
  }
  if (e.comorbilidades.includes("diabetes") && glucosa === null) {
    amarillo("falta_glucosa", "Falta glucosa (diabético)");
  }
  if (e.comorbilidades.includes("tiroides") && valor("tsh") === null) {
    amarillo("falta_tsh", "Falta TSH");
  }
  const abierto = (t: TipoPendiente) => e.pendientesAbiertos.includes(t);
  if (abierto("ecg")) amarillo("falta_ecg", "Falta electrocardiograma");
  if (abierto("rx_torax")) amarillo("falta_rx_torax", "Falta tele de tórax");
  if (abierto("vpo")) amarillo("falta_vpo", "Falta valoración preoperatoria (VPO)");
  if (abierto("vpa")) amarillo("falta_vpa", "Falta valoración preanestésica (VPA)");

  return {
    color: hayRojo ? "rojo" : motivos.length > 0 ? "amarillo" : "verde",
    motivos,
  };
}
