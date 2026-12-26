import { cambioProveedorDe, type CambioProveedor } from "@/lib/material/cambios";
import {
  claveContratadaDe,
  filaEmpresaDe,
  repartosDe,
  type ClaveContratada,
  type FilaEmpresa,
  type RepartoSistema,
} from "@/lib/material/contratos";
import { categoriasDeFilas, type CategoriaConConteo } from "@/lib/material/lectura";
import {
  filaSistemaDe,
  juegoDe,
  regionesDe,
  type FilaSistema,
  type JuegoMaterial,
  type RegionConConteo,
} from "@/lib/material/sistemas";
import type { ClienteSupabase } from "@/lib/datos/cookies";

/**
 * Lecturas de Configuración › Material, con la sesión del jefe o del suplente en `cliente`: la base decide el servicio (app.categorias_claves_material, 1267).
 */
export interface ResumenCatalogo {
  total: number;
  categorias: CategoriaConConteo[];
}

export async function leerResumenCatalogo(cliente: ClienteSupabase): Promise<ResumenCatalogo> {
  const { data, error } = await cliente.schema("app").rpc("categorias_claves_material");
  if (error || !data)
    throw new Error(`No se pudo leer el catálogo de claves: ${error?.message ?? "sin datos"}`);
  const categorias = categoriasDeFilas(data);
  return { total: categorias.reduce((n, c) => n + c.claves, 0), categorias };
}

export interface DatosSistemas {
  sistemas: FilaSistema[];
  regiones: RegionConConteo[];
  juegos: JuegoMaterial[];
}

/**
 * Sistemas de osteosíntesis del servicio (activos e inactivos: es la jefatura), sus regiones y los
 * juegos completos (app.sistemas_material, app.regiones_sistemas_material, app.juegos_material;
 * 1273). Sin precios ni proveedor.
 */
export async function leerSistemas(cliente: ClienteSupabase): Promise<DatosSistemas> {
  const app = cliente.schema("app");
  const [sistemas, regiones, juegos] = await Promise.all([
    app.rpc("sistemas_material", {}),
    app.rpc("regiones_sistemas_material"),
    app.rpc("juegos_material"),
  ]);
  const error = sistemas.error ?? regiones.error ?? juegos.error;
  if (error || !sistemas.data || !regiones.data || !juegos.data)
    throw new Error(`No se pudieron leer los sistemas: ${error?.message ?? "sin datos"}`);
  return {
    sistemas: sistemas.data.map((f) => filaSistemaDe(f)),
    regiones: regionesDe(regiones.data),
    juegos: juegos.data.map((f) => juegoDe(f)),
  };
}

/** Para el inicio: cuántos sistemas están listos para pedir (activos). */
export async function leerConteoSistemas(cliente: ClienteSupabase): Promise<number> {
  const { data, error } = await cliente.schema("app").rpc("sistemas_material", {});
  if (error || !data)
    throw new Error(`No se pudieron contar los sistemas: ${error?.message ?? "sin datos"}`);
  return data.filter((f) => f.activo).length;
}

/**
 * Proveedores con el resumen de su contrato (app.empresas_proveedoras, 1269). Solo la jefatura:
 * hay precios detrás.
 */
export async function leerEmpresas(cliente: ClienteSupabase): Promise<FilaEmpresa[]> {
  const { data, error } = await cliente.schema("app").rpc("empresas_proveedoras");
  if (error || !data)
    throw new Error(`No se pudieron leer los proveedores: ${error?.message ?? "sin datos"}`);
  return data.map((f) => filaEmpresaDe(f));
}

/**
 * El aviso de la pantalla de proveedores: las claves que cambian de proveedor, netas
 * (app.cambios_proveedor_material, 1282). Solo la jefatura; sin pedidos ni precios.
 */
export async function leerCambiosProveedor(cliente: ClienteSupabase): Promise<CambioProveedor[]> {
  const { data, error } = await cliente.schema("app").rpc("cambios_proveedor_material", {});
  if (error || !data)
    throw new Error(
      `No se pudo leer el aviso de cambio de proveedor: ${error?.message ?? "sin datos"}`,
    );
  return data.map((f) => cambioProveedorDe(f));
}

/**
 * Quién trae cada clave hoy y cómo se reparte cada sistema (app.claves_contratadas_material y
 * app.reparto_sistemas_material, 1269): el «Este año lo trae…» de Sistemas de osteosíntesis.
 */
export async function leerQuienLoTrae(cliente: ClienteSupabase): Promise<{
  contratadas: ClaveContratada[];
  repartos: Record<string, RepartoSistema>;
}> {
  const app = cliente.schema("app");
  const [contratadas, repartos] = await Promise.all([
    app.rpc("claves_contratadas_material", {}),
    app.rpc("reparto_sistemas_material", {}),
  ]);
  const error = contratadas.error ?? repartos.error;
  if (error || !contratadas.data || !repartos.data)
    throw new Error(`No se pudo leer quién trae cada clave: ${error?.message ?? "sin datos"}`);
  return {
    contratadas: contratadas.data.map((f) => claveContratadaDe(f)),
    repartos: repartosDe(repartos.data),
  };
}

/** La zona del hospital, para decir a qué hora cambió alguien un dato. Si no se pudo leer, null: no se inventa la hora. */
export async function leerZona(cliente: ClienteSupabase): Promise<string | null> {
  const { data, error } = await cliente.schema("app").rpc("zona_horaria_sesion");
  return error ? null : (data ?? null);
}
