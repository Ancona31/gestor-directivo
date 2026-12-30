/**
 * Forma de lo que devuelve `app.censo_del_dia()` (0043_censo_lectura.sql). Fechas en ISO 8601
 * (timestamptz) o AAAA-MM-DD (date). Es el contrato entre la base y las vistas lista, tabla y
 * tablero; las reglas de este directorio derivan lo demás sobre estas filas.
 */
import type { DonadoresPaciente } from "./donadores";
import type { QuirofanoEnPiso } from "./quirofano-en-piso";
import type { Prioritario } from "../prioritarios";
import type { LabsUltimos } from "../historico-labs";
import type {
  LadoDiagnostico,
  MedioEgreso,
  ValorActualizacion,
  EstadoCirugia,
  EstadoEstancia,
  LabsVigentes,
  OrigenPendiente,
  SalidaOperado,
  TipoEgreso,
  TareaPreparacion,
  TipoPendiente,
  ValoracionVigente,
  ViaIngreso,
} from "./tipos";
import type { EsperaCama } from "./espera";
import type { SalidaDeUnidad } from "./fuera";
import type { LabPersonalizado, ResumenLabsPersonalizados } from "./laboratorios";
import type { VigenciaLabs } from "./vigencia";
import type { MotivoSemaforo } from "./semaforo";
import type { ColorSemaforo } from "./tipos";
import type { AsignacionPendiente } from "./solicitud";
import type { HojaRegresada, SolicitudPendiente } from "./ciclo";
import type { DecisionReciente, NodoHilo, RecomendacionServicio, ValoracionAnterior } from "./hilo";
import type { AltaIniciada } from "./alta";
import type { DemoraDeAlta } from "./demora";
import type { ManejoConjunto } from "./conjunto";
import type { FaltaIngreso } from "./por-completar";

/**
 * «Se opera aceptando el riesgo» (0467): la decisión de la jefatura con la que la cirugía entra
 * como urgencia (sin valoración ni laboratorios: solo en ese caso). Llega dentro del semáforo.
 */
export interface UrgenciaJefatura {
  tipo: "vpo" | "vpa";
  nota: string;
  en: string;
  decision_id: string;
  por: string | null;
  /** Lo que el semáforo habría pedido y se omite por la urgencia. */
  omitidos?: MotivoSemaforo[];
}

export interface PendienteAbierto {
  id: string;
  tipo: TipoPendiente;
  descripcion: string | null;
  origen: OrigenPendiente;
  datos: Record<string, unknown>;
  creado_en: string;
  anterior_id: string | null;
  /**
   * Nacimiento del pendiente (0141): mide la antigüedad. La base lo hereda al reabrir (deshacer,
   * valoración anulada, volver a pedirlo enseguida), así que nunca vuelve a cero.
   */
  nacio_en?: string;
  /** El pendiente original cuyo nacimiento heredó (rastro); nulo si es propio. */
  nacio_de?: string | null;
  /** Nacimiento del primer eslabón de su cadena ("en proceso desde"). */
  proceso_desde?: string;
  /** Quien mira puede anularlo (quien lo agregó en sus primeros 10 min, o el jefe). */
  puede_anular?: boolean;
  /** Hasta cuándo puede anularlo quien lo agregó; nulo para el jefe (sin plazo). */
  anulable_hasta?: string | null;
  /**
   * No se escribió a mano (0640: origen distinto de «manual» o sin `datos.escrito`): nació de una
   * regla, una cadena o un flujo del sistema. Solo el jefe lo anula; cualquiera del servicio puede
   * decir «No aplica» con motivo (`puede_no_aplica`).
   */
  nace_solo?: boolean;
  /**
   * Quien mira puede cerrarlo «No aplica» con motivo (app.puede_no_aplica_de, 0640): lo nacido por
   * regla, cualquiera que completa pendientes; lo escrito a mano, quien lo escribió (10 min) o el
   * jefe. Nunca «Programar cirugía», «A cargo de otro servicio», el envío ni la VPA que el protocolo
   * exige.
   */
  puede_no_aplica?: boolean;
  /** Grupo de "Hoy en el piso" (app.grupo_pendiente). */
  grupo?: string;
  /** Quién lo creó (ronda 2). */
  creado_por?: { id: string; nombre: string | null } | null;
  /** Lo creó el jefe (tarea para el equipo). */
  del_jefe?: boolean;
  /** Manual y nadie distinto de quien lo creó ha abierto la ficha. */
  nuevo?: boolean;
  /**
   * A quién lo asignó el médico de base que lo pidió (0352). No viene en la fila del censo: la
   * lectura la junta desde `app.asignaciones_de_pendientes()`.
   */
  asignacion?: AsignacionPendiente | null;
  /**
   * Prioritario del jefe activo (0380), tal como lo lee quien mira. Tampoco viene en la fila del
   * censo: la lectura lo junta desde `app.prioritarios()`. Distinto de `del_jefe` (etiqueta).
   */
  prioritario?: Prioritario | null;
  /**
   * Primer tiempo ya cumplido de un pendiente de solicitud (0401): impresa con folio o entregada sin
   * imprimir; con ella el pendiente está en «recabar». Tampoco viene en la fila del censo: la lectura
   * la junta desde `app.solicitudes_de_pendientes()`.
   */
  solicitud?: SolicitudPendiente | null;
  /** Se imprimió y se dijo que no salió (1518): su hoja, con folio, es la que se vuelve a mandar. */
  hojaRegresada?: HojaRegresada | null;
  /**
   * Su lugar en el hilo de una valoración (0462): la VPO/VPA viva (su fase, dueño y pelota) o lo
   * que cuelga de ella. La lectura lo junta desde `app.hilos_de_valoracion()`.
   */
  hilo?: NodoHilo | null;
}

/** «Algo lo detiene» (0451): lo opcional que anota quien programa. */
export type MotivoDetencion = "material" | "piel_infeccion" | "otro";

/** Una detención viva de «Programar» (app.programar_json_de, 0451). */
export interface DetencionProgramar {
  id: string;
  motivo: MotivoDetencion;
  /** Lo escrito: obligatorio en piel o infección y en «Otro». */
  texto: string | null;
  /** Desde cuándo (la leyenda «Espera material · 3 d»). */
  desde: string;
  por: string | null;
  /** Su pendiente (material, piel u otro). */
  pendiente_id: string | null;
  /** Piel u otro: lo saca de «Listos para programar». Material: sigue, con la leyenda. */
  bloquea: boolean;
  /** 10 min, quien la puso o el jefe. */
  puede_deshacer: boolean;
}

/** app.programar_json: el pendiente "Programar cirugía" de una estancia (0152, 0451). */
export interface ProgramarCirugia {
  pendiente_id: string;
  /** Nacimiento del pendiente (antigüedad). */
  desde: string;
  /** Guardada (se sincroniza con cada cambio y cada hora). */
  condicion: "listo" | "le_falta";
  /** Lo que le falta, guardado: protocolo y lo que lo detiene (piel u otro). */
  motivos: string[];
  /** Calculado al leer: lo que vence con el reloj se ve antes de la sincronización. */
  ahora: { cumple: boolean; motivos: string[] };
  /** Último «nace»/«listo» de su linaje. */
  listo_desde: string | null;
  /** Último «le falta» de su linaje. */
  le_falta_desde: string | null;
  detenciones: DetencionProgramar[];
}

/** Un motivo del juicio del protocolo (app.protocolo_detalle y app.protocolo_detenciones, 0640). */
export interface MotivoProtocolo {
  /**
   * La clave del semáforo (`hb_baja`, `falta_vpa`, `vpa_no_apto`, `grave`…), el tipo del laboratorio
   * abierto (`actualizar_labs`, `tomar_tsh`…), `falta_valoracion` (1507), `detencion`, `estado` o `sin_protocolo`.
   */
  clave: string;
  nivel: string;
  texto: string;
  detencion_id?: string;
  pendiente_id?: string | null;
}

/**
 * El único juez del protocolo (app.protocolo_juicio, 0640): el mismo que fija el estado «Listo para
 * programar» y la condición de «Programar cirugía». Calculado al leer: lo que vence con el reloj ya
 * se ve. Ninguna pantalla dice «completo» si `listo` es falso.
 */
/**
 * Camino 2 (0641): programado sin protocolo completo. La excepción vigente (o la urgencia aceptada
 * de 0467, leída igual), con la lista de lo que falta, de la misma fuente.
 */
export interface SinProtocoloCompleto {
  origen: "excepcion" | "urgencia_aceptada";
  id: string;
  motivo: string;
  motivo_texto: string;
  nota: string | null;
  en: string;
  por: string | null;
  puede_deshacer: boolean;
  faltan: MotivoProtocolo[];
}

/**
 * «Programar de todos modos» con laboratorios alterados (0960; Ángel, 11 dic): quién, cuándo, por
 * qué y los valores que tenía al ponerse (`registrado`); `valores` son los graves vigentes que cubre.
 */
export interface LabsAlteradosCubiertos {
  origen: "excepcion";
  id: string;
  motivo: string;
  motivo_texto: string;
  nota: string | null;
  en: string;
  por: string | null;
  puede_deshacer: boolean;
  registrado: { clave: string; valor: number; texto: string }[];
  valores: MotivoProtocolo[];
}

/**
 * El letrero rojo del programado (app.labs_alterados_con, 0960): Hb para transfundir o glucosa no
 * operable vigentes. No lo desprograma («Programado» es un hecho); se dice y se avisa.
 */
export interface LabsAlterados {
  alterado: boolean;
  motivos: { clave: string; texto: string }[];
  desde: string | null;
}

/**
 * «Programar sin protocolo quirúrgico» vigente (app.programar_directo_vigente, 1509): quién, cuándo y
 * qué faltaba. No cambia el estado; sigue vigente ya programado, y ahí no se deshace.
 */
export interface ProgramarDirecto {
  id: string;
  quien: string | null;
  cuando: string;
  falta: string[];
  /** Piel, infección u otro que lo detiene, aunque se haya puesto después. */
  detenido: string | null;
  programada: boolean;
  puede_deshacer: boolean;
}

export interface JuicioProtocolo {
  listo: boolean;
  requiere: boolean;
  /** Lo que FALTA: bloquea «Listo para programar» y «Programar». */
  motivos: MotivoProtocolo[];
  /**
   * AVISOS (Ángel, 6 dic): analíticas anormales que no bloquean («protocolo completo pero con
   * analíticas anormales»). Conservan su nivel para el color.
   */
  avisos?: MotivoProtocolo[];
  /** Camino 2 vigente: lo que falta ya no detiene el paso; se dice aquí. */
  sin_protocolo_completo?: SinProtocoloCompleto;
  /** «Programar de todos modos» vigente: los graves que cubre ya no detienen; se dicen aquí. */
  labs_alterados?: LabsAlteradosCubiertos;
}

export interface SalidaMarcada {
  salida: SalidaOperado;
  motivo: string | null;
  creado_en: string;
}

export interface FilaCenso {
  estancia_id: string;
  version: number;
  paciente: {
    id: string;
    nombre: string;
    /** 10 dígitos (forma canónica); null si es provisional. */
    nss: string | null;
    /** Los 11 con verificador, para copiar. */
    nss_completo: string | null;
    agregado: string | null;
    sexo: "M" | "F" | null;
    fecha_nacimiento: string | null;
    edad: number;
    tipo_sangre: string | null;
    alergias: string[];
    sin_alergias_conocidas: boolean;
    provisional: boolean;
  };
  /**
   * null = en espera de asignación (Ortopedia) o "Sin cama" (otro servicio). Con `cama_ajena`, es
   * la cama real escrita del otro servicio.
   */
  cama: string | null;
  /** La cama es de otro servicio (0151): su color propio, fuera de la ocupación de Ortopedia. */
  cama_ajena?: boolean;
  /**
   * Fuera de la unidad (0166–0167): la salida abierta (estudio, interconsulta… en otra unidad) o
   * null. Su cama queda apartada: sigue ocupada y cuenta en la ocupación.
   */
  fuera?: SalidaDeUnidad | null;
  /** Esperando cama (0193): dónde ("URG", "Pasillo 1") y desde cuándo; null si tiene cama. */
  espera_cama?: EsperaCama | null;
  /**
   * Llegada a urgencias (0194): inicio de la espera de cama del ingreso; se conserva al subir a
   * piso. null si no esperó en urgencias. Inicio del reloj de cadera (`inicioRelojMeta`).
   */
  llegada_urgencias?: string | null;
  /** La llegada no se supo (0195): el reloj cuenta desde el ingreso y se dice aproximado. */
  llegada_aproximada?: boolean | null;
  /** Historial: salidas que ocurrieron (regresó o egresó estando fuera), la más reciente primero. */
  salidas_unidad?: SalidaDeUnidad[];
  via_ingreso: ViaIngreso;
  via_ingreso_detalle: string | null;
  ingreso_en: string;
  dias_estancia: number;
  dias_esperados: number;
  diagnostico: {
    cie10: string | null;
    descripcion: string | null;
    texto: string | null;
    lado?: LadoDiagnostico | null;
  };
  comorbilidades: string[];
  comorbilidad_otra: string | null;
  estudios_imagen: string[];
  anticoagulante: boolean;
  anticoagulante_detalle: string | null;
  grave: boolean;
  grave_motivo: string | null;
  grave_desde: string | null;
  /** @deprecated Ronda 2: siempre vacío (ver MOTIVOS_GRAVE). */
  impedimentos: string[];
  /** ¿Requiere protocolo prequirúrgico? (decisión del 29-nov). */
  requiere_protocolo?: boolean;
  /** Qué se le hizo al ingresar (inmovilización…), para la entrega de guardia. */
  manejo_inicial?: string | null;
  tratamiento_requerido?: string | null;
  estado: EstadoEstancia;
  estado_desde: string;
  estado_motivo: string | null;
  estado_manual: boolean;
  prealta_hasta: string | null;
  /** temporal: modo "rol al asignar cama" sin cama todavía (es quien hizo el ingreso). */
  medico_tratante: { id: string; nombre: string | null; temporal?: boolean } | null;
  /** Quién ingresó y hasta cuándo se puede anular el ingreso (ronda 2). */
  ingreso?: {
    por: { id: string; nombre: string | null } | null;
    anulable_hasta: string;
    /** ¿Quien mira puede anular? Quien lo ingresó o el jefe (0095; la base lo exige). */
    puede_anular?: boolean;
  } | null;
  /** ¿La cama está en el catálogo de camas censables? null sin catálogo o sin cama. */
  cama_censable?: boolean | null;
  /** Avisos para la programación (app.avisos_programacion): Hb < 10 y comentarios de VPO/VPA. */
  avisos_programacion?: string[];
  /** Posquirúrgico: operó el cirujano en suplencia del titular (que es el tratante). */
  suplencia?: {
    cirujano_id: string;
    cirujano: string | null;
    titular_id: string;
    titular: string | null;
  } | null;
  /** Por diagnóstico (lista ambulancia_cie10). */
  ambulancia_sugerida?: boolean;
  reingreso: { de_id: string; dias: number } | null;
  envio_tercer_nivel: {
    fecha: string | null;
    folio: string | null;
    /** Unidad que lo recibe (0095). */
    destino?: string | null;
  } | null;
  horas_alta_demorada: number | null;
  labs: LabsVigentes;
  /**
   * El último y el anterior de cada parámetro graficable (app.labs_ultimos, 0710), con los «otros»
   * reconocidos por su nombre: la tarjeta del pase y los mosaicos de la ficha (flecha ▴▾).
   */
  labs_ultimos?: LabsUltimos;
  /** Solo el programado (0960): su letrero rojo de laboratorios alterados. */
  labs_alterados?: LabsAlterados | null;
  /** Vigencia de los laboratorios requeridos (app.vigencia_labs, 0155), calculada al leer. */
  vigencia_labs?: VigenciaLabs | null;
  hb_posquirurgica: { valor: number; tomado_en: string; cirugia_id: string | null } | null;
  valoraciones: { vpo: ValoracionVigente | null; vpa: ValoracionVigente | null };
  /**
   * Lo que dejaron otros servicios del hilo al decir «por mi parte se puede operar» (0463): se
   * muestra junto a las recomendaciones de la valoración. La lectura lo junta aparte; en la
   * entrega llega como `otras_recomendaciones` (0466).
   */
  recomendaciones_servicios?: RecomendacionServicio[];
  otras_recomendaciones?: { quien: string; texto: string }[];
  pendientes: PendienteAbierto[];
  /**
   * Manejo conjunto con otro servicio (0556): una marca, no un pendiente. Sigue en el censo de
   * Ortopedia; no impide «Dar de alta». null sin manejo conjunto.
   */
  manejo_conjunto: ManejoConjunto | null;
  /** Última actualización diaria (en evolución); `hoy` si es de esta guardia. */
  actualizacion?: {
    valor: ValorActualizacion | null;
    texto: string | null;
    creado_en: string;
    fecha_bitacora: string;
    hoy: boolean;
  } | null;
  semaforo: { color: ColorSemaforo; motivos: MotivoSemaforo[]; urgencia?: UrgenciaJefatura | null };
  /** Decisiones de los últimos 10 minutos (para «Deshacer»; 0469). La lectura las junta aparte. */
  decisiones_recientes?: DecisionReciente[];
  /** «Dar de alta» iniciado y vigente (0530): el día tentativo. La lectura lo junta aparte. */
  alta_iniciada?: AltaIniciada | null;
  /** Alta demorada guardada (1126): causa, quién la marcó y cuándo. La lectura la junta aparte. */
  demora?: DemoraDeAlta | null;
  /** Reingreso: la valoración vigente de la estancia anterior (referencia; 0469). */
  valoraciones_anteriores?: ValoracionAnterior[];
  /** "Programar cirugía" abierto (0152): condición, faltantes e historial; null si no hay. */
  programar?: ProgramarCirugia | null;
  /** El juicio del protocolo (0640): el único que dice si está completo. */
  protocolo?: JuicioProtocolo | null;
  /** «Programar sin protocolo quirúrgico» vigente (1509), o null. */
  programar_directo?: ProgramarDirecto | null;
  /** Operado (cirugía realizada o ingreso posquirúrgico; app.estancia_operada, 0640). */
  operado?: boolean;
  cirugia: {
    id: string;
    estado: EstadoCirugia;
    entrada_quirofano: string | null;
    salida_quirofano: string | null;
    sangrado_ml: number | null;
    procedimiento: string | null;
    /** Código CIE-9-MC del procedimiento (1137); se muestra junto a él. */
    procedimiento_cie9?: string | null;
    /** Cirugía mayor (Hb de control). */
    mayor?: boolean;
    fecha_programada?: string | null;
    salida: SalidaMarcada | null;
  } | null;
  /**
   * Lo de Quirófano (encargos E1 y Q3B): «Operado», la programación con día, turno y hora y la
   * suspensión vigente. La lectura lo junta aparte (`leerQuirofanoEnPiso`).
   */
  quirofano?: QuirofanoEnPiso | null;
  /** Cuántos donadores llegaron (1501). La lectura lo junta aparte (`leerDonadores`). */
  donadores?: DonadoresPaciente;
  /**
   * «Por completar»: lo que falta del ingreso que nació al cerrar su cirugía (1263). La lectura lo
   * junta aparte (`leerIngresosPorCompletar`); ausente si no le falta nada.
   */
  faltan_ingreso?: readonly FaltaIngreso[];
  meta_tiempo: { nombre: string; horas_amarillo: number; horas_rojo: number } | null;
  /** Ronda 3: laboratorios personalizados (no entran al semáforo). */
  labs_personalizados?: ResumenLabsPersonalizados;
  /** Ronda 3: estudios y documentos vivos (confirmados, sin anular). */
  adjuntos?: { estudios: number; documentos: number };
}

export interface EgresoDelDia {
  estancia_id: string;
  nombre: string;
  cama: string | null;
  nss: string | null;
  egreso_en: string;
  egreso_tipo: TipoEgreso;
  egreso_medio?: MedioEgreso | null;
  /** Se registró más de 1 min después de la hora declarada (0215, 0220): marca discreta. */
  registrado_despues?: boolean | null;
}

export interface CirugiaDiaPrevio {
  cirugia_id: string;
  estancia_id: string | null;
  paciente: string;
  cama: string | null;
  estancia_activa: boolean;
  estado_paciente: EstadoEstancia | null;
  planeada: string | null;
  /** Código CIE-9-MC de la planeada y de la realizada (1137). */
  planeada_cie9?: string | null;
  fue_la_planeada: boolean | null;
  realizada: string | null;
  realizada_cie9?: string | null;
  mayor?: boolean;
  cirujano?: string | null;
  sangrado_ml: number | null;
  sangrado: string | null;
  paciente_estable: boolean | null;
  entrada_quirofano: string | null;
  salida_quirofano: string | null;
  salida: SalidaMarcada | null;
}

/**
 * Ocupación del servicio (app.ocupacion_servicio, 0243): LA definición única, en la base. La leen
 * el tablero, el encabezado del censo, el impreso y Hoy en el piso; nadie la recalcula en
 * TypeScript. Los campos opcionales son el desglose (0243); faltan solo en datos viejos de prueba.
 */
export interface OcupacionCruda {
  /** Camas propias ocupadas: en cama del catálogo del servicio o fuera con la suya apartada. */
  estancias_activas: number;
  /** En cama de otro servicio: prestadas + a cargo de otro servicio. */
  en_cama_ajena: number;
  /** Del catálogo de camas si tiene activas; si no, el parámetro del jefe. */
  camas_censables: number | null;
  /** Camas propias ocupadas ÷ camas censables (un decimal). */
  porcentaje: number | null;
  /** Espera cama EN URGENCIAS (0410: la cifra de los indicadores). */
  en_espera_cama?: number;
  /** Espera cama en recuperación y en otro lugar (0410): aparte; cuentan en la carga real. */
  en_espera_recuperacion?: number;
  en_espera_otro_lugar?: number;
  camas_fuente?: "catalogo" | "parametro" | null;
  /** Puntos de la carga real sobre 100 (0 si no se pasa). */
  sobreocupacion?: number | null;
  /** Todos los pacientes a cargo (incluye fuera sin cama). */
  pacientes?: number;
  /** Carga real: a cargo sin los que están fuera con la cama liberada. */
  carga_real?: number;
  carga_real_pct?: number | null;
  camas_propias_ocupadas?: number;
  camas_propias_pct?: number | null;
  en_cama_propia?: number;
  fuera_cama_guardada?: number;
  /** Cama escrita fuera del catálogo: cuenta como prestada. */
  fuera_de_catalogo?: number;
  prestadas?: number;
  a_cargo_de_otro?: number;
  a_cargo_de_otro_conserva_cama?: number;
  fuera_sin_cama?: number;
}

export interface CensoCrudo {
  fecha_bitacora: string;
  desde: string;
  hasta: string;
  generado_en: string;
  /** Zona de la unidad de la sesión (0580): para la marca «Recién ingresado» de cada renglón. */
  zona_horaria?: string | null;
  servicio: { id: string; nombre: string } | null;
  config: unknown;
  /** Rangos, cortes, unidad de la PCR y los 5 del pase (app.config_labs, 0710). */
  config_labs?: unknown;
  ocupacion: OcupacionCruda | null;
  /** Camas libres para ofrecer (catálogo, o las usadas en 120 días si no hay catálogo). */
  camas_libres?: string[];
  /** Quien está en otro servicio con una cama de aquí anotada desde antes de 1376, y con quiénes la comparte (estancias). */
  camas_por_aclarar?: Record<string, string[]>;
  contadores_base: { ingresos: number; egresos: number; cirugias_realizadas: number };
  pacientes: FilaCenso[];
  egresos_del_dia: EgresoDelDia[];
  cirugias_dia_previo: CirugiaDiaPrevio[];
}

// ── Hoy en el piso (app.hoy_en_el_piso) ────────────────────────────────────────
export interface PacienteBreve {
  estancia_id: string;
  nombre: string;
  cama: string | null;
}

/** Los ingresos de un día de guardia (app.hoy_en_el_piso y app.guardia_anterior_del_piso). */
export interface IngresosDeGuardia {
  total: number;
  con_pendientes: number;
  sin_cama: number;
  lista: (PacienteBreve & {
    via_ingreso: ViaIngreso;
    /** Cama de otro servicio (0151): no cuenta como "sin cama" de Ortopedia. */
    cama_ajena?: boolean;
    ingreso_en: string;
    pendientes: number;
    egresado: boolean;
    /** Espera cama ahora: la misma cuenta que `sin_cama` (1312). Sin la migración, ausente. */
    sin_cama?: boolean;
  })[];
}

/**
 * Las cirugías de un día de guardia, de 07:00 a 07:00 (app.cirugias_de_la_guardia, 1312): cada una en
 * una sola guardia. `lista` trae el total y, aparte, las suspendidas. El total es `totalDeCirugias`.
 */
export interface CirugiasDeGuardia {
  /** El total, con su nombre de antes. */
  programadas: number;
  realizadas: number;
  suspendidas: number;
  por_operar: number;
  lista: {
    cirugia_id: string;
    estancia_id: string | null;
    nombre: string;
    cama: string | null;
    estado: EstadoCirugia;
    procedimiento: string | null;
    /** Código CIE-9-MC del procedimiento (1137); se muestra junto a él. */
    procedimiento_cie9?: string | null;
  }[];
}

/**
 * Los egresos de un día de guardia (0969): cada uno cuenta en la guardia en turno cuando ocurrió.
 */
export interface EgresosDeGuardia {
  total: number;
  lista: (PacienteBreve & { egreso_tipo: TipoEgreso; egreso_en: string })[];
}

/**
 * El día de guardia anterior al de ahora (0580): «Ingresos nuevos» (los que entrega la guardia
 * anterior) y lo que muestra «Cómo va la guardia» mientras esa guardia no se entrega.
 */
export interface GuardiaAnteriorCruda {
  fecha: string;
  desde: string;
  hasta: string;
  ingresos: IngresosDeGuardia;
  cirugias: CirugiasDeGuardia;
  /** Sin la migración 0969: ausente. */
  egresos?: EgresosDeGuardia;
}

export interface HoyEnElPisoCrudo {
  guardia: { fecha: string; desde: string; hasta: string };
  generado_en: string;
  /** Sin la migración 0580 (o sin sesión): ausente o nulo. */
  guardia_anterior?: GuardiaAnteriorCruda | null;
  graves: (PacienteBreve & { motivo: string | null; desde: string | null })[];
  ingresos: IngresosDeGuardia;
  /** Egresos de la guardia en curso (0969); sin la migración, ausente. */
  egresos?: EgresosDeGuardia;
  cirugias_hoy: CirugiasDeGuardia;
  pendientes_por_tipo: {
    grupo: string;
    conteo: number;
    nuevos?: number;
    del_jefe?: number;
    pacientes: (PacienteBreve & {
      /**
       * En "sin_actualizar_hoy" de un paciente en evolución (sin pendiente "a cargo"), es el id de
       * la estancia y el tipo es "otro" con el texto "En evolución: <motivo>".
       */
      pendiente_id: string;
      tipo: TipoPendiente;
      descripcion: string | null;
      nuevo?: boolean;
      del_jefe?: boolean;
      /** Registro del pendiente (0139); nulo en "sin actualizar hoy" de un paciente en evolución. */
      creado_en?: string | null;
      /** Nacimiento (0141): mide la antigüedad; nulo en "sin actualizar hoy". */
      nacio_en?: string | null;
      /** Nacimiento del primer eslabón de su cadena. */
      proceso_desde?: string | null;
    })[];
  }[];
  pendientes_resumen?: {
    abiertos: number;
    nuevos: number;
    del_jefe: number;
    sin_actualizar_hoy: number;
  };
  salidas: {
    por_egresar: (PacienteBreve & {
      estado: EstadoEstancia;
      desde: string;
      ambulancia_sugerida: boolean;
    })[];
    altas_detenidas: (PacienteBreve & {
      causa: string | null;
      dias_cama_perdidos: number | null;
      /**
       * Alta demorada guardada (con causa; 1126): quién la marcó y cuándo. La lectura la junta
       * aparte; la automática (sin causa) no la tiene.
       */
      demora?: DemoraDeAlta | null;
    })[];
    prealtas: (PacienteBreve & { prealta_hasta: string })[];
  };
  preparar_manana: {
    cirugia_id: string;
    estancia_id: string;
    nombre: string;
    cama: string | null;
    fecha_cirugia: string;
    procedimiento: string | null;
    /** Código CIE-9-MC del procedimiento (1137); se muestra junto a él. */
    procedimiento_cie9?: string | null;
    anticoagulante: boolean;
    anticoagulante_detalle: string | null;
    /**
     * Las tareas de la cirugía, leídas de sus pendientes (p3, 0974: una sola fuente). Solo vienen
     * las que aplican (suspender el anticoagulante, si toma): true = hecha, false = por hacer.
     */
    tareas: Partial<Record<TareaPreparacion, boolean>>;
  }[];
  ocupacion: CensoCrudo["ocupacion"];
}

// ── Entrega de guardia (app.entrega_de_guardia) ────────────────────────────────
export type SeccionEntrega =
  /**
   * Entrevista del 2 dic (punto 10, 0330): todos los graves del servicio, al principio, aunque no
   * caigan en otra sección. Un grave no se repite en las demás («tambien» dice dónde estaría).
   */
  | "graves"
  | "ingresos"
  | "posoperados"
  /** Solo en la pantalla: los de «posoperados» cuya cirugía sigue sin cerrar (separarPorOperar). */
  | "por_operar"
  | "altas"
  | "prealtas"
  | "detenidos"
  /** Fuera de la unidad (0168): quien está fuera y quien salió y regresó en la guardia. */
  | "fuera"
  /** Ronda 3: laboratorios personalizados de la guardia (cada paciente con laboratorios_guardia). */
  | "laboratorios"
  /**
   * 0452: se operan el día que empieza y su valoración vigente dejó recomendaciones; la tarjeta
   * trae el texto ya escrito, como «qué vigilar».
   */
  | "programados";

/** «Qué vigilar» de un paciente en la entrega (0330): sugerencias de un toque y texto libre. */
export interface VigilarEntrega {
  etiquetas: string[];
  texto: string | null;
  /** Quién lo anotó (nombre) y cuándo. */
  por?: string | null;
  en?: string | null;
}

/** Una cirugía de la guardia, con lo que dice su cierre (o la urgencia, si sigue sin cerrar). */
export interface CirugiaDeLaEntrega {
  cirugia_id: string;
  procedimiento: string | null;
  /** Código CIE-9-MC del procedimiento (1137); se muestra junto a él. */
  procedimiento_cie9?: string | null;
  fue_la_planeada: boolean | null;
  sangrado_ml: number | null;
  paciente_estable: boolean | null;
  cirujano: string | null;
  // 1403 · Ausentes en `cirugia_guardia`.
  entrada_quirofano?: string | null;
  salida_quirofano?: string | null;
  sala?: string | null;
  complicaciones?: boolean | null;
  complicaciones_texto?: string | null;
  /** Urgencia que entró y todavía no se cierra. */
  sin_cerrar?: boolean;
  /** Una entrega ya la dijo; el jefe anuló su cierre y se cerró con algo distinto. */
  corregida?: boolean;
}

/** Una cirugía que no va en la tarjeta de un paciente (1403): quien no se internó, o la de una guardia anterior. */
export interface CirugiaAparte extends CirugiaDeLaEntrega {
  nombre: string;
  cama: string | null;
  /** La guardia a la que pertenece, si no es la que se entrega: esa nunca entregó o ya no alcanzó a decirla. */
  guardia: { dia: string; nombre: string | null } | null;
}

export interface EntregaDeGuardiaCrudo {
  /**
   * El periodo de la guardia que se entrega (0331): de las 07:00 del día anterior al corte a las
   * 07:00 del corte (`corte`, AAAA-MM-DD), no la guardia en curso.
   */
  guardia: { fecha: string; desde: string; hasta: string; corte?: string | null };
  generado_en: string;
  /** La cuenta de «Cómo va la guardia», con sus mismas palabras (1403). */
  cirugias?: { total: number; realizadas: number; por_operar: number };
  cirugias_aparte?: CirugiaAparte[];
  secciones: {
    clave: SeccionEntrega;
    titulo: string;
    /** Sección "fuera": horas a partir de las cuales se resalta (fuera_alerta_horas). */
    umbral_horas?: number | null;
    pacientes: (FilaCenso & {
      /** Todas sus cirugías de la guardia, en orden de entrada (1403). */
      cirugias_guardia?: CirugiaDeLaEntrega[];
      /** La última: lo que leían las pantallas de antes de 1403. */
      cirugia_guardia?: CirugiaDeLaEntrega;
      laboratorios_guardia?: LabPersonalizado[];
      /** Sección "fuera": salidas que regresaron durante la guardia. */
      salidas_guardia?: SalidaDeUnidad[];
      /** Sección "graves": las otras secciones donde estaría (0330). */
      tambien?: SeccionEntrega[];
      /** «Qué vigilar» que anotó la guardia que entrega en este relevo (0330); null si nada. */
      vigilar?: VigilarEntrega | null;
      /** Ya egresó (0969): sigue en la entrega de su guardia (ingreso, posoperado, prealta). */
      egreso?: { egreso_en: string; egreso_tipo: TipoEgreso } | null;
    })[];
  }[];
}
