/**
 * El ciclo semanal de la colegiada (Q4A; especificación `quirofano-colegiada.md` §5 y §6.6,
 * maqueta `quirofano-colegiada.html`: `momInfo`, `permTxt` y Configuración › Colegiada).
 *
 * Espejo de la base (0981–0982): `faseCiclo` = `app.fase_ciclo`, `permisosColegiada` =
 * `app.colegiada_permisos_de`, `MOTIVO_FASE` = `app.colegiada_motivo_fase`, `rangoDiasValido` =
 * `app.rango_dias_valido`. La fase NO se guarda: se deriva de las horas del ciclo, su cierre y la
 * pausa. Aquí también: textos del encabezado, rangos que puede cubrir una junta y la lectura de
 * `app.estado_colegiada` a tipos de la pantalla. Las horas de pared van en la zona de la unidad
 * (`paredEn`), nunca en la del navegador.
 */
import { paredEn } from "../fechas";
import { DIAS_SEMANA, fechaLarga, MESES, sumarDias } from "./dia";
import type { FaseCiclo } from "./tipos";

export type { FaseCiclo } from "./tipos";

/** Grupo de la sesión según Acceso (`app.contexto_acceso().grupo`). */
export type GrupoSesion =
  | "jefe"
  | "suplente"
  | "moderador"
  | "medico_base"
  | "residente"
  | "colegiada_medico"
  | "colegiada_asistente";

/** Lo que puede hacer la sesión en salas colegiadas y huecos disponibles en esa fase. */
export interface PermisosCiclo {
  cargar: boolean;
  mover: boolean;
  solicitarCambio: boolean;
  soloVe: boolean;
  /** Por qué no carga (en llano); nulo si carga. */
  motivo: string | null;
}

/** Los del encabezado: además, lo que el moderador controla. */
export interface PermisosColegiada extends PermisosCiclo {
  configurar: boolean;
  pausar: boolean;
  abrir: boolean;
  iniciar: boolean;
  moverJunta: boolean;
  cerrar: boolean;
}

export const NOMBRE_FASE: Record<FaseCiclo, string> = {
  por_abrir: "Por abrir",
  carga: "Carga preliminar",
  en_sesion: "En sesión",
  congelada: "Sin cerrar",
  cerrada: "Cerrada",
  pausada: "En pausa",
};

/** Espejo de `app.colegiada_motivo_fase`. */
export const MOTIVO_FASE: Record<FaseCiclo, string | null> = {
  carga: null,
  por_abrir: "La carga de la colegiada aún no abre.",
  en_sesion: "Durante la junta solo el moderador agrega y mueve en salas colegiadas.",
  congelada: "La carga está congelada hasta que el moderador cierre la colegiada.",
  pausada:
    "La colegiada está en pausa: las salas colegiadas y los huecos disponibles no se cargan.",
  cerrada: "La colegiada ya se cerró: para cambiar algo, solicita el cambio.",
};

/** Espejo de `app.fase_ciclo`: cerrada manda; la pausa congela lo que no se ha cerrado. */
export function faseCiclo(
  ciclo: {
    cargaDesde: string | Date;
    juntaEn: string | Date;
    limiteEn: string | Date;
    cerradaEn: string | Date | null;
  },
  pausada: boolean,
  ahora: Date,
): FaseCiclo {
  const t = ahora.getTime();
  const ms = (x: string | Date) => new Date(x).getTime();
  if (ciclo.cerradaEn) return "cerrada";
  if (pausada) return "pausada";
  if (t < ms(ciclo.cargaDesde)) return "por_abrir";
  if (t < ms(ciclo.juntaEn)) return "carga";
  if (t < ms(ciclo.limiteEn)) return "en_sesion";
  return "congelada";
}

/**
 * Espejo de `app.colegiada_permisos_de`. `servicio`: el servicio del hospital que opera de la
 * sesión (jefe o suplente: el de su servicio de Argus; médico de la colegiada: el del directorio).
 */
export function permisosColegiada(
  fase: FaseCiclo,
  moderador: boolean,
  grupo: GrupoSesion | null,
  servicio: string | null,
): PermisosCiclo {
  if (moderador)
    return { cargar: true, mover: true, solicitarCambio: false, soloVe: false, motivo: null };
  if (grupo !== "jefe" && grupo !== "suplente" && grupo !== "colegiada_medico")
    return {
      cargar: false,
      mover: false,
      solicitarCambio: false,
      soloVe: true,
      motivo: "Ves el tablero y tus compromisos; no cargas cirugías.",
    };
  if (!servicio)
    return {
      cargar: false,
      mover: false,
      solicitarCambio: false,
      soloVe: true,
      motivo:
        grupo === "colegiada_medico"
          ? "Aún no tienes un servicio del hospital en la colegiada."
          : "Tu servicio no está en el catálogo del hospital.",
    };
  return {
    cargar: fase === "carga",
    mover: fase === "carga",
    solicitarCambio: fase === "cerrada",
    soloVe: fase !== "carga" && fase !== "cerrada",
    motivo: MOTIVO_FASE[fase],
  };
}

// ── Juntas ────────────────────────────────────────────────────────────────────

/** 1 = lunes … 5 = viernes (ISO). */
export const DIAS_JUNTA = [1, 2, 3, 4, 5] as const;
export const HORAS_JUNTA = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00"] as const;
export const HORAS_LIMITE = [
  "13:00",
  "14:00",
  "15:00",
  "16:00",
  "17:00",
  "18:00",
  "19:00",
] as const;
export const HORAS_APERTURA = ["00:00", "07:00", "08:00", "09:00", "12:00"] as const;

/** Nombre del día ISO (1 = lunes … 7 = domingo). */
export function nombreDiaIso(dia: number): string {
  return DIAS_SEMANA[dia % 7];
}

export interface Junta {
  id: string;
  /** 1–5. */
  dia: number;
  /** «HH:MM». */
  hora: string;
  /**
   * Días que reparte, seguidos, contados desde el lunes de la semana siguiente (0 = lunes … 6 =
   * domingo). Negativos, los que quedan de la semana de la junta: de viernes a jueves es -3 a 3.
   */
  rango: number[];
  apertura: "dia" | "al_cerrar";
  aperturaDia: number | null;
  aperturaHora: string | null;
  limiteHora: string;
  orden: number;
  version: number;
}

/** Rangos de fábrica que ofrece la configuración (maqueta: `RNG`). */
export const RANGOS_JUNTA: readonly { clave: string; dias: number[]; texto: string }[] = [
  {
    clave: "sig",
    dias: [0, 1, 2, 3, 4, 5, 6],
    texto: "La semana siguiente, de lunes a domingo",
  },
  { clave: "lv", dias: [0, 1, 2, 3, 4], texto: "La semana siguiente, de lunes a viernes" },
  { clave: "lm", dias: [0, 1, 2], texto: "Lunes a miércoles de la semana siguiente" },
  { clave: "jd", dias: [3, 4, 5, 6], texto: "Jueves a domingo de la semana siguiente" },
];

/** Los siete días que siguen a la junta de ese día (espejo de `app.colegiada_siete_que_siguen`). */
export const sieteQueSiguen = (dia: number): number[] =>
  Array.from({ length: 7 }, (_, i) => dia - 7 + i);

/** El día de la semana de un día del rango: 0 = lunes … 6 = domingo. */
const diaDeSemana = (d: number) => (d + 7) % 7;

/** Los días que quedan al cambiar el día de la junta: si repartía los siete que siguen, van con ella. */
export const rangoAlMover = (j: Pick<Junta, "dia" | "rango">, dia: number): number[] =>
  mismoRango(j.rango, sieteQueSiguen(j.dia)) ? sieteQueSiguen(dia) : j.rango;

/** «De viernes a jueves». */
export function textoSiete(dia: number): string {
  const d = sieteQueSiguen(dia).map((x) => nombreDiaIso(diaDeSemana(x) + 1));
  return `De ${d[0]} a ${d[6]}`;
}

/** Espejo de `app.rango_dias_valido`: de 1 a 7 días de -6 a 6, en orden y seguidos. */
export function rangoDiasValido(dias: readonly number[]): boolean {
  if (dias.length < 1 || dias.length > 7) return false;
  return dias.every((d, i) => Number.isInteger(d) && d >= -6 && d <= 6 && d === dias[0] + i);
}

/** «La semana siguiente, de lunes a domingo», «Martes a jueves de la semana siguiente»… */
export function textoRango(dias: readonly number[]): string {
  const fabrica = RANGOS_JUNTA.find((r) => mismoRango(r.dias, dias));
  if (fabrica) return fabrica.texto;
  if (!dias.length) return "Ningún día";
  if (dias[0] < 0) {
    const de = nombreDiaIso(diaDeSemana(dias[0]) + 1);
    if (dias.length === 1) return `Solo el ${de} que sigue a la junta`;
    const texto = `De ${de} a ${nombreDiaIso(diaDeSemana(dias[dias.length - 1]) + 1)}`;
    return dias.length === 7 ? `${texto}, desde el día siguiente a la junta` : texto;
  }
  const a = nombreDiaIso(dias[0] + 1);
  if (dias.length === 1) return `Solo el ${a} de la semana siguiente`;
  const b = nombreDiaIso(dias[dias.length - 1] + 1);
  return `${a.charAt(0).toUpperCase()}${a.slice(1)} a ${b} de la semana siguiente`;
}

export function mismoRango(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

/** Lo que revisa `app.fn_guardar_junta` antes de guardar; nulo si está bien. */
export function validarJunta(
  j: Pick<
    Junta,
    "dia" | "hora" | "rango" | "apertura" | "aperturaDia" | "aperturaHora" | "limiteHora"
  >,
  otras: readonly Pick<Junta, "rango">[],
): string | null {
  if (!Number.isInteger(j.dia) || j.dia < 1 || j.dia > 5) return "La junta es de lunes a viernes.";
  if (!/^\d{2}:\d{2}$/.test(j.hora) || !/^\d{2}:\d{2}$/.test(j.limiteHora))
    return "Revisa el día y las horas de la junta.";
  if (!rangoDiasValido(j.rango)) return "Los días que reparte deben ser seguidos.";
  if (j.rango[0] < j.dia - 7) return "Los días que reparte van después de la junta.";
  if (j.apertura === "dia") {
    if (!j.aperturaDia || !j.aperturaHora) return "Falta cuándo abre la carga.";
    if (
      j.aperturaDia > j.dia ||
      (j.aperturaDia === j.dia && minutos(j.aperturaHora) >= minutos(j.hora))
    )
      return "La carga debe abrir antes de la junta.";
  }
  if (minutos(j.limiteHora) <= minutos(j.hora))
    return "La hora límite debe ser después de la hora de la junta.";
  const suyos = j.rango.map(diaDeSemana);
  if (otras.some((o) => o.rango.some((d) => suyos.includes(diaDeSemana(d)))))
    return "Esos días ya los reparte otra junta: ajusta uno de los rangos.";
  return null;
}

/** «Jueves 12:00». */
export function textoJunta(j: Pick<Junta, "dia" | "hora">): string {
  const d = nombreDiaIso(j.dia);
  return `${d.charAt(0).toUpperCase()}${d.slice(1)} ${j.hora}`;
}

/** «El lunes a las 08:00» o «Al cerrar la junta anterior». */
export function textoApertura(j: Pick<Junta, "apertura" | "aperturaDia" | "aperturaHora">): string {
  if (j.apertura === "al_cerrar" || !j.aperturaDia) return "Al cerrar la junta anterior";
  return `El ${nombreDiaIso(j.aperturaDia)} a las ${j.aperturaHora ?? "08:00"}`;
}

// ── Ciclos ────────────────────────────────────────────────────────────────────

export interface CicloColegiada {
  id: string;
  juntaId: string;
  /** Lunes de la semana que cubre. */
  semana: string;
  /** Primer y último día que reparte (inclusivos). */
  desde: string;
  hasta: string;
  cargaDesde: string;
  juntaEn: string;
  limiteEn: string;
  fase: FaseCiclo;
  abiertaManual: boolean;
  cerradaEn: string | null;
  cerradaPor: string | null;
  juntaMovida: boolean;
  /** Cirugías que siguen propuestas en esos días. */
  propuestas: number;
  version: number;
  permisos: PermisosCiclo;
}

export interface ProximoCiclo {
  juntaId: string;
  semana: string;
  desde: string;
  hasta: string;
  cargaDesde: string;
  juntaEn: string;
  limiteEn: string;
}

export interface EstadoColegiada {
  /** El cursor con que se leyó, si el servicio lee por el registro de cambios (`leerCicloEnVivo`). */
  cursor?: string;
  estrenado: boolean;
  ahora: string;
  hoy: string;
  zona: string;
  grupo: GrupoSesion | null;
  moderador: boolean;
  servicioHospitalId: string | null;
  pausa: { desde: string; por: string | null } | null;
  juntas: Junta[];
  vigente: CicloColegiada | null;
  ciclos: CicloColegiada[];
  proximo: ProximoCiclo | null;
  siguienteCambioEn: string | null;
  fase: FaseCiclo;
  permisos: PermisosColegiada;
}

/** «lunes 14 a domingo 20 de diciembre» o «lunes 28 de diciembre a domingo 3 de enero». */
export function textoDias(desde: string, hasta: string): string {
  const [, ma, da] = desde.split("-").map(Number);
  const [, mb, db] = hasta.split("-").map(Number);
  if (desde === hasta) return fechaLarga(desde);
  const a = fechaLarga(desde).split(" ")[0];
  const b = fechaLarga(hasta).split(" ")[0];
  return ma === mb
    ? `${a} ${da} a ${b} ${db} de ${MESES[mb - 1]}`
    : `${a} ${da} de ${MESES[ma - 1]} a ${b} ${db} de ${MESES[mb - 1]}`;
}

/** Fecha y hora de pared de un instante en la zona de la unidad: {fecha, hora}. */
export function pared(instante: string, zona: string): { fecha: string; hora: string } {
  const p = paredEn(new Date(instante), zona);
  return { fecha: p.slice(0, 10), hora: p.slice(11, 16) };
}

/** «el jueves 17 de diciembre a las 12:00» (o «hoy a las 12:00», «mañana a las 12:00»). */
export function cuando(instante: string, zona: string, hoy: string): string {
  const { fecha, hora } = pared(instante, zona);
  if (fecha === hoy) return `hoy a las ${hora}`;
  if (fecha === sumarDias(hoy, 1)) return `mañana a las ${hora}`;
  return `el ${fechaLarga(fecha)} a las ${hora}`;
}

export interface Encabezado {
  fase: FaseCiclo;
  pildora: string;
  /** Lo que se ve a simple vista. */
  titulo: string;
  /** El detalle (al tocar). */
  detalle: string;
  /** Semana que cubre, si hay ciclo o próximo. */
  semana: string | null;
}

/** El encabezado del ciclo (maqueta: `momInfo`), con poco texto y el detalle aparte. */
export function encabezadoCiclo(e: EstadoColegiada): Encabezado {
  const c = e.vigente;
  const cubre = c
    ? textoDias(c.desde, c.hasta)
    : e.proximo
      ? textoDias(e.proximo.desde, e.proximo.hasta)
      : null;
  if (!e.estrenado)
    return {
      fase: "por_abrir",
      pildora: "Sin configurar",
      titulo: "El quirófano del hospital aún no se estrena",
      detalle:
        "Cuando el jefe del servicio anfitrión configure las salas, la colegiada abrirá sola cada semana.",
      semana: null,
    };
  if (e.pausa && (!c || c.fase !== "cerrada"))
    return {
      fase: "pausada",
      pildora: NOMBRE_FASE.pausada,
      titulo: "La colegiada está en pausa por tiempo indefinido",
      detalle:
        "Las semanas en pausa no abren ciclo. Las salas colegiadas quedan sin autorizar hasta reanudar; las salas propias siguen programando.",
      semana: cubre,
    };
  if (!c) {
    const p = e.proximo;
    return {
      fase: "por_abrir",
      pildora: NOMBRE_FASE.por_abrir,
      titulo: p
        ? `La carga abre ${cuando(p.cargaDesde, e.zona, e.hoy)}`
        : "No hay juntas configuradas",
      detalle: p
        ? `La junta es ${cuando(p.juntaEn, e.zona, e.hoy)}. Cada servicio carga lo suyo durante la carga preliminar; en salas colegiadas y en huecos disponibles nace como propuesta.`
        : "Agrega una junta para que la colegiada abra sola cada semana.",
      semana: cubre,
    };
  }
  const limite = pared(c.limiteEn, e.zona).hora;
  switch (c.fase) {
    case "por_abrir":
      return {
        fase: "por_abrir",
        pildora: NOMBRE_FASE.por_abrir,
        titulo: `La carga abre ${cuando(c.cargaDesde, e.zona, e.hoy)}`,
        detalle: `La junta es ${cuando(c.juntaEn, e.zona, e.hoy)}.`,
        semana: cubre,
      };
    case "carga":
      return {
        fase: "carga",
        pildora: NOMBRE_FASE.carga,
        titulo: `La junta es ${cuando(c.juntaEn, e.zona, e.hoy)}`,
        detalle:
          "Cada servicio carga lo suyo. En salas colegiadas y en huecos disponibles nace como propuesta; las salas propias programan directo.",
        semana: cubre,
      };
    case "en_sesion":
      return {
        fase: "en_sesion",
        pildora: NOMBRE_FASE.en_sesion,
        titulo: `Junta en curso desde las ${pared(c.juntaEn, e.zona).hora}`,
        detalle:
          "Primero se revisan los compromisos de la sesión pasada. Solo el moderador mueve lo de salas colegiadas; los cambios se ven al momento en todas las pantallas.",
        semana: cubre,
      };
    case "congelada":
      return {
        fase: "congelada",
        pildora: NOMBRE_FASE.congelada,
        titulo: `La junta pasó de las ${limite} sin cerrarse`,
        detalle:
          "La carga está congelada y nada se autoriza solo. Las cirugías siguen como propuestas hasta que el moderador la cierre.",
        semana: cubre,
      };
    case "pausada":
      return {
        fase: "pausada",
        pildora: NOMBRE_FASE.pausada,
        titulo: "La colegiada está en pausa por tiempo indefinido",
        detalle: "Las salas colegiadas quedan sin autorizar hasta reanudar.",
        semana: cubre,
      };
    case "cerrada": {
      const cerro = c.cerradaEn ? cuando(c.cerradaEn, e.zona, e.hoy) : "";
      return {
        fase: "cerrada",
        pildora: NOMBRE_FASE.cerrada,
        titulo: cerro ? `Cerrada ${cerro}` : "Cerrada",
        detalle: `Lo de salas colegiadas quedó autorizado${c.cerradaPor ? ` (cerró ${c.cerradaPor})` : ""}. Para cambiarlo, el servicio lo solicita y el moderador aprueba; todo queda marcado «cambio posterior».`,
        semana: cubre,
      };
    }
  }
}

// ── Lectura de la base ───────────────────────────────────────────────────────

type Crudo = Record<string, unknown>;
const texto = (v: unknown): string => (typeof v === "string" ? v : "");
const textoNulo = (v: unknown): string | null => (typeof v === "string" ? v : null);
const numero = (v: unknown): number => (typeof v === "number" ? v : Number(v) || 0);
const si = (v: unknown): boolean => v === true;

const FASES = new Set<FaseCiclo>([
  "por_abrir",
  "carga",
  "en_sesion",
  "congelada",
  "cerrada",
  "pausada",
]);
const GRUPOS = new Set<GrupoSesion>([
  "jefe",
  "suplente",
  "moderador",
  "medico_base",
  "residente",
  "colegiada_medico",
  "colegiada_asistente",
]);
function fase(v: unknown): FaseCiclo {
  return FASES.has(v as FaseCiclo) ? (v as FaseCiclo) : "por_abrir";
}

function permisosCiclo(v: unknown): PermisosCiclo {
  const p = (v ?? {}) as Crudo;
  return {
    cargar: si(p.cargar),
    mover: si(p.mover),
    solicitarCambio: si(p.solicitar_cambio),
    soloVe: p.solo_ve !== false,
    motivo: textoNulo(p.motivo),
  };
}

function ciclo(v: Crudo): CicloColegiada {
  return {
    id: texto(v.id),
    juntaId: texto(v.junta_id),
    semana: texto(v.semana),
    desde: texto(v.desde),
    hasta: texto(v.hasta),
    cargaDesde: texto(v.carga_desde),
    juntaEn: texto(v.junta_en),
    limiteEn: texto(v.limite_en),
    fase: fase(v.fase),
    abiertaManual: si(v.abierta_manual),
    cerradaEn: textoNulo(v.cerrada_en),
    cerradaPor: textoNulo(v.cerrada_por),
    juntaMovida: si(v.junta_movida),
    propuestas: numero(v.propuestas),
    version: numero(v.version),
    permisos: permisosCiclo(v.permisos),
  };
}

/** `app.estado_colegiada()` → tipos de la pantalla. */
export function estadoDeLaBase(crudo: unknown): EstadoColegiada {
  const e = (crudo ?? {}) as Crudo;
  const p = (e.permisos ?? {}) as Crudo;
  const pausa = e.pausa as Crudo | null;
  const proximo = e.proximo as Crudo | null;
  return {
    estrenado: si(e.estrenado),
    ahora: texto(e.ahora),
    hoy: texto(e.hoy),
    zona: texto(e.zona),
    grupo: GRUPOS.has(e.grupo as GrupoSesion) ? (e.grupo as GrupoSesion) : null,
    moderador: si(e.moderador),
    servicioHospitalId: textoNulo(e.servicio_hospital_id),
    pausa: pausa ? { desde: texto(pausa.desde), por: textoNulo(pausa.por) } : null,
    juntas: ((e.juntas as Crudo[] | null) ?? []).map((j) => ({
      id: texto(j.id),
      dia: numero(j.dia),
      hora: texto(j.hora),
      rango: ((j.rango as number[] | null) ?? []).map(Number),
      apertura: j.apertura === "al_cerrar" ? "al_cerrar" : "dia",
      aperturaDia: j.apertura_dia == null ? null : numero(j.apertura_dia),
      aperturaHora: textoNulo(j.apertura_hora),
      limiteHora: texto(j.limite_hora),
      orden: numero(j.orden),
      version: numero(j.version),
    })),
    vigente: e.vigente ? ciclo(e.vigente as Crudo) : null,
    ciclos: ((e.ciclos as Crudo[] | null) ?? []).map(ciclo),
    proximo: proximo
      ? {
          juntaId: texto(proximo.junta_id),
          semana: texto(proximo.semana),
          desde: texto(proximo.desde),
          hasta: texto(proximo.hasta),
          cargaDesde: texto(proximo.carga_desde),
          juntaEn: texto(proximo.junta_en),
          limiteEn: texto(proximo.limite_en),
        }
      : null,
    siguienteCambioEn: textoNulo(e.siguiente_cambio_en),
    fase: fase(e.fase),
    permisos: {
      ...permisosCiclo(p),
      configurar: si(p.configurar),
      pausar: si(p.pausar),
      abrir: si(p.abrir),
      iniciar: si(p.iniciar),
      moverJunta: si(p.mover_junta),
      cerrar: si(p.cerrar),
    },
  };
}

/**
 * El instante de una fecha y hora de pared en la zona de la unidad (inverso de `pared`): para
 * «Mover la junta» a otro día y hora. Dos pasos bastan aun en un cambio de horario.
 */
export function instanteEnZona(fecha: string, hora: string, zona: string): Date {
  const deseado = Date.parse(`${fecha}T${hora}:00Z`);
  let t = deseado;
  for (let i = 0; i < 2; i++) {
    const visto = Date.parse(`${paredEn(new Date(t), zona)}Z`);
    t += deseado - visto;
  }
  return new Date(t);
}
