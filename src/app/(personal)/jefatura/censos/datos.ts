import { cache } from "react";
import { leerHistorialDeCensos, type CopiaDeCenso } from "@/lib/datos/censo/historial";
import { jefeDeLaPeticion } from "../datos";

/**
 * Las copias del historial de censos del servicio de la sesión (0680), una vez por petición. Solo
 * el jefe llega aquí (`jefeDeLaPeticion` manda a la entrada a cualquier otro) y la RLS solo le deja
 * ver las de su servicio. Sin caché entre peticiones.
 */
export const leerHistorial = cache(async (): Promise<CopiaDeCenso[]> => {
  const { cliente } = await jefeDeLaPeticion();
  return leerHistorialDeCensos(cliente);
});
