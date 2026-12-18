/**
 * Tipos de VISTA del tablero del servicio (Q2T). No son el contrato de la base: el contrato lo
 * escribe Q0 en `../tipos.ts`. Los nombres siguen el plan técnico §1 (sala, fecha, turno, inicio,
 * duración, estado, material, sangre) para que la conexión con las lecturas de Q2A
 * (`app.tablero_servicio`, `app.cola_piso`, `app.cola_externa`) sea un adaptador pequeño.
 *
 * Horas: minutos dentro del día quirúrgico (ver `../tiempo.ts`); fechas: «AAAA-MM-DD».
 */

import type { Incapacidad } from "../incapacidad";
import type { Sangre } from "../sangre";
import type { HorarioTurno, TurnoQuirurgico } from "../tiempo";
import type { EstadoMaterial } from "../tipos";
import type { ProtocoloExterna, VigenciasMeses } from "../vigencias";

/** `estado_material` del contrato (Q0, `../tipos.ts`). «Sin pedir» no existe en la programación. */
export type { EstadoMaterial } from "../tipos";

export interface MaterialVista {
  /** Nombre de la plantilla («DHS», «Prótesis total de rodilla») o «Material a medida». */
  nombre: string;
  estado: EstadoMaterial;
  /** «Lo pidió Dra. Karla Yam Góngora · 9 dic 13:20», «Confirmó opción 2: DCS»… */
  detalle?: string;
}

/** Una sala del servicio y qué turnos opera. */
export interface SalaTablero {
  id: string;
  nombre: string;
  turnos: readonly TurnoQuirurgico[];
  /** Opera sábado y domingo (jornada acumulada) con sus mismos turnos. */
  finDeSemana: boolean;
}

/**
 * Estado que se ve de una cirugía. «programada» y «propuesta» vienen de `estado_programacion`;
 * «autorizada» (propuesta tras el cierre de la colegiada) y «realizada» los deriva la lectura.
 * «suspendida» y «cancelada» (QC1; 1141, Ángel 18-dic: «Atenuadas en su hueco»): suspender o
 * cancelar libera la programación y su hueco queda libre; las lecturas las traen APARTE
 * (`no_realizadas`), solo de hoy y de días pasados, con el lugar que tenían. Nunca van en la lista de
 * cirugías del tablero (no ocupan nada): se dibujan atenuadas junto a lo que hay en su lugar.
 */
export type EstadoCirugiaTablero =
  "programada" | "propuesta" | "autorizada" | "realizada" | "suspendida" | "cancelada";

export type OrigenCirugia = "piso" | "externa";

/** Una programación viva del servicio con los datos de su cirugía. */
export interface CirugiaTablero {
  /** id de `programaciones_quirofano`. */
  id: string;
  /** Sala del servicio; null si está en una sala colegiada (ver `salaColegiada`). */
  salaId: string | null;
  salaColegiada?: string;
  /** Día quirúrgico. */
  fecha: string;
  inicioMin: number;
  duracionMin: number;
  estado: EstadoCirugiaTablero;
  origen: OrigenCirugia;
  paciente: string;
  edad: number;
  nss: string;
  agregado: string;
  diagnostico: string;
  diagnosticoCie10: string;
  procedimiento: string;
  procedimientoCie9: string;
  cirujano: string;
  /** Piso: cama y días de estancia. */
  cama?: string;
  diasEstancia?: number;
  /** Externa: quién la mandó. */
  mandadaPor?: string;
  /**
   * La incapacidad (RT/EG): la de la consulta externa con que llegó o, en Piso, la abierta del
   * paciente (0965). «Prolongada» la calcula la app con el umbral del servicio, como en la cola.
   */
  incapacidad?: Incapacidad | null;
  material?: MaterialVista | null;
  sangre?: Sangre | null;
  /** Lo movió el moderador en la colegiada (E4B: `posterior` si fue después del cierre). */
  cambioEnColegiada?: {
    de: string;
    a: string;
    quien: string;
    cuando: string;
    posterior?: boolean;
  } | null;
  /** Compromisos pendientes de la colegiada sobre esta cirugía (E4B). */
  compromisos?: readonly CompromisoCirugia[];
  /**
   * Piso 0960: programado con laboratorios alterados («Programar de todos modos»): los textos para
   * el letrero rojo («Corregir Hb 9.5, menor de 10»).
   */
  labsAlterados?: readonly string[] | null;
  /**
   * Tablero colegiado (E4B): el servicio del hospital que opera (abreviatura y color; la
   * abreviatura identifica) y lo que solo se ve ahí.
   */
  colegiada?: CirugiaEnColegiada | null;
  /** Cambió después de publicar su día (Q3A): «Ahora 14:00 (antes 11:15)». */
  cambioTrasPublicar?: { texto: string } | null;
  /** Cerrada de un internado sin «¿Cómo sale?» (las de antes de 0964): se dice en su detalle. */
  faltaComoSale?: boolean;
  /** Su hoja quirúrgica ya se imprimió alguna vez: «Reimprimir hoja» (si no, «Imprimir hoja», 0972). */
  hojaImpresa?: boolean;
  notas?: string;
  version: number;
  /**
   * 1141: suspendida o cancelada que se ve atenuada en su lugar (solo hoy y días pasados). Solo
   * informativa: no ocupa el hueco ni cuenta para nada.
   */
  noRealizada?: NoRealizada | null;
}

/** Lo que se dice de una cirugía suspendida o cancelada en el tablero (1141). */
export interface NoRealizada {
  tipo: "suspendida" | "cancelada";
  /** «Material · falta de insumos». */
  causa: string;
  detalle: string | null;
  queFalta: string | null;
  /** Quién la registró y cuándo («18 dic 09:40»). */
  quien: string;
  cuando: string;
  /** La cirugía (para reprogramarla: es la misma, sin recapturar). */
  cirugiaId: string;
  /** Suspendida que todavía espera fecha. */
  reprogramable: boolean;
  /** Tablero colegiado: es del servicio de Argus de la sesión. En «Mi servicio», siempre. */
  delServicio: boolean;
}

/** Un compromiso de la junta sobre una cirugía (E4B). */
export interface CompromisoCirugia {
  texto: string;
  paraFecha: string;
  responsable: string;
}

/** Lo que una cirugía lleva solo en el tablero colegiado (E4B). */
export interface CirugiaEnColegiada {
  servicioId: string;
  abreviatura: string;
  servicio: string;
  /** Colores claro y oscuro del servicio ese día (sin choque con los de su sala). */
  claro: string;
  oscuro: string;
  /** Atenuada por un filtro (otro servicio, «mis cirugías») o en gris por «Resaltar mi servicio». */
  atenuada?: boolean;
  gris?: boolean;
  /** Cambio posterior al cierre. */
  cambioPosterior?: boolean;
  /** Compromisos pendientes (cuántos) y si alguno es de la sesión. */
  compromisos?: number;
  /** Hay una solicitud de cambio por resolver. */
  solicitud?: boolean;
}

export type ColaPorProgramar = "piso" | "externa" | "suspendidas";

/** Un paciente sin fecha en una de las colas. */
export interface PacienteCola {
  id: string;
  origen: OrigenCirugia;
  paciente: string;
  edad: number;
  nss: string;
  agregado: string;
  diagnostico: string;
  diagnosticoCie10: string;
  procedimiento: string;
  procedimientoCie9: string;
  /** Tratante (piso) o cirujano propuesto (externa). */
  cirujano: string;
  // Piso
  cama?: string;
  diasEstancia?: number;
  relojCaderaHoras?: number | null;
  urgencia?: boolean;
  // Consulta externa
  incapacidad?: Incapacidad | null;
  prioritaria?: boolean;
  ruta?: "ambulatoria" | "con_ingreso";
  enviadaEl?: string;
  mandadaPor?: string;
  protocolo?: ProtocoloExterna;
  archivos?: number;
  // Comunes
  material?: MaterialVista | null;
  /** Requiere material y aún no se pide (va a «Detenidos»). */
  requiereMaterial?: boolean;
  /** Piso: lo que contestó «¿Requiere material?» (true Sí, false No, null sin contestar). */
  materialRespuesta?: boolean | null;
  sangre?: Sangre | null;
  /** Tipo de sangre del expediente: la hoja de programar lo precarga. */
  tipoSangreExpediente?: Sangre["tipo"] | null;
  /** Avisos del protocolo que no detienen (analíticas anormales). */
  avisos?: readonly string[];
  /**
   * Piso 0960: «Programar de todos modos» con laboratorios alterados: sus textos (letrero rojo de
   * la hoja de programar; programar lleva la confirmación de quien programa).
   */
  labsAlterados?: readonly string[] | null;
  /** Pasó por «programar sin protocolo / de urgencia». */
  sinProtocolo?: { falta: readonly string[]; motivo: string; quien: string; cuando: string } | null;
  /** Detenido: no se programa por el camino normal. */
  detenido?: { titulo: string; detalle: string; porMaterial?: boolean } | null;
  /**
   * Piso (1138): a la cirugía que se va a crear le falta el código de la operación o del
   * diagnóstico; la hoja de programar lo pide (con su complemento) antes de dar fecha.
   */
  faltaCodigo?: { operacion: boolean; diagnostico: boolean } | null;
  /** Suspendida por reprogramar. */
  suspension?: {
    fecha: string;
    lugar: string;
    causa: string;
    falta: string;
    reprogramable: boolean;
  } | null;
}

export interface ColasTablero {
  piso: readonly PacienteCola[];
  externa: readonly PacienteCola[];
  suspendidas: readonly PacienteCola[];
}

/** Lo que el tablero necesita saber del servicio y de la unidad. */
export interface ContextoTablero {
  /** Hoy en la zona de la unidad (lo manda el servidor). */
  hoy: string;
  turnos: readonly HorarioTurno[];
  preparacionMin: number;
  /** Festivos vigentes de la unidad en el rango visible: fecha → nombre (no bloquean). */
  festivos: Readonly<Record<string, string>>;
  /** Días sin quirófano (excepción que cierra las salas: mantenimiento…): fecha → motivo. */
  sinQuirofano?: Readonly<Record<string, string>>;
  /**
   * Tramos del servicio según la base (`app.tablero_servicio`, claves de `claveTramo`). Sin él (la
   * muestra) vale lo que dice cada sala (`turnos`, `finDeSemana`).
   */
  tramos?: ReadonlySet<string>;
  vigencias: VigenciasMeses;
  esperaDiasHabiles: number;
  prolongadaDias: number;
  /** Solo jefe y suplente dan fecha. */
  puedeProgramar: boolean;
  /** Para la hoja de programar. */
  cirujanos: readonly string[];
  /** Ausencias para el aviso del cirujano: devuelve el texto o null. */
  ausenciaDe?: (cirujano: string, fecha: string) => string | null;
  /** Rango navegable (inclusive). */
  desde: string;
  hasta: string;
  /** «Ortopedia». */
  servicio: string;
  /**
   * Tablero colegiado (E4B): todas las salas del hospital. El dueño de cada tramo se ve en la celda
   * y en el hueco; solo se tocan los huecos donde la sesión puede cargar. Sin él, «Mi servicio».
   */
  colegiado?: OpcionesColegiado;
}

/** El dueño de un tramo a la vista (E4B): «Col.» / «Colegiada», «GIN» / «Ginecología». */
export interface DuenoTramo {
  corto: string;
  largo: string;
  clase: "propio" | "colegiada" | "disponible" | "ajeno";
  /** Cómo se llama el hueco: «Libre», «Disponible» o «Solo GIN». */
  hueco: string;
  claro?: string;
  oscuro?: string;
}

export interface OpcionesColegiado {
  dueno: (salaId: string, fecha: string, turno: TurnoQuirurgico) => DuenoTramo | null;
  huecoActivo: (l: {
    salaId: string;
    fecha: string;
    turno: TurnoQuirurgico;
    inicioMin: number;
  }) => boolean;
}

/** Un lugar en una sala del servicio. */
export interface LugarSala {
  fecha: string;
  salaId: string;
  inicioMin: number;
}

/** Lo que se manda al programar (hoja de programar). */
export interface DatosProgramar extends LugarSala {
  pacienteId: string;
  duracionMin: number;
  cirujano: string;
  sangre: Sangre | null;
  notas: string;
  /**
   * Piso: el material que se pide junto con programar (0980), si quien programa lo agregó o lo
   * cambió en la hoja; «» es «Material a medida». Sin él, el material no se toca.
   */
  material?: string;
  /** Piso (1138): el CIE-9 y su complemento, si al paciente le faltaba (la hoja lo pidió). */
  operacion?: { codigo: string; complemento: string };
  /** Piso (1138): el CIE-10 y su complemento, si la estancia no tenía código. */
  diagnostico?: { codigo: string; complemento: string };
}

/** Respuesta de una acción del tablero (la conexión real la da Q2A). */
export type ResultadoAccion =
  { ok: true; avisos?: readonly string[] } | { ok: false; mensaje: string };
