import { categoriasDeFilas, type CategoriaConConteo } from "@/lib/material/lectura";
import { jefeDeLaPeticion } from "../datos";

/**
 * Lecturas de Jefatura › Configuración › Material de osteosíntesis, con la sesión del jefe o del
 * suplente: la base decide el servicio (app.categorias_claves_material, 1022).
 */
export interface ResumenCatalogo {
  total: number;
  categorias: CategoriaConConteo[];
}

export async function leerResumenCatalogo(): Promise<ResumenCatalogo> {
  const { cliente } = await jefeDeLaPeticion();
  const { data, error } = await cliente.schema("app").rpc("categorias_claves_material");
  if (error || !data)
    throw new Error(`No se pudo leer el catálogo de claves: ${error?.message ?? "sin datos"}`);
  const categorias = categoriasDeFilas(data);
  return { total: categorias.reduce((n, c) => n + c.claves, 0), categorias };
}
