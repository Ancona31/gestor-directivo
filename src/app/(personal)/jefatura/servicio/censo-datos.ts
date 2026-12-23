import {
  leerCensoServicio as leerCensoServicioDe,
  type LecturaCensoServicio,
} from "@/lib/datos/jefatura/lecturas-censo";
import { jefeDeLaPeticion } from "../datos";

export type { LecturaCensoServicio } from "@/lib/datos/jefatura/lecturas-censo";

/**
 * Lo del censo que configura el jefe en Servicio: catálogo de camas, cómo se asigna el médico
 * tratante con la carga de cada médico, las unidades de destino de los traslados y los ingresos
 * retirados o anulados. Con su sesión (la lectura vive en src/lib/datos/jefatura/lecturas-censo.ts).
 */
export async function leerCensoServicio(): Promise<LecturaCensoServicio> {
  return leerCensoServicioDe(await jefeDeLaPeticion());
}
