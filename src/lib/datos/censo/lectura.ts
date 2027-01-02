/**
 * Lectura del censo del día en una sola llamada (`app.censo_del_dia()`, 0043): respeta la RLS
 * de la sesión. `armarCenso` le agrega lo que deducen las reglas puras (src/lib/dominio/censo):
 * número de paciente, estado efectivo, siguiente paso, alertas de laboratorio y de tiempo,
 * reloj de cadera, sugerencia de Hb posquirúrgica y contadores del encabezado. Es todo lo que
 * necesitan las vistas lista, tabla y tablero, la entrega de guardia y el impreso.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { GuardiaEn } from "@/lib/datos/guardias";
import type { QuirofanoEnPiso } from "@/lib/dominio/censo/quirofano-en-piso";
import { leerDonadores } from "./donadores";
import { leerQuirofanoEnPiso } from "./quirofano-en-piso";
import {
  motivoVigente,
  alertaTiempoEnEstado,
  alertasLaboratorio,
  faltaActualizacionHoy,
  ambulanciaSugerida,
  avisosProgramacion,
  avisosDelProtocolo,
  conValoracionesQueFaltan,
  sugerenciaReprogramar,
  diagnosticoHbControl,
  textoSuplencia,
  type EntregaDeGuardiaCrudo,
  type HoyEnElPisoCrudo,
  type PendientesAntiguosCrudo,
  diasCamaPerdidos,
  estadoDelPaciente,
  estanciaProlongada,
  normalizarConfig,
  relojMeta,
  inicioRelojMeta,
  siguientePaso,
  sinContestarDe,
  sugerirHbPosquirurgica,
  textoPendiente,
  asignacionesPorPendiente,
  hojasRegresadasPorPendiente,
  solicitudesPorPendiente,
  hilosDeValoracion,
  motivoDelEstado,
  SIN_HILOS,
  altasDesdeBase,
  demorasDesdeBase,
  donadoresDesdeBase,
  porCompletarDesdeBase,
  type AltaIniciada,
  type DemoraDeAlta,
  type DonadoresPaciente,
  type HilosDeValoracion,
  ETIQUETA_ESTADO,
  type HojaRegresada,
  type SolicitudPendiente,
  type AsignacionPendiente,
  type AlertaLab,
  type AlertaTiempo,
  type CensoCrudo,
  type CirugiaDiaPrevio,
  type ConfigCenso,
  type ContadoresEncabezado,
  type EgresoDelDia,
  type EgresosDeHoy,
  type EstadoVisible,
  type FilaCenso,
  type IngresoPorCompletar,
  type PreguntaAntecedente,
  type RelojMeta,
  type SiguientePaso,
} from "@/lib/dominio/censo";
import {
  leerPrioritarios as leerPrioritariosCrudo,
  prioritariosPorPendiente,
  SIN_PRIORITARIOS,
  type LecturaPrioritarios,
  type Prioritario,
} from "@/lib/dominio/prioritarios";
import { errorCenso } from "./errores";
import { normalizarConfigLabs, type ConfigLabs } from "@/lib/dominio/historico-labs";
import { esRecienIngresado } from "@/lib/dominio/corte-guardia";
import { esUuid } from "@/lib/archivos/ids";
import { leerVistosDe } from "@/lib/datos/pase";
import { censoDeTodos } from "./de-todos";
import { conFaltasDelIngreso, leerIngresosPorCompletar } from "./por-completar";
import {
  leerAntecedentesSinContestar,
  sinContestarDesdeBase,
  type SinContestar,
} from "./sin-contestar";

/** Lo de un paciente que no depende de los demás: lo que trae `leerCensoDelDia` con lista. */
export interface PacienteSuelto extends FilaCenso {
  /**
   * Estado como se ve (prealta vencida → listo para alta; listo sin semáforo verde → recién
   * ingresado → «Completar protocolo»). «Recién ingresado» es la marca `recienIngresado`.
   * Para mandar a la base, `estadoGuardado` (reglas.ts).
   */
  estadoEfectivo: EstadoVisible;
  /** `estado_motivo` como está en la base, para corregirlo (1431). */
  motivoGuardado?: string | null;
  siguientePaso: SiguientePaso;
  alertasLab: AlertaLab[];
  alertaTiempo: AlertaTiempo | null;
  estanciaProlongada: boolean;
  /** Días de estancia por arriba de lo esperado para el diagnóstico. */
  estanciaMayorQueEsperada: boolean;
  relojMeta: RelojMeta | null;
  sugerirHbPosquirurgica: boolean;
  diasCamaPerdidos: number;
  /** Alergias o anticoagulante: ícono rojo siempre visible. */
  alertaRoja: boolean;
  /** Textos de la burbuja de pendientes, en orden. */
  pendientesTexto: string[];
  /** A cargo de otro servicio sin la actualización de hoy. */
  faltaActualizacionHoy: boolean;
  /** Lo que viaja a la programación: Hb < 10 y comentarios de VPO/VPA (app.avisos_programacion). */
  avisosProgramacion: string[];
  /**
   * Analíticas fuera de rango que AVISAN y no bloquean, con su número
   * y su umbral: «Plaquetas 132 mil, menor de 150 mil» (app.protocolo_juicio, 0640).
   */
  avisosProtocolo: string[];
  /**
   * Programado al que después le salió algo serio (no apto, grave, valor rojo): sigue «Programado»
   * y la tarjeta lo dice en un renglón. Calculado al leer; nunca un estado.
   */
  sugerirReprogramar: string | null;
  /** Tratante temporal (modo "rol al asignar cama", sin cama todavía). */
  tratanteTemporal: boolean;
  /** Hasta cuándo puede anular el ingreso quien lo hizo (o el jefe). */
  anulableHasta: string | null;
  ambulanciaSugerida: boolean;
  /** "Operó Dr. X en suplencia de Dr. Y" o null. */
  suplenciaTexto: string | null;
  /**
   * Marca «Recién ingresado» (Ángel, 4 dic): lo que resta de su día de guardia más el siguiente,
   * en la zona de la unidad (`esRecienIngresado`). Convive con el estado.
   */
  recienIngresado: boolean;
  /** Alergias, crónicas o anticoagulante que nadie ha contestado (`sinContestarDe`); undefined: no se sabe. */
  antecedentes_sin_contestar: PreguntaAntecedente[] | undefined;
  /** Cuándo se leyó, si fue después que los demás (`juntarCenso`). */
  leidoEn?: string;
  /** Pase de visita, leído solo: cuántas entradas tiene desde el último pase. La página las trae aparte, de todos. */
  novedades?: number;
}

/** El paciente entre los demás del servicio: solo con el censo completo. */
export interface PacienteDelCenso extends PacienteSuelto {
  /** 1, 2, 3… en el orden en que llega (cama; en espera al final). */
  numero: number;
  /** Con quién tiene anotada la misma cama (1376): nombres, o null. */
  comparteCama: string | null;
}

/** Lo del censo que no depende de cuántos pacientes se leyeron. */
export interface CensoDelServicio {
  /** Día X de la bitácora (07:00 de X a 06:59 de X+1, zona de la unidad). */
  fechaBitacora: string;
  /** Zona de la unidad (0580); null sin dato: la de fábrica. */
  zonaHoraria: string | null;
  desde: string;
  hasta: string;
  generadoEn: string;
  servicio: { id: string; nombre: string } | null;
  config: ConfigCenso;
  /** Rangos de laboratorio del servicio, unidad de la PCR y los 5 del pase (0710). */
  configLabs: ConfigLabs;
  egresosDelDia: EgresoDelDia[];
}

/** Lo que la base contó del servicio entero: con esto y todos los pacientes sale lo demás (`censoDeTodos`). */
export type Contado = Pick<
  CensoCrudo,
  "ocupacion" | "camas_por_aclarar" | "contadores_base" | "cirugias_dia_previo"
>;

/**
 * El censo leído con lista (`{ estancias }`): solo esos pacientes y lo del servicio. Lo que se saca comparándolos o
 * contándolos a todos (`numero`, `comparteCama`, contadores, graves, cirugías del día previo) no viene.
 */
export interface CensoDeAlgunos extends CensoDelServicio {
  pacientes: PacienteSuelto[];
}

export interface CensoDelDia extends CensoDelServicio {
  contadores: ContadoresEncabezado;
  pacientes: PacienteDelCenso[];
  /** Ids de los graves, para su sección propia arriba. */
  graves: string[];
  cirugiasDiaPrevio: (CirugiaDiaPrevio & { sugerirHbPosquirurgica: boolean })[];
}

/** Con `estancias`, solo esos internamientos (1542); sin lista, todos. */
export async function leerCensoCrudo(
  cliente: ClienteSupabase,
  estancias?: readonly string[],
): Promise<CensoCrudo> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("censo_del_dia", estancias ? { p_estancias: [...estancias] } : {});
  if (error) throw errorCenso(error);
  return data as unknown as CensoCrudo;
}

/**
 * A quién asignó el médico de base cada pendiente que pidió (0352): lectura pequeña aparte, en
 * paralelo con el censo (no toca app.censo_filas). Si falla, el censo se ve igual, sin asignaciones.
 */
export async function leerAsignaciones(
  cliente: ClienteSupabase,
): Promise<Map<string, AsignacionPendiente>> {
  try {
    const { data, error } = await cliente.schema("app").rpc("asignaciones_de_pendientes");
    return error ? new Map() : asignacionesPorPendiente(data);
  } catch {
    return new Map();
  }
}

/**
 * Primer tiempo cumplido de los pendientes de solicitud abiertos (0401: impresa con folio o
 * entregada sin imprimir): lectura pequeña aparte, en paralelo con el censo (no toca
 * app.censo_filas). Si falla, todo se ve igual, cada pendiente en su primer tiempo.
 */
export async function leerSolicitudes(
  cliente: ClienteSupabase,
): Promise<Map<string, SolicitudPendiente>> {
  return (await leerSolicitudesYHojas(cliente)).solicitudes;
}

/** Con las hojas de lo que volvió a «Falta pedir» («No se imprimió», 1527), que vienen en la misma lectura. */
export async function leerSolicitudesYHojas(cliente: ClienteSupabase): Promise<{
  solicitudes: Map<string, SolicitudPendiente>;
  regresadas: Map<string, HojaRegresada>;
}> {
  let crudo: unknown = [];
  try {
    const { data, error } = await cliente.schema("app").rpc("solicitudes_de_pendientes");
    if (!error) crudo = data;
  } catch {
    // Sin ellas, cada pendiente se ve en su primer tiempo.
  }
  return {
    solicitudes: solicitudesPorPendiente(crudo),
    regresadas: hojasRegresadasPorPendiente(crudo),
  };
}

/**
 * El hilo de cada valoración viva (0462–0464): fase, dueño, pelota y lo que cuelga de ella, más
 * las recomendaciones de los otros servicios. Lectura pequeña aparte, en paralelo con el censo. Si
 * falla, todo se ve como antes (cada pendiente con su texto de siempre).
 */
export async function leerHilos(
  cliente: ClienteSupabase,
  estancias?: readonly string[],
): Promise<HilosDeValoracion> {
  try {
    const { data, error } = await cliente
      .schema("app")
      .rpc("hilos_de_valoracion", estancias ? { p_estancias: [...estancias] } : {});
    return error ? SIN_HILOS : hilosDeValoracion(data);
  } catch {
    return SIN_HILOS;
  }
}

/**
 * Prioritarios del jefe activos del servicio, tal como los ve quien mira (0380): lectura pequeña
 * aparte, en paralelo con el censo (no toca app.censo_filas). Si falla, todo se ve igual, sin
 * marcas ni franja.
 */
export async function leerPrioritarios(cliente: ClienteSupabase): Promise<LecturaPrioritarios> {
  try {
    const { data, error } = await cliente.schema("app").rpc("prioritarios");
    return error ? SIN_PRIORITARIOS : leerPrioritariosCrudo(data);
  } catch {
    return SIN_PRIORITARIOS;
  }
}

/** «Mis prioritarios» del tablero del jefe: lo anterior más vistos, hechos del día y el mes. */
export async function leerPrioritariosDelJefe(
  cliente: ClienteSupabase,
): Promise<LecturaPrioritarios | null> {
  try {
    const { data, error } = await cliente.schema("app").rpc("prioritarios_del_jefe");
    return error ? null : leerPrioritariosCrudo(data);
  } catch {
    return null;
  }
}

/** Versión barata para el sondeo (0380): cambia cuando cambia algo de los prioritarios. */
export async function leerVersionPrioritarios(cliente: ClienteSupabase): Promise<string | null> {
  const { data, error } = await cliente.schema("app").rpc("prioritarios_version");
  return error ? null : (data ?? "");
}

interface OpcionesDelCenso {
  /**
   * Para el papel: sin «Para ti» (el impreso dice a quién se asignó, como lo leen los demás).
   */
  sinParaMi?: boolean;
  /** Los prioritarios ya leídos en la misma petición (si no, se leen aquí, en paralelo). */
  prioritarios?: Promise<LecturaPrioritarios>;
  /** Los hilos, si quien llama no acepta que falten (`leerHilos` se calla el error). */
  hilos?: Promise<HilosDeValoracion>;
  /** Igual, lo que les falta a los ingresos por completar. */
  porCompletar?: Promise<Map<string, IngresoPorCompletar>>;
}

/** Lo que el censo lee aparte de los renglones y cuelga de cada uno. */
export interface PiezasDelCenso {
  asignaciones: Map<string, AsignacionPendiente>;
  prioritarios: LecturaPrioritarios;
  solicitudes: Map<string, SolicitudPendiente>;
  regresadas: Map<string, HojaRegresada>;
  hilos: HilosDeValoracion;
  altas: Map<string, AltaIniciada>;
  demoras: Map<string, DemoraDeAlta>;
  porCompletar: Map<string, IngresoPorCompletar>;
  sinContestar: SinContestar;
  donadores: Map<string, DonadoresPaciente>;
}

/** Cada una en su consulta: si una falla, el censo se ve igual, sin ella. */
async function leerPiezasSueltas(
  cliente: ClienteSupabase,
  opciones: OpcionesDelCenso,
  estancias: readonly string[] | undefined,
): Promise<PiezasDelCenso> {
  const [
    asignaciones,
    prioritarios,
    { solicitudes, regresadas },
    hilos,
    altas,
    demoras,
    porCompletar,
    sinContestar,
    donadores,
  ] = await Promise.all([
    leerAsignaciones(cliente),
    opciones.prioritarios ?? leerPrioritarios(cliente),
    leerSolicitudesYHojas(cliente),
    opciones.hilos ?? leerHilos(cliente, estancias),
    leerAltasIniciadas(cliente),
    leerDemoras(cliente),
    opciones.porCompletar ?? leerIngresosPorCompletar(cliente),
    leerAntecedentesSinContestar(cliente),
    leerDonadores(cliente, estancias),
  ]);
  return {
    asignaciones,
    prioritarios,
    solicitudes,
    regresadas,
    hilos,
    altas,
    demoras,
    porCompletar,
    sinContestar,
    donadores,
  };
}

/**
 * Todas en una sola consulta (`app.piezas_del_censo`, 1580), con el orden del censo: para releer a unos cuantos. Si
 * falla, lanza: quien la pide vuelve a leer la página.
 */
export async function leerPiezasJuntas(
  cliente: ClienteSupabase,
  estancias: readonly string[],
): Promise<PiezasDelCenso & { orden: string[] }> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("piezas_del_censo", { p_estancias: [...estancias] });
  if (error) throw errorCenso(error);
  const d = data as unknown as Record<string, unknown> & { orden: string[] };
  return {
    asignaciones: asignacionesPorPendiente(d.asignaciones),
    prioritarios: leerPrioritariosCrudo(d.prioritarios),
    solicitudes: solicitudesPorPendiente(d.solicitudes),
    regresadas: hojasRegresadasPorPendiente(d.solicitudes),
    hilos: hilosDeValoracion(d.hilos),
    altas: altasDesdeBase(d.altas),
    demoras: demorasDesdeBase(d.demoras),
    porCompletar: porCompletarDesdeBase(d.por_completar),
    sinContestar: sinContestarDesdeBase(d.sin_contestar),
    donadores: donadoresDesdeBase(d.donadores),
    orden: d.orden,
  };
}

/**
 * El censo del servicio de la sesión. Con `estancias`, solo esos internamientos: uno egresado, de otro servicio o que no
 * existe no sale, igual que al buscarlo en el censo completo. Una lista vacía no trae a nadie.
 */
export async function leerCensoDelDia(
  cliente: ClienteSupabase,
  ahora?: Date,
  opciones?: OpcionesDelCenso & { estancias?: undefined },
): Promise<CensoDelDia>;
export async function leerCensoDelDia(
  cliente: ClienteSupabase,
  ahora: Date,
  opciones: OpcionesDelCenso & { estancias?: readonly string[] },
): Promise<CensoDeAlgunos>;
export async function leerCensoDelDia(
  cliente: ClienteSupabase,
  ahora = new Date(),
  opciones: OpcionesDelCenso & { estancias?: readonly string[] } = {},
): Promise<CensoDeAlgunos> {
  const { servicio, pacientes, contado } = await leerPorPartes(
    cliente,
    ahora,
    opciones,
    // Lo que no es un id no está en el censo; la base rechazaría la lista entera.
    opciones.estancias?.filter(esUuid),
  );
  return opciones.estancias
    ? { ...servicio, pacientes }
    : censoDeTodos(servicio, contado, pacientes, ahora);
}

/**
 * El censo sin juntar: lo del servicio, los pacientes (todos o esos) y lo que la base contó. `piezas`: las que ya se
 * leyeron en la misma petición.
 */
export async function leerPorPartes(
  cliente: ClienteSupabase,
  ahora: Date,
  opciones: OpcionesDelCenso,
  estancias: readonly string[] | undefined,
  piezas?: Promise<PiezasDelCenso>,
): Promise<{ servicio: CensoDelServicio; pacientes: PacienteSuelto[]; contado: Contado }> {
  const crudoP = leerCensoCrudo(cliente, estancias);
  // Lo de Quirófano (E1, Q3B) necesita las estancias: sale en cuanto llega el censo.
  const quirofanoP = crudoP.then(
    (c) => leerQuirofanoEnPiso(cliente, c.pacientes),
    () => new Map<string, QuirofanoEnPiso>(),
  );
  const [crudo, p, quirofano] = await Promise.all([
    crudoP,
    piezas ?? leerPiezasSueltas(cliente, opciones, estancias),
    quirofanoP,
  ]);
  // El papel lo leen todos: ni «Para ti» ni el «visto» de quien asignó.
  if (opciones.sinParaMi)
    for (const a of p.asignaciones.values()) {
      a.paraMi = false;
      a.porMi = false;
    }
  return armarPorPartes(
    crudo,
    ahora,
    p.asignaciones,
    prioritariosPorPendiente(p.prioritarios),
    p.solicitudes,
    p.hilos,
    p.altas,
    quirofano,
    p.demoras,
    p.porCompletar,
    p.sinContestar,
    p.donadores,
    p.regresadas,
  );
}

/**
 * Altas iniciadas y vigentes (0530, «Dar de alta»): el día tentativo de cada una. Lectura pequeña
 * aparte, en paralelo con el censo. Si falla, todo se ve igual, sin «Cambiar día» ni «Cancelar».
 */
export async function leerAltasIniciadas(
  cliente: ClienteSupabase,
): Promise<Map<string, AltaIniciada>> {
  try {
    const { data, error } = await cliente.schema("app").rpc("altas_iniciadas_vigentes");
    return error ? new Map() : altasDesdeBase(data);
  } catch {
    return new Map();
  }
}

/**
 * Altas demoradas guardadas (1126): causa, quién la marcó y cuándo. Lectura pequeña aparte, en
 * paralelo. Si falla, la espera se ve sin quién ni cuándo.
 */
export async function leerDemoras(cliente: ClienteSupabase): Promise<Map<string, DemoraDeAlta>> {
  try {
    const { data, error } = await cliente.schema("app").rpc("demoras_de_alta");
    return error ? new Map() : demorasDesdeBase(data);
  } catch {
    return new Map();
  }
}

function quirofanoDe(
  q: QuirofanoEnPiso | undefined,
  zona: string | null | undefined,
): QuirofanoEnPiso | null {
  return q ? { ...q, zona: zona ?? null } : null;
}

export function armarCenso(...de: Parameters<typeof armarPorPartes>): CensoDelDia {
  const { servicio, pacientes, contado } = armarPorPartes(...de);
  return censoDeTodos(servicio, contado, pacientes, de[1]);
}

function armarPorPartes(
  c: CensoCrudo,
  ahora: Date,
  asignaciones: ReadonlyMap<string, AsignacionPendiente> = new Map(),
  prioritarios: ReadonlyMap<string, Prioritario> = new Map(),
  solicitudes: ReadonlyMap<string, SolicitudPendiente> = new Map(),
  hilos: HilosDeValoracion = SIN_HILOS,
  altas: ReadonlyMap<string, AltaIniciada> = new Map(),
  quirofano: ReadonlyMap<string, QuirofanoEnPiso> = new Map(),
  demoras: ReadonlyMap<string, DemoraDeAlta> = new Map(),
  porCompletar: ReadonlyMap<string, IngresoPorCompletar> = new Map(),
  sinContestar: SinContestar = null,
  donadores: ReadonlyMap<string, DonadoresPaciente> = new Map(),
  regresadas: ReadonlyMap<string, HojaRegresada> = new Map(),
): { servicio: CensoDelServicio; pacientes: PacienteSuelto[]; contado: Contado } {
  const config = normalizarConfig(c.config);
  const pacientes = c.pacientes.map((fila): PacienteSuelto => {
    // Lo que falta de un ingreso que nació al cerrar su cirugía («Por completar», 1263).
    // Y su semáforo con la valoración de otra especialidad que falta (1507).
    const crudo = conValoracionesQueFaltan(conFaltasDelIngreso(fila, porCompletar));
    // La asignación de cada pendiente que pidió un médico de base (0352) y, si el jefe lo marcó,
    // su prioritario (0380), junto al pendiente.
    // Y su primer tiempo cumplido si es una solicitud (0401): el texto se lee según su tiempo.
    // Y su lugar en el hilo de una valoración viva (0462): la madre y lo que cuelga de ella.
    const recomendacionesServicios = hilos.recomendaciones.get(crudo.estancia_id);
    // Y lo de 0469: decisiones recientes (para «Deshacer») y la valoración de la estancia anterior.
    const decisionesRecientes = hilos.decisionesRecientes?.get(crudo.estancia_id);
    const anteriores = hilos.anteriores?.get(crudo.estancia_id);
    // Y el alta iniciada (0530), si la tiene.
    const alta = altas.get(crudo.estancia_id);
    // Y su alta demorada guardada con quién y cuándo (1126).
    const demora = crudo.estado === "alta_demorada" ? demoras.get(crudo.estancia_id) : undefined;
    // Y cuántos donadores llegaron (1501).
    const suyos = donadores.get(crudo.estancia_id);
    const f =
      suyos ||
      asignaciones.size ||
      prioritarios.size ||
      solicitudes.size ||
      regresadas.size ||
      hilos.nodos.size ||
      recomendacionesServicios ||
      decisionesRecientes ||
      anteriores ||
      alta ||
      demora
        ? {
            ...crudo,
            ...(alta ? { alta_iniciada: alta } : {}),
            ...(demora ? { demora } : {}),
            ...(suyos ? { donadores: suyos } : {}),
            ...(recomendacionesServicios
              ? { recomendaciones_servicios: recomendacionesServicios }
              : {}),
            ...(decisionesRecientes ? { decisiones_recientes: decisionesRecientes } : {}),
            ...(anteriores ? { valoraciones_anteriores: anteriores } : {}),
            pendientes: crudo.pendientes.map((x) => {
              const asignacion = asignaciones.get(x.id);
              const prioritario = prioritarios.get(x.id);
              const solicitud = solicitudes.get(x.id);
              const hojaRegresada = regresadas.get(x.id);
              const hilo = hilos.nodos.get(x.id);
              return asignacion || prioritario || solicitud || hojaRegresada || hilo
                ? {
                    ...x,
                    ...(asignacion ? { asignacion } : {}),
                    ...(prioritario
                      ? {
                          prioritario:
                            solicitud || hilo ? { ...prioritario, solicitud, hilo } : prioritario,
                        }
                      : {}),
                    ...(solicitud ? { solicitud } : {}),
                    ...(hojaRegresada ? { hojaRegresada } : {}),
                    ...(hilo ? { hilo } : {}),
                  }
                : x;
            }),
          }
        : crudo;
    const fin = f.cirugia?.salida_quirofano ?? f.cirugia?.entrada_quirofano ?? null;
    const operado = f.cirugia?.estado === "realizada";
    const estado = estadoDelPaciente(f, ahora, config.alerta_listo_alta_dias * 24);
    return {
      ...f,
      quirofano: quirofanoDe(quirofano.get(f.estancia_id), c.zona_horaria),
      // «En evolución · no apto (VPO)»: el motivo sale de la valoración vigente, no se guarda.
      estado_motivo:
        estado === "en_evolucion" && f.estado !== "en_evolucion"
          ? motivoDelEstado({ ...f, estadoEfectivo: estado })
          : motivoVigente(f.estado_motivo),
      motivoGuardado: f.estado_motivo,
      estadoEfectivo: estado,
      siguientePaso: siguientePaso(f, ahora),
      alertasLab: alertasLaboratorio(f.labs, config),
      alertaTiempo: alertaTiempoEnEstado(estado, f.estado_desde, ahora, config),
      estanciaProlongada: estanciaProlongada(f.dias_estancia, config),
      estanciaMayorQueEsperada: f.dias_estancia > f.dias_esperados,
      relojMeta: relojMeta(
        f.meta_tiempo,
        inicioRelojMeta(f),
        ahora,
        operado ? (f.cirugia?.entrada_quirofano ?? null) : null,
      ),
      sugerirHbPosquirurgica: operado
        ? sugerirHbPosquirurgica(
            {
              sangradoMl: f.cirugia?.sangrado_ml ?? null,
              mayor: f.cirugia?.mayor ?? diagnosticoHbControl(f.diagnostico.cie10, config),
              fin,
            },
            f.labs,
            config,
          )
        : false,
      diasCamaPerdidos: diasCamaPerdidos(f.horas_alta_demorada),
      alertaRoja: f.paciente.alergias.length > 0 || f.anticoagulante,
      pendientesTexto: f.pendientes.map((x) => textoPendiente(x)),
      faltaActualizacionHoy: faltaActualizacionHoy(f, c.desde),
      avisosProgramacion:
        f.avisos_programacion ??
        avisosProgramacion(f.labs.hb?.valor ?? null, f.valoraciones, config),
      avisosProtocolo: avisosDelProtocolo(
        f.protocolo,
        {
          hb: f.labs.hb,
          tp: f.labs.tp,
          plaquetas: f.labs.plaquetas,
          glucosa: f.labs.glucosa,
          tsh: f.labs.tsh,
        },
        config,
      ).map((a) => a.texto),
      sugerirReprogramar: sugerenciaReprogramar(f.estado, f.semaforo?.motivos ?? []),
      tratanteTemporal: f.medico_tratante?.temporal ?? false,
      // Solo quien ingresó y el jefe ven "Anular ingreso" (la base lo exige igual).
      anulableHasta:
        f.ingreso && f.ingreso.puede_anular !== false ? f.ingreso.anulable_hasta : null,
      ambulanciaSugerida: f.ambulancia_sugerida ?? ambulanciaSugerida(f.diagnostico.cie10, config),
      suplenciaTexto: textoSuplencia(f.suplencia ?? null),
      antecedentes_sin_contestar: sinContestarDe(
        f.pendientes,
        sinContestar ? (sinContestar.get(f.estancia_id) ?? []) : undefined,
      ),
      recienIngresado: esRecienIngresado(f.ingreso_en, ahora, c.zona_horaria),
    };
  });
  const { ocupacion, camas_por_aclarar, contadores_base, cirugias_dia_previo } = c;
  return {
    servicio: {
      fechaBitacora: c.fecha_bitacora,
      desde: c.desde,
      hasta: c.hasta,
      generadoEn: c.generado_en,
      zonaHoraria: c.zona_horaria ?? null,
      servicio: c.servicio,
      config,
      configLabs: normalizarConfigLabs(c.config_labs),
      egresosDelDia: c.egresos_del_dia,
    },
    pacientes,
    contado: { ocupacion, camas_por_aclarar, contadores_base, cirugias_dia_previo },
  };
}

// ── Hoy en el piso y entrega de guardia ────────────────────────────────────────
/**
 * Vista global del piso y de la guardia (07:00 a 07:00, Mérida) en una llamada, para residente,
 * médico de guardia y jefe: graves, ingresos de la guardia, cirugías de hoy, pendientes por tipo,
 * salidas, preparación para mañana y ocupación. Respeta la RLS.
 */
export async function leerHoyEnElPiso(
  cliente: ClienteSupabase,
  demorasP?: Promise<ReadonlyMap<string, DemoraDeAlta>>,
): Promise<HoyEnElPisoCrudo> {
  const [{ data, error }, demoras] = await Promise.all([
    cliente.schema("app").rpc("hoy_en_el_piso"),
    demorasP ?? leerDemoras(cliente),
  ]);
  if (error) throw errorCenso(error);
  return conDemoras(data as unknown as HoyEnElPisoCrudo, demoras);
}

/** Las altas detenidas con causa guardada llevan quién la marcó y cuándo (1126). */
export function conDemoras(
  hoy: HoyEnElPisoCrudo,
  demoras: ReadonlyMap<string, DemoraDeAlta>,
): HoyEnElPisoCrudo {
  if (!demoras.size || !hoy?.salidas?.altas_detenidas?.length) return hoy;
  return {
    ...hoy,
    salidas: {
      ...hoy.salidas,
      altas_detenidas: hoy.salidas.altas_detenidas.map((x) => {
        const demora = x.causa ? demoras.get(x.estancia_id) : undefined;
        return demora ? { ...x, demora } : x;
      }),
    },
  };
}

/**
 * Pendientes sin resolver de todo el servicio, del más viejo al más nuevo (0142). Solo el jefe:
 * la base lo exige (42501 para los demás).
 */
export async function leerPendientesAntiguos(
  cliente: ClienteSupabase,
  /** `conHilos`: quien pinta los textos (la vista completa); Resumen solo cuenta y no los lee. */
  opciones: {
    conHilos?: boolean;
    solicitudes?: Promise<ReadonlyMap<string, SolicitudPendiente>>;
  } = {},
): Promise<PendientesAntiguosCrudo> {
  // Con su primer tiempo cumplido (0401) y su hilo (0462): cada renglón se lee según su tiempo.
  const [{ data, error }, solicitudes, hilos] = await Promise.all([
    cliente.schema("app").rpc("pendientes_antiguos"),
    opciones.solicitudes ?? leerSolicitudes(cliente),
    opciones.conHilos ? leerHilos(cliente) : SIN_HILOS,
  ]);
  if (error) throw errorCenso(error);
  const crudo = data as unknown as PendientesAntiguosCrudo;
  if ((!solicitudes.size && !hilos.nodos.size) || !Array.isArray(crudo?.pendientes)) return crudo;
  return {
    ...crudo,
    pendientes: crudo.pendientes.map((x) => {
      const solicitud = solicitudes.get(x.pendiente_id);
      const hilo = hilos.nodos.get(x.pendiente_id);
      return solicitud || hilo
        ? { ...x, ...(solicitud ? { solicitud } : {}), ...(hilo ? { hilo } : {}) }
        : x;
    }),
  };
}

type EntregaLeida = EntregaDeGuardiaCrudo & {
  secciones: (EntregaDeGuardiaCrudo["secciones"][number] & { suplencias: (string | null)[] })[];
};

/**
 * Entrega de guardia en su orden fijo (ingresos, posoperados, amanecieron en alta, prealtas,
 * egresos detenidos y traslados), cada paciente con lo que se presenta y su suplencia.
 */
export async function leerEntregaDeGuardia(cliente: ClienteSupabase): Promise<EntregaLeida> {
  const [{ data, error }, completar] = await Promise.all([
    cliente.schema("app").rpc("entrega_de_guardia"),
    leerLoDeLasTarjetas(cliente),
  ]);
  if (error) throw errorCenso(error);
  return completar(data as unknown as EntregaDeGuardiaCrudo);
}

/** La otra entrega que le hicieron a la guardia de quien mira (app.entrega_por_recibir, 1403). */
export interface EntregaPorRecibir {
  entrega: EntregaLeida;
  /** Quién entregó y quién recibe, con su estado: lo mismo que lee la entrega propia. */
  guardia: GuardiaEn;
  egresos: EgresosDeHoy;
}

/** null si ya la recibieron, si ya no se puede (las 07:00) o si no le toca a quien mira. */
export async function leerEntregaPorRecibir(
  cliente: ClienteSupabase,
): Promise<EntregaPorRecibir | null> {
  const [{ data, error }, completar] = await Promise.all([
    cliente.schema("app").rpc("entrega_por_recibir"),
    leerLoDeLasTarjetas(cliente),
  ]);
  if (error) throw errorCenso(error);
  const d = data as unknown as
    (Omit<EntregaPorRecibir, "entrega"> & { entrega: EntregaDeGuardiaCrudo }) | null;
  return d ? { ...d, entrega: completar(d.entrega) } : null;
}

/** Lo que la tarjeta dice y la entrega no trae: se lee aparte, como en el censo. */
async function leerLoDeLasTarjetas(
  cliente: ClienteSupabase,
): Promise<(e: EntregaDeGuardiaCrudo) => EntregaLeida> {
  // A quién asignó el médico de base cada pendiente (0352), como en el censo: la tarjeta dice
  // «Para ti · lo pidió…» o «Solicitado por… · para R2 Tun» con el mismo `textoPendiente`.
  const [asignaciones, solicitudes, hilos, porCompletar] = await Promise.all([
    leerAsignaciones(cliente),
    leerSolicitudes(cliente),
    // En qué va cada valoración viva: «VPO en espera de: …», como en la tarjeta.
    leerHilos(cliente),
    // «Lado por confirmar» y «Tratante por elegir», como en el censo.
    leerIngresosPorCompletar(cliente),
  ]);
  return (e) => ({
    ...e,
    secciones: e.secciones.map((s0) => {
      const s = porCompletar.size
        ? { ...s0, pacientes: s0.pacientes.map((p) => conFaltasDelIngreso(p, porCompletar)) }
        : s0;
      return {
        ...s,
        pacientes:
          asignaciones.size || solicitudes.size || hilos.nodos.size
            ? s.pacientes.map((p) => ({
                ...p,
                pendientes: p.pendientes.map((x) => {
                  const asignacion = asignaciones.get(x.id);
                  const solicitud = solicitudes.get(x.id);
                  const hilo = hilos.nodos.get(x.id);
                  return asignacion || solicitud || hilo
                    ? {
                        ...x,
                        ...(asignacion ? { asignacion } : {}),
                        ...(solicitud ? { solicitud } : {}),
                        ...(hilo ? { hilo } : {}),
                      }
                    : x;
                }),
              }))
            : s.pacientes,
        suplencias: s.pacientes.map((p) => textoSuplencia(p.suplencia ?? null)),
      };
    }),
  });
}

// ── Estancias retiradas por error o anuladas (para restituir, solo el jefe) ────
export interface EstanciaInvalidada {
  id: string;
  nombre: string;
  cama: string | null;
  ingresoEn: string;
  invalidadaEn: string;
  tipo: "anulado" | "error";
  motivo: string | null;
}

/**
 * Ingresos anulados o retirados por error del servicio, del más reciente al más viejo (RLS de
 * la sesión). La restitución la hace `restituirEstancia` (solo el jefe).
 */
export async function leerEstanciasInvalidadas(
  cliente: ClienteSupabase,
  limite = 50,
): Promise<EstanciaInvalidada[]> {
  const { data, error } = await cliente
    .from("estancias")
    .select("id, paciente_id, cama, ingreso_en, invalidada_en, invalidada_tipo, invalidada_motivo")
    .not("invalidada_en", "is", null)
    .order("invalidada_en", { ascending: false })
    .limit(limite);
  if (error) throw errorCenso(error);
  const filas = data ?? [];
  const ids = [...new Set(filas.map((f) => f.paciente_id))];
  const nombres = new Map<string, string>();
  if (ids.length > 0) {
    const pa = await cliente.from("pacientes").select("id, nombre_completo").in("id", ids);
    if (pa.error) throw errorCenso(pa.error);
    for (const x of pa.data ?? []) nombres.set(x.id, x.nombre_completo);
  }
  return filas.map((f) => ({
    id: f.id,
    nombre: nombres.get(f.paciente_id) ?? "Paciente",
    cama: f.cama,
    ingresoEn: f.ingreso_en,
    invalidadaEn: f.invalidada_en!,
    tipo: f.invalidada_tipo ?? "error",
    motivo: f.invalidada_motivo,
  }));
}

// ── Registro de cambios de un paciente (ficha → "Más") ─────────────────────────
export interface CambioRegistro {
  /** ISO 8601. */
  en: string;
  /** «visto»: «Visto en pase de visita por…» (0480). */
  tipo: "estado" | "pendiente" | "visto";
  texto: string;
  detalle: string | null;
}

/**
 * Lo que cambió en la estancia, del más reciente al más viejo: estados (con su motivo y si fue a
 * mano) y pendientes cerrados (resueltos o que ya no aplican). Con la RLS de la sesión; la
 * bitácora completa (`app.historial_de`) es solo del jefe y no se usa aquí.
 */
export async function leerRegistroEstancia(
  cliente: ClienteSupabase,
  estanciaId: string,
  limite = 30,
): Promise<CambioRegistro[]> {
  const [estados, pendientes, vistos, deshechos] = await Promise.all([
    cliente
      .from("estancia_estados")
      .select("estado, desde, motivo, manual")
      .eq("estancia_id", estanciaId)
      .order("desde", { ascending: false })
      .limit(limite),
    cliente
      .from("pendientes")
      .select("id, tipo, descripcion, estado, cerrado_en, cierre_nota")
      .eq("estancia_id", estanciaId)
      .neq("estado", "abierto")
      .order("cerrado_en", { ascending: false })
      .limit(limite),
    // Vistos del pase de visita (0480). Si no se pueden leer, el registro se ve sin ellos.
    leerVistosDe(cliente, estanciaId).catch(() => []),
    // Los cierres que se deshicieron (1386): ya no dicen nada de lo vigente.
    cliente.schema("app").rpc("pendientes_deshechos", { p_estancia: estanciaId }),
  ]);
  if (estados.error) throw errorCenso(estados.error);
  if (pendientes.error) throw errorCenso(pendientes.error);
  if (deshechos.error) throw errorCenso(deshechos.error);
  const seDeshicieron = new Set<string>(deshechos.data ?? []);
  const cambios: CambioRegistro[] = [
    ...(estados.data ?? []).map((e): CambioRegistro => ({
      en: e.desde,
      tipo: "estado",
      texto: ETIQUETA_ESTADO[e.estado],
      detalle: [e.motivo, e.manual ? "a mano" : null].filter(Boolean).join(" · ") || null,
    })),
    ...(pendientes.data ?? []).flatMap((p): CambioRegistro[] =>
      p.cerrado_en && !seDeshicieron.has(p.id)
        ? [
            {
              en: p.cerrado_en,
              tipo: "pendiente",
              texto: textoPendiente(p),
              detalle: p.cierre_nota ?? (p.estado === "resuelto" ? "Resuelto" : "Ya no aplica"),
            },
          ]
        : [],
    ),
    ...vistos.map((v): CambioRegistro => ({
      en: v.visto_en,
      tipo: "visto",
      texto: "Visto en pase de visita",
      detalle: v.por ? `Por ${v.por}` : null,
    })),
  ];
  return cambios.sort((a, b) => Date.parse(b.en) - Date.parse(a.en)).slice(0, limite);
}
