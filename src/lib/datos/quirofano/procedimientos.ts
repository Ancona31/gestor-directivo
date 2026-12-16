/**
 * Buscador de procedimientos de Quirófano (paquete QB), con el cliente de la sesión del usuario.
 * Sin SQL nuevo: usa app.buscar_cie9 (0880) y lee cat_cie9 (global, de solo lectura) para saber
 * el tipo de cada código y aplicar la regla quirúrgica (procedimientos-quirurgicos.ts).
 *
 *  - buscarProcedimientosQuirofano: capa 1 (diccionario del cirujano) + búsqueda normal, solo
 *    cirugías, ortopedia primero.
 *  - candidatosAmplios: lista laxa del catálogo para que la capa 2 elija (solo cirugías).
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
 */
export async function candidatosAmplios(
  cliente: ClienteSupabase,
  texto: string,
  maximo = MAXIMO_CANDIDATOS,
): Promise<FilaCie9[]> {
  const jerga = new Set(codigosDeJerga(texto));
  // Raíces de hasta 6 letras: «fracturas» y «fractura» caen igual. Solo [a-z0-9] (normalizadas).
  const raices = [...new Set(palabrasParaCandidatos(texto).map((p) => p.slice(0, 6)))].slice(0, 10);
  const filas: FilaCie9[] = [];
  if (raices.length > 0) {
    const { data, error } = await cliente
      .from("cat_cie9")
      .select("codigo, descripcion, tipo, valido, busqueda_texto")
      .eq("valido", true)
      .or(raices.map((r) => `busqueda_texto.ilike.%${r}%`).join(","))
      .limit(800);
    if (error) throw new Error("No se pudo leer el catálogo CIE-9.");
    for (const f of data ?? []) {
      if (!esProcedimientoQuirurgico(f)) continue;
      const t = f.busqueda_texto ?? "";
      const tocadas = raices.filter((r) => t.includes(r)).length;
      filas.push(
        Object.assign(f, {
          puntos: tocadas + (esDeOrtopedia(f.codigo) ? 0.5 : 0) + (jerga.has(f.codigo) ? 3 : 0),
        }),
      );
    }
  }
  const faltan = [...jerga].filter((c) => !filas.some((f) => f.codigo === c));
  if (faltan.length > 0) {
    for (const [, f] of await filasCie9(cliente, faltan)) {
      if (esProcedimientoQuirurgico(f)) filas.push(Object.assign(f, { puntos: 3 }));
    }
  }
  return (filas as (FilaCie9 & { puntos: number })[])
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
