import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  FALTA_EL_ANUNCIO,
  leerAtencion as leer,
  leerQuejas,
  limpiarAnuncio,
  leerSuspendidos,
  type AccionTele,
  type Atencion,
  type CambioDeAnuncio,
  type CambioDeLista,
  type CambioDePagina,
  type DescartarQueja,
  type DireccionDeHoja,
  type ParteDelHorario,
  type PasoDelTurno,
  type Quejas,
} from "@/lib/dominio/atencion";
import { esperanAfuera, listosSinFecha } from "@/lib/dominio/atencion-dia";
import type { TextosGuardados } from "@/lib/dominio/atencion-incapacidad";
import type { Visto } from "@/lib/dominio/guardado";
import type { Json } from "@/tipos/bd";
import { codigoDeSqlstate } from "./errores";
import {
  bien,
  mal,
  malPorChoque,
  malRefrescando,
  mensajeDeBase,
  type Resultado,
  type Salida,
  type SesionJefe,
} from "./jefatura/comun";
import type { SuspendidaBd } from "./quirofano/cierre";
import { leerColaPiso } from "./quirofano/programacion";
import { leerColaExterna } from "./quirofano/solicitud-externa";
import { guardarConfiguracion } from "./jefatura/configuracion";

/**
 * Atención a pacientes, del lado del jefe (1432; docs/especificacion/atencion-a-pacientes.md §5): los turnos de hoy, llamar y
 * cerrar, el horario y la dirección de la tele. El servicio sale siempre de la sesión.
 */

/** `direccion`: la que abre cada solicitud de cambio de médico. */
export async function leerAtencion(
  { cliente }: SesionJefe,
  direccion: DireccionDeHoja,
): Promise<Atencion> {
  const [{ data, error }, cola, suyos] = await Promise.all([
    cliente.schema("app").rpc("atencion_del_dia"),
    cliente.schema("app").rpc("cola_suspendidas"),
    cliente.schema("app").rpc("atencion_suspendidas"),
  ]);
  const falla = error ?? cola.error ?? suyos.error;
  if (falla) throw new Error(`No se pudieron leer los turnos: ${codigoDeSqlstate(falla.code)}`);
  const atencion = leer(data, direccion);
  const lista = (cola.data ?? []) as unknown as SuspendidaBd[];
  const conTodo = { ...atencion, suspendidos: leerSuspendidos(lista, suyos.data, atencion.hoy) };
  // Con alguien afuera no salen: ni se leen.
  if (esperanAfuera(atencion)) return conTodo;
  const [piso, externa] = await Promise.all([
    leerColaPiso(cliente),
    leerColaExterna(cliente).catch(() => []),
  ]);
  return { ...conTodo, listos: listosSinFecha(piso, externa, conTodo) };
}

/** Las quejas de otro mes; `mes`, cualquiera de sus días. */
export async function quejasDelMes(
  { cliente }: SesionJefe,
  mes: string,
  direccion: DireccionDeHoja,
): Promise<Salida<Quejas>> {
  const { data, error } = await cliente.schema("app").rpc("atencion_quejas_del_mes", {
    p_mes: mes,
  });
  if (error) return mal("No se pudieron leer las quejas de ese mes. Vuelve a intentarlo.");
  return { resultado: { ok: true, valor: leerQuejas(data, direccion) }, refrescar: false };
}

/** La quita de la lista y de las cuentas, o la regresa. No se borra. */
export async function descartarQueja({ cliente }: SesionJefe, d: DescartarQueja): Promise<Salida> {
  const { error } = await cliente.schema("app").rpc("fn_descartar_queja", {
    p_queja: d.queja,
    p_descartada: d.nuevo.descartada,
    p_visto: d.visto as unknown as Json,
    p_clave: d.clave,
  });
  return error ? (malPorChoque(error) ?? mal(mensajeDeBase(error))) : bien(undefined);
}

/** Cierra al que está con el jefe (`visto`; null, nadie) y llama a `turno` o, sin él, al que sigue. */
export async function pasarTurno(
  { cliente }: SesionJefe,
  turno: string | null,
  visto: string | null,
  clave: string,
): Promise<Salida<{ ahora: string | null }>> {
  const { data, error } = await cliente.schema("app").rpc("fn_pasar_turno", {
    p_turno: turno ?? undefined,
    p_visto: visto ?? undefined,
    p_clave: clave,
  });
  if (error) return mal(mensajeDeBase(error));
  const r = data as { ahora?: string | null; choque?: true };
  return r.choque ? malRefrescando(YA_SE_MOVIERON) : bien({ ahora: r.ahora ?? null });
}
const YA_SE_MOVIERON = "Alguien más ya movió los turnos. Mira cómo quedaron y vuelve a tocar.";

/** «Ya entró» o «Terminó», de quien está llamado. Al terminar no pasa nadie más. */
export async function darPaso(
  { cliente }: SesionJefe,
  turno: string,
  paso: PasoDelTurno,
  clave: string,
): Promise<Salida> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_paso_del_turno", { p_turno: turno, p_paso: paso, p_clave: clave });
  if (error) return mal(mensajeDeBase(error));
  return (data as { choque?: true }).choque ? malRefrescando(YA_SE_MOVIERON) : bien(undefined);
}

/** Quita el turno de quien no tiene expediente aquí y deja libre su lugar, o lo regresa como estaba. No se borra. */
export async function quitarTurno(
  { cliente }: SesionJefe,
  turno: string,
  quitar: boolean,
  clave: string,
): Promise<Salida> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_quitar_turno", { p_turno: turno, p_quitar: quitar, p_clave: clave });
  if (error) return mal(mensajeDeBase(error));
  return (data as { choque?: true }).choque ? malRefrescando(YA_SE_MOVIERON) : bien(undefined);
}

/** `parte`: la que no se guardó; las de antes ya quedaron. */
export type ResultadoDelHorario = Resultado & { parte?: number };

/** Cada parte por su lado y en orden; se detiene en la primera que no se pueda. */
export async function guardarHorario(
  s: SesionJefe,
  partes: ParteDelHorario[],
): Promise<{ resultado: ResultadoDelHorario; refrescar: boolean }> {
  for (const [parte, p] of partes.entries()) {
    const salida = await guardarParte(s, p);
    if (!salida.resultado.ok)
      return {
        resultado: { ...salida.resultado, parte },
        refrescar: salida.refrescar || parte > 0,
      };
  }
  return bien(undefined);
}

async function guardarParte(s: SesionJefe, p: ParteDelHorario): Promise<Salida<unknown>> {
  if (p.que === "horario") return guardarConfiguracion(s, p.nuevo, p);
  const app = s.cliente.schema("app");
  const lo = { p_visto: p.visto as unknown as Json, p_clave: p.clave };
  // Nulo quita el límite o regresa al mensaje de fábrica; los tipos generados no lo dicen.
  const { error } =
    p.que === "dia"
      ? await app.rpc("fn_limite_de_turnos", {
          p_fecha: p.fecha,
          p_cupo: p.nuevo.cupo as number,
          ...lo,
        })
      : await app.rpc("fn_mensaje_de_turnos", { p_mensaje: p.nuevo.mensaje as string, ...lo });
  return error ? (malPorChoque(error) ?? mal(mensajeDeBase(error))) : bien(undefined);
}

export interface TeleNueva {
  id: string;
  hash: string;
  version: number;
}

/** La base guarda solo la huella; la dirección la arma privilegiado/enlace-de-la-tele.ts. */
export function enlaceEnLaBase(
  cliente: ClienteSupabase,
  funcion: "fn_enlace_de_la_tele" | "fn_enlace_del_paciente",
  accion: AccionTele,
  visto: string | null,
  nueva?: TeleNueva,
) {
  return cliente.schema("app").rpc(funcion, {
    p_accion: accion,
    p_visto: visto ?? undefined,
    ...(nueva ? { p_id: nueva.id, p_hash: nueva.hash, p_version: nueva.version } : {}),
  });
}

/** La vigente, para un papel del servicio; null, todavía no hay. Falla si la base no contestó o la sesión no puede. */
export async function direccionVigente(
  cliente: ClienteSupabase,
): Promise<{ id: string; version_clave: number } | null> {
  const { data, error } = await cliente.schema("app").rpc("fn_direccion_para_el_paciente");
  if (error) throw new Error("No se pudo leer la dirección del paciente.");
  return data as { id: string; version_clave: number } | null;
}

/** `visto`: lo que ya se le había contestado cuando se abrió; null, nada. */
export interface ContestarCaso {
  /** El caso o, si es de los suspendidos, su cirugía. */
  caso: string;
  suspendida: boolean;
  /** De los suspendidos, a quién se le contesta: el que se veía al abrir. */
  persona: string | null;
  texto: string;
  visto: string | null;
  clave: string;
}

export async function contestarCaso({ cliente }: SesionJefe, c: ContestarCaso): Promise<Salida> {
  const app = cliente.schema("app");
  const lo = { p_texto: c.texto, p_visto: c.visto ?? undefined, p_clave: c.clave };
  const { data, error } = await (c.suspendida
    ? app.rpc("fn_contestar_suspendida", { p_cirugia: c.caso, p_persona: c.persona!, ...lo })
    : app.rpc("fn_contestar_caso", { p_caso: c.caso, ...lo }));
  if (error) return mal(mensajeDeBase(error));
  const queda = data as { choque?: true; otro?: true; cerrado?: true };
  if (queda.cerrado)
    return malRefrescando(
      "No se envió: a este paciente ya no se le escribe por aquí. Revisa su expediente.",
    );
  if (queda.otro)
    return malRefrescando(
      "No se envió: los datos de este paciente cambiaron. Abre el caso otra vez y revisa a quién le escribes.",
    );
  if (queda.choque)
    return malRefrescando(
      "Alguien más ya le contestó. Abre el caso otra vez para ver qué le dijo.",
    );
  return bien(undefined);
}

export interface RespuestasDelJefe {
  nuevo: { respuestas: string[] };
  visto: Visto<{ respuestas: string[] | null }>;
  clave: string;
}

export async function guardarRespuestas(
  { cliente }: SesionJefe,
  r: RespuestasDelJefe,
): Promise<Salida> {
  const { error } = await cliente.schema("app").rpc("fn_respuestas_de_atencion", {
    p_respuestas: r.nuevo.respuestas,
    p_visto: r.visto as unknown as Json,
    p_clave: r.clave,
  });
  return error ? (malPorChoque(error) ?? mal(mensajeDeBase(error))) : bien(undefined);
}

/** Solo las opciones que cambió. `visto`: cómo estaban; null, la de fábrica. */
export interface TextosDelJefe {
  nuevo: TextosGuardados;
  visto: Visto<TextosGuardados>;
  clave: string;
}

export async function guardarTextos({ cliente }: SesionJefe, t: TextosDelJefe): Promise<Salida> {
  const { error } = await cliente.schema("app").rpc("fn_textos_de_incapacidad", {
    p_nuevo: t.nuevo as unknown as Json,
    p_visto: t.visto as unknown as Json,
    p_clave: t.clave,
  });
  return error ? (malPorChoque(error) ?? mal(mensajeDeBase(error))) : bien(undefined);
}

export async function guardarAnuncio({ cliente }: SesionJefe, a: CambioDeAnuncio): Promise<Salida> {
  const nuevo = "contenido" in a.nuevo ? { contenido: limpiarAnuncio(a.nuevo.contenido) } : a.nuevo;
  if ("contenido" in nuevo && !nuevo.contenido.titulo && !nuevo.contenido.imagen)
    return mal(FALTA_EL_ANUNCIO);
  const { error } = await cliente.schema("app").rpc("fn_anuncio", {
    p_id: a.id,
    p_nuevo: nuevo as unknown as Json,
    p_visto: (a.visto ?? undefined) as unknown as Json,
    p_clave: a.clave,
  });
  if (!error) return bien(undefined);
  if (error.hint === "tope_anuncios")
    return mal("Ya hay 20 anuncios. Borra uno para agregar otro.");
  if (codigoDeSqlstate(error.code) === "no_encontrado")
    return malRefrescando("Ese anuncio ya no está.");
  return malPorChoque(error) ?? mal(mensajeDeBase(error));
}

/** Apaga o enciende la página de los pacientes de su servicio (1526). */
export async function moverPagina({ cliente }: SesionJefe, c: CambioDePagina): Promise<Salida> {
  const { error } = await cliente.schema("app").rpc("fn_pagina_de_pacientes", {
    p_encendida: c.encendida,
    p_visto: c.visto,
    p_clave: c.clave,
  });
  return error ? (malPorChoque(error) ?? mal(mensajeDeBase(error))) : bien(undefined);
}

/** Lo que dice la hoja de un paciente, para la jefatura; abre aunque la página esté apagada. */
export async function hojaParaElJefe({ cliente }: SesionJefe, hash: string): Promise<unknown> {
  const { data, error } = await cliente.schema("app").rpc("fn_hoja_del_paciente", { p_hash: hash });
  if (error) throw new Error("No se pudo abrir el documento.");
  return data;
}

/** Prende o apaga la lista de turnos de la tele. */
export async function guardarListaEnTele(
  { cliente }: SesionJefe,
  c: CambioDeLista,
): Promise<Salida> {
  const { error } = await cliente.schema("app").rpc("fn_lista_en_tele", {
    p_sale: c.nuevo.sale,
    p_visto: c.visto as unknown as Json,
    p_clave: c.clave,
  });
  return error ? (malPorChoque(error) ?? mal(mensajeDeBase(error))) : bien(undefined);
}
