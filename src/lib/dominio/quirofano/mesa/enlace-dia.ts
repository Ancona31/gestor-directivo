/**
 * El enlace público de la programación oficial del día (1334; maqueta aprobada por Ángel el 25-dic,
 * «Con nombre completo»): lo que ve quien lo abre y cómo va para el moderador. No es el enlace semanal
 * de la colegiada. Sin Next ni React.
 *
 * Lo que sale es lo de la maqueta y nada más. La base ya no manda afiliación, agregado, edad, sexo,
 * diagnóstico ni códigos; `programacionDelDia` copia campo por campo, así que tampoco pasarían a la
 * página si un día la base los mandara.
 */
import { fechaLarga } from "../dia";
import { contar, momentoOficial, turnoOficial } from "./oficial";
import type { Turno } from "./tipos";

export const RUTA_DIA_PUBLICO = "/dia";
export const esRutaDiaPublico = (ruta: string) =>
  ruta === RUTA_DIA_PUBLICO || ruta.startsWith(`${RUTA_DIA_PUBLICO}/`);

/* ── Para el moderador ────────────────────────────────────────────────────── */

export type AccionEnlaceDia = "compartir" | "encender" | "cambiar" | "apagar";
export const ACCIONES_ENLACE_DIA: readonly AccionEnlaceDia[] = [
  "compartir",
  "encender",
  "cambiar",
  "apagar",
];

export interface EnlaceDia {
  /** Los días que se liberaron juntos, en orden. */
  dias: string[];
  caducado: boolean;
  caducaEn: string;
  apagado: boolean;
  /** El vigente: con él se cambia o se apaga justo ese. */
  id: string | null;
  url: string | null;
  /** Está encendido, pero la clave del servidor cambió y ya no se puede volver a copiar. */
  sinCopia: boolean;
  /** Otra persona ya lo había cambiado o apagado: no se tocó nada y este es el de ahora. */
  choque: boolean;
}

/** «argus.ejemplo/dia/k7Qm…»: para reconocerlo; se copia entero. */
export const direccionCorta = (url: string): string =>
  url.replace(/^https?:\/\//, "").replace(/([^/]{4})[^/]*$/, "$1…");

/** «Caduca el jueves 14 a las 23:59.»: al terminar el último de sus días. */
export function cuandoCaduca(dias: readonly string[]): string {
  const ultimo = dias.at(-1);
  if (!ultimo) return "";
  const dia = fechaLarga(ultimo).replace(/ de \S+$/, "");
  return `Caduca el ${dia} a las 23:59.`;
}

/* ── La página pública ────────────────────────────────────────────────────── */

export interface FilaPublica {
  sala: string;
  turno: Turno | null;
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

export type ProgramacionDelDia =
  | { estado: "espera" | "no_disponible" }
  | {
      estado: "publicada";
      hospital: string;
      zona: string | null;
      dias: DiaPublico[];
      /** Con qué se compara lo que se enseña: cambia con la versión; deja de haber al apagarlo. */
      huella: string;
      /** Hasta la medianoche de la unidad: ahí termina un día, o el enlace. */
      faltanMs: number;
    };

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
  if (d.estado !== "publicada") return { estado: "no_disponible" };
  return {
    estado: "publicada",
    hospital: txt(d.hospital) ?? "",
    zona: txt(d.zona),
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

export interface GrupoPublico {
  llave: string;
  titulo: string;
  filas: FilaPublica[];
}

/** Por sala y turno, en el orden de la base; `servicio`: solo las suyas. */
export function gruposPublicos(d: DiaPublico, servicio: string | null = null): GrupoPublico[] {
  const g: GrupoPublico[] = [];
  for (const f of d.filas) {
    if (servicio && f.servicio !== servicio) continue;
    const llave = `${d.fecha}|${f.sala}|${f.turno ?? ""}`;
    const u = g.at(-1);
    if (u?.llave === llave) u.filas.push(f);
    else g.push({ llave, titulo: `${f.sala} · ${turnoOficial(d.fecha, f.turno)}`, filas: [f] });
  }
  return g;
}

/** Los servicios que aparecen, en el orden en que salen. */
export const serviciosPublicos = (dias: readonly DiaPublico[]): string[] => [
  ...new Set(dias.flatMap((d) => d.filas.map((f) => f.servicio)).filter(Boolean)),
];

/** «Versión 1 · liberada mié 13 ene, 14:06». */
export const versionPublica = (d: DiaPublico, zona: string | null): string =>
  `Versión ${d.version} · liberada ${momentoOficial(d.liberadaEn, zona)}`;

const SOLO_HORA = /^\d{2}:\d{2}$/;
const cuantas = (n: number, una: string, varias: string) =>
  n ? (n === 1 ? `una ${una}` : `${n} ${varias}`) : null;

/** «3 cambios contra la versión 1» y «Una cambió de hora, una ya no va y una es nueva.»; o nada. */
export function cambiosPublicos(d: DiaPublico): { titulo: string; detalle: string } | null {
  const marcas = d.filas.flatMap((f) => (f.marca ? [f.marca] : []));
  if (!marcas.length || d.version < 2) return null;
  const de = (tipo: string) => marcas.filter((m) => m.tipo === tipo);
  const cambio = de("cambio");
  const hora =
    cambio.length && cambio.every((m) => SOLO_HORA.test(m.antes ?? "")) ? " de hora" : "";
  const partes = [
    cuantas(cambio.length, `cambió${hora}`, `cambiaron${hora}`),
    cuantas(de("quitada").length, "ya no va", "ya no van"),
    cuantas(de("nueva").length, "es nueva", "son nuevas"),
  ].filter((x) => x !== null);
  const frase =
    partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : partes[0];
  return {
    titulo: `${contar(marcas.length, "cambio")} contra la versión ${d.version - 1}`,
    detalle: `${frase.charAt(0).toUpperCase()}${frase.slice(1)}.`,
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
