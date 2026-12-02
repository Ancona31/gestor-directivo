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
/** Sin hora de corte leída: la de fábrica (09:00, dos horas después del relevo). */
const CORTE_DE_FABRICA_MIN = 2 * 60;

/** De cuándo a cuándo se ve el acceso a la entrega del relevo de ahora (instantes ISO). */
export interface VentanaEntrega {
  inicio: string;
  fin: string;
}

/**
 * La ventana del acceso a la entrega (punto 3): de las 05:00 (`ENTREGA_HORA_INICIO`) a la hora de
 * corte que configura la jefatura (09:00 de fábrica), del día del relevo, en la hora del servicio.
 *
 * Se arma con lo que ya calcula la base en la zona de la unidad, sin zona en la app:
 *  - `corteRelevo`: el instante de las 07:00 del relevo (app.guardia_en → relevo.corte);
 *  - `limite`: el instante de la hora de corte de ese día (app.estado_entrega → limite).
 * El inicio son las 07:00 menos la distancia de pared entre las 05:00 y las 07:00.
 */
export function ventanaDeEntrega(
  corteRelevo: string | null | undefined,
  limite: string | null | undefined,
): VentanaEntrega | null {
  const corte = corteRelevo ? Date.parse(corteRelevo) : NaN;
  if (!Number.isFinite(corte)) return null;
  const antes = (minutosDe(HORA_DEL_RELEVO) - minutosDe(ENTREGA_HORA_INICIO)) * MINUTO;
  const fin = limite ? Date.parse(limite) : NaN;
  return {
    inicio: new Date(corte - antes).toISOString(),
    fin: new Date(Number.isFinite(fin) ? fin : corte + CORTE_DE_FABRICA_MIN * MINUTO).toISOString(),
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
