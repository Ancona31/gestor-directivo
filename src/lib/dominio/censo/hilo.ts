/**
 * La valoración que no se suelta (entregas 3 y 4 de docs/propuestas/flujo-valoraciones-preoperatorias.md;
 * 0460–0466).
 *
 *  - «No apto» ya no cierra la VPO/VPA: la madre sigue viva y dice dónde está (su fase).
 *  - Lo que pidió el valorador nace como pendientes con su formato, colgados de ella; cuando todo
 *    está, vuelve SOLA a «Solicitar revaloración a …».
 *  - La VPO es de Medicina interna o de Cardiología (si interna la pasó). Cualquier otro servicio
 *    que pida interna es una interconsulta hija: pide sus cosas (nietos), deja sus recomendaciones
 *    («por mi parte se puede operar») y la valoración regresa a su dueño. La VPA es siempre de
 *    Anestesiología.
 *
 * Nada de esto se guarda en la fila: llega aparte (`app.hilos_de_valoracion()`) y se junta con cada
 * pendiente como `hilo`, como la solicitud de 0401. Puro.
 */
import { haceCuanto } from "./antiguedad";
import {
  faltaDelPrimerTiempo,
  tiempoDe,
  type SolicitudPendiente,
  type TiempoPendiente,
} from "./ciclo";
import type { TipoPendiente } from "./tipos";

/**
 * Fase de un nodo del hilo (la madre o una interconsulta que valora). `no_se_pudo` (0467): algo que
 * pidió se cerró «Ya no aplica» y hay que decidir qué hacemos.
 */
export const FASES_HILO = [
  "pedir",
  "revisar",
  "espera",
  "revalorar",
  "jefatura",
  "no_se_pudo",
] as const;
export type FaseHilo = (typeof FASES_HILO)[number];

/** Quién tiene la pelota (para medir tiempos en la entrega 6). */
export type PelotaHilo = "residente" | "interconsultante" | "estudio" | "paciente" | "jefatura";

export type RespuestaHilo = "no_apto" | "sin_pendientes" | "pidio_y_vuelve" | "pidio_y_no_vuelve";
export type SiguienteHilo = "revalora" | "pasa_a_otro_servicio" | "no_candidato";

export interface VueltaHilo {
  vueltaId: string | null;
  /** Quién contestó: «Medicina interna», «Cardiología», «Neumología»… */
  quien: string;
  respuesta: RespuestaHilo;
  motivo: string | null;
  siguiente: SiguienteHilo | null;
  pasaA: string | null;
  en: string;
  porId: string | null;
  valoracionId: string | null;
  /** La contestó una interconsulta del hilo (no el dueño). */
  interconsulta: boolean;
}

export interface EsperaHilo {
  pendienteId: string;
  tipo: TipoPendiente;
  descripcion: string | null;
  /** 1: lo pidió el dueño; 2+: lo pidió una interconsulta (nietos). */
  nivel: number;
}

/**
 * La pregunta viva de una madre (0467–0469): «¿Qué se decide con este paciente?» (no es candidato:
 * solo la jefatura) o «No se pudo: … ¿Qué hacemos?» (el residente, o la jefatura si se le pasó).
 */
export interface DecisionHilo {
  decisionId: string;
  sobre: "no_candidato" | "no_se_pudo";
  /** Ya es de la jefatura (no es candidato siempre; no se pudo si «Que decida el jefe»). */
  aJefatura: boolean;
  /** Desde cuándo espera (o desde que se le pasó al jefe). */
  en: string;
  /** Quién dijo «no es candidato» y por qué. */
  quien: string | null;
  motivo: string | null;
  /** Lo que no se pudo (y la nota con que se cerró). */
  hijo: {
    pendienteId: string;
    tipo: TipoPendiente;
    descripcion: string | null;
    nota: string | null;
  } | null;
}

/** Nació de «Pedir revaloración» (aviso de los 30 días o «cambió algo»). */
export interface RevaloracionPedida {
  motivo: string | null;
  fechaPrevia: string | null;
  resultadoPrevio: string | null;
  en: string;
  porId: string | null;
}

/** Lo que la otra valoración ya pidió y sigue abierto: cuenta para las dos. */
export interface Compartible {
  pendienteId: string;
  tipo: TipoPendiente;
  descripcion: string | null;
  de: "vpo" | "vpa";
}

export interface NodoHilo {
  pendienteId: string;
  estanciaId: string;
  tipo: TipoPendiente;
  /** Es la VPO/VPA abierta (no un pendiente que cuelga de ella). */
  madre: boolean;
  madreId: string;
  madreTipo: "vpo" | "vpa";
  /** Lo que pidieron las dos valoraciones a la vez (0468): las dos; sin él, solo `madreTipo`. */
  para?: readonly ("vpo" | "vpa")[];
  nivel: number;
  padreId: string | null;
  /** De la madre y de las interconsultas; null en los demás (se piden y se recaban como siempre). */
  fase: FaseHilo | null;
  /** Quién contesta este nodo (el dueño o el servicio de la interconsulta). */
  quien: string;
  /** Solo la madre: dueño de la valoración. */
  dueno: string | null;
  pelota: { pelota: PelotaHilo; quien: string | null; desde: string | null } | null;
  ultima: VueltaHilo | null;
  /** Lo que sigue abierto debajo (madre e interconsultas). */
  espera: EsperaHilo[];
  /** Solo la madre: todas las respuestas, de la primera a la última. */
  vueltas: VueltaHilo[];
  /** Quién lo pidió (los que cuelgan). */
  pedidoPor: string | null;
  /** Interconsulta que valora (nació de «Pidió valoración por otro servicio»). */
  valora: boolean;
  nacioEn: string | null;
  /** Solo la madre (0469): la pregunta viva, si hay. */
  decision?: DecisionHilo | null;
  /** Solo la madre (0469): si nació de «Pedir revaloración». */
  revaloracion?: RevaloracionPedida | null;
  /** Solo la madre (0469): lo que ya pidió la otra valoración. */
  compartibles?: Compartible[];
  /** Solo la madre (pedido 98): los laboratorios que pidió y ya están («glucosa 260 mg/dL»). */
  resultados?: string[];
}

export interface RecomendacionServicio {
  estanciaId: string;
  tipo: "vpo" | "vpa";
  /** El servicio que dijo «por mi parte se puede operar». */
  quien: string;
  texto: string;
  en: string;
  vueltaId: string;
  /** «Por mi parte se puede operar» o «pidió algo más y ya no vuelve» (0469: no se pierden). */
  respuesta?: "sin_pendientes" | "pidio_y_no_vuelve";
}

export type DecisionTomada =
  "se_va_sin_operarse" | "otra_opinion" | "se_opera_con_riesgo" | "otra_forma" | "revalorar_asi";

/** Una decisión de los últimos 10 minutos (para «Deshacer», aunque la madre ya se cerró). */
export interface DecisionReciente {
  decisionId: string;
  estanciaId: string;
  tipo: "vpo" | "vpa";
  sobre: "no_candidato" | "no_se_pudo";
  decision: DecisionTomada;
  nota: string | null;
  pasaA: string | null;
  en: string;
  porId: string | null;
}

/** Reingreso: la valoración vigente de la estancia anterior del mismo paciente (referencia). */
export interface ValoracionAnterior {
  estanciaId: string;
  tipo: "vpo" | "vpa";
  estanciaAnteriorId: string;
  egresoEn: string | null;
  resultado: string;
  fecha: string;
  valoro: string | null;
  nota: string | null;
}

export interface HilosDeValoracion {
  nodos: Map<string, NodoHilo>;
  /** Por estancia. */
  recomendaciones: Map<string, RecomendacionServicio[]>;
  /** Por estancia (0469). */
  decisionesRecientes?: Map<string, DecisionReciente[]>;
  /** Por estancia (0469). */
  anteriores?: Map<string, ValoracionAnterior[]>;
}

export const SIN_HILOS: HilosDeValoracion = {
  nodos: new Map(),
  recomendaciones: new Map(),
  decisionesRecientes: new Map(),
  anteriores: new Map(),
};

const DECISIONES: readonly DecisionTomada[] = [
  "se_va_sin_operarse",
  "otra_opinion",
  "se_opera_con_riesgo",
  "otra_forma",
  "revalorar_asi",
];
const PELOTAS: readonly PelotaHilo[] = [
  "residente",
  "interconsultante",
  "estudio",
  "paciente",
  "jefatura",
];
const RESPUESTAS: readonly RespuestaHilo[] = [
  "no_apto",
  "sin_pendientes",
  "pidio_y_vuelve",
  "pidio_y_no_vuelve",
];
const SIGUIENTES: readonly SiguienteHilo[] = ["revalora", "pasa_a_otro_servicio", "no_candidato"];

const texto = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x : null);
const de = <T extends string>(x: unknown, lista: readonly T[]): T | null =>
  typeof x === "string" && (lista as readonly string[]).includes(x) ? (x as T) : null;

function vuelta(x: unknown): VueltaHilo | null {
  if (!x || typeof x !== "object") return null;
  const v = x as Record<string, unknown>;
  const respuesta = de(v.respuesta, RESPUESTAS);
  const quien = texto(v.quien);
  const en = texto(v.en);
  if (!respuesta || !quien || !en) return null;
  return {
    vueltaId: texto(v.vuelta_id),
    quien,
    respuesta,
    motivo: texto(v.motivo),
    siguiente: de(v.siguiente, SIGUIENTES),
    pasaA: texto(v.pasa_a),
    en,
    porId: texto(v.por_id),
    valoracionId: texto(v.valoracion_id),
    interconsulta: v.interconsulta === true,
  };
}

function esperas(x: unknown): EsperaHilo[] {
  if (!Array.isArray(x)) return [];
  const out: EsperaHilo[] = [];
  for (const y of x) {
    if (!y || typeof y !== "object") continue;
    const e = y as Record<string, unknown>;
    if (typeof e.pendiente_id !== "string" || typeof e.tipo !== "string") continue;
    out.push({
      pendienteId: e.pendiente_id,
      tipo: e.tipo as TipoPendiente,
      descripcion: texto(e.descripcion),
      nivel: typeof e.nivel === "number" ? e.nivel : 1,
    });
  }
  return out;
}

function decisionHilo(x: unknown): DecisionHilo | null {
  if (!x || typeof x !== "object") return null;
  const d = x as Record<string, unknown>;
  const sobre = de(d.sobre, ["no_candidato", "no_se_pudo"] as const);
  const id = texto(d.decision_id);
  const en = texto(d.en);
  if (!sobre || !id || !en) return null;
  const h = d.hijo as Record<string, unknown> | null | undefined;
  return {
    decisionId: id,
    sobre,
    aJefatura: d.a_jefatura === true,
    en,
    quien: texto(d.quien),
    motivo: texto(d.motivo),
    hijo:
      h && typeof h.pendiente_id === "string" && typeof h.tipo === "string"
        ? {
            pendienteId: h.pendiente_id,
            tipo: h.tipo as TipoPendiente,
            descripcion: texto(h.descripcion),
            nota: texto(h.nota),
          }
        : null,
  };
}

function revaloracionPedida(x: unknown): RevaloracionPedida | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  const en = texto(r.en);
  if (!en) return null;
  return {
    motivo: texto(r.motivo),
    fechaPrevia: texto(r.fecha_previa),
    resultadoPrevio: texto(r.resultado_previo),
    en,
    porId: texto(r.por_id),
  };
}

function compartibles(x: unknown): Compartible[] {
  if (!Array.isArray(x)) return [];
  const out: Compartible[] = [];
  for (const y of x) {
    if (!y || typeof y !== "object") continue;
    const c = y as Record<string, unknown>;
    const deTipo = de(c.de, ["vpo", "vpa"] as const);
    if (typeof c.pendiente_id !== "string" || typeof c.tipo !== "string" || !deTipo) continue;
    out.push({
      pendienteId: c.pendiente_id,
      tipo: c.tipo as TipoPendiente,
      descripcion: texto(c.descripcion),
      de: deTipo,
    });
  }
  return out.sort((a, b) => textoEsperaHilo(a).localeCompare(textoEsperaHilo(b), "es"));
}

function agregar<T>(m: Map<string, T[]>, clave: string, v: T) {
  const lista = m.get(clave) ?? [];
  lista.push(v);
  m.set(clave, lista);
}

/** Un nodo como lo devuelve la base; null si no tiene la forma esperada. */
export function nodoDesdeBase(x: unknown): NodoHilo | null {
  if (!x || typeof x !== "object") return null;
  const n = x as Record<string, unknown>;
  const madreTipo = de(n.madre_tipo, ["vpo", "vpa"] as const);
  if (
    typeof n.pendiente_id !== "string" ||
    typeof n.estancia_id !== "string" ||
    typeof n.tipo !== "string" ||
    typeof n.madre_id !== "string" ||
    !madreTipo
  )
    return null;
  const p = n.pelota as Record<string, unknown> | null | undefined;
  const pelota = p ? de(p.pelota, PELOTAS) : null;
  return {
    pendienteId: n.pendiente_id,
    estanciaId: n.estancia_id,
    tipo: n.tipo as TipoPendiente,
    madre: n.madre === true,
    madreId: n.madre_id,
    madreTipo,
    nivel: typeof n.nivel === "number" ? n.nivel : 0,
    padreId: texto(n.padre_id),
    fase: de(n.fase, FASES_HILO),
    quien: texto(n.quien) ?? "",
    dueno: texto(n.dueno),
    pelota: pelota ? { pelota, quien: texto(p?.quien), desde: texto(p?.desde) } : null,
    ultima: vuelta(n.ultima),
    espera: esperas(n.espera),
    vueltas: Array.isArray(n.vueltas)
      ? n.vueltas.map(vuelta).filter((v): v is VueltaHilo => v !== null)
      : [],
    pedidoPor: texto(n.pedido_por),
    valora: n.valora === true,
    nacioEn: texto(n.nacio_en),
    decision: decisionHilo(n.decision),
    revaloracion: revaloracionPedida(n.revaloracion),
    compartibles: compartibles(n.compartibles),
    resultados: Array.isArray(n.resultados)
      ? n.resultados.map(texto).filter((t): t is string => t !== null)
      : [],
  };
}

/**
 * Un pendiente que pidieron la VPO y la VPA llega dos veces, una por valoración: es uno solo, para
 * las dos, sin importar en qué orden lleguen.
 */
function juntarNodos(a: NodoHilo | undefined, b: NodoHilo): NodoHilo {
  if (!a || a.madre || a.madreTipo === b.madreTipo) return b;
  const [vpo, vpa] = a.madreTipo === "vpo" ? [a, b] : [b, a];
  const pidieron = [...new Set([vpo.pedidoPor, vpa.pedidoPor].filter(Boolean))];
  return { ...vpo, para: ["vpo", "vpa"], pedidoPor: pidieron.join(" y ") || null };
}

/** El hilo de un pendiente con todos sus nodos (`app.con_su_avance`, 1303); null si no tiene. */
export function hiloDesdeBase(nodos: unknown): NodoHilo | null {
  return [...hilosDeValoracion({ nodos }).nodos.values()][0] ?? null;
}

/** Lo que devuelve `app.hilos_de_valoracion()`; lo malformado se descarta. Nunca falla. */
export function hilosDeValoracion(entrada: unknown): HilosDeValoracion {
  const nodos = new Map<string, NodoHilo>();
  const recomendaciones = new Map<string, RecomendacionServicio[]>();
  const decisionesRecientes = new Map<string, DecisionReciente[]>();
  const anteriores = new Map<string, ValoracionAnterior[]>();
  if (!entrada || typeof entrada !== "object")
    return { nodos, recomendaciones, decisionesRecientes, anteriores };
  const crudo = entrada as Record<string, unknown>;
  for (const x of Array.isArray(crudo.nodos) ? crudo.nodos : []) {
    const n = nodoDesdeBase(x);
    if (n) nodos.set(n.pendienteId, juntarNodos(nodos.get(n.pendienteId), n));
  }
  for (const x of Array.isArray(crudo.recomendaciones) ? crudo.recomendaciones : []) {
    if (!x || typeof x !== "object") continue;
    const r = x as Record<string, unknown>;
    const tipo = de(r.tipo, ["vpo", "vpa"] as const);
    const quien = texto(r.quien);
    const t = texto(r.texto);
    if (
      typeof r.estancia_id !== "string" ||
      !tipo ||
      !quien ||
      !t ||
      typeof r.vuelta_id !== "string"
    )
      continue;
    agregar(recomendaciones, r.estancia_id, {
      estanciaId: r.estancia_id,
      tipo,
      quien,
      texto: t,
      en: texto(r.en) ?? "",
      vueltaId: r.vuelta_id,
      respuesta:
        de(r.respuesta, ["sin_pendientes", "pidio_y_no_vuelve"] as const) ?? "sin_pendientes",
    });
  }
  for (const x of Array.isArray(crudo.decisiones_recientes) ? crudo.decisiones_recientes : []) {
    if (!x || typeof x !== "object") continue;
    const d = x as Record<string, unknown>;
    const tipo = de(d.tipo, ["vpo", "vpa"] as const);
    const sobre = de(d.sobre, ["no_candidato", "no_se_pudo"] as const);
    const decision = de(d.decision, DECISIONES);
    const id = texto(d.decision_id);
    const en = texto(d.en);
    if (typeof d.estancia_id !== "string" || !tipo || !sobre || !decision || !id || !en) continue;
    agregar(decisionesRecientes, d.estancia_id, {
      decisionId: id,
      estanciaId: d.estancia_id,
      tipo,
      sobre,
      decision,
      nota: texto(d.nota),
      pasaA: texto(d.pasa_a),
      en,
      porId: texto(d.por_id),
    });
  }
  for (const x of Array.isArray(crudo.anteriores) ? crudo.anteriores : []) {
    if (!x || typeof x !== "object") continue;
    const a = x as Record<string, unknown>;
    const tipo = de(a.tipo, ["vpo", "vpa"] as const);
    const v = a.valoracion as Record<string, unknown> | null | undefined;
    const resultado = texto(v?.resultado);
    const fecha = texto(v?.fecha);
    if (
      typeof a.estancia_id !== "string" ||
      typeof a.estancia_anterior_id !== "string" ||
      !tipo ||
      !resultado ||
      !fecha
    )
      continue;
    agregar(anteriores, a.estancia_id, {
      estanciaId: a.estancia_id,
      tipo,
      estanciaAnteriorId: a.estancia_anterior_id,
      egresoEn: texto(a.egreso_en),
      resultado,
      fecha,
      valoro: texto(v?.valoro),
      nota: texto(v?.nota),
    });
  }
  return { nodos, recomendaciones, decisionesRecientes, anteriores };
}

/** «VPO» · «VPA». */
export function siglasValoracion(t: "vpo" | "vpa"): string {
  return t.toUpperCase();
}

/** «Medicina interna» → «Medicina interna»; la valoración que da: preoperatoria o preanestésica. */
function nombreValoracion(t: "vpo" | "vpa"): string {
  return t === "vpo" ? "valoración preoperatoria" : "valoración preanestésica";
}

/** «Glucosa central en ayuno», «Ecocardiograma», «Interconsulta a Neumología». */
export function textoEsperaHilo(e: Pick<EsperaHilo, "tipo" | "descripcion">): string {
  const d = e.descripcion?.trim();
  if (e.tipo === "interconsulta") return d ? `Interconsulta a ${d}` : "Interconsulta";
  if (e.tipo === "otra_unidad") return d ? `Otra unidad: ${d}` : "Otra unidad";
  if (e.tipo === "en_condiciones") return "Que mejore el paciente";
  return d ?? e.tipo;
}

/** Lo que se espera, corrido: «Glucosa central, Ecocardiograma y 1 más». */
export function listaEspera(e: readonly EsperaHilo[], max = 3): string {
  const t = e.map(textoEsperaHilo);
  if (t.length <= max) return t.join(", ");
  return `${t.slice(0, max).join(", ")} y ${t.length - max} más`;
}

/**
 * El texto principal de un pendiente del hilo (madre o interconsulta que valora), según su fase.
 * null: el de siempre (los que cuelgan se piden y se recaban como cualquier pendiente).
 */
export function textoHilo(n: NodoHilo): string | null {
  const sig = siglasValoracion(n.madreTipo);
  if (n.madre) {
    switch (n.fase) {
      case "pedir":
        return `Pedir ${nombreValoracion(n.madreTipo)} a ${n.quien}`;
      case "revisar":
        return n.vueltas.length
          ? `Revisar si ya revaloró ${n.quien} (${sig})`
          : `Revisar si ya valoró ${n.quien} (${sig})`;
      case "espera":
        return n.espera.length
          ? `${sig} en espera de: ${listaEspera(n.espera)}`
          : `${sig} en espera`;
      case "revalorar":
        return `Solicitar revaloración a ${n.quien} (${sig})`;
      case "jefatura":
        return `${sig}: no es candidato a cirugía · decisión de jefatura`;
      case "no_se_pudo": {
        const h = n.decision?.hijo;
        return h ? `${sig}: no se pudo ${minuscula(textoEsperaHilo(h))}` : `${sig}: no se pudo`;
      }
      default:
        return null;
    }
  }
  if (n.tipo !== "interconsulta" || !n.fase) return null;
  switch (n.fase) {
    case "revisar":
      return n.ultima ? `Revisar si ya revaloró ${n.quien}` : `Revisar si ya contestó ${n.quien}`;
    case "espera":
      return n.espera.length
        ? `${n.quien} en espera de: ${listaEspera(n.espera)}`
        : `${n.quien} en espera`;
    case "revalorar":
      return `Solicitar revaloración a ${n.quien}`;
    default:
      return null;
  }
}

/**
 * La segunda línea del hilo: lo que el residente necesita saber sin abrir nada.
 * «Con todo lo pedido · a la espera de revaloración», «La VPO ahora es de Cardiología»…
 */
export function detalleHilo(n: NodoHilo): string | null {
  const sig = siglasValoracion(n.madreTipo);
  if (!n.madre) {
    if (n.fase === "revalorar") return "Con todo lo pedido · a la espera de revaloración";
    if (n.nivel > 0)
      return `Para la ${paraCual(n)}${n.pedidoPor ? ` · lo pidió ${n.pedidoPor}` : ""}`;
    return null;
  }
  const u = n.ultima;
  if (n.fase === "revalorar") return "Con todo lo pedido · a la espera de revaloración";
  if (n.fase === "pedir" && u?.pasaA) return `La ${sig} ahora es de ${u.pasaA}`;
  if (n.fase === "espera" && u?.respuesta === "no_apto")
    return `No apto: ${u.motivo ?? "sin motivo"} · ${u.quien}`;
  if (n.fase === "jefatura" && u?.motivo) return u.motivo;
  if (n.fase === "no_se_pudo") {
    const nota = n.decision?.hijo?.nota ?? null;
    return n.decision?.aJefatura
      ? `Lo decide la jefatura${nota ? ` · ${nota}` : ""}`
      : (nota ?? "¿Qué hacemos?");
  }
  return null;
}

/** «Ecocardiograma» → «ecocardiograma» (sin tocar siglas: «BH», «VPO»). */
export function minuscula(t: string): string {
  return /^[A-ZÁÉÍÓÚÑ][a-záéíóúñü]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t;
}

/** «VPO», o «VPO y la VPA» si lo pidieron las dos. */
export function paraCual(n: Pick<NodoHilo, "madreTipo" | "para">): string {
  return (n.para ?? [n.madreTipo]).map(siglasValoracion).join(" y la ");
}

/** La leyenda de lo que cuelga del hilo, junto a su texto: «Para la VPO», «Para la VPO y la VPA». */
export function leyendaHilo(n: NodoHilo | null | undefined): string | null {
  if (!n || n.madre) return null;
  return `Para la ${paraCual(n)}`;
}

const QUIEN_PELOTA: Record<PelotaHilo, string> = {
  residente: "Nos toca",
  interconsultante: "Lo tiene",
  estudio: "En espera del estudio",
  paciente: "Esperando que mejore el paciente",
  jefatura: "Decide la jefatura",
};

/** «Lo tiene Neumología · desde hace 2 d» · «Nos toca · desde hace 3 h». */
export function textoPelota(
  n: Pick<NodoHilo, "pelota">,
  ahora: string | Date = new Date(),
): string | null {
  const p = n.pelota;
  if (!p) return null;
  const quien =
    p.pelota === "interconsultante" && p.quien
      ? `Lo tiene ${p.quien}`
      : p.pelota === "estudio" && p.quien
        ? `En espera de: ${p.quien}`
        : QUIEN_PELOTA[p.pelota];
  return p.desde ? `${quien} · desde ${haceCuanto(p.desde, ahora)}` : quien;
}

/** «Deshacer» de una respuesta: 10 minutos, quien la capturó o el jefe (la base lo exige igual). */
export const MINUTOS_DESHACER_VUELTA = 10;
export function puedeDeshacerVuelta(
  u: Pick<VueltaHilo, "vueltaId" | "en" | "porId"> | null | undefined,
  quien: { personalId: string | null; esJefe: boolean },
  ahora: Date,
): boolean {
  if (!u?.vueltaId) return false;
  if (!quien.esJefe && (!quien.personalId || u.porId !== quien.personalId)) return false;
  return ahora.getTime() - Date.parse(u.en) < MINUTOS_DESHACER_VUELTA * 60_000;
}

/**
 * Redacción de la 4-30-200 de una revaloración: para quién (el dueño) y el motivo, con lo que se
 * hizo de lo que pidió. Lo arma Argus; el residente solo la revisa.
 */
export function redaccionRevaloracion(
  n: Pick<NodoHilo, "madreTipo" | "quien" | "vueltas"> &
    Partial<Pick<NodoHilo, "revaloracion" | "resultados">>,
): {
  para: string;
  motivo: string;
} {
  const ultimaNoApto = [...n.vueltas].reverse().find((v) => v.respuesta === "no_apto");
  const sig = siglasValoracion(n.madreTipo);
  // Decisión del 3 dic (d): la hoja dice «Revaloración preoperatoria/preanestésica» de entrada.
  const titulo = `Revaloración ${n.madreTipo === "vpo" ? "preoperatoria" : "preanestésica"}.`;
  const r = n.revaloracion;
  if (!ultimaNoApto && r) {
    const previa = r.resultadoPrevio
      ? `${sig} previa: ${r.resultadoPrevio === "apto_con_recomendaciones" ? "apto con recomendaciones" : r.resultadoPrevio.replace(/_/g, " ")}${r.fechaPrevia ? ` (${diaYMes(r.fechaPrevia)})` : ""}.`
      : null;
    return {
      para: n.quien,
      motivo: [titulo, previa, r.motivo ? `Motivo: ${r.motivo.replace(/\.$/, "")}.` : null]
        .filter(Boolean)
        .join(" "),
    };
  }
  const motivo = [
    titulo,
    ultimaNoApto
      ? `En ${sig} previa se consideró no apto${ultimaNoApto.motivo ? ` por: ${ultimaNoApto.motivo.replace(/\.$/, "")}` : ""}.`
      : null,
    n.resultados?.length
      ? `Se cumplió con lo solicitado: ${n.resultados.join("; ")}.`
      : "Se cumplió con lo solicitado.",
  ]
    .filter(Boolean)
    .join(" ");
  return { para: n.quien, motivo };
}

const MESES_CORTOS = [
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

/** AAAA-MM-DD → «3 dic». */
function diaYMes(fecha: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha);
  if (!m) return fecha;
  return `${Number(m[3])} ${MESES_CORTOS[Number(m[2]) - 1]}`;
}

/** Una vuelta del hilo, en una línea: «Medicina interna · pasó a Cardiología · Soplo sistólico». */
export function textoVuelta(v: VueltaHilo): string {
  const que =
    v.respuesta === "no_apto"
      ? v.pasaA
        ? `pasó a ${v.pasaA}`
        : v.siguiente === "no_candidato"
          ? "no es candidato"
          : "no apto"
      : v.respuesta === "sin_pendientes"
        ? "por su parte se puede operar"
        : v.respuesta === "pidio_y_vuelve"
          ? "pidió algo y vuelve a valorar"
          : "pidió algo más";
  return [v.quien, que, v.motivo].filter(Boolean).join(" · ");
}

/**
 * La madre (o la interconsulta) espera, la decide la jefatura o falta decidir qué hacemos con lo que
 * no se pudo: no se imprime ni se palomea.
 */
export function enEsperaDelHilo(n: Pick<NodoHilo, "fase"> | null | undefined): boolean {
  return n?.fase === "espera" || n?.fase === "jefatura" || n?.fase === "no_se_pudo";
}

/**
 * Qué toca hacer con un pendiente abierto: pedirlo, recabarlo o nada por ahora (null: no es de
 * solicitud, o espera en su hilo). La misma respuesta para la tarjeta, la lista, su PDF, «Imprimir
 * solicitudes» y el modo pendientes: no se vuelve a deducir en cada pantalla.
 */
export function pasoDe(p: {
  tipo: TipoPendiente;
  solicitud?: SolicitudPendiente | null;
  hilo?: Pick<NodoHilo, "fase"> | null;
}): TiempoPendiente | null {
  return enEsperaDelHilo(p.hilo) ? null : tiempoDe(p);
}

/**
 * La línea de abajo de un nodo con fase (madre o interconsulta que valora): el detalle, «Falta pedir»
 * si toca pedirla y quién tiene la pelota. null en lo que cuelga (se lee con su tiempo, como siempre).
 */
export function lineaDelHilo(
  n: NodoHilo | null | undefined,
  ahora: string | Date = new Date(),
): string | null {
  if (!n || !n.fase || (!n.madre && n.tipo !== "interconsulta")) return null;
  const porPedir = n.fase === "pedir" || n.fase === "revalorar" ? faltaDelPrimerTiempo(n) : null;
  return [detalleHilo(n), porPedir, textoPelota(n, ahora)].filter(Boolean).join(" · ") || null;
}

/**
 * Lo que la 4-30-200 de un pendiente del hilo trae ya escrito (para quién y el motivo); null: el
 * borrador de siempre. La revaloración lleva lo que se cumplió; el eco va a Electrodiagnóstico.
 */
export function redaccionDelHilo(
  p: { tipo: TipoPendiente; descripcion: string | null; datos?: Record<string, unknown> | null },
  n: NodoHilo | null | undefined,
): { para: string; motivo: string | null } | null {
  const d = p.descripcion?.trim() ?? "";
  if (p.tipo === "estudio_gabinete") {
    const servicio = typeof p.datos?.servicio === "string" ? p.datos.servicio.trim() : "";
    const sig = n ? ` para la ${paraCual(n)}` : "";
    if (!d && !servicio) return null;
    return {
      para: servicio && d ? `${servicio} · ${d.toLowerCase()}` : servicio || d,
      motivo: d ? `Se solicita ${d.toLowerCase()}${sig}.` : null,
    };
  }
  if (!n) return null;
  if (n.madre) {
    // «Para ser atendido por», como en el catálogo de la 4-30-200.
    const para =
      n.madreTipo === "vpa"
        ? "Anestesiología · valoración preanestésica"
        : /interna/i.test(n.quien)
          ? "Medicina Interna · valoración preoperatoria"
          : n.quien;
    if (n.fase === "revalorar")
      return {
        // «Para ser atendido por»: también dice que es revaloración (decisión del 3 dic, d).
        para: para.includes("·")
          ? para.replace(/· valoración (preoperatoria|preanestésica)$/, "· revaloración $1")
          : `${para} · revaloración preoperatoria`,
        motivo: redaccionRevaloracion(n).motivo,
      };
    if (n.fase === "pedir" && para !== "Medicina Interna · valoración preoperatoria") {
      // Pasó de dueño (Cardiología): la hoja dice por qué la pidió el anterior.
      const u = n.ultima?.pasaA ? n.ultima : null;
      return {
        para,
        motivo: u
          ? `${u.quien}: no apto${u.motivo ? ` por ${u.motivo.replace(/\.$/, "")}` : ""}; solicita valoración preoperatoria por ${n.quien}.`
          : null,
      };
    }
    return null;
  }
  if (n.tipo !== "interconsulta") return null;
  if (n.fase === "revalorar")
    return {
      para: n.quien,
      motivo: `Se cumplió con lo solicitado. Se solicita revaloración para la ${paraCual(n)}.`,
    };
  return {
    para: n.quien,
    motivo: `Se solicita valoración por ${n.quien} para la ${paraCual(n)}${n.pedidoPor ? `, a petición de ${n.pedidoPor}` : ""}.`,
  };
}
