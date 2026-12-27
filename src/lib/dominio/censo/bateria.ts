/**
 * Laboratorios por batería (docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md,
 * §2; base: 0145). Una batería es UNA toma: la fecha va primero y una sola vez, y la elige quien
 * captura ("Hoy", "Ayer", "Antier" u "Otra fecha"; la hora es opcional). Abajo, los laboratorios
 * habituales; los renglones vacíos no se guardan; "Agregar otro" para uno fuera de la lista. Se
 * guarda toda junta (app.fn_capturar_bateria), atómica e idempotente.
 *
 * Aquí: el borrador que llenan las pantallas, las fechas de un toque (en Mérida) y lo que la base
 * rechazaría, para avisar antes de enviar. Quien decide es la base.
 */
import {
  esLaboratorioFijo,
  instanteDeToma,
  LARGO_NOMBRE_LAB,
  LARGO_UNIDAD_LAB,
  LARGO_VALOR_LAB,
  DIAS_MAXIMOS_TOMA,
  textoCorto,
  TOMA_DEMASIADO_VIEJA,
  valorNumerico,
  type LabPersonalizado,
} from "./laboratorios";
import { claveDeNombre } from "../historico-labs";
import { estudioSeguro, LOS_QUE_AVISAN } from "./estudios-pendiente";
import {
  estudiosEnValor,
  estudiosParecidos,
  numerosEnValor,
  restoDelValor,
} from "./lectura-de-laboratorios";
import { fechaEnZona } from "../fechas";
import { ahoraDelServidor } from "../reloj";
import type { Adjunto } from "./laboratorios";
import { CICLO_DE_SOLICITUD } from "./ciclo";
import { ETIQUETA_PENDIENTE } from "./etiquetas";
import type { TipoPendiente } from "./tipos";

/**
 * Los renglones con clave. Hb, TP, plaquetas, glucosa y TSH entran al semáforo y al protocolo;
 * INR, TTPa, creatinina, PCR y procalcitonina (0710, histórico de laboratorios) solo se guardan
 * y se grafican: no cierran ni abren nada.
 */
export type FijoBateria =
  | "hb"
  | "tp"
  | "plaquetas"
  | "glucosa"
  | "tsh"
  | "inr"
  | "ttpa"
  | "creatinina"
  | "pcr"
  | "procalcitonina";

/** Los de 0710: opcionales, debajo de los habituales, sin efecto en el protocolo. */
export const RENGLONES_AMPLIADOS: readonly FijoBateria[] = [
  "inr",
  "ttpa",
  "creatinina",
  "pcr",
  "procalcitonina",
];
export const esRenglonAmpliado = (k: FijoBateria) => RENGLONES_AMPLIADOS.includes(k);
/** Los cinco de siempre (semáforo y protocolo). */
export type FijoClasico = "hb" | "tp" | "plaquetas" | "glucosa" | "tsh";
export const esRenglonClasico = (k: FijoBateria): k is FijoClasico => !esRenglonAmpliado(k);

/** Un renglón agregado a mano (nombre, valor tal como se lee, unidad). */
export interface OtroBateria {
  /** Solo para la pantalla (llave de React y foco). */
  id: string;
  nombre: string;
  valor: string;
  unidad: string;
  /** La parte de lo pedido a la que contesta (pedido 98); con ella, el renglón vacío no estorba. */
  de?: string;
  /** Se pidió junto con otro («proBNP y troponina»): no se salta sin quitarlo. */
  sinSaltar?: boolean;
  /** La persona dijo que no lleva unidad. */
  sinUnidad?: boolean;
  /** El nombre con que la persona dijo «Otro estudio» (pedido 98): no se vuelve a preguntar. */
  confirmado?: string;
}

/** Lo que se va llenando en pantalla (serializable: va en el borrador del embudo). */
export interface BorradorBateria {
  /** AAAA-MM-DD en Mérida; null hasta que la persona la elige. */
  fecha: string | null;
  /** Qué botón eligió: el día exacto se recalcula al guardar si cambió la fecha del reloj. */
  atajo: AtajoFecha | null;
  /** HH:MM opcional. */
  hora: string | null;
  /** Texto tal como se tecleó, por renglón fijo. */
  valores: Partial<Record<FijoBateria, string>>;
  otros: OtroBateria[];
  /** Renglones que salieron de lo escrito («Hb 8.5») y a qué parte de lo pedido contestan. */
  asignados?: Partial<Record<FijoBateria, string | null>>;
}

export const bateriaEnBlanco = (): BorradorBateria => ({
  fecha: null,
  atajo: null,
  hora: null,
  valores: {},
  otros: [],
});

// ── Fecha de un toque ────────────────────────────────────────────────────────
export type AtajoFecha = "hoy" | "ayer" | "antier" | "otra";

export const ETIQUETA_ATAJO: Readonly<Record<AtajoFecha, string>> = {
  hoy: "Hoy",
  ayer: "Ayer",
  antier: "Antier",
  otra: "Otra fecha",
};

/** AAAA-MM-DD menos n días de calendario (sin horas: no depende del huso ni del reloj). */
export function restarDias(fecha: string, dias: number): string {
  const [a, m, d] = fecha.split("-").map(Number);
  const t = new Date(Date.UTC(a, m - 1, d - dias));
  return t.toISOString().slice(0, 10);
}

/** El día de un atajo, en la zona de la unidad ("otra" no tiene día propio). */
export function fechaDeAtajo(
  atajo: Exclude<AtajoFecha, "otra">,
  ahora = ahoraDelServidor(),
  zona?: string | null,
): string {
  const hoy = fechaEnZona(ahora, zona);
  return atajo === "hoy" ? hoy : restarDias(hoy, atajo === "ayer" ? 1 : 2);
}

/** Qué atajo corresponde a un día (para mostrarlo elegido); "otra" si no es ninguno. */
export function atajoDeFecha(
  fecha: string,
  ahora = ahoraDelServidor(),
  zona?: string | null,
): AtajoFecha {
  for (const a of ["hoy", "ayer", "antier"] as const)
    if (fechaDeAtajo(a, ahora, zona) === fecha) return a;
  return "otra";
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** "lunes 30 nov" (de un AAAA-MM-DD, sin depender del huso). */
export function textoFecha(fecha: string): string {
  const [a, m, d] = fecha.split("-").map(Number);
  const dia = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return `${DIAS[dia]} ${d} ${MESES[m - 1]}`;
}

/** "Hoy", "Ayer", "Antier" o "28 nov" (con el año si no es el actual). */
export function textoDia(fecha: string, ahora = ahoraDelServidor(), zona?: string | null): string {
  const a = atajoDeFecha(fecha, ahora, zona);
  if (a !== "otra") return ETIQUETA_ATAJO[a];
  const [anio, m, d] = fecha.split("-").map(Number);
  return `${d} ${MESES[m - 1]}${String(anio) !== fechaEnZona(ahora, zona).slice(0, 4) ? ` ${anio}` : ""}`;
}

/** Días de calendario (zona de la unidad) entre la toma y hoy: 0 = hoy. */
export function diasDesde(
  tomadoEn: string | Date,
  ahora = ahoraDelServidor(),
  zona?: string | null,
): number {
  const toma = fechaEnZona(new Date(tomadoEn), zona);
  const hoy = fechaEnZona(ahora, zona);
  const ms = Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${toma}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** "hoy", "hace 1 día", "hace 3 días". */
export function textoAntiguedadToma(
  tomadoEn: string | Date,
  ahora = ahoraDelServidor(),
  zona?: string | null,
): string {
  const n = diasDesde(tomadoEn, ahora, zona);
  if (n <= 0) return "hoy";
  return n === 1 ? "hace 1 día" : `hace ${n} días`;
}

// ── Renglones habituales ─────────────────────────────────────────────────────
export interface RenglonFijo {
  clave: FijoBateria;
  /** Nombre en la lista ("Hemoglobina"). */
  nombre: string;
  corto: string;
  unidad: string;
  decimales: number;
  /** Rango que acepta la tabla (0042): fuera de él, la base lo rechaza. */
  maximo: number;
  /** Plaquetas se teclean en miles (182 = 182,000), como en el ingreso. */
  factor: number;
}

export const RENGLONES_FIJOS: Readonly<Record<FijoBateria, RenglonFijo>> = {
  hb: {
    clave: "hb",
    nombre: "Hemoglobina",
    corto: "Hb",
    unidad: "g/dL",
    decimales: 1,
    maximo: 30,
    factor: 1,
  },
  tp: {
    clave: "tp",
    nombre: "Tiempo de protrombina",
    corto: "TP",
    unidad: "s",
    decimales: 1,
    maximo: 300,
    factor: 1,
  },
  plaquetas: {
    clave: "plaquetas",
    nombre: "Plaquetas",
    corto: "Plt",
    unidad: "mil/µL",
    decimales: 0,
    maximo: 3000,
    factor: 1000,
  },
  glucosa: {
    clave: "glucosa",
    nombre: "Glucosa",
    corto: "Glu",
    unidad: "mg/dL",
    decimales: 0,
    maximo: 3000,
    factor: 1,
  },
  tsh: {
    clave: "tsh",
    nombre: "TSH",
    corto: "TSH",
    unidad: "mUI/L",
    decimales: 2,
    maximo: 1000,
    factor: 1,
  },
  inr: {
    clave: "inr",
    nombre: "INR",
    corto: "INR",
    unidad: "",
    decimales: 2,
    maximo: 20,
    factor: 1,
  },
  ttpa: {
    clave: "ttpa",
    nombre: "TTPa",
    corto: "TTPa",
    unidad: "s",
    decimales: 1,
    maximo: 300,
    factor: 1,
  },
  creatinina: {
    clave: "creatinina",
    nombre: "Creatinina",
    corto: "Cr",
    unidad: "mg/dL",
    decimales: 2,
    maximo: 40,
    factor: 1,
  },
  pcr: {
    clave: "pcr",
    nombre: "PCR",
    corto: "PCR",
    // La del servicio (mg/L o mg/dL): la pantalla la toma de la configuración; la base la guarda.
    unidad: "mg/L",
    decimales: 2,
    maximo: 2000,
    factor: 1,
  },
  procalcitonina: {
    clave: "procalcitonina",
    nombre: "Procalcitonina",
    corto: "PCT",
    unidad: "ng/mL",
    decimales: 2,
    maximo: 1000,
    factor: 1,
  },
};

/** La unidad que se muestra en un renglón (la PCR, la del servicio). */
export const unidadRenglon = (k: FijoBateria, pcrUnidad?: string | null) =>
  k === "pcr" && pcrUnidad ? pcrUnidad : RENGLONES_FIJOS[k].unidad;

/**
 * Los laboratorios habituales del servicio: los que maneja el protocolo prequirúrgico y el censo
 * (Hb, TP, plaquetas, glucosa y TSH; decisión del 30-nov: "los fijos, siempre presentes"). No hay
 * catálogo ni configuración del jefe para esto todavía. `conTsh` false la deja fuera (el ingreso
 * solo la pide con enfermedad tiroidea, como antes).
 */
export function renglonesHabituales(conTsh = true): FijoBateria[] {
  return ["hb", "tp", "plaquetas", "glucosa", ...(conTsh ? (["tsh"] as const) : [])];
}

/** La captura de la ficha: los habituales y, debajo, los de 0710 (todos opcionales). */
export const renglonesDeLaFicha = (): FijoBateria[] => [
  ...renglonesHabituales(true),
  ...RENGLONES_AMPLIADOS,
];

/** Número tecleado ("12.4", "12,4", ".5"); null si está vacío o no es número. */
export function numeroDeTexto(texto: string | null | undefined): number | null {
  const t = (texto ?? "").trim().replace(",", ".");
  if (!/^\d*\.?\d+$|^\d+\.$/.test(t)) return null;
  const v = Number.parseFloat(t);
  return Number.isFinite(v) ? v : null;
}

/** Solo dígitos y un punto (lo que cabe en un renglón numérico). */
export function limpiarNumero(texto: string): string {
  const t = texto.replace(",", ".").replace(/[^\d.]/g, "");
  const i = t.indexOf(".");
  return i < 0
    ? t.slice(0, 7)
    : (t.slice(0, i + 1) + t.slice(i + 1).replace(/\./g, "")).slice(0, 8);
}

/** Valores numéricos del borrador (los vacíos o mal escritos no cuentan), en la unidad tecleada. */
export function valoresBateria(b: BorradorBateria): Partial<Record<FijoBateria, number>> {
  const r: Partial<Record<FijoBateria, number>> = {};
  for (const k of Object.keys(b.valores) as FijoBateria[]) {
    const v = numeroDeTexto(b.valores[k]);
    if (v !== null) r[k] = v;
  }
  return r;
}

/** Renglones agregados con algo escrito (los vacíos no se guardan). */
export const otrosConValor = (b: BorradorBateria) =>
  b.otros.filter((o) => textoCorto(o.valor) || (textoCorto(o.nombre) && (!o.de || o.sinSaltar)));

/** ¿Se parece a un estudio con renglón? Con un número se pregunta («azúcar en sangre», pedido 98). */
export function preguntaDelOtro(o: OtroBateria): FijoBateria[] {
  const nombre = textoCorto(o.nombre);
  if (!nombre || o.confirmado === nombre) return [];
  // Procalcitonina «< 0.05» no avisa: pasa. «Glucosa central» «> 500» sí: se pregunta, como en la base.
  const k = estudioSeguro(nombre);
  if (k && !LOS_QUE_AVISAN.includes(k)) return [];
  return /\d/.test(`${nombre} ${o.valor}`) ? estudiosParecidos(nombre) : [];
}

/**
 * «Hb 8.5» escrito como resultado de otro estudio va a su renglón, donde sí avisa (pedido 98). Si el número no se
 * lee sin duda, solo aparece el renglón. null si no hay nada que pasar.
 */
export function pasarASusRenglones(
  b: BorradorBateria,
): { borrador: BorradorBateria; aviso: string } | null {
  const claves = [...new Set(b.otros.flatMap((o) => estudiosEnValor(o.valor)))];
  if (!claves.length) return null;
  const valores = { ...b.valores };
  const asignados = { ...b.asignados };
  const pasados: FijoBateria[] = [];
  const otros = b.otros.flatMap((o) => {
    const suyas = estudiosEnValor(o.valor);
    if (!suyas.length) return [o];
    const n = numerosEnValor(o.valor);
    for (const k of suyas) asignados[k] = o.de ?? asignados[k] ?? null;
    if (!suyas.every((k) => n[k] && !valores[k]?.trim())) return [o];
    for (const k of suyas) {
      const v = Number(n[k]!.replace(",", "."));
      // Las plaquetas van en miles.
      valores[k] = limpiarNumero(String(k === "plaquetas" && v >= 5000 ? v / 1000 : v));
      pasados.push(k);
    }
    // «Hb 8.5, orina normal»: lo de la orina se queda.
    const resto = restoDelValor(o.valor);
    return resto ? [{ ...o, valor: resto }] : [];
  });
  const nombres = listaY((pasados.length ? pasados : claves).map((k) => RENGLONES_FIJOS[k].nombre));
  return {
    borrador: { ...b, valores, asignados, otros },
    aviso: pasados.length
      ? `${nombres}: ya está en su renglón. Revísalo y guarda`
      : `Escribe ${nombres} en su renglón, solo el número`,
  };
}

/** ¿Hay al menos un valor que guardar? */
export const bateriaTieneValores = (b: BorradorBateria) =>
  Object.keys(valoresBateria(b)).length > 0 || otrosConValor(b).length > 0;

/** Lo que se manda a la base (app.fn_capturar_bateria). */
export interface EntradaBateria {
  /** ISO. */
  tomadoEn: string;
  conHora: boolean;
  fijos: {
    hb?: number;
    tp_seg?: number;
    plaquetas?: number;
    glucosa?: number;
    tsh?: number;
    inr?: number;
    ttpa_seg?: number;
    creatinina?: number;
    pcr?: number;
    procalcitonina?: number;
    /** Qué parte de lo pedido contesta un renglón fijo: «Hb pre» era la Hb (pedido 98). */
    de?: Partial<Record<FijoBateria, string>>;
  };
  otros: {
    nombre: string;
    valor: string;
    unidad: string | null;
    de?: string;
    /** La persona dijo que no es ninguno de los que tienen renglón. */
    confirmado?: true;
  }[];
  contexto?: "prequirurgico" | "posquirurgico" | "control";
}

/** Instante de la toma: la hora si la puso; si no, la regla de siempre (instanteDeToma). */
export function tomaDeBateria(
  b: BorradorBateria,
  ahora = ahoraDelServidor(),
  zona?: string | null,
): Date | null {
  if (!b.fecha) return null;
  return instanteDeToma(b.fecha, b.hora, ahora, zona);
}

/**
 * Lo que la base rechazaría (null si está bien): sin fecha, fecha futura o de más de dos años
 * (DIAS_MAXIMOS_TOMA) antes del ingreso, sin valores, valores fuera de rango, agregados incompletos o repetidos.
 * `soloFijos` limita qué renglones fijos cuentan (los que la pantalla mostró).
 */
export function problemaBateria(
  b: BorradorBateria,
  ingresoEn: Date,
  ahora = ahoraDelServidor(),
  soloFijos?: readonly FijoBateria[],
  zona?: string | null,
): string | null {
  if (!b.fecha) return "Elige la fecha de la toma";
  const toma = tomaDeBateria(b, ahora, zona) as Date;
  if (b.hora && !/^\d{2}:\d{2}$/.test(b.hora)) return "La hora va como 07:30";
  if (toma.getTime() > ahora.getTime() + 5 * 60_000)
    return "La fecha de la toma no puede ser futura";
  if (toma.getTime() < ingresoEn.getTime() - DIAS_MAXIMOS_TOMA * 86_400_000)
    return TOMA_DEMASIADO_VIEJA;
  for (const k of Object.keys(b.valores) as FijoBateria[]) {
    if (soloFijos && !soloFijos.includes(k)) continue;
    const t = (b.valores[k] ?? "").trim();
    if (!t) continue;
    const v = numeroDeTexto(t);
    const R = RENGLONES_FIJOS[k];
    if (v === null) return `${R.nombre}: escribe solo el número`;
    if (v > R.maximo)
      return `${R.nombre}: revisa el valor (${[t, R.unidad].filter(Boolean).join(" ")})`;
  }
  const vistos = new Set<string>();
  for (const o of otrosConValor(b)) {
    const nombre = textoCorto(o.nombre);
    const valor = textoCorto(o.valor);
    if (!nombre) return "Falta el nombre de un laboratorio agregado";
    if (!valor)
      return o.sinSaltar
        ? `Falta el valor de ${nombre}: escríbelo o quita su renglón`
        : `Falta el valor de ${nombre}`;
    if (nombre.length > LARGO_NOMBRE_LAB) return "El nombre va hasta 60 caracteres";
    if (valor.length > LARGO_VALOR_LAB) return "El valor va hasta 40 caracteres";
    if ((textoCorto(o.unidad) ?? "").length > LARGO_UNIDAD_LAB)
      return "La unidad va hasta 20 caracteres";
    if (esLaboratorioFijo(nombre, valor)) {
      // Los opcionales de 0710 (INR, PCR…) solo salen en «Capturar laboratorios» de la ficha; en el
      // ingreso y el protocolo se dice dónde capturarlos.
      const k = estudioSeguro(nombre) ?? (claveDeNombre(nombre) as FijoBateria | null);
      const enLista = !k || !soloFijos || soloFijos.includes(k);
      return enLista
        ? `${nombre} ya está en la lista: escríbelo en su renglón`
        : `${nombre} tiene su renglón en la ficha del paciente: captúralo ahí, en «Capturar laboratorios»`;
    }
    const enValor = estudiosEnValor(valor);
    if (enValor.length)
      return `«${valor}» lleva ${listaY(enValor.map((x) => RENGLONES_FIJOS[x].nombre))}: escríbelo en su renglón`;
    if (preguntaDelOtro(o).length) return `Elige qué resultado es «${nombre}»`;
    // Lo que se pidió con su texto: un número sin unidad no se da por entendido (pedido 98).
    if (o.de && !textoCorto(o.unidad) && !o.sinUnidad && valorNumerico(valor) !== null)
      return `¿En qué unidad viene ${nombre}? Escríbela o toca «Sin unidad»`;
    if (vistos.has(nombre.toLowerCase())) return `${nombre} está dos veces`;
    vistos.add(nombre.toLowerCase());
  }
  const fijos = valoresBateria(b);
  const hayFijos = (Object.keys(fijos) as FijoBateria[]).some(
    (k) => !soloFijos || soloFijos.includes(k),
  );
  if (!hayFijos && otrosConValor(b).length === 0) return "Escribe al menos un valor";
  return null;
}

/** Borrador → lo que recibe la base. Supone `problemaBateria(...) === null`. */
export function entradaDeBateria(
  b: BorradorBateria,
  opciones: {
    ahora?: Date;
    /** Zona de la unidad: en ella se lee el día y la hora de la toma. */
    zona?: string | null;
    soloFijos?: readonly FijoBateria[];
    contexto?: EntradaBateria["contexto"];
    /** Renglones fijos que contestan una parte de lo pedido (pedido 98). */
    de?: Partial<Record<FijoBateria, string>>;
    /** Lo pedido sin decir qué estudio: lo contesta lo que no diga otra cosa (pedido 98). */
    abierta?: string;
    /** Los que se pidieron por su nombre: contestan lo suyo, no lo abierto. */
    pedidos?: readonly FijoBateria[];
  } = {},
): EntradaBateria {
  const ahora = opciones.ahora ?? ahoraDelServidor();
  const v = valoresBateria(b);
  const usa = (k: FijoBateria) =>
    v[k] !== undefined && (!opciones.soloFijos || opciones.soloFijos.includes(k))
      ? v[k]
      : undefined;
  const plt = usa("plaquetas");
  const fijos: EntradaBateria["fijos"] = {};
  if (usa("hb") !== undefined) fijos.hb = usa("hb");
  if (usa("tp") !== undefined) fijos.tp_seg = usa("tp");
  if (plt !== undefined) fijos.plaquetas = Math.round(plt * RENGLONES_FIJOS.plaquetas.factor);
  if (usa("glucosa") !== undefined) fijos.glucosa = usa("glucosa");
  if (usa("tsh") !== undefined) fijos.tsh = usa("tsh");
  if (usa("inr") !== undefined) fijos.inr = usa("inr");
  if (usa("ttpa") !== undefined) fijos.ttpa_seg = usa("ttpa");
  if (usa("creatinina") !== undefined) fijos.creatinina = usa("creatinina");
  if (usa("pcr") !== undefined) fijos.pcr = usa("pcr");
  if (usa("procalcitonina") !== undefined) fijos.procalcitonina = usa("procalcitonina");
  const deFijos: Partial<Record<FijoBateria, string>> = {};
  for (const k of Object.keys(v) as FijoBateria[]) {
    const de = opciones.de?.[k] ?? (opciones.pedidos?.includes(k) ? undefined : opciones.abierta);
    if (de && usa(k) !== undefined) deFijos[k] = de;
  }
  if (Object.keys(deFijos).length) fijos.de = deFijos;
  return {
    tomadoEn: (tomaDeBateria(b, ahora, opciones.zona) as Date).toISOString(),
    conHora: !!b.hora,
    fijos,
    otros: otrosConValor(b).map((o) => ({
      nombre: textoCorto(o.nombre) as string,
      valor: textoCorto(o.valor) as string,
      unidad: textoCorto(o.unidad),
      ...((o.de ?? opciones.abierta) ? { de: o.de ?? opciones.abierta } : {}),
      ...(o.confirmado !== undefined ? { confirmado: true as const } : {}),
    })),
    ...(opciones.contexto ? { contexto: opciones.contexto } : {}),
  };
}

// ── Lectura (app.baterias_de) ───────────────────────────────────────────────
export interface ValorFijoLeido {
  valor: number;
  laboratorio_id: string;
  /** Solo la PCR: la unidad con que se capturó. */
  unidad?: string | null;
  /** El último no anulado de ese laboratorio: el que usa el semáforo. */
  vigente: boolean;
}

export interface BateriaLeida {
  /** null en lo guardado antes de las baterías (agrupado por su fecha). */
  id: string | null;
  legado: boolean;
  tomado_en: string;
  con_hora: boolean;
  contexto: "prequirurgico" | "posquirurgico" | "control" | null;
  creado_en: string;
  capturado_por: { id: string; nombre: string | null } | null;
  fijos: Partial<Record<FijoBateria, ValorFijoLeido>>;
  otros: (LabPersonalizado & { vigente: boolean })[];
  fotos: Adjunto[];
}

// ── Lo que dice la pantalla al guardar (0593) ───────────────────────────────
/** El pendiente que se recababa, como lo devuelve app.fn_capturar_bateria. */
export interface PendienteDeLaCaptura {
  id: string;
  tipo: TipoPendiente;
  cerrado: boolean;
  /** «Hb», «TP», «plaquetas», «TSH»… (vacío si se cerró). */
  falta: string[];
  /** Ya lo había cerrado otra persona: quién y cuándo (los valores sí se guardaron). */
  ya: { por: string | null; en: string; estado: string } | null;
}

/** Un pendiente de laboratorio que sigue abierto en el internamiento, con lo que le falta. */
export interface LabAbierto {
  id: string;
  tipo: TipoPendiente;
  descripcion: string | null;
  falta: string[];
}

/** «Hb», «Hb y TP», «Hb, TP y plaquetas». */
export function listaY(xs: readonly string[]): string {
  if (xs.length <= 1) return xs[0] ?? "";
  return `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`;
}

/** Nombre del pendiente de laboratorio en su segundo tiempo («Recabar Hb posquirúrgica»). */
export function nombreLabPendiente(tipo: TipoPendiente): string {
  if (tipo === "labs_tomados") return "Recabar laboratorios";
  if (tipo === "labs_prequirurgicos") return "Laboratorios prequirúrgicos";
  return CICLO_DE_SOLICITUD[tipo]?.recabar ?? ETIQUETA_PENDIENTE[tipo];
}

export interface AvisoCapturaLabs {
  titulo: string;
  mensaje: string;
  tono: "verde" | "naranja";
  /** true: el pendiente que se recababa ya no está abierto (la tarjeta se va). */
  cerrado: boolean;
}

/**
 * Lo que dice la pantalla al guardar la batería. Nunca un «Laboratorios guardados» en verde si
 * el pendiente que se recababa (o, en una captura suelta, otro de laboratorio) sigue abierto: dice
 * qué le falta (Ángel, 5 dic: «se guardó y el pendiente seguía ahí»).
 */
export function avisoCapturaLabs(r: {
  /** «3 valores y la hoja · hoy». */
  resumen: string;
  pendiente: PendienteDeLaCaptura | null;
  labsAbiertos: readonly LabAbierto[];
}): AvisoCapturaLabs {
  const p = r.pendiente;
  if (p && !p.cerrado) {
    const falta = p.falta.length ? `falta ${listaY(p.falta)}` : "no se cerró";
    return {
      titulo: "Guardados, pero sigue pendiente",
      mensaje: `${nombreLabPendiente(p.tipo)}: ${falta}. ${r.resumen}`,
      tono: "naranja",
      cerrado: false,
    };
  }
  if (p?.ya)
    return {
      titulo: "Laboratorios guardados",
      mensaje: `${nombreLabPendiente(p.tipo)} ya lo había cerrado ${p.ya.por ?? "el sistema"}. ${r.resumen}`,
      tono: "verde",
      cerrado: true,
    };
  if (p)
    return {
      titulo: "Laboratorios guardados",
      mensaje: `${nombreLabPendiente(p.tipo)} quedó resuelto. ${r.resumen}`,
      tono: "verde",
      cerrado: true,
    };
  if (r.labsAbiertos.length) {
    const lista = r.labsAbiertos
      .map((x) => `${nombreLabPendiente(x.tipo)}: falta ${listaY(x.falta)}`)
      .join(" · ");
    return {
      titulo: "Guardados; sigue pendiente",
      mensaje: `${lista}. ${r.resumen}`,
      tono: "naranja",
      cerrado: false,
    };
  }
  return { titulo: "Laboratorios guardados", mensaje: r.resumen, tono: "verde", cerrado: false };
}
