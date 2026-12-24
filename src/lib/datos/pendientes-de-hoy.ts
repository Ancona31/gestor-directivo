/**
 * La lista de pendientes del servicio (p3, 0976): envoltorio de `app.pendientes_del_servicio()` con
 * la sesión de quien mira, la misma lectura para jefe, médico de base y residentes. La base toma el
 * servicio de la sesión; aquí solo se arma la llamada y se traduce el error. La usan la pantalla y el
 * papel. Nunca con la clave de servicio.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { errorCenso } from "@/lib/datos/censo/errores";
import { hilosDeValoracion, type NodoHilo } from "@/lib/dominio/censo/hilo";
import {
  conHilos,
  leerPendientesDeHoy as interpretar,
  type LecturaPendientesDeHoy,
} from "@/lib/dominio/pendientes-de-hoy";

type Hilos = ReadonlyMap<string, NodoHilo>;

/** Los hilos que ya trae el censo, por pendiente: se reutilizan en lugar de volver a leerlos. */
export function hilosDelCenso(
  pacientes: readonly { pendientes: readonly { id: string; hilo?: NodoHilo | null }[] }[],
): Hilos {
  return new Map(
    pacientes.flatMap((p) =>
      p.pendientes.flatMap((x) => (x.hilo ? [[x.id, x.hilo] as const] : [])),
    ),
  );
}

/** Sin censo a la mano (el papel). Si falla, falla la lista: sin el hilo diría algo que no es. */
async function leerHilosDeLaLista(cliente: ClienteSupabase): Promise<Hilos> {
  const { data, error } = await cliente.schema("app").rpc("hilos_de_valoracion");
  if (error) throw errorCenso(error);
  return hilosDeValoracion(data).nodos;
}

/**
 * La lista con el hilo de cada valoración viva (en qué fase va), en paralelo. `delCenso`: los hilos
 * del censo de la misma petición; null o sin él, se leen aquí.
 */
export async function leerPendientesDeHoy(
  cliente: ClienteSupabase,
  delCenso?: Promise<Hilos | null>,
): Promise<LecturaPendientesDeHoy> {
  const [{ data, error }, hilos] = await Promise.all([
    cliente.schema("app").rpc("pendientes_del_servicio"),
    delCenso ? delCenso.then((h) => h ?? leerHilosDeLaLista(cliente)) : leerHilosDeLaLista(cliente),
  ]);
  if (error) throw errorCenso(error);
  return conHilos(interpretar(data), hilos);
}
