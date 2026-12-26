import { codigoDeSqlstate } from "@/lib/datos/errores";
import {
  diferenciaDias,
  GRADOS,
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
  bien,
  CHOQUE,
  FECHA,
  mal,
  malRefrescando,
  mensajeDeBase,
  type Salida,
  type SesionJefe,
} from "./comun";
import { malPorChoque, type ConLoVisto, type SalidaConChoque } from "./choque";

/**
 * Casos de uso de la plantilla y del rol: altas, ficha, bajas lógicas, días de la semana,
 * ausencias y orden del rol. Corren con la sesión del jefe; nada se borra. Cada cambio devuelve
 * lo necesario para deshacerlo.
 */

export interface DatosAltaBase {
  nombre: string;
  matricula: string;
  turno?: TurnoLaboral;
  entraAlRol?: boolean;
}

/**
 * Alta de un médico de base (app.fn_alta_medico_base: persona y sus datos propios en una
 * transacción). Puede entrar al final del rol en el mismo paso.
 */
export async function altaMedicoBase(
  s: SesionJefe,
  d: DatosAltaBase,
): Promise<Salida<{ id: string }>> {
  const nombre = limpiarNombre(d.nombre);
  if (!nombreValido(nombre)) return mal("Escribe el nombre completo.");
  const matricula = normalizarMatricula(d.matricula ?? "");
  if (!matriculaValida(matricula)) return mal("La matrícula lleva de 5 a 12 dígitos.");
  const { data, error } = await s.cliente.schema("app").rpc("fn_alta_medico_base", {
    p_nombre: nombre,
    p_matricula: matricula,
    p_turno: d.turno ?? undefined,
    p_entra_al_rol: Boolean(d.entraAlRol),
  });
  if (error || !data) return mal(error ? mensajeDeBase(error) : "No se pudo guardar.");
  return bien({ id: data });
}

export interface DatosAltaResidente {
  nombre: string;
  grado: Grado;
  /** Obligatoria: todo residente pertenece a una guardia (de planta y rotantes). */
  guardiaId: string;
  matricula?: string;
  rotante?: boolean;
  /** Rotante: último día con acceso (AAAA-MM-DD). */
  finRotacion?: string;
}

/** Alta de un residente con su guardia (app.fn_alta_residente). */
export async function altaResidente(
  s: SesionJefe,
  d: DatosAltaResidente,
): Promise<Salida<{ id: string }>> {
  const nombre = limpiarNombre(d.nombre);
  if (!nombreValido(nombre)) return mal("Escribe el nombre completo.");
  if (!GRADOS.includes(d.grado)) return mal("Elige el grado.");
  if (!d.guardiaId) return mal("Elige su guardia.");
  const matricula = d.matricula ? normalizarMatricula(d.matricula) : "";
  if (matricula && !matriculaValida(matricula)) return mal("La matrícula lleva de 5 a 12 dígitos.");
  const fin = d.finRotacion && FECHA.test(d.finRotacion) ? d.finRotacion : undefined;
  const { data, error } = await s.cliente.schema("app").rpc("fn_alta_residente", {
    p_nombre: nombre,
    p_grado: d.grado,
    p_guardia: d.guardiaId,
    p_matricula: matricula || undefined,
    p_rotante: Boolean(d.rotante) || Boolean(fin),
    p_fin_rotacion: fin,
  });
  if (error || !data)
    return mal(
      error && codigoDeSqlstate(error.code) === "dato_invalido"
        ? error.message.includes("guardia")
          ? "Elige una guardia activa."
          : "La fecha de fin ya pasó."
        : error
          ? mensajeDeBase(error)
          : "No se pudo guardar.",
    );
  return bien({ id: data });
}

/** Campos de la ficha: los comunes viven en personal; los propios, en su tabla (0171). */
export type CampoPersona = "nombre_completo" | "matricula" | "grado" | "turno" | "telegram_usuario";

/**
 * Cambia un dato de la ficha. `version` es la de la fila donde vive el campo (personal para
 * nombre y Telegram; medicos_base o residentes para matrícula, turno y grado). Devuelve el valor
 * anterior y la versión nueva (deshacer).
 */
export async function editarPersona(
  s: SesionJefe,
  id: string,
  version: number,
  campo: CampoPersona,
  valor: string | null,
): Promise<Salida<{ anterior: string | null; version: number }>> {
  let limpio = valor === null ? null : valor.trim() || null;
  if (campo === "nombre_completo") {
    limpio = limpiarNombre(valor ?? "");
    if (!nombreValido(limpio)) return mal("Escribe el nombre completo.");
  }
  if (campo === "matricula" && limpio !== null) {
    limpio = normalizarMatricula(limpio);
    if (!matriculaValida(limpio)) return mal("La matrícula lleva de 5 a 12 dígitos.");
  }
  if (campo === "grado" && limpio !== null && !GRADOS.includes(limpio as Grado))
    return mal("Elige el grado.");
  if (campo === "telegram_usuario" && limpio !== null && limpio.length > 64)
    return mal("El usuario de Telegram es demasiado largo.");

  const { data: persona } = await s.cliente
    .from("personal")
    .select("tipo, nombre_completo")
    .eq("id", id)
    .maybeSingle();
  if (!persona) return mal("No se encontró a la persona.");
  // Cortesía: la regla la decide la base (1310).
  if (persona.tipo === "jefe" && !s.jefe.titular)
    return mal("Los datos de un jefe los cambia un jefe titular.");

  if (campo === "nombre_completo" || campo === "telegram_usuario") {
    const anterior =
      campo === "telegram_usuario"
        ? ((await s.cliente.schema("app").rpc("personal_telegram")).data?.find(
            (t) => t.personal_id === id,
          )?.telegram_usuario ?? null)
        : persona.nombre_completo;
    const { data, error } = await s.cliente
      .from("personal")
      .update(
        campo === "nombre_completo"
          ? { nombre_completo: limpio ?? "" }
          : { telegram_usuario: limpio },
      )
      .eq("id", id)
      .eq("version", version)
      .select("version")
      .maybeSingle();
    if (error) return mal(mensajeDeBase(error));
    if (!data) return malRefrescando(CHOQUE);
    return bien({ anterior, version: data.version });
  }

  if (persona.tipo === "medico_base" && (campo === "matricula" || campo === "turno")) {
    if (campo === "matricula" && limpio === null) return mal("El médico de base lleva matrícula.");
    const { data: antes } = await s.cliente
      .from("medicos_base")
      .select("matricula, turno")
      .eq("personal_id", id)
      .maybeSingle();
    const { data, error } = await s.cliente
      .from("medicos_base")
      .update(
        campo === "turno" ? { turno: limpio as TurnoLaboral | null } : { matricula: limpio ?? "" },
      )
      .eq("personal_id", id)
      .eq("version", version)
      .select("version")
      .maybeSingle();
    if (error) return mal(mensajeDeBase(error));
    if (!data) return malRefrescando(CHOQUE);
    return bien({
      anterior: antes ? (antes[campo] as string | null) : null,
      version: data.version,
    });
  }

  if (persona.tipo === "residente" && (campo === "matricula" || campo === "grado")) {
    const { data: antes } = await s.cliente
      .from("residentes")
      .select("matricula, grado")
      .eq("personal_id", id)
      .maybeSingle();
    const { data, error } = await s.cliente
      .from("residentes")
      .update(campo === "grado" ? { grado: limpio } : { matricula: limpio })
      .eq("personal_id", id)
      .eq("version", version)
      .select("version")
      .maybeSingle();
    if (error) return mal(mensajeDeBase(error));
    if (!data) return malRefrescando(CHOQUE);
    return bien({ anterior: antes ? antes[campo] : null, version: data.version });
  }
  return mal("Ese dato no aplica a esta persona.");
}

/**
 * Baja lógica (activo = false; sale de la lista de nombres y, si es médico de base, del rol: lo
 * hace la base, 0171) o reactivación. Al reactivar a un médico de base se le devuelve su lugar
 * en el rol si sigue libre; si no, entra al final.
 */
export async function cambiarActivo(
  s: SesionJefe,
  id: string,
  version: number,
  activo: boolean,
  lugarPrevio: number | null = null,
): Promise<Salida<{ version: number; lugarPrevio: number | null }>> {
  const { data: actual } = await s.cliente
    .from("personal")
    .select("tipo")
    .eq("id", id)
    .maybeSingle();
  if (!actual) return mal("No se encontró a la persona.");
  if (actual.tipo === "jefe") return mal("La cuenta del jefe no se da de baja desde aquí.");
  const { data: base } =
    actual.tipo === "medico_base"
      ? await s.cliente.from("medicos_base").select("orden_rol").eq("personal_id", id).maybeSingle()
      : { data: null };

  const { data, error } = await s.cliente
    .from("personal")
    .update({ activo })
    .eq("id", id)
    .eq("version", version)
    .select("version")
    .maybeSingle();
  if (error) return mal(mensajeDeBase(error));
  if (!data) return malRefrescando(CHOQUE);
  if (activo && lugarPrevio !== null && actual.tipo === "medico_base") {
    const { data: lugares } = await s.cliente
      .from("medicos_base")
      .select("orden_rol")
      .not("orden_rol", "is", null);
    const ocupados = (lugares ?? []).map((p) => p.orden_rol);
    const orden = ocupados.includes(lugarPrevio) ? siguienteLugarRol(ocupados) : lugarPrevio;
    await s.cliente.from("medicos_base").update({ orden_rol: orden }).eq("personal_id", id);
  }
  return bien({ version: data.version, lugarPrevio: base?.orden_rol ?? null });
}

/** Días de quirófano o de consulta: da de alta los nuevos y anula los que se quitaron. */
export async function guardarDias(
  s: SesionJefe,
  personaId: string,
  actividad: ActividadSemanal,
  dias: number[],
): Promise<Salida<{ anteriores: number[] }>> {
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
export async function registrarAusencia(
  s: SesionJefe,
  d: DatosAusencia,
): Promise<Salida<{ id: string }>> {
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
export async function anularAusencia(s: SesionJefe, id: string): Promise<Salida> {
  const { error } = await s.cliente
    .from("ausentismos")
    .update({ anulado_en: new Date().toISOString() })
    .eq("id", id)
    .is("anulado_en", null);
  if (error) return mal(mensajeDeBase(error));
  return bien(undefined);
}

/**
 * Fija el orden completo del rol (1424). Los que otra persona agregó mientras se veía siguen en el
 * rol; si las dos movieron el orden, choca. Devuelve el orden anterior (deshacer).
 */
export async function ordenarRol(
  s: SesionJefe,
  orden: string[],
  { visto, clave }: ConLoVisto<{ orden: string[] }>,
): Promise<SalidaConChoque<{ anterior: string[] }>> {
  const { error } = await s.cliente
    .schema("app")
    .rpc("fn_ordenar_rol", { orden, p_visto: visto, p_clave: clave });
  if (error)
    return (
      malPorChoque(error) ??
      malRefrescando(
        codigoDeSqlstate(error.code) === "dato_invalido"
          ? "El rol cambió mientras lo editabas. Se recargó: vuelve a intentarlo."
          : mensajeDeBase(error),
      )
    );
  return bien({ anterior: visto.orden });
}
