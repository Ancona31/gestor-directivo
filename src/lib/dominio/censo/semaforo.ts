/**
 * Semáforo de "listo para programar" (especificación §4 y entrevista del 29-nov-2026).
 * Equivale a `app.semaforo_prequirurgico` (0046_censo_decisiones_reglas.sql): mismas claves,
 * mismos textos y mismo orden (primero lo rojo, luego lo amarillo). Nunca bloquea nada; solo
 * deduce el estado.
 *
 * - Rojo (no operable), SOLO: grave, Hb menor del corte de transfusión (8) y glucosa mayor del
 *   corte de descontrol (190), los dos con su número (0960, Ángel 11 dic: `labsGraves`), TSH > 10,
 *   VPO o VPA "no apto".
 * - Amarillo (le falta algo o algo está fuera de rango): Hb,
 *   TP o plaquetas sin capturar o fuera de rango (Hb entre 8 y 10, TP > 15 s, plaquetas < 150,000);
 *   glucosa del diabético; TSH del tiroideo, TSH > 4.5 o < 0.4; ECG, tele de tórax, VPO o VPA
 *   con pendiente abierto; y, en protocolo (`enProtocolo`), la VPA sin vigente apta aunque su
 *   pendiente se haya cerrado sin capturarla (0598: la VPA es para todos, «sí o sí»).
 * - Amarillo también: laboratorios requeridos vencidos (0155, vigencia.ts) mientras el paciente
 *   está en su protocolo (`vigenciaAplica`): el protocolo deja de estar completo.
 * - Verde: listo. «Apto con recomendaciones» cuenta como hecha (sus recomendaciones van como
 *   aviso a la programación: `avisosProgramacion`).
 *
 * Turno, cirujano y material son de la programación, no del censo.
 */
import { ahoraDelServidor } from "../reloj";
import { CONFIG_CENSO_FABRICA, type ConfigCenso } from "./config";
import { textoLabsVencidos, vigenciaDeLabs } from "./vigencia";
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
  /** @deprecated Ronda 2: se ignora (TCE, derrame pleural… se marcan como grave con su motivo). */
  impedimentos?: readonly Impedimento[] | readonly string[];
  comorbilidades: readonly string[];
  /** Se lee `valor` de cada estudio y, para la vigencia, `tomado_en`. */
  labs: Partial<Record<keyof LabsVigentes, { valor: number; tomado_en?: string } | null>>;
  /** El paciente está en su protocolo prequirúrgico: cuenta la vigencia (app.vigencia_aplica). */
  vigenciaAplica?: boolean;
  /** Instante de referencia de la vigencia (por omisión, ahora). */
  ahora?: Date | string;
  valoraciones: { vpo?: ResultadoValoracion | null; vpa?: ResultadoValoracion | null };
  /** Comentario de cada valoración: en "no apto" es el motivo y va en el texto del rojo. */
  notasValoracion?: { vpo?: string | null; vpa?: string | null };
  /** Tipos de los pendientes abiertos de la estancia. */
  pendientesAbiertos: readonly TipoPendiente[];
  /**
   * En protocolo prequirúrgico y antes de operarse (0598): sin VPA apta, falta aunque su
   * pendiente se haya cerrado a mano.
   */
  enProtocolo?: boolean;
}

/** Resultados con los que la valoración cuenta como hecha («No apto» es rojo aparte). */
const VALORACION_HECHA: readonly (ResultadoValoracion | null | undefined)[] = [
  "apto",
  "apto_con_recomendaciones",
];

const miles = (n: number) => n.toLocaleString("en-US");

/** Un valor grave de laboratorio (0960): detiene el «listo» y su texto lleva el número. */
export interface LabGrave {
  clave: "hb_baja" | "glucosa_alta";
  texto: string;
  valor: number;
}

/**
 * Los valores vigentes que detienen el camino normal (Ángel, 11 dic), en su orden: Hb menor del
 * corte de Hb baja (10; «programar con menos de 10 de hemoglobina, esa es la regla») y glucosa mayor
 * del corte de descontrol. Equivale a `app.labs_graves` (0960): los cortes son los del servicio y el
 * número va tal cual («Corregir Hb 9.9, menor de 10»). Una sola clave por la Hb; debajo del corte
 * de transfusión el texto añade «anemia severa».
 */
export function labsGraves(
  labs: Partial<Record<keyof LabsVigentes, { valor: number } | null>>,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): LabGrave[] {
  const g: LabGrave[] = [];
  const hb = labs.hb?.valor ?? null;
  if (hb !== null && hb < cfg.hb_baja) {
    g.push({
      clave: "hb_baja",
      texto: `Corregir Hb ${hb}, menor de ${cfg.hb_baja}${hb < cfg.hb_transfusion ? " · anemia severa" : ""}`,
      valor: hb,
    });
  }
  const glucosa = labs.glucosa?.valor ?? null;
  if (glucosa !== null && glucosa > cfg.glucosa_no_operable) {
    g.push({
      clave: "glucosa_alta",
      texto: `Glucosa ${glucosa} mg/dL, mayor de ${cfg.glucosa_no_operable}`,
      valor: glucosa,
    });
  }
  return g;
}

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
  const glucosa = valor("glucosa");
  for (const g of labsGraves(e.labs, cfg)) rojo(g.clave, g.texto);
  const tsh = valor("tsh");
  if (tsh !== null && tsh > cfg.tsh_critica) {
    rojo("tsh_critica", `TSH mayor de ${cfg.tsh_critica}: probable hipotiroidismo sin control`);
  }
  const motivo = (t: "vpo" | "vpa") => {
    const n = e.notasValoracion?.[t]?.trim();
    return n ? ` · ${n}` : "";
  };
  if (e.valoraciones.vpo === "no_apto") rojo("vpo_no_apto", `VPO: no apto${motivo("vpo")}`);
  if (e.valoraciones.vpa === "no_apto") rojo("vpa_no_apto", `VPA: no apto${motivo("vpa")}`);
  const hayRojo = motivos.length > 0;

  const hb = valor("hb");
  // La Hb menor de hb_baja ya salió arriba, roja y con su número (labsGraves).
  if (hb === null) amarillo("falta_hb", "Falta hemoglobina");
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
  if (tsh === null) {
    if (e.comorbilidades.includes("tiroides")) amarillo("falta_tsh", "Falta TSH");
  } else if (tsh <= cfg.tsh_critica && tsh > cfg.tsh_alta) {
    amarillo("tsh_elevada", `TSH elevada (mayor de ${cfg.tsh_alta})`);
  } else if (tsh < cfg.tsh_baja) {
    amarillo("tsh_baja", `TSH baja (menor de ${cfg.tsh_baja})`);
  }
  if (e.vigenciaAplica) {
    const conFecha = Object.fromEntries(
      Object.entries(e.labs).map(([k, m]) => [k, m?.tomado_en ? { tomado_en: m.tomado_en } : null]),
    );
    const { vencidos } = vigenciaDeLabs(
      conFecha,
      e.comorbilidades,
      cfg.vigencia_labs_dias,
      e.ahora ?? ahoraDelServidor(),
    );
    if (vencidos.length) {
      amarillo("labs_vencidos", textoLabsVencidos(vencidos, cfg.vigencia_labs_dias));
    }
  }
  const abierto = (t: TipoPendiente) => e.pendientesAbiertos.includes(t);
  if (abierto("ecg")) amarillo("falta_ecg", "Falta electrocardiograma");
  if (abierto("rx_lesion")) amarillo("falta_rx_lesion", "Falta radiografía de la lesión");
  if (abierto("rx_torax")) amarillo("falta_rx_torax", "Falta tele de tórax");
  if (abierto("vpo")) amarillo("falta_vpo", "Falta valoración preoperatoria (VPO)");
  const vpa = e.valoraciones.vpa;
  if (abierto("vpa") || (e.enProtocolo && vpa !== "no_apto" && !VALORACION_HECHA.includes(vpa)))
    amarillo("falta_vpa", "Falta valoración preanestésica (VPA)");

  return {
    color: hayRojo ? "rojo" : motivos.length > 0 ? "amarillo" : "verde",
    motivos,
  };
}
