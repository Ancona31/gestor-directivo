import {
  leerCensoCrudo,
  leerHoyEnElPiso,
  leerPendientesAntiguos,
  leerProgramacion,
} from "@/lib/datos/censo";
import { leerGuardiaEn, type GuardiaEn } from "@/lib/datos/guardias";
import {
  armarAntiguos,
  armarProgramacion,
  type CensoCrudo,
  type HoyEnElPisoCrudo,
  type PendientesAntiguos,
  type Programacion,
} from "@/lib/dominio/censo";
import {
  armarTablero,
  type EntregaCruda,
  type EntregasNoHechasMes,
  type Tablero,
} from "@/lib/dominio/tablero";
import { jefeDeLaPeticion, leerAvisosAcceso, leerServicio, type AvisosAcceso } from "./datos";

export interface DatosTablero {
  servicio: string;
  generadoEn: string;
  tablero: Tablero;
  accesos: AvisosAcceso;
  /** Pendientes más antiguos del servicio (0142); null si no se pudieron leer. */
  antiguos: PendientesAntiguos | null;
  /** Listos para programar y programación condicionada (0156); null si no se pudo leer. */
  programacion: Programacion | null;
  /** Guardia de hoy (0174); null si no hay rotación. */
  guardia: GuardiaEn | null;
  /** Entregas «No se entregó» del mes por guardia (0222); null si no se pudo leer (no se muestra). */
  noHechas: EntregasNoHechasMes | null;
  /**
   * Lecturas que fallaron (lentas o sin red): sus tarjetas dicen «No se pudo leer» con
   * «Reintentar» y el resto del tablero se ve. Antes, la del censo tumbaba la pantalla entera.
   */
  fallas: FallasTablero;
}

export interface FallasTablero {
  /** app.censo_del_dia: ocupación (y los que esperan cama, fuera de la unidad) y carga. */
  censo: boolean;
  /** app.hoy_en_el_piso: graves y pendientes del piso. */
  hoy: boolean;
  /** Entregas de guardia. */
  entregas: boolean;
}

/** Lo que se pasa al armado cuando una lectura falló (su tarjeta no se muestra con esto). */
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

/**
 * Tablero del servicio con la sesión del jefe (la RLS de su servicio decide qué ve). Reutiliza
 * app.hoy_en_el_piso() y app.censo_del_dia() (las mismas lecturas de Hoy en el piso), las
 * entregas de guardia (0093, select con RLS), los avisos de la jefatura, los pendientes más
 * antiguos (app.pendientes_antiguos, 0142, solo el jefe) y la guardia de hoy (app.guardia_en).
 */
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

/** Acuses de unas entregas (0330, select con RLS del servicio); si falla, sin acuses. */
async function leerAcuses(
  cliente: Awaited<ReturnType<typeof jefeDeLaPeticion>>["cliente"],
  ids: string[],
): Promise<Map<string, { recibio_por: string; recibido_en: string; automatico: boolean }>> {
  if (!ids.length) return new Map();
  const { data, error } = await cliente
    .from("acuses_entrega")
    .select("entrega_id, recibio_por, recibido_en, automatico")
    .in("entrega_id", ids);
  if (error || !data) return new Map();
  return new Map(data.map((a) => [a.entrega_id, a]));
}

export async function leerTablero(): Promise<DatosTablero> {
  const { cliente } = await jefeDeLaPeticion();
  const [
    { servicio },
    hoy,
    censo,
    entregas,
    personal,
    guardias,
    accesos,
    antiguos,
    programacion,
    guardia,
    noHechas,
  ] = await Promise.all([
    leerServicio(),
    // Cada tarjeta falla sola: una lectura lenta (el censo llega a pasar el statement_timeout
    // con la máquina cargada, f1-siembra-demo) ya no tumba el tablero.
    leerHoyEnElPiso(cliente).catch(() => null),
    leerCensoCrudo(cliente).catch(() => null),
    cliente
      .from("entregas_guardia")
      .select(
        "id, recibe_id, pacientes, secciones, entregada_en, guardia_entrega_id, guardia_recibe_id, cerro_quien_recibe",
      )
      .order("entregada_en", { ascending: false })
      .limit(2),
    cliente.from("personal").select("id, nombre_completo"),
    cliente.from("guardias").select("id, nombre"),
    leerAvisosAcceso(),
    // Una tarjeta más: si falla, el tablero se muestra sin ella.
    leerPendientesAntiguos(cliente).catch(() => null),
    leerProgramacion(cliente).catch(() => null),
    leerGuardiaEn(cliente).catch(() => null),
    // La cuenta del mes se calcula al leer (0222); si falla, la línea no se muestra.
    leerEntregasNoHechas(cliente),
  ]);
  const ahora = hoy?.generado_en ?? censo?.generado_en ?? new Date().toISOString();
  const nombres = new Map((personal.data ?? []).map((p) => [p.id, p.nombre_completo]));
  // De guardia a guardia, según la rotación al entregar (0177, 0185). Quien tocó el botón
  // (entrega_por) es solo auditoría: no se lee aquí. Las entregas viejas traen recibe_id.
  const guardiaPorId = new Map((guardias.data ?? []).map((g) => [g.id, g.nombre]));
  // «Recibido» de la guardia que entra (0330): quién y cuándo; sin acuse, «Sin acuse».
  const acuses = await leerAcuses(
    cliente,
    (entregas.error ? [] : (entregas.data ?? [])).map((e) => e.id),
  );
  const crudas: EntregaCruda[] = (entregas.error ? [] : (entregas.data ?? [])).map((e) => {
    const a = acuses.get(e.id);
    return {
      ...e,
      guardia_entrega: e.guardia_entrega_id
        ? (guardiaPorId.get(e.guardia_entrega_id) ?? null)
        : null,
      guardia_recibe: e.guardia_recibe_id ? (guardiaPorId.get(e.guardia_recibe_id) ?? null) : null,
      recibida: a
        ? {
            por: nombres.get(a.recibio_por) ?? "alguien de la guardia",
            en: a.recibido_en,
            automatico: a.automatico,
          }
        : null,
    };
  });
  return {
    servicio,
    generadoEn: ahora,
    tablero: armarTablero(hoy ?? hoyVacio(ahora), censo ?? censoVacio(ahora), crudas, nombres),
    accesos,
    antiguos: antiguos ? armarAntiguos(antiguos) : null,
    programacion: programacion ? armarProgramacion(programacion) : null,
    guardia,
    noHechas,
    fallas: { censo: !censo, hoy: !hoy, entregas: Boolean(entregas.error) },
  };
}
