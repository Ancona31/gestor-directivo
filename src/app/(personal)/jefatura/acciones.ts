"use server";

import { refresh } from "next/cache";
import {
  errorCamas,
  errorQuirofano,
  errorUmbral,
  leerQuirofano,
  quirofanoParaGuardar,
  UMBRALES_EDITABLES,
  type ConfigQuirofano,
} from "@/lib/dominio/configuracion";
import {
  diferenciaDias,
  limpiarNombre,
  matriculaValida,
  nombreValido,
  normalizarMatricula,
  siguienteLugarRol,
  type ActividadSemanal,
  type Grado,
  type TipoAusencia,
  type TurnoLaboral,
} from "@/lib/dominio/plantilla";
import {
  configParaGuardar,
  errorConfigTurnos,
  leerConfigTurnos,
  type ConfigTurnos,
} from "@/lib/dominio/turnos";
import type { Json } from "@/tipos/bd";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { crearEnlaceDePersona, urlDelEnlace } from "@/lib/servidor/enlaces";

/**
 * Cambios de la jefatura. Corren con la sesión del jefe: la RLS (app.es_jefe y el servicio de
 * la sesión) es la barrera; aquí solo se valida para dar mensajes claros. Nada se borra: las
 * bajas son lógicas. Cada cambio devuelve lo necesario para deshacerlo.
 */

export type Resultado<T = undefined> = { ok: true; valor: T } | { ok: false; error: string };

const SIN_SESION = "Tu sesión de jefe terminó. Vuelve a entrar.";
const CHOQUE = "Alguien cambió esto al mismo tiempo. Se recargó: revisa y vuelve a intentarlo.";

async function jefe() {
  const cliente = await clienteServidor();
  const j = await jefeVigente(cliente).catch(() => null);
  return j ? { cliente, jefe: j } : null;
}

function bien<T>(valor: T): Resultado<T> {
  refresh();
  return { ok: true, valor };
}

function mal(error: string): Resultado<never> {
  return { ok: false, error };
}

function mensajeDeBase(error: { code?: string; message: string }): string {
  if (error.code === "23505" && error.message.includes("matricula"))
    return "Ya hay alguien con esa matrícula en la unidad.";
  if (error.code === "23P01") return "Ya tiene una ausencia en esas fechas.";
  if (error.code === "42501") return "No tienes permiso para este cambio.";
  return "No se pudo guardar. Vuelve a intentarlo.";
}

// ── Plantilla ────────────────────────────────────────────────────────────────

export interface DatosAlta {
  tipo: "medico_base" | "residente";
  nombre: string;
  matricula?: string;
  grado?: Grado;
  turno?: TurnoLaboral;
  entraAlRol?: boolean;
  /** Residente rotante: último día con acceso (AAAA-MM-DD). */
  accesoHasta?: string;
}

/** Alta de una persona. Un médico de base puede entrar al final del rol en el mismo paso. */
export async function altaPersonal(d: DatosAlta): Promise<Resultado<{ id: string }>> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  const nombre = limpiarNombre(d.nombre);
  if (!nombreValido(nombre)) return mal("Escribe el nombre completo.");
  const matricula = d.matricula ? normalizarMatricula(d.matricula) : null;
  if (d.tipo === "medico_base" && (!matricula || !matriculaValida(matricula)))
    return mal("La matrícula lleva de 5 a 12 dígitos.");
  if (matricula && !matriculaValida(matricula)) return mal("La matrícula lleva de 5 a 12 dígitos.");

  let ordenRol: number | null = null;
  if (d.tipo === "medico_base" && d.entraAlRol) {
    const { data } = await s.cliente
      .from("personal")
      .select("orden_rol")
      .not("orden_rol", "is", null);
    ordenRol = siguienteLugarRol((data ?? []).map((p) => p.orden_rol));
  }
  const { data, error } = await s.cliente
    .from("personal")
    .insert({
      unidad_id: s.jefe.unidadId,
      servicio_id: s.jefe.servicioId,
      tipo: d.tipo,
      nombre_completo: nombre,
      matricula,
      grado: d.tipo === "residente" ? (d.grado ?? null) : null,
      turno: d.turno ?? null,
      orden_rol: ordenRol,
      acceso_hasta:
        d.accesoHasta && /^\d{4}-\d{2}-\d{2}$/.test(d.accesoHasta) ? d.accesoHasta : null,
    })
    .select("id")
    .single();
  if (error || !data) return mal(error ? mensajeDeBase(error) : "No se pudo guardar.");
  return bien({ id: data.id });
}

export type CampoPersona = "nombre_completo" | "matricula" | "grado" | "turno" | "telegram_usuario";

/** Cambia un dato de la ficha. Devuelve el valor anterior y la versión nueva (deshacer). */
export async function editarPersona(
  id: string,
  version: number,
  campo: CampoPersona,
  valor: string | null,
): Promise<Resultado<{ anterior: string | null; version: number }>> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  let limpio = valor === null ? null : valor.trim() || null;
  if (campo === "nombre_completo") {
    limpio = limpiarNombre(valor ?? "");
    if (!nombreValido(limpio)) return mal("Escribe el nombre completo.");
  }
  if (campo === "matricula" && limpio !== null) {
    limpio = normalizarMatricula(limpio);
    if (!matriculaValida(limpio)) return mal("La matrícula lleva de 5 a 12 dígitos.");
  }
  if (campo === "telegram_usuario" && limpio !== null && limpio.length > 64)
    return mal("El usuario de Telegram es demasiado largo.");

  const { data: antes } = await s.cliente
    .from("personal")
    .select("nombre_completo, matricula, grado, turno")
    .eq("id", id)
    .maybeSingle();
  if (!antes) return mal("No se encontró a la persona.");
  const anterior =
    campo === "telegram_usuario"
      ? ((await s.cliente.schema("app").rpc("personal_telegram")).data?.find(
          (t) => t.personal_id === id,
        )?.telegram_usuario ?? null)
      : (antes[campo] as string | null);

  const { data, error } = await s.cliente
    .from("personal")
    .update(
      campo === "nombre_completo"
        ? { nombre_completo: limpio ?? "" }
        : campo === "turno"
          ? { turno: limpio as TurnoLaboral | null }
          : { [campo]: limpio },
    )
    .eq("id", id)
    .eq("version", version)
    .select("version")
    .maybeSingle();
  if (error) return mal(mensajeDeBase(error));
  if (!data) {
    refresh();
    return mal(CHOQUE);
  }
  return bien({ anterior, version: data.version });
}

/**
 * Baja lógica (activo = false; sale de la lista de nombres y del rol) o reactivación. Al
 * reactivar se le devuelve su lugar en el rol si sigue libre; si no, entra al final.
 */
export async function cambiarActivo(
  id: string,
  version: number,
  activo: boolean,
  lugarPrevio: number | null = null,
): Promise<Resultado<{ version: number; lugarPrevio: number | null }>> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  const { data: actual } = await s.cliente
    .from("personal")
    .select("tipo, orden_rol")
    .eq("id", id)
    .maybeSingle();
  if (!actual) return mal("No se encontró a la persona.");
  if (actual.tipo === "jefe") return mal("La cuenta del jefe no se da de baja desde aquí.");

  let orden: number | null = null;
  if (activo && lugarPrevio !== null && actual.tipo === "medico_base") {
    const { data } = await s.cliente
      .from("personal")
      .select("orden_rol")
      .not("orden_rol", "is", null);
    const lugares = (data ?? []).map((p) => p.orden_rol);
    orden = lugares.includes(lugarPrevio) ? siguienteLugarRol(lugares) : lugarPrevio;
  }
  const { data, error } = await s.cliente
    .from("personal")
    .update(activo ? { activo, orden_rol: orden } : { activo, orden_rol: null })
    .eq("id", id)
    .eq("version", version)
    .select("version")
    .maybeSingle();
  if (error) return mal(mensajeDeBase(error));
  if (!data) {
    refresh();
    return mal(CHOQUE);
  }
  return bien({ version: data.version, lugarPrevio: actual.orden_rol });
}

/** Cierra todos los dispositivos donde esa persona eligió su nombre. */
export async function cerrarDispositivosDe(personaId: string): Promise<Resultado<number>> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  const { data, error } = await s.cliente
    .from("sesiones_dispositivo")
    .update({ revocada_en: new Date().toISOString() })
    .eq("personal_declarado_id", personaId)
    .is("revocada_en", null)
    .select("id");
  if (error) return mal(mensajeDeBase(error));
  return bien(data?.length ?? 0);
}

/**
 * Crea (o regenera) el enlace personal de alguien. Regenerar deja fuera los dispositivos del
 * enlace anterior de esa persona y de nadie más. La URL se devuelve una sola vez.
 */
export async function crearEnlacePersona(
  personaId: string,
): Promise<Resultado<{ enlace: string }>> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  try {
    const { url } = await crearEnlaceDePersona(s.cliente, personaId);
    return bien({ enlace: url });
  } catch (e) {
    const code = (e as { code?: string }).code;
    return mal(
      code === "P0002"
        ? "Esa persona no está activa en el servicio."
        : code === "42501"
          ? "No tienes permiso para este cambio."
          : "No se pudo crear el enlace. Vuelve a intentarlo.",
    );
  }
}

/** Revoca el enlace personal de alguien: sus dispositivos de ese enlace quedan fuera. */
export async function revocarEnlacePersona(personaId: string): Promise<Resultado<number>> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_revocar_enlace_persona", { persona: personaId });
  if (error) return mal(mensajeDeBase(error));
  return bien(data ?? 0);
}

/** Cierra un dispositivo (celular perdido, residente que rotó). */
export async function revocarDispositivo(sesionId: string): Promise<Resultado> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  const { error } = await s.cliente
    .from("sesiones_dispositivo")
    .update({ revocada_en: new Date().toISOString() })
    .eq("id", sesionId)
    .is("revocada_en", null);
  if (error) return mal(mensajeDeBase(error));
  return bien(undefined);
}

/** Días de quirófano o de consulta: da de alta los nuevos y anula los que se quitaron. */
export async function guardarDias(
  personaId: string,
  actividad: ActividadSemanal,
  dias: number[],
): Promise<Resultado<{ anteriores: number[] }>> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  if (dias.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) return mal("Días no válidos.");
  const { data: vigentes, error: errorLectura } = await s.cliente
    .from("asignaciones_semanales")
    .select("id, dia_semana")
    .eq("personal_id", personaId)
    .eq("actividad", actividad)
    .is("anulado_en", null);
  if (errorLectura || !vigentes) return mal("No se pudo leer los días.");
  const anteriores = vigentes.map((v) => v.dia_semana).sort((a, b) => a - b);
  const { agregar, quitar } = diferenciaDias(anteriores, dias);
  if (quitar.length) {
    const { error } = await s.cliente
      .from("asignaciones_semanales")
      .update({ anulado_en: new Date().toISOString() })
      .in(
        "id",
        vigentes.filter((v) => quitar.includes(v.dia_semana)).map((v) => v.id),
      );
    if (error) return mal(mensajeDeBase(error));
  }
  if (agregar.length) {
    const { error } = await s.cliente.from("asignaciones_semanales").insert(
      agregar.map((dia) => ({
        unidad_id: s.jefe.unidadId,
        servicio_id: s.jefe.servicioId,
        personal_id: personaId,
        dia_semana: dia,
        actividad,
      })),
    );
    if (error) return mal(mensajeDeBase(error));
  }
  return bien({ anteriores });
}

export interface DatosAusencia {
  personaId: string;
  tipo: TipoAusencia;
  desde: string;
  hasta: string;
}

/** Registra una ausencia: mientras dure, la persona no entra al rol de médico tratante. */
export async function registrarAusencia(d: DatosAusencia): Promise<Resultado<{ id: string }>> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.desde) || !/^\d{4}-\d{2}-\d{2}$/.test(d.hasta))
    return mal("Elige las fechas.");
  if (d.hasta < d.desde) return mal("La fecha final no puede ser anterior a la de inicio.");
  const { data, error } = await s.cliente
    .from("ausentismos")
    .insert({
      unidad_id: s.jefe.unidadId,
      servicio_id: s.jefe.servicioId,
      personal_id: d.personaId,
      tipo: d.tipo,
      desde: d.desde,
      hasta: d.hasta,
    })
    .select("id")
    .single();
  if (error || !data) return mal(error ? mensajeDeBase(error) : "No se pudo guardar.");
  return bien({ id: data.id });
}

/** Anula una ausencia (no se borra: queda en la bitácora). */
export async function anularAusencia(id: string): Promise<Resultado> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  const { error } = await s.cliente
    .from("ausentismos")
    .update({ anulado_en: new Date().toISOString() })
    .eq("id", id)
    .is("anulado_en", null);
  if (error) return mal(mensajeDeBase(error));
  return bien(undefined);
}

// ── Rol ──────────────────────────────────────────────────────────────────────

/** Fija el orden completo del rol. Devuelve el orden anterior (deshacer). */
export async function ordenarRol(
  orden: string[],
  anterior: string[],
): Promise<Resultado<{ anterior: string[] }>> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  const { error } = await s.cliente.schema("app").rpc("fn_ordenar_rol", { orden });
  if (error) {
    refresh();
    return mal(
      error.code === "22023"
        ? "El rol cambió mientras lo editabas. Se recargó: vuelve a intentarlo."
        : mensajeDeBase(error),
    );
  }
  return bien({ anterior });
}

// ── Configuración del servicio ───────────────────────────────────────────────

type CambioConfig =
  | { tipo: "camas"; valor: number | null }
  | { tipo: "umbral"; clave: string; valor: number }
  | { tipo: "quirofano"; valor: ConfigQuirofano }
  | { tipo: "turnos"; valor: ConfigTurnos | null };

/**
 * Cambia un parámetro del servicio con control de versión: cada cambio es una versión nueva en
 * configuracion_historial. Devuelve el cambio inverso para deshacer.
 */
export async function guardarConfiguracion(
  version: number,
  cambio: CambioConfig,
): Promise<Resultado<{ inverso: CambioConfig; version: number }>> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  const { data: actual } = await s.cliente
    .from("configuracion_servicio")
    .select("umbrales, quirofano, turnos_atencion, camas_censables")
    .eq("servicio_id", s.jefe.servicioId)
    .maybeSingle();
  if (!actual) return mal("El servicio no tiene configuración.");

  let parche: {
    camas_censables?: number | null;
    umbrales?: NonNullable<Json>;
    quirofano?: NonNullable<Json>;
    turnos_atencion?: NonNullable<Json>;
  };
  let inverso: CambioConfig;
  switch (cambio.tipo) {
    case "camas": {
      const error = errorCamas(cambio.valor);
      if (error) return mal(error);
      parche = { camas_censables: cambio.valor };
      inverso = { tipo: "camas", valor: actual.camas_censables };
      break;
    }
    case "umbral": {
      const def = UMBRALES_EDITABLES.find((u) => u.clave === cambio.clave);
      if (!def) return mal("Ese parámetro no se edita aquí.");
      const error = errorUmbral(def, cambio.valor);
      if (error) return mal(error);
      const umbrales = { ...(actual.umbrales as Record<string, Json>) };
      const previo = umbrales[cambio.clave];
      if (typeof previo !== "number") return mal("Ese parámetro no existe en la configuración.");
      umbrales[cambio.clave] = cambio.valor;
      parche = { umbrales };
      inverso = { tipo: "umbral", clave: cambio.clave, valor: previo };
      break;
    }
    case "quirofano": {
      const error = errorQuirofano(cambio.valor);
      if (error) return mal(error);
      parche = {
        quirofano: quirofanoParaGuardar(actual.quirofano, cambio.valor) as NonNullable<Json>,
      };
      inverso = { tipo: "quirofano", valor: leerQuirofano(actual.quirofano) };
      break;
    }
    case "turnos": {
      if (cambio.valor) {
        const error = errorConfigTurnos(cambio.valor);
        if (error) return mal(error);
      }
      parche = {
        turnos_atencion: (cambio.valor
          ? configParaGuardar(cambio.valor)
          : {}) as unknown as NonNullable<Json>,
      };
      inverso = { tipo: "turnos", valor: leerConfigTurnos(actual.turnos_atencion) };
      break;
    }
  }

  const { data, error } = await s.cliente
    .from("configuracion_servicio")
    .update(parche)
    .eq("servicio_id", s.jefe.servicioId)
    .eq("version", version)
    .select("version")
    .maybeSingle();
  if (error) return mal(mensajeDeBase(error));
  if (!data) {
    refresh();
    return mal(CHOQUE);
  }
  return bien({ inverso, version: data.version });
}

// ── Turnos ───────────────────────────────────────────────────────────────────

export type MotivoTurno = "fecha_cirugia" | "duda" | "conflicto" | "otro";

/** Válvula del jefe: un turno aunque no haya cupo o esté fuera de horario (queda marcado). */
export async function turnoFueraDeCupo(
  nombre: string,
  motivo: MotivoTurno,
): Promise<Resultado<{ numero: number; fueraDeCupo: boolean }>> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  const limpio = limpiarNombre(nombre);
  if (limpio.length < 3) return mal("Escribe el nombre del paciente.");
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_turno_jefe", { p_nombre: limpio, p_motivo: motivo });
  if (error || !data) return mal(error ? mensajeDeBase(error) : "No se pudo dar el turno.");
  return bien({ numero: data.numero, fueraDeCupo: data.fuera_de_cupo });
}

// ── Acceso (0080–0082) ───────────────────────────────────────────────────────

/** Fin de rotación: desde el día siguiente su acceso se apaga solo. null = sin fecha. */
export async function cambiarAccesoHasta(
  personaId: string,
  fecha: string | null,
): Promise<Resultado<{ anterior: string | null }>> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  if (fecha !== null && !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return mal("Elige una fecha.");
  const { data: antes } = await s.cliente
    .from("personal")
    .select("acceso_hasta")
    .eq("id", personaId)
    .maybeSingle();
  if (!antes) return mal("No se encontró a la persona.");
  const { error } = await s.cliente
    .from("personal")
    .update({ acceso_hasta: fecha })
    .eq("id", personaId);
  if (error) return mal(mensajeDeBase(error));
  return bien({ anterior: antes.acceso_hasta });
}

/** Quita el bloqueo del PIN de alguien (5 intentos fallidos) al instante. */
export async function desbloquearPin(personaId: string): Promise<Resultado> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  const { error } = await s.cliente.schema("app").rpc("fn_desbloquear_pin", { persona: personaId });
  if (error) return mal(mensajeDeBase(error));
  return bien(undefined);
}

/** Borra el PIN de alguien: la persona crea otro desde su teléfono. */
export async function restablecerPin(personaId: string): Promise<Resultado> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  const { error } = await s.cliente.schema("app").rpc("fn_restablecer_pin", { persona: personaId });
  if (error) return mal(mensajeDeBase(error));
  return bien(undefined);
}

/** Nombra suplente de jefatura a un médico de base por fechas (solo el titular). */
export async function nombrarSuplente(
  personaId: string,
  desde: string,
  hasta: string,
): Promise<Resultado<{ id: string }>> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || hasta < desde)
    return mal("Elige las fechas (la final no puede ser antes de la inicial).");
  const { data, error } = await s.cliente
    .from("suplencias_jefatura")
    .insert({
      unidad_id: s.jefe.unidadId,
      servicio_id: s.jefe.servicioId,
      personal_id: personaId,
      desde,
      hasta,
    })
    .select("id")
    .single();
  if (error || !data)
    return mal(
      error?.code === "42501"
        ? "Solo el jefe titular nombra suplentes."
        : error?.code === "22023"
          ? "El suplente debe ser un médico de base activo."
          : "No se pudo guardar.",
    );
  return bien({ id: data.id });
}

/** Anula una suplencia (no se borra: queda en la bitácora). */
export async function anularSuplencia(id: string): Promise<Resultado> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  const { error } = await s.cliente
    .from("suplencias_jefatura")
    .update({ anulado_en: new Date().toISOString() })
    .eq("id", id)
    .is("anulado_en", null);
  if (error) return mal(mensajeDeBase(error));
  return bien(undefined);
}

/** Enlace de la computadora compartida del piso (nombre + PIN). Saca a las computadoras anteriores. */
export async function crearEnlacePiso(): Promise<Resultado<{ enlace: string }>> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  const { data, error } = await s.cliente.schema("app").rpc("fn_crear_enlace_piso");
  if (error || !data) return mal(error ? mensajeDeBase(error) : "No se pudo crear el enlace.");
  return bien({ enlace: await urlDelEnlace(data) });
}

/** Marca leído un aviso del jefe. */
export async function marcarAvisoJefe(id: string): Promise<Resultado> {
  const s = await jefe();
  if (!s) return mal(SIN_SESION);
  const { error } = await s.cliente
    .from("notificaciones")
    .update({ leida_en: new Date().toISOString() })
    .eq("id", id);
  if (error) return mal(mensajeDeBase(error));
  return bien(undefined);
}
