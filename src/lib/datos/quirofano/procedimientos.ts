/**
 * Buscador de procedimientos de Quirófano (paquete QB), con el cliente de la sesión del usuario.
 * Sin SQL nuevo: usa app.buscar_cie9 (0880) y lee cat_cie9 (global, de solo lectura) para saber
 * el tipo de cada código y aplicar la regla quirúrgica (procedimientos-quirurgicos.ts).
 *
 *  - buscarProcedimientosQuirofano: capa 1 (diccionario del cirujano) + búsqueda normal, solo
 *    cirugías, ortopedia primero.
 *  - candidatosAmplios: lista laxa del catálogo para que la capa 2 elija (solo cirugías): con las
 *    palabras escritas y, si la capa 2 ya tradujo el texto, también con sus términos y categorías.
 *  - validarCodigos: lo que proponga la capa 2 pasa por aquí; lo que no exista o no sea cirugía
 *    se descarta.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { consultaCie, OPCIONES_A_MOSTRAR, type OpcionCie } from "@/lib/dominio/quirofano/cie";
import {
  codigosDeJerga,
  palabrasParaCandidatos,
} from "@/lib/dominio/quirofano/procedimientos-jerga";
import {
  esDeOrtopedia,
  esProcedimientoQuirurgico,
  normalizarCodigoCie9,
  palabras,
  ordenarParaQuirofano,
  sinRepetidos,
  traeTodas,
  type FilaCie9,
} from "@/lib/dominio/quirofano/procedimientos-quirurgicos";

/**
 * Cuántos resultados se piden a la base por cada búsqueda: muchos más de los que se muestran,
 * para que el filtro quirúrgico no deje la lista vacía (la base acepta hasta 50).
 */
export const PEDIR_A_LA_BASE = 40;
/** Cuántos candidatos amplios recibe la capa 2. */
export const MAXIMO_CANDIDATOS = 60;
/** Con pistas de la traducción: un poco más, repartidos entre los procedimientos. */
export const MAXIMO_CANDIDATOS_CON_PISTAS = 80;

/**
 * Lo que la capa 2 (modo TRADUCIR) dice de UN procedimiento: términos como los escribe el
 * catálogo y categorías probables («51.2», o el capítulo «51»). Son datos no confiables: llegan
 * ya saneados (sugerencias-procedimiento.ts) y aquí solo se usan como parámetros de las lecturas
 * de siempre del catálogo, nunca pegados a SQL.
 */
export interface PistaCandidatos {
  terminos: readonly string[];
  categorias: readonly string[];
}

/** Forma exacta de una categoría o capítulo: «51» o «51.2». */
const FORMA_CATEGORIA = /^\d{2}(\.\d)?$/;

/** Las filas del catálogo de esos códigos (los que no existen no vienen). */
export async function filasCie9(
  cliente: ClienteSupabase,
  codigos: readonly string[],
): Promise<Map<string, FilaCie9>> {
  const unicos = [...new Set(codigos)];
  if (unicos.length === 0) return new Map();
  const { data, error } = await cliente
    .from("cat_cie9")
    .select("codigo, descripcion, tipo, valido")
    .in("codigo", unicos);
  if (error) throw new Error("No se pudo leer el catálogo CIE-9.");
  return new Map((data ?? []).map((f) => [f.codigo, f]));
}

function quirurgica(filas: Map<string, FilaCie9>, codigo: string): FilaCie9 | null {
  const f = filas.get(codigo);
  return f && esProcedimientoQuirurgico(f) ? f : null;
}

/** Capa 1 + búsqueda normal: solo cirugías, el diccionario y el servicio primero. */
export async function buscarProcedimientosQuirofano(
  cliente: ClienteSupabase,
  texto: string,
): Promise<OpcionCie[]> {
  const q = consultaCie(texto);
  if (!q) return [];
  const jerga = codigosDeJerga(q);
  const { data, error } = await cliente
    .schema("app")
    .rpc("buscar_cie9", { texto: q, limite: PEDIR_A_LA_BASE });
  if (error) throw new Error("No se pudo buscar la operación.");
  const filasBase = data ?? [];
  const filas = await filasCie9(cliente, [...jerga, ...filasBase.map((d) => d.codigo)]);

  const deJerga: OpcionCie[] = jerga.flatMap((c) => {
    const f = quirurgica(filas, c);
    return f
      ? [{ codigo: c, descripcion: f.descripcion, origen: "jerga" as const, completa: true }]
      : [];
  });
  const deBase: OpcionCie[] = filasBase
    .filter((d) => quirurgica(filas, d.codigo))
    .map((d) => ({
      codigo: d.codigo,
      descripcion: d.descripcion,
      // Del servicio, el renglón trae su nombre de siempre; al elegir se ve el oficial.
      ...(d.del_servicio ? { nombreCatalogo: filas.get(d.codigo)?.descripcion } : {}),
      delServicio: d.del_servicio,
      procedimientoId: d.procedimiento_id,
      origen: "catalogo" as const,
      completa: traeTodas(q, d.descripcion),
    }));
  return sinRepetidos(ordenarParaQuirofano(q, [...deJerga, ...deBase])).slice(
    0,
    OPCIONES_A_MOSTRAR,
  );
}

/**
 * Candidatos amplios para la capa 2: códigos quirúrgicos cuya descripción trae alguna de las
 * palabras escritas (o su equivalente del catálogo: «rafi» → reducción abierta…), ordenados por
 * cuántas traen; ortopedia y lo que propone el diccionario suben.
 *
 * Con `pistas` (la traducción de la capa 2, una por procedimiento) se buscan además los códigos
 * de esos términos y categorías, y las listas se intercalan (cada procedimiento tiene su parte),
 * sin repetidos y hasta `maximo`.
 */
export async function candidatosAmplios(
  cliente: ClienteSupabase,
  texto: string,
  pistas: readonly PistaCandidatos[] = [],
  maximo?: number,
): Promise<FilaCie9[]> {
  if (pistas.length === 0) return candidatosLiterales(cliente, texto, maximo ?? MAXIMO_CANDIDATOS);
  const tope = maximo ?? MAXIMO_CANDIDATOS_CON_PISTAS;
  const listas = await Promise.all([
    ...pistas.map((p) => candidatosDePista(cliente, p, tope)),
    candidatosLiterales(cliente, texto, Math.ceil(tope / 2)),
  ]);
  return intercalar(listas, tope);
}

/** Una de cada lista por turno, sin repetidos, hasta el tope. */
export function intercalar(listas: readonly FilaCie9[][], tope: number): FilaCie9[] {
  const r: FilaCie9[] = [];
  const vistos = new Set<string>();
  const largo = Math.max(0, ...listas.map((l) => l.length));
  for (let i = 0; i < largo && r.length < tope; i++) {
    for (const l of listas) {
      const f = l[i];
      if (!f || vistos.has(f.codigo)) continue;
      vistos.add(f.codigo);
      r.push(f);
      if (r.length >= tope) break;
    }
  }
  return r;
}

type FilaConTexto = FilaCie9 & { busqueda_texto?: string | null };

/** Raíces de búsqueda (hasta 6 letras, solo [a-z0-9]) de un texto ya normalizado en palabras. */
function raicesDe(texto: string): string[] {
  return [
    ...new Set(
      palabras(texto)
        .filter((p) => p.length >= 4 && !/\d/.test(p))
        .map((p) => p.slice(0, 6)),
    ),
  ];
}

/** Filas válidas del catálogo cuya búsqueda trae alguna de esas raíces. */
async function filasConRaices(
  cliente: ClienteSupabase,
  raices: readonly string[],
): Promise<FilaConTexto[]> {
  if (raices.length === 0) return [];
  const { data, error } = await cliente
    .from("cat_cie9")
    .select("codigo, descripcion, tipo, valido, busqueda_texto")
    .eq("valido", true)
    .or(raices.map((r) => `busqueda_texto.ilike.%${r}%`).join(","))
    .limit(800);
  if (error) throw new Error("No se pudo leer el catálogo CIE-9.");
  return data ?? [];
}

/** Candidatos con las palabras literales del cirujano (la capa 2 de antes). */
async function candidatosLiterales(
  cliente: ClienteSupabase,
  texto: string,
  maximo: number,
): Promise<FilaCie9[]> {
  const jerga = new Set(codigosDeJerga(texto));
  // Raíces de hasta 6 letras: «fracturas» y «fractura» caen igual. Solo [a-z0-9] (normalizadas).
  const raices = [...new Set(palabrasParaCandidatos(texto).map((p) => p.slice(0, 6)))].slice(0, 10);
  const filas: (FilaCie9 & { puntos: number })[] = [];
  for (const f of await filasConRaices(cliente, raices)) {
    if (!esProcedimientoQuirurgico(f)) continue;
    const t = f.busqueda_texto ?? "";
    const tocadas = raices.filter((r) => t.includes(r)).length;
    filas.push({
      ...f,
      puntos: tocadas + (esDeOrtopedia(f.codigo) ? 0.5 : 0) + (jerga.has(f.codigo) ? 3 : 0),
    });
  }
  const faltan = [...jerga].filter((c) => !filas.some((f) => f.codigo === c));
  if (faltan.length > 0) {
    for (const [, f] of await filasCie9(cliente, faltan)) {
      if (esProcedimientoQuirurgico(f)) filas.push({ ...f, puntos: 3 });
    }
  }
  return ordenarPorPuntos(filas, maximo);
}

/**
 * Candidatos de UN procedimiento traducido: los códigos quirúrgicos que traen los términos del
 * catálogo (todas sus palabras pesan más que algunas) y los de sus categorías probables.
 */
async function candidatosDePista(
  cliente: ClienteSupabase,
  pista: PistaCandidatos,
  maximo: number,
): Promise<FilaCie9[]> {
  const porTermino = pista.terminos.map(raicesDe).filter((r) => r.length > 0);
  const raices = [...new Set(porTermino.flat())].slice(0, 14);
  const categorias = [...new Set(pista.categorias.filter((c) => FORMA_CATEGORIA.test(c)))].slice(
    0,
    4,
  );
  const [porTexto, ...porCategoria] = await Promise.all([
    filasConRaices(cliente, raices),
    ...categorias.map(async (c) => {
      const { data, error } = await cliente
        .from("cat_cie9")
        .select("codigo, descripcion, tipo, valido, busqueda_texto")
        .eq("valido", true)
        .like("codigo", `${c}%`)
        .limit(120);
      if (error) throw new Error("No se pudo leer el catálogo CIE-9.");
      return (data ?? []) as FilaConTexto[];
    }),
  ]);
  const filas = new Map<string, FilaConTexto>();
  for (const f of [...porTexto!, ...porCategoria.flat()]) filas.set(f.codigo, f);
  const r: (FilaCie9 & { puntos: number })[] = [];
  for (const f of filas.values()) {
    if (!esProcedimientoQuirurgico(f)) continue;
    const t = f.busqueda_texto ?? "";
    let puntos = 0;
    for (const raicesTermino of porTermino) {
      const tocadas = raicesTermino.filter((x) => t.includes(x)).length;
      puntos += tocadas === raicesTermino.length ? 3 : tocadas / raicesTermino.length;
    }
    for (const c of categorias) {
      if (f.codigo.startsWith(c)) puntos += c.length > 2 ? 3 : 1;
    }
    r.push({ ...f, puntos });
  }
  return ordenarPorPuntos(r, maximo);
}

function ordenarPorPuntos(filas: (FilaCie9 & { puntos: number })[], maximo: number): FilaCie9[] {
  return filas
    .sort((a, b) => b.puntos - a.puntos || a.codigo.localeCompare(b.codigo))
    .slice(0, maximo)
    .map(({ codigo, descripcion, tipo, valido }) => ({ codigo, descripcion, tipo, valido }));
}

/**
 * Lo que propone la capa 2, validado: en forma canónica, que exista en cat_cie9 y que pase la
 * regla quirúrgica. Un código de tres posiciones que en el catálogo lleva «X» («80.6» → «80.6X»)
 * se acepta así. Lo demás se descarta sin avisar.
 */
export async function validarCodigos(
  cliente: ClienteSupabase,
  propuestos: readonly string[],
  maximo = 6,
): Promise<OpcionCie[]> {
  const canonicos = propuestos.flatMap((p) => {
    const c = normalizarCodigoCie9(p);
    return c ? [c] : [];
  });
  const conX = canonicos.filter((c) => c.length === 4).map((c) => `${c}X`);
  const filas = await filasCie9(cliente, [...canonicos, ...conX]);
  const r: OpcionCie[] = [];
  for (const c of canonicos) {
    const f = quirurgica(filas, c) ?? (c.length === 4 ? quirurgica(filas, `${c}X`) : null);
    if (f && !r.some((o) => o.codigo === f.codigo)) {
      r.push({ codigo: f.codigo, descripcion: f.descripcion, origen: "sugerida" });
    }
    if (r.length >= maximo) break;
  }
  return r;
}
