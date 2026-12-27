import { codigoDeSqlstate } from "@/lib/datos/errores";
import type {
  PeriodoVisto,
  Proteccion,
  Rotacion,
  RotacionVista,
  SuplenciasVistas,
} from "@/lib/dominio/guardado-personas";
import {
  bien,
  FECHA,
  mal,
  malPorChoque,
  mensajeDeBase,
  type Salida,
  type SesionJefe,
} from "./comun";

/**
 * Casos de uso del acceso (0080–0082): equipos y enlaces de las personas, rotantes, PIN,
 * suplencias de jefatura y avisos del jefe. Las bajas son lógicas (revocada_en, anulado_en).
 *
 * La URL pública de un enlace no se arma aquí: depende de las cabeceras de la petición (Next),
 * así que la acción la construye con el token que devuelve el caso de uso.
 */

/**
 * Cierra los equipos de esa persona en el servicio (app.fn_cerrar_equipos_de, 0801): sus
 * teléfonos se cierran; la computadora del piso solo se bloquea y queda sin nombre.
 */
export async function cerrarDispositivosDe(
  s: SesionJefe,
  personaId: string,
): Promise<Salida<number>> {
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_cerrar_equipos_de", { persona: personaId });
  if (error) return mal(mensajeDeBase(error));
  return bien(data ?? 0);
}

/** Texto del error al crear el enlace personal de alguien, según el código de la base. */
export function mensajeDeEnlacePersona(code: string | undefined): string {
  const codigo = codigoDeSqlstate(code);
  return codigo === "no_encontrado"
    ? "Esa persona no está activa en el servicio."
    : codigo === "sin_permiso"
      ? "No tienes permiso para este cambio."
      : "No se pudo crear el enlace. Vuelve a intentarlo.";
}

/** Revoca el enlace personal de alguien: sus dispositivos de ese enlace quedan fuera. */
export async function revocarEnlacePersona(
  s: SesionJefe,
  personaId: string,
): Promise<Salida<number>> {
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_revocar_enlace_persona", { persona: personaId });
  if (error) return mal(mensajeDeBase(error));
  return bien(data ?? 0);
}

/** Cierra un dispositivo (celular perdido, residente que rotó). */
export async function revocarDispositivo(s: SesionJefe, sesionId: string): Promise<Salida> {
  const { error } = await s.cliente
    .from("sesiones_dispositivo")
    .update({ revocada_en: new Date().toISOString() })
    .eq("id", sesionId)
    .is("revocada_en", null);
  if (error) return mal(mensajeDeBase(error));
  return bien(undefined);
}

/**
 * Residente rotante y su fecha de fin: desde el día siguiente su acceso se apaga solo. Sin fecha
 * sigue siendo rotante si `rotante` es true (fin opcional). Devuelve lo que había (deshacer) y si
 * ya estaba así (app.fn_cambiar_rotacion, 1320).
 */
export async function cambiarRotacion(
  s: SesionJefe,
  personaId: string,
  rotante: boolean,
  fin: string | null,
  proteccion?: Proteccion<RotacionVista>,
): Promise<Salida<Rotacion & { igual: boolean }>> {
  if (fin !== null && !FECHA.test(fin)) return mal("Elige una fecha.");
  const { data, error } = await s.cliente.schema("app").rpc("fn_cambiar_rotacion", {
    p_residente: personaId,
    p_rotante: rotante,
    // La base acepta null (sin fecha); el tipo generado no lo dice.
    p_fin: fin as string,
    p_visto: proteccion?.visto,
    p_clave: proteccion?.clave,
  });
  if (error)
    return (
      malPorChoque(error) ??
      mal(
        codigoDeSqlstate(error.code) === "no_encontrado"
          ? "No se encontró al residente."
          : mensajeDeBase(error),
      )
    );
  const antes = data as unknown as Rotacion & { igual: boolean };
  return bien({ rotante: antes.rotante, fin: antes.fin, igual: antes.igual });
}

const PISTAS_PERIODO: Record<string, string> = {
  periodo: "Revisa el primer y el último día de su rotación.",
  ya_termino: "Su rotación ya terminó. Vuelve con «Reactivar rotación».",
  ya_en_guardia: "Ya está en una guardia: su primer día no puede ser después de hoy.",
  suple_antes: "Suple una guardia antes de ese día: cambia primero quién la suple.",
  encimada: "Se encima con su rotación anterior: empieza después de que terminó.",
};

/**
 * El periodo completo de su rotación, desde la ficha: primer y último día, o de planta (sin fechas).
 * La guardia que lo espera se mueve con su primer día. Devuelve lo que había, para deshacer
 * (app.fn_cambiar_periodo, 1603).
 */
export async function cambiarPeriodo(
  s: SesionJefe,
  personaId: string,
  periodo: PeriodoVisto["rotacion"],
  proteccion: Proteccion<Pick<PeriodoVisto, "rotacion">>,
): Promise<Salida<PeriodoVisto["rotacion"] & { igual: boolean }>> {
  const { rotante, inicio, fin } = periodo;
  if ([inicio, fin].some((d) => d !== null && !FECHA.test(d))) return mal(PISTAS_PERIODO.periodo);
  const { data, error } = await s.cliente.schema("app").rpc("fn_cambiar_periodo", {
    p_residente: personaId,
    p_rotante: rotante,
    // La base acepta null (de planta); el tipo generado no lo dice.
    p_inicio: inicio as string,
    p_fin: fin as string,
    p_visto: proteccion.visto,
    p_clave: proteccion.clave,
  });
  if (error)
    return (
      malPorChoque(error) ??
      mal(
        PISTAS_PERIODO[error.hint ?? ""] ??
          (codigoDeSqlstate(error.code) === "no_encontrado"
            ? "Ese residente ya no está activo en el servicio."
            : mensajeDeBase(error)),
      )
    );
  return bien(data as unknown as PeriodoVisto["rotacion"] & { igual: boolean });
}

const PISTAS_REACTIVAR: Record<string, string> = {
  periodo: PISTAS_PERIODO.periodo,
  guardia: "Esa guardia ya no está activa. Elige otra.",
  sigue_rotando: "Su rotación todavía no termina. Actualiza la página.",
};

/**
 * Vuelve a rotar la misma persona, con otro periodo y su guardia (o ninguna, para después):
 * app.fn_reactivar_rotacion, 1434. `anterior`: el periodo que se guardó, para deshacer.
 */
export async function reactivarRotacion(
  s: SesionJefe,
  personaId: string,
  alta: { inicio: string; fin: string; guardia: string | null },
  proteccion: Proteccion<PeriodoVisto>,
): Promise<Salida<{ igual: boolean; anterior: string | null }>> {
  if (!FECHA.test(alta.inicio) || !FECHA.test(alta.fin)) return mal(PISTAS_REACTIVAR.periodo);
  const { data, error } = await s.cliente.schema("app").rpc("fn_reactivar_rotacion", {
    p_residente: personaId,
    p_inicio: alta.inicio,
    p_fin: alta.fin,
    p_guardia: alta.guardia ?? undefined,
    p_visto: proteccion.visto,
    p_clave: proteccion.clave,
  });
  if (error)
    return (
      malPorChoque(error) ??
      mal(
        PISTAS_REACTIVAR[error.hint ?? ""] ??
          (codigoDeSqlstate(error.code) === "no_encontrado"
            ? "Ese residente ya no está activo en el servicio."
            : mensajeDeBase(error)),
      )
    );
  return bien(data as unknown as { igual: boolean; anterior: string | null });
}

/** «Deshacer» una reactivación: regresa el periodo que había (app.fn_deshacer_reactivacion, 1434). */
export async function deshacerReactivacion(
  s: SesionJefe,
  anterior: string,
  proteccion: Proteccion<PeriodoVisto>,
): Promise<Salida> {
  const { error } = await s.cliente.schema("app").rpc("fn_deshacer_reactivacion", {
    p_anterior: anterior,
    p_visto: proteccion.visto,
    p_clave: proteccion.clave,
  });
  if (error) return malPorChoque(error) ?? mal(mensajeDeBase(error));
  return bien(undefined);
}

/** Quita el bloqueo del PIN de alguien (5 intentos fallidos) al instante. */
export async function desbloquearPin(s: SesionJefe, personaId: string): Promise<Salida> {
  const { error } = await s.cliente.schema("app").rpc("fn_desbloquear_pin", { persona: personaId });
  if (error) return mal(mensajeDeBase(error));
  return bien(undefined);
}

/**
 * Nombra suplente de jefatura a un médico de base por fechas (app.fn_nombrar_suplente, 1331; solo
 * el titular). `igual`: ya era suplente todos esos días y no se escribió otra suplencia.
 */
export async function nombrarSuplente(
  s: SesionJefe,
  personaId: string,
  desde: string,
  hasta: string,
  proteccion?: Proteccion<SuplenciasVistas>,
): Promise<Salida<{ id: string; igual: boolean }>> {
  if (!FECHA.test(desde) || !FECHA.test(hasta) || hasta < desde)
    return mal("Elige las fechas (la final no puede ser antes de la inicial).");
  const { data, error } = await s.cliente.schema("app").rpc("fn_nombrar_suplente", {
    p_persona: personaId,
    p_desde: desde,
    p_hasta: hasta,
    p_visto: proteccion?.visto,
    p_clave: proteccion?.clave,
  });
  if (error || !data) {
    const choque = error && malPorChoque(error);
    if (choque) return choque;
    const codigo = codigoDeSqlstate(error?.code);
    return mal(
      codigo === "sin_permiso"
        ? "Solo el jefe titular nombra suplentes."
        : codigo === "dato_invalido"
          ? "El suplente debe ser un médico de base activo."
          : "No se pudo guardar.",
    );
  }
  const quedo = data as unknown as { id: string; igual: boolean };
  return bien({ id: quedo.id, igual: quedo.igual });
}

/** Anula una suplencia (app.fn_anular_suplencia, 1331; no se borra: queda en la bitácora). */
export async function anularSuplencia(s: SesionJefe, id: string): Promise<Salida> {
  const { error } = await s.cliente.schema("app").rpc("fn_anular_suplencia", { p_id: id });
  if (error) return mal(mensajeDeBase(error));
  return bien(undefined);
}

/**
 * Enlace de la computadora compartida del piso (nombre + PIN). Saca a las computadoras
 * anteriores. Devuelve el token en claro, una sola vez; la acción arma la URL pública.
 */
export async function crearEnlacePiso(s: SesionJefe): Promise<Salida<{ token: string }>> {
  const { data, error } = await s.cliente.schema("app").rpc("fn_crear_enlace_piso");
  if (error || !data) return mal(error ? mensajeDeBase(error) : "No se pudo crear el enlace.");
  return bien({ token: data });
}

/** Marca leído un aviso del jefe. */
export async function marcarAvisoJefe(s: SesionJefe, id: string): Promise<Salida> {
  const { error } = await s.cliente
    .from("notificaciones")
    .update({ leida_en: new Date().toISOString() })
    .eq("id", id);
  if (error) return mal(mensajeDeBase(error));
  return bien(undefined);
}
