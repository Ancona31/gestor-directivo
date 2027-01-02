import type { ClienteSupabase } from "@/lib/datos/cookies";
import { esUuid } from "@/lib/archivos/ids";
import { leerPiezasJuntas, leerPorPartes, type PiezasDelCenso } from "./lectura";
import { MAXIMO_RENGLONES, type RenglonesDelCenso } from "./renglones";

/** Unos renglones del censo y lo demás de la pantalla que los enseña. */
export interface PorPaciente<R> {
  renglones: RenglonesDelCenso;
  resto: R;
}

const listaValida = (x: unknown): x is string[] =>
  Array.isArray(x) &&
  x.length <= MAXIMO_RENGLONES &&
  x.every((e) => typeof e === "string" && esUuid(e));

/**
 * Lo que lee una pantalla del piso cuando solo cambiaron esos pacientes del servicio de la sesión: sus renglones, con lo
 * que hace falta para juntarlos con los demás (`juntarCenso`), y lo demás de ella. Con la lista vacía no viene ningún
 * renglón: solo lo del servicio y los prioritarios del jefe. De quien ya salió no viene renglón. null: la lista no vale.
 *
 * `leerResto` recibe lo que ya se está leyendo, para no volver a pedirlo.
 */
export async function leerPorPaciente<R>(
  cliente: ClienteSupabase,
  estancias: unknown,
  leerResto: (piezas: Promise<PiezasDelCenso>, estancias: readonly string[]) => Promise<R>,
  ahora = new Date(),
): Promise<PorPaciente<R> | null> {
  if (!listaValida(estancias)) return null;
  const piezas = leerPiezasJuntas(cliente, estancias);
  const [partes, { orden, prioritarios }, resto] = await Promise.all([
    leerPorPartes(cliente, ahora, {}, estancias, piezas),
    piezas,
    leerResto(piezas, estancias),
  ]);
  return { renglones: { ...partes, orden, prioritarios }, resto };
}
