/**
 * Mesa de la colegiada (modelo de bloques): los tipos compartidos por la base (1150–1156), la capa
 * de datos (`src/lib/datos/quirofano/mesa/`) y las pantallas (`src/componentes/quirofano/mesa/`).
 * Las lecturas de la base ya devuelven estas formas (llaves en camelCase).
 *
 * Minutos: desde las 00:00 del día quirúrgico (`fecha`); ≥ 1440 es del día siguiente (nocturno).
 */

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
}
export interface TurnoMesa {
  salaId: string;
  fecha: string;
  turno: Turno;
  jornada: Jornada;
  abierto: boolean;
  soloServicioHospitalId: string | null;
  permitidos: string[] | null;
  horario: HorarioMin;
  espacios: EspacioMesa[];
  extraLibre: number | null;
  turnoCompleto: boolean;
  quedanMin: number;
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
  ciclo: CicloMesa | null;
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
export interface FilaOficial {
  fecha: string;
  salaId: string;
  sala: string;
  salaOrden: number;
  turno: Turno;
  horario: string;
  inicio: string;
  servicio: string;
  servicioHospitalId: string;
  paciente: string | null;
  nss: string | null;
  codigo: string | null;
  complemento: string;
  cirujano: string | null;
  duracionMin: number;
  porAutorizar: AccionPorAutorizar | null;
}
export interface OficialMesa {
  semana: string;
  hospital: string;
  ultimaImpresion: { id: string; en: string; por: string | null } | null;
  cambiosDesde: number;
  filas: FilaOficial[];
}
export interface ActaMesa {
  encabezado: {
    hospital: string;
    numero: string | null;
    semana: string;
    desde: string;
    hasta: string;
    juntaEn: string;
    cerradaEn: string | null;
    zona: string;
  };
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
    conteo: number;
    lista: {
      fecha: string;
      sala: string;
      turno: Turno;
      horario: string;
      paciente: string | null;
      codigo: string | null;
      complemento: string;
    }[];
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
  fuera: { servicioHospitalId: string; servicio: string; conteo: number }[];
  firmas: string[];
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
  reglas: ReglasMesa & { version: number | null };
  servicios: ServicioMesa[];
  hospital: HorarioConfigurado[];
  salas: { salaId: string; nombre: string; propio: boolean; horarios: HorarioConfigurado[] }[];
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
  | { ok: false; mensaje: string; codigo: CodigoMesa | null; pista?: string | null };
