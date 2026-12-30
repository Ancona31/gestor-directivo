/**
 * Secciones que se pliegan en la ficha del paciente: «Protocolo prequirúrgico», «Pendientes» y
 * «Más» (Ángel, 11 dic); desde la tarjeta del paciente (18 dic), cada bloque. Las tres con el mismo gesto; lo que cada quien deja plegado se recuerda en
 * ESE aparato y para todos los pacientes (no paciente por paciente). De fábrica, protocolo y
 * pendientes salen abiertas y «Más» plegada, como antes.
 *
 * Aquí, solo reglas puras: qué abre de fábrica, cómo se guarda (versionado; lo que no se entiende
 * se descarta) y qué dice cada sección en su encabezado. Sin reloj, sin almacenamiento.
 */
import type { TipoPendiente } from "./censo/tipos";

export type SeccionFicha =
  | "protocolo"
  | "pendientes"
  | "antecedentes"
  | "mas"
  | "resultado"
  | "material"
  | "laboratorios"
  | "estudios"
  | "acciones"
  | "valoraciones"
  | "datos"
  | "registro";

/**
 * Los bloques de la tarjeta del paciente (Ángel, 18 dic: «bloques ordenados y plegables»), en el
 * orden en que se acomodan en la retícula. «Más» ya no existe en la tarjeta (sus partes son
 * bloques propios); se conserva solo para leer lo que un aparato guardó antes.
 */
export const BLOQUES_TARJETA: readonly SeccionFicha[] = [
  "pendientes",
  "antecedentes",
  "resultado",
  "protocolo",
  "material",
  "laboratorios",
  "estudios",
  "acciones",
  "valoraciones",
  "datos",
  "registro",
];

export const SECCIONES_FICHA: readonly SeccionFicha[] = [...BLOQUES_TARJETA, "mas"];

/**
 * Como viene de fábrica: todo abierto salvo valoraciones, datos y registro (maqueta aprobada de la
 * tarjeta) y «Más» (la ficha de antes).
 */
export const ABIERTA_DE_FABRICA: Readonly<Record<SeccionFicha, boolean>> = {
  protocolo: true,
  pendientes: true,
  antecedentes: true,
  mas: false,
  resultado: true,
  material: true,
  laboratorios: true,
  estudios: true,
  acciones: true,
  valoraciones: false,
  datos: false,
  registro: false,
};

/** Llave en `localStorage`: del aparato, no de la persona ni del paciente. */
export const CLAVE_ALMACEN_FICHA = "gd:ficha-secciones";

const VERSION = 1;

/** Solo lo que difiere de fábrica. */
export type PreferenciaFicha = Partial<Record<SeccionFicha, boolean>>;

/** Lee lo guardado; cualquier cosa rara (otra versión, JSON roto, claves ajenas) vale fábrica. */
export function leerPreferenciaFicha(crudo: string | null): PreferenciaFicha {
  if (!crudo) return {};
  try {
    const v: unknown = JSON.parse(crudo);
    if (!v || typeof v !== "object" || (v as { v?: unknown }).v !== VERSION) return {};
    const abiertas = (v as { abiertas?: unknown }).abiertas;
    if (!abiertas || typeof abiertas !== "object") return {};
    const p: PreferenciaFicha = {};
    for (const s of SECCIONES_FICHA) {
      const x = (abiertas as Record<string, unknown>)[s];
      if (typeof x === "boolean" && x !== ABIERTA_DE_FABRICA[s]) p[s] = x;
    }
    return p;
  } catch {
    return {};
  }
}

/** Lo que se guarda; `null` si es igual a fábrica (se borra la llave). */
export function escribirPreferenciaFicha(p: PreferenciaFicha): string | null {
  const abiertas: PreferenciaFicha = {};
  for (const s of SECCIONES_FICHA) {
    const x = p[s];
    if (typeof x === "boolean" && x !== ABIERTA_DE_FABRICA[s]) abiertas[s] = x;
  }
  return Object.keys(abiertas).length ? JSON.stringify({ v: VERSION, abiertas }) : null;
}

export function seccionAbierta(p: PreferenciaFicha, s: SeccionFicha): boolean {
  return p[s] ?? ABIERTA_DE_FABRICA[s];
}

export function cambiarSeccion(
  p: PreferenciaFicha,
  s: SeccionFicha,
  abierta: boolean,
): PreferenciaFicha {
  const nueva = { ...p };
  if (abierta === ABIERTA_DE_FABRICA[s]) delete nueva[s];
  else nueva[s] = abierta;
  return nueva;
}

/** «Plegar todo» / «Abrir todo»: los bloques dados quedan todos plegados o todos abiertos. */
export function cambiarTodas(
  p: PreferenciaFicha,
  secciones: readonly SeccionFicha[],
  abierta: boolean,
): PreferenciaFicha {
  let nueva = p;
  for (const s of secciones) nueva = cambiarSeccion(nueva, s, abierta);
  return nueva;
}

// ─── Lo que dice cada encabezado ─────────────────────────────────────────────

/** Nombre corto de cada renglón del protocolo, para decir qué falta en una línea. */
export const NOMBRE_CORTO_PROTOCOLO: Partial<Record<TipoPendiente, string>> = {
  labs_prequirurgicos: "Laboratorios",
  labs_tomados: "Laboratorios",
  tomar_tsh: "TSH",
  ecg: "ECG",
  rx_lesion: "Rx de la lesión",
  rx_torax: "Tele de tórax",
  vpo: "VPO",
  vpa: "VPA",
};

/** Un renglón del protocolo que todavía cuenta como faltante (abierto, o hecho pero vencido). */
export interface FaltanteProtocolo {
  tipo: TipoPendiente;
  /** Laboratorios hechos que ya vencieron (0155): vuelven a faltar. */
  vencido?: boolean;
}

/** Los nombres de lo que falta, en el orden de la lista y sin repetir. */
export function nombresFaltantes(faltan: readonly FaltanteProtocolo[]): string[] {
  const nombres: string[] = [];
  for (const f of faltan) {
    const base = NOMBRE_CORTO_PROTOCOLO[f.tipo] ?? f.tipo;
    const nombre = f.vencido ? `${base} vencidos` : base;
    if (!nombres.includes(nombre)) nombres.push(nombre);
  }
  return nombres;
}

/** Hasta tres nombres caben; si son más, dos y «y N más». */
const CABEN = 3;

/**
 * El protocolo plegado: «Completo», o qué le falta («Falta 1: VPO», «Faltan 2: VPO, ECG»,
 * «Faltan 5: VPO, ECG y 3 más»). Recibe lo mismo con lo que la ficha decide «Completo» (renglones
 * abiertos y laboratorios vencidos), así la línea y la lista no pueden decir cosas distintas.
 * `delJuez` (`faltaSegunElJuez`): lo que falta según la base y no tiene renglón aquí («Falta 1:
 * Valoración de Cardiología»); con algo ahí nunca dice «Completo».
 */
export function resumenProtocolo(
  faltan: readonly FaltanteProtocolo[],
  delJuez: { valoraciones: readonly string[]; otras: readonly string[] } = {
    valoraciones: [],
    otras: [],
  },
): string {
  const nombres = [...nombresFaltantes(faltan), ...delJuez.valoraciones];
  const n = nombres.length;
  const { otras } = delJuez;
  // «Corregir Hb 5, menor de 10»: no es un renglón que falte, se dice como lo dice la base.
  if (n === 0 && otras.length)
    return otras.length === 1 ? otras[0] : `${otras[0]} y ${otras.length - 1} más`;
  if (n === 0) return "Completo";
  const lista =
    n <= CABEN
      ? nombres.join(", ")
      : `${nombres.slice(0, CABEN - 1).join(", ")} y ${n - (CABEN - 1)} más`;
  return `${n === 1 ? "Falta 1" : `Faltan ${n}`}: ${lista}`;
}

/** Partes de la línea de «Pendientes»: la cuenta y, aparte (en rojo), los prioritarios. */
export interface ResumenPendientes {
  texto: string;
  prioritarios: string | null;
}

/**
 * Pendientes plegados: «Sin pendientes», «3 sin resolver», «3 sin resolver · 1 prioritario».
 * Cuenta lo mismo que el censo (`conPendientesAbiertos`): todos los abiertos.
 */
export function resumenPendientes(abiertos: number, prioritarios: number): ResumenPendientes {
  if (abiertos <= 0) return { texto: "Sin pendientes", prioritarios: null };
  return {
    texto: `${abiertos} sin resolver`,
    prioritarios:
      prioritarios > 0
        ? `${prioritarios} ${prioritarios === 1 ? "prioritario" : "prioritarios"}`
        : null,
  };
}

/** La línea completa (para el lector de pantalla y las pruebas). */
export function lineaPendientes(r: ResumenPendientes): string {
  return r.prioritarios ? `${r.texto} · ${r.prioritarios}` : r.texto;
}
