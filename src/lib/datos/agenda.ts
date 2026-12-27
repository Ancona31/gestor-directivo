/**
 * Agenda del servicio: leer y guardar (funciones de la base 1409). El servicio sale siempre de la
 * sesión. Leer es de todo el servicio; guardar, del jefe o su suplente. Todo guardado lleva su clave
 * contra repetidos y, si cambia algo que ya existía, lo que se vio al abrirlo.
 */
import {
  bien,
  FECHA,
  mal,
  malPorChoque,
  malRefrescando,
  mensajeDeBase,
  type Salida,
  type SesionJefe,
} from "@/lib/datos/jefatura/comun";
import type { ConLoVisto } from "@/lib/datos/jefatura/choque";
import {
  DIAS_MAXIMOS_AGENDA,
  type Agenda,
  type AusenciaQuitada,
  type AusenciaVista,
  type DatosAusenciaAgenda,
  type DatosEvento,
  type DecisionR1,
  type EventoQuitado,
  type FechasSinVacaciones,
  type ReglasResidentes,
  type SuplentesDeGuardia,
} from "@/lib/dominio/agenda";
import type { Visto } from "@/lib/dominio/guardado";
import { diasEntre } from "@/lib/dominio/quirofano/dia";
import type { Json } from "@/tipos/bd";
import type { ClienteSupabase } from "./cookies";
import { codigoDeSqlstate } from "./errores";

/** La agenda del periodo; null si no se pudo leer. */
export async function leerAgenda(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<Agenda | null> {
  if (!FECHA.test(desde) || !FECHA.test(hasta)) return null;
  const dias = diasEntre(desde, hasta);
  if (dias < 0 || dias > DIAS_MAXIMOS_AGENDA) return null;
  const { data, error } = await cliente
    .schema("app")
    .rpc("agenda_del_servicio", { p_desde: desde, p_hasta: hasta });
  return error ? null : (data as unknown as Agenda);
}

type ErrorBase = { code?: string; message: string; hint?: string | null; details?: string | null };

/** Choque, y si no, el texto del error. Lo que ya no existe también recarga la pantalla. */
function malAgenda(error: ErrorBase, textos: Partial<Record<string, string>> = {}): Salida<never> {
  const choque = malPorChoque(error);
  if (choque) return choque;
  const codigo = codigoDeSqlstate(error.code);
  const texto =
    (error.hint ? textos[error.hint] : undefined) ??
    textos[codigo] ??
    (codigo === "no_encontrado" ? "Ya no está. Se recargó la agenda." : mensajeDeBase(error));
  return codigo === "no_encontrado" ? malRefrescando(texto) : mal(texto);
}

const TEXTOS_AUSENCIA = {
  dato_invalido: "Revisa las fechas y el tipo.",
  suplente_no_valido: "Ese suplente ya no está en el servicio. Elige otro.",
  persona_de_baja: "Esa persona está de baja.",
  nadie_falta: "Ese día no falta nadie en la guardia.",
  suplente_no_disponible: "Ese residente está ausente o ya está en la guardia. Elige otro.",
  fuera_de_su_rotacion: "Ese día ese residente no está en su rotación. Elige otro.",
};

interface IdGuardado {
  id: string;
}

/** Una ausencia nueva. `guardias`: los suplentes de guardia puestos en la misma hoja. */
export async function crearAusencia(
  s: SesionJefe,
  personaId: string,
  datos: DatosAusenciaAgenda,
  clave: string,
  guardias: SuplentesDeGuardia = {},
  visto?: { guardias: SuplentesDeGuardia },
): Promise<Salida<IdGuardado>> {
  const { data, error } = await s.cliente.schema("app").rpc("fn_guardar_ausencia", {
    // El generador no sabe que admite nulo: nulo es «nueva».
    p_id: null as unknown as string,
    p_persona: personaId,
    p_datos: datos as unknown as Json,
    p_guardias: guardias,
    p_visto: visto as unknown as Json | undefined,
    p_clave: clave,
  });
  return error ? malAgenda(error, TEXTOS_AUSENCIA) : bien(data as unknown as IdGuardado);
}

/** Cambia solo los datos que se tocaron. */
export async function cambiarAusencia(
  s: SesionJefe,
  id: string,
  personaId: string,
  datos: Partial<DatosAusenciaAgenda>,
  { visto, clave }: ConLoVisto<AusenciaVista>,
  guardias: SuplentesDeGuardia = {},
): Promise<Salida<IdGuardado>> {
  const { data, error } = await s.cliente.schema("app").rpc("fn_guardar_ausencia", {
    p_id: id,
    p_persona: personaId,
    p_datos: datos as unknown as Json,
    p_guardias: guardias,
    p_visto: visto as unknown as Json,
    p_clave: clave,
  });
  return error ? malAgenda(error, TEXTOS_AUSENCIA) : bien(data as unknown as IdGuardado);
}

/** Quita una ausencia; si alguien la cambió mientras se veía, choca. Contesta lo que hace falta para deshacer. */
export async function quitarAusencia(
  s: SesionJefe,
  id: string,
  { visto, clave }: ConLoVisto<DatosAusenciaAgenda>,
): Promise<Salida<AusenciaQuitada>> {
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_quitar_ausencia", { p_id: id, p_visto: visto as unknown as Json, p_clave: clave });
  return error ? malAgenda(error) : bien(data as unknown as AusenciaQuitada);
}

/** Deshacer: la ausencia vuelve con su suplente, los días que cubre y los suplentes de guardia que se soltaron. */
export async function regresarAusencia(
  s: SesionJefe,
  { persona, datos, guardias = {} }: AusenciaQuitada,
  clave: string,
): Promise<Salida<IdGuardado>> {
  if (!persona || !datos) return mal("Ya no se puede deshacer.");
  const visto = Object.fromEntries(Object.keys(guardias).map((dia) => [dia, null]));
  return crearAusencia(s, persona, datos, clave, guardias, { guardias: visto });
}

/** Pone, cambia o quita (nulo) a quien suple en la guardia de un día. */
export async function ponerSuplenteDeGuardia(
  s: SesionJefe,
  dia: string,
  residenteId: string | null,
  { visto, clave }: ConLoVisto<{ residente: string | null }>,
): Promise<Salida> {
  const { error } = await s.cliente.schema("app").rpc("fn_suplente_de_guardia", {
    p_dia: dia,
    p_residente: residenteId as string,
    p_visto: visto as unknown as Json,
    p_clave: clave,
  });
  return error ? malAgenda(error) : bien(undefined);
}

const TEXTOS_EVENTO = { dato_invalido: "Revisa el día, la hora y el nombre." };

export async function crearEvento(
  s: SesionJefe,
  datos: DatosEvento,
  clave: string,
): Promise<Salida<IdGuardado>> {
  const { data, error } = await s.cliente.schema("app").rpc("fn_guardar_evento", {
    p_id: null as unknown as string,
    p_datos: datos as unknown as Json,
    p_clave: clave,
  });
  return error ? malAgenda(error, TEXTOS_EVENTO) : bien(data as unknown as IdGuardado);
}

/** «Todos» (o uno que no se repite): solo los datos que se tocaron; `dia` es el primero de la serie. */
export async function cambiarEvento(
  s: SesionJefe,
  id: string,
  datos: Partial<DatosEvento>,
  { visto, clave }: ConLoVisto<Partial<DatosEvento>>,
): Promise<Salida<IdGuardado>> {
  const { data, error } = await s.cliente.schema("app").rpc("fn_guardar_evento", {
    p_id: id,
    p_datos: datos as unknown as Json,
    p_visto: visto as unknown as Json,
    p_clave: clave,
  });
  return error ? malAgenda(error, TEXTOS_EVENTO) : bien(data as unknown as IdGuardado);
}

/** «Solo este día»: sale de la serie y queda aparte. `visto` son los datos de la serie completa. */
export async function cambiarUnDia(
  s: SesionJefe,
  id: string,
  dia: string,
  datos: DatosEvento,
  { visto, clave }: ConLoVisto<DatosEvento>,
): Promise<Salida<IdGuardado>> {
  const { data, error } = await s.cliente.schema("app").rpc("fn_guardar_evento", {
    p_id: id,
    p_datos: datos as unknown as Json,
    p_solo_dia: dia,
    p_visto: visto as unknown as Json,
    p_clave: clave,
  });
  return error ? malAgenda(error, TEXTOS_EVENTO) : bien(data as unknown as IdGuardado);
}

/** Quita el evento o, con `soloDia`, un día de la serie. */
export async function quitarEvento(
  s: SesionJefe,
  id: string,
  { visto, clave }: ConLoVisto<DatosEvento>,
  soloDia?: string,
): Promise<Salida<EventoQuitado>> {
  const { data, error } = await s.cliente.schema("app").rpc("fn_quitar_evento", {
    p_id: id,
    p_solo_dia: soloDia,
    p_visto: visto as unknown as Json,
    p_clave: clave,
  });
  return error ? malAgenda(error) : bien(data as unknown as EventoQuitado);
}

/**
 * Deshacer: regresa un evento quitado; con `dia`, ese día vuelve a su serie y se quita el `aparte` que
 * nació de «Solo este día», si sigue como se dejó.
 */
export async function regresarEvento(
  s: SesionJefe,
  id: string,
  dia?: string,
  aparte?: { id: string; visto: Visto<DatosEvento> },
): Promise<Salida> {
  const { error } = await s.cliente.schema("app").rpc("fn_regresar_evento", {
    p_id: id,
    p_dia: dia,
    p_aparte: aparte?.id,
    p_visto: aparte?.visto as unknown as Json | undefined,
  });
  return error
    ? malAgenda(error, { no_encontrado: "Ese evento ya cambió. Se recargó: revísalo." })
    : bien(undefined);
}

export async function marcarSinVacaciones(
  s: SesionJefe,
  d: Omit<FechasSinVacaciones, "id">,
  clave: string,
): Promise<Salida<IdGuardado>> {
  const { data, error } = await s.cliente.schema("app").rpc("fn_marcar_sin_vacaciones", {
    p_desde: d.desde,
    p_hasta: d.hasta,
    p_motivo: d.motivo ?? undefined,
    p_clave: clave,
  });
  if (!error) return bien(data as unknown as IdGuardado);
  return malAgenda(error, {
    dato_invalido: "Revisa las fechas y el motivo.",
    traslape: "Ya hay fechas sin vacaciones en esos días.",
  });
}

export async function quitarSinVacaciones(s: SesionJefe, id: string): Promise<Salida> {
  const { error } = await s.cliente.schema("app").rpc("fn_quitar_sin_vacaciones", { p_id: id });
  return error ? malAgenda(error) : bien(undefined);
}

export async function guardarReglasResidentes(
  s: SesionJefe,
  reglas: Partial<ReglasResidentes>,
  { visto, clave }: ConLoVisto<Partial<ReglasResidentes>>,
): Promise<Salida> {
  const { error } = await s.cliente.schema("app").rpc("fn_guardar_reglas_residentes", {
    p_datos: reglas as unknown as Json,
    p_visto: visto as unknown as Json,
    p_clave: clave,
  });
  return error ? malAgenda(error, { dato_invalido: "Revisa los números." }) : bien(undefined);
}

/** Nula: vuelve a quedar sin decidir (deshacer). */
export async function decidirR1(
  s: SesionJefe,
  anio: number,
  decision: DecisionR1 | null,
  { visto, clave }: ConLoVisto<{ decision: DecisionR1 | null }>,
): Promise<Salida> {
  const { error } = await s.cliente.schema("app").rpc("fn_decidir_r1", {
    p_anio: anio,
    p_decision: decision as string,
    p_visto: visto as unknown as Json,
    p_clave: clave,
  });
  return error ? malAgenda(error) : bien(undefined);
}
