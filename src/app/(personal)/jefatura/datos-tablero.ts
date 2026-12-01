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
  const [{ servicio }, hoy, censo, entregas, personal, accesos, antiguos, programacion, guardia] =
    await Promise.all([
      leerServicio(),
      leerHoyEnElPiso(cliente),
      leerCensoCrudo(cliente),
      cliente
        .from("entregas_guardia")
        .select("entrega_por, recibe_id, pacientes, secciones, entregada_en")
        .order("entregada_en", { ascending: false })
        .limit(2),
      cliente.from("personal").select("id, nombre_completo"),
      leerAvisosAcceso(),
      // Una tarjeta más: si falla, el tablero se muestra sin ella.
      leerPendientesAntiguos(cliente).catch(() => null),
      leerProgramacion(cliente).catch(() => null),
      leerGuardiaEn(cliente).catch(() => null),
    ]);
  if (entregas.error)
    throw new Error(`No se pudo leer la entrega de guardia: ${entregas.error.message}`);
  const nombres = new Map((personal.data ?? []).map((p) => [p.id, p.nombre_completo]));
  return {
    servicio,
    generadoEn: hoy.generado_en,
    tablero: armarTablero(hoy, censo, (entregas.data ?? []) as EntregaCruda[], nombres),
    accesos,
    antiguos: antiguos ? armarAntiguos(antiguos) : null,
    programacion: programacion ? armarProgramacion(programacion) : null,
    guardia,
  };
}
