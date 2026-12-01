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
  type PendientesAntiguos,
  type Programacion,
} from "@/lib/dominio/censo";
import { armarTablero, type EntregaCruda, type Tablero } from "@/lib/dominio/tablero";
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
}

/**
 * Tablero del servicio con la sesión del jefe (la RLS de su servicio decide qué ve). Reutiliza
 * app.hoy_en_el_piso() y app.censo_del_dia() (las mismas lecturas de Hoy en el piso), las
 * entregas de guardia (0093, select con RLS), los avisos de la jefatura, los pendientes más
 * antiguos (app.pendientes_antiguos, 0142, solo el jefe) y la guardia de hoy (app.guardia_en).
 */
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
  ] = await Promise.all([
    leerServicio(),
    leerHoyEnElPiso(cliente),
    leerCensoCrudo(cliente),
    cliente
      .from("entregas_guardia")
      .select(
        "recibe_id, pacientes, secciones, entregada_en, guardia_entrega_id, guardia_recibe_id",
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
  ]);
  if (entregas.error)
    throw new Error(`No se pudo leer la entrega de guardia: ${entregas.error.message}`);
  const nombres = new Map((personal.data ?? []).map((p) => [p.id, p.nombre_completo]));
  // De guardia a guardia, según la rotación al entregar (0177, 0185). Quien tocó el botón
  // (entrega_por) es solo auditoría: no se lee aquí. Las entregas viejas traen recibe_id.
  const guardiaPorId = new Map((guardias.data ?? []).map((g) => [g.id, g.nombre]));
  const crudas: EntregaCruda[] = (entregas.data ?? []).map((e) => ({
    ...e,
    guardia_entrega: e.guardia_entrega_id ? (guardiaPorId.get(e.guardia_entrega_id) ?? null) : null,
    guardia_recibe: e.guardia_recibe_id ? (guardiaPorId.get(e.guardia_recibe_id) ?? null) : null,
  }));
  return {
    servicio,
    generadoEn: hoy.generado_en,
    tablero: armarTablero(hoy, censo, crudas, nombres),
    accesos,
    antiguos: antiguos ? armarAntiguos(antiguos) : null,
    programacion: programacion ? armarProgramacion(programacion) : null,
    guardia,
  };
}
