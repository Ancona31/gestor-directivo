import { errorCamas, errorUmbral, UMBRALES_EDITABLES } from "@/lib/dominio/configuracion";
import { limpiarNombre } from "@/lib/dominio/plantilla";
import {
  configParaGuardar,
  errorConfigTurnos,
  leerConfigTurnos,
  type ConfigTurnos,
} from "@/lib/dominio/turnos";
import type { Json } from "@/tipos/bd";
import {
  bien,
  CHOQUE,
  mal,
  malRefrescando,
  mensajeDeBase,
  type Salida,
  type SesionJefe,
} from "./comun";

/**
 * Casos de uso de la configuración del servicio (camas, umbrales, turnos de atención) y la
 * válvula del jefe para dar un turno fuera de cupo. El servicio sale de la sesión.
 */

export type CambioConfig =
  | { tipo: "camas"; valor: number | null }
  | { tipo: "umbral"; clave: string; valor: number }
  | { tipo: "turnos"; valor: ConfigTurnos | null };

/**
 * Cambia un parámetro del servicio con control de versión: cada cambio es una versión nueva en
 * configuracion_historial. Devuelve el cambio inverso para deshacer.
 */
export async function guardarConfiguracion(
  s: SesionJefe,
  version: number,
  cambio: CambioConfig,
): Promise<Salida<{ inverso: CambioConfig; version: number }>> {
  const { data: actual } = await s.cliente
    .from("configuracion_servicio")
    .select("umbrales, turnos_atencion, camas_censables")
    .eq("servicio_id", s.jefe.servicioId)
    .maybeSingle();
  if (!actual) return mal("El servicio no tiene configuración.");

  let parche: {
    camas_censables?: number | null;
    umbrales?: NonNullable<Json>;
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
  if (!data) return malRefrescando(CHOQUE);
  return bien({ inverso, version: data.version });
}

export type MotivoTurno = "fecha_cirugia" | "duda" | "conflicto" | "otro";

/** Válvula del jefe: un turno aunque no haya cupo o esté fuera de horario (queda marcado). */
export async function turnoFueraDeCupo(
  s: SesionJefe,
  nombre: string,
  motivo: MotivoTurno,
): Promise<Salida<{ numero: number; fueraDeCupo: boolean }>> {
  const limpio = limpiarNombre(nombre);
  if (limpio.length < 3) return mal("Escribe el nombre del paciente.");
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_turno_jefe", { p_nombre: limpio, p_motivo: motivo });
  if (error || !data) return mal(error ? mensajeDeBase(error) : "No se pudo dar el turno.");
  return bien({ numero: data.numero, fueraDeCupo: data.fuera_de_cupo });
}
