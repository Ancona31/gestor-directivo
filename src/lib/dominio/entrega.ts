/**
 * Entrega de guardia: reglas puras de la ronda de correcciones del 2 dic (puntos 3, 28, 29 y 30).
 * Sin React ni red; las usan Hoy en el piso, la barra lateral, «Más», el tablero y la entrega.
 */
import {
  ENTREGA_HORA_INICIO,
  ETIQUETA_GRUPO,
  GRUPO_PENDIENTE,
  textoPendiente,
  type GrupoPendiente,
  type TipoPendiente,
} from "./censo";

const MINUTO = 60_000;

const minutosDe = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Hora del corte del relevo (las 07:00 de pared): de ella se cuenta el inicio de la ventana. */
const HORA_DEL_RELEVO = "07:00";
/** Sin el fin leído: las 07:00 siguientes, cuando le toca entregar a la que sigue (0592). */
const FIN_DE_FABRICA_MIN = 24 * 60;

/** De cuándo a cuándo se ve el acceso a la entrega del relevo de ahora (instantes ISO). */
export interface VentanaEntrega {
  inicio: string;
  fin: string;
}

/**
 * La ventana del acceso a la entrega (punto 3): de las 05:00 (`ENTREGA_HORA_INICIO`) del día del
 * relevo a las 07:00 siguientes, en la hora del servicio. Pasada la hora de corte que configura la
 * jefatura (09:00 de fábrica) se sigue entregando, como tardía (Ángel, 5 dic; 0592).
 *
 * Se arma con lo que ya calcula la base en la zona de la unidad, sin zona en la app:
 *  - `corteRelevo`: el instante de las 07:00 del relevo (app.guardia_en → relevo.corte);
 *  - `fin`: hasta cuándo se cierra (app.estado_entrega → hasta);
 *  - `inicioBase`: el instante de las 05:00 que la base ya exige al cerrar (app.estado_entrega →
 *    inicio, 0330). Si llega, manda: la pantalla abre justo cuando la base deja cerrar.
 * Sin `inicioBase`, el inicio son las 07:00 menos la distancia de pared entre las 05:00 y las 07:00.
 */
export function ventanaDeEntrega(
  corteRelevo: string | null | undefined,
  finBase: string | null | undefined,
  inicioBase?: string | null,
): VentanaEntrega | null {
  const corte = corteRelevo ? Date.parse(corteRelevo) : NaN;
  if (!Number.isFinite(corte)) return null;
  const antes = (minutosDe(HORA_DEL_RELEVO) - minutosDe(ENTREGA_HORA_INICIO)) * MINUTO;
  const fin = finBase ? Date.parse(finBase) : NaN;
  const inicio = inicioBase ? Date.parse(inicioBase) : NaN;
  return {
    inicio: new Date(Number.isFinite(inicio) ? inicio : corte - antes).toISOString(),
    fin: new Date(Number.isFinite(fin) ? fin : corte + FIN_DE_FABRICA_MIN * MINUTO).toISOString(),
  };
}

/** ¿Se ve el acceso a la entrega en este instante? Desde el inicio y hasta antes del corte. */
export function entregaAbierta(
  v: VentanaEntrega | null | undefined,
  ahora: Date | number,
): boolean {
  if (!v) return false;
  const t = typeof ahora === "number" ? ahora : ahora.getTime();
  return t >= Date.parse(v.inicio) && t < Date.parse(v.fin);
}

/** Milisegundos hasta que la ventana abre o cierra (para volver a pintar); null si ya pasó. */
export function hastaElCambio(v: VentanaEntrega | null | undefined, ahora: number): number | null {
  if (!v) return null;
  const inicio = Date.parse(v.inicio);
  const fin = Date.parse(v.fin);
  if (ahora < inicio) return inicio - ahora;
  if (ahora < fin) return fin - ahora;
  return null;
}

// ── Periodo de la guardia que se entrega (0331) ─────────────────────────────────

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

/** «1 dic» de una fecha AAAA-MM-DD (sin zona: es una fecha de pared). */
function diaCorto(fecha: string): string {
  const [, m, d] = fecha.split("-").map(Number);
  return `${d} ${MESES_CORTOS[m - 1]}`;
}

/**
 * «Guardia del 1 dic 07:00 al 2 dic 07:00»: el periodo que cubre la entrega del relevo `corte`
 * (AAAA-MM-DD), de las 07:00 del día anterior a las 07:00 del corte, en la hora del servicio. Lo
 * de la guardia entrante (después de las 07:00 del corte) es de la siguiente entrega.
 */
export function textoPeriodoDelRelevo(corte: string | null | undefined): string {
  if (!corte || !/^\d{4}-\d{2}-\d{2}$/.test(corte)) return "";
  const t = Date.UTC(
    Number(corte.slice(0, 4)),
    Number(corte.slice(5, 7)) - 1,
    Number(corte.slice(8, 10)),
  );
  const antes = new Date(t - 86_400_000).toISOString().slice(0, 10);
  return `Guardia del ${diaCorto(antes)} 07:00 al ${diaCorto(corte)} 07:00`;
}

/** La otra entrega que le hicieron a la guardia de quien mira (1371), en Hoy y en la entrega. */
export const RUTA_ENTREGA_POR_RECIBIR = "/hoy/entrega?ver=por-recibir";

/**
 * «La Guardia A entregó tarde, a las 05:30» y «Guardia A → Guardia B · guardia del 1 dic 07:00 al
 * 2 dic 07:00»: de qué guardia es esa entrega. `hora` ya en la zona de la unidad.
 */
export function textosPorRecibir(
  e: {
    corte: string;
    entrega: { nombre: string } | null;
    recibe: { nombre: string } | null;
    tarde: boolean;
  },
  hora: string,
): { titulo: string; detalle: string } {
  const de = e.entrega?.nombre ?? "";
  return {
    titulo: e.tarde
      ? `La Guardia ${de} entregó tarde, a las ${hora}`
      : `La Guardia ${de} entregó el piso a las ${hora}`,
    detalle: `Guardia ${de} → Guardia ${e.recibe?.nombre ?? ""} · ${textoPeriodoDelRelevo(e.corte).replace(/^Guardia/, "guardia")}`,
  };
}

// ── Hora de corte a la vista durante la entrega (defecto D7) ────────────────────

export interface CorteDeLaEntrega {
  /** Ya le toca entregar a la guardia siguiente (lo dice la base): la entrega no se puede cerrar. */
  vencida: boolean;
  /** Ya pasó la hora de corte: se puede cerrar todavía, como tardía (0592). */
  tarde: boolean;
  /** «Corte 09:00 · quedan 40 min», «Corte 09:00 · ya pasó: tardía» o «Corte 09:00 · ya pasó». */
  texto: string;
}

/** «40 min», «1 h 5 min»; de tres horas en adelante, solo las horas («8 h»). Menos de un minuto, 1. */
export function tiempoRestante(ms: number): string {
  const min = Math.max(1, Math.ceil(ms / MINUTO));
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h >= 3) return `${h} h`;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

/**
 * La hora de corte y lo que falta, para verlo al entrar y en cada pantalla de la entrega (D7: si el
 * corte pasaba a media entrega, se sabía hasta la revisión final). `limite` es el instante que da
 * la base (app.estado_entrega); `hora`, ese instante como «09:00» en la hora del servicio. Pasada
 * la hora de corte se sigue entregando, como tardía (0592); solo la base dice cuándo ya no
 * (`vencidaSegunLaBase`: le toca a la guardia siguiente).
 */
export function corteDeLaEntrega(
  limite: string | null | undefined,
  hora: string,
  ahora: number,
  vencidaSegunLaBase = false,
): CorteDeLaEntrega | null {
  if (vencidaSegunLaBase)
    return {
      vencida: true,
      tarde: false,
      texto: hora ? `Corte ${hora} · ya pasó` : "Corte · ya pasó",
    };
  const fin = limite ? Date.parse(limite) : NaN;
  if (!Number.isFinite(fin)) return null;
  const tarde = ahora >= fin;
  return {
    vencida: false,
    tarde,
    texto: tarde
      ? `Corte ${hora} · ya pasó: tardía`
      : `Corte ${hora} · quedan ${tiempoRestante(fin - ahora)}`,
  };
}

// ── Concentrado de pendientes (puntos 28 y 29) ──────────────────────────────────

/** Lo mínimo de un paciente de la entrega para el concentrado. */
export interface PacienteConPendientes {
  estancia_id: string;
  cama: string | null;
  paciente: { nombre: string };
  pendientes: readonly { id: string; tipo: TipoPendiente; descripcion: string | null }[];
}

export interface RenglonConcentrado {
  estanciaId: string;
  cama: string | null;
  nombre: string;
  /** Los pendientes de ese tipo, como se leen («Pedir laboratorios prequirúrgicos»). */
  textos: string[];
}

export interface GrupoConcentrado {
  grupo: GrupoPendiente;
  etiqueta: string;
  /** Cuántos pendientes de ese tipo (no pacientes). */
  conteo: number;
  renglones: RenglonConcentrado[];
}

export interface Concentrado {
  /** «Pendientes: N» de la revisión final: todos los pendientes abiertos de la entrega. */
  total: number;
  grupos: GrupoConcentrado[];
}

/** Orden de camas «natural» (301 antes que 1001); sin cama, al final. */
function porCama(a: RenglonConcentrado, b: RenglonConcentrado): number {
  if (a.cama === b.cama) return a.nombre.localeCompare(b.nombre, "es");
  if (a.cama === null) return 1;
  if (b.cama === null) return -1;
  return a.cama.localeCompare(b.cama, "es", { numeric: true });
}

/** Mismo orden de grupos que «Pendientes del piso» cuando empatan en conteo. */
const ORDEN_GRUPO = Object.keys(ETIQUETA_GRUPO);

/**
 * Concentrado de pendientes al final de la entrega: por tipo (los grupos de Hoy en el piso), con
 * su conteo y, dentro, cama y nombre de cada paciente. Un paciente que aparece en dos secciones
 * (p. ej. ingreso y fuera de la unidad) cuenta una sola vez. El tipo con más pendientes, primero.
 */
export function concentradoDePendientes(pacientes: readonly PacienteConPendientes[]): Concentrado {
  const vistos = new Set<string>();
  const grupos = new Map<GrupoPendiente, GrupoConcentrado>();
  let total = 0;
  for (const p of pacientes) {
    if (vistos.has(p.estancia_id)) continue;
    vistos.add(p.estancia_id);
    const vistosPendiente = new Set<string>();
    for (const x of p.pendientes) {
      if (vistosPendiente.has(x.id)) continue;
      vistosPendiente.add(x.id);
      const grupo = GRUPO_PENDIENTE[x.tipo] ?? "otros";
      let g = grupos.get(grupo);
      if (!g) {
        g = { grupo, etiqueta: ETIQUETA_GRUPO[grupo], conteo: 0, renglones: [] };
        grupos.set(grupo, g);
      }
      g.conteo += 1;
      total += 1;
      const texto = textoPendiente(x);
      const renglon = g.renglones.find((r) => r.estanciaId === p.estancia_id);
      if (renglon) renglon.textos.push(texto);
      else
        g.renglones.push({
          estanciaId: p.estancia_id,
          cama: p.cama,
          nombre: p.paciente.nombre,
          textos: [texto],
        });
    }
  }
  const lista = [...grupos.values()];
  for (const g of lista) g.renglones.sort(porCama);
  lista.sort(
    (a, b) => b.conteo - a.conteo || ORDEN_GRUPO.indexOf(a.grupo) - ORDEN_GRUPO.indexOf(b.grupo),
  );
  return { total, grupos: lista };
}

/** «Laboratorios 3 → 305 Pérez, 312 López»: la línea de un grupo para leerla de corrido. */
export function lineaDeGrupo(g: GrupoConcentrado): string {
  const quienes = g.renglones.map((r) => `${r.cama ?? "Sin cama"} ${r.nombre}`).join(", ");
  return `${g.etiqueta} ${g.conteo} → ${quienes}`;
}

// ── Franja de guardias (punto 30) ───────────────────────────────────────────────

const TRATAMIENTO = /^(dr|dra|r[1-6])\.?$/i;
const PARTICULA = /^(de|del|la|las|los|y)$/i;

/** «AL» de «Dra. Ana López Pérez»: las dos primeras iniciales que importan. */
export function inicialesDe(nombre: string): string {
  const palabras = nombre
    .trim()
    .split(/\s+/)
    .filter((p) => p && !TRATAMIENTO.test(p) && !PARTICULA.test(p));
  const letras = palabras
    .slice(0, 2)
    .map((p) => p.charAt(0))
    .join("")
    .toLocaleUpperCase("es");
  return letras || "?";
}

// ── Fotos, documentos y radiografías de la tarjeta (punto 27) ─────────────────────

/** Lo mínimo de un adjunto de la ficha para agruparlo. */
export interface AdjuntoAgrupable {
  id: string;
  tipo: "estudio" | "documento";
  modalidad: string | null;
  anulado_en: string | null;
  /** Foto de un pendiente (VPO, VPA, ECG, tele, Rx de control): 0120, 0135. */
  pendiente_id?: string | null;
  /** Foto de la hoja de laboratorio: 0145. */
  bateria_id?: string | null;
}

export type ClaveGrupoAdjuntos = "estudios" | "fotos" | "documentos";

export interface GrupoAdjuntos<T extends AdjuntoAgrupable> {
  clave: ClaveGrupoAdjuntos;
  etiqueta: string;
  adjuntos: T[];
}

/**
 * Todo lo que la ficha tiene adjunto, en tres grupos que se abren desde la tarjeta de la entrega:
 *  - Radiografías (o «Estudios de imagen» si hay TAC, RM u otro): los estudios.
 *  - Fotos: lo fotografiado en su lugar fijo (VPO, VPA, ECG, hoja de laboratorio).
 *  - Documentos: los demás documentos (PDF o foto) que se subieron a la ficha.
 * Sin los anulados; en el orden en que llegan (el de la ficha: el más reciente primero).
 */
export function gruposDeAdjuntos<T extends AdjuntoAgrupable>(
  adjuntos: readonly T[],
): GrupoAdjuntos<T>[] {
  const vivos = adjuntos.filter((a) => !a.anulado_en);
  const estudios = vivos.filter((a) => a.tipo === "estudio");
  const fotos = vivos.filter((a) => a.tipo === "documento" && (a.pendiente_id || a.bateria_id));
  const documentos = vivos.filter(
    (a) => a.tipo === "documento" && !a.pendiente_id && !a.bateria_id,
  );
  const grupos: GrupoAdjuntos<T>[] = [
    {
      clave: "estudios",
      etiqueta: estudios.every((a) => (a.modalidad ?? "rx") === "rx")
        ? "Radiografías"
        : "Estudios de imagen",
      adjuntos: estudios,
    },
    { clave: "fotos", etiqueta: "Fotos", adjuntos: fotos },
    { clave: "documentos", etiqueta: "Documentos", adjuntos: documentos },
  ];
  return grupos.filter((g) => g.adjuntos.length > 0);
}
