import { cache } from "react";
import {
  leerAlmacenamientoCensos,
  leerDepuraciones,
  leerHistorialDeCensos,
  leerMesesDeCensos,
  type CopiaDeCenso,
  type Depuracion,
} from "@/lib/datos/censo/historial";
import type { Almacenamiento, MesDelArchivo } from "@/lib/dominio/historial-censos";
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

/**
 * El archivo (m1, 0691): el medidor contra el límite, cada mes con lo exportado y las depuraciones
 * hechas. Solo el jefe de su servicio (las funciones de la base toman el servicio de la sesión).
 */
export const leerArchivo = cache(
  async (): Promise<{
    almacenamiento: Almacenamiento | null;
    meses: MesDelArchivo[];
    depuraciones: Depuracion[];
  }> => {
    const { cliente } = await jefeDeLaPeticion();
    const [almacenamiento, meses, depuraciones] = await Promise.all([
      leerAlmacenamientoCensos(cliente),
      leerMesesDeCensos(cliente),
      leerDepuraciones(cliente),
    ]);
    return { almacenamiento, meses, depuraciones };
  },
);
