/**
 * Evolución de fotos de un pendiente (f1, 0660; Ángel, 6 dic; maqueta aprobada
 * docs/especificacion/origen/maquetas/evolucion-de-fotos.html).
 *
 * Ángel: «los pendientes que requieren una foto diaria, ¿cómo se mostrará el historial de varias
 * fotos? y con el límite de 60 MB por paciente, ¿para cuántas fotos tiene espacio?». Y luego:
 * «estas modificaciones también deberían aplicar a los pendientes que se les agregue foto, para ser
 * congruentes».
 *
 * Aquí, lo que no depende de la pantalla:
 *  - `cuadrosDeSerie`: la tira de una serie en orden, «Día N · fecha», con los días SIN foto como
 *    hueco («Sin foto»), y quién, hora y nota de cada vuelta.
 *  - `cuadrosDeFotos`: la misma tira para un pendiente suelto con una o varias fotos.
 *  - `resumenDeSerie`: el renglón único de la serie en los completados («6 de 7 días con foto ·
 *    última ayer 09:12») y la línea de la ficha («6 fotos · falta la de hoy»).
 *  - `espacioDeAdjuntos`: el medidor de «Estudios y fotos» y el aviso de «quedan pocas».
 * «Día N», «hoy» y «ayer» son días de guardia (07–07) en la zona de la unidad del servicio, que
 * manda la base (app.evolucion_de_fotos: `hoy`, `zona` y el `dia` de cada vuelta). Sin zona fija.
 */
import type { Adjunto } from "./censo";
import { diaDeGuardiaEn } from "./corte-guardia";
import { paredEnZona } from "./fechas";
import {
  textoMotivo,
  type FrecuenciaSerie,
  type MotivoVuelta,
  type ResultadoVuelta,
} from "./pendientes-recurrentes";

// ── Lo que devuelve la base (app.evolucion_de_fotos) ─────────────────────────────

export interface PersonaDeVuelta {
  id: string;
  nombre: string;
  tipo?: string;
  grado?: string | null;
}

export interface VueltaConFotos {
  numero: number;
  /** Día de guardia (AAAA-MM-DD) en que empieza la vuelta. */
  dia: string;
  /** «Día N» desde la primera vuelta de la serie. */
  dia_n: number;
  desde: string;
  hasta: string;
  resultado: ResultadoVuelta | null;
  motivo: MotivoVuelta | null;
  cerrada_en: string | null;
  pendiente_id: string | null;
  por: PersonaDeVuelta | null;
  nota: string | null;
  fotos: Adjunto[];
}

export interface SerieConFotos {
  id: string;
  nombre: string;
  tipo: string;
  frecuencia: FrecuenciaSerie;
  exige_foto: boolean;
  estado: "activa" | "pausada" | "terminada";
  creada_en: string;
  /** Todos los pendientes de la serie (con los que «Deshacer» dejó atrás). */
  pendientes: string[];
  vueltas: VueltaConFotos[];
}

export interface EvolucionDeFotos {
  ahora: string;
  /** Día de guardia de hoy en la zona de la unidad. */
  hoy: string;
  zona: string | null;
  series: SerieConFotos[];
}

/** Lo que hace falta del reloj del servicio para decir «hoy», «ayer» y la hora. */
export type RelojDelServicio = Pick<EvolucionDeFotos, "hoy" | "zona">;

// ── Fechas ─────────────────────────────────────────────────────────────────────

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «6 dic» de un día AAAA-MM-DD (ya es la fecha de la unidad: sin zona). */
export function fechaDeDia(dia: string): string {
  const [, m, d] = dia.split("-").map(Number);
  return `${d} ${MESES[(m || 1) - 1]}`;
}

function restarDias(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000);
}

/** «hoy», «ayer» o «6 dic»: el día de guardia de `dia` contra el de hoy. */
export function diaRelativo(dia: string, hoy: string): string {
  const d = restarDias(hoy, dia);
  return d === 0 ? "hoy" : d === 1 ? "ayer" : fechaDeDia(dia);
}

/** «09:12» en la zona de la unidad. */
export function horaEnZona(instante: string, zona: string | null | undefined): string {
  return paredEnZona(new Date(instante), zona).slice(11, 16);
}

/** El día de guardia de un instante en la zona de la unidad. */
export const diaDeFoto = (instante: string, zona: string | null | undefined) =>
  diaDeGuardiaEn(instante, zona);

const cuandoDeFoto = (a: Adjunto) => a.subido_en ?? a.creado_en;

/** «R2 Daniela Chan Pech» (el grado, si lo hay). */
function nombreConGrado(p: { nombre: string | null; grado?: string | null } | null | undefined) {
  if (!p?.nombre) return null;
  return p.grado ? `${p.grado} ${p.nombre}` : p.nombre;
}

// ── La tira ────────────────────────────────────────────────────────────────────

interface CuadroBase {
  /** Única en la tira. */
  clave: string;
  /** Lo grande de la tira: «Día 3» o «6 dic». */
  arriba: string;
  /** Lo chico: «6 dic» o «09:12». */
  abajo: string;
  /** Todo junto: «Día 3 · 6 dic» o «6 dic · 09:12». */
  titulo: string;
}

export interface CuadroFoto extends CuadroBase {
  clase: "foto";
  adjunto: Adjunto;
  /** «09:12 · R2 Daniela Chan Pech»: hora y quién. */
  quien: string;
  /** La nota de la vuelta (o del cierre), si la hay. */
  nota: string | null;
  /** Para el selector de «Comparar»: «Día 3 · 6 dic» (con «· 2» si el día tiene varias). */
  opcion: string;
  /** «hoy», «ayer» o «6 dic». */
  relativo: string;
}

export interface CuadroHueco extends CuadroBase {
  clase: "hueco";
  /** «Sin foto» o, si es la vuelta en curso, «Falta». */
  etiqueta: string;
  /** «No se hizo · estaba en quirófano», «Hecha sin foto», «Aún no se toma». */
  motivo: string;
  /** La vuelta en curso (aún se puede tomar). */
  vigente: boolean;
}

export type Cuadro = CuadroFoto | CuadroHueco;

/** ¿La vuelta entra en la tira? Lo cancelado o terminado sin foto (pausa, egreso) no es un día. */
function cuenta(v: VueltaConFotos): boolean {
  return (
    v.fotos.length > 0 ||
    v.resultado === null ||
    v.resultado === "hecha" ||
    v.resultado === "no_realizada"
  );
}

function motivoDeHueco(v: VueltaConFotos): string {
  if (v.resultado === null) return "Aún no se toma la foto";
  if (v.resultado === "hecha") return "Se hizo sin foto";
  const m = textoMotivo(v.motivo);
  return m ? `No se hizo · ${m}` : "No se hizo en su periodo";
}

/**
 * La tira de una serie: una foto por cuadro, en orden, y un hueco por cada día sin foto. La vuelta
 * en curso sin foto es un hueco «Falta» (todavía se puede tomar).
 */
export function cuadrosDeSerie(s: SerieConFotos, reloj: RelojDelServicio): Cuadro[] {
  const salida: Cuadro[] = [];
  for (const v of s.vueltas) {
    if (!cuenta(v)) continue;
    const arriba = `Día ${v.dia_n}`;
    const abajo = v.dia === reloj.hoy ? "hoy" : fechaDeDia(v.dia);
    const titulo = `${arriba} · ${fechaDeDia(v.dia)}`;
    if (!v.fotos.length) {
      salida.push({
        clase: "hueco",
        clave: `v${v.numero}`,
        arriba,
        abajo,
        titulo,
        etiqueta: v.resultado === null ? "Falta" : "Sin foto",
        motivo: motivoDeHueco(v),
        vigente: v.resultado === null,
      });
      continue;
    }
    v.fotos.forEach((a, i) => {
      const cuando = cuandoDeFoto(a);
      salida.push({
        clase: "foto",
        clave: a.id,
        adjunto: a,
        arriba,
        abajo,
        titulo,
        opcion: v.fotos.length > 1 ? `${titulo} · ${i + 1}` : titulo,
        quien: [
          horaEnZona(cuando, reloj.zona),
          nombreConGrado(v.por) ?? nombreConGrado(a.creado_por),
        ]
          .filter(Boolean)
          .join(" · "),
        nota: v.resultado === "hecha" ? (v.nota?.trim() ?? null) || null : null,
        relativo: diaRelativo(diaDeFoto(cuando, reloj.zona), reloj.hoy),
      });
    });
  }
  return salida;
}

/**
 * La tira de un pendiente suelto (ECG, Rx, valoración, curación…) con una o varias fotos: en orden
 * de toma, «6 dic · 09:12». Sin huecos: un pendiente suelto no tiene días.
 */
export function cuadrosDeFotos(
  fotos: readonly Adjunto[],
  reloj: Partial<RelojDelServicio>,
  nota?: string | null,
): CuadroFoto[] {
  const vivas = fotos
    .filter((a) => !a.anulado_en)
    .sort((a, b) => cuandoDeFoto(a).localeCompare(cuandoDeFoto(b)));
  return vivas.map((a, i) => {
    const cuando = cuandoDeFoto(a);
    const dia = diaDeFoto(cuando, reloj.zona);
    const hora = horaEnZona(cuando, reloj.zona);
    const fecha = reloj.hoy ? diaRelativo(dia, reloj.hoy) : fechaDeDia(dia);
    const titulo = `${fechaDeDia(dia)} · ${hora}`;
    return {
      clase: "foto",
      clave: a.id,
      adjunto: a,
      arriba: vivas.length > 1 ? `Foto ${i + 1}` : fechaDeDia(dia),
      abajo: vivas.length > 1 ? `${fechaDeDia(dia)} ${hora}` : hora,
      titulo,
      opcion: vivas.length > 1 ? `Foto ${i + 1} · ${titulo}` : titulo,
      quien: [hora, nombreConGrado(a.creado_por)].filter(Boolean).join(" · "),
      nota: nota?.trim() || null,
      relativo: fecha,
    };
  });
}

export const soloFotos = (c: readonly Cuadro[]): CuadroFoto[] =>
  c.filter((x): x is CuadroFoto => x.clase === "foto");

/** Para «Comparar»: por omisión, la primera contra la última. */
export function parInicial(c: readonly Cuadro[]): [CuadroFoto, CuadroFoto] | null {
  const f = soloFotos(c);
  return f.length >= 2 ? [f[0], f[f.length - 1]] : null;
}

// ── Resumen de la serie ──────────────────────────────────────────────────────────

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** «diaria», «cada turno», «cada 2 días», «semanal» (va tras el nombre: «Curación · diaria»). */
export const FRECUENCIA_ADJETIVO: Record<FrecuenciaSerie, string> = {
  cada_turno: "cada turno",
  cada_12h: "cada 12 h",
  diario: "diaria",
  cada_2_dias: "cada 2 días",
  cada_3_dias: "cada 3 días",
  semanal: "semanal",
};

/** «falta la de hoy», «falta la de este turno»… */
const FALTA_LA_DE: Record<FrecuenciaSerie, string> = {
  cada_turno: "falta la de este turno",
  cada_12h: "falta la de estas 12 h",
  diario: "falta la de hoy",
  cada_2_dias: "falta la de esta vuelta",
  cada_3_dias: "falta la de esta vuelta",
  semanal: "falta la de esta semana",
};

export interface ResumenDeSerie {
  /** Vueltas con al menos una foto. */
  diasConFoto: number;
  /** Vueltas que cuentan (sin la vigente si aún no tiene foto). */
  dias: number;
  /** Todas las fotos vivas, en orden. */
  fotos: Adjunto[];
  /** La vuelta en curso pide su foto y aún no la tiene. */
  faltaHoy: boolean;
  /** «Curación de herida · diaria». */
  titulo: string;
  /** «6 de 7 días con foto · última ayer 09:12». */
  detalle: string;
  /** En la ficha: «6 fotos · falta la de hoy». */
  lineaFicha: string;
}

export function resumenDeSerie(s: SerieConFotos, reloj: RelojDelServicio): ResumenDeSerie {
  const vueltas = s.vueltas.filter(cuenta);
  const vigente = vueltas.find((v) => v.resultado === null) ?? null;
  const dias = vueltas.filter((v) => v.resultado !== null || v.fotos.length > 0);
  const conFoto = dias.filter((v) => v.fotos.length > 0);
  const fotos = vueltas.flatMap((v) => v.fotos);
  const ultima = [...fotos].sort((a, b) => cuandoDeFoto(b).localeCompare(cuandoDeFoto(a)))[0];
  const faltaHoy =
    s.estado === "activa" && s.exige_foto && vigente !== null && vigente.fotos.length === 0;
  const unidad = s.frecuencia === "cada_turno" || s.frecuencia === "cada_12h" ? "vueltas" : "días";
  const ultimaTexto = ultima
    ? `última ${diaRelativo(diaDeFoto(cuandoDeFoto(ultima), reloj.zona), reloj.hoy)} ${horaEnZona(cuandoDeFoto(ultima), reloj.zona)}`
    : "sin fotos todavía";
  return {
    diasConFoto: conFoto.length,
    dias: dias.length,
    fotos,
    faltaHoy,
    titulo: `${s.nombre} · ${FRECUENCIA_ADJETIVO[s.frecuencia]}`,
    detalle: [
      dias.length ? `${conFoto.length} de ${dias.length} ${unidad} con foto` : null,
      ultimaTexto,
    ]
      .filter(Boolean)
      .join(" · "),
    lineaFicha: [
      fotos.length ? plural(fotos.length, "foto", "fotos") : "Sin fotos",
      faltaHoy ? FALTA_LA_DE[s.frecuencia] : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

/** La serie (con foto) a la que pertenece un pendiente, si es de alguna. */
export function serieDePendiente(
  ev: EvolucionDeFotos | null | undefined,
  pendienteId: string,
): SerieConFotos | null {
  return ev?.series.find((s) => s.pendientes.includes(pendienteId)) ?? null;
}

// ── Espacio ──────────────────────────────────────────────────────────────────────

const MB = 1024 * 1024;
/**
 * Lo que pesa una foto típica (la recortada en PDF o la Rx comprimida pesan 300–500 KB,
 * src/lib/archivos/reglas.ts): para «alcanza para unas N fotos más» se toma lo que pesan las del
 * paciente (la mediana, con al menos 3) y, si no hay, 400 KB.
 */
export const BYTES_FOTO_TIPICA = 400 * 1024;
/** Aviso anticipado: quedan 10 archivos o menos, o 10 % de los MB o menos. */
export const UMBRAL_ARCHIVOS = 10;
export const UMBRAL_FRACCION_MB = 0.1;

export interface EspacioDeAdjuntos {
  /** «14 de 150 archivos». */
  textoArchivos: string;
  /** «5.2 de 60 MB». */
  textoMb: string;
  /** Fotos que caben todavía (por archivos y por MB, lo que sea menor). */
  alcanza: number;
  /** «alcanza para unas 130 fotos más». */
  textoAlcanza: string;
  /** 0–1: lo más lleno de los dos (archivos o MB). */
  ocupado: number;
  /** Quedan pocas: el aviso anticipado. */
  bajo: boolean;
  lleno: boolean;
  /** «Quedan 9 fotos» (o «Queda 1 foto», «Ya no hay espacio»), solo si `bajo`. */
  aviso: string | null;
}

const mb = (b: number) =>
  (b / MB).toLocaleString("es-MX", { maximumFractionDigits: 1, minimumFractionDigits: 0 });

function mediana(xs: readonly number[]): number {
  const o = [...xs].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

export function espacioDeAdjuntos({
  bytesDeCadaUno,
  maxArchivos,
  maxMb,
}: {
  /** Lo que pesa cada adjunto vivo del internamiento. */
  bytesDeCadaUno: readonly number[];
  maxArchivos: number;
  maxMb: number;
}): EspacioDeAdjuntos {
  const archivos = bytesDeCadaUno.length;
  const bytes = bytesDeCadaUno.reduce((s, b) => s + b, 0);
  const maxBytes = maxMb * MB;
  const restanArchivos = Math.max(0, maxArchivos - archivos);
  const restanBytes = Math.max(0, maxBytes - bytes);
  const foto = archivos >= 3 ? Math.max(1, mediana(bytesDeCadaUno)) : BYTES_FOTO_TIPICA;
  const alcanza = Math.max(0, Math.min(restanArchivos, Math.floor(restanBytes / foto)));
  const lleno = alcanza === 0;
  const bajo =
    lleno || restanArchivos <= UMBRAL_ARCHIVOS || restanBytes <= maxBytes * UMBRAL_FRACCION_MB;
  // «unas 130»: de 20 para arriba se redondea hacia abajo a la decena (es un cálculo, no una promesa).
  const unas = alcanza >= 20 ? Math.floor(alcanza / 10) * 10 : alcanza;
  return {
    textoArchivos: `${archivos} de ${maxArchivos} archivos`,
    textoMb: `${mb(bytes)} de ${maxMb} MB`,
    alcanza,
    textoAlcanza: lleno
      ? "ya no caben más fotos"
      : alcanza === 1
        ? "alcanza para 1 foto más"
        : `alcanza para ${alcanza >= 20 ? "unas " : ""}${unas} fotos más`,
    ocupado: Math.min(
      1,
      Math.max(archivos / Math.max(1, maxArchivos), bytes / Math.max(1, maxBytes)),
    ),
    bajo,
    lleno,
    aviso: !bajo
      ? null
      : lleno
        ? "Ya no hay espacio"
        : alcanza === 1
          ? "Queda 1 foto"
          : `Quedan ${alcanza} fotos`,
  };
}
