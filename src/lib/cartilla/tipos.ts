/**
 * Lector de cartilla (embudo de ingreso, especificación del censo §3.1; layout en
 * docs/referencias/cartilla-layout.md). De una foto se sacan SOLO nombre, NSS y agregado.
 * CURP, edad y fecha de nacimiento se transcriben únicamente para comprobar la lectura: no
 * salen de `procesarLectura` ni se guardan. El usuario siempre revisa y confirma.
 */

/** Lo que pasó con un renglón al transcribirlo (lo dice el proveedor, no lo adivinamos). */
export type EstadoTranscripcion = "legible" | "parcial" | "ilegible";

/** Qué estorba la lectura de un renglón. */
export type Obstruccion =
  "ninguna" | "sello" | "firma" | "grapa" | "borroso" | "reflejo" | "recorte" | "otra";

export const ESTADOS_TRANSCRIPCION: readonly EstadoTranscripcion[] = [
  "legible",
  "parcial",
  "ilegible",
];
export const OBSTRUCCIONES: readonly Obstruccion[] = [
  "ninguna",
  "sello",
  "firma",
  "grapa",
  "borroso",
  "reflejo",
  "recorte",
  "otra",
];

/**
 * Transcripción literal de un renglón de la cartilla. `texto` es lo que se ve, tal cual; cada
 * carácter dudoso va como "?" (el proveedor no corrige ni completa). null = no se ve nada.
 */
export interface RenglonLeido {
  texto: string | null;
  estado: EstadoTranscripcion;
  obstruccion: Obstruccion;
}

/** Nombres de los renglones que transcribe el proveedor. */
export const RENGLONES = [
  "nss",
  "agregado",
  "apellidos",
  "nombres",
  "curp",
  "edad",
  "nacimiento_dia",
  "nacimiento_mes",
  "nacimiento_anio",
] as const;
export type NombreRenglon = (typeof RENGLONES)[number];

export type CalidadFoto = "buena" | "regular" | "mala";
export const CALIDADES_FOTO: readonly CalidadFoto[] = ["buena", "regular", "mala"];

/**
 * Salida cruda del proveedor (Gemini o el falso), ya validada contra el esquema. Contiene
 * datos de comprobación (CURP, edad, nacimiento): vive solo en memoria del servidor.
 */
export interface LecturaCruda {
  /** ¿La foto es una cartilla con el layout esperado? */
  es_cartilla: boolean;
  calidad: CalidadFoto;
  renglones: Record<NombreRenglon, RenglonLeido>;
}

/** Cuánto confiar en un campo leído. */
export type Confianza = "segura" | "dudosa" | "no_leida";

export interface CampoCartilla {
  /**
   * Valor para prellenar el campo editable. Si la lectura fue dudosa puede traer "?" donde
   * un carácter no se distinguió, o venir incompleto; "" si no se leyó. Nunca se completa.
   */
  valor: string;
  confianza: Confianza;
  /** Motivos legibles, del más importante al menos (p. ej. "Un sello tapa el nombre."). */
  motivos: string[];
  /**
   * Si se cambió un carácter parecido (O/0, I/1, S/5, B/8) y una comprobación cruzada lo
   * confirmó sin ambigüedad: qué se hizo ("Corregido con la CURP…"). El campo sigue "segura"
   * pero la pantalla de revisión lo dice. null si no hubo corrección.
   */
  correccion: string | null;
}

/** Resultado de comparar la lectura contra los datos de comprobación. Sin los datos. */
export type ResultadoComprobacion = "coincide" | "no_coincide" | "sin_datos";

export interface ComprobacionesCartilla {
  /** Dígito verificador del NSS (Luhn) contra los 10 dígitos leídos. */
  verificadorNss: ResultadoComprobacion;
  /** Año del agregado contra el año de nacimiento de la CURP. */
  anioConCurp: ResultadoComprobacion;
  /** Año del agregado contra las casillas de la fecha de nacimiento. */
  anioConFechaNacimiento: ResultadoComprobacion;
  /** Sexo del agregado (M/F) contra el de la CURP (H/M). */
  sexoConCurp: ResultadoComprobacion;
  /** Edad impresa contra el año de nacimiento. */
  edadConAnio: ResultadoComprobacion;
  /** Iniciales del nombre contra las cuatro primeras letras de la CURP. */
  nombreConCurp: ResultadoComprobacion;
}

/**
 * Lo único que sale del lector hacia el navegador: los tres campos, con su confianza, avisos
 * generales y el resumen de las comprobaciones (sin los datos con que se hicieron).
 */
export interface ResultadoCartilla {
  nombre: CampoCartilla & {
    /** Renglón de apellidos, ya en el formato de la app. */
    apellidos: string;
    /** Renglón de nombres, ya en el formato de la app. */
    nombres: string;
  };
  /** valor: los 10 dígitos canónicos (o lo leído, si es dudoso). */
  nss: CampoCartilla & {
    /** 11.º dígito tal como se leyó ("" si no se leyó). */
    verificador: string;
  };
  /** valor: 8 caracteres, p. ej. "1M1990OR" (o lo leído, si es dudoso). */
  agregado: CampoCartilla;
  /** Avisos de toda la foto (calidad, no parece cartilla). */
  avisos: string[];
  comprobaciones: ComprobacionesCartilla;
}

/** Datos confirmados por el usuario en "Revisa lo que se leyó". */
export interface DatosConfirmadosCartilla {
  nombre: string;
  /** 10 dígitos canónicos. */
  nss: string;
  agregado: string;
}
