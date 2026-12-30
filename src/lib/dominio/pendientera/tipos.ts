/**
 * Tipos del modo pendientes (pendientera inteligente, etapa 2; Pieza 2 de
 * docs/propuestas/pase-de-visita-modo-pendientes-y-secciones.md). Todo puro: el estado del piso y
 * de las tomas llega en la entrada; nada lee el reloj.
 */
import type { NodoHilo } from "../censo/hilo";
import type { SiguientePaso } from "../censo/siguiente-paso";
import type { FormatoCiclo, TiempoPendiente } from "../censo/ciclo";
import type { TipoPendiente } from "../censo/tipos";

/** Dónde se hace una tarea: sentado (se imprime o se captura), caminando, o cualquiera. */
export type LugarTarea = "escritorio" | "recorrido" | "ambos";
/** Aparato desde el que trabaja una persona (decide lo que se le ofrece primero). */
export type Dispositivo = "telefono" | "computadora";

/** Una persona breve (como las devuelve la base). */
export interface Persona {
  id: string;
  nombre: string;
  grado?: string | null;
}

/** Un pendiente abierto, con lo que el orden necesita saber de él. */
export interface PendienteDelPiso {
  id: string;
  tipo: TipoPendiente;
  /** Como se lee ahora (según su tiempo: «Recabar laboratorios»). */
  texto: string;
  descripcion: string | null;
  /** Nacimiento: mide la antigüedad (no cambia al tomar, posponer ni deshacer). */
  nacioEn: string;
  /** «pedir» (falta imprimir la solicitud), «recabar» (se espera el resultado) o null. */
  tiempo: TiempoPendiente | null;
  /** Hoja que se imprime en su primer tiempo. */
  formato: FormatoCiclo | null;
  /** Primer tiempo cumplido: quién y cuándo (relevo: «Dra. Pech las acaba de imprimir»). */
  solicitud: { desde: string; por: Persona | null; impresa: boolean } | null;
  /** Su lugar en el hilo de una VPO/VPA viva (0462): fase, dueño y pelota. */
  hilo: NodoHilo | null;
  delJefe: boolean;
  /** Prioritario del jefe activo: va aparte (la cola del jefe), nunca en el puntaje. */
  prioritario: boolean;
  /** «Cerrar la cirugía» de Quirófano (p1): la cirugía; se cumple en su cierre, no se palomea. */
  cirugiaPorCerrar?: string | null;
  /** Interconsulta que hoy detiene «Listo para programar» (1507): pesa como lo del protocolo. */
  detieneProtocolo?: boolean;
}

/** Un paciente del piso, con lo que el orden necesita saber de él. */
export interface PacienteDelPiso {
  estanciaId: string;
  cama: string | null;
  nombre: string;
  /** «64 a · fractura de tobillo izquierdo». */
  detalle: string | null;
  grave: boolean;
  /** Espera cama (urgencias, recuperación): su protocolo no avanza ahí. */
  enEspera: boolean;
  /** «urgencias», «recuperación»… */
  lugarEspera: string | null;
  esperaDesde: string | null;
  esperaPasaUmbral: boolean;
  /** Fuera de la unidad ahora (estudio, quirófano…): lo de pie de cama no se puede. */
  fuera: boolean;
  /** Cama de otro servicio (otro piso). */
  camaAjena: boolean;
  /** Quirúrgico al que le falta algo para estar listo para programar. */
  noListo: boolean;
  /** Cuántas cosas le faltan para estar listo (sin contar dos veces lo mismo). */
  faltan: number;
  /** Prealta, listo para alta o alta demorada: lo suyo acerca un egreso. */
  porEgresar: boolean;
  /** Operado: lo que decide su salida (Hb, Rx de control) acerca un egreso. */
  operado: boolean;
  siguientePaso: SiguientePaso;
  pendientes: PendienteDelPiso[];
}

/** Una toma del modo (app.modo_estado). */
export interface TomaModo {
  pendienteId: string;
  estanciaId: string;
  tanda: string;
  persona: Persona;
  tomadaEn: string;
  ultimoAvanceEn: string;
  soltadaEn: string | null;
  soltadaMotivo: string | null;
  /** Calculado por la base al leer: sin soltar, abierto y con avance en los últimos 45 min. */
  vigente: boolean;
}

export type MotivoNoSePudoModo =
  | "paciente_en_estudio"
  | "sin_acceso_venoso"
  | "sin_material"
  | "espera_resultado"
  | "paciente_no_acepta"
  | "falta_otro_servicio"
  | "otro";

export interface AplazamientoModo {
  pendienteId: string;
  estanciaId: string;
  clase: "mas_tarde" | "no_se_pudo";
  motivo: MotivoNoSePudoModo | null;
  nota: string | null;
  en: string;
  persona: Persona;
}

export interface PresenciaModo {
  persona: Persona;
  dispositivo: Dispositivo;
  activaDesde: string;
  vistoEn: string;
}

/** Lo que la base sabe del modo (app.modo_estado). */
export interface EstadoModo {
  generadoEn: string;
  yo: string | null;
  soyResidente: boolean;
  tomas: TomaModo[];
  aplazamientos: AplazamientoModo[];
  presencias: PresenciaModo[];
  hechosHoy: number;
  ajustes: AjustesModo;
}

export interface AjustesModo {
  liberarMin: number;
  siguesMin: number;
  masTardeMin: number;
  atoradoVeces: number;
  tandaMax: number;
}

/**
 * Horarios reales del hospital (hasta qué hora recibe laboratorio, ventanilla, rayos X…). NO
 * EXISTEN todavía (los dicta Ángel; docs/decisiones/2026-12-03-cierre-de-piso.md): el modo no
 * inventa ninguno, no muestra cuentas regresivas y no suma puntos por horario. Este es el punto
 * donde entran cuando haya configuración: `null` = sin horarios.
 */
export interface HorariosDelServicio {
  /** Por clase de tarea («imprimir:estudios», «recabar»…): hora local en que cierra, «09:00». */
  cierres: Record<string, string>;
}

/** Una tarea del modo: un pendiente o un paso del paciente que no es pendiente (egresar…). */
export interface Tarea {
  /** Id del pendiente, o «paso:<estancia>:<acción>». */
  id: string;
  pendiente: PendienteDelPiso | null;
  paciente: PacienteDelPiso;
  /** Lo que se hace, en verbo («Imprimir solicitud de laboratorio», «Curación»). */
  titulo: string;
  /** Clase para juntar en tandas («imprimir:estudios», «recabar:laboratorios», «paciente»). */
  clase: string;
  lugar: LugarTarea;
  /** Se junta por clase (trámites, impresiones, tomas) o por paciente (lo de pie de cama). */
  agrupa: "clase" | "paciente";
  /** Puntos (no se muestran nunca) y las familias que los aportaron, para las razones. */
  puntos: number;
  aportes: Aporte[];
}

export type Familia =
  | "clinica"
  | "cirugia"
  | "camas"
  | "urgencias"
  | "equipo"
  | "jefe"
  | "antiguedad"
  | "lugar"
  | "espera";

export interface Aporte {
  familia: Familia;
  /** Qué factor («unico», «destraba», «revaloracion», «grave»…). */
  factor: string;
  puntos: number;
}

/** Varias tareas que conviene hacer juntas. */
export interface Tanda {
  clave: string;
  /** «Imprimir 4 solicitudes de laboratorio», «Curación en la 307». */
  titulo: string;
  /** «Camas 301, 302, 305 y 307.» */
  donde: string;
  tareas: Tarea[];
  puntos: number;
  lugar: LugarTarea;
  /** El porqué, en tres líneas como máximo, con palabras del servicio. */
  razones: string[];
}
