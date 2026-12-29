/**
 * La página pública de la programación quirúrgica (1394; maqueta aprobada por Ángel el 26-dic): lo que ve
 * quien abre la dirección, que es siempre la misma, y cómo va para el moderador (eso, igual para el enlace
 * semanal de la colegiada, 1415). Sin Next ni React.
 *
 * Lo que sale es lo de la maqueta y nada más. La base ya no manda afiliación, agregado, edad, sexo,
 * diagnóstico ni códigos; `programacionDelDia` copia campo por campo, así que tampoco pasarían a la
 * página si un día la base los mandara.
 */
import { quienCorto } from "@/lib/dominio/censo/ya-hecho";
import { quienYCuando, type QuienCambio } from "@/lib/dominio/guardado";
import { diasEntre, fechaLarga, mayuscula, sumarDias } from "../dia";
import { contar, turnoOficial } from "./oficial";
import type { Turno } from "./tipos";

export const RUTA_DIA_PUBLICO = "/dia";
export const esRutaDiaPublico = (ruta: string) =>
  ruta === RUTA_DIA_PUBLICO || ruta.startsWith(`${RUTA_DIA_PUBLICO}/`);

/* ── Para el moderador ────────────────────────────────────────────────────── */

/** Las dos direcciones fijas: la de la programación liberada (1394) y la semanal de la colegiada (1415). */
export type QueEnlace = "programacion" | "colegiada";

/** «Leer» no la crea; las demás la mueven. */
export type AccionEnlaceDia = "leer" | "compartir" | "encender" | "cambiar" | "apagar";
export const ACCIONES_ENLACE_DIA: readonly AccionEnlaceDia[] = [
  "leer",
  "compartir",
  "encender",
  "cambiar",
  "apagar",
];

/** El enlace que se tenía a la vista. `movimiento` sube cada vez que se apaga o se enciende. */
export interface EnlaceVisto {
  id: string;
  movimiento: number;
}

export interface EnlaceDia {
  /** El vigente, encendido o apagado: con él se enciende, se cambia o se apaga justo ese. */
  visto: EnlaceVisto | null;
  apagado: boolean;
  /** Apagado no se enseña: nadie puede abrirlo. */
  url: string | null;
  /** Está encendido, pero la clave del servidor cambió y ya no se puede volver a copiar. */
  sinCopia: boolean;
  /** Ya no era el que se tenía a la vista: no se tocó nada y este es el de ahora. Quién lo movió y cuándo. */
  choque: { por: QuienCambio | null; en: string | null } | null;
  /** Solo la de la colegiada: «Enviar solo al cerrar». */
  envioAutomatico?: boolean;
  /** Solo la de la colegiada: aún no se crea, pero abren los que se repartieron para una semana. */
  deSemana?: boolean;
}

/** «Lo apagó Dra. Cámara · 10:42, hace 2 min. Así está ahora.» `antes`: el que se tenía a la vista. */
export function avisoDeChoque(
  e: EnlaceDia,
  antes: EnlaceVisto | null,
  zona: string,
  ahora: number = Date.now(),
): string {
  if (!e.choque?.por) return "Alguien lo cambió mientras lo veías. Así está ahora.";
  const { por } = e.choque;
  // `por` es quien lo movió al último. Solo si nadie ha movido el nuevo es también quien lo cambió (que nace
  // apagado si el de antes lo estaba).
  const loCambio = e.visto?.id !== antes?.id && e.visto?.movimiento === 0;
  const [tu, el] = loCambio
    ? ["lo cambiaste por otro", "Lo cambió por otro"]
    : e.apagado
      ? ["lo apagaste", "Lo apagó"]
      : ["lo encendiste", "Lo encendió"];
  const cuando = quienYCuando({ por: null, en: e.choque.en }, zona, ahora);
  const quien = por.tu ? `Ya ${tu} tú` : `${el} ${quienCorto(por)}`;
  return `${[quien, cuando].filter(Boolean).join(" · ")}. Así está ahora.`;
}

/** Lo que se dice junto a cambiar la dirección por otra. */
export const ENLACE_ANTERIOR =
  "El enlace anterior y su código QR dejan de servir: hay que repartir el nuevo";

/** «argus.ejemplo/dia/k7Qm…»: para reconocerlo; se copia entero. */
export const direccionCorta = (url: string): string =>
  url.replace(/^https?:\/\//, "").replace(/([^/]{4})[^/]*$/, "$1…");

/* ── La página pública ────────────────────────────────────────────────────── */

export interface FilaPublica {
  sala: string;
  turno: Turno | null;
  /** «07:30–14:00», el de su turno en la copia liberada. */
  horario: string | null;
  inicio: string;
  fin: string;
  servicio: string;
  procedencia: string | null;
  paciente: string | null;
  procedimiento: string | null;
  cirujano: string | null;
  anestesiologo: string | null;
  marca: { tipo: "nueva" | "cambio" | "quitada"; antes: string | null } | null;
}

export interface DiaPublico {
  fecha: string;
  festivo: string | null;
  version: number;
  liberadaEn: string;
  /** Hay cambios que aún no se liberan (cuáles, no se dice). */
  porLiberar: boolean;
  filas: FilaPublica[];
}

export interface ProgramacionPublicada {
  estado: "publicada";
  hospital: string;
  /** El hospital puso su logo: se pide aparte. */
  logo: boolean;
  zona: string;
  /** Qué día es hoy en el hospital. */
  hoy: string;
  /** La dirección de siempre. No: un enlace de un día repartido antes, que termina con él. */
  fijo: boolean;
  /** Lo liberado de hoy en adelante; vacío, todavía nada. */
  dias: DiaPublico[];
  /** Con qué se compara lo que se enseña: cambia con la versión; deja de haber al apagarlo. */
  huella: string;
  /** Hasta la medianoche de la unidad: ahí termina un día. */
  faltanMs: number;
}
export type ProgramacionDelDia = { estado: "espera" | "no_disponible" } | ProgramacionPublicada;

type Objeto = Record<string, unknown>;
const obj = (v: unknown): Objeto =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Objeto) : {};
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const TURNOS: readonly unknown[] = ["matutino", "vespertino", "nocturno"];
const MARCAS: readonly unknown[] = ["nueva", "cambio", "quitada"];

function filaPublica(x: unknown): FilaPublica {
  const f = obj(x);
  const m = obj(f.marca);
  return {
    sala: txt(f.sala) ?? "",
    turno: TURNOS.includes(f.turno) ? (f.turno as Turno) : null,
    horario: txt(f.horario),
    inicio: txt(f.inicio) ?? "",
    fin: txt(f.fin) ?? "",
    servicio: txt(f.servicio) ?? "",
    procedencia: txt(f.procedencia),
    paciente: txt(f.paciente),
    procedimiento: txt(f.procedimiento),
    cirujano: txt(f.cirujano),
    anestesiologo: txt(f.anestesiologo),
    marca: MARCAS.includes(m.tipo)
      ? { tipo: m.tipo as "nueva" | "cambio" | "quitada", antes: txt(m.antes) }
      : null,
  };
}

/** De la base a la página. Todo lo que no es «publicada» o «espera» es lo mismo: no disponible. */
export function programacionDelDia(datos: unknown): ProgramacionDelDia {
  const d = obj(datos);
  if (d.estado === "espera") return { estado: "espera" };
  const zona = txt(d.zona);
  // Sin la zona del hospital no se enseña ninguna hora: no se supone una.
  if (d.estado !== "publicada" || !zona) return { estado: "no_disponible" };
  return {
    estado: "publicada",
    hospital: txt(d.hospital) ?? "",
    logo: d.logo === true,
    zona,
    hoy: txt(d.hoy) ?? "",
    fijo: d.fijo === true,
    huella: txt(d.huella) ?? "",
    faltanMs: Math.max(0, Number(d.faltan_ms) || 0),
    dias: lista(d.dias).map((x) => {
      const y = obj(x);
      return {
        fecha: String(y.fecha ?? ""),
        festivo: txt(y.festivo),
        version: Number(y.version) || 1,
        liberadaEn: String(y.liberada_en ?? ""),
        porLiberar: y.por_liberar === true,
        filas: lista(y.filas).map(filaPublica),
      };
    }),
  };
}

/* ── Los días, en palabras ────────────────────────────────────────────────── */

const mesDe = (f: string) => fechaLarga(f).replace(/^.* de /, "");
const sinMes = (f: string) => fechaLarga(f).replace(/ de \S+$/, "");

/**
 * «del lunes 18 de enero» · «del viernes 15 al lunes 18 de enero» · si no son seguidos, uno por uno: «del
 * viernes 15, lunes 18 y martes 19 de enero». El mes se dice donde cambia.
 */
export function rangoPublico(dias: readonly string[]): string {
  const a = dias[0];
  const b = dias.at(-1);
  if (!a || !b) return "";
  if (a === b) return `del ${fechaLarga(a)}`;
  const corto = (f: string, sigue: string) =>
    mesDe(f) === mesDe(sigue) ? sinMes(f) : fechaLarga(f);
  if (diasEntre(a, b) === dias.length - 1) return `del ${corto(a, b)} al ${fechaLarga(b)}`;
  return `del ${dias
    .slice(0, -1)
    .map((f, i) => corto(f, dias[i + 1]))
    .join(", ")} y ${fechaLarga(b)}`;
}

/** Para elegir el día: «Hoy», «Mañana» o «Lunes», y «18 ene». */
export const etiquetaDia = (fecha: string, hoy: string): { cual: string; dia: string } => ({
  cual:
    fecha === hoy
      ? "Hoy"
      : hoy && fecha === sumarDias(hoy, 1)
        ? "Mañana"
        : mayuscula(fechaLarga(fecha).split(" ")[0]),
  dia: `${Number(fecha.slice(8))} ${mesDe(fecha).slice(0, 3)}`,
});

/* ── Las cirugías de un día ───────────────────────────────────────────────── */

export interface FiltroPublico {
  sala: string | null;
  servicio: string | null;
  soloCambios: boolean;
}
export const SIN_FILTRO: FiltroPublico = { sala: null, servicio: null, soloCambios: false };

export interface TurnoPublico {
  titulo: string;
  horario: string | null;
  filas: FilaPublica[];
}
export interface SalaPublica {
  sala: string;
  turnos: TurnoPublico[];
}

/** «Cama 221» → «221»; de fuera, «EXT»; sin cama, un guion. `voz`: lo que dice el lector de pantalla. */
export function camaPublica(procedencia: string | null): { texto: string; voz: string | null } {
  if (!procedencia) return { texto: "–", voz: "sin cama asignada" };
  if (procedencia === "Externo") return { texto: "EXT", voz: "externo" };
  return { texto: procedencia.replace(/^cama /i, ""), voz: null };
}

/** Las que sí van (sin las tachadas de una versión). */
export const lasQueVan = (filas: readonly FilaPublica[]) =>
  filas.filter((f) => f.marca?.tipo !== "quitada");
export const cirugiasDe = (s: SalaPublica) => s.turnos.flatMap((t) => t.filas);

/** Por sala y, dentro, por turno; en el orden de la base. */
export function salasPublicas(d: DiaPublico, filtro: FiltroPublico = SIN_FILTRO): SalaPublica[] {
  const salas = new Map<string, Map<Turno | null, TurnoPublico>>();
  for (const f of d.filas) {
    if (filtro.sala && f.sala !== filtro.sala) continue;
    if (filtro.servicio && f.servicio !== filtro.servicio) continue;
    if (filtro.soloCambios && !f.marca) continue;
    const turnos = salas.get(f.sala) ?? new Map<Turno | null, TurnoPublico>();
    salas.set(f.sala, turnos);
    const t = turnos.get(f.turno) ?? {
      titulo: turnoOficial(d.fecha, f.turno),
      horario: null,
      filas: [],
    };
    turnos.set(f.turno, t);
    t.horario ??= f.horario;
    t.filas.push(f);
  }
  return [...salas].map(([sala, turnos]) => ({ sala, turnos: [...turnos.values()] }));
}

/** Lo que se puede elegir en los filtros de ese día. */
export const opcionesPublicas = (d: DiaPublico): { salas: string[]; servicios: string[] } => ({
  salas: [...new Set(d.filas.map((f) => f.sala))].filter(Boolean),
  servicios: [...new Set(d.filas.map((f) => f.servicio))].filter(Boolean).sort(),
});

/** Lo elegido, sin lo que ya no viene en la versión nueva. */
export function filtroPosible(d: DiaPublico, f: FiltroPublico): FiltroPublico {
  const { salas, servicios } = opcionesPublicas(d);
  return {
    sala: f.sala && salas.includes(f.sala) ? f.sala : null,
    servicio: f.servicio && servicios.includes(f.servicio) ? f.servicio : null,
    soloCambios: f.soloCambios && cambiosPublicos(d) !== null,
  };
}

const SOLO_HORA = /^\d{2}:\d{2}$/;
const cuantas = (n: number, una: string, varias: string) =>
  n ? (n === 1 ? `una ${una}` : `${n} ${varias}`) : null;

/** «3 cambios contra la versión 1» y «Una cambió de hora, una es nueva y una ya no va.»; o nada. */
export function cambiosPublicos(d: DiaPublico): { titulo: string; detalle: string } | null {
  const marcas = d.filas.flatMap((f) => (f.marca ? [f.marca] : []));
  if (!marcas.length || d.version < 2) return null;
  const de = (tipo: string) => marcas.filter((m) => m.tipo === tipo);
  const cambio = de("cambio");
  const hora =
    cambio.length && cambio.every((m) => SOLO_HORA.test(m.antes ?? "")) ? " de hora" : "";
  const partes = [
    cuantas(cambio.length, `cambió${hora}`, `cambiaron${hora}`),
    cuantas(de("nueva").length, "es nueva", "son nuevas"),
    cuantas(de("quitada").length, "ya no va", "ya no van"),
  ].filter((x) => x !== null);
  const frase =
    partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : partes[0];
  return {
    titulo: `${contar(marcas.length, "cambio")} contra la versión ${d.version - 1}`,
    detalle: `${mayuscula(frase)}.`,
  };
}

/** Lo que salió mientras se miraba: los días con otra versión y los que se acaban de liberar. */
export function novedades(
  antes: readonly DiaPublico[],
  ahora: readonly DiaPublico[],
): { fecha: string; version: number }[] {
  const tenia = new Map(antes.map((d) => [d.fecha, d.version]));
  return ahora
    .filter((d) => d.version > (tenia.get(d.fecha) ?? 0))
    .map((d) => ({ fecha: d.fecha, version: d.version }));
}

/** El aviso de lo que acaba de salir, para quien está viendo el día `elegido`. */
export function avisoDeNovedades(
  nuevas: readonly { fecha: string; version: number }[],
  elegido: string,
): { titulo: string; detalle: string } | null {
  if (!nuevas.length) return null;
  const cual = (n: { fecha: string; version: number }) =>
    n.version > 1 ? `la versión ${n.version} del ${sinMes(n.fecha)}` : `la del ${sinMes(n.fecha)}`;
  const nombres = nuevas.map(cual);
  const laVe = nuevas.some((n) => n.fecha === elegido);
  return {
    titulo: `Acaba de salir ${
      nombres.length > 1 ? `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}` : nombres[0]
    }`,
    detalle: !laVe
      ? "Elige ese día arriba para verla."
      : nuevas.length > 1
        ? "Ya estás viendo lo más nuevo."
        : "Ya es la que estás viendo.",
  };
}

/**
 * El robot que arma la vista previa de un mensaje (WhatsApp, Facebook, Telegram, iMessage…), un asistente
 * o un buscador: recibe solo el título. No lo son «CUBOT», una marca de teléfonos, ni el navegador que
 * llevan dentro KakaoTalk o la app de Google.
 */
const ROBOT = new RegExp(
  [
    "^whatsapp/|^viber|^line-|facebookexternalhit|facebookcatalog|meta-external|skypeuri|kakaotalk-scrap",
    "(?<!cu)bot(?![a-z])|crawler|spider|slurp|preview|scrap|embedly|iframely|chatgpt-user|claude-user|perplexity-user",
    "\\bgoogle-|-google\\b|googleother|googleproducer|google favicon|google page speed|chrome-lighthouse",
  ].join("|"),
  "i",
);
export const esRobotDeVistaPrevia = (agente: string | null): boolean =>
  !agente || ROBOT.test(agente);
