/**
 * Formatos imprimibles (docs/propuestas/formatos-imprimibles.md; maquetas aprobadas en
 * docs/maquetas/formatos-imprimibles.html; ronda del 2 dic, puntos 5–7 y 25; entrevista del 2 dic,
 * puntos 22–27). Reglas puras: qué formato pide cada pendiente, qué se captura en cada uno (listas
 * cerradas), qué llega marcado de entrada y los borradores que Argus redacta con lo que ya sabe.
 *
 * FRONTERA: son hojas en papel que se imprimen y se entregan en mano. Nada se envía a ningún
 * sistema institucional.
 *
 * `contenido` es lo que se guarda en public.formatos_emitidos (0391): la base cierra las llaves y el
 * tamaño; aquí se cierra cada valor contra su lista. Lo desconocido se descarta.
 */
import type { TipoPendiente } from "@/lib/dominio/censo/tipos";
import { LUGARES_ESPERA, type LugarEspera } from "@/lib/dominio/censo/espera";
import { donacionDe, esEscrito, interconsultaDe, TIPOS_SANGRE } from "@/lib/dominio/censo/pedido";
import { estudiosDePendiente, ETIQUETA_ESTUDIO } from "@/lib/dominio/censo/estudios-pendiente";
import type { FijoBateria } from "@/lib/dominio/censo/bateria";

export const FORMATOS = [
  "estudios",
  "servicios",
  "referencia",
  "hoja_quirurgica",
  "consentimiento",
  "material",
  "transfusion",
] as const;
export type Formato = (typeof FORMATOS)[number];

export function esFormato(x: unknown): x is Formato {
  return typeof x === "string" && (FORMATOS as readonly string[]).includes(x);
}

/**
 * Retirada de Piso (Q3A; Ángel, 11-dic: «una sola hoja quirúrgica: la de Quirófano con QR; la de Piso
 * se retira»). Sigue en `FORMATOS` solo porque la base guarda las ya emitidas; Piso no la ofrece, no
 * la imprime ni la reimprime: la hoja quirúrgica la imprime el jefe desde Quirófano al programar.
 */
export const FORMATOS_RETIRADOS: readonly Formato[] = ["hoja_quirurgica"];

export function esFormatoRetirado(f: Formato): boolean {
  return FORMATOS_RETIRADOS.includes(f);
}

/**
 * Ya no se emiten para un paciente (Ángel, 23 dic): el material se elige en su panel, que imprime su
 * propio vale. No están retirados: los ya impresos se reimprimen y la plantilla en blanco sigue.
 */
export const FORMATOS_QUE_YA_NO_SE_EMITEN: readonly Formato[] = ["material"];

export function seEmite(f: Formato): boolean {
  return !esFormatoRetirado(f) && !FORMATOS_QUE_YA_NO_SE_EMITEN.includes(f);
}

export const AVISO_VALE_DE_MATERIAL =
  "El vale de material ya no se llena aquí: elige el material del paciente y de ahí se imprime. Los ya impresos se pueden reimprimir.";

/** Los de Piso: en la ficha (se emite o, el material, se elige) y como plantilla en blanco. */
export const FORMATOS_DE_PISO: readonly Formato[] = FORMATOS.filter((f) => !esFormatoRetirado(f));

export const AVISO_HOJA_QUIRURGICA =
  "La hoja quirúrgica ya no se imprime en Piso: es la de Quirófano, con su QR, y la imprime el jefe al programar.";

/** Título de la hoja, su clave en el recuadro y cómo se nombra en la app. */
export const FICHA_FORMATO: Record<
  Formato,
  { titulo: string; clave: string; nombre: string; detalle: string; archivo: string }
> = {
  estudios: {
    titulo: "Solicitud de estudios",
    clave: "Rayos X y laboratorio",
    nombre: "Laboratorio y rayos X",
    detalle: "Solicitud de estudios",
    archivo: "solicitud-estudios",
  },
  servicios: {
    titulo: "Solicitud de servicios",
    clave: "4-30-200",
    nombre: "4-30-200",
    detalle: "Solicitud de servicios (dentro de la unidad)",
    archivo: "4-30-200",
  },
  referencia: {
    titulo: "Referencia – contrarreferencia",
    clave: "4-30-8",
    nombre: "4-30-8",
    detalle: "Referencia – contrarreferencia (otra unidad)",
    archivo: "4-30-8",
  },
  hoja_quirurgica: {
    titulo: "Solicitud y registro de intervención quirúrgica",
    clave: "Hoja quirúrgica",
    nombre: "Hoja quirúrgica",
    detalle: "Solicitud y registro de intervención quirúrgica",
    archivo: "hoja-quirurgica",
  },
  consentimiento: {
    titulo: "Carta de consentimiento bajo información",
    clave: "Consentimiento",
    nombre: "Consentimiento",
    detalle: "Carta de consentimiento bajo información",
    archivo: "consentimiento",
  },
  material: {
    titulo: "Solicitud de material de osteosíntesis y endoprótesis",
    clave: "Vale de material",
    nombre: "Vale de material",
    detalle: "Osteosíntesis y endoprótesis",
    archivo: "vale-material",
  },
  transfusion: {
    titulo: "Solicitud al servicio de transfusión",
    clave: "Hemoderivados",
    nombre: "Hemoderivados",
    detalle: "Solicitud al servicio de transfusión",
    archivo: "hemoderivados",
  },
};

/**
 * Qué formato pide cada pendiente (§4 del análisis; misma tabla que app.formatos_de_pendiente,
 * 0401). El primero es el de su ciclo: imprimirlo cumple el primer tiempo del pendiente.
 */
export const FORMATOS_DE_PENDIENTE: Partial<Record<TipoPendiente, readonly Formato[]>> = {
  labs_prequirurgicos: ["estudios"],
  actualizar_labs: ["estudios"],
  tomar_tsh: ["estudios"],
  hb_posquirurgica: ["estudios"],
  lab_especial: ["estudios"],
  rx_lesion: ["estudios"],
  rx_torax: ["estudios"],
  rx_control: ["estudios"],
  vpo: ["servicios"],
  vpa: ["servicios"],
  ecg: ["servicios"],
  a_cargo_otro_servicio: ["servicios"],
  otro: ["servicios", "referencia"],
  envio_tercer_nivel: ["referencia"],
  donadores: ["transfusion"],
  transfundir: ["transfusion"],
  programar_cirugia: ["hoja_quirurgica", "consentimiento", "material", "transfusion"],
  // Dentro de la unidad → 4-30-200 (la primera); fuera → 4-30-8 (u2, `datos.formato`).
  interconsulta: ["servicios", "referencia"],
  otra_unidad: ["referencia"],
  estudio_gabinete: ["servicios", "referencia"],
  hoja_quirurgica: ["hoja_quirurgica"],
  consentimiento: ["consentimiento"],
  material_osteosintesis: ["material"],
};

/**
 * El formato que se ofrece al completar («Hecho») un pendiente de «pedir estudios»: el primero de
 * su lista. «Otro» no ofrece nada solo (no se sabe si es dentro o fuera de la unidad): se emite
 * desde «Formatos». «Programar cirugía» se cierra sola al programarse: su paquete va en «Formatos».
 */
export function formatoAlCompletar(tipo: TipoPendiente): Formato | null {
  if (tipo === "otro" || tipo === "programar_cirugia") return null;
  const f = FORMATOS_DE_PENDIENTE[tipo]?.[0] ?? null;
  return f && seEmite(f) ? f : null;
}

export function pendienteAdmiteFormato(tipo: TipoPendiente, formato: Formato): boolean {
  return (FORMATOS_DE_PENDIENTE[tipo] ?? []).includes(formato);
}

// ── Listas cerradas ────────────────────────────────────────────────────────────
/** Las doce regiones de rayos X del original, en su orden (entrevista del 2 dic, punto 26). */
export const REGIONES_RX = [
  { clave: "craneo", etiqueta: "Cráneo" },
  { clave: "senos", etiqueta: "Senos paranasales" },
  { clave: "abdomen", etiqueta: "Abdomen simple" },
  { clave: "esofago", etiqueta: "Esófago estómago" },
  { clave: "colecistografia", etiqueta: "Colecistografía" },
  { clave: "colon", etiqueta: "Colon por enema" },
  { clave: "torax", etiqueta: "Tórax PA" },
  { clave: "urografia", etiqueta: "Urografía excretora" },
  { clave: "columna", etiqueta: "Columna vertebral" },
  { clave: "huesos", etiqueta: "Huesos" },
  { clave: "otros", etiqueta: "Otros exámenes" },
  { clave: "especial", etiqueta: "Especial" },
] as const;
export type RegionRx = (typeof REGIONES_RX)[number]["clave"];

export const PROYECCIONES = ["AP", "Lateral", "Oblicua", "Axial"] as const;
export type Proyeccion = (typeof PROYECCIONES)[number];

/** Los ocho motivos del envío del 4-30-8. */
export const MOTIVOS_REFERENCIA = [
  "Falta de respuesta favorable al tratamiento",
  "Presencia de complicaciones",
  "Requiere estudios auxiliares de diagnóstico",
  "Riesgo de secuelas",
  "Complementación diagnóstica",
  "Tratamiento especializado",
  "Protección anticonceptiva",
  "Otros",
] as const;

export const PRODUCTOS_SANGRE = [
  { clave: "sangre", etiqueta: "Sangre" },
  { clave: "plasma", etiqueta: "Plasma" },
  { clave: "concentrado", etiqueta: "Suspensión concentrada de G.R." },
  { clave: "otros", etiqueta: "Otros" },
] as const;
export type ProductoSangre = (typeof PRODUCTOS_SANGRE)[number]["clave"];

/** Mililitros frecuentes (botones): sin valores libres. */
export const MILILITROS = [0, 300, 600, 900] as const;
export const PAQUETES = [1, 2, 3, 4] as const;

/** Servicios frecuentes para «Para ser atendido por» (4-30-200) y «Envío a la especialidad de». */
export const SERVICIOS_FRECUENTES = [
  "Medicina Interna · valoración preoperatoria",
  "Anestesiología · valoración preanestésica",
  "Cardiología",
  "Medicina Interna",
  "Cirugía General",
  "Neurocirugía",
  "Cirugía Vascular",
  "Endocrinología",
] as const;

export type Prioridad2 = "ordinaria" | "urgente";

// ── Contenido por formato ──────────────────────────────────────────────────────
export interface ContenidoEstudios {
  laboratorio?: { estudios: string[]; otros?: string; prioridad: Prioridad2 };
  rayos?: { regiones: RegionRx[]; proyecciones: Proyeccion[]; datos_clinicos?: string };
}
export interface ContenidoServicios {
  para: string;
  motivo?: string;
  diagnostico?: string;
}
export interface ContenidoReferencia {
  prioridad: "ordinario" | "urgente";
  especialidad?: string;
  unidad_destino?: string;
  delegacion_destino?: string;
  diagnostico?: string;
  resumen?: string;
  /** 1 a 8. */
  motivo?: number;
}
export interface ContenidoHojaQuirurgica {
  prioridad?: "baja" | "media" | "alta";
  tipo?: "electiva" | "urgencia";
  anestesia?: "local" | "regional" | "general";
  sangre_quirofano_ml?: number;
  sangre_reserva_ml?: number;
  fecha_solicitada?: string;
  hora?: string;
  tiempo_estimado?: string;
  diagnostico?: string;
  operacion?: string;
}
export interface ContenidoConsentimiento {
  tipo?: "electiva" | "urgencia";
  diagnostico?: string;
  procedimiento?: string;
  riesgos?: string;
  beneficios?: string;
}
export interface RenglonMaterial {
  clave?: string;
  descripcion: string;
  cantidad?: string;
}
export interface ContenidoMaterial {
  material: RenglonMaterial[];
  alternativo: RenglonMaterial[];
  fecha_cirugia?: string;
  diagnostico?: string;
}
export interface ContenidoTransfusion {
  producto: ProductoSangre;
  producto_otro?: string;
  prioridad: Prioridad2;
  paquetes?: number;
  inmediata_ml?: number;
  reserva_ml?: number;
  transfusiones_previas?: "si" | "no";
  reacciones?: string;
  fecha_operacion?: string;
  hora_operacion?: string;
  diagnostico?: string;
  /**
   * «Solicitud de donación» (u2, Ángel 4-dic): la misma hoja, para el familiar, con «Se requieren N
   * paquetes globulares · gestionar donación de sangre» (N = `paquetes`).
   */
  donacion?: boolean;
  /** Tipo de sangre dicho al pedir los donadores, si el expediente no lo trae. */
  tipo_sangre?: (typeof TIPOS_SANGRE)[number];
}

export interface ContenidoPorFormato {
  estudios: ContenidoEstudios;
  servicios: ContenidoServicios;
  referencia: ContenidoReferencia;
  hoja_quirurgica: ContenidoHojaQuirurgica;
  consentimiento: ContenidoConsentimiento;
  material: ContenidoMaterial;
  transfusion: ContenidoTransfusion;
}
export type Contenido = ContenidoPorFormato[Formato];

/**
 * Largo máximo de cada texto libre: lo que cabe en su lugar de la hoja sin partirla en dos (lo
 * comprueba la prueba de páginas con todo al máximo). La pantalla de captura usa los mismos.
 */
export const LIMITE = {
  diagnostico: 200,
  resumen: 1400,
  motivo: 700,
  datosClinicos: 300,
  otrosLab: 200,
  riesgos: 800,
  beneficios: 200,
} as const;

/** Renglones del vale (18 de material y 3 de alternativo, como el original). */
export const RENGLONES_MATERIAL = 18;
export const RENGLONES_ALTERNATIVO = 3;

// ── Normalizar ─────────────────────────────────────────────────────────────────
export class ErrorContenido extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorContenido";
  }
}

type Crudo = Record<string, unknown>;
const objeto = (x: unknown): Crudo =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Crudo) : {};

/** Texto de una línea (o varias si `varias`), sin caracteres de control, recortado al máximo. */
export function textoLimpio(x: unknown, maximo: number, varias = false): string | undefined {
  if (typeof x !== "string") return undefined;
  let t = x.replace(/\r\n?/g, "\n");
  t = t.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ");
  t = varias
    ? t
        .split("\n")
        .map((l) => l.replace(/\s+/g, " ").trim())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : t.replace(/\s+/g, " ").trim();
  if (!t) return undefined;
  return t.slice(0, maximo);
}

const uno = <T extends string>(x: unknown, lista: readonly T[]): T | undefined =>
  typeof x === "string" && (lista as readonly string[]).includes(x) ? (x as T) : undefined;

const entero = (x: unknown, min: number, max: number): number | undefined => {
  const n = typeof x === "number" ? x : typeof x === "string" && x.trim() ? Number(x) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
};

const fechaISO = (x: unknown): string | undefined =>
  typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x))
    ? x
    : undefined;
const horaHHMM = (x: unknown): string | undefined =>
  typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x) ? x : undefined;

function sinIndefinidos<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

function listaTextos(x: unknown, maximo: number, cuantos: number): string[] {
  if (!Array.isArray(x)) return [];
  const vistos = new Set<string>();
  const res: string[] = [];
  for (const v of x) {
    const t = textoLimpio(v, maximo);
    if (t && !vistos.has(t.toLowerCase())) {
      vistos.add(t.toLowerCase());
      res.push(t);
    }
    if (res.length >= cuantos) break;
  }
  return res;
}

function renglones(x: unknown, cuantos: number): RenglonMaterial[] {
  if (!Array.isArray(x)) return [];
  return x
    .map((r): RenglonMaterial | null => {
      const o = objeto(r);
      const descripcion = textoLimpio(o.descripcion, 160);
      if (!descripcion) return null;
      return sinIndefinidos({
        clave: textoLimpio(o.clave, 20),
        descripcion,
        cantidad: textoLimpio(o.cantidad, 6),
      });
    })
    .filter((r): r is RenglonMaterial => r !== null)
    .slice(0, cuantos);
}

/**
 * Lo capturado antes de imprimir, contra las listas cerradas. Lo desconocido se descarta; si no
 * queda lo mínimo del formato, falla con un mensaje para la persona.
 */
export function normalizarContenido<F extends Formato>(
  formato: F,
  crudo: unknown,
): ContenidoPorFormato[F] {
  const c = objeto(crudo);
  switch (formato) {
    case "estudios": {
      const l =
        c.laboratorio === undefined || c.laboratorio === null ? null : objeto(c.laboratorio);
      const r = c.rayos === undefined || c.rayos === null ? null : objeto(c.rayos);
      const laboratorio = l
        ? sinIndefinidos({
            estudios: listaTextos(l.estudios, 60, 24),
            otros: textoLimpio(l.otros, LIMITE.otrosLab),
            prioridad: uno(l.prioridad, ["ordinaria", "urgente"] as const) ?? "ordinaria",
          })
        : undefined;
      const regiones = REGIONES_RX.map((x) => x.clave).filter(
        (k) => Array.isArray(r?.regiones) && (r.regiones as unknown[]).includes(k),
      );
      const rayos = r
        ? sinIndefinidos({
            regiones,
            proyecciones: PROYECCIONES.filter(
              (p) => Array.isArray(r.proyecciones) && (r.proyecciones as unknown[]).includes(p),
            ),
            datos_clinicos: textoLimpio(r.datos_clinicos, LIMITE.datosClinicos, true),
          })
        : undefined;
      const conLab = laboratorio && (laboratorio.estudios.length > 0 || laboratorio.otros);
      const conRx = rayos && (rayos.regiones.length > 0 || rayos.datos_clinicos);
      if (!conLab && !conRx) throw new ErrorContenido("Marca al menos un estudio.");
      return sinIndefinidos({
        laboratorio: conLab ? laboratorio : undefined,
        rayos: conRx ? rayos : undefined,
      }) as ContenidoPorFormato[F];
    }
    case "servicios": {
      const para = textoLimpio(c.para, 120);
      if (!para) throw new ErrorContenido("Elige el servicio que atiende.");
      return sinIndefinidos({
        para,
        motivo: textoLimpio(c.motivo, LIMITE.motivo, true),
        diagnostico: textoLimpio(c.diagnostico, LIMITE.diagnostico),
      }) as ContenidoPorFormato[F];
    }
    case "referencia":
      return sinIndefinidos({
        prioridad: uno(c.prioridad, ["ordinario", "urgente"] as const) ?? "ordinario",
        especialidad: textoLimpio(c.especialidad, 120),
        unidad_destino: textoLimpio(c.unidad_destino, 160),
        delegacion_destino: textoLimpio(c.delegacion_destino, 80),
        diagnostico: textoLimpio(c.diagnostico, LIMITE.diagnostico, true),
        resumen: textoLimpio(c.resumen, LIMITE.resumen, true),
        motivo: entero(c.motivo, 1, 8),
      }) as ContenidoPorFormato[F];
    case "hoja_quirurgica":
      return sinIndefinidos({
        prioridad: uno(c.prioridad, ["baja", "media", "alta"] as const),
        tipo: uno(c.tipo, ["electiva", "urgencia"] as const),
        anestesia: uno(c.anestesia, ["local", "regional", "general"] as const),
        sangre_quirofano_ml: entero(c.sangre_quirofano_ml, 0, 5000),
        sangre_reserva_ml: entero(c.sangre_reserva_ml, 0, 5000),
        fecha_solicitada: fechaISO(c.fecha_solicitada),
        hora: horaHHMM(c.hora),
        tiempo_estimado: textoLimpio(c.tiempo_estimado, 40),
        diagnostico: textoLimpio(c.diagnostico, LIMITE.diagnostico),
        operacion: textoLimpio(c.operacion, LIMITE.diagnostico),
      }) as ContenidoPorFormato[F];
    case "consentimiento":
      return sinIndefinidos({
        tipo: uno(c.tipo, ["electiva", "urgencia"] as const),
        diagnostico: textoLimpio(c.diagnostico, LIMITE.diagnostico),
        procedimiento: textoLimpio(c.procedimiento, LIMITE.diagnostico),
        riesgos: textoLimpio(c.riesgos, LIMITE.riesgos, true),
        beneficios: textoLimpio(c.beneficios, LIMITE.beneficios, true),
      }) as ContenidoPorFormato[F];
    case "material":
      return sinIndefinidos({
        material: renglones(c.material, RENGLONES_MATERIAL),
        alternativo: renglones(c.alternativo, RENGLONES_ALTERNATIVO),
        fecha_cirugia: fechaISO(c.fecha_cirugia),
        diagnostico: textoLimpio(c.diagnostico, LIMITE.diagnostico),
      }) as ContenidoPorFormato[F];
    case "transfusion":
      return sinIndefinidos({
        producto:
          uno(
            c.producto,
            PRODUCTOS_SANGRE.map((p) => p.clave),
          ) ?? "concentrado",
        producto_otro: textoLimpio(c.producto_otro, 30),
        prioridad: uno(c.prioridad, ["ordinaria", "urgente"] as const) ?? "ordinaria",
        paquetes: entero(c.paquetes, 1, 10),
        inmediata_ml: entero(c.inmediata_ml, 0, 5000),
        reserva_ml: entero(c.reserva_ml, 0, 5000),
        transfusiones_previas: uno(c.transfusiones_previas, ["si", "no"] as const),
        reacciones: textoLimpio(c.reacciones, 60),
        fecha_operacion: fechaISO(c.fecha_operacion),
        hora_operacion: horaHHMM(c.hora_operacion),
        diagnostico: textoLimpio(c.diagnostico, LIMITE.diagnostico),
        donacion: c.donacion === true ? true : undefined,
        tipo_sangre: uno(c.tipo_sangre, TIPOS_SANGRE),
      }) as ContenidoPorFormato[F];
  }
  throw new ErrorContenido("Formato desconocido.");
}

// ── Lo que Argus ya sabe (app.fn_datos_formato, 0391) ─────────────────────────
export interface PersonaFormato {
  nombre: string;
  matricula: string | null;
  tipo: "jefe" | "medico_base" | "residente" | null;
  grado: string | null;
  suplente?: boolean;
}

export interface LabsFormato {
  hb: number | null;
  tp: number | null;
  plaquetas: number | null;
  glucosa: number | null;
  tsh: number | null;
}

export interface DatosFormato {
  hoy: string;
  zona: string | null;
  paciente: {
    nombre: string;
    nss: string | null;
    agregado: string | null;
    curp: string | null;
    sexo: "M" | "F" | null;
    telefono: string | null;
    tipoSangre: string | null;
    edad: number | null;
  };
  estancia: {
    id: string;
    cama: string | null;
    /** Espera cama (0410): dónde espera; null si tiene cama. */
    esperaLugar: LugarEspera | null;
    esperaDetalle: string | null;
    diagnosticoTexto: string | null;
    diagnosticoCie10: string | null;
    /**
     * Descripción oficial del CIE-10 (1137): el respaldo de un paciente de antes sin complemento,
     * para no imprimir solo el código.
     */
    diagnosticoDescripcion?: string | null;
    lado: string | null;
    fechaIngreso: string | null;
    comorbilidades: string[];
    comorbilidadOtra: string | null;
    hbUltima: number | null;
    envioDestino: string | null;
    region: string | null;
  };
  labs: LabsFormato;
  cirugia: {
    origen: string | null;
    prioridad: number | null;
    diagnosticoTexto: string | null;
    diagnosticoCie10: string | null;
    procedimiento: string | null;
    /** Código CIE-9-MC del procedimiento planeado (1137). */
    procedimientoCie9?: string | null;
    requiereMaterial: boolean;
    fecha: string | null;
    duracionMin: number | null;
  } | null;
  /**
   * A nombre de quién sale la hoja (app.firma_de_formato, 1503): el tratante, su suplente o el jefe.
   * En una hoja emitida o reimpresa es la que guardó la base. Null: nadie; el renglón sale en blanco.
   */
  firma: PersonaFormato | null;
  tratante: PersonaFormato | null;
  /** El directivo que autoriza la referencia. En una hoja emitida o reimpresa es el que guardó la base (1512). */
  jefe: PersonaFormato | null;
  /** Quien imprime: solo va en el pie. */
  quien: PersonaFormato | null;
}

const texto = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.trim() : null);
const numero = (x: unknown): number | null =>
  typeof x === "number" && Number.isFinite(x)
    ? x
    : typeof x === "string" && x.trim() && Number.isFinite(Number(x))
      ? Number(x)
      : null;

export function personaDeFormato(x: unknown): PersonaFormato | null {
  const o = objeto(x);
  const nombre = texto(o.nombre);
  if (!nombre) return null;
  return {
    nombre,
    matricula: texto(o.matricula),
    tipo: uno(o.tipo, ["jefe", "medico_base", "residente"] as const) ?? null,
    grado: texto(o.grado),
    suplente: o.suplente === true,
  };
}

/** El papel dice a quien quedó registrado con la hoja, aunque el día haya cambiado en medio (1503, 1512). */
export function conFirmasGuardadas(
  datos: DatosFormato,
  hoja: { firma: unknown; autoriza: unknown } | null,
): DatosFormato {
  return {
    ...datos,
    firma: personaDeFormato(hoja?.firma) ?? datos.firma,
    jefe: personaDeFormato(hoja?.autoriza) ?? datos.jefe,
  };
}

function valorLab(x: unknown): number | null {
  return numero(objeto(x).valor);
}

export function normalizarDatosFormato(crudo: unknown): DatosFormato {
  const d = objeto(crudo);
  const p = objeto(d.paciente);
  const e = objeto(d.estancia);
  const l = objeto(d.labs);
  const c = d.cirugia ? objeto(d.cirugia) : null;
  return {
    hoy: texto(d.hoy) ?? "",
    zona: texto(d.zona),
    paciente: {
      nombre: texto(p.nombre) ?? "",
      nss: texto(p.nss),
      agregado: texto(p.agregado),
      curp: texto(p.curp),
      sexo: uno(p.sexo, ["M", "F"] as const) ?? null,
      telefono: texto(p.telefono),
      tipoSangre: texto(p.tipo_sangre),
      edad: numero(p.edad),
    },
    estancia: {
      id: texto(e.id) ?? "",
      cama: texto(e.cama),
      esperaLugar: uno(e.espera_lugar, LUGARES_ESPERA) ?? null,
      esperaDetalle: texto(e.espera_detalle),
      diagnosticoTexto: texto(e.diagnostico_texto),
      diagnosticoCie10: texto(e.diagnostico_cie10),
      diagnosticoDescripcion: texto(e.diagnostico_descripcion),
      lado: texto(e.lado),
      fechaIngreso: texto(e.fecha_ingreso),
      comorbilidades: Array.isArray(e.comorbilidades)
        ? e.comorbilidades.filter((x): x is string => typeof x === "string")
        : [],
      comorbilidadOtra: texto(e.comorbilidad_otra),
      hbUltima: numero(e.hb_ultima),
      envioDestino: texto(e.envio_destino),
      region: texto(e.region),
    },
    labs: {
      hb: valorLab(l.hb),
      tp: valorLab(l.tp),
      plaquetas: valorLab(l.plaquetas),
      glucosa: valorLab(l.glucosa),
      tsh: valorLab(l.tsh),
    },
    cirugia: c
      ? {
          origen: texto(c.origen),
          prioridad: numero(c.prioridad),
          diagnosticoTexto: texto(c.diagnostico_texto),
          diagnosticoCie10: texto(c.diagnostico_cie10),
          procedimiento: texto(c.procedimiento),
          procedimientoCie9: texto(c.procedimiento_cie9),
          requiereMaterial: c.requiere_material === true,
          fecha: fechaISO(c.fecha) ?? null,
          duracionMin: numero(c.duracion_min),
        }
      : null,
    firma: personaDeFormato(d.firma),
    tratante: personaDeFormato(d.tratante),
    jefe: personaDeFormato(d.jefe),
    quien: personaDeFormato(d.quien),
  };
}

// ── Textos que se imprimen solos ───────────────────────────────────────────────
const LADO: Record<string, string> = {
  derecho: "derecho",
  izquierdo: "izquierdo",
  bilateral: "bilateral",
};

/**
 * «Fractura de radio distal derecho (S52.5)»: complemento, lado si no lo dice, y el código. Sin
 * complemento (paciente de antes), la descripción oficial del código (1137), no solo el código.
 */
export function diagnosticoImpreso(
  d: Pick<DatosFormato["estancia"], "diagnosticoTexto" | "diagnosticoCie10" | "lado"> &
    Partial<Pick<DatosFormato["estancia"], "diagnosticoDescripcion">>,
): string {
  const t = (d.diagnosticoTexto ?? "").trim() || (d.diagnosticoDescripcion ?? "").trim();
  const lado =
    d.lado && LADO[d.lado] && !/\b(derech|izquierd|bilateral)/i.test(t) ? ` ${LADO[d.lado]}` : "";
  const cie = d.diagnosticoCie10 ? ` (${d.diagnosticoCie10.toUpperCase()})` : "";
  return t ? `${t}${lado}${cie}` : d.diagnosticoCie10 ? d.diagnosticoCie10.toUpperCase() : "";
}

export function diagnosticoCirugia(datos: DatosFormato): string {
  const c = datos.cirugia;
  if (c?.diagnosticoTexto)
    return diagnosticoImpreso({
      diagnosticoTexto: c.diagnosticoTexto,
      diagnosticoCie10: c.diagnosticoCie10,
      lado: datos.estancia.lado,
    });
  return diagnosticoImpreso(datos.estancia);
}

/**
 * El procedimiento proyectado impreso: el de la cirugía vigente del paciente (programada, en cola o
 * suspendida; app.fn_datos_formato), con su código como el diagnóstico: «ATR derecha (81.54)». ""
 * si el paciente no tiene cirugía de la cual tomarlo.
 */
export function procedimientoImpreso(datos: DatosFormato): string {
  const c = datos.cirugia;
  const t = (c?.procedimiento ?? "").trim();
  const cie = c?.procedimientoCie9 ? ` (${c.procedimientoCie9})` : "";
  return t ? `${t}${cie}` : (c?.procedimientoCie9 ?? "");
}

/**
 * Lo que la hoja toma FIJO del paciente y el médico no reescribe (decisión de Ángel, 18-dic-2026:
 * «deben quedar con diagnóstico fijo y no como texto libre; al hacerlas habría que escribir el
 * diagnóstico de nuevo y eso es redundante»):
 *  - 4-30-8 (referencia): «Diagnóstico(s) de envío» = el diagnóstico del internamiento.
 *  - Consentimiento: «Diagnóstico previo» = el de la cirugía (o, sin él, el del internamiento) y
 *    «Procedimiento proyectado» = el de su cirugía vigente. Sin cirugía de la cual tomarlo, el
 *    procedimiento NO es fijo: se escribe como antes.
 * Un campo ausente no es fijo (se captura). Lo emitido guarda el texto ya resuelto: una hoja ya
 * emitida no cambia aunque después cambie el diagnóstico.
 */
export function camposFijos(
  formato: Formato,
  datos: DatosFormato,
): { diagnostico?: string; procedimiento?: string } {
  if (formato === "referencia") return { diagnostico: diagnosticoImpreso(datos.estancia) };
  if (formato === "consentimiento") {
    const procedimiento = procedimientoImpreso(datos);
    return {
      diagnostico: diagnosticoCirugia(datos),
      ...(procedimiento ? { procedimiento } : {}),
    };
  }
  return {};
}

/**
 * Pone en lo capturado lo que es fijo del paciente (`camposFijos`), pase lo que pase en el
 * navegador: el servidor lo aplica antes de dibujar y de emitir.
 */
export function conCamposFijos<F extends Formato>(
  formato: F,
  contenido: ContenidoPorFormato[F],
  datos: DatosFormato,
): ContenidoPorFormato[F] {
  const f = camposFijos(formato, datos);
  const c = { ...contenido } as Record<string, unknown>;
  if ("diagnostico" in f) c.diagnostico = textoLimpio(f.diagnostico, LIMITE.diagnostico, true);
  if ("procedimiento" in f) c.procedimiento = textoLimpio(f.procedimiento, LIMITE.diagnostico);
  return sinIndefinidos(c) as unknown as ContenidoPorFormato[F];
}

/** «DD/MM/AAAA» de una fecha ISO (sin zona: ya es fecha de calendario de la unidad). */
export function fechaCorta(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

const REGION: Record<string, string> = {
  hombro: "hombro",
  humero: "húmero",
  codo: "codo",
  antebrazo: "antebrazo",
  muneca: "muñeca",
  mano: "mano",
  columna: "columna",
  pelvis: "pelvis",
  cadera: "cadera",
  femur: "fémur",
  rodilla: "rodilla",
  tibia: "tibia",
  tobillo: "tobillo",
  pie: "pie",
};

const COMORBILIDAD: Record<string, string> = {
  hipertension: "hipertensión arterial",
  diabetes: "diabetes tipo 2",
  tiroides: "enfermedad tiroidea",
  cardiopatia: "cardiopatía",
};

function antecedentes(d: DatosFormato): string | null {
  const lista = [
    ...d.estancia.comorbilidades.map((c) => COMORBILIDAD[c] ?? null).filter(Boolean),
    d.estancia.comorbilidadOtra,
  ].filter((x): x is string => Boolean(x));
  if (!lista.length) return null;
  const y = lista.length > 1 ? `${lista.slice(0, -1).join(", ")} y ${lista.at(-1)}` : lista[0];
  return `Antecedentes: ${y}.`;
}

function labsEnTexto(d: DatosFormato): string | null {
  const partes = [
    d.labs.hb !== null ? `hemoglobina ${d.labs.hb} g/dL` : null,
    d.labs.glucosa !== null ? `glucosa ${d.labs.glucosa} mg/dL` : null,
    d.labs.tp !== null ? `TP ${d.labs.tp} s` : null,
    d.labs.plaquetas !== null ? `plaquetas ${d.labs.plaquetas.toLocaleString("es-MX")}` : null,
  ].filter(Boolean);
  if (!partes.length) return null;
  const t = partes.join(", ");
  return `${t[0].toUpperCase()}${t.slice(1)}.`;
}

function cirugiaEnTexto(d: DatosFormato): string | null {
  const c = d.cirugia;
  if (!c?.procedimiento) return null;
  return c.fecha
    ? `Programado para ${c.procedimiento.charAt(0).toLowerCase()}${c.procedimiento.slice(1)} el ${fechaCorta(c.fecha)}.`
    : `Pendiente de ${c.procedimiento.charAt(0).toLowerCase()}${c.procedimiento.slice(1)}.`;
}

/** Borrador del resumen clínico del 4-30-8 (§3.1): el médico lo corrige antes de imprimir. */
export function borradorResumen(d: DatosFormato, especialidad?: string): string {
  const sexo =
    d.paciente.sexo === "F" ? "Femenino" : d.paciente.sexo === "M" ? "Masculino" : "Paciente";
  const edad = d.paciente.edad !== null ? ` de ${d.paciente.edad} años` : "";
  const ingreso = d.estancia.fechaIngreso
    ? ` que ingresa el ${fechaCorta(d.estancia.fechaIngreso)}`
    : "";
  const dx = diagnosticoImpreso(d.estancia);
  return [
    `${sexo}${edad}${ingreso}${dx ? ` con ${dx.charAt(0).toLowerCase()}${dx.slice(1)}` : ""}.`,
    antecedentes(d),
    labsEnTexto(d),
    cirugiaEnTexto(d),
    especialidad ? `Se solicita valoración y manejo por ${especialidad}.` : null,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Borrador del motivo del 4-30-200 (§3.3). */
export function borradorMotivo(d: DatosFormato, para: string, tipo?: TipoPendiente | null): string {
  const pide =
    tipo === "vpo"
      ? "Se solicita valoración preoperatoria y riesgo quirúrgico."
      : tipo === "vpa"
        ? "Se solicita valoración preanestésica."
        : tipo === "ecg"
          ? "Se solicita electrocardiograma."
          : `Se solicita valoración por ${para.split(" · ")[0]}.`;
  return [cirugiaEnTexto(d), antecedentes(d), labsEnTexto(d), pide].filter(Boolean).join(" ");
}

/** «Rx AP y lateral de rodilla derecha.» desde la región del diagnóstico y el lado. */
export function borradorRayos(
  d: DatosFormato,
  proyecciones: readonly string[],
  tipo?: TipoPendiente | null,
): string {
  const region = d.estancia.region ? REGION[d.estancia.region] : null;
  const lado = d.estancia.lado && LADO[d.estancia.lado] ? LADO[d.estancia.lado] : null;
  const p = proyecciones.length
    ? proyecciones.length > 1
      ? `${proyecciones.slice(0, -1).join(", ")} y ${proyecciones.at(-1)!.toLowerCase()}`
      : proyecciones[0]
    : "AP y lateral";
  if (tipo === "rx_torax") return "Telerradiografía de tórax PA. Protocolo prequirúrgico.";
  const que = region
    ? `Rx ${p} de ${region}${lado ? ` ${concordar(region, lado)}` : ""}.`
    : `Rx ${p}.`;
  const para =
    tipo === "rx_control"
      ? " Control posquirúrgico."
      : tipo === "rx_lesion"
        ? " Radiografía de la lesión."
        : "";
  return `${que}${para}`;
}

/** «rodilla derecha», «fémur derecho»: concuerda el lado con la región. */
function concordar(region: string, lado: string): string {
  if (lado === "bilateral") return lado;
  const femenina =
    /(a|muñeca|mano|columna|pelvis|cadera|rodilla|tibia)$/.test(region) && region !== "pie";
  return femenina ? lado.replace(/o$/, "a") : lado;
}

// ── Lo que llega marcado ───────────────────────────────────────────────────────
export interface CatalogosFormato {
  laboratorio: string[];
  prequirurgicos: string[];
  riesgos: string;
  beneficios: string;
}

export const CATALOGOS_FABRICA: CatalogosFormato = {
  laboratorio: [
    "Biometría hemática",
    "Química sanguínea",
    "Electrolitos séricos",
    "Tiempos de coagulación",
    "Grupo y Rh",
    "Examen general de orina",
    "Pruebas de función hepática",
    "Perfil tiroideo / TSH",
    "Proteína C reactiva",
    "Velocidad de sedimentación",
    "Hemoglobina glucosilada",
    "Pruebas cruzadas",
  ],
  prequirurgicos: [
    "Biometría hemática",
    "Química sanguínea",
    "Tiempos de coagulación",
    "Grupo y Rh",
  ],
  riesgos:
    "Infección, sangrado, trombosis, lesión neurovascular, lesión nerviosa por isquemia, fístula, dehiscencia de la herida, anafilaxia, rechazo o reacción al material, lesión renal por sangrado, inestabilidad del material, fractura, rechazo al material de sutura, dolor posquirúrgico, limitación de la movilidad, metalosis, lesión vascular, shock, sepsis, infarto, coma y muerte.",
  beneficios: "Limitación del daño.",
};

export function normalizarCatalogos(
  crudo: unknown,
): CatalogosFormato & { editable: boolean; deFabrica: boolean } {
  const c = objeto(crudo);
  const lab = listaTextos(c.laboratorio, 60, 24);
  return {
    laboratorio: lab.length ? lab : CATALOGOS_FABRICA.laboratorio,
    prequirurgicos: Array.isArray(c.prequirurgicos)
      ? listaTextos(c.prequirurgicos, 60, 24)
      : CATALOGOS_FABRICA.prequirurgicos,
    riesgos: textoLimpio(c.riesgos, 1500, true) ?? CATALOGOS_FABRICA.riesgos,
    beneficios: textoLimpio(c.beneficios, 600, true) ?? CATALOGOS_FABRICA.beneficios,
    editable: c.editable === true,
    deFabrica: c.de_fabrica !== false,
  };
}

/** Busca en el catálogo el estudio cuyo nombre empieza con alguna de las palabras dadas. */
/** En qué renglón del catálogo de la 4-30-200 cae cada estudio con botón (0962). */
const ESTUDIO_EN_CATALOGO: Record<FijoBateria, string | null> = {
  hb: "biometria",
  plaquetas: "biometria",
  glucosa: "quimica",
  creatinina: "quimica",
  tp: "coagulacion",
  inr: "coagulacion",
  ttpa: "coagulacion",
  tsh: "tsh",
  pcr: "proteina c",
  procalcitonina: null,
};

function delCatalogo(catalogo: readonly string[], ...buscar: string[]): string[] {
  const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return catalogo.filter((x) => buscar.some((b) => norm(x).includes(norm(b))));
}

export interface PendienteDeFormato {
  id: string;
  tipo: TipoPendiente;
  descripcion?: string | null;
  /**
   * La 4-30-200 que Argus ya redacta (entrega 3): para quién (el dueño de la VPO, Electrodiagnóstico
   * para el eco) y el motivo (la revaloración con lo que se cumplió). El residente solo la revisa.
   */
  para?: string | null;
  motivo?: string | null;
  /**
   * Lo propio del pendiente (u2): el servicio y el ámbito de la interconsulta, si se escribió a
   * mano con su categoría (su texto va en el campo que corresponde) y los paquetes de donadores.
   */
  datos?: Record<string, unknown> | null;
}

/**
 * Lo que la hoja de captura trae marcado de entrada (§5 del análisis): según el pendiente que la
 * originó, el catálogo del servicio y lo que ya está en la ficha. Pocos toques: en el caso común,
 * «Hecho» → «Imprimir».
 */
export function contenidoInicial<F extends Formato>(
  formato: F,
  datos: DatosFormato,
  catalogos: CatalogosFormato,
  pendiente?: PendienteDeFormato | null,
): ContenidoPorFormato[F] {
  const tipo = pendiente?.tipo ?? null;
  const dxEstancia = diagnosticoImpreso(datos.estancia);
  const escrito = esEscrito(pendiente?.datos);
  const inter = interconsultaDe(pendiente?.datos);
  switch (formato) {
    case "estudios": {
      const esRx = tipo === "rx_lesion" || tipo === "rx_torax" || tipo === "rx_control";
      if (esRx) {
        const regiones: RegionRx[] =
          tipo === "rx_torax"
            ? ["torax"]
            : datos.estancia.region === "columna"
              ? ["columna"]
              : ["huesos"];
        const proyecciones: Proyeccion[] = tipo === "rx_torax" ? [] : ["AP", "Lateral"];
        // Lo que se escribió al pedirlo (u2: «Estudio de imagen» escrito, o lo del valorador) va
        // primero en los datos clínicos.
        const pedido = tipo === "rx_control" ? textoLimpio(pendiente?.descripcion, 140) : undefined;
        return {
          rayos: {
            regiones,
            proyecciones,
            datos_clinicos: textoLimpio(
              [
                pedido ? `${pedido.replace(/\.$/, "")}.` : null,
                borradorRayos(datos, proyecciones, tipo),
              ]
                .filter(Boolean)
                .join(" "),
              LIMITE.datosClinicos,
            ),
          },
        } as ContenidoPorFormato[F];
      }
      let estudios: string[] = [];
      const desc = pendiente?.descripcion ?? "";
      // «Laboratorio» con estudios marcados (0962): cada uno en su renglón del catálogo; lo que no
      // tiene renglón y el estudio escrito, en «Otros».
      const marcados =
        tipo === "lab_especial" ? estudiosDePendiente({ tipo, datos: pendiente?.datos }) : null;
      // Lo que salió del texto se pide con sus palabras («Química sanguínea»), como siempre.
      if (marcados && !marcados.delTexto) {
        const sueltos: string[] = [];
        for (const k of marcados.estudios) {
          const b = ESTUDIO_EN_CATALOGO[k];
          const hallados = b ? delCatalogo(catalogos.laboratorio, b) : [];
          if (hallados.length) estudios.push(...hallados.filter((x) => !estudios.includes(x)));
          else sueltos.push(ETIQUETA_ESTUDIO[k]);
        }
        const otros = [...sueltos, ...(marcados.raro ? [marcados.raro] : [])].join(", ");
        return sinIndefinidos({
          laboratorio: sinIndefinidos({
            estudios,
            otros: otros ? textoLimpio(otros, LIMITE.otrosLab) : undefined,
            prioridad: "ordinaria" as Prioridad2,
          }),
        }) as ContenidoPorFormato[F];
      }
      if (tipo === "hb_posquirurgica") {
        // Lo que se pidió al ingresar (descripción del pendiente) o, sin nada, la biometría.
        const pedidos = catalogos.laboratorio.filter((x) =>
          desc.toLowerCase().includes(x.toLowerCase().split(" ")[0]),
        );
        estudios = pedidos.length ? pedidos : delCatalogo(catalogos.laboratorio, "biometria");
      } else if (tipo === "tomar_tsh")
        estudios = delCatalogo(catalogos.laboratorio, "tsh", "tiroid");
      else if (tipo === "labs_prequirurgicos" || tipo === "actualizar_labs")
        estudios = catalogos.prequirurgicos.filter((x) => catalogos.laboratorio.includes(x));
      else if (tipo === "lab_especial" && escrito) estudios = [];
      else if (tipo === "lab_especial")
        estudios = delCatalogo(catalogos.laboratorio, ...(desc ? [desc.split(/[,·]/)[0]] : []));
      else estudios = delCatalogo(catalogos.laboratorio, "biometria");
      // Escrito a mano (u2: «Solicitar PCR de tuberculosis»): el texto tal cual, en «Otros».
      const otros =
        tipo === "lab_especial" && desc && (escrito || !estudios.length)
          ? textoLimpio(desc, LIMITE.otrosLab)
          : undefined;
      return sinIndefinidos({
        laboratorio: sinIndefinidos({
          estudios,
          otros,
          prioridad: (tipo === "hb_posquirurgica" ? "urgente" : "ordinaria") as Prioridad2,
        }),
      }) as ContenidoPorFormato[F];
    }
    case "servicios": {
      const para =
        tipo === "vpo"
          ? SERVICIOS_FRECUENTES[0]
          : tipo === "vpa"
            ? SERVICIOS_FRECUENTES[1]
            : tipo === "ecg"
              ? "Cardiología · electrocardiograma"
              : // La interconsulta con su servicio (u2); si no, su texto.
                (textoLimpio(inter?.servicio, 120) ??
                textoLimpio(pendiente?.descripcion, 120) ??
                SERVICIOS_FRECUENTES[0]);
      const paraDelHilo = textoLimpio(pendiente?.para, 120);
      const motivoDelHilo = textoLimpio(pendiente?.motivo, 900);
      // Escrito a mano (u2): lo que se escribió es lo que se pide.
      const escritoEnMotivo = escrito ? textoLimpio(pendiente?.descripcion, 300) : undefined;
      return {
        para: paraDelHilo ?? para,
        motivo: motivoDelHilo
          ? [cirugiaEnTexto(datos), antecedentes(datos), motivoDelHilo].filter(Boolean).join(" ")
          : escritoEnMotivo
            ? [
                cirugiaEnTexto(datos),
                antecedentes(datos),
                labsEnTexto(datos),
                `${escritoEnMotivo.replace(/\.$/, "")}.`,
              ]
                .filter(Boolean)
                .join(" ")
            : borradorMotivo(datos, paraDelHilo ?? para, tipo),
        diagnostico: dxEstancia || undefined,
      } as ContenidoPorFormato[F];
    }
    case "referencia": {
      // El diagnóstico de envío es fijo (camposFijos). Interconsulta fuera de la unidad (u2): su
      // servicio es la especialidad. Envío a otra unidad:
      // lo que se pidió (del valorador o escrito a mano).
      const especialidad =
        textoLimpio(inter?.servicio, 120) ??
        (tipo === "otra_unidad" && !escrito ? textoLimpio(pendiente?.descripcion, 120) : undefined);
      const escritoEnResumen = escrito ? textoLimpio(pendiente?.descripcion, 300) : undefined;
      return sinIndefinidos({
        prioridad: "ordinario" as const,
        especialidad,
        unidad_destino: datos.estancia.envioDestino ?? undefined,
        diagnostico: dxEstancia || undefined,
        resumen: textoLimpio(
          [
            borradorResumen(datos, especialidad),
            escritoEnResumen ? `${escritoEnResumen.replace(/\.$/, "")}.` : null,
          ]
            .filter(Boolean)
            .join(" "),
          LIMITE.resumen,
          true,
        ),
        motivo: 6,
      }) as ContenidoPorFormato[F];
    }
    case "hoja_quirurgica": {
      const c = datos.cirugia;
      const prioridad = c?.prioridad ?? null;
      return sinIndefinidos({
        prioridad:
          prioridad === null
            ? undefined
            : prioridad >= 3
              ? "alta"
              : prioridad >= 2
                ? "media"
                : "baja",
        tipo: c ? (c.origen === "urgencia" ? "urgencia" : "electiva") : undefined,
        anestesia: "regional" as const,
        sangre_quirofano_ml: 0,
        sangre_reserva_ml: 300,
        fecha_solicitada: c?.fecha ?? undefined,
        tiempo_estimado: c?.duracionMin ? duracion(c.duracionMin) : undefined,
        diagnostico: diagnosticoCirugia(datos) || undefined,
        operacion: c?.procedimiento ?? undefined,
      }) as ContenidoPorFormato[F];
    }
    case "consentimiento":
      return sinIndefinidos({
        tipo: datos.cirugia
          ? datos.cirugia.origen === "urgencia"
            ? "urgencia"
            : "electiva"
          : undefined,
        // Fijos del paciente (camposFijos): el diagnóstico y, con cirugía, el procedimiento.
        diagnostico: diagnosticoCirugia(datos) || undefined,
        procedimiento: procedimientoImpreso(datos) || undefined,
        riesgos: catalogos.riesgos,
        beneficios: catalogos.beneficios,
      }) as ContenidoPorFormato[F];
    case "material":
      return sinIndefinidos<ContenidoMaterial>({
        // Lo escrito en el pendiente nunca se convierte en pieza (Ángel, 23 dic).
        material: [],
        alternativo: [],
        fecha_cirugia: datos.cirugia?.fecha ?? undefined,
        diagnostico: diagnosticoCirugia(datos) || undefined,
      }) as unknown as ContenidoPorFormato[F];
    case "transfusion": {
      // Donadores (u2): la «Solicitud de donación» para el familiar, con los paquetes pedidos y,
      // si el expediente no lo trae, el tipo de sangre que se dijo al pedirlos.
      if (tipo === "donadores") {
        const d = donacionDe(pendiente?.datos);
        return sinIndefinidos<ContenidoTransfusion>({
          producto: "concentrado",
          prioridad: "ordinaria",
          paquetes: d?.paquetes ?? 2,
          fecha_operacion: datos.cirugia?.fecha ?? undefined,
          diagnostico: dxEstancia || undefined,
          donacion: true,
          // n1 (Ángel, 6-dic): arranca en «No» como la de transfundir; antes salía en blanco.
          transfusiones_previas: "no",
          tipo_sangre: datos.paciente.tipoSangre ? undefined : (d?.tipoSangre ?? undefined),
        }) as unknown as ContenidoPorFormato[F];
      }
      return sinIndefinidos({
        producto: "concentrado" as const,
        prioridad: (tipo === "transfundir" ? "urgente" : "ordinaria") as Prioridad2,
        paquetes: 2,
        inmediata_ml: 300,
        reserva_ml: 300,
        transfusiones_previas: "no" as const,
        fecha_operacion: datos.cirugia?.fecha ?? undefined,
        diagnostico: dxEstancia || undefined,
      }) as ContenidoPorFormato[F];
    }
  }
  throw new ErrorContenido("Formato desconocido.");
}

export function duracion(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}

/** Qué se pidió, en una línea (lista de la ficha, historial). */
export function resumenContenido(formato: Formato, c: unknown): string {
  const o = objeto(c);
  switch (formato) {
    case "estudios": {
      const l = objeto(o.laboratorio);
      const r = objeto(o.rayos);
      const lab = Array.isArray(l.estudios) ? (l.estudios as string[]).join(", ") : "";
      const rx = Array.isArray(r.regiones)
        ? (r.regiones as string[])
            .map((k) => REGIONES_RX.find((x) => x.clave === k)?.etiqueta)
            .filter(Boolean)
            .join(", ")
        : "";
      return [lab && `Laboratorio: ${lab}`, rx && `Rayos X: ${rx}`].filter(Boolean).join(" · ");
    }
    case "servicios":
      return typeof o.para === "string" ? `Para ${o.para}` : "";
    case "referencia":
      return typeof o.especialidad === "string"
        ? `Envío a ${o.especialidad}`
        : "Envío a otra unidad";
    case "material":
      return Array.isArray(o.material) ? `${o.material.length} renglones de material` : "";
    case "transfusion": {
      if (o.donacion === true)
        return ["Donación", typeof o.paquetes === "number" ? `${o.paquetes} PG` : "", o.tipo_sangre]
          .filter((x) => typeof x === "string" && x)
          .join(" · ");
      const p = PRODUCTOS_SANGRE.find((x) => x.clave === o.producto)?.etiqueta ?? "";
      return [p, typeof o.paquetes === "number" ? `${o.paquetes} PG` : ""]
        .filter(Boolean)
        .join(" · ");
    }
    default:
      return "";
  }
}

/** Folio impreso: seis cifras («000128»). */
export function folioImpreso(folio: number | null | undefined): string {
  return folio && folio > 0 ? String(folio).padStart(6, "0") : "";
}

/** Cuántas solicitudes caben en un solo PDF de «Imprimir todas»; con más, salen por tandas. */
export const MAX_SOLICITUDES_JUNTAS = 40;

/** Las solicitudes repartidas en tandas, en su orden: ninguna se queda fuera. */
export function tandasDeSolicitudes<T>(todas: readonly T[], max = MAX_SOLICITUDES_JUNTAS): T[][] {
  const tandas: T[][] = [];
  for (let i = 0; i < todas.length; i += max) tandas.push(todas.slice(i, i + max));
  return tandas;
}
