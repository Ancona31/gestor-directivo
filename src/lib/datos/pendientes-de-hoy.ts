/**
 * La lista de pendientes del servicio (p3, 0976): envoltorio de `app.pendientes_del_servicio()` con
 * la sesión de quien mira, la misma lectura para jefe, médico de base y residentes. La base toma el
 * servicio de la sesión; aquí solo se arma la llamada y se traduce el error. La usan la pantalla y el
 * papel. Nunca con la clave de servicio.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { errorCenso } from "@/lib/datos/censo/errores";
import { leerCensoDelDia } from "@/lib/datos/censo/lectura";
import { leerIngresosPorCompletarOFallar } from "@/lib/datos/censo/por-completar";
import { hilosDeValoracion, type HilosDeValoracion } from "@/lib/dominio/censo/hilo";
import { loDelCenso } from "@/lib/dominio/lo-del-censo";
import {
  conLoDelCenso,
  leerPendientesDeHoy as interpretar,
  type LecturaPendientesDeHoy,
} from "@/lib/dominio/pendientes-de-hoy";
import { SIN_PRIORITARIOS } from "@/lib/dominio/prioritarios";

/** Los hilos sin red: si fallan, falla la lista (sin ellos diría algo que no es). */
async function leerHilosOFallar(cliente: ClienteSupabase): Promise<HilosDeValoracion> {
  const { data, error } = await cliente.schema("app").rpc("hilos_de_valoracion");
  if (error) throw errorCenso(error);
  return hilosDeValoracion(data);
}

async function leerLista(cliente: ClienteSupabase): Promise<LecturaPendientesDeHoy> {
  const { data, error } = await cliente.schema("app").rpc("pendientes_del_servicio");
  if (error) throw errorCenso(error);
  return interpretar(data);
}

/**
 * La lista para la pantalla, que le junta lo de su censo (`conLoDelCenso`). Si el censo no se pudo leer, los hilos
 * se leen aquí; «Programar cirugía» va sin su detalle y no salen los ingresos por completar.
 */
export async function leerPendientesDeHoy(
  cliente: ClienteSupabase,
  hayCenso: Promise<boolean>,
): Promise<LecturaPendientesDeHoy> {
  const [lista, hilos] = await Promise.all([
    leerLista(cliente),
    hayCenso.then((hay) => (hay ? null : leerHilosOFallar(cliente))),
  ]);
  if (!hilos) return lista;
  return conLoDelCenso(lista, { hilos: hilos.nodos, programar: new Map(), porCompletar: [] });
}

/** Para el papel: la misma lista, con su propio censo. Si algo no se puede leer, no sale. */
export async function leerPendientesParaImprimir(
  cliente: ClienteSupabase,
  ahora = new Date(),
): Promise<LecturaPendientesDeHoy> {
  const [lista, censo] = await Promise.all([
    leerLista(cliente),
    leerCensoDelDia(cliente, ahora, {
      prioritarios: Promise.resolve(SIN_PRIORITARIOS),
      hilos: leerHilosOFallar(cliente),
      porCompletar: leerIngresosPorCompletarOFallar(cliente),
    }),
  ]);
  return conLoDelCenso(lista, loDelCenso(censo.pacientes));
}
