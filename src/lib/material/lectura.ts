/**
 * Forma que la pantalla usa de lo que devuelven app.buscar_claves_material, app.clave_material y
 * app.categorias_claves_material (1267). Sin precios: no existen en estas lecturas.
 */
import { CATEGORIAS_MATERIAL, esCategoria, type CategoriaMaterial } from "./claves";

export interface ResultadoClave {
  clave: string;
  nombreCorto: string;
  categoria: CategoriaMaterial;
  /** Tipo de la pieza en el catálogo («placa», «tornillo»…): da las sugerencias de llenado. */
  tipo: string | null;
  /** Descripción del catálogo nacional: de ahí salen los rangos de medida (`rangos.ts`). */
  descripcion: string;
  porRevisar: boolean;
  excluida: boolean;
  oculta: boolean;
}

export interface EquivalenteClave {
  clave: string;
  nombreCorto: string;
}

export interface FichaClave {
  clave: string;
  nombreCorto: string;
  nombreCortoFabrica: string;
  otrosNombres: string[];
  otrosNombresFabrica: string[];
  /** El servicio puso su propio nombre corto (si no, es el de fábrica). */
  nombrePropio: boolean;
  otrosPropios: boolean;
  descripcionCompleta: string;
  categoria: CategoriaMaterial;
  seccion: string;
  unidadMedida: string | null;
  pagina: number;
  porRevisar: boolean;
  notaNombre: string | null;
  edicion: string;
  excluidaEn: string | null;
  oculta: boolean;
  /** Versión de la fila del servicio (0 si nunca la tocó): la del choque al guardar. */
  version: number;
  equivalentes: EquivalenteClave[];
  /** Claves de las que ya se dijo que NO son la misma pieza. */
  distintas: string[];
}

export interface CategoriaConConteo {
  categoria: CategoriaMaterial;
  claves: number;
}

const texto = (v: unknown): string => (typeof v === "string" ? v : "");
const textoONulo = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const lista = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
const categoria = (v: unknown): CategoriaMaterial => (esCategoria(v) ? v : CATEGORIAS_MATERIAL[0]);

export function resultadoDeFila(f: Record<string, unknown>): ResultadoClave {
  return {
    clave: texto(f.clave),
    nombreCorto: texto(f.nombre_corto),
    categoria: categoria(f.categoria),
    tipo: textoONulo(f.tipo),
    descripcion: texto(f.descripcion),
    porRevisar: f.por_revisar === true,
    excluida: f.excluida === true,
    oculta: f.oculta === true,
  };
}

export function equivalentesDe(v: unknown): EquivalenteClave[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((e): e is Record<string, unknown> => typeof e === "object" && e !== null)
    .map((e) => ({ clave: texto(e.clave), nombreCorto: texto(e.nombre_corto) }))
    .filter((e) => e.clave !== "");
}

export function fichaDeFila(f: Record<string, unknown>): FichaClave {
  return {
    clave: texto(f.clave),
    nombreCorto: texto(f.nombre_corto),
    nombreCortoFabrica: texto(f.nombre_corto_fabrica),
    otrosNombres: lista(f.otros_nombres),
    otrosNombresFabrica: lista(f.otros_nombres_fabrica),
    nombrePropio: f.nombre_propio === true,
    otrosPropios: f.otros_propios === true,
    descripcionCompleta: texto(f.descripcion_completa),
    categoria: categoria(f.categoria),
    seccion: texto(f.seccion),
    unidadMedida: textoONulo(f.unidad_medida),
    pagina: typeof f.pagina === "number" ? f.pagina : 0,
    porRevisar: f.por_revisar === true,
    notaNombre: textoONulo(f.nota_nombre),
    edicion: texto(f.edicion),
    excluidaEn: textoONulo(f.excluida_en),
    oculta: f.oculta === true,
    version: typeof f.version === "number" ? f.version : 0,
    equivalentes: equivalentesDe(f.equivalentes),
    distintas: lista(f.distintas),
  };
}

/** Las categorías en el orden de la maqueta, con su conteo (las que no lleguen, en 0). */
export function categoriasDeFilas(filas: readonly Record<string, unknown>[]): CategoriaConConteo[] {
  const conteo = new Map<string, number>();
  for (const f of filas)
    if (esCategoria(f.categoria) && typeof f.claves === "number") conteo.set(f.categoria, f.claves);
  return CATEGORIAS_MATERIAL.map((c) => ({ categoria: c, claves: conteo.get(c) ?? 0 }));
}
