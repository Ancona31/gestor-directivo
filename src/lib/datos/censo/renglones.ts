/**
 * El censo que se pone al día por paciente (fase 3): la página trae a todos y, cuando cambia, entra o sale uno, se lee
 * solo su renglón y se junta aquí. Lo juntado es igual a la lectura completa: los renglones sueltos llegan armados por
 * la misma función, quién está y en qué orden lo dice la base (`orden`) y lo que depende de todos sale de
 * `censoDeTodos`. Los prioritarios del jefe son lo único de un renglón que cambia con la guardia: llegan siempre
 * completos y se ponen aquí en los de todos.
 *
 * Lo puro. Lo que lee el servidor está en `leer-renglones.ts`, y cuándo se usa, en `por-paciente.ts` del piso.
 */
import { cubre, esPosterior, llegaHasta, mismoSello, type Hasta } from "@/lib/en-vivo/cursor";
import {
  prioritariosPorPendiente,
  type LecturaPrioritarios,
  type Prioritario,
} from "@/lib/dominio/prioritarios";
import { censoDeTodos } from "./de-todos";
import type { CensoDelDia, CensoDelServicio, Contado, PacienteSuelto } from "./lectura";

/** Más de estos a la vez, o una página más vieja que esto, y se lee todo: también avanza lo que cambia con la hora. */
export const MAXIMO_RENGLONES = 8;
export const VIGENCIA_PAGINA_MS = 5 * 60_000;

/** Lo que contesta el servidor: esos pacientes (los que siguen), lo del servicio y quiénes están, en su orden. */
export interface RenglonesDelCenso {
  servicio: CensoDelServicio;
  contado: Contado;
  orden: string[];
  /** Todos los del servicio, con los avisos que se le deben a quien mira. */
  prioritarios: LecturaPrioritarios;
  pacientes: PacienteSuelto[];
}

/** Lo leído suelto sobre una página, cada renglón con el cursor con que se leyó. `p` null: entonces ya no estaba. */
export interface Sueltos {
  renglones: ReadonlyMap<string, { p: PacienteSuelto | null; cursor: string }>;
  ultimo: (Omit<RenglonesDelCenso, "pacientes"> & { cursor: string }) | null;
}
export const SIN_SUELTOS: Sueltos = { renglones: new Map(), ultimo: null };

/**
 * Suma lo que llegó. Una respuesta que salió antes y llega después no tapa lo que ya se leyó más nuevo. De quien ya no
 * está (`pedidos`: por quiénes se preguntó) se anota que salió: si regresa, lo de antes de irse no vale.
 */
export function conRenglones(
  s: Sueltos,
  r: RenglonesDelCenso,
  cursor: string,
  pedidos: Iterable<string> = [],
): Sueltos {
  const { pacientes, ...ultimo } = r;
  const renglones = new Map(s.renglones);
  const poner = (id: string, p: PacienteSuelto | null) => {
    if (!esPosterior(renglones.get(id)?.cursor ?? null, cursor)) renglones.set(id, { p, cursor });
  };
  for (const p of pacientes) poner(p.estancia_id, { ...p, leidoEn: r.servicio.generadoEn });
  const estan = new Set([...r.orden, ...pacientes.map((p) => p.estancia_id)]);
  for (const id of [...pedidos, ...s.renglones.keys(), ...(s.ultimo?.orden ?? [])])
    if (!estan.has(id)) poner(id, null);
  const { ultimo: antes } = s;
  if (!antes || !mismoSello(antes.cursor, cursor))
    return { renglones, ultimo: { ...ultimo, cursor } };
  // Los avisos del jefe cambian también con la hora, sin que nadie guarde: entre dos lecturas con el mismo cursor, o si
  // la del cursor nuevo los leyó antes, valen los que se leyeron después.
  const avisosDeAntes = antes.prioritarios.generadoEn > ultimo.prioritarios.generadoEn;
  if (esPosterior(antes.cursor, cursor) || (antes.cursor === cursor && avisosDeAntes))
    return { renglones, ultimo: antes };
  const prioritarios = avisosDeAntes ? antes.prioritarios : ultimo.prioritarios;
  return { renglones, ultimo: { ...ultimo, prioritarios, cursor } };
}

/**
 * ¿Se puede leer solo a estos? Si son muchos o la página ya es vieja o no dice de cuándo es, no. Ninguno: solo lo del
 * servicio.
 */
export const bastanRenglones = (
  cursor: string | null,
  estancias: ReadonlySet<string>,
  edadMs: number,
): boolean => cursor !== null && estancias.size <= MAXIMO_RENGLONES && edadMs <= VIGENCIA_PAGINA_MS;

/** ¿Lo suelto ya trae lo que se pide de todos ellos, y del servicio? */
export const yaLeidos = (s: Sueltos, estancias: ReadonlySet<string>, hasta: Hasta): boolean =>
  llegaHasta(s.ultimo?.cursor, hasta) &&
  [...estancias].every((e) => llegaHasta(s.renglones.get(e)?.cursor, hasta));

/**
 * ¿Lo último leído suelto es más nuevo que la página? Sin cursor no hay cómo saberlo (se apagó el registro con la
 * pantalla abierta) y lo que llega es siempre la página: gana ella.
 */
const masNuevo = (cursor: string | null, { ultimo }: Sueltos) =>
  ultimo && cursor !== null && !cubre(cursor, ultimo.cursor) ? ultimo : null;

/** Los prioritarios leídos después que la página; null: los suyos son los últimos. */
export function prioritariosSueltos(cursor: string | null, s: Sueltos): LecturaPrioritarios | null {
  const ultimo = masNuevo(cursor, s);
  return ultimo && mismoSello(cursor, ultimo.cursor) ? ultimo.prioritarios : null;
}

/**
 * ¿Los que se acaban de leer son los que quedan a la vista? Si cambiaron solo con la hora, el cursor es el mismo de la
 * página y ganan los de ella: hay que releerla.
 */
export const quedanALaVista = (
  cursor: string | null,
  s: Sueltos,
  leidos: LecturaPrioritarios,
): boolean => prioritariosSueltos(cursor, s) === leidos;

/** El renglón con los prioritarios de ahora, igual que lo arma `leerPorPartes`. */
function conPrioritarios(
  p: PacienteSuelto,
  prioritarios: ReadonlyMap<string, Prioritario>,
): PacienteSuelto {
  if (!p.pendientes.some((x) => x.prioritario || prioritarios.has(x.id))) return p;
  const pendientes = p.pendientes.map((de) => {
    const x = { ...de };
    delete x.prioritario;
    const suyo = prioritarios.get(x.id);
    const { solicitud, hilo } = x;
    if (suyo) x.prioritario = solicitud || hilo ? { ...suyo, solicitud, hilo } : suyo;
    return x;
  });
  return { ...p, pendientes };
}

/**
 * La página con sus renglones sueltos, con quien entró y sin quien salió. Uno que la página ya trae (se leyó después) no
 * cuenta. null: no cuadran (está alguien cuyo renglón no se tiene, empezó otro día de la bitácora o no se sabe cuál se
 * leyó después) y hay que leer todo; mientras, vale la página.
 */
export function juntarCenso(
  censo: CensoDelDia,
  cursor: string | null,
  sueltos: Sueltos,
): CensoDelDia | null {
  // El último se leyó después que los demás: si la página lo trae, trae a todos.
  const ultimo = masNuevo(cursor, sueltos);
  if (!ultimo) return censo;
  if (!mismoSello(cursor, ultimo.cursor) || ultimo.servicio.desde !== censo.desde) return null;
  const de = new Map<string, PacienteSuelto>(censo.pacientes.map((p) => [p.estancia_id, p]));
  for (const [id, r] of sueltos.renglones) {
    if (!mismoSello(cursor, r.cursor) || cubre(cursor, r.cursor)) continue;
    if (r.p) de.set(id, r.p);
    else de.delete(id);
  }
  const prioritarios = prioritariosPorPendiente(ultimo.prioritarios);
  const pacientes = ultimo.orden.flatMap((id) => {
    const p = de.get(id);
    return p ? conPrioritarios(p, prioritarios) : [];
  });
  if (pacientes.length !== ultimo.orden.length) return null;
  const { servicio, contado } = ultimo;
  return censoDeTodos(servicio, contado, pacientes, new Date(servicio.generadoEn));
}
