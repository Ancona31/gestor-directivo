import { leerCensoCrudo, leerHoyEnElPiso, leerPrioritariosDelJefe } from "@/lib/datos/censo";
import { leerHilos } from "@/lib/datos/censo/lectura";
import {
  decisionesDeCirugia,
  valoracionesDetenidas,
  type ValoracionDelJefe,
} from "@/lib/dominio/censo";
import type { LecturaPrioritarios } from "@/lib/dominio/prioritarios";
import { leerHuellaEnVivo } from "@/lib/datos/en-vivo";
import { leerEntregasRecientes } from "@/lib/datos/entregas-recientes";
import { leerGuardiaYVentana, type EstadoEntrega, type GuardiaEn } from "@/lib/datos/guardias";
import type { CensoCrudo, HoyEnElPisoCrudo } from "@/lib/dominio/censo";
import {
  armarTablero,
  type EntregaTablero,
  type EntregasNoHechasMes,
  type Tablero,
} from "@/lib/dominio/tablero";
import { jefeDeLaPeticion, leerAvisosAcceso, leerServicio, type AvisosAcceso } from "./datos";

/**
 * Tablero del servicio, acomodo 1 «Cuatro bloques» (maqueta tablero-del-servicio.html v2, estado
 * «Hoy: solo Piso»; entrevista del 2 dic, puntos 28–31). Solo cifras generales: las listas de
 * pacientes, los pendientes y la programación viven en Resumen de piso. Por eso aquí ya NO se leen
 * app.pendientes_antiguos().
 */
export interface DatosTablero {
  servicio: string;
  generadoEn: string;
  tablero: Tablero;
  /** Avisos de acceso y altas recientes; null si no se pudieron leer (la franja lo dice). */
  accesos: AvisosAcceso | null;
  /** Guardia de hoy (0174); null si no hay rotación (o no se pudo leer: ver `fallas.guardia`). */
  guardia: GuardiaEn | null;
  /** La entrega del relevo de ahora, también sin rotación (0581: guardia sin entregar). */
  estadoEntrega?: EstadoEntrega | null;
  /** Entregas «No se entregó» del mes por guardia (0222); null si no se pudo leer (no se muestra). */
  noHechas: EntregasNoHechasMes | null;
  /** «Mis prioritarios» (0380): abiertos, hechos del día y el mes; null si no se pudo leer. */
  prioritarios: LecturaPrioritarios | null;
  /**
   * Valoraciones (entregas 5 y 6): las decisiones de cirugía que solo el jefe toma (celda de
   * «Solo tú lo resuelves») y la cifra «Valoraciones detenidas». null si el censo no se leyó.
   */
  valoraciones: ValoracionesTablero | null;
  /** Lecturas que fallaron: su bloque dice «No se pudo leer» con «Reintentar»; el resto se ve. */
  fallas: FallasTablero;
  /** La huella del en vivo con que se pinta (q2), leída antes que todo lo demás. */
  huellaEnVivo?: string | null;
}

export interface ValoracionesTablero {
  decisiones: ValoracionDelJefe[];
  detenidas: { n: number; masAntiguaDesde: string | null };
}

export interface FallasTablero {
  /** app.censo_del_dia: carga, camas propias, espera de cama, carga por tratante y por programar. */
  censo: boolean;
  /** app.hoy_en_el_piso: graves. */
  hoy: boolean;
  /** Entregas de guardia (la última y la anterior, en la franja del jefe). */
  entregas: boolean;
  /** Avisos de acceso y altas recientes. */
  accesos?: boolean;
  /** Guardia de hoy (bloque Administrativo). */
  guardia?: boolean;
}

/** Lo que se pasa al armado cuando una lectura falló (su bloque no se muestra con esto). */
function hoyVacio(ahora: string): HoyEnElPisoCrudo {
  return {
    guardia: { fecha: ahora.slice(0, 10), desde: ahora, hasta: ahora },
    generado_en: ahora,
    graves: [],
    ingresos: { total: 0, con_pendientes: 0, sin_cama: 0, lista: [] },
    cirugias_hoy: { programadas: 0, realizadas: 0, suspendidas: 0, por_operar: 0, lista: [] },
    pendientes_por_tipo: [],
    salidas: { por_egresar: [], altas_detenidas: [], prealtas: [] },
    preparar_manana: [],
    ocupacion: null,
  };
}
function censoVacio(ahora: string): CensoCrudo {
  return {
    fecha_bitacora: ahora.slice(0, 10),
    desde: ahora,
    hasta: ahora,
    generado_en: ahora,
    servicio: null,
    config: {},
    ocupacion: null,
    contadores_base: { ingresos: 0, egresos: 0, cirugias_realizadas: 0 },
    pacientes: [],
    egresos_del_dia: [],
    cirugias_dia_previo: [],
  };
}

async function leerEntregasNoHechas(
  cliente: Awaited<ReturnType<typeof jefeDeLaPeticion>>["cliente"],
): Promise<EntregasNoHechasMes | null> {
  try {
    const { data, error } = await cliente.schema("app").rpc("entregas_no_hechas_mes");
    return error || !data ? null : (data as unknown as EntregasNoHechasMes);
  } catch {
    return null;
  }
}

/**
 * Con la sesión del jefe (la RLS de su servicio decide qué ve): app.hoy_en_el_piso() y
 * app.censo_del_dia() (las mismas lecturas de Resumen de piso), las dos últimas entregas de
 * guardia con su acuse, la cuenta del mes de las no hechas, los avisos de la jefatura y la guardia
 * de hoy. Cada lectura falla sola: una lenta (el censo llega a pasar el statement_timeout con la
 * máquina cargada) ya no tumba el tablero.
 */
export async function leerTablero(): Promise<DatosTablero> {
  const { cliente } = await jefeDeLaPeticion();
  // En vivo (q2): la huella con que se pinta el tablero, ANTES que sus lecturas (ver
  // `capturaDeLaPeticion` en _piso/datos.ts: así un cambio en medio nunca se pierde).
  const huellaEnVivo = await leerHuellaEnVivo(cliente);
  const [{ servicio }, hoy, censo, entregas, accesos, guardia, noHechas, prioritarios, hilos] =
    await Promise.all([
      leerServicio(),
      leerHoyEnElPiso(cliente).catch(() => null),
      leerCensoCrudo(cliente).catch(() => null),
      leerEntregasRecientes(cliente, 2).catch((): EntregaTablero[] | null => null),
      leerAvisosAcceso().catch(() => null),
      leerGuardiaYVentana(cliente, undefined, true)
        .then((g) => ({ ok: true as const, g: g.guardia, e: g.estado ?? null }))
        .catch(() => ({ ok: false as const, g: null, e: null })),
      // La cuenta del mes se calcula al leer (0222); si falla, la línea no se muestra.
      leerEntregasNoHechas(cliente),
      // «Mis prioritarios» (0380), en la franja «Solo tú lo resuelves»; si falla, la celda no sale.
      leerPrioritariosDelJefe(cliente).catch(() => null),
      // El hilo de cada valoración (0469): nunca falla (sin él, todo se ve como antes).
      leerHilos(cliente),
    ]);
  // Los pacientes del censo con el hilo de cada pendiente (la misma junta que el censo).
  const conHilo = censo
    ? censo.pacientes.map((p) => ({
        estancia_id: p.estancia_id,
        cama: p.cama,
        paciente: { nombre: p.paciente.nombre },
        pendientes: p.pendientes.map((x) => ({ id: x.id, hilo: hilos.nodos.get(x.id) ?? null })),
      }))
    : null;
  const ahora = hoy?.generado_en ?? censo?.generado_en ?? new Date().toISOString();
  const tablero = armarTablero(hoy ?? hoyVacio(ahora), censo ?? censoVacio(ahora), [], new Map());
  return {
    huellaEnVivo,
    servicio,
    generadoEn: ahora,
    tablero: { ...tablero, entregas: entregas ?? [] },
    accesos,
    guardia: guardia.g,
    estadoEntrega: guardia.e,
    noHechas,
    prioritarios,
    valoraciones: conHilo
      ? {
          decisiones: decisionesDeCirugia(conHilo),
          detenidas: valoracionesDetenidas(conHilo),
        }
      : null,
    fallas: {
      censo: !censo,
      hoy: !hoy,
      entregas: entregas === null,
      accesos: accesos === null,
      guardia: !guardia.ok,
    },
  };
}
