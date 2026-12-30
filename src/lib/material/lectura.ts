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
  /** Solo en las propias del servicio: quién la agregó y cuándo. */
  propia: { por: string; en: string } | null;
}

/** Una clave que ya existe y se parece a la que se quiere agregar (app.claves_parecidas_material). */
export interface ClaveParecida {
  clave: string;
  nombre: string;
  propia: boolean;
  /** «clave»: esa clave ya existe. «misma»: es la misma pieza. Con cualquiera de esas dos no se agrega. */
  motivo: "clave" | "misma" | "parecida";
}

export function parecidaDeFila(f: Record<string, unknown>): ClaveParecida {
  return {
    clave: texto(f.clave),
    nombre: texto(f.nombre),
    propia: f.propia === true,
    motivo: f.motivo === "clave" || f.motivo === "misma" ? f.motivo : "parecida",
  };
}

export interface CategoriaConConteo {
  categoria: CategoriaMaterial;
  claves: number;
}

const texto = (v: unknown): string => (typeof v === "string" ? v : "");
const textoONulo = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const lista = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
const categoria = (v: unknown): CategoriaMaterial => (esCategoria(v) ? v : "Placas");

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

export function fichaDeFila(
  f: Record<string, unknown>,
  agregada?: Record<string, unknown> | null,
): FichaClave {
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
    propia: agregada
      ? { por: texto(agregada.agregada_por), en: texto(agregada.agregada_en) }
      : null,
  };
}

/** Las categorías en el orden de la maqueta, con su conteo (las que no lleguen, en 0). */
export function categoriasDeFilas(filas: readonly Record<string, unknown>[]): CategoriaConConteo[] {
  const conteo = new Map<string, number>();
  for (const f of filas)
    if (esCategoria(f.categoria) && typeof f.claves === "number") conteo.set(f.categoria, f.claves);
  return CATEGORIAS_MATERIAL.map((c) => ({ categoria: c, claves: conteo.get(c) ?? 0 }));
}

// ── Lo que reemplazó un guardado, para «Deshacer» (1382) ─────────────────────────────────────────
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
  /** Al deshacer: el nombre que regresa va a su lugar, no al final. */
  deshacer?: true;
}
export type Veredicto = "misma" | "distinta";

export interface ReemplazoDeClave {
  /** La versión que dejó ese guardado: si cambió después, apagada la protección, tampoco se pisa. */
  version: number;
  /** Lo que había justo antes de guardar: a eso se regresa. */
  antes: CambioClave;
  /** Lo que dejó: lo visto al deshacer. */
  dejo: VistoClave;
}

const objeto = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const deLaBase = (v: unknown): VistoClave | null => {
  const o = objeto(v);
  return (
    o && {
      nombre_corto: textoONulo(o.nombre_corto),
      otros_nombres: Array.isArray(o.otros_nombres) ? lista(o.otros_nombres) : null,
      oculta: o.oculta === true,
    }
  );
};

/** null: ya estaba igual, no hay qué deshacer. */
export function reemplazoDeClave(v: unknown): ReemplazoDeClave | null {
  const o = objeto(v);
  const antes = deLaBase(o?.antes);
  const dejo = deLaBase(o?.dejo);
  if (!antes || !dejo) return null;
  return {
    version: typeof o?.version === "number" ? o.version : 0,
    antes: {
      nombreCorto: antes.nombre_corto,
      otrosNombres: antes.otros_nombres,
      oculta: antes.oculta,
    },
    dejo: { ...dejo, deshacer: true },
  };
}

/** `antes` nulo: nadie lo había dicho. */
export function reemplazoDeVeredicto(v: unknown): { antes: Veredicto | null } | null {
  const o = objeto(v);
  if (!o || !("antes" in o)) return null;
  return { antes: o.antes === "misma" || o.antes === "distinta" ? o.antes : null };
}
