import { codigoDeSqlstate } from "@/lib/datos/errores";
import {
  GRADOS,
  limpiarNombre,
  matriculaValida,
  nombreValido,
  normalizarMatricula,
  type ActividadSemanal,
  type Grado,
  type TipoAusencia,
  type TurnoLaboral,
} from "@/lib/dominio/plantilla";
import type {
  CampoPersona,
  CampoVisto,
  DiasVistos,
  Proteccion,
} from "@/lib/dominio/guardado-personas";
import {
  bien,
  CHOQUE,
  FECHA,
  mal,
  malPorChoque,
  malRefrescando,
  mensajeDeBase,
  type Salida,
  type SesionJefe,
} from "./comun";
import type { ConLoVisto, SalidaConChoque } from "./choque";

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
 * transacción). Puede entrar al final del rol en el mismo paso. `clave`: repetir el mismo envío
 * contesta la misma persona (1332).
 */
export async function altaMedicoBase(
  s: SesionJefe,
  d: DatosAltaBase,
  clave?: string,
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
    p_clave: clave,
  });
  if (error) return malPorChoque(error) ?? mal(mensajeDeBase(error));
  if (!data) return mal("No se pudo guardar.");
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

/** Alta de un residente con su guardia (app.fn_alta_residente). `clave`: como en el médico. */
export async function altaResidente(
  s: SesionJefe,
  d: DatosAltaResidente,
  clave?: string,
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
    p_clave: clave,
  });
  if (error)
    return (
      malPorChoque(error) ??
      mal(
        codigoDeSqlstate(error.code) !== "dato_invalido"
          ? mensajeDeBase(error)
          : error.message.includes("guardia")
            ? "Elige una guardia activa."
            : "La fecha de fin ya pasó.",
      )
    );
  if (!data) return mal("No se pudo guardar.");
  return bien({ id: data });
}

/**
 * Cambia un dato de la ficha (app.fn_editar_persona, 1336). Se compara solo ese dato con el que se
 * veía al abrir: lo que otra persona haya cambiado en lo demás no estorba. `igual`: ya decía eso.
 * `valor`: como quedó guardado, para «Deshacer».
 */
export async function editarPersona(
  s: SesionJefe,
  id: string,
  campo: CampoPersona,
  valor: string | null,
  { visto, clave }: ConLoVisto<CampoVisto>,
): Promise<SalidaConChoque<{ igual: boolean; valor: string | null }>> {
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

  const { data, error } = await s.cliente.schema("app").rpc("fn_editar_persona", {
    p_persona: id,
    p_campo: campo,
    // La base acepta null (dejarlo vacío); el tipo generado no lo dice.
    p_valor: limpio as string,
    p_visto: visto,
    p_clave: clave,
  });
  if (!error) return bien({ igual: (data as unknown as { igual: boolean }).igual, valor: limpio });
  const choque = malPorChoque(error);
  if (choque) return campo === "telegram_usuario" ? conElTelegram(s, id, choque) : choque;
  if (error.hint === "solo_titular") return mal("Los datos de un jefe los cambia un jefe titular.");
  switch (codigoDeSqlstate(error.code)) {
    case "conflicto_version":
      return malRefrescando(CHOQUE);
    case "no_encontrado":
      return mal("No se encontró a la persona.");
    case "dato_invalido":
      return mal(error.hint ? mensajeDeBase(error) : `${error.message}.`);
    default:
      return mal(mensajeDeBase(error));
  }
}

/** En un choque la base avisa el Telegram tapado: el completo se lee aparte, con el permiso de siempre. */
async function conElTelegram(
  s: SesionJefe,
  id: string,
  salida: Salida<never>,
): Promise<Salida<never>> {
  const r = salida.resultado;
  if (r.ok || r.choque?.tipo !== "cambio") return salida;
  const { data } = await s.cliente.schema("app").rpc("personal_telegram");
  const suyo = data?.find((t) => t.personal_id === id);
  if (!suyo) return malRefrescando(CHOQUE);
  const datos = r.choque.datos.map((d) => ({ ...d, ahora: suyo.telegram_usuario ?? null }));
  return { ...salida, resultado: { ...r, choque: { tipo: "cambio", datos } } };
}

/**
 * Baja lógica (app.fn_baja_persona: sale de la lista de nombres y, si es médico de base, del rol) o
 * reactivación (app.fn_reactivar_persona: al médico de base se le devuelve `lugarPrevio` en el rol
 * si sigue libre; si no, entra al final). Un solo paso en la base (1337). `igual`: ya estaba así.
 * `deshace`: el cambio que se deshace; si después alguien la cambió otra vez, no se pisa.
 */
export async function cambiarActivo(
  s: SesionJefe,
  id: string,
  activo: boolean,
  clave: string,
  lugarPrevio: number | null = null,
  deshace?: number,
): Promise<Salida<{ igual: boolean; lugarPrevio: number | null; cambio: number }>> {
  const { data: actual } = await s.cliente
    .from("personal")
    .select("tipo")
    .eq("id", id)
    .maybeSingle();
  if (!actual) return mal("No se encontró a la persona.");
  if (actual.tipo === "jefe") return mal("La cuenta del jefe no se da de baja desde aquí.");
  const app = s.cliente.schema("app");
  const { data, error } = activo
    ? await app.rpc("fn_reactivar_persona", {
        p_persona: id,
        p_lugar: lugarPrevio ?? undefined,
        p_clave: clave,
        p_cambio: deshace,
      })
    : await app.rpc("fn_baja_persona", { p_persona: id, p_clave: clave, p_cambio: deshace });
  if (error)
    return (
      malPorChoque(error) ??
      (codigoDeSqlstate(error.code) === "conflicto_version"
        ? malRefrescando(CHOQUE)
        : mal(mensajeDeBase(error)))
    );
  const quedo = data as unknown as { igual: boolean; lugar: number | null; cambio: number };
  return bien({
    igual: quedo.igual,
    lugarPrevio: activo ? null : quedo.lugar,
    cambio: quedo.cambio,
  });
}

/**
 * Días de quirófano o de consulta: da de alta los nuevos y anula los que se quitaron, todos o
 * ninguno (app.fn_guardar_dias, 1322). Con lo visto, solo se aplica lo que se agregó y se quitó.
 * Devuelve los que había y los que quedaron (deshacer).
 */
export async function guardarDias(
  s: SesionJefe,
  personaId: string,
  actividad: ActividadSemanal,
  dias: number[],
  proteccion?: Proteccion<DiasVistos>,
): Promise<Salida<{ anteriores: number[]; quedaron: number[] }>> {
  if (dias.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) return mal("Días no válidos.");
  const { data, error } = await s.cliente.schema("app").rpc("fn_guardar_dias", {
    p_persona: personaId,
    p_actividad: actividad,
    p_dias: dias,
    p_visto: proteccion?.visto,
    p_clave: proteccion?.clave,
  });
  if (error)
    return (
      malPorChoque(error) ??
      mal(
        codigoDeSqlstate(error.code) === "no_encontrado"
          ? "No se encontró a la persona."
          : mensajeDeBase(error),
      )
    );
  return bien(data as unknown as { anteriores: number[]; quedaron: number[] });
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
 * Fija el orden completo del rol (1324). Los que otra persona agregó mientras se veía siguen en el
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
