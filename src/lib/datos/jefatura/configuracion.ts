import { errorDatosDelServicio, type DatosDelServicio } from "@/lib/dominio/configuracion";
import type { MotivoTurno } from "@/lib/dominio/atencion";
import { limpiarNombre } from "@/lib/dominio/plantilla";
import type { ConLoVisto, SalidaConChoque } from "./choque";
import { bien, mal, malPorChoque, mensajeDeBase, type Salida, type SesionJefe } from "./comun";

/**
 * Casos de uso de la configuración del servicio (camas, umbrales, turnos de atención) y la
 * válvula del jefe para dar un turno fuera de cupo. El servicio sale de la sesión.
 */

/** Si ya estaba igual, y lo que este guardado reemplazó, para «Deshacer». */
export interface AjusteGuardado {
  igual: boolean;
  antes: DatosDelServicio;
}

/**
 * Cambia uno o varios datos del servicio (1410): solo choca si otra persona cambió ese mismo dato.
 * Cada cambio es una versión nueva en configuracion_historial.
 */
export async function guardarConfiguracion(
  s: SesionJefe,
  nuevo: DatosDelServicio,
  { visto, clave }: ConLoVisto<DatosDelServicio>,
): Promise<SalidaConChoque<AjusteGuardado>> {
  const invalido = errorDatosDelServicio(nuevo);
  if (invalido) return mal(invalido);
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_configurar_servicio", { p_nuevo: nuevo, p_visto: visto, p_clave: clave });
  if (error || !data)
    return error ? (malPorChoque(error) ?? mal(mensajeDeBase(error))) : mal("No se pudo guardar.");
  return bien(data as unknown as AjusteGuardado);
}

export type { MotivoTurno };

/**
 * Válvula del jefe: un turno aunque no haya cupo o esté fuera de horario (queda marcado). Repetir la
 * clave contesta el mismo turno.
 */
export async function turnoFueraDeCupo(
  s: SesionJefe,
  nombre: string,
  motivo: MotivoTurno,
  clave: string,
): Promise<Salida<{ numero: number; fueraDeCupo: boolean }>> {
  const limpio = limpiarNombre(nombre);
  if (limpio.length < 3) return mal("Escribe el nombre del paciente.");
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_turno_jefe", { p_nombre: limpio, p_motivo: motivo, p_clave: clave });
  if (error || !data) return mal(error ? mensajeDeBase(error) : "No se pudo dar el turno.");
  return bien({ numero: data.numero, fueraDeCupo: data.fuera_de_cupo });
}
