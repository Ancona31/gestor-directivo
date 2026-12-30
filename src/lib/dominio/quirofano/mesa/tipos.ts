/**
 * Mesa de la colegiada (modelo de bloques): los tipos compartidos por la base (1150–1156), la capa
 * de datos (`src/lib/datos/quirofano/mesa/`) y las pantallas (`src/componentes/quirofano/mesa/`).
 * Las lecturas de la base ya devuelven estas formas (llaves en camelCase).
 *
 * Minutos: desde las 00:00 del día quirúrgico (`fecha`); ≥ 1440 es del día siguiente (nocturno).
 */
import type { AlergiasQx } from "../alergias";
import type { DonadoresPaciente } from "@/lib/dominio/censo/donadores";
import type { Choque } from "@/lib/dominio/guardado";

export type Turno = "matutino" | "vespertino" | "nocturno";
export type Jornada = "entre_semana" | "acumulada";
export type FaseMesa =
  "por_abrir" | "carga" | "en_sesion" | "congelada" | "pausada" | "cerrada" | "sin_ciclo";
export type RolMesa = "moderador" | "jefe" | "apoyo" | "lector";
export type EstadoLugar = "apartado" | "propuesto" | "confirmado" | "por_autorizar";
export type AccionPorAutorizar = "apartar" | "mover" | "liberar";
/**
 * Una cirugía de la cola. `cirugia`: de Argus, de consulta externa; `estancia`: de Argus, de Piso
 * (la cola de Piso es por paciente); `pendiente`: pendiente de la colegiada de un servicio sin Argus.
 */
export type TipoRef = "cirugia" | "estancia" | "pendiente";
export type RefCirugia = { tipo: TipoRef; id: string };

/** «HH:MM». */
export interface HorarioTurno {
  papelInicio: string;
  papelFin: string;
  primera: string;
  fin: string;
  segundo: string;
}
/** Normalizado a minutos: P primera, F fin aprovechable, S «2.º no antes de», L = F − P. */
export interface HorarioMin {
  papel0: number;
  papel1: number;
  P: number;
  F: number;
  S: number;
  L: number;
}
export interface ReglasMesa {
  espaciosPorTurno: number;
  extraSiSobranMin: number;
}
export interface ServicioMesa {
  id: string;
  abreviatura: string;
  nombre: string;
  color: number;
  icono: string | null;
  opera: boolean;
  respondeCompromisos: boolean;
  version?: number;
}
export type MaterialMesa = "no_requiere" | "confirmado" | "sin_confirmar";
/** Los paquetes que pidió Piso y los que llegaron, con la cuenta de Piso (`dominio/censo/donadores`). */
export type DonadoresDePiso = Omit<DonadoresPaciente, "abiertos">;
export interface ProtocoloMesa {
  completo: boolean;
  falta: string[];
  vpo: boolean | null;
  vpa: boolean | null;
  labs: boolean | null;
  /** Las palomitas de protocolo se editan (solo pendientes de servicios sin Piso). */
  editable: boolean;
  /** Donación de hemocomponentes: cumplida con ≥ 1; no cuenta para «completo». */
  donadores: 0 | 1 | 2;
  /** Lo que cuenta Piso de sus donadores (1512): solo a su servicio, y si se pidieron. */
  donadoresPiso?: DonadoresDePiso | null;
  material: MaterialMesa;
}
export interface PacienteMesa {
  /** Solo el moderador y el servicio dueño. */
  nombre: string | null;
  iniciales: string;
  edad: number | null;
  nss: string | null;
}
export type OrigenLugar = "mi_servicio" | "apartado" | "junta" | "extemporaneo";
export type Aceptacion = "pendiente" | "aceptada" | "desacuerdo";
export interface CirugiaMesa {
  programacionId: string;
  version: number;
  ref: RefCirugia;
  servicioHospitalId: string;
  paciente: PacienteMesa;
  codigo: string | null;
  complemento: string;
  cirujano: string | null;
  duracionMin: number;
  inicio: string;
  fin: string;
  inicioMin: number;
  finMin: number;
  estado: EstadoLugar;
  origen: OrigenLugar;
  aceptacion: Aceptacion | null;
  porAutorizar: AccionPorAutorizar | null;
  forzada: boolean;
  /** 1484: ya se operó. Sin requisitos por cumplir, y su lugar ya no se cambia. */
  operada?: boolean;
  horaFija: boolean;
  turnoCompleto: boolean;
  protocolo: ProtocoloMesa;
  pediatrico: boolean;
  avisos: string[];
  cedidaA: string | null;
  salaId: string;
  fecha: string;
  turno: Turno | null;
  espacio: number | null;
  /** 1204: cuándo entró a la cola de su servicio (Mi servicio por bloques). */
  subidaEn?: string | null;
  /** 1204: la última vez que recibió lugar (apartar, programar, mover) y quién (nombre). */
  colocadaEn?: string | null;
  colocadaPor?: string | null;
  /** Solo en las del servicio de quien mira; sin valor, no se enseñan. */
  alergias?: AlergiasQx;
  /** 1498: quien mira la programó (o le dio su lugar). */
  laProgramaste?: boolean;
  /** 1498: lo que decía el procedimiento antes de la última corrección. */
  correccion?: { codigo: string; texto: string; por: string | null; en: string } | null;
  /** 1498: ya se pidió su material, o ya se imprimió su hoja. */
  revisar?: { material: boolean; hoja: boolean } | null;
}
/** 1204: el préstamo de un espacio de una sala propia (lo presta su dueño a la mesa). */
export interface PrestamoEspacioMesa {
  id: string;
  /** El dueño (quien presta). */
  servicioHospitalId: string;
  completo: boolean;
  tomado: boolean;
  /** 1220: lo que reserva en la cadena mientras nadie lo toma (el tiempo de sala de fábrica). */
  reservaMin?: number | null;
}
export interface BloqueoMesa {
  programacionId: string;
  duracionMin: number;
}
export interface EspacioMesa {
  espacio: number;
  extra: boolean;
  cirugia: CirugiaMesa | null;
  bloqueo: BloqueoMesa | null;
  inicioMin: number | null;
  finMin: number | null;
  /** 1204: prestado por el dueño de la sala propia (libre o tomado). */
  prestamo?: PrestamoEspacioMesa | null;
}
export interface TurnoMesa {
  salaId: string;
  fecha: string;
  turno: Turno;
  jornada: Jornada;
  abierto: boolean;
  /**
   * El dueño del tramo en «Mi servicio» (sala fija o casilla de un servicio que no ofrece sus
   * huecos). Desde 1186 ya NO limita quién aparta: solo marca el propio tramo de un jefe (cambia
   * directo después del cierre). Quién aparta lo deciden `permitidos`.
   */
  soloServicioHospitalId: string | null;
  /** Los chips «Servicios que pueden usarla» de la sala; null = todos (1186: la única regla). */
  permitidos: string[] | null;
  horario: HorarioMin;
  espacios: EspacioMesa[];
  extraLibre: number | null;
  turnoCompleto: boolean;
  quedanMin: number;
  /** 1204: el servicio dueño si es sala propia (chips de un solo servicio); null = colegiada. */
  propiaDe?: string | null;
  /** 1204: la sala propia ofrece sus espacios libres. */
  ofrecido?: boolean;
  /** 1204: … y la fase ya los abre en la mesa (en sesión, congelada o cerrada). */
  ofrecidoAbierto?: boolean;
  /** 1204: los préstamos vivos del turno. */
  prestados?: { espacio: number; completo: boolean; tomado: boolean }[];
}
export interface PeticionMesa {
  id: string;
  programacionId: string;
  pideServicioHospitalId: string;
  aServicioHospitalId: string;
  cirugia: Pick<CirugiaMesa, "paciente" | "codigo" | "complemento" | "duracionMin">;
  destinoTexto: string | null;
  estado: "pendiente" | "aceptada" | "rechazada" | "caducada";
  aviso?: string | null;
}
export interface CicloMesa {
  id: string;
  version: number;
  juntaEn: string;
  limiteEn: string;
  cerradaEn: string | null;
  desde: string;
  hasta: string;
}
export interface SalaMesa {
  id: string;
  nombre: string;
  orden: number;
}
export interface LecturaMesa {
  lunes: string;
  dias: string[];
  fase: FaseMesa;
  /** La de cabecera: la que está en junta, luego la que está en carga y al final la última cerrada. */
  ciclo: CicloMesa | null;
  /** Todas las que tocan la semana: con los días de viernes a jueves son dos (1469). */
  ciclos?: (CicloMesa & { fase: FaseMesa })[];
  rol: RolMesa;
  miServicioHospitalId: string | null;
  reglas: ReglasMesa;
  salas: SalaMesa[];
  turnos: TurnoMesa[];
  servicios: ServicioMesa[];
  fueraDeTurno: CirugiaMesa[];
  peticiones: PeticionMesa[];
  porAutorizar: number;
  presentes: number;
  generadoEn: string;
}
export interface ItemCola {
  ref: RefCirugia;
  version: number;
  servicioHospitalId: string;
  paciente: PacienteMesa;
  codigo: string | null;
  complemento: string;
  cirujano: string | null;
  /** La guardada (pendiente o la que se eligió); nula en Argus si nunca se puso. */
  duracionMin: number | null;
  duracionSugeridaMin: number;
  protocolo: ProtocoloMesa;
  pediatrico: boolean;
  urgente: boolean;
  adelantada: boolean;
  esperaDias: number;
  subidaEn: string;
  /** A la vista del moderador (pendientes siempre; Argus cuando su jefe la sube). */
  subida?: boolean;
  /** 1185: lo que le falta para apartarse (se pide en la mesa antes de apartar). */
  faltaCodigo?: { operacion: boolean; diagnostico: boolean };
  /** 1204: la última vez que recibió lugar y quién (si ya lo tuvo). */
  colocadaEn?: string | null;
  colocadaPor?: string | null;
  /** 1455: está suspendida; apartarla la reprograma. La causa y lo que falta, solo si es del servicio de quien mira. */
  suspendida?: Suspendida | null;
}
export interface Suspendida {
  fecha: string | null;
  causa: string | null;
  falta: string | null;
}
export interface FilaEquilibrio {
  servicioHospitalId: string;
  espacios: number;
  pendientes: number;
  pctEspacios: number;
  pctPendientes: number;
}
export interface SolicitudPorAutorizar {
  id: string;
  accion: AccionPorAutorizar;
  programacionId: string;
  servicioHospitalId: string;
  de: string | null;
  a: string | null;
  quien: string;
  cuando: string;
  cirugia?: CirugiaMesa;
}
export interface CompromisoMesa {
  id: string;
  version: number;
  general: boolean;
  programacionId: string | null;
  responsableServicioHospitalId: string;
  responsablePersona: string | null;
  texto: string;
  paraFecha: string;
  estado: "pendiente" | "cumplido" | "no_cumplido";
  cicloId?: string;
  cirugia: Pick<CirugiaMesa, "paciente" | "codigo" | "complemento" | "servicioHospitalId"> | null;
}
export interface PresenteMesa {
  personalId: string;
  nombre: string;
  cargo: string | null;
  servicio: string | null;
  origen: "app" | "moderador" | "alta_en_junta";
  presente: boolean;
  hora: string;
}
export interface DiaMes {
  fecha: string;
  libres: number;
  porServicio: Record<string, number>;
}
export interface BandejaMesa {
  porAutorizar: SolicitudPorAutorizar[];
  mePiden: PeticionMesa[];
  propuestas: CirugiaMesa[];
}
export interface CompromisosMesa {
  cicloId: string | null;
  actuales: CompromisoMesa[];
  pasados: CompromisoMesa[];
}
/** Una cirugía en el acta (con su lugar y su hora). */
export interface CirugiaActa {
  fecha: string;
  sala: string;
  turno: Turno;
  horario: string;
  duracionMin?: number;
  paciente: string | null;
  iniciales?: string;
  codigo: string | null;
  complemento: string;
  /** 1257 (acta versión 2); faltan en las actas de antes. */
  salaId?: string;
  inicioMin?: number;
  edad?: number | null;
  cirujano?: string | null;
  turnoCompleto?: boolean;
}
/** Lo que quedó en la cola, sin lugar. */
export interface FueraActa {
  iniciales: string;
  codigo: string | null;
  complemento: string;
  subidaEn: string | null;
}
/**
 * El acta de la junta (1155 en vivo; 1175: congelada al cerrar en `colegiada_actas.contenido.mesa`).
 * Sin suspendidas ni operadas.
 */
export interface ActaMesa {
  /** El acta guardada (tras el cierre); null antes de cerrar. */
  actaId?: string | null;
  /** true: lo congelado al cerrar; false: la vista previa en vivo. */
  congelada?: boolean;
  /** 2 desde 1257 (con anexo semanal); 1: de antes, se muestra e imprime como siempre. */
  version?: number;
  /** 1257: los turnos que abren en los días que reparte. Lo que no está, cerrado. */
  turnos?: { fecha: string; salaId: string; turno: Turno }[];
  encabezado: {
    hospital: string;
    numero: string | null;
    semana: string;
    desde: string;
    hasta: string;
    juntaEn: string;
    cerradaEn: string | null;
    zona: string;
    moderador?: string | null;
  };
  servicios?: { id: string; abreviatura: string; nombre: string; opera: boolean }[];
  salas?: { id: string; nombre: string }[];
  asistentes: {
    nombre: string;
    cargo: string | null;
    servicio: string | null;
    origen: PresenteMesa["origen"];
  }[];
  compromisosPasados: CompromisoMesa[];
  cirugias: {
    servicioHospitalId: string;
    servicio: string;
    nombre?: string;
    conteo: number;
    lista: CirugiaActa[];
  }[];
  semana: {
    fecha: string;
    salaId: string;
    sala: string;
    turno: Turno;
    espacio: number;
    turnoCompleto: boolean;
    servicio: string;
  }[];
  cesiones: string[];
  desacuerdos: string[];
  compromisosNuevos: CompromisoMesa[];
  fuera: {
    servicioHospitalId: string;
    servicio: string;
    nombre?: string;
    conteo: number;
    lista?: FueraActa[];
  }[];
  firmas: string[];
}
/** Un aviso de la mesa dentro de la app (1175, `app.mesa_avisos`). */
export interface AvisoMesa {
  id: string;
  tipo: string;
  titulo: string;
  cuerpo: string | null;
  creadoEn: string;
  solicitudId: string | null;
  /** Al moderador: piden algo después del cierre y aún espera. */
  porAutorizar: boolean;
  /** El de las 14:00 (`mesa_oficial`, 1247): el primer día por liberar. */
  dia?: string | null;
}
export interface HorarioConfigurado {
  jornada: Jornada;
  turno: Turno;
  horario: HorarioTurno;
  deFabrica?: boolean;
  version: number | null;
}
export interface ConfiguracionMesa {
  puedeEditar: boolean;
  /** `tiempoSalaMin`: tiempo de sala de fábrica (1225; falta en lecturas viejas → 120). */
  reglas: ReglasMesa & { version: number | null; tiempoSalaMin?: number };
  servicios: ServicioMesa[];
  hospital: HorarioConfigurado[];
  salas: { salaId: string; nombre: string; propio: boolean; horarios: HorarioConfigurado[] }[];
  /** La zona del hospital (1425). */
  zona: string;
}

export type CodigoMesa =
  | "sin_permiso"
  | "conflicto"
  | "no_existe"
  | "datos"
  | "regla"
  | "ocupado"
  | "no_cabe"
  | "confirmar_forzar";

export type ResultadoMesa<T = object> =
  | ({ ok: true; avisos: string[] } & T)
  | {
      ok: false;
      mensaje: string;
      codigo: CodigoMesa | null;
      pista?: string | null;
      /** Otra persona ya cambió ese dato: qué hay, quién y cuándo. */
      choque?: Choque | null;
      /** Los nombres del catálogo de los códigos que chocan, por código; solo para enseñarlos. */
      nombres?: Record<string, string>;
    };
