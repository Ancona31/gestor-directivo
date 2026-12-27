import type { GuardiaQueSeDebe } from "./corte-guardia";
import type { CensoCrudo, GrupoPendiente, HoyEnElPisoCrudo, OcupacionCruda } from "./censo";
import {
  inicioRelojMeta,
  relojMeta,
  fueraPasaDelUmbral,
  fueraSinCama,
  lugarEspera,
  normalizarConfig,
  ocupacionDe,
  cuentaEspera,
  resumenEspera,
  umbralEsperaCama,
} from "./censo";
import { fechaMerida, paredEnZona, paredMerida } from "./fechas";
import { lesFaltaAlgo, listosParaProgramar } from "./hoy/programacion";

/**
 * Tablero del servicio (inicio del jefe, maqueta navegacion-bloques.html). Reglas puras que arman
 * lo que se pinta a partir de lecturas que ya existen: app.hoy_en_el_piso(), app.censo_del_dia() y
 * las entregas de guardia (0093). Sin red: las prueba vitest.
 */

export type GrupoTablero = GrupoPendiente | "sin_actualizar_hoy";

/** Grupos que se ven aunque estén en cero (atenuados al final), igual que Hoy en el piso. */
export const GRUPOS_FIJOS: GrupoTablero[] = [
  "laboratorios",
  "rayos_x",
  "ecg",
  "vpo",
  "vpa",
  "curaciones",
  "sin_actualizar_hoy",
  "tercer_nivel",
  "hb_posquirurgica",
  // "Programar cirugía" (0152): el jefe ve siempre cuántos están por programar.
  "programar",
];

export interface OcupacionTablero {
  /** Camas propias ocupadas (app.ocupacion_servicio, 0243): el que espera cama no ocupa una. */
  ocupadas: number;
  /** null: el servicio aún no tiene camas censables. */
  censables: number | null;
  porcentaje: number | null;
  /** Puntos de la carga real sobre 100 % (0 si no hay). */
  sobreocupacion: number;
  /** Espera cama EN URGENCIAS (la cifra de los indicadores, 0410). */
  enEspera: number;
  enOtroServicio: number;
  /** Todos los pacientes del censo. */
  total: number;
}

/**
 * Fuera de la unidad (0166): siguen en su cama (cuentan en la ocupación). Solo una línea en los
 * hechos de la ocupación; los que pasan del umbral del jefe, con su cama, en tono de atención.
 */
export interface FueraTablero {
  total: number;
  /** De ellos, sin cama (se liberó al salir o después; 0191). */
  sinCama: number;
  umbralHoras: number;
  /** Los que llevan fuera más del umbral (al leer, sin proceso en segundo plano). */
  mucho: { estanciaId: string; nombre: string; cama: string | null }[];
}

/**
 * Esperando cama (0193): cuántos, cuántos pasan del umbral del jefe y el más antiguo (con dónde
 * espera y desde cuándo; el tiempo se mide al leer).
 */
export interface EsperaTablero {
  /** Todos los que esperan cama (urgencias, recuperación u otro lugar). */
  total: number;
  /** Por lugar (0410): «4 en urgencias · 1 en recuperación». */
  porLugar: { urgencias: number; recuperacion: number; otro: number };
  umbralHoras: number;
  mucho: number;
  masAntiguo: {
    estanciaId: string;
    nombre: string;
    lugar: string;
    desde: string;
    aproximada?: boolean | null;
  } | null;
}

/**
 * Carga real: pacientes a cargo del servicio ÷ camas censables (puede pasar de 100 %), con su
 * desglose. Sale tal cual de la base (app.ocupacion_servicio, 0243), igual que `ocupacion`.
 */
export interface CargaReal {
  /** null: el servicio aún no tiene camas censables. */
  porcentaje: number | null;
  aCargo: number;
  /** En cama propia del servicio (del catálogo de camas censables, o escrita sin catálogo). */
  enPiso: number;
  /** En cama prestada: de otro servicio (cama ajena, 0151) o escrita fuera del catálogo. */
  prestadas: number;
  /** Espera cama en urgencias (la cifra de los indicadores). */
  enUrgencias: number;
  /** Espera cama en recuperación y en otro lugar (0410): cuentan en la carga, aparte. */
  enRecuperacion: number;
  enOtroLugar: number;
  /** Fuera de la unidad y sin cama (0191): NO cuenta en la carga mientras está fuera. */
  fueraSinCama: number;
  /** Camas propias ocupadas: en cama del servicio ÷ camas censables (no pasa de lo que hay). */
  camasPropias: { ocupadas: number; censables: number | null; porcentaje: number | null };
}

export interface GraveTablero {
  estanciaId: string;
  nombre: string;
  cama: string | null;
}

export interface PendienteTablero {
  grupo: GrupoTablero;
  conteo: number;
}

export interface CargaTratante {
  id: string;
  nombre: string;
  pacientes: number;
  graves: number;
}

export interface EntregaCruda {
  /** Quién tocó «Entregar guardia»: solo auditoría (0185); no se muestra como quien entrega. */
  entrega_por?: string | null;
  /** Obsoleta (0185): persona que recibía en las entregas anteriores. */
  recibe_id: string | null;
  pacientes: number;
  secciones: unknown;
  entregada_en: string;
  /** Nombres de la guardia que entregó y la que recibió, según la rotación (0177, 0185). */
  guardia_entrega?: string | null;
  guardia_recibe?: string | null;
  /** La cerró alguien de la guardia que recibía (0219). */
  cerro_quien_recibe?: boolean | null;
  /** «Recibido» de la guardia que entra (0330); null o ausente: «Sin acuse». */
  recibida?: AcuseDeEntrega | null;
  /** La lista de pendientes que quedaron abiertos al entregar (p3, 0976; crudo). */
  pendientes_dejados?: unknown;
}

/** Un pendiente que quedó abierto al entregar la guardia (p3): cama, paciente, qué y quién lo dejó. */
export interface PendienteDejado {
  id: string;
  cama: string | null;
  nombre: string;
  texto: string;
  /** Nombre de la guardia que lo dejó («A»), si hay guardias configuradas. */
  guardia: string | null;
}

/** La lista guardada en la entrega (jsonb de `app.pendientes_que_se_dejan`); lo mal formado se descarta. */
export function pendientesDejadosDe(crudo: unknown): PendienteDejado[] {
  if (!Array.isArray(crudo)) return [];
  return crudo.flatMap((x) => {
    if (!x || typeof x !== "object") return [];
    const o = x as Record<string, unknown>;
    const id = typeof o.pendiente_id === "string" ? o.pendiente_id : null;
    const texto = typeof o.texto === "string" && o.texto ? o.texto : null;
    if (!id || !texto) return [];
    const g =
      o.guardia && typeof o.guardia === "object" ? (o.guardia as Record<string, unknown>) : null;
    return [
      {
        id,
        cama: typeof o.cama === "string" && o.cama ? o.cama : null,
        nombre: typeof o.nombre === "string" && o.nombre ? o.nombre : "Paciente",
        texto,
        guardia: g && typeof g.nombre === "string" && g.nombre ? g.nombre : null,
      },
    ];
  });
}

export interface EntregaTablero {
  /** "Guardia A" (o, en una entrega anterior a 0185 sin guardias, "Entrega anterior"). */
  de: string;
  /** "Guardia B" (o, en una entrega anterior sin guardias, quien la recibió). */
  a: string;
  /** De guardia a guardia; false solo en entregas viejas sin rotación (se siguen leyendo). */
  porGuardia: boolean;
  pacientes: number;
  /** Secciones con al menos un paciente. */
  secciones: number;
  en: string;
  /** La cerró alguien de la guardia que recibía: nadie de la que entregaba estuvo (0219). */
  cerroQuienRecibe: boolean;
  /** «Recibida por … a las …» o «Sin acuse» (0330). */
  acuse: string;
  recibida: boolean;
  /** Los pendientes que quedaron abiertos al entregar (p3); vacío en entregas anteriores. */
  pendientesDejados: PendienteDejado[];
}

/**
 * «Ingresos nuevos» (Ángel, 4 dic): los del día de guardia anterior, cuántos de alta y cuántos no
 * se han ido. Las mismas cifras que arriba de Resumen de piso.
 */
export interface IngresosNuevosTablero {
  /** Día de guardia de esos ingresos (AAAA-MM-DD). */
  fecha: string;
  total: number;
  conPendientes: number;
  sinCama: number;
  deAlta: number;
  noSeHanIdo: number;
}

export interface Tablero {
  /** null sin la lectura de la guardia anterior (0580). */
  ingresosNuevos?: IngresosNuevosTablero | null;
  ocupacion: OcupacionTablero;
  fuera: FueraTablero;
  espera: EsperaTablero;
  cargaReal: CargaReal;
  graves: GraveTablero[];
  pendientes: PendienteTablero[];
  /** Total de pendientes abiertos (sin "sin actualizar hoy", que no es un pendiente). */
  pendientesAbiertos: number;
  carga: CargaTratante[];
  /** Pacientes sin médico tratante asignado. */
  sinTratante: number;
  entregas: EntregaTablero[];
  /**
   * Reloj de la meta de tiempo (fractura de cadera; decisión del dueño, 1 dic): cuántos lo tienen
   * corriendo (aún sin entrar a quirófano) y cuántos pasaron del rojo (48 h de fábrica).
   */
  relojCadera: { corriendo: number; pasados: number; horasRojo: number | null };
  /**
   * Cuántos esperan fecha quirúrgica, con la MISMA definición de «listo» que Resumen de piso
   * (`listosParaProgramar` y `lesFaltaAlgo`, del censo): listos de cuántos (listos + les falta algo).
   * De los listos, cuántos van con recomendaciones: solo la cifra (el texto está en Resumen de piso).
   */
  porProgramar: { listos: number; lesFalta: number; conRecomendaciones: number };
}

/** Pendientes por tipo: con cifra primero (de más a menos), luego los fijos en cero. */
export function pendientesDelTablero(hoy: HoyEnElPisoCrudo): PendienteTablero[] {
  const conCifra = hoy.pendientes_por_tipo
    .filter((g) => g.conteo > 0)
    .map((g) => ({ grupo: g.grupo as GrupoTablero, conteo: g.conteo }))
    .sort((a, b) => b.conteo - a.conteo);
  const ceros = GRUPOS_FIJOS.filter((g) => !conCifra.some((x) => x.grupo === g)).map((grupo) => ({
    grupo,
    conteo: 0,
  }));
  return [...conCifra, ...ceros];
}

/** Carga por médico tratante: cuántos pacientes y cuántos graves, de más a menos. */
export function cargaPorTratante(censo: CensoCrudo): {
  carga: CargaTratante[];
  sinTratante: number;
} {
  const porId = new Map<string, CargaTratante>();
  let sinTratante = 0;
  for (const p of censo.pacientes) {
    const t = p.medico_tratante;
    if (!t) {
      sinTratante += 1;
      continue;
    }
    const c = porId.get(t.id) ?? {
      id: t.id,
      nombre: t.nombre ?? "Sin nombre",
      pacientes: 0,
      graves: 0,
    };
    c.pacientes += 1;
    if (p.grave) c.graves += 1;
    porId.set(t.id, c);
  }
  const carga = [...porId.values()].sort(
    (a, b) =>
      b.pacientes - a.pacientes || b.graves - a.graves || a.nombre.localeCompare(b.nombre, "es"),
  );
  return { carga, sinTratante };
}

function seccionesConPacientes(secciones: unknown): number {
  if (!secciones || typeof secciones !== "object" || Array.isArray(secciones)) return 0;
  return Object.values(secciones as Record<string, unknown>).filter(
    (v) => typeof v === "number" && v > 0,
  ).length;
}

/**
 * Últimas entregas de guardia (la más reciente primero), de guardia a guardia: "Guardia A →
 * Guardia B" (0185). Quién tocó el botón no se muestra: entrega la guardia. Una entrega anterior
 * a la rotación (sin guardias) se sigue leyendo con quien la recibió.
 */
export function entregasDelTablero(
  crudas: EntregaCruda[],
  nombres: Map<string, string>,
): EntregaTablero[] {
  return [...crudas]
    .sort((a, b) => b.entregada_en.localeCompare(a.entregada_en))
    .map((e) => {
      const porGuardia = !!(e.guardia_entrega && e.guardia_recibe);
      return {
        de: porGuardia ? `Guardia ${e.guardia_entrega}` : "Entrega anterior",
        a: porGuardia
          ? `Guardia ${e.guardia_recibe}`
          : (e.recibe_id && nombres.get(e.recibe_id)) || "Alguien del servicio",
        porGuardia,
        pacientes: e.pacientes,
        secciones: seccionesConPacientes(e.secciones),
        en: e.entregada_en,
        cerroQuienRecibe: e.cerro_quien_recibe === true,
        acuse: textoAcuse(e.recibida),
        recibida: !!e.recibida,
        pendientesDejados: pendientesDejadosDe(e.pendientes_dejados),
      };
    });
}

/**
 * Carga real y camas propias (decisión del dueño, 1 dic), los dos números de la ocupación del
 * tablero y de Configuración › Servicio. Salen tal cual de la definición única de la base
 * (app.ocupacion_servicio sobre app.ocupacion_en, 0243); aquí no se cuenta nada:
 *   · carga real: a cargo del servicio (en piso, en cama prestada y esperando en urgencias) ÷
 *     camas censables; puede pasar de 100 %. Fuera de la unidad sin cama no cuenta mientras está
 *     fuera;
 *   · camas propias: las camas del servicio ocupadas ÷ camas censables.
 * Cama de otro servicio o escrita fuera del catálogo = prestada; el que espera no ocupa cama propia.
 */
export function cargaRealDe(ocupacion: OcupacionCruda | null, pacientes = 0): CargaReal {
  const oc = ocupacionDe(ocupacion, pacientes);
  return {
    porcentaje: oc.cargaRealPct,
    aCargo: oc.cargaReal,
    enPiso: oc.camasPropias,
    prestadas: oc.prestadas,
    enUrgencias: oc.enUrgencias,
    enRecuperacion: oc.enRecuperacion,
    enOtroLugar: oc.enOtroLugar,
    fueraSinCama: oc.fueraSinCama,
    camasPropias: {
      ocupadas: oc.camasPropias,
      censables: oc.censables,
      porcentaje: oc.camasPropiasPct,
    },
  };
}

export function armarTablero(
  hoy: HoyEnElPisoCrudo,
  censo: CensoCrudo,
  entregas: EntregaCruda[],
  nombres: Map<string, string>,
): Tablero {
  // Ocupación: la definición única de la base (app.ocupacion_servicio, 0243). Aquí no se cuenta.
  const oc = ocupacionDe(hoy.ocupacion ?? censo.ocupacion, censo.pacientes.length);
  const { carga, sinTratante } = cargaPorTratante(censo);
  const umbralFuera = normalizarConfig(censo.config).fuera_alerta_horas;
  const fuera = censo.pacientes.filter((p) => p.fuera);
  const pendientes = pendientesDelTablero(hoy);
  const umbralEspera = umbralEsperaCama(normalizarConfig(censo.config));
  const re = resumenEspera(censo.pacientes, umbralEspera, hoy.generado_en);
  const censables = oc.censables;
  // Reloj de cadera: con meta de tiempo y sin entrar a quirófano (mismo cálculo que la ficha).
  const ahoraTablero = new Date(hoy.generado_en);
  const relojes = censo.pacientes
    .filter((p) => p.meta_tiempo && !(p.cirugia?.estado === "realizada"))
    .map((p) => relojMeta(p.meta_tiempo, inicioRelojMeta(p), ahoraTablero))
    .filter((r): r is NonNullable<typeof r> => r !== null);
  return {
    ocupacion: {
      ocupadas: oc.camasPropias,
      censables,
      porcentaje: oc.porcentaje,
      sobreocupacion: oc.sobreocupacion,
      enEspera: oc.enUrgencias,
      enOtroServicio: oc.enCamaAjena,
      total: censo.pacientes.length,
    },
    fuera: {
      total: fuera.length,
      sinCama: fuera.filter(fueraSinCama).length,
      umbralHoras: umbralFuera,
      mucho: fuera
        .filter((p) => fueraPasaDelUmbral(p.fuera, umbralFuera, hoy.generado_en))
        .map((p) => ({ estanciaId: p.estancia_id, nombre: p.paciente.nombre, cama: p.cama })),
    },
    espera: {
      total: re.total,
      porLugar: (({ urgencias, recuperacion, otro }) => ({ urgencias, recuperacion, otro }))(
        cuentaEspera(censo.pacientes),
      ),
      umbralHoras: umbralEspera,
      mucho: re.mucho,
      masAntiguo: re.masAntiguo?.espera_cama
        ? {
            estanciaId: re.masAntiguo.estancia_id,
            nombre: re.masAntiguo.paciente.nombre,
            lugar: lugarEspera(re.masAntiguo.espera_cama),
            desde: re.masAntiguo.espera_cama.desde,
            aproximada: re.masAntiguo.espera_cama.aproximada ?? false,
          }
        : null,
    },
    cargaReal: cargaRealDe(hoy.ocupacion ?? censo.ocupacion, censo.pacientes.length),
    graves: hoy.graves.map((g) => ({ estanciaId: g.estancia_id, nombre: g.nombre, cama: g.cama })),
    pendientes,
    pendientesAbiertos:
      hoy.pendientes_resumen?.abiertos ??
      pendientes.filter((p) => p.grupo !== "sin_actualizar_hoy").reduce((n, p) => n + p.conteo, 0),
    carga,
    sinTratante,
    entregas: entregasDelTablero(entregas, nombres),
    porProgramar: {
      ...(() => {
        const listos = listosParaProgramar(censo.pacientes, hoy.generado_en);
        return {
          listos: listos.length,
          conRecomendaciones: listos.filter((l) => l.recomendaciones.length > 0).length,
        };
      })(),
      lesFalta: lesFaltaAlgo(
        censo.pacientes,
        hoy.generado_en,
        normalizarConfig(censo.config).alerta_pendiente_horas,
      ).length,
    },
    relojCadera: {
      corriendo: relojes.length,
      pasados: relojes.filter((r) => r.nivel === "rojo").length,
      horasRojo: censo.pacientes.find((p) => p.meta_tiempo)?.meta_tiempo?.horas_rojo ?? null,
    },
    ingresosNuevos: hoy.guardia_anterior
      ? {
          fecha: hoy.guardia_anterior.fecha,
          total: hoy.guardia_anterior.ingresos.total,
          conPendientes: hoy.guardia_anterior.ingresos.con_pendientes,
          sinCama: hoy.guardia_anterior.ingresos.sin_cama,
          deAlta: hoy.salidas.por_egresar.length + hoy.salidas.altas_detenidas.length,
          noSeHanIdo: hoy.salidas.altas_detenidas.length,
        }
      : null,
  };
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "1 dic 07:12" (hora de Mérida). */
export function fechaHoraCorta(iso: string, zona?: string | null): string {
  const pared = paredEnZona(new Date(iso), zona); // AAAA-MM-DDTHH:MM:SS
  return `${Number(pared.slice(8, 10))} ${MESES[Number(pared.slice(5, 7)) - 1]} ${pared.slice(11, 16)}`;
}

/** El acuse «Recibido» de una entrega (0330), como lo lee la pantalla. */
export interface AcuseDeEntrega {
  /** Nombre de quien recibió. */
  por: string;
  en: string;
  /** La cerró la propia guardia que recibe: su cierre es el acuse. */
  automatico?: boolean;
}

/**
 * «Recibida por Dra. Ana López a las 07:50» o «Sin acuse» (entrevista del 2 dic, punto 10): lo
 * que ven el jefe y el historial. Si la cerró la guardia que recibe, «la cerró quien recibía» ya
 * lo dice: aquí solo quién.
 */
export function textoAcuse(a: AcuseDeEntrega | null | undefined, zona?: string | null): string {
  if (!a) return "Sin acuse";
  return `Recibida por ${a.por} a las ${fechaHoraCorta(a.en, zona).slice(-5)}`;
}

/** "Guardia A → Guardia B · 1 dic 07:12": una entrega de guardia a guardia, en una línea. */
export function lineaDeEntrega(
  e: { entrega: string | null; recibe: string | null; en: string },
  zona?: string | null,
): string {
  return [
    e.entrega && e.recibe ? `Guardia ${e.entrega} → Guardia ${e.recibe}` : null,
    fechaHoraCorta(e.en, zona),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "hoy 07:12", "ayer 19:05" o "28 nov 07:12" (hora de Mérida). */
export function cuandoCorto(iso: string, ahora: Date): string {
  const instante = new Date(iso);
  const pared = paredMerida(instante); // AAAA-MM-DDTHH:MM:SS
  const hhmm = pared.slice(11, 16);
  const dia = pared.slice(0, 10);
  const hoy = fechaMerida(ahora);
  const ayer = fechaMerida(new Date(ahora.getTime() - 86_400_000));
  if (dia === hoy) return `hoy ${hhmm}`;
  if (dia === ayer) return `ayer ${hhmm}`;
  return `${Number(dia.slice(8, 10))} ${MESES[Number(dia.slice(5, 7)) - 1]} ${hhmm}`;
}

/**
 * Hora de corte de la entrega de fábrica (0219; 0592 la regresa a las 09:00) y las opciones de un
 * toque en Servicio. Desde 0592 solo dice «a tiempo»: después se entrega como tardía.
 */
export const HORA_CORTE_ENTREGA_FABRICA = "09:00";
export const HORAS_CORTE_ENTREGA = ["08:00", "09:00", "10:00", "12:00", "19:00"] as const;

/** Lo que dice la base de la entrega del relevo de ahora (app.estado_entrega, 0187). */
export interface EstadoEntregaCrudo {
  /** Día del corte de las 07:00 (AAAA-MM-DD). */
  corte: string;
  entrega: { nombre: string } | null;
  recibe: { nombre: string } | null;
  /** Le tocaba entregar a la guardia siguiente y no se cerró (0592: a las 07:00 siguientes). */
  vencida?: boolean;
  /** Pasó la hora de corte sin cerrarla: todavía se entrega, como tardía (0592). */
  tarde?: boolean;
  /** Quién la cierra: la guardia que entrega o, si nadie de ella estuvo, la que recibe (0219). */
  cierra?: "entrega" | "recibe" | null;
  /** Las 07:00 del corte (0581): desde ahí, sin entrega, la guardia está atrasada. */
  corte_en?: string | null;
  /** La hora de corte (0219): hasta ahí, «a tiempo». */
  limite?: string | null;
  /** Hasta cuándo se cierra: las 07:00 siguientes (0592). */
  hasta?: string | null;
  /** Se debe una guardia (0581, 0592). */
  atrasada?: boolean;
  /** La guardia que se debe ahora, para todos (0592); null si ninguna. */
  debe?: GuardiaQueSeDebe | null;
  /** Hay guardias y residentes en el relevo: corre el flujo completo (nota roja, 0581). */
  con_residentes?: boolean;
  /** El jefe puede darla por entregada (0581). */
  puedo_dar_por_entregada?: boolean;
  /** Quien lee puede cerrarla (la misma regla que exige la base). */
  puedo_cerrar?: boolean;
  cerrada: {
    entregada_en: string;
    guardia_entrega: { nombre: string } | null;
    guardia_recibe: { nombre: string } | null;
    cerro_quien_recibe?: boolean;
    /** 'jefe': la dio por entregada el jefe (0581); 'guardia' o ausente: la cerró la guardia. */
    cierre?: "guardia" | "jefe";
    /** La entregó pasada la hora de corte (0592). */
    tarde?: boolean;
  } | null;
}

export interface EstadoDeLaEntrega {
  /** "Entrega de hoy" o, de 19:00 a medianoche, "Entrega de mañana". */
  titulo: string;
  /**
   * "Guardia A → Guardia B · 07:12", "pendiente · la cierra la Guardia A" o "No se entregó · le
   * tocaba a la Guardia A".
   */
  texto: string;
  cerrada: boolean;
  /** Pasó la hora de corte sin cerrarla (0219): «No se entregó». */
  noSeEntrego: boolean;
  /** La guardia que la cierra (la que entrega o, si nadie de ella estuvo, la que recibe). */
  laCierra: string;
}

/**
 * Si la entrega del relevo de ahora ya se cerró y a qué guardia le toca, en una línea sobria
 * (jefe en el tablero; todos en Hoy en el piso). null sin guardias: no hay relevo que decir.
 */
export function estadoDeLaEntrega(
  e: EstadoEntregaCrudo | null | undefined,
  ahora: Date,
): EstadoDeLaEntrega | null {
  if (!e?.entrega || !e.recibe) return null;
  const hoy = fechaMerida(ahora);
  const titulo =
    e.corte === hoy
      ? "Entrega de hoy"
      : e.corte > hoy
        ? "Entrega de mañana"
        : `Entrega del ${Number(e.corte.slice(8, 10))} ${MESES[Number(e.corte.slice(5, 7)) - 1]}`;
  const c = e.cerrada;
  const laCierra = e.cierra === "recibe" ? e.recibe.nombre : e.entrega.nombre;
  if (c) {
    const de = c.guardia_entrega?.nombre ?? e.entrega.nombre;
    const a = c.guardia_recibe?.nombre ?? e.recibe.nombre;
    return {
      titulo,
      texto:
        c.cierre === "jefe"
          ? `La dio por entregada el jefe · ${paredMerida(new Date(c.entregada_en)).slice(11, 16)}`
          : `Guardia ${de} → Guardia ${a} · ${paredMerida(new Date(c.entregada_en)).slice(11, 16)}${
              c.tarde ? " · tardía" : ""
            }${c.cerro_quien_recibe ? " · la cerró quien recibía" : ""}`,
      cerrada: true,
      noSeEntrego: false,
      laCierra,
    };
  }
  if (e.vencida)
    return {
      titulo,
      texto: `No se entregó · le tocaba a la Guardia ${laCierra}`,
      cerrada: false,
      noSeEntrego: true,
      laCierra,
    };
  return {
    titulo,
    texto: `pendiente${e.tarde ? " · tardía" : ""} · la cierra la Guardia ${laCierra}`,
    cerrada: false,
    noSeEntrego: false,
    laCierra,
  };
}

/** La cuenta del mes de entregas «No se entregó» por guardia (app.entregas_no_hechas_mes, 0222). */
export interface EntregasNoHechasMes {
  /** AAAA-MM (calendario de la zona de la unidad). */
  mes: string;
  desde: string;
  hasta: string;
  /** `tardias`: cuántas de las no hechas se entregaron tarde (0592). */
  guardias: { id: string; nombre: string; no_hechas: number; tardias?: number }[];
  total: number;
  tardias?: number;
}

/**
 * «Entregas no hechas este mes: Guardia A 2 (1 tardía) · Guardia C 1», o null si no hubo ninguna
 * (no se muestra: sobrio). Las tardías cuentan como no hechas y se distinguen (Ángel, 5 dic).
 */
export function textoEntregasNoHechas(c: EntregasNoHechasMes | null | undefined): string | null {
  if (!c || c.total <= 0) return null;
  const partes = c.guardias
    .filter((g) => g.no_hechas > 0)
    .map(
      (g) =>
        `Guardia ${g.nombre} ${g.no_hechas}${
          g.tardias ? ` (${g.tardias} ${g.tardias === 1 ? "tardía" : "tardías"})` : ""
        }`,
    );
  return partes.length ? `Entregas no hechas este mes: ${partes.join(" · ")}` : null;
}
