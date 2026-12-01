import type { ClienteSupabase } from "./cookies";

/**
 * Lectura de la guardia del momento (app.guardia_en, 0174) con la sesión de quien consulta:
 * jefe, personal o quirófano de su servicio. Si falla o no hay rotación, null: las pantallas que
 * la muestran simplemente no la muestran.
 */

export interface ResidenteDeGuardia {
  id: string;
  nombre: string;
  grado: string | null;
}

export interface CoberturaDeGuardia {
  dia: string;
  guardia: { id: string; nombre: string; origen: string } | null;
  cubren: ResidenteDeGuardia[];
  faltan: (ResidenteDeGuardia & { motivo: string; hasta: string })[];
}

export interface GuardiaEn {
  instante: string;
  configurada: boolean;
  actual: CoberturaDeGuardia & { desde: string; hasta: string };
  relevo: { corte: string; entrega: CoberturaDeGuardia; recibe: CoberturaDeGuardia };
}

export async function leerGuardiaEn(
  cliente: ClienteSupabase,
  instante?: Date,
): Promise<GuardiaEn | null> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("guardia_en", instante ? { instante: instante.toISOString() } : {});
  if (error || !data) return null;
  const g = data as unknown as GuardiaEn;
  return g.configurada ? g : null;
}

/** Un equipo del relevo: la guardia y sus integrantes de ese día (presentes y ausentes). */
export interface EquipoDelRelevo {
  guardia: string;
  presentes: ResidenteDeGuardia[];
  ausentes: (ResidenteDeGuardia & { motivo: string })[];
}

/** La entrega de guardia a guardia (0185): qué guardia entrega y cuál recibe, con su gente. */
export interface RelevoDeLaEntrega {
  entrega: EquipoDelRelevo;
  recibe: EquipoDelRelevo;
}

/**
 * El relevo que muestra la entrega (el de las 07:00 más cercano, de app.guardia_en). null si el
 * servicio no tiene rotación o le falta la guardia de alguno de los dos días (p. ej. la rotación
 * arranca hoy): la entrega no inventa equipos y no se puede cerrar. Lo que se registra lo vuelve
 * a decidir la base al cerrar (app.fn_entregar_guardia), con la misma regla.
 */
export function relevoDeLaEntrega(g: GuardiaEn | null): RelevoDeLaEntrega | null {
  const e = g?.relevo.entrega;
  const r = g?.relevo.recibe;
  if (!e?.guardia || !r?.guardia) return null;
  const equipo = (c: CoberturaDeGuardia & { guardia: { nombre: string } }): EquipoDelRelevo => ({
    guardia: c.guardia.nombre,
    presentes: c.cubren,
    ausentes: c.faltan,
  });
  return {
    entrega: equipo({ ...e, guardia: e.guardia }),
    recibe: equipo({ ...r, guardia: r.guardia }),
  };
}
