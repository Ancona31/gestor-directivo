import { errorCenso } from "./censo/errores";
import type { ClienteSupabase } from "./cookies";
import { ventanaDeEntrega, type VentanaEntrega } from "@/lib/dominio/entrega";
import type { GuardiaQueSeDebe } from "@/lib/dominio/corte-guardia";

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
  /**
   * «Recibido» de la guardia que entra (0330): quién y cuándo; null «Sin acuse». `automatico`: la
   * cerró la propia guardia que recibe y su cierre es el acuse.
   */
  recibida?: AcuseEntrega | null;
  /** Cuántos pacientes llevan «qué vigilar» en esta entrega (0330). */
  vigilar?: number;
  /** Día del corte del relevo que entregó (AAAA-MM-DD): su periodo, para el historial (0331). */
  relevo?: string | null;
  /** 'jefe': la dio por entregada el jefe (0581); 'guardia' o ausente: la cerró la guardia. */
  cierre?: "guardia" | "jefe";
  /** La guardia la entregó pasada la hora de corte (0592): cuenta como no hecha, como tardía. */
  tarde?: boolean;
}

/** El acuse «Recibido» de una entrega (0330). */
export interface AcuseEntrega {
  por: { id: string; nombre: string };
  en: string;
  automatico: boolean;
}

/**
 * La entrega del relevo de quien consulta (app.estado_entrega, 0187, 0219, 0592): qué guardia la
 * cierra, si quien consulta puede cerrarla (misma regla que app.fn_entregar_guardia) y, si ya se
 * cerró, cómo. Una sola por relevo; a tiempo hasta la hora de corte (09:00 de fábrica), tardía
 * hasta las 07:00 siguientes (`hasta`) y después queda «No se entregó». `debe`: la guardia que se
 * debe ahora, para todos (la nota roja y el cuadro congelado).
 */
export interface EstadoEntrega {
  /** Día del corte de las 07:00 del relevo (AAAA-MM-DD). */
  corte: string;
  entrega: { id: string; nombre: string } | null;
  recibe: { id: string; nombre: string } | null;
  /** Desde cuándo se puede cerrar: las 05:00 del día del corte en la hora del servicio (0330). */
  inicio?: string | null;
  /** La hora de corte del servicio en el día del corte: hasta ahí, «a tiempo». */
  limite?: string | null;
  /** Hasta cuándo se puede cerrar: las 07:00 siguientes, cuando le toca a la que sigue (0592). */
  hasta?: string | null;
  /** Todavía no son las 05:00: no se cierra (0330, también en la base). */
  antes_de_hora?: boolean;
  /** Pasó la hora de corte sin cerrarla: todavía se entrega, como tardía (0592). */
  tarde?: boolean;
  /** Pasaron las 07:00 siguientes sin cerrarla: «No se entregó». */
  vencida?: boolean;
  /** Qué guardia la cierra: la que entrega o, si nadie de ella estuvo, la que recibe. */
  cierra?: "entrega" | "recibe" | null;
  puedo_cerrar: boolean;
  /** Quien mira es de la guardia que recibe y la entrega cerrada aún no tiene acuse (0330). */
  puedo_recibir?: boolean;
  /** Las 07:00 del corte (0581): desde ahí, sin entrega, la guardia está atrasada. */
  corte_en?: string | null;
  /** Se debe una guardia (0581, 0592): la misma condición que `debe`. */
  atrasada?: boolean;
  /** La guardia que se debe ahora, la vea quien la vea (0592); null si no se debe ninguna. */
  debe?: GuardiaQueSeDebe | null;
  /** Guardias y residentes en el relevo: corre el flujo completo (nota roja). Sin ellos, manual. */
  con_residentes?: boolean;
  /** El jefe puede darla por entregada (0581). */
  puedo_dar_por_entregada?: boolean;
  cerrada: EntregaRegistrada | null;
  /**
   * La otra entrega que le hicieron a la guardia de quien mira y todavía puede acusar (1371): la
   * tardía de la guardia anterior, junto a la propia, de 05:00 a 07:00; `hasta`: las 07:00.
   */
  por_recibir?: EstadoEntrega | null;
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
 * La guardia del momento y la ventana del acceso a la entrega (de las 05:00 a las 07:00 siguientes,
 * punto 3 de la ronda del 2 dic y 0592) con las mismas dos lecturas. La ventana existe aunque el servicio
 * aún no tenga rotación: la entrega se puede recorrer igual. Si falla la lectura, null: el acceso
 * no se muestra.
 */
export async function leerGuardiaYVentana(
  cliente: ClienteSupabase,
  instante?: Date,
  /** Si la lectura falla, lanza (el tablero dice «No se pudo leer»); sin rotación sigue en null. */
  lanzar = false,
): Promise<{
  guardia: GuardiaEn | null;
  ventana: VentanaEntrega | null;
  /** La entrega del relevo de ahora aunque el servicio no tenga rotación (el jefe la cierra a mano). */
  estado?: EstadoEntrega | null;
}> {
  const [guardia, estado] = await Promise.all([
    cliente.schema("app").rpc("guardia_en", instante ? { instante: instante.toISOString() } : {}),
    cliente.schema("app").rpc("estado_entrega", {}),
  ]);
  if (lanzar && guardia.error) throw errorCenso(guardia.error);
  if (guardia.error || !guardia.data) return { guardia: null, ventana: null };
  const g = guardia.data as unknown as Omit<GuardiaEn, "entrega">;
  const e = estado.error || !estado.data ? null : (estado.data as unknown as EstadoEntrega);
  const ventana = e ? ventanaDeEntrega(g.relevo?.corte, e.hasta ?? e.limite, e.inicio) : null;
  if (!g.configurada) return { guardia: null, ventana, estado: e };
  return { guardia: { ...g, entrega: e }, ventana, estado: e };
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
  /**
   * Próximo instante en que el relevo de quien mira puede cambiar solo (las 19:00 del corte, las
   * 05:00 o las 07:00 siguientes): la pantalla se pone al día sola.
   */
  vigenteHasta: string;
}

/**
 * Cuándo puede cambiar solo el relevo de quien mira (0592): a las 19:00 del corte (el relevo de
 * siempre pasa al siguiente), a las 05:00 siguientes (la que recibió ya entrega la suya) o a las
 * 07:00 siguientes (la que se debía queda no entregada). El primero que no ha pasado. Entregar o
 * que el jefe la cierre también lo cambian, pero eso refresca la pantalla por su cuenta.
 */
function proximoCambio(corte: string, instante: string): string {
  const c = Date.parse(corte);
  const t = Date.parse(instante);
  const h = 3_600_000;
  const siguiente = [12 * h, 22 * h, 24 * h].map((x) => c + x).find((x) => !(x <= t));
  return new Date(siguiente ?? c + 24 * h).toISOString();
}

/**
 * El relevo que muestra la entrega (el de quien mira, de app.guardia_en: el que se debe o, sin
 * deuda, el de las 07:00 más cercano). null si el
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
    vigenteHasta: proximoCambio(g.relevo.corte, g.instante),
  };
}

/**
 * Solo el jefe: hasta qué hora la entrega de las 07:00 es «a tiempo» (0219; 07:15 a 19:00, de
 * fábrica 09:00; después todavía se entrega, como tardía, 0592). Devuelve la vigente ("HH:MM").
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

/**
 * La última entrega cerrada del servicio, con su acuse (0330): el historial que se lee en la
 * entrega fuera del horario («Guardia A → Guardia B · 07:40 · Recibida por … a las …»). Con la
 * sesión de quien mira (RLS del servicio); null si no hay o no se pudo leer.
 */
export async function leerUltimaEntrega(
  cliente: ClienteSupabase,
): Promise<EntregaRegistrada | null> {
  const { data, error } = await cliente
    .from("entregas_guardia")
    .select(
      "id, entregada_en, pacientes, relevo, guardia_entrega_id, guardia_recibe_id, cerro_quien_recibe, cierre, tarde",
    )
    .order("entregada_en", { ascending: false })
    .limit(1);
  const e = error ? null : data?.[0];
  if (!e) return null;
  const ids = [e.guardia_entrega_id, e.guardia_recibe_id].filter((x): x is string => !!x);
  const [guardias, acuse] = await Promise.all([
    ids.length
      ? cliente.from("guardias").select("id, nombre").in("id", ids)
      : Promise.resolve({ data: [] as { id: string; nombre: string }[], error: null }),
    cliente
      .from("acuses_entrega")
      .select("recibio_por, recibido_en, automatico")
      .eq("entrega_id", e.id)
      .maybeSingle(),
  ]);
  const nombre = new Map((guardias.data ?? []).map((g) => [g.id, g.nombre]));
  const guardia = (id: string | null) => {
    const n = id ? nombre.get(id) : undefined;
    return id && n ? { id, nombre: n } : null;
  };
  let recibida: AcuseEntrega | null = null;
  if (acuse.data) {
    const { data: p } = await cliente
      .from("personal")
      .select("id, nombre_completo")
      .eq("id", acuse.data.recibio_por)
      .maybeSingle();
    recibida = {
      por: { id: acuse.data.recibio_por, nombre: p?.nombre_completo ?? "alguien de la guardia" },
      en: acuse.data.recibido_en,
      automatico: acuse.data.automatico,
    };
  }
  return {
    id: e.id,
    entregada_en: e.entregada_en,
    pacientes: e.pacientes,
    guardia_entrega: guardia(e.guardia_entrega_id),
    guardia_recibe: guardia(e.guardia_recibe_id),
    cerro_quien_recibe: e.cerro_quien_recibe,
    relevo: e.relevo,
    cierre: e.cierre === "jefe" ? "jefe" : "guardia",
    tarde: e.tarde,
    recibida,
  };
}
