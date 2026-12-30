import type { MembreteCenso } from "../membrete-censo";
import type { TintaImpresion } from "../paleta";
import type { EstiloCenso, TamanoLetraCenso } from "./censo-estilos";

/**
 * Tinta del censo: "color" y "monocromo" (rellenos con significado), o "ahorro": sin ningún
 * fondo (ni banda oscura ni fila resaltada), el significado va en negritas, flechas y la leyenda.
 * Es la del botón «Imprimir» (impresora de piso en blanco y negro).
 */
export type TintaCenso = TintaImpresion | "ahorro";

/**
 * Contrato de datos del censo impreso. Pensado para que lo llene una vista SQL
 * (una fila por estancia activa + contadores + cirugías del día previo) sin
 * lógica en la plantilla más allá de pintar: los cálculos clínicos (días de
 * estancia, estado deducido, médico tratante) llegan ya resueltos.
 *
 * Convenciones:
 * - Fechas de calendario: texto AAAA-MM-DD en hora de Mérida.
 * - `null` = sin dato (se imprime vacío o "—"); nunca se inventa un valor.
 * - Textos libres ya recortados; la plantilla no los trunca.
 */

/**
 * Estado de la estancia (enum `estado_estancia` de 0013_nucleo_clinico.sql) como se ve: más
 * `en_protocolo` («Completar protocolo»: así se ve el estado guardado recién ingresado; ver
 * `estadoVisible` en dominio/censo/reglas.ts). «Recién ingresado» se imprime como marca.
 */
export type EstadoCenso =
  | "recien_ingresado"
  | "en_protocolo"
  | "listo_para_programar"
  | "programado"
  | "en_evolucion"
  | "prealta"
  | "listo_para_alta"
  | "alta_demorada";

/**
 * Cómo se pinta un laboratorio con la configuración del servicio: «alta» y «baja» en alarma (▲ ▼),
 * «alerta» con ↑ sin negritas (la glucosa en amarillo, 0711).
 */
export type NivelLabCenso = "normal" | "alerta" | "alta" | "baja";

/** Un valor de laboratorio con la fecha de la toma. */
export interface MedicionLab {
  valor: number;
  /** AAAA-MM-DD de la toma. */
  fecha: string;
  /** Hoy solo la glucosa (0711); sin él, los cortes de fábrica (`fueraDeCorte`). */
  nivel?: NivelLabCenso;
}

/** Últimos laboratorios de referencia. Cada uno `null` si no hay dato. */
export interface LaboratoriosCenso {
  /** Hemoglobina, g/dL. Rojo si < 10. */
  hb: MedicionLab | null;
  /** Tiempo de protrombina, segundos. Rojo si > 15. */
  tp: MedicionLab | null;
  /** Plaquetas por µL (p. ej. 142000). Rojo si < 150,000. */
  plaquetas: MedicionLab | null;
  /**
   * Glucosa sérica, mg/dL (0711): rojo si > 190 (descontrol) o < 60 (hipoglucemia); ámbar 126–190.
   */
  glucosa: MedicionLab | null;
  /** TSH, mUI/L. Solo si el paciente tiene enfermedad tiroidea; sin corte aún. */
  tsh: MedicionLab | null;
}

export type ResultadoValoracion =
  "pendiente" | "apto" | "no_apto" | "apto_con_recomendaciones" | "no_requiere";

/** Valoración preoperatoria (VPO, medicina interna) o preanestésica (VPA). */
export interface ValoracionCenso {
  resultado: ResultadoValoracion;
  /** AAAA-MM-DD en que se emitió; null si está pendiente. */
  fecha: string | null;
  /** Clase de riesgo tal como la escribe quien valora ("Goldman II", "ASA III"…). */
  riesgo: string | null;
}

/** Vía de ingreso al censo (especificación §2). El reingreso no es una vía. */
export type ViaIngreso = "posquirurgico" | "urgencias" | "otro_servicio" | "consulta_externa";

/** Estudios de imagen de la lesión (especificación §3, paso 9). */
export type EstudioImagen = "radiografia" | "tac" | "rm";

export type TipoSangre = "A+" | "A-" | "B+" | "B-" | "AB+" | "AB-" | "O+" | "O-";

export interface PacienteCenso {
  /** Id de la estancia: clave estable de la fila. */
  id: string;
  /** Cama asignada; null = en espera de asignación (se imprime con su indicador). */
  cama: string | null;
  /**
   * NSS: 10 dígitos (la forma canónica que guarda la base) o 11 con el verificador
   * (especificación §3); se imprime tal cual. Para imprimir siempre los 11, la capa de datos
   * pasa `nssCompleto(nss)` (src/lib/dominio/nss.ts). null si el ingreso es provisional.
   */
  nss: string | null;
  /** Agregado médico, columna propia: "1M1990OR" (dígito 1–6, M/F, año, OR/ES/PE). */
  agregado: string | null;
  nombre: string;
  /** Edad en años cumplidos a la fecha de la bitácora. */
  edad: number | null;
  /** Género: 'M' masculino, 'F' femenino. */
  sexo: "M" | "F" | null;
  /** Vía por la que entró al censo; null si no se capturó. */
  viaIngreso: ViaIngreso | null;
  /**
   * Servicio que tiene hospitalizado al paciente cuando no es este (vía "de
   * otro servicio"): "Medicina interna", "Cirugía general"… null si es propio.
   */
  otroServicio: string | null;
  /**
   * La cama es de otro servicio (0151): se imprime la cama real escrita (o "Sin cama") en el
   * grupo de cama de otro servicio. Sin el dato, vale la vía "de otro servicio" u `otroServicio`.
   */
  camaAjena?: boolean;
  tipoSangre: TipoSangre | null;
  /** Estudios de imagen de la lesión que ya tiene. */
  estudiosImagen: EstudioImagen[];
  /** AAAA-MM-DD del ingreso a piso. */
  ingreso: string;
  /** Días naturales de estancia a la fecha de la bitácora (ya calculados). */
  diasEstancia: number;
  diagnostico: {
    /** Complemento diagnóstico; se imprime "CÓDIGO - Complemento" (formatoDiagnostico). */
    texto: string;
    cie10: string | null;
    /** Lado guardado: se agrega al complemento si este no lo dice ya. */
    lado?: "derecho" | "izquierdo" | "bilateral" | "no_aplica" | null;
    /** Descripción oficial del CIE-10: solo respaldo si falta el complemento. */
    descripcion?: string | null;
    /** Comorbilidades en texto breve ("DM2", "HAS"…). */
    comorbilidades: string[];
  };
  /** Nombre corto del médico tratante asignado por el rol ("Dr. Prueba Uno"). */
  medicoTratante: string | null;
  estado: EstadoCenso;
  /** Motivo del estado cuando aplica (en evolución, alta demorada). */
  estadoMotivo: string | null;
  /** AAAA-MM-DD de la cirugía si está programado. */
  fechaCirugia: string | null;
  /**
   * Marca «Recién ingresado» (Ángel, 4 dic; `esRecienIngresado`): se imprime al inicio de la celda
   * de pendientes. Ausente = no.
   */
  recienIngresado?: boolean;
  /**
   * «Lado por confirmar», «Tratante por elegir» (ingreso que nació al cerrar su cirugía): al inicio
   * de la celda de pendientes, que sale aunque se quite la columna del médico. Ausente = nada.
   */
  porCompletar?: string[];
  /** Bandera "grave": el paciente sale en la sección de graves. */
  grave: boolean;
  graveMotivo: string | null;
  /**
   * Fuera de la unidad (0166): la marca única de `textoFuera` ("Fuera · Estudio en HGZ 1 · desde
   * 10:30"; sigue en su cama, apartada). Se imprime al inicio de la celda de pendientes; null si
   * está en la unidad.
   */
  fuera?: string | null;
  /**
   * 0191: estando fuera, su cama se liberó (la que tenía, como dato histórico). Sin cama y fuera
   * no espera cama: va en su propio grupo y la celda dice "Fuera · liberó 104".
   */
  camaLiberada?: string | null;
  /**
   * Espera cama (0193, 0410): se imprime en la celda de la cama ("URG" o "REC", el detalle y las
   * horas de espera) y la fila va al grupo «Esperando cama». null o ausente: sin dato de espera
   * (un paciente sin cama sigue en ese grupo).
   */
  espera?: EsperaDeCama | null;
  /**
   * Cirugía de la estancia en una línea: "Operado 30/11: Hemiartroplastia…" o "Qx 02/12: …".
   * Va en la celda de estado; null si no tiene.
   */
  cirugia?: string | null;
  alergias: string[];
  /** Afirmación explícita "sin alergias conocidas" (distinta de "sin dato"). */
  sinAlergiasConocidas: boolean;
  /** Anticoagulado: null si no; texto con el fármaco/detalle si sí ("" si sin detalle). */
  anticoagulante: string | null;
  /** Pendientes abiertos en orden de prioridad. */
  pendientes: string[];
  /**
   * Cuáles de `pendientes` marcó el jefe como prioritarios (0380). Se quedan en su lugar: la celda
   * los subraya en el color de alarma y pone la marca «PRIORITARIO» sin agregar texto al renglón,
   * así que nunca cambian el alto de la fila (i1). Ausente o vacío = ninguno.
   */
  prioritarios?: string[];
  laboratorios: LaboratoriosCenso;
  /** Los que no son de los cinco básicos (proBNP, creatinina…), con su unidad (pedido 98). */
  otrosLaboratorios?: { texto: string; fecha: string; fuera: boolean }[];
  /** null = aún no se registra nada de esa valoración. */
  vpo: ValoracionCenso | null;
  vpa: ValoracionCenso | null;
  /** Traslado a otra unidad en curso (envio_tercer_nivel en la base); null si no aplica. */
  tercerNivel: { fecha: string | null; folio: string | null } | null;
}

/** Dónde espera cama un paciente del servicio (0410). */
export interface EsperaDeCama {
  /** Clave corta del lugar: "URG", "REC" o lo escrito en «otro». */
  lugar: string;
  /** Texto libre (pasillo, cubículo…); null si no se escribió. */
  detalle: string | null;
  /** Horas enteras de espera al generar; null si no se sabe desde cuándo. */
  horas: number | null;
  /** La hora de llegada no se supo: se cuenta desde el ingreso (se imprime "~19 h"). */
  aproximada?: boolean;
}

/** Salida del operado (decisión del 28-nov-2026). */
export type SalidaOperado = "alta" | "prealta" | "en_evolucion";

export interface CirugiaDiaPrevio {
  id: string;
  cama: string | null;
  paciente: string;
  planeada: string;
  /** true: se realizó la planeada. false: ver `realizada`. */
  fueLaPlaneada: boolean;
  /** Cirugía realizada cuando no fue la planeada. */
  realizada: string | null;
  /** Nombre corto de quien operó; null si no se registró. */
  cirujano: string | null;
  /** Sangrado transquirúrgico en ml. > 100 sugiere Hb posquirúrgica. */
  sangradoMl: number | null;
  /**
   * Complicaciones registradas; vacío = sin complicaciones; null = el modelo aún no las guarda
   * (la columna no se imprime si ninguna cirugía trae el dato).
   */
  complicaciones: string[] | null;
  /** Material usado, en texto breve por pieza; null = sin dato (como `complicaciones`). */
  material: string[] | null;
  /** null = aún no se marca la salida del operado. */
  salida: SalidaOperado | null;
  /** Motivo cuando la salida es "en evolución". */
  salidaMotivo: string | null;
}

export interface ContadoresCenso {
  /** Pacientes a cargo del servicio al corte (incluye los que están en cama de otro servicio). */
  hospitalizados: number;
  /**
   * De ellos, a cargo del servicio pero en cama de OTRO servicio (vía "de otro
   * servicio"): se cuentan aparte y no suman a la ocupación. Equivale a
   * `en_cama_ajena` de app.ocupacion_servicio (0016_ajustes_censo.sql).
   */
  enCamaAjena: number;
  ingresos: number;
  egresos: number;
  /** Listos para alta (incluye demorados) que siguen en piso. */
  pendientesDeEgresar: number;
  /** Pacientes con más de 7 días de estancia. */
  estanciaProlongada: number;
  /** Cirugías realizadas en la bitácora previa. */
  cirugiasRealizadas: number;
  /**
   * Camas censables del servicio (las captura el jefe); null si no está
   * configurado. Ocupación = camasPropiasOcupadas ÷ camas.
   */
  camas: number | null;
  /**
   * Camas propias ocupadas (app.ocupacion_servicio, 0243: el que espera cama no ocupa una y la
   * cama fuera del catálogo es prestada). Ausente en datos viejos: hospitalizados − enCamaAjena.
   */
  camasPropiasOcupadas?: number;
  /** Graves (sección propia); ausente en datos viejos: se cuentan de la lista. */
  graves?: number;
  /** Sin cama del servicio (en espera); ausente: se cuentan de la lista. */
  enEsperaDeCama?: number;
}

/**
 * Anexo «Recomendaciones de listos y programados» (entrega 1 de
 * docs/propuestas/flujo-valoraciones-preoperatorias.md): el texto escrito de cada valoración
 * «Apto con recomendaciones» de quien está listo para programar o ya tiene fecha.
 */
export interface RecomendacionCenso {
  id: string;
  cama: string | null;
  paciente: string;
  /** «Listo para programar» · «Qx 04/12». */
  situacion: string;
  /** «VPA · Anestesiología · 3 dic: Reservar 2 paquetes globulares». */
  lineas: string[];
}

export interface DatosCenso {
  /** Membrete institucional editable (logos, títulos y datos rotulados). */
  membrete: MembreteCenso;
  /** Día X de la bitácora: corre de las 07:00 de X a las 06:59 de X+1 (Mérida). */
  fechaBitacora: string;
  contadores: ContadoresCenso;
  /** Todos los pacientes en piso; los graves se separan solos. Orden = orden impreso. */
  pacientes: PacienteCenso[];
  /** Cirugías realizadas el día previo a la bitácora. */
  cirugiasDiaPrevio: CirugiaDiaPrevio[];
  /** Anexo al final: recomendaciones de listos y programados (vacío: no se imprime). */
  recomendaciones?: RecomendacionCenso[];
  /** Leyenda en cada página ("DATOS DE PRUEBA"…). */
  leyenda?: string | null;
  /**
   * El impreso no es todo el piso: «Viendo 8 de 30 pacientes · filtros: Médico: Dra. Cámara».
   * Va en el encabezado, en negrita (nunca debe creerse que el piso está completo).
   */
  filtro?: string | null;
  /** «Mi vista» cuando el impreso es la vista personal de alguien (no la oficial). */
  vista?: string | null;
  /** Guardia de hoy en una línea ("Guardia A · Res. Uno (R2), Res. Dos (R1)"); null sin rol. */
  guardia?: string | null;
  /** Instante de generación; por omisión, ahora. */
  generadoEn?: Date;
  /** Zona del hospital, para la hora de generación. Sin ella (null), no se dice. */
  zona: string | null;
}

/** Columnas del censo que se pueden mostrar, ocultar y reordenar. */
export type ColumnaCenso =
  | "numero"
  | "cama"
  | "nss"
  | "agregado"
  | "nombre"
  | "edad"
  | "genero"
  | "edadGenero"
  | "ingreso"
  | "diasEstancia"
  | "diagnostico"
  | "medico"
  | "estado"
  | "laboratorios"
  | "pendientes"
  | "valoraciones"
  | "viaIngreso"
  | "tipoSangre"
  | "estudiosImagen"
  | "tercerNivel";

/** Todas las columnas disponibles, en su orden natural. */
export const COLUMNAS_CENSO: readonly ColumnaCenso[] = [
  "numero",
  "cama",
  "nss",
  "agregado",
  "nombre",
  "edad",
  "genero",
  "edadGenero",
  "ingreso",
  "diasEstancia",
  "viaIngreso",
  "diagnostico",
  "medico",
  "estado",
  "laboratorios",
  "pendientes",
  "valoraciones",
  "tipoSangre",
  "estudiosImagen",
  "tercerNivel",
];

/**
 * Columnas de fábrica: un dato por columna (como la bitácora de referencia), días de estancia
 * aparte del ingreso, en el orden de fábrica del servicio (decisión del 1 dic: la cama fija al
 * inicio; desde 0350 primero lo que dice qué falta: nombre, diagnóstico, estado, pendientes y
 * médico; luego NSS, agregado, edad y género y lo demás; «#» apagada, decisión del 1 dic). Es lo mismo que `columnasDelImpreso` de fábrica (src/lib/dominio/censo/columnas.ts);
 * el botón «Imprimir» usa el orden y las columnas que dicta el jefe (0206, 0218). Apagadas por defecto: vía de ingreso, tipo de
 * sangre, estudios de imagen y traslado a otra unidad (sale dentro de "Estado"; la ubicación
 * —en piso, en cama de otro servicio, en espera de cama— agrupa las filas).
 */
export const COLUMNAS_CENSO_FABRICA: readonly ColumnaCenso[] = [
  "cama",
  "nombre",
  "diagnostico",
  "estado",
  "pendientes",
  "medico",
  "nss",
  "agregado",
  "edad",
  "genero",
  "ingreso",
  "diasEstancia",
  "laboratorios",
  "valoraciones",
];

/** Igual a las de fábrica; se conserva el nombre por compatibilidad. */
export const COLUMNAS_CENSO_COMPACTA: readonly ColumnaCenso[] = COLUMNAS_CENSO_FABRICA;

export type DensidadCenso = "compacta" | "comoda";

export interface OpcionesCenso {
  /**
   * "compacta" (de fábrica): letra pequeña uniforme, 24+ pacientes por hoja
   * carta, como la bitácora impresa al 50 %. "comoda": letra mayor, más hojas.
   */
  densidad?: DensidadCenso;
  /**
   * "color" (de fábrica: también se envía como archivo) o "monocromo". El color
   * siempre tiene significado y degrada a grises; negritas y flechas lo refuerzan.
   */
  tinta?: TintaCenso;
  /** Columnas visibles en su orden. Por omisión, las de fábrica de la densidad. */
  columnas?: readonly ColumnaCenso[];
  /** Por omisión, carta. Oficio da más ancho para texto largo; A4 para la impresora que lo tiene. */
  tamano?: "carta" | "oficio" | "a4";
  /**
   * Estilo de la propuesta del 2 dic (banda, barra, tinta): cabecera nueva del mismo alto, jerarquía
   * y marcas sobre la misma rejilla. Con estilo, `densidad` y `tinta` no cuentan (los sustituyen
   * `letra` y `grises`). Sin estilo, el impreso anterior (lo usan las demostraciones).
   */
  estilo?: EstiloCenso;
  /** Con estilo: escala de grises (como sale en una impresora de una tinta). */
  grises?: boolean;
  /** Con estilo: «compacto» (el de siempre, 5.3 pt), «normal» o «grande». */
  letra?: TamanoLetraCenso;
  /**
   * Filas «como en pantalla» (decisión del 3 dic, punto 3): una sola lista con los pacientes en el
   * orden en que llegan (el de la pantalla), numerados de corrido, con este criterio como único
   * renglón de título («Por cama», «Como en pantalla»; la plantilla añade « · N»). Sin esto, por
   * grupos (graves, en piso, en cama de otro servicio, en espera de cama, fuera de la unidad).
   */
  comoEnPantalla?: string | null;
  /** Anexo «Recomendaciones de listos y programados» al final (de fábrica: sí). */
  anexoRecomendaciones?: boolean;
}
