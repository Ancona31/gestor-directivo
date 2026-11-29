import { leerCamas, type Cama } from "@/lib/datos/censo/camas";
import {
  leerCargaPorMedico,
  leerEstanciasInvalidadas,
  type CargaPorMedico,
  type EstanciaInvalidada,
} from "@/lib/datos/censo";
import { jefeDeLaPeticion } from "../datos";

/**
 * Lo del censo que configura el jefe en Servicio: catálogo de camas, cómo se asigna el médico
 * tratante con la carga de cada médico, y los ingresos retirados o anulados. Con su sesión.
 */
export async function leerCensoServicio(): Promise<{
  camas: Cama[];
  carga: CargaPorMedico | null;
  invalidadas: EstanciaInvalidada[];
}> {
  const { cliente } = await jefeDeLaPeticion();
  const [camas, carga, invalidadas] = await Promise.all([
    leerCamas(cliente),
    leerCargaPorMedico(cliente).catch(() => null),
    leerEstanciasInvalidadas(cliente),
  ]);
  return { camas, carga, invalidadas };
}
