/**
 * Incapacidad, en Atención a pacientes (docs/especificacion/atencion-a-pacientes.md §3.4 y §4): las cuatro opciones, lo que lee
 * el paciente en cada una y lo que dice la hoja para su médico. Puro. Lo de cada opción lo cambia el jefe en Textos; lo de la
 * hoja es fijo.
 */
import type { NombresDeDatos } from "@/lib/acceso/guardado-datos";
import { afiliacionLegible, lista, objeto, siHay, type TrazoQR } from "./atencion";
import { MESES } from "./historial-censos";

export const OPCIONES = ["pago", "error", "dias", "st2"] as const;
export type Opcion = (typeof OPCIONES)[number];
export type TipoDeComprobante = Exclude<Opcion, "pago">;
export const esOpcion = (x: unknown): x is Opcion => OPCIONES.includes(x as Opcion);

/** Lo que el jefe puede cambiar de una opción. `lleva` y, en «pago», `mas`: uno por renglón. */
export interface TextoDeOpcion {
  donde: string;
  mas: string;
  lleva: string;
  /** Solo «st2». */
  obligatorio?: string;
}
export type Textos = Record<Opcion, TextoDeOpcion>;
/** Lo guardado: la opción que falta, o null, es la de fábrica. */
export type TextosGuardados = Partial<Record<Opcion, TextoDeOpcion | null>>;

const CON_SU_MEDICO = "Su médico tratante, en los días y el horario de su consulta";

export const LO_FIJO: Record<
  Opcion,
  {
    titulo: string;
    detalle?: string;
    icono: "documento" | "lapiz" | "calendario" | "estetoscopio";
    color: "turquesa" | "naranja" | "azul" | "verde";
  }
> = {
  pago: { titulo: "No me han pagado mi incapacidad", icono: "documento", color: "turquesa" },
  error: { titulo: "Mi incapacidad tiene un error", icono: "lapiz", color: "naranja" },
  dias: { titulo: "Me hacen falta días de incapacidad", icono: "calendario", color: "azul" },
  st2: {
    titulo: "No me dieron mi formato ST-2",
    detalle: "De alta por riesgo de trabajo",
    icono: "estetoscopio",
    color: "verde",
  },
};

export const TEXTOS_DE_FABRICA: Textos = {
  pago: {
    donde: "Ventanilla de Prestaciones Económicas",
    mas: [
      "Lamentamos la demora con su pago.",
      "El pago de su incapacidad no se tramita en este servicio ni con su médico tratante: lo revisa el área de Prestaciones Económicas.",
      "Acuda a la ventanilla de Prestaciones Económicas de su clínica familiar o de esta unidad y explique que su incapacidad no ha sido pagada; ahí le dirán en qué va su pago y qué sigue.",
      "Si no sabe dónde está la ventanilla o necesita más detalles, acuda al módulo de TAOD de este hospital, donde le orientarán.",
    ].join("\n"),
    lleva: "",
  },
  error: {
    donde: CON_SU_MEDICO,
    mas: "Dígale qué está mal y cómo debe decir. Pregunte los días a la asistente médica.",
    lleva:
      "Copia o foto de la incapacidad con el error\nLa razón social de su empresa\nSu comprobante impreso",
  },
  dias: {
    donde: CON_SU_MEDICO,
    mas: "Pregunte los días a la asistente médica.",
    lleva:
      "Sus últimas 3 incapacidades, en foto o copia\nLa razón social de su empresa\nSu comprobante impreso",
  },
  st2: {
    donde: CON_SU_MEDICO,
    mas: "Pregunte los días a la asistente médica.",
    lleva: "Su comprobante impreso",
    obligatorio: "Copia de su ST-7, ya calificada por Salud en el Trabajo",
  },
};

export const renglones = (texto: string) =>
  texto
    .split("\n")
    .map((r) => r.trim())
    .filter(Boolean);

function leerTexto(datos: unknown, opcion: Opcion): TextoDeOpcion | null {
  if (!datos) return null;
  const o = objeto(datos);
  return {
    donde: String(o.donde),
    mas: siHay(o.mas) ?? "",
    lleva: siHay(o.lleva) ?? "",
    ...(opcion === "st2" ? { obligatorio: siHay(o.obligatorio) ?? "" } : {}),
  };
}

/** Lo que cambió el jefe; cada opción que falta, null. */
export function leerTextosGuardados(datos: unknown): Record<Opcion, TextoDeOpcion | null> {
  const o = objeto(datos);
  return {
    pago: leerTexto(o.pago, "pago"),
    error: leerTexto(o.error, "error"),
    dias: leerTexto(o.dias, "dias"),
    st2: leerTexto(o.st2, "st2"),
  };
}

export function conLosDeFabrica(guardados: TextosGuardados): Textos {
  const de = (o: Opcion) => guardados[o] ?? TEXTOS_DE_FABRICA[o];
  return { pago: de("pago"), error: de("error"), dias: de("dias"), st2: de("st2") };
}

export const LARGO_DONDE = 100;
export const LARGO_LLEVA = 300;
export const LARGO_OBLIGATORIO = 80;
export const largoDeMas = (o: Opcion) => (o === "pago" ? 900 : 160);

/** Lo escrito, sin espacios ni renglones de más. */
export const limpiarTexto = (o: Opcion, t: TextoDeOpcion): TextoDeOpcion => ({
  donde: t.donde.trim(),
  mas: renglones(t.mas).join("\n"),
  lleva: renglones(t.lleva).join("\n"),
  ...(o === "st2" ? { obligatorio: (t.obligatorio ?? "").trim() } : {}),
});

/** Lo primero que falta en un texto ya limpio; null, se puede guardar. */
export function errorDeTexto(o: Opcion, t: TextoDeOpcion): string | null {
  if (t.donde.length < 3) return "Escribe a dónde ir.";
  if (o === "st2" && (t.obligatorio ?? "").length < 3) return "Escribe lo que es obligatorio.";
  return null;
}

/** «Su médico tratante… · lleva 3 cosas». */
export function resumenDeTexto(t: TextoDeOpcion): string {
  const n = renglones(t.lleva).length + (t.obligatorio ? 1 : 0);
  return n ? `${t.donde} · lleva ${n} ${n === 1 ? "cosa" : "cosas"}` : t.donde;
}

export const NOMBRES_DE_TEXTOS: NombresDeDatos = Object.fromEntries(
  OPCIONES.map((o) => [o, { nombre: LO_FIJO[o].titulo, cambio: "El texto ya cambió" }]),
);
export const escribirTexto = (opcion: string, valor: unknown) => {
  const o = opcion as Opcion;
  const t = leerTexto(valor, o) ?? TEXTOS_DE_FABRICA[o];
  return [t.donde, t.mas, t.obligatorio, t.lleva].filter(Boolean).join("\n");
};

// ── El comprobante ────────────────────────────────────────────────────────────

export interface DatosDelComprobante {
  /** Id de uno de los médicos del servicio. */
  medico: string;
  /** «error»: qué está mal y cómo debe decir. */
  detalle: string;
  empresa: string;
  de: string;
  a: string;
}
export const COMPROBANTE_VACIO: DatosDelComprobante = {
  medico: "",
  detalle: "",
  empresa: "",
  de: "",
  a: "",
};
export const LARGO_DETALLE = 240;
export const LARGO_EMPRESA = 120;

/** El que ya hizo, para verlo o corregirlo. */
export interface Comprobante extends DatosDelComprobante {
  tipo: TipoDeComprobante;
  /** La dirección que lo abre sin entrar. */
  token: string;
}

export const esFecha = (x: string) => /^\d{4}-\d{2}-\d{2}$/.test(x) && !isNaN(Date.parse(x));

/** Lo primero que falta, en palabras de quien lo escribe; null, está completo. */
export function errorDelComprobante(
  tipo: TipoDeComprobante,
  d: DatosDelComprobante,
): { campo: keyof DatosDelComprobante; texto: string } | null {
  if (!d.medico) return { campo: "medico", texto: "Elija a su médico." };
  if (tipo === "dias") {
    if (!esFecha(d.de)) return { campo: "de", texto: "Ponga el primer día." };
    if (!esFecha(d.a)) return { campo: "a", texto: "Ponga el último día." };
    if (d.a < d.de) return { campo: "a", texto: "El último día no puede ser antes del primero." };
  }
  if (tipo === "error" && d.detalle.trim().length < 3)
    return { campo: "detalle", texto: "Escriba qué está mal y cómo debe decir." };
  if (tipo !== "st2" && d.empresa.trim().length < 2)
    return { campo: "empresa", texto: "Escriba la razón social de su empresa." };
  return null;
}

/** Sus comprobantes vigentes. `direccion` arma la de cada uno; sin ella (se hizo con una clave que ya no está), no sale. */
export function leerComprobantes(
  datos: unknown,
  direccion: (id: string, version: number) => string | null,
): Comprobante[] {
  return lista(datos).flatMap((c) => {
    const token = direccion(String(c.id), Number(c.version_clave));
    if (!token) return [];
    return {
      tipo: c.tipo as TipoDeComprobante,
      token,
      medico: String(c.medico),
      detalle: siHay(c.detalle) ?? "",
      empresa: siHay(c.empresa) ?? "",
      de: siHay(c.de) ?? "",
      a: siHay(c.a) ?? "",
    };
  });
}

// ── La hoja ───────────────────────────────────────────────────────────────────

/** Los textos de la hoja son fijos (aprobados el 27-dic). */
export const DE_LA_HOJA: Record<
  TipoDeComprobante,
  { titulo: string; refiere: string; presenta: string; nota: string; boton: string }
> = {
  error: {
    titulo: "Solicitud de corrección de incapacidad",
    refiere: "su incapacidad tiene un error",
    presenta: "Copia o foto de la incapacidad con el error",
    nota: "La corrección está sujeta a la disponibilidad de su médico tratante, quien le indicará cuándo acudir para realizarla.",
    boton: "Mi comprobante: error",
  },
  dias: {
    titulo: "Solicitud de días de incapacidad",
    refiere: "le faltan días de incapacidad",
    presenta: "Sus últimas 3 incapacidades, en foto o copia",
    nota: "La revisión de sus días está sujeta a la disponibilidad de su médico tratante, quien le indicará cuándo acudir.",
    boton: "Mi comprobante: días",
  },
  st2: {
    titulo: "Solicitud de formato ST-2",
    refiere: "no recibió su formato ST-2",
    presenta: "Copia de la ST-7, ya calificada por Salud en el Trabajo",
    nota: "La entrega de su formato está sujeta a la disponibilidad de su médico tratante, quien le indicará cuándo acudir.",
    boton: "Mi comprobante: ST-2",
  },
};

/** La solicitud de cambio de médico tratante, también de texto fijo. */
export const TITULO_CAMBIO = "Solicitud de cambio de médico tratante";
/** «2026-118-K7QX»: lo último es al azar, y es lo que se le pide para volver a verla. Su solicitud pasa por otras manos: va sin eso. */
export const folioDeQueja = (q: { anio?: unknown; numero?: unknown; clave?: unknown }) =>
  [q.anio, q.numero, q.clave].filter((x) => x != null).join("-");

/** Todo lo que sale en la hoja: en el teléfono, al abrir su código, impresa y en PDF. Es la lista completa. */
export interface Hoja {
  /** «INSTITUCIÓN · OTRA». */
  institucion: string;
  hospital: string;
  servicio: string;
  /** Si los hay en Configuración: el del hospital y el del servicio. */
  logos: { principal: boolean; secundario: boolean };
  titulo: string;
  folio: string;
  fecha: string;
  medico: string;
  paciente: string;
  afiliacion: string;
  /** Lo del comprobante; o, si pide cambiar de médico, por qué. */
  cuerpo:
    | { refiere: string; datos: { rotulo: string; valor: string }[]; nota: string }
    | { motivo: string };
  vence: string;
  qr: TrazoQR;
}
export type LaHoja = { estado: "no_disponible" | "espera" } | { estado: "abierta"; hoja: Hoja };

/** «28 de diciembre de 2026». */
export function enLetra(fecha: string): string {
  const [a, m, d] = fecha.split("-").map(Number);
  return `${d} de ${MESES[m - 1].toLowerCase()} de ${a}`;
}
export const folioDeComprobante = (anio: number, numero: number) =>
  `INC-${anio}-${String(numero).padStart(3, "0")}`;

function delComprobante(tipo: TipoDeComprobante, d: Record<string, unknown>) {
  const fijo = DE_LA_HOJA[tipo];
  const [de, a] = [siHay(d.de), siHay(d.a)];
  return {
    refiere: fijo.refiere,
    datos: [
      { rotulo: "Corrección que solicita", valor: siHay(d.detalle) },
      {
        rotulo: "Días sin cobertura que refiere",
        valor:
          de && a ? (de === a ? `El ${enLetra(de)}` : `Del ${enLetra(de)} al ${enLetra(a)}`) : null,
      },
      { rotulo: "Razón social de su empresa", valor: siHay(d.empresa) },
      { rotulo: tipo === "st2" ? "Presenta, obligatorio" : "Presenta", valor: fijo.presenta },
    ].flatMap(({ rotulo, valor }) => (valor ? { rotulo, valor } : [])),
    nota: fijo.nota,
  };
}

/** Lo que contesta app.atencion_documento, ya con sus palabras. */
export function armarHoja(datos: unknown, qr: TrazoQR): LaHoja {
  const o = objeto(datos);
  if (o.estado !== "abierta") return { estado: o.estado === "espera" ? "espera" : "no_disponible" };
  const [d, i] = [objeto(o.documento), objeto(o.identidad)];
  const tipo = d.tipo as TipoDeComprobante | "cambio";
  const [anio, numero] = [Number(d.anio), Number(d.numero)];
  return {
    estado: "abierta",
    hoja: {
      institucion: (Array.isArray(i.instituciones) ? i.instituciones : []).join(" · "),
      hospital: String(i.unidad),
      servicio: String(i.servicio),
      logos: { principal: !!siHay(i.logo), secundario: !!siHay(i.logo_secundario) },
      titulo: tipo === "cambio" ? TITULO_CAMBIO : DE_LA_HOJA[tipo].titulo,
      folio: tipo === "cambio" ? folioDeQueja(d) : folioDeComprobante(anio, numero),
      fecha: enLetra(String(d.fecha)),
      medico: String(d.medico),
      paciente: String(d.paciente),
      afiliacion: afiliacionLegible(String(d.nss), d.agregado),
      cuerpo: tipo === "cambio" ? { motivo: String(d.detalle) } : delComprobante(tipo, d),
      vence: enLetra(String(d.vence)),
      qr,
    },
  };
}
