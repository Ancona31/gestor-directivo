/**
 * La lista de pendientes del servicio (p3, 0976): envoltorio de `app.pendientes_del_servicio()` con
 * la sesión de quien mira, la misma lectura para jefe, médico de base y residentes. La base toma el
 * servicio de la sesión; aquí solo se arma la llamada y se traduce el error. La usan la pantalla y el
 * papel. Nunca con la clave de servicio.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { errorCenso } from "@/lib/datos/censo/errores";
import { leerCensoDelDia, type PacienteDelCenso } from "@/lib/datos/censo/lectura";
import { hilosDeValoracion, type HilosDeValoracion } from "@/lib/dominio/censo/hilo";
import {
  conLoDelCenso,
  leerPendientesDeHoy as interpretar,
  type LecturaPendientesDeHoy,
  type LoDelCenso,
} from "@/lib/dominio/pendientes-de-hoy";
import { SIN_PRIORITARIOS } from "@/lib/dominio/prioritarios";

/**
 * Lo que ya trae el censo de cada pendiente (su hilo; en «Programar cirugía», qué le falta): se
 * reutiliza en lugar de volver a leerlo, y así la lista y la tarjeta salen de lo mismo.
 */
export function loDelCenso(
  pacientes: readonly Pick<PacienteDelCenso, "pendientes" | "programar" | "avisosProtocolo">[],
): LoDelCenso {
  const abiertos = pacientes.flatMap((p) => p.pendientes.map((x) => ({ p, x })));
  return {
    hilos: new Map(abiertos.flatMap(({ x }) => (x.hilo ? [[x.id, x.hilo] as const] : []))),
    programar: new Map(
      abiertos.flatMap(({ p, x }) =>
        x.tipo === "programar_cirugia" && p.programar
          ? [[x.id, { estado: p.programar, avisos: p.avisosProtocolo }] as const]
          : [],
      ),
    ),
  };
}

/** Los hilos sin red: si fallan, falla la lista (sin ellos diría algo que no es). */
async function leerHilosOFallar(cliente: ClienteSupabase): Promise<HilosDeValoracion> {
  const { data, error } = await cliente.schema("app").rpc("hilos_de_valoracion");
  if (error) throw errorCenso(error);
  return hilosDeValoracion(data);
}

/**
 * La lista con lo del censo de la misma petición. Si el censo no se pudo leer (null), los hilos se
 * leen aquí y «Programar cirugía» va sin su detalle.
 */
export async function leerPendientesDeHoy(
  cliente: ClienteSupabase,
  delCenso: Promise<LoDelCenso | null>,
): Promise<LecturaPendientesDeHoy> {
  const [{ data, error }, censo] = await Promise.all([
    cliente.schema("app").rpc("pendientes_del_servicio"),
    delCenso.then(
      async (c) => c ?? { hilos: (await leerHilosOFallar(cliente)).nodos, programar: new Map() },
    ),
  ]);
  if (error) throw errorCenso(error);
  return conLoDelCenso(interpretar(data), censo);
}

/** Para el papel: la misma lista, con su propio censo. Si algo no se puede leer, no sale. */
export function leerPendientesParaImprimir(
  cliente: ClienteSupabase,
  ahora = new Date(),
): Promise<LecturaPendientesDeHoy> {
  const censo = leerCensoDelDia(cliente, ahora, {
    prioritarios: Promise.resolve(SIN_PRIORITARIOS),
    hilos: leerHilosOFallar(cliente),
  });
  return leerPendientesDeHoy(
    cliente,
    censo.then((c) => loDelCenso(c.pacientes)),
  );
}
