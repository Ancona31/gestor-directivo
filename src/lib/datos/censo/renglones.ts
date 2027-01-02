/**
 * El censo que se pone al día por paciente (fase 3): la página trae a todos y, cuando cambia uno, se lee solo su
 * renglón y se junta aquí. Lo juntado es igual a la lectura completa: los renglones sueltos llegan armados por la
 * misma función y lo que depende de todos sale de `censoDeTodos`.
 *
 * Lo puro. Lo que lee el servidor está en `leer-renglones.ts`, y cuándo se usa, en `por-paciente.ts` del piso.
 */
import { cubre, esPosterior, llegaHasta, mismoSello, type Hasta } from "@/lib/en-vivo/cursor";
import { censoDeTodos } from "./de-todos";
import type { CensoDelDia, CensoDelServicio, Contado, PacienteSuelto } from "./lectura";

/** Más de estos a la vez, o una página más vieja que esto, y se lee todo: también avanza lo que cambia con la hora. */
export const MAXIMO_RENGLONES = 8;
export const VIGENCIA_PAGINA_MS = 5 * 60_000;

/** Lo que contesta el servidor: esos pacientes, lo del servicio y quiénes están, en su orden. */
export interface RenglonesDelCenso {
  servicio: CensoDelServicio;
  contado: Contado;
  orden: string[];
  pacientes: PacienteSuelto[];
}

/** Lo leído suelto sobre una página, cada renglón con el cursor con que se leyó. */
export interface Sueltos {
  renglones: ReadonlyMap<string, { p: PacienteSuelto; cursor: string }>;
  ultimo: (Omit<RenglonesDelCenso, "pacientes"> & { cursor: string }) | null;
}
export const SIN_SUELTOS: Sueltos = { renglones: new Map(), ultimo: null };

/** Suma lo que llegó. Una respuesta que salió antes y llega después no tapa lo que ya se leyó más nuevo. */
export function conRenglones(s: Sueltos, r: RenglonesDelCenso, cursor: string): Sueltos {
  const { pacientes, ...ultimo } = r;
  const renglones = new Map(s.renglones);
  for (const p of pacientes) {
    if (esPosterior(renglones.get(p.estancia_id)?.cursor ?? null, cursor)) continue;
    renglones.set(p.estancia_id, {
      p: { ...p, leidoEn: r.servicio.generadoEn },
      cursor,
    });
  }
  if (s.ultimo && esPosterior(s.ultimo.cursor, cursor)) return { renglones, ultimo: s.ultimo };
  return { renglones, ultimo: { ...ultimo, cursor } };
}

/** ¿Se puede leer solo a estos? Si entró alguien, son muchos o la página ya es vieja o no dice de cuándo es, no. */
export const bastanRenglones = (
  censo: CensoDelDia,
  cursor: string | null,
  estancias: ReadonlySet<string>,
  edadMs: number,
): boolean =>
  cursor !== null &&
  estancias.size <= MAXIMO_RENGLONES &&
  edadMs <= VIGENCIA_PAGINA_MS &&
  [...estancias].every((e) => censo.pacientes.some((p) => p.estancia_id === e));

/** ¿Lo suelto ya trae lo que se pide de todos ellos? */
export const yaLeidos = (s: Sueltos, estancias: ReadonlySet<string>, hasta: Hasta): boolean =>
  [...estancias].every((e) => llegaHasta(s.renglones.get(e)?.cursor, hasta));

/**
 * La página con sus renglones sueltos. Uno que la página ya trae (se leyó después) no cuenta. null: no cuadran (entró
 * o salió alguien, empezó otro día de la bitácora o no se sabe cuál se leyó después) y hay que leer todo; mientras,
 * vale la página.
 */
export function juntarCenso(
  censo: CensoDelDia,
  cursor: string | null,
  { renglones, ultimo }: Sueltos,
): CensoDelDia | null {
  // El último se leyó después que los demás: si la página lo trae, trae a todos. Sin cursor no hay cómo saber cuál
  // es más nuevo (se apagó el registro con la pantalla abierta) y lo que llega es siempre la página: gana ella.
  if (!ultimo || cursor === null || cubre(cursor, ultimo.cursor)) return censo;
  if (!mismoSello(cursor, ultimo.cursor)) return null;
  if (ultimo.servicio.desde !== censo.desde || ultimo.orden.length !== censo.pacientes.length)
    return null;
  const de = new Map<string, PacienteSuelto>(censo.pacientes.map((p) => [p.estancia_id, p]));
  for (const [id, r] of renglones)
    if (de.has(id) && mismoSello(cursor, r.cursor) && !cubre(cursor, r.cursor)) de.set(id, r.p);
  const pacientes = ultimo.orden.flatMap((id) => de.get(id) ?? []);
  if (pacientes.length !== ultimo.orden.length) return null;
  const { servicio, contado } = ultimo;
  return censoDeTodos(servicio, contado, pacientes, new Date(servicio.generadoEn));
}
