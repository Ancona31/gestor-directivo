import {
  consultaSuficiente,
  esCategoria,
  formatearClave,
  mensajeDeErrorMaterial,
  normalizarConsulta,
  otrosNombresValidos,
  validarNombreCorto,
} from "@/lib/material/claves";
import {
  fichaDeFila,
  resultadoDeFila,
  type FichaClave,
  type ResultadoClave,
} from "@/lib/material/lectura";
import {
  errorAlLeer,
  escrito,
  fallo,
  lectura,
  mal,
  vistoYClave,
  type ClienteSupabase,
  type ConVisto,
  type Resultado,
  type Salida,
} from "./comun";

/**
 * Catálogo de claves de material (Configuración › Material; 1267).
 * Solo el jefe o el suplente vigente: la acción comprueba la sesión; aquí se valida lo que llega; la base
 * vuelve a exigir la jefatura del servicio de la SESIÓN (app.exigir_jefatura_de_material). Del
 * cliente solo llegan la clave y el cambio; nunca un servicio, una unidad ni un id de fila.
 */

const NO_LEYO = "No se pudo leer el catálogo. Vuelve a intentarlo.";
/** Una búsqueda trae hasta 50; una categoría entera cabe en 100 (la mayor tiene 84). */
const LIMITE_BUSQUEDA = 50;
const LIMITE_CATEGORIA = 100;

/** Búsqueda en lenguaje ortopédico (o una categoría entera si no hay texto). */
export async function buscarClaves(
  cliente: ClienteSupabase,
  texto: unknown,
  categoria: unknown = null,
): Promise<Salida<ResultadoClave[]>> {
  const q = normalizarConsulta(texto);
  const cat = categoria === null || categoria === undefined ? null : categoria;
  if (cat !== null && !esCategoria(cat)) return mal("Categoría desconocida.");
  if (!cat && !consultaSuficiente(q)) return lectura({ ok: true, valor: [] });
  const { data, error } = await cliente.schema("app").rpc("buscar_claves_material", {
    p_texto: q,
    p_categoria: cat ?? undefined,
    p_limite: cat && !q ? LIMITE_CATEGORIA : LIMITE_BUSQUEDA,
  });
  if (error) return lectura(errorAlLeer(error, NO_LEYO));
  return lectura({ ok: true, valor: (data ?? []).map((f) => resultadoDeFila(f)) });
}

async function leerFicha(cliente: ClienteSupabase, clave: string): Promise<Resultado<FichaClave>> {
  const { data, error } = await cliente.schema("app").rpc("clave_material", { p_clave: clave });
  if (error) return errorAlLeer(error, NO_LEYO);
  const fila = data?.[0];
  if (!fila) return { ok: false, error: "Esa clave no está en el catálogo." };
  return { ok: true, valor: fichaDeFila(fila) };
}

/** La ficha de una clave (con o sin puntos). */
export async function fichaDeClave(
  cliente: ClienteSupabase,
  clave: unknown,
): Promise<Salida<FichaClave>> {
  const c = formatearClave(clave);
  if (!c) return mal("Esa clave no tiene 10 dígitos.");
  return lectura(await leerFicha(cliente, c));
}

export interface CambioClave {
  /** null o "" = el de fábrica. */
  nombreCorto: string | null;
  /** null = los de fábrica; [] = ninguno. */
  otrosNombres: string[] | null;
  oculta: boolean;
}

/** Lo guardado del servicio, con los nombres de la base (nulo = lo de fábrica). */
export interface VistoClave {
  nombre_corto: string | null;
  otros_nombres: string[] | null;
  oculta: boolean;
}
export type Veredicto = "misma" | "distinta";

/**
 * Nombre corto y otros nombres del servicio para una clave: solo cambia lo que se tocó, y los otros nombres
 * se suman (1450). Devuelve la ficha nueva.
 */
export async function guardarClave(
  cliente: ClienteSupabase,
  clave: unknown,
  cambio: CambioClave,
  version: unknown,
  guardado: ConVisto<VistoClave>,
): Promise<Salida<FichaClave>> {
  const g = vistoYClave(guardado);
  if (!g) return mal("Datos inválidos. Recarga la página.");
  const c = formatearClave(clave);
  if (!c) return mal("Esa clave no tiene 10 dígitos.");
  if (typeof version !== "number" || !Number.isInteger(version) || version < 0)
    return mal("Datos inválidos. Recarga la página.");
  if (!cambio || typeof cambio !== "object" || typeof cambio.oculta !== "boolean")
    return mal("Datos inválidos. Recarga la página.");
  const nombre = validarNombreCorto(
    typeof cambio.nombreCorto === "string" ? cambio.nombreCorto : "",
  );
  if (!nombre.ok) return mal(nombre.error);
  if (cambio.otrosNombres !== null && !otrosNombresValidos(cambio.otrosNombres))
    return mal("Revisa los otros nombres: de 2 a 60 letras, sin repetir.");
  const { error } = await cliente.schema("app").rpc("fn_editar_clave_material", {
    p_clave: c,
    // La base guarda nulo lo vacío (= el de fábrica).
    p_nombre_corto: nombre.valor ?? "",
    p_otros_nombres: cambio.otrosNombres as string[],
    p_oculta: cambio.oculta,
    p_version: version,
    p_visto: g.p_visto,
    p_guardado: g.p_clave,
  });
  if (error) return fallo(error, mensajeDeErrorMaterial(error));
  return escrito(await leerFicha(cliente, c));
}

/** «Es la misma pieza que…» (misma) o quitarla (distinta). Devuelve la ficha nueva de `clave`. */
export async function marcarEquivalencia(
  cliente: ClienteSupabase,
  clave: unknown,
  otra: unknown,
  veredicto: unknown,
  guardado: ConVisto<{ veredicto: Veredicto | null }>,
): Promise<Salida<FichaClave>> {
  const g = vistoYClave(guardado);
  if (!g) return mal("Datos inválidos. Recarga la página.");
  const a = formatearClave(clave);
  const b = formatearClave(otra);
  if (!a || !b) return mal("Esa clave no tiene 10 dígitos.");
  if (a === b) return mal("Una clave no es equivalente de sí misma.");
  if (veredicto !== "misma" && veredicto !== "distinta")
    return mal("Datos inválidos. Recarga la página.");
  const { error } = await cliente.schema("app").rpc("fn_marcar_equivalencia", {
    p_clave_a: a,
    p_clave_b: b,
    p_veredicto: veredicto,
    ...g,
  });
  if (error) return fallo(error, mensajeDeErrorMaterial(error));
  return escrito(await leerFicha(cliente, a));
}
