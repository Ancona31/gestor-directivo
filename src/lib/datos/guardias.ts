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
