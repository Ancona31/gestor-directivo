/**
 * Membrete institucional del censo impreso (especificación del censo,
 * "Dirección del censo impreso"). Los formatos de hospital llevan arriba
 * logos y leyendas que los directivos cambian; aquí todo es opcional y
 * editable. El de fábrica es neutro: sin logos ni nombres institucionales.
 */

export interface ImagenMembrete {
  /** Data URI (PNG/JPG) o URL pública. */
  src: string;
  /** Alto en puntos (el ancho se ajusta a la proporción). Por omisión, 22. */
  alto?: number;
  /** Ancho máximo en puntos. Por omisión, 110. */
  anchoMaximo?: number;
}

/** Campos rotulados del bloque de datos, en el orden en que se imprimen. */
export type CampoMembreteCenso =
  | "organo"
  | "unidad"
  | "servicio"
  | "fecha"
  | "generado"
  | "guardia"
  | "responsable"
  | "pacientes"
  | "camas"
  | "camaAjena"
  | "enEspera"
  | "graves"
  | "ingresos"
  | "egresos"
  | "porEgresar"
  | "estanciaProlongada"
  | "cirugias";

export interface MembreteCenso {
  /** Una o dos imágenes (logos), a la izquierda y a la derecha. */
  imagenIzquierda?: ImagenMembrete | null;
  imagenDerecha?: ImagenMembrete | null;
  /** Hasta 3 líneas centradas: institución / delegación u órgano / unidad. */
  titulos?: string[];
  /**
   * Color de la banda: etiquetas del bloque de datos y encabezado de columnas
   * (texto claro sobre él). Hexadecimal #RRGGBB.
   */
  colorBanda?: string;
  /** Delegación u órgano de operación administrativa. */
  organo?: string | null;
  /** Unidad médica. */
  unidad?: string | null;
  servicio?: string | null;
  /** Directivo o jefe responsable. */
  responsable?: string | null;
  /** Qué campos salen y en qué orden. Por omisión, CAMPOS_MEMBRETE_CENSO. */
  campos?: CampoMembreteCenso[];
  /** Rótulos propios por campo (si el formato de la unidad usa otros). */
  etiquetas?: Partial<Record<CampoMembreteCenso, string>>;
}

export const CAMPOS_MEMBRETE_CENSO: CampoMembreteCenso[] = [
  "unidad",
  "servicio",
  "fecha",
  "generado",
  "guardia",
  "responsable",
  "pacientes",
  "camas",
  "camaAjena",
  "enEspera",
  "graves",
  "ingresos",
  "egresos",
  "porEgresar",
  "estanciaProlongada",
  "cirugias",
];

export const ETIQUETAS_MEMBRETE_CENSO: Record<CampoMembreteCenso, string> = {
  organo: "Órgano",
  unidad: "Unidad médica",
  servicio: "Servicio",
  fecha: "Bitácora",
  generado: "Generado",
  guardia: "Guardia de hoy",
  responsable: "Directivo responsable",
  pacientes: "Pacientes",
  camas: "Ocupación",
  camaAjena: "En cama de otro servicio",
  enEspera: "En espera de cama",
  graves: "Graves",
  ingresos: "Ingresos",
  egresos: "Egresos",
  porEgresar: "Por egresar",
  estanciaProlongada: "Estancia > 7 días",
  cirugias: "Cirugías",
};

/** Neutro: sin imágenes ni nombres institucionales. */
export const MEMBRETE_CENSO_FABRICA: MembreteCenso = {
  imagenIzquierda: null,
  imagenDerecha: null,
  titulos: ["Censo del servicio"],
  colorBanda: "#2E3B4E",
  organo: null,
  unidad: null,
  servicio: null,
  responsable: null,
  campos: CAMPOS_MEMBRETE_CENSO,
};
