/**
 * Configuración de la colegiada (P5) y palomitas de los requisitos: lo que la capa común de la mesa
 * (`lecturas.ts`, `operaciones.ts`) no trae. Salas (días × turnos y servicios permitidos) y
 * servicios de apoyo nuevos (1180), y los requisitos devolviendo el protocolo recalculado. Funciones
 * `(cliente, datos)` sin Next; quién puede qué lo decide la base con la sesión.
 */
import type { Json } from "@/tipos/bd";
import type { Visto } from "@/lib/dominio/guardado";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  Casilla,
  DiasVistos,
  ServiciosDeSala,
} from "@/lib/dominio/quirofano/mesa/choque-sala";
import type { SalaConfigurada } from "@/lib/dominio/quirofano/mesa/configuracion";
import type {
  ProtocoloMesa,
  RefCirugia,
  ResultadoMesa,
  Turno,
} from "@/lib/dominio/quirofano/mesa/tipos";
import {
  DATOS,
  enteroEntre,
  esId,
  esRef,
  esTurno,
  fallo,
  version,
  vistoYClaveValidos,
} from "./comun";

/** Salas de la unidad con sus días y turnos abiertos y su lista de servicios. [] si no se puede. */
export async function leerSalasMesa(cliente: ClienteSupabase): Promise<SalaConfigurada[]> {
  const { data, error } = await cliente.schema("app").rpc("mesa_configuracion_salas");
  return error || !Array.isArray(data) ? [] : (data as unknown as SalaConfigurada[]);
}

/**
 * Abre o cierra días × turnos de una sala: el ÚNICO lugar para eso (1187). `abiertas` son todas las
 * que quedan abiertas; `servicio` (para «Deshacer» un cierre) dice de quién vuelve a ser la casilla.
 */
export async function guardarDiasSala(
  cliente: ClienteSupabase,
  d: {
    salaId: string;
    abiertas: Casilla[];
    version?: number;
    /** Los turnos que se veían abiertos: se aplica solo lo que se abrió o cerró (1465). */
    visto?: Visto<DiasVistos>;
    clave?: string;
  },
): Promise<ResultadoMesa<DiasGuardados>> {
  if (!esId(d?.salaId) || !Array.isArray(d.abiertas) || d.abiertas.length > 21) return DATOS;
  if (d.abiertas.some((c) => !enteroEntre(c?.dia, 1, 7) || !esTurno(c?.turno))) return DATOS;
  if (d.abiertas.some((c) => c.servicio != null && !esId(c.servicio))) return DATOS;
  if (!vistoYClaveValidos(d)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_guardar_dias_sala", {
    p_sala: d.salaId,
    p_abiertos: d.abiertas.map((c) =>
      c.servicio
        ? { dia: c.dia, turno: c.turno, servicio: c.servicio }
        : { dia: c.dia, turno: c.turno },
    ) as never,
    p_version: version(d.version),
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return fallo(error);
  const r = data as Partial<DiasGuardados> | null;
  return {
    ok: true,
    avisos: [],
    version: Number(r?.version ?? 0),
    cerradas: Array.isArray(r?.cerradas) ? r.cerradas : [],
    cambio: r?.cambio === true,
  };
}

/** `cerradas`: lo que este guardado cerró en la base, con el servicio que tenía, para «Deshacer». */
export interface DiasGuardados {
  version: number;
  cerradas: Casilla[];
  cambio: boolean;
}

/** Lo que soltó a «Colegiada» sacar servicios de la lista de una sala (para «Deshacer»). */
export interface Soltados {
  casillas: { dia: number; turno: Turno; servicio: string }[];
  excepciones: { id: string; servicio: string }[];
}
/** `antes` y `despues`: lo que este guardado reemplazó en la base y cómo quedó (null si solo se repitió la respuesta). */
export interface PermitidosGuardados {
  version: number;
  cambio: boolean;
  antes: ServiciosDeSala | null;
  despues: ServiciosDeSala | null;
  soltados: Soltados;
}
const soltadosValidos = (s: Soltados) =>
  Array.isArray(s?.casillas) &&
  Array.isArray(s.excepciones) &&
  s.casillas.every((c) => enteroEntre(c?.dia, 1, 7) && esTurno(c?.turno) && esId(c?.servicio)) &&
  s.excepciones.every((e) => esId(e?.id) && esId(e?.servicio));

export async function guardarPermitidos(
  cliente: ClienteSupabase,
  d: {
    salaId: string;
    todos: boolean;
    servicios: string[];
    version?: number;
    /** Los que se veían: se aplica solo lo que se puso o se quitó (1465). */
    visto?: Visto<ServiciosDeSala>;
    clave?: string;
    /** «Deshacer», en el mismo paso: lo que se soltó vuelve a su servicio, si sigue en «Colegiada». */
    devolver?: Soltados;
  },
): Promise<ResultadoMesa<PermitidosGuardados>> {
  if (!esId(d?.salaId) || typeof d.todos !== "boolean" || !Array.isArray(d.servicios)) return DATOS;
  if (!d.todos && (d.servicios.length === 0 || !d.servicios.every(esId)))
    return { ok: false, mensaje: "Elige al menos un servicio (o «Todos»).", codigo: "datos" };
  if (!vistoYClaveValidos(d) || (d.devolver && !soltadosValidos(d.devolver))) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_guardar_permitidos", {
    p_sala: d.salaId,
    p_todos: d.todos,
    p_servicios: (d.todos ? null : d.servicios) as never,
    p_version: version(d.version),
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
    p_devolver: d.devolver as Json | undefined,
  });
  if (error) return fallo(error);
  const r = data as
    | (Partial<Omit<PermitidosGuardados, "soltados">> & {
        soltados?: Partial<Soltados>;
      })
    | null;
  return {
    ok: true,
    avisos: [],
    version: Number(r?.version ?? 0),
    cambio: r?.cambio === true,
    antes: r?.antes ?? null,
    despues: r?.despues ?? null,
    soltados: {
      casillas: Array.isArray(r?.soltados?.casillas) ? r.soltados.casillas : [],
      excepciones: Array.isArray(r?.soltados?.excepciones) ? r.soltados.excepciones : [],
    },
  };
}

// ── Salas: agregar, renombrar, quitar y «Deshacer» (S5, Configuración › Quirófano › Salas y horario) ──
// Las abre la jefatura que configura el quirófano (fn_guardar_sala / fn_quitar_sala, 0861; la base
// lo comprueba). Solo nombre: los chips, los días y turnos, el horario y los cierres tienen su función.

/** Agrega una sala («Sala N» de fábrica, de todos los servicios). Devuelve su id. */
export async function agregarSala(
  cliente: ClienteSupabase,
  d?: { clave?: string },
): Promise<ResultadoMesa<{ salaId: string }>> {
  if (d?.clave !== undefined && !esId(d.clave)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_sala", {
    p_sala: null as never,
    p_datos: {} as never,
    p_version: null as never,
    p_clave: d?.clave,
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [], salaId: String(data ?? "") };
}

/** `antes`: el nombre que se reemplazó en la base, para «Deshacer»; `cambio` false si ya se llamaba así. */
export async function renombrarSala(
  cliente: ClienteSupabase,
  d: { salaId: string; nombre: string; visto?: Visto<{ nombre: string }>; clave?: string },
): Promise<ResultadoMesa<{ antes: string; cambio: boolean }>> {
  const nombre = typeof d?.nombre === "string" ? d.nombre.trim() : "";
  if (!esId(d?.salaId) || !vistoYClaveValidos(d)) return DATOS;
  if (!nombre || nombre.length > 40)
    return {
      ok: false,
      mensaje: "Escribe el nombre de la sala (hasta 40 letras).",
      codigo: "datos",
    };
  const { data, error } = await cliente.schema("app").rpc("fn_sala_renombrar", {
    p_sala: d.salaId,
    p_nombre: nombre,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return fallo(error);
  const r = data as { antes?: string; cambio?: boolean } | null;
  return { ok: true, avisos: [], antes: String(r?.antes ?? ""), cambio: r?.cambio === true };
}

/** Quita (desactiva) la sala; con cirugías por venir se niega con cuántas. Nada se borra. */
export async function quitarSala(
  cliente: ClienteSupabase,
  d: { salaId: string; clave?: string },
): Promise<ResultadoMesa<{ quitada: string | null }>> {
  if (!esId(d?.salaId) || !vistoYClaveValidos(d)) return DATOS;
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_quitar_sala", { p_sala: d.salaId, p_clave: d.clave });
  if (error) return fallo(error);
  return {
    ok: true,
    avisos: [],
    quitada: (data as { quitada?: string } | null)?.quitada ?? null,
  };
}

/** «Deshacer» de quitar: la vuelve a activar tal como estaba (1225), si nadie la quitó otra vez (1465). */
export async function restaurarSala(
  cliente: ClienteSupabase,
  d: { salaId: string; visto?: Visto<{ quitada: string | null }>; clave?: string },
): Promise<ResultadoMesa> {
  if (!esId(d?.salaId) || !vistoYClaveValidos(d)) return DATOS;
  const { error } = await cliente.schema("app").rpc("fn_ms_restaurar_sala", {
    p_sala: d.salaId,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}

export async function agregarApoyo(
  cliente: ClienteSupabase,
  d: { nombre: string; abreviatura?: string | null; icono?: string | null },
): Promise<ResultadoMesa<{ id: string }>> {
  const nombre = typeof d?.nombre === "string" ? d.nombre.trim() : "";
  if (!nombre || nombre.length > 80)
    return { ok: false, mensaje: "Escribe el nombre del servicio.", codigo: "datos" };
  const abreviatura = typeof d.abreviatura === "string" ? d.abreviatura.trim() : "";
  if (d.icono != null && !/^[a-z0-9-]{1,40}$/.test(d.icono)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_agregar_apoyo", {
    p_nombre: nombre,
    p_abreviatura: abreviatura || undefined,
    p_icono: d.icono ?? undefined,
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [], id: String((data as { id?: string } | null)?.id ?? "") };
}

export type DatosRequisito = {
  vpo?: boolean;
  vpa?: boolean;
  labs?: boolean;
  donadores?: number;
};

/**
 * Palomitas de una cirugía (VPO/VPA/labs de las pendientes sin Piso; donadores 0–2 de cualquiera).
 * Devuelve el protocolo ya recalculado por la base. Sin versión: cada palomita es independiente (`visto` es de
 * lo que se toca) y la versión que traen la cola y la ficha es la de la cirugía, no la de sus requisitos.
 */
export async function palomearRequisitos(
  cliente: ClienteSupabase,
  d: {
    ref: RefCirugia;
    datos: DatosRequisito;
    /** Cómo se veía cada uno al tocarlo (1362). */
    visto?: Visto<DatosRequisito>;
    clave?: string;
  },
): Promise<ResultadoMesa<{ protocolo: ProtocoloMesa }>> {
  if (
    !esRef(d?.ref) ||
    !d.datos ||
    typeof d.datos !== "object" ||
    (d.visto !== undefined && (!d.visto || typeof d.visto !== "object")) ||
    (d.clave !== undefined && !esId(d.clave))
  )
    return DATOS;
  const p: Record<string, unknown> = {};
  for (const k of ["vpo", "vpa", "labs"] as const) {
    if (d.datos[k] !== undefined) {
      if (typeof d.datos[k] !== "boolean") return DATOS;
      p[k] = d.datos[k];
    }
  }
  if (d.datos.donadores !== undefined) {
    if (!enteroEntre(d.datos.donadores, 0, 2)) return DATOS;
    p.donadores = d.datos.donadores;
  }
  if (!Object.keys(p).length) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_requisitos", {
    p_ref_tipo: d.ref.tipo,
    p_ref_id: d.ref.id,
    p_datos: p as never,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return fallo(error);
  const protocolo = (data as { protocolo?: ProtocoloMesa } | null)?.protocolo;
  if (!protocolo) return { ok: false, mensaje: "No se pudo. Vuelve a intentarlo.", codigo: null };
  return { ok: true, avisos: [], protocolo };
}
