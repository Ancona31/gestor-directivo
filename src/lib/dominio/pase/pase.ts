/**
 * Pase de visita (propuesta docs/propuestas/pase-de-visita-modo-pendientes-y-secciones.md §2;
 * decisiones del 3 dic, docs/decisiones/2026-12-03-cierre-de-piso.md): lo que se decide sin
 * pantalla. Qué pacientes y en qué orden, qué renglones caben en la tarjeta, qué botón lleva cada
 * pendiente según quién mira, la franja «Le falta», los cinco laboratorios, «Lo último» y dónde
 * se retoma. Puro: los instantes entran como ISO y la zona la manda la base (la de la unidad).
 */
import {
  CATEGORIAS_ESCRITAS,
  CONFIG_CENSO_FABRICA,
  abreMaterial,
  esperaQueLlegue,
  cirugiaPorCerrar,
  destinoDePendiente,
  enEsperaDelHilo,
  ETIQUETA_DECISION,
  ETIQUETA_PENDIENTE,
  PREGUNTA_DE_PENDIENTE,
  alertasLaboratorio,
  cierreDe,
  esPendienteDeDiagnostico,
  pelotaDelPaciente,
  recomendacionesDe,
  textoResultado,
  tiempoDe,
  type DecisionPendiente,
  type EstudioLab,
  type FilaCenso,
  type PendienteAbierto,
  type SiguientePaso,
  type TipoPendiente,
} from "@/lib/dominio/censo";
import { paredEnZona } from "@/lib/dominio/fechas";
import { LAB } from "@/lib/dominio/laboratorios";
import {
  CONFIG_LABS_FABRICA,
  PARAMETROS,
  PASE_FABRICA,
  estadoValor,
  formatoValor,
  limitesGlucosaDe,
  tendencia,
  ultimoLab,
  type ClaveParametro,
  type ConfigLabs,
  type Tendencia,
} from "@/lib/dominio/historico-labs";

// ── Lectura de la base (app.pase_de_visita, 0480) ──────────────────────────────
export interface VistoPase {
  id: string;
  estancia_id: string;
  persona_id: string;
  /** Nombre de quien lo marcó (null si ya no está en la plantilla). */
  nombre: string | null;
  visto_en: string;
  /** Lo marcó quien mira. */
  mio: boolean;
}

/** Uno de los dos hechos más recientes de un paciente: un pendiente cerrado o un visto. */
export interface HechoPase {
  estancia_id: string;
  en: string;
  clase: "pendiente" | "visto";
  tipo: TipoPendiente | null;
  descripcion: string | null;
  decision: DecisionPendiente | null;
  por: string | null;
  /**
   * Lo que se registró al cerrarlo (0630, t1; crudo): «Lo último» dice el resultado para corroborar
   * en el pase. Sin el campo (lecturas de antes), no se dice nada de más.
   */
  resultado?: unknown;
}

export interface LecturaPase {
  /** Día de guardia del servicio (AAAA-MM-DD). */
  fecha: string;
  generado_en: string;
  /** Zona IANA de la unidad (la hora de pared con la que se dice «Hoy 08:12»). */
  zona: string | null;
  /** Id de personal de quien mira (también el jefe con su cuenta). */
  yo: string | null;
  /** Vistos de hoy del servicio, de todos, en el orden en que se marcaron. */
  vistos: VistoPase[];
  /** Primer visto de hoy de quien mira; null si hoy no ha empezado. */
  mi_inicio: string | null;
  /** Pendientes que agregó a mano quien mira desde su primer visto de hoy. */
  agregados: number;
  /** Pacientes vistos hoy por alguien del servicio. */
  vistos_servicio: number;
  /** Pendientes agregados a mano hoy en el servicio. */
  agregados_servicio: number;
  ultimos: HechoPase[];
  /** Pacientes que ya estaban ayer y nadie vio en el pase de ayer. */
  ayer_sin_ver: string[];
  hubo_pase_ayer: boolean;
}

export const LECTURA_PASE_VACIA: LecturaPase = {
  fecha: "",
  generado_en: "",
  zona: null,
  yo: null,
  vistos: [],
  mi_inicio: null,
  agregados: 0,
  vistos_servicio: 0,
  agregados_servicio: 0,
  ultimos: [],
  ayer_sin_ver: [],
  hubo_pase_ayer: false,
};

const texto = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
const numero = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const lista = (x: unknown): Record<string, unknown>[] =>
  Array.isArray(x)
    ? x.filter((y): y is Record<string, unknown> => !!y && typeof y === "object")
    : [];

/** El jsonb de `app.pase_de_visita()` tal como llega, con sus vacíos rellenos. */
export function leerLecturaPase(crudo: unknown): LecturaPase {
  if (!crudo || typeof crudo !== "object") return LECTURA_PASE_VACIA;
  const c = crudo as Record<string, unknown>;
  return {
    fecha: texto(c.fecha) ?? "",
    generado_en: texto(c.generado_en) ?? "",
    zona: texto(c.zona),
    yo: texto(c.yo),
    vistos: lista(c.vistos).flatMap((v) => {
      const id = texto(v.id);
      const estancia = texto(v.estancia_id);
      const en = texto(v.visto_en);
      if (!id || !estancia || !en) return [];
      return [
        {
          id,
          estancia_id: estancia,
          persona_id: texto(v.persona_id) ?? "",
          nombre: texto(v.nombre),
          visto_en: en,
          mio: v.mio === true,
        },
      ];
    }),
    mi_inicio: texto(c.mi_inicio),
    agregados: numero(c.agregados),
    vistos_servicio: numero(c.vistos_servicio),
    agregados_servicio: numero(c.agregados_servicio),
    ultimos: lista(c.ultimos).flatMap((u) => {
      const estancia = texto(u.estancia_id);
      const en = texto(u.en);
      if (!estancia || !en) return [];
      return [
        {
          estancia_id: estancia,
          en,
          clase: u.clase === "visto" ? ("visto" as const) : ("pendiente" as const),
          tipo: texto(u.tipo) as TipoPendiente | null,
          descripcion: texto(u.descripcion),
          decision: texto(u.decision) as DecisionPendiente | null,
          por: texto(u.por),
          ...(u.clase !== "visto" && "resultado" in u ? { resultado: u.resultado } : {}),
        },
      ];
    }),
    ayer_sin_ver: Array.isArray(c.ayer_sin_ver)
      ? c.ayer_sin_ver.filter((x): x is string => typeof x === "string")
      : [],
    hubo_pase_ayer: c.hubo_pase_ayer === true,
  };
}

// ── Pacientes del pase ─────────────────────────────────────────────────────────
/** Lo que el pase necesita de cada paciente del censo (`PacienteDelCenso` lo cumple). */
export type PacientePase = Pick<
  FilaCenso,
  | "estancia_id"
  | "cama"
  | "espera_cama"
  | "grave"
  | "grave_motivo"
  | "medico_tratante"
  | "pendientes"
  | "labs"
  | "vigencia_labs"
  | "valoraciones"
  | "comorbilidades"
> &
  // Para «Quién tiene la pelota» (si no vienen, la pelota sale solo de los pendientes).
  Partial<Pick<FilaCenso, "programar" | "cirugia" | "labs_ultimos">> & {
    paciente: { nombre: string };
    siguientePaso: SiguientePaso;
    pendientesTexto: string[];
  };

export type FiltroPase = "todos" | "mios" | "faltan";

/** Vistos de hoy por paciente: el de quien mira y los de los demás. */
export interface VistosDe {
  mio: VistoPase | null;
  otros: VistoPase[];
}

export function vistosPorPaciente(vistos: readonly VistoPase[]): Map<string, VistosDe> {
  const m = new Map<string, VistosDe>();
  for (const v of vistos) {
    const x = m.get(v.estancia_id) ?? { mio: null, otros: [] };
    if (v.mio) x.mio = x.mio ?? v;
    else x.otros.push(v);
    m.set(v.estancia_id, x);
  }
  return m;
}

/** ¿Espera cama (urgencias, recuperación, otro lugar) o no tiene cama? Va al final. */
const sinCama = (p: Pick<PacientePase, "cama" | "espera_cama">) => !p.cama || !!p.espera_cama;

/**
 * Orden del pase (§2.3): el del censo (por cama), con los que esperan cama al final, juntos. El
 * censo ya llega así; esto solo lo garantiza sin reordenar lo demás (orden estable).
 */
export function ordenPase<P extends Pick<PacientePase, "cama" | "espera_cama">>(
  pacientes: readonly P[],
): P[] {
  return [...pacientes.filter((p) => !sinCama(p)), ...pacientes.filter(sinCama)];
}

/**
 * Las cifras de la línea del jefe en «Cómo va la guardia» («Pase de hoy: 35 de 38 vistos · 21
 * pendientes nuevos»). Una sola fuente para la línea y para el resumen de la sección plegada (S1),
 * así la línea plegada dice lo mismo que hay adentro.
 */
export function cifrasPaseGuardia(
  lectura: Pick<LecturaPase, "vistos_servicio" | "agregados_servicio">,
  pacientes: readonly unknown[],
): { vistos: number; total: number; agregados: number } {
  return {
    vistos: lectura.vistos_servicio,
    total: pacientes.length,
    agregados: lectura.agregados_servicio,
  };
}

/** ¿Es paciente de quien mira? (su médico tratante, como «Mis pacientes» del censo). */
export function esMio(p: Pick<PacientePase, "medico_tratante">, yo: string | null | undefined) {
  return !!yo && p.medico_tratante?.id === yo;
}

/**
 * Los pacientes de un filtro, en el orden del pase. «Faltan de ver» son los que quien mira no ha
 * visto hoy; `congelados` (los que faltaban al elegir el filtro) evita que la tarjeta recién vista
 * desaparezca bajo el dedo: se van al volver a elegir el filtro.
 */
export function filtrarPase<P extends PacientePase>(
  pacientes: readonly P[],
  filtro: FiltroPase,
  o: { yo: string | null; vistoPorMi: (id: string) => boolean; congelados?: ReadonlySet<string> },
): P[] {
  const orden = ordenPase(pacientes);
  if (filtro === "mios") return orden.filter((p) => esMio(p, o.yo));
  if (filtro === "faltan")
    return orden.filter((p) =>
      o.congelados ? o.congelados.has(p.estancia_id) : !o.vistoPorMi(p.estancia_id),
    );
  return orden;
}

/** Filtro con el que abre: el médico de base, en «Mis pacientes» si tiene alguno. */
export function filtroInicial(
  rol: "jefe" | "medico_base" | "residente" | null,
  pedido: string | null | undefined,
  misPacientes: number,
): FiltroPase {
  if (pedido === "todos" || pedido === "faltan") return pedido;
  if (pedido === "mios") return misPacientes > 0 ? "mios" : "todos";
  return rol === "medico_base" && misPacientes > 0 ? "mios" : "todos";
}

// ── Pendientes de la tarjeta ───────────────────────────────────────────────────
/**
 * El orden de la lista completa de la tarjeta (n2; Ángel, 8 dic): los prioritarios fijos arriba
 * (aunque sean viejos) y después lo más reciente primero. Entre los prioritarios, también el más
 * reciente primero.
 */
export function ordenarPendientesDelPase<
  T extends Pick<PendienteAbierto, "prioritario" | "nacio_en" | "creado_en">,
>(pendientes: readonly T[]): T[] {
  const cuando = (x: T) => {
    const t = Date.parse(x.nacio_en ?? x.creado_en ?? "");
    return Number.isFinite(t) ? t : Number.NEGATIVE_INFINITY;
  };
  return pendientes
    .map((x, i) => ({ x, i }))
    .sort(
      (a, b) =>
        (a.x.prioritario ? 0 : 1) - (b.x.prioritario ? 0 : 1) ||
        cuando(b.x) - cuando(a.x) ||
        a.i - b.i,
    )
    .map(({ x }) => x);
}

/**
 * Cuántos renglones de pendientes se ven en el recuadro del teléfono antes de desplazar (§2.4.7;
 * n2): tres; dos si la franja lleva recomendaciones; uno si está «Sin actualizar hoy».
 */
export function cupoPendientes(o: { conRecomendaciones: boolean; sinActualizar: boolean }) {
  return o.sinActualizar ? 1 : o.conRecomendaciones ? 2 : 3;
}

export type RolPase = "jefe" | "medico_base" | "residente" | null;

/**
 * El botón de un renglón (§2.2 y §2.5). `como`:
 * - "embudo": se resuelve en su pantalla (`ruta`), para todos.
 * - "asignar": fuera del pase, el médico de base y el jefe asignan primero (decisión 3 del 3 dic;
 *   completar es su acción secundaria); la hoja es la de la ficha (`piso.resolver`). En el pase
 *   (`enPase`, p16) los tres completan (decisión de Ángel, 16 dic: «Jefe, médico de base y
 *   residente deben poder completar pendientes desde el pase. Todo lo pueden hacer.»; la base lo
 *   permite desde 1000) y «Asignar» queda en el detalle.
 * - "diagnostico": el residente lo resuelve corrigiendo el diagnóstico.
 * - "resolver" con «Ver»: la valoración en espera de su hilo abre qué falta y quién lo tiene.
 * - "resolver": el ciclo del pendiente (imprimir, recabar, capturar, contestar, hecho).
 */
export function accionDeRenglon(
  x: Pick<PendienteAbierto, "tipo" | "solicitud"> &
    Partial<Pick<PendienteAbierto, "origen" | "datos" | "hilo">>,
  rol: RolPase,
  estanciaId: string,
  o: { enPase?: boolean } = {},
): { etiqueta: string; como: "embudo" | "asignar" | "diagnostico" | "resolver"; ruta?: string } {
  const asigna = !o.enPase && (rol === "jefe" || rol === "medico_base");
  // «Cerrar la cirugía»: el jefe y el médico de base lo asignan como los demás (p2); quien completa
  // abre el cierre de Quirófano (p1: se cierra haciendo).
  if (asigna && cirugiaPorCerrar(x)) return { etiqueta: "Asignar", como: "asignar" };
  // Su embudo o el cierre de Quirófano.
  const embudo = destinoDePendiente(x, estanciaId);
  if (embudo) return { etiqueta: embudo.etiqueta, como: "embudo", ruta: embudo.href };
  // El material se elige en su panel, para todos; asignarlo va aparte.
  if (abreMaterial(x)) return { etiqueta: "Elegir", como: "resolver" };
  if (asigna) return { etiqueta: "Asignar", como: "asignar" };
  if (esPendienteDeDiagnostico(x.tipo)) return { etiqueta: "Corregir", como: "diagnostico" };
  if (PREGUNTA_DE_PENDIENTE[x.tipo]) return { etiqueta: "Contestar", como: "resolver" };
  // La valoración en espera o por decidir no se imprime ni se palomea: se ve qué falta (0462).
  if (enEsperaDelHilo(x.hilo)) return { etiqueta: "Ver", como: "resolver" };
  const tiempo = tiempoDe(x);
  if (tiempo === "pedir") return { etiqueta: "Imprimir", como: "resolver" };
  if (esperaQueLlegue(x)) return { etiqueta: "Ya llegó", como: "resolver" };
  if (tiempo === "recabar") {
    const cierre = cierreDe(x.tipo);
    return {
      etiqueta: cierre === "laboratorios" || cierre === "valoracion" ? "Capturar" : "Recabar",
      como: "resolver",
    };
  }
  return { etiqueta: "Hecho", como: "resolver" };
}

/** Punto del renglón (maqueta `.pr i`): rojo prioritario, contorno naranja si ya va en «recabar». */
export function marcaRenglon(
  x: Pick<PendienteAbierto, "tipo" | "solicitud" | "prioritario">,
): "prioritario" | "en_curso" | "abierto" {
  if (x.prioritario) return "prioritario";
  return tiempoDe(x) === "recabar" ? "en_curso" : "abierto";
}

// ── Franja «Le falta» (hasta que exista «Quién tiene la pelota») ─────────────
export type TonoFranja = "rojo" | "naranja" | "acento" | "verde" | "gris";

export interface Franja {
  tono: TonoFranja;
  /** Rótulo chico: «Le falta», «Sigue», «Listo para programar». */
  rotulo: string;
  titulo: string;
  detalle: string | null;
  /** Recomendaciones escritas de VPO/VPA si está listo con recomendaciones (dos renglones). */
  recomendaciones: string | null;
}

/**
 * «Quién tiene la pelota» (valoraciones, entrega 6; `pelotaDelPaciente`): si el siguiente
 * movimiento NO es nuestro (otro servicio, un estudio, el paciente o la jefatura), la franja lo dice
 * tal cual: «Esperando interconsultante · Lo tiene Cardiología · 3 días». Si nos toca a nosotros,
 * null: la franja cae a «Le falta», que ya dice qué hacer (siguiente paso y semáforo del censo).
 */
export function pelotaDe(p: PacientePase, ahora: string | Date = new Date()): Franja | null {
  const pelota = pelotaDelPaciente(p, ahora);
  if (!pelota || pelota.pelota === "residente") return null;
  return {
    tono: pelota.pelota === "jefatura" ? "naranja" : "gris",
    rotulo: pelota.grupo,
    titulo: pelota.texto,
    detalle: pelota.detalle,
    recomendaciones: null,
  };
}

const sinPrefijo = (t: string | null) => (t ? t.replace(/^Falta:\s*/, "") : null);

/**
 * La lista de «Le falta» compacta para la tarjeta (iPhone de Ángel, 4 dic: cuatro cosas ocupaban
 * cinco renglones): las primeras `maximo` y cuántas más («… y 2 más»). La lista llega separada por
 * comas (`siguientePaso.detalle`); un título que no es lista queda tal cual.
 */
export function resumirFalta(titulo: string, maximo = 2): { texto: string; mas: number } {
  const partes = titulo
    .split(/,\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (partes.length <= maximo) return { texto: titulo, mas: 0 };
  return { texto: partes.slice(0, maximo).join(", "), mas: partes.length - maximo };
}

/** «En espera: sin ambulancia» → «Sin ambulancia». */
function causaEnEspera(texto: string): string {
  const t = texto.replace(/^En espera:\s*/, "");
  return t ? t[0].toUpperCase() + t.slice(1) : "En espera";
}

export function franjaDe(p: PacientePase, ahora: string | Date = new Date()): Franja {
  // El grave manda sobre la pelota: es lo primero que hay que ver en el pase.
  const pelota = p.grave ? null : pelotaDe(p, ahora);
  if (pelota) return pelota;
  const paso = p.siguientePaso;
  const recs = recomendacionesDe(p.valoraciones);
  const recomendaciones = recs.length
    ? recs.map((r) => `${r.titulo.split(" ·")[0]}: ${r.texto ?? "sin texto capturado"}`).join(" · ")
    : null;
  if (p.grave)
    return {
      tono: "rojo",
      rotulo: "Grave",
      titulo: p.grave_motivo ?? "Grave",
      detalle: paso.accionable ? paso.texto : null,
      recomendaciones: null,
    };
  switch (paso.accion) {
    case "completar_protocolo":
    case "resolver_impedimento":
      return {
        tono: "naranja",
        rotulo: "Le falta",
        titulo: sinPrefijo(paso.detalle) ?? paso.texto,
        detalle: paso.texto,
        recomendaciones: null,
      };
    case "programar":
      return paso.texto === "Completar protocolo"
        ? {
            tono: "naranja",
            rotulo: "Le falta",
            titulo: sinPrefijo(paso.detalle) ?? paso.texto,
            detalle: "Para programar",
            recomendaciones: null,
          }
        : {
            tono: "acento",
            rotulo: paso.texto,
            titulo: paso.detalle ?? "Espera la fecha",
            detalle: null,
            recomendaciones,
          };
    case "actualizar_hoy":
      return {
        tono: "naranja",
        rotulo: "Sigue",
        titulo: paso.texto,
        detalle: paso.detalle,
        recomendaciones: null,
      };
    case "resolver_pendientes":
      return {
        tono: "acento",
        rotulo: "Sigue",
        titulo: paso.texto.replace(/^Resolver: /, ""),
        detalle: paso.detalle !== "Un toque para resolverlo" ? paso.detalle : null,
        recomendaciones: null,
      };
    case "marcar_salida":
    case "egresar":
      return {
        tono: "verde",
        rotulo: "Sigue",
        titulo: paso.texto,
        detalle: paso.detalle,
        recomendaciones: null,
      };
    case "esperar_salida":
      // Alta demorada guardada (p20): la causa, y quién la marcó y cuándo.
      return {
        tono: "gris",
        rotulo: "No se ha ido",
        titulo: causaEnEspera(paso.texto),
        detalle: paso.detalle,
        recomendaciones: null,
      };
    case "esperar_cirugia":
    case "esperar_prealta":
      return {
        tono: "gris",
        rotulo: "En espera",
        titulo: paso.texto,
        detalle: paso.detalle,
        recomendaciones,
      };
    default:
      return {
        tono: "verde",
        rotulo: "Al corriente",
        titulo: "Nada pendiente",
        detalle: paso.detalle,
        recomendaciones,
      };
  }
}

// ── Laboratorios clave ─────────────────────────────────────────────────────────
/**
 * Los cinco de la tarjeta (§2.4.6). La propuesta pide Hb, leucocitos, plaquetas, glucosa y
 * creatinina; el censo solo captura Hb, TP, plaquetas, glucosa y TSH como fijos (leucocitos y
 * creatinina no existen como laboratorio fijo): se muestran los que hay (pregunta abierta a Ángel).
 */
/**
 * Los cinco de fábrica de la tarjeta (decisión del 9 dic): Hb, TP, plaquetas, glucosa y creatinina.
 * El jefe los elige en Jefatura › Servicio (`ConfigLabs.pase`, 0710). La TSH se sigue capturando y
 * cuenta para el protocolo igual que antes; solo deja de ocupar un lugar fijo en la tarjeta.
 */
export const LABS_CLAVE: readonly ClaveParametro[] = PASE_FABRICA;

const CLASICOS: ReadonlySet<string> = new Set(["hb", "tp", "plaquetas", "glucosa", "tsh"]);

export interface LabClave {
  clave: ClaveParametro;
  etiqueta: string;
  /** «13.1», «236k», «—» sin valor. */
  valor: string;
  /** Rojo. */
  fuera: boolean;
  /** Amarillo: la glucosa en alerta (0711: arriba del normal, sin pasar del corte de no operable). */
  alerta: boolean;
  falta: boolean;
  /** Respecto a la toma anterior (flecha gris ▴ ▾); null con una sola toma. */
  tendencia: Tendencia | null;
}

function valorLab(clave: ClaveParametro, v: number, cfg: ConfigLabs): string {
  if (clave === "plaquetas") return v >= 1000 ? `${Math.round(v / 1000)}k` : String(v);
  if (clave !== "hb" && clave !== "tp" && clave !== "glucosa") return formatoValor(clave, v, cfg);
  return Number.isInteger(v) ? String(v) : v.toLocaleString("es-MX", { maximumFractionDigits: 1 });
}

/**
 * Los laboratorios de la tarjeta, en el orden que eligió el jefe. Hb, TP, plaquetas, glucosa y TSH
 * salen del valor vigente (el del semáforo) y se pintan con las mismas alertas del censo y la ficha
 * (`alertasLaboratorio`) con los cortes del servicio (Hb baja, TP prolongado, plaquetas bajas, TSH y
 * la glucosa en tres bandas de 0711: rojo o amarillo); los de 0710, con el rango normal del
 * servicio. La flecha de tendencia sale de app.labs_ultimos.
 */
export function labsClave(
  p: Pick<PacientePase, "labs" | "labs_ultimos">,
  cfg: ConfigLabs = CONFIG_LABS_FABRICA,
): LabClave[] {
  const g = limitesGlucosaDe(cfg);
  const niveles = new Map<EstudioLab, "rojo" | "amarillo">();
  for (const a of alertasLaboratorio(p.labs ?? {}, {
    ...CONFIG_CENSO_FABRICA,
    ...cfg.cortes,
    glucosa_normal_min: g.min,
    glucosa_normal_max: g.max,
  })) {
    if (a.nivel === "amarillo" && niveles.has(a.estudio)) continue;
    niveles.set(a.estudio, a.nivel === "amarillo" ? "amarillo" : "rojo");
  }
  return cfg.pase.map((clave) => {
    const u = ultimoLab(p.labs_ultimos, clave, cfg);
    const t = u ? tendencia(u.valor, u.anterior) : null;
    if (CLASICOS.has(clave)) {
      const k = clave as EstudioLab;
      const m = p.labs?.[k] ?? null;
      return {
        clave,
        etiqueta: LAB[k].etiqueta,
        valor: m ? valorLab(clave, m.valor, cfg) : "—",
        fuera: !!m && (k === "glucosa" ? niveles.get(k) === "rojo" : niveles.has(k)),
        // Solo la glucosa tiene amarillo propio (0711); el resto sigue en rojo como antes.
        alerta: !!m && k === "glucosa" && niveles.get(k) === "amarillo",
        falta: !m,
        tendencia: m ? t : null,
      };
    }
    return {
      clave,
      etiqueta: PARAMETROS[clave].corto,
      valor: u ? valorLab(clave, u.valor, cfg) : "—",
      fuera: !!u && estadoValor(clave, u.valor, cfg) !== 0,
      alerta: false,
      falta: !u,
      tendencia: t,
    };
  });
}

/** Toma más reciente de los de la tarjeta (para «Hoy 06:10 · …»); null sin laboratorios. */
export function ultimaTomaLabs(
  p: Pick<PacientePase, "labs" | "labs_ultimos">,
  cfg: ConfigLabs = CONFIG_LABS_FABRICA,
): string | null {
  let mejor: string | null = null;
  for (const k of cfg.pase) {
    const t = CLASICOS.has(k)
      ? p.labs?.[k as EstudioLab]?.tomado_en
      : ultimoLab(p.labs_ultimos, k, cfg)?.tomadoEn;
    if (t && (!mejor || Date.parse(t) > Date.parse(mejor))) mejor = t;
  }
  return mejor;
}

// ── Fechas relativas en la zona de la unidad ───────────────────────────────────
/** «Hoy 06:40», «Ayer 13:15», «28 nov 13:15», con la hora de pared de la zona de la unidad. */
export function cuandoCorto(iso: string, ahora: string, zona?: string | null): string {
  const pared = paredEnZona(new Date(iso), zona);
  const hoy = paredEnZona(new Date(ahora), zona).slice(0, 10);
  const dia = pared.slice(0, 10);
  const hhmm = pared.slice(11, 16);
  const ayer = new Date(Date.parse(`${hoy}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  if (dia === hoy) return `Hoy ${hhmm}`;
  if (dia === ayer) return `Ayer ${hhmm}`;
  const meses = [
    "ene",
    "feb",
    "mar",
    "abr",
    "may",
    "jun",
    "jul",
    "ago",
    "sep",
    "oct",
    "nov",
    "dic",
  ];
  return `${Number(dia.slice(8, 10))} ${meses[Number(dia.slice(5, 7)) - 1]} ${hhmm}`;
}

/** Tipos de «Agregar pendiente» cuyo texto, si lo tienen, es su nombre (sin la interconsulta). */
const TIPOS_CON_NOMBRE_ESCRITO: ReadonlySet<string> = new Set(
  CATEGORIAS_ESCRITAS.map((c) => c.tipo).filter((t) => t !== "interconsulta"),
);

/** Texto de un hecho de «Lo último»: «VPO · hecho», «Otro: … · ya no aplica», «Visto en pase de visita». */
export function textoHecho(h: HechoPase): string {
  if (h.clase === "visto") return "Visto en pase de visita";
  // Lo escrito es su nombre (n1: todos los tipos de «Agregar pendiente» llevan texto). La
  // interconsulta de antes guardaba ahí solo el servicio: esa se sigue leyendo por su tipo.
  const que =
    !h.tipo || !ETIQUETA_PENDIENTE[h.tipo]
      ? (h.descripcion ?? "Pendiente")
      : h.descripcion?.trim() && (h.tipo === "otro" || TIPOS_CON_NOMBRE_ESCRITO.has(h.tipo))
        ? h.descripcion.trim()
        : ETIQUETA_PENDIENTE[h.tipo];
  const decision = h.decision ? ETIQUETA_DECISION[h.decision] : "Hecho";
  return `${que} · ${decision.toLowerCase()}`;
}

/**
 * Los hechos más recientes de un paciente, ya en texto: «Hoy 06:40 · … · Dra. Pech». Dos en el
 * teléfono; en el iPad y la computadora, todos los que trae la lectura (hasta 10 de los últimos 14
 * días, 0700), en un recuadro que se desplaza (n2).
 */
export function ultimosDe(
  ultimos: readonly HechoPase[],
  estanciaId: string,
  ahora: string,
  zona?: string | null,
  tope = 2,
): string[] {
  return ultimos
    .filter((u) => u.estancia_id === estanciaId)
    .sort((a, b) => Date.parse(b.en) - Date.parse(a.en))
    .slice(0, tope)
    .map((u) =>
      [cuandoCorto(u.en, ahora, zona), textoHecho(u), resultadoDeHecho(u), u.por]
        .filter(Boolean)
        .join(" · "),
    );
}

/** El resultado de un pendiente cerrado de «Lo último» (t1): «Hb 9.1 g/dL», «1 foto»… */
export function resultadoDeHecho(h: HechoPase): string | null {
  if (h.clase !== "pendiente" || !h.tipo || h.resultado === undefined) return null;
  const decision = h.decision ?? "hecho";
  return textoResultado({
    tipo: h.tipo,
    estado: decision === "hecho" || decision === "consulta_externa" ? "resuelto" : "cancelado",
    cierre_decision: decision,
    resultado: h.resultado,
  });
}

// ── Retomar ────────────────────────────────────────────────────────────────────
/**
 * Dónde se retoma (§2.7): el primer paciente sin ver (por quien mira) después del último que vio
 * en el orden del pase; si después ya no queda, el primero sin ver desde el principio. null si ya
 * los vio a todos.
 */
export function puntoDeRetorno<P extends Pick<PacientePase, "estancia_id">>(
  orden: readonly P[],
  vistosMios: ReadonlyMap<string, string>,
): P | null {
  let ultimo = -1;
  let ultimoEn = Number.NEGATIVE_INFINITY;
  orden.forEach((p, i) => {
    const en = vistosMios.get(p.estancia_id);
    if (en && Date.parse(en) >= ultimoEn) {
      ultimoEn = Date.parse(en);
      ultimo = i;
    }
  });
  const sinVer = (p: P) => !vistosMios.has(p.estancia_id);
  return orden.slice(ultimo + 1).find(sinVer) ?? orden.slice(0, ultimo + 1).find(sinVer) ?? null;
}

export interface ResumenPase {
  total: number;
  vistosPorMi: number;
  faltan: number;
  /** Paciente donde se retoma (null si ya terminó o no ha empezado). */
  retomar: { estancia_id: string; cama: string | null; nombre: string; indice: number } | null;
  empezado: boolean;
}

/** Para la tarjeta «Continuar» de Resumen de piso: solo si hoy empezó y le faltan. */
export function resumenPase(
  pacientes: readonly (Pick<PacientePase, "estancia_id" | "cama" | "espera_cama"> & {
    paciente: { nombre: string };
  })[],
  lectura: Pick<LecturaPase, "vistos" | "mi_inicio">,
): ResumenPase {
  const orden = ordenPase(pacientes);
  const mios = new Map(lectura.vistos.filter((v) => v.mio).map((v) => [v.estancia_id, v.visto_en]));
  const vistos = orden.filter((p) => mios.has(p.estancia_id)).length;
  const empezado = !!lectura.mi_inicio && vistos > 0;
  const r = empezado ? puntoDeRetorno(orden, mios) : null;
  return {
    total: orden.length,
    vistosPorMi: vistos,
    faltan: orden.length - vistos,
    empezado,
    retomar: r
      ? {
          estancia_id: r.estancia_id,
          cama: r.cama,
          nombre: r.paciente.nombre,
          indice: orden.indexOf(r),
        }
      : null,
  };
}
