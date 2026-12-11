import type { FaltaDeAcceso } from "@/lib/acceso/configuracion-acceso";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { anonimosEncendidos, faltaDePimienta } from "@/lib/servidor/privilegiado/salud-acceso";

/**
 * Qué le falta al acceso, para el aviso rojo de Jefatura › Accesos (auditoría de arranque,
 * «salud»). Con la sesión del jefe o del suplente: lo de la base es de SU servicio y SU unidad
 * (app.salud_acceso_del_servicio, 0826); lo del servidor (ACCESO_PIMIENTA) y lo de Supabase
 * (inicios anónimos) es del despliegue. Vacío: todo bien (no se muestra nada). Nunca lanza: si la
 * base no responde, no inventa faltas.
 */
export async function faltasDelAcceso(cliente: ClienteSupabase): Promise<FaltaDeAcceso[]> {
  const faltan: FaltaDeAcceso[] = [];
  const pimienta = faltaDePimienta();
  if (pimienta) faltan.push(pimienta);
  const [anonimos, base] = await Promise.all([
    anonimosEncendidos(),
    (async () => {
      try {
        const { data, error } = await cliente.schema("app").rpc("salud_acceso_del_servicio");
        return error ? null : (data?.[0] ?? null);
      } catch {
        return null;
      }
    })(),
  ]);
  if (anonimos === false) faltan.push("anonimos_apagados");
  if (base) {
    if (!base.con_direccion) faltan.push("sin_direccion");
    if (base.fallas_de_clave > 0 && !pimienta) faltan.push("pimienta_desconocida");
    if (!base.tarea_programada) faltan.push("tarea_sin_programar");
    if (base.limite_anonimos > 0) faltan.push("limite_anonimos");
  }
  return faltan;
}
