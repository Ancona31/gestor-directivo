import { errorCenso } from "./censo/errores";
import type { ClienteSupabase } from "./cookies";
import { ventanaDeEntrega, type VentanaEntrega } from "@/lib/dominio/entrega";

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
  /**
   * Quien no cubre por una ausencia, con hasta cuándo. El motivo solo llega si quien consulta es
   * el jefe (o su suplente) o la propia persona (0270); para los demás es null: «Ausente».
   */
  faltan: (ResidenteDeGuardia & { motivo: string | null; hasta: string })[];
}

/** Una entrega registrada, como la devuelve la base (app.entrega_guardia_json). */
export interface EntregaRegistrada {
  id: string;
  entregada_en: string;
  pacientes: number;
  guardia_entrega: { id: string; nombre: string } | null;
  guardia_recibe: { id: string; nombre: string } | null;
  /** La cerró alguien de la guardia que recibía: nadie de la que entregaba estuvo (0219). */
  cerro_quien_recibe?: boolean;
}

/**
 * La entrega del relevo de ahora (app.estado_entrega, 0187, 0219): qué guardia la cierra, si quien
 * consulta puede cerrarla (misma regla que app.fn_entregar_guardia) y, si ya se cerró, cómo. Una
 * sola por relevo; se puede cerrar hasta la hora de corte (09:00 de fábrica) y después queda «No
 * se entregó».
 */
export interface EstadoEntrega {
  /** Día del corte de las 07:00 del relevo (AAAA-MM-DD). */
  corte: string;
  entrega: { id: string; nombre: string } | null;
  recibe: { id: string; nombre: string } | null;
  /** Instante límite para cerrarla (la hora de corte del servicio en el día del corte). */
  limite?: string | null;
  /** Pasó la hora de corte sin cerrarla: «No se entregó». */
  vencida?: boolean;
  /** Qué guardia la cierra: la que entrega o, si nadie de ella estuvo, la que recibe. */
  cierra?: "entrega" | "recibe" | null;
  puedo_cerrar: boolean;
  cerrada: EntregaRegistrada | null;
}

export interface GuardiaEn {
  instante: string;
  configurada: boolean;
  actual: CoberturaDeGuardia & { desde: string; hasta: string };
  relevo: { corte: string; entrega: CoberturaDeGuardia; recibe: CoberturaDeGuardia };
  /** La entrega de este relevo; null si no se pudo leer. */
  entrega: EstadoEntrega | null;
}

export async function leerGuardiaEn(
  cliente: ClienteSupabase,
  instante?: Date,
): Promise<GuardiaEn | null> {
  return (await leerGuardiaYVentana(cliente, instante)).guardia;
}

/**
 * La guardia del momento y la ventana del acceso a la entrega (de las 05:00 a la hora de corte,
 * punto 3 de la ronda del 2 dic) con las mismas dos lecturas. La ventana existe aunque el servicio
 * aún no tenga rotación: la entrega se puede recorrer igual. Si falla la lectura, null: el acceso
 * no se muestra.
 */
export async function leerGuardiaYVentana(
  cliente: ClienteSupabase,
  instante?: Date,
): Promise<{ guardia: GuardiaEn | null; ventana: VentanaEntrega | null }> {
  const [guardia, estado] = await Promise.all([
    cliente.schema("app").rpc("guardia_en", instante ? { instante: instante.toISOString() } : {}),
    cliente.schema("app").rpc("estado_entrega", {}),
  ]);
  if (guardia.error || !guardia.data) return { guardia: null, ventana: null };
  const g = guardia.data as unknown as Omit<GuardiaEn, "entrega">;
  const e = estado.error || !estado.data ? null : (estado.data as unknown as EstadoEntrega);
  const ventana = e ? ventanaDeEntrega(g.relevo?.corte, e.limite) : null;
  if (!g.configurada) return { guardia: null, ventana };
  return { guardia: { ...g, entrega: e }, ventana };
}

/** Un equipo del relevo: la guardia y sus integrantes de ese día (presentes y ausentes). */
export interface EquipoDelRelevo {
  /** Id de la guardia: se manda al cerrar para que la base compruebe que el relevo no cambió. */
  id: string;
  guardia: string;
  presentes: ResidenteDeGuardia[];
  /** Motivo null si quien consulta no es jefe ni la propia persona (0270). */
  ausentes: (ResidenteDeGuardia & { motivo: string | null })[];
}

/** La entrega de guardia a guardia (0185): qué guardia entrega y cuál recibe, con su gente. */
export interface RelevoDeLaEntrega {
  entrega: EquipoDelRelevo;
  recibe: EquipoDelRelevo;
  /** Instante en que este relevo deja de ser el de ahora (las 19:00 del día del corte). */
  vigenteHasta: string;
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
  if (!g || !e?.guardia || !r?.guardia) return null;
  const equipo = (
    c: CoberturaDeGuardia & { guardia: { id: string; nombre: string } },
  ): EquipoDelRelevo => ({
    id: c.guardia.id,
    guardia: c.guardia.nombre,
    presentes: c.cubren,
    ausentes: c.faltan,
  });
  return {
    entrega: equipo({ ...e, guardia: e.guardia }),
    recibe: equipo({ ...r, guardia: r.guardia }),
    // El corte de las 07:00 más cercano rige de 19:00 a 19:00: deja de regir 12 h después.
    vigenteHasta: new Date(Date.parse(g.relevo.corte) + 12 * 3_600_000).toISOString(),
  };
}

/**
 * Solo el jefe: hasta qué hora la guardia saliente puede cerrar la entrega de las 07:00 (0219;
 * 07:15 a 19:00, de fábrica 09:00). Devuelve la vigente ("HH:MM").
 */
export async function configurarCorteEntrega(
  cliente: ClienteSupabase,
  hora: string,
): Promise<string> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_configurar_corte_entrega", { p_hora: hora });
  if (error) throw errorCenso(error);
  return String(data);
}
