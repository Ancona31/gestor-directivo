import {
  CATEGORIA_PROPIA,
  claveDeMaterial,
  consultaSuficiente,
  DESCRIPCION_PROPIA_MAX,
  DESCRIPCION_PROPIA_MIN,
  esCategoria,
  formatearClave,
  limpiarTexto,
  mensajeDeErrorMaterial,
  normalizarConsulta,
  otrosNombresValidos,
  validarNombreCorto,
} from "@/lib/material/claves";
import {
  fichaDeFila,
  parecidaDeFila,
  reemplazoDeClave,
  reemplazoDeVeredicto,
  type CambioClave,
  type ClaveParecida,
  resultadoDeFila,
  type FichaClave,
  type ReemplazoDeClave,
  type ResultadoClave,
  type Veredicto,
  type VistoClave,
} from "@/lib/material/lectura";
import {
  bien,
  errorAlLeer,
  esId,
  escrito,
  fallo,
  lectura,
  mal,
  nulo,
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
  if (fila.categoria !== CATEGORIA_PROPIA) return { ok: true, valor: fichaDeFila(fila) };
  const propia = await cliente.schema("app").rpc("clave_propia_material", { p_clave: clave });
  if (propia.error) return errorAlLeer(propia.error, NO_LEYO);
  return { ok: true, valor: fichaDeFila(fila, propia.data?.[0]) };
}

/** La ficha de una clave (con o sin puntos). */
export async function fichaDeClave(
  cliente: ClienteSupabase,
  clave: unknown,
): Promise<Salida<FichaClave>> {
  const c = claveDeMaterial(clave);
  if (!c) return mal("Esa clave no está en el catálogo.");
  return lectura(await leerFicha(cliente, c));
}

export type { CambioClave, Veredicto, VistoClave } from "@/lib/material/lectura";

/**
 * Cómo quedó, y lo que ese guardado reemplazó según la base en ese momento, para «Deshacer». `reemplazo`: null si ya
 * estaba igual y no se escribió nada.
 */
export interface ClaveGuardada {
  ficha: FichaClave;
  reemplazo: ReemplazoDeClave | null;
}
export interface EquivalenciaGuardada {
  ficha: FichaClave;
  reemplazo: { antes: Veredicto | null } | null;
}

/**
 * Nombre corto y otros nombres del servicio para una clave: solo cambia lo que se tocó, y los otros nombres
 * se suman (1382). Devuelve la ficha nueva y lo que reemplazó.
 */
export async function guardarClave(
  cliente: ClienteSupabase,
  clave: unknown,
  cambio: CambioClave,
  version: unknown,
  guardado: ConVisto<VistoClave>,
): Promise<Salida<ClaveGuardada>> {
  const g = vistoYClave(guardado);
  if (!g) return mal("Datos inválidos. Recarga la página.");
  const c = claveDeMaterial(clave);
  if (!c) return mal("Esa clave no está en el catálogo.");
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
  const { data, error } = await cliente.schema("app").rpc("fn_editar_clave_material", {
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
  const r = await leerFicha(cliente, c);
  return escrito(
    r.ok ? { ok: true, valor: { ficha: r.valor, reemplazo: reemplazoDeClave(data) } } : r,
  );
}

/**
 * «Es la misma pieza que…» (misma) o quitarla (distinta). `null`, solo al deshacer: nadie lo ha dicho. Devuelve la ficha
 * nueva de `clave` y lo que reemplazó.
 */
export async function marcarEquivalencia(
  cliente: ClienteSupabase,
  clave: unknown,
  otra: unknown,
  veredicto: unknown,
  guardado: ConVisto<{ veredicto: Veredicto | null }>,
): Promise<Salida<EquivalenciaGuardada>> {
  const g = vistoYClave(guardado);
  if (!g) return mal("Datos inválidos. Recarga la página.");
  const a = formatearClave(clave);
  const b = formatearClave(otra);
  if (!a || !b) return mal("Esa clave no tiene 10 dígitos.");
  if (a === b) return mal("Una clave no es equivalente de sí misma.");
  if (veredicto !== "misma" && veredicto !== "distinta" && veredicto !== null)
    return mal("Datos inválidos. Recarga la página.");
  const { data, error } = await cliente.schema("app").rpc("fn_marcar_equivalencia", {
    p_clave_a: a,
    p_clave_b: b,
    p_veredicto: nulo<string>(veredicto),
    ...g,
  });
  if (error) return fallo(error, mensajeDeErrorMaterial(error));
  const r = await leerFicha(cliente, a);
  return escrito(
    r.ok ? { ok: true, valor: { ficha: r.valor, reemplazo: reemplazoDeVeredicto(data) } } : r,
  );
}

/**
 * Lo que ya existe y se parece a una clave que se quiere agregar: con esa clave, la misma pieza o una parecida. Vacío si todavía
 * no hay qué comparar.
 */
export async function clavesParecidas(
  cliente: ClienteSupabase,
  clave: unknown,
  descripcion: unknown,
): Promise<Salida<ClaveParecida[]>> {
  const c = typeof clave === "string" ? limpiarTexto(clave) : "";
  const d = typeof descripcion === "string" ? limpiarTexto(descripcion) : "";
  if (!c && !d) return lectura({ ok: true, valor: [] });
  const { data, error } = await cliente
    .schema("app")
    .rpc("claves_parecidas_material", { p_clave: c, p_descripcion: d });
  if (error) return lectura(errorAlLeer(error, NO_LEYO));
  return lectura({ ok: true, valor: (data ?? []).map((f) => parecidaDeFila(f)) });
}

/**
 * Agrega una clave propia del servicio (1479): desde ese momento la pide cualquiera del servicio. `vistas`: las parecidas que se
 * enseñaron y son otra pieza. `guardado`: la clave contra repetidos. Devuelve la clave como quedó escrita.
 */
export async function agregarClavePropia(
  cliente: ClienteSupabase,
  clave: unknown,
  descripcion: unknown,
  vistas: unknown,
  guardado: unknown,
): Promise<Salida<{ clave: string }>> {
  const c = claveDeMaterial(clave);
  if (!c) return mal("La clave lleva de 2 a 20 letras o números.");
  const d = typeof descripcion === "string" ? limpiarTexto(descripcion) : "";
  if (d.length < DESCRIPCION_PROPIA_MIN || d.length > DESCRIPCION_PROPIA_MAX)
    return mal(
      `La descripción lleva de ${DESCRIPCION_PROPIA_MIN} a ${DESCRIPCION_PROPIA_MAX} letras.`,
    );
  if (!Array.isArray(vistas) || vistas.some((v) => typeof v !== "string") || !esId(guardado))
    return mal("Datos inválidos. Recarga la página.");
  const { error } = await cliente.schema("app").rpc("fn_agregar_clave_propia", {
    p_clave: c,
    p_descripcion: d,
    p_vistas: vistas,
    p_guardado: guardado,
  });
  if (error) return fallo(error, mensajeDeErrorMaterial(error));
  return bien({ clave: c });
}

/** «Deshacer» recién agregada; si ya se usó, la base dice que se queda. */
export async function deshacerClavePropia(
  cliente: ClienteSupabase,
  clave: unknown,
): Promise<Salida<undefined>> {
  const c = claveDeMaterial(clave);
  if (!c) return mal("Esa clave no está en el catálogo.");
  const { error } = await cliente.schema("app").rpc("fn_deshacer_clave_propia", { p_clave: c });
  if (error) return fallo(error, mensajeDeErrorMaterial(error));
  return bien(undefined);
}
