/**
 * «Mi servicio» por bloques (S0): los tipos compartidos por la base (1200–1205), la capa de datos
 * (`src/lib/datos/quirofano/mi-servicio/`) y las pantallas (`src/componentes/quirofano/mi-servicio/`).
 * Las lecturas de la base (`app.ms_semana`, `app.ms_mes`, `app.ms_cola`) ya devuelven estas formas.
 *
 * Mismo cálculo que la mesa de la colegiada (cadena, suma, extra, turno completo, minuto 59): los tipos
 * de turno y cirugía extienden los de `../mesa/tipos`.
 */
import type { Choque } from "@/lib/dominio/guardado";
import type { EstadoEnLista } from "@/lib/material/pedido";
import type { AlergiasQx } from "../alergias";
import type { PublicacionDia } from "../publicacion";
import type {
  CirugiaMesa,
  CodigoMesa,
  DonadoresDePiso,
  FaseMesa,
  PacienteMesa,
  ProtocoloMesa,
  ReglasMesa,
  ServicioMesa,
  Turno,
  TurnoMesa,
} from "../mesa/tipos";

export type EstadoChipMs = "programada" | "operada" | "suspendida" | "cancelada";

/** Un espacio (o el turno completo) que el dueño prestó a la mesa. */
export interface PrestamoMs {
  id: string;
  version: number;
  salaId: string;
  fecha: string;
  turno: Turno;
  espacio: number;
  turnoCompleto: boolean;
  prestadoEn: string;
  /** Nombre de quien prestó. */
  prestadoPor: string;
  /** null: «Prestado · libre en la mesa»; si no, «Prestado a <servicio>» con la cirugía en lectura. */
  tomado: {
    servicioHospitalId: string;
    /** 1220: siglas del servicio que lo apartó («Prestado a CG»). */
    abreviatura?: string | null;
    cirugia: Pick<CirugiaMesa, "paciente" | "codigo" | "complemento" | "inicio" | "fin">;
    apartadoEn: string;
    apartadoPor: string;
  } | null;
}

export interface CirugiaMs extends CirugiaMesa {
  cirugiaId: string;
  estadoChip: EstadoChipMs;
  origenCola: "piso" | "externa" | "urgencia";
  cama: string | null;
  subidaEn: string | null;
  colocadaEn: string | null;
  colocadaPor: string | null;
  sinCodigo: boolean;
  protocoloIncompleto: string[];
  hojaImpresa: boolean;
  publicada: boolean;
  /** Datos de la ficha (1230): solo en las del servicio. */
  diagnostico?: { codigo: string | null; texto: string } | null;
  cirujanoId?: string | null;
  sangre?: { paquetes: number; tipo: string } | null;
  /** Tipo de sangre del expediente (se precarga al pedir sangre). */
  tipoSangre?: string | null;
  notas?: string | null;
  /** Su material (1284), leído de una vez para toda la semana. */
  materialPedido?: EstadoEnLista;
  /** Cuándo vio su paciente esta fecha; si no la ha visto, nada. */
  vistaEn?: string;
  /** Pintada por adelantado (`adelanto.ts`): la base aún no confirma que quedó ahí. */
  guardando?: boolean;
}

export interface TurnoMs extends Omit<TurnoMesa, "espacios"> {
  /** El préstamo de Mi servicio (PrestamoMs) reemplaza al de la mesa (PrestamoEspacioMesa). */
  espacios: (Omit<TurnoMesa["espacios"][number], "cirugia" | "prestamo"> & {
    cirugia: CirugiaMs | null;
    prestamo: PrestamoMs | null;
  })[];
  /** Suspendidas y canceladas de hoy y días pasados (atenuadas junto a su turno; no ocupan ni suman). */
  noRealizadas: CirugiaMs[];
  /** La sala ofrece sus espacios libres a la mesa (al iniciar la junta). */
  ofrece: boolean;
  /** Cerrada por fecha (mantenimiento u otro motivo); si no abre por otra razón, «Sin turno». */
  cerrado?: boolean;
}

export interface SalaMs {
  id: string;
  nombre: string;
  orden: number;
  ofreceLibres: boolean;
}

/** Lo del servicio en salas de la colegiada (la franja «En la colegiada», solo lectura). */
export interface ColegiadaMs {
  programacionId: string;
  salaNombre: string;
  fecha: string;
  /** null: fuera de turno. */
  turno: Turno | null;
  inicio: string;
  fin: string;
  paciente: PacienteMesa;
  complemento: string;
  estado: CirugiaMesa["estado"];
  apartadaEn: string | null;
  apartadaPor: string | null;
  materialPedido?: EstadoEnLista;
  alergias?: AlergiasQx;
  /** Cuándo vio su paciente esta fecha; si no la ha visto, nada. */
  vistaEn?: string;
}

export interface LecturaMiServicio {
  lunes: string;
  dias: string[];
  hoy: string;
  zona: string;
  servicio: ServicioMesa;
  reglas: ReglasMesa & { tiempoSalaMin: number };
  salas: SalaMs[];
  turnos: TurnoMs[];
  franjaColegiada: ColegiadaMs[];
  fueraDeTurno: CirugiaMs[];
  /** fecha → nombre del festivo. */
  festivos: Record<string, string>;
  /** fecha → cuándo se publicó (la última versión). */
  publicados: Record<string, string>;
  faseJunta: FaseMesa;
  /** Las colegiadas que tocan la semana, cada una con los días que reparte (1469). */
  ciclos?: { desde: string; hasta: string; fase: FaseMesa }[];
  puedeProgramar: boolean;
  generadoEn: string;
  /** Días publicados de la semana, con su versión y lo que cambió después (S6). */
  publicaciones?: Record<string, PublicacionDia>;
}

/** Un punto del protocolo en la ficha de la cola (1496). `otro`: electro y radiografías que pide Piso. */
export interface PuntoFichaCola {
  punto: "laboratorios" | "vpo" | "vpa" | "otro";
  estado: "si" | "falta" | "no_pide";
  fecha: string | null;
  vence: string | null;
  /** Por qué falta, con las palabras de Piso o de la suspensión. */
  textos: string[];
}

/** Los detalles que se abren desde la cola (app.ms_cola, 1496). */
export interface FichaCola {
  agregado: string | null;
  cie10: string | null;
  diagnostico: string;
  puntos: PuntoFichaCola[] | null;
  /** Paquetes de sangre que se pidieron; null, no se pidió. */
  sangre: number | null;
  /** En Piso ya llegó uno, o los confirmaron sin decir cuántos. */
  sangreLista?: boolean;
  /** Lo que cuenta Piso (1515); null, no los ha pedido. */
  donadoresPiso?: DonadoresDePiso | null;
}

export interface ItemColaMs {
  ref: { tipo: "estancia" | "cirugia"; id: string };
  /** Suspendidas: su paciente en Piso, si está internado. */
  estanciaId?: string | null;
  /** Piso: cuántas cirugías se le han hecho en este internamiento. */
  cirugiasPrevias?: number;
  version: number;
  cola: "piso" | "externa" | "suspendidas";
  paciente: PacienteMesa;
  cama: string | null;
  diasEstancia: number | null;
  codigo: string | null;
  complemento: string;
  /** Complemento del diagnóstico (nunca el nombre del catálogo); null si no se escribió. */
  diagnostico?: string | null;
  duracionMin: number | null;
  duracionSugeridaMin: number;
  protocolo: ProtocoloMesa;
  detenido: { titulo: string; detalle: string } | null;
  /** `motivo` null: «Programar sin protocolo quirúrgico» (1510), que no lo lleva. */
  sinProtocolo: { motivo: string | null; quien?: string | null; falta: string[] } | null;
  labsAlterados: boolean;
  material: "no_requiere" | "pedido" | "falta_pedir" | "sin_contestar" | "confirmado";
  /** Su material (1284), leído de una vez para toda la cola. */
  materialPedido?: EstadoEnLista;
  /** La cola no las enseña: son para pintar la cirugía en cuanto se suelta en su lugar. */
  alergias?: AlergiasQx;
  sinCodigo: boolean;
  incapacidad: "RT" | "EG" | null;
  esperaDias: number | null;
  posicion: number | null;
  subidaEn: string | null;
  urgente: boolean;
  /** Externa: la marcó la jefatura (1495). */
  prioritaria?: boolean;
  /** Sin ella, una copia guardada de antes de 1496. */
  ficha?: FichaCola;
  /** Piso: horas del reloj de cadera, si aplica. */
  relojHoras?: number | null;
  /** Suspendidas: cuándo, por qué y qué falta. */
  suspension?: { fecha: string; causa: string; falta: string | null } | null;
}

/** La cola «Por programar» (app.ms_cola), en el orden de siempre de cada pestaña. */
export interface ColaMs {
  piso: ItemColaMs[];
  externa: ItemColaMs[];
  suspendidas: ItemColaMs[];
}

/** Un día del Mes (app.ms_mes). */
export interface DiaMesMs {
  fecha: string;
  cirugias: number;
  libres: number;
  festivo: string | null;
  publicado: boolean;
  /** Lo ocupado de cada turno (0–100, 1301); sin dato, ninguna sala propia lo abre. */
  ocupacion: Partial<Record<Turno, number>>;
}

export type LugarMs = {
  salaId: string;
  fecha: string;
  turno: Turno;
  espacio: number;
  completo?: boolean;
};

/** Los códigos de la mesa y los propios de la sala propia (pistas de la base). */
export type CodigoMs =
  | CodigoMesa
  | "no_propia"
  | "cerrada"
  | "pasado"
  | "prestado"
  | "tomado"
  | "junta"
  | "no_vacio"
  | "festivo"
  | "protocolo"
  | "sin_protocolo"
  | "labs_alterados"
  | "material"
  | "procedimiento"
  | "diagnostico";

export type ResultadoMs<T = object> =
  | ({ ok: true; avisos: string[] } & T)
  | {
      ok: false;
      mensaje: string;
      codigo: CodigoMs | null;
      pista?: string | null;
      /** Otra persona ya cambió ese dato: qué hay, quién y cuándo. */
      choque?: Choque | null;
    };
