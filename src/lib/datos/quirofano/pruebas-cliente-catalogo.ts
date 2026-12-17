/**
 * SOLO para pruebas y para la evaluación de sugerencias (npm run evaluar:sugerencias): un cliente
 * de Supabase de mentira que solo sabe leer cat_cie9, armado con el catálogo tal como lo carga la
 * migración 0883. Entiende las lecturas que hace procedimientos.ts: `.in("codigo", …)`,
 * `.eq("valido", true)`, `.or("busqueda_texto.ilike.%raiz%,…")`, `.like("codigo", "51.2%")` y
 * `.limit(n)`. La columna `busqueda_texto` se aproxima con la descripción normalizada.
 *
 * Anota cada lectura en `lecturas` para que las pruebas vean con qué parámetros se buscó.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { catalogoCie9DeLaMigracion } from "@/lib/dominio/quirofano/pruebas-catalogo-cie9";
import { normalizar, type FilaCie9 } from "@/lib/dominio/quirofano/procedimientos-quirurgicos";

export interface LecturaCatalogo {
  in?: string[];
  eq?: [string, unknown];
  or?: string;
  like?: string;
  limit?: number;
}

export function clienteDeCatalogo(catalogo: Map<string, FilaCie9> = catalogoCie9DeLaMigracion()) {
  const filas = [...catalogo.values()].map((f) => ({
    ...f,
    busqueda_texto: normalizar(f.descripcion),
  }));
  const lecturas: LecturaCatalogo[] = [];

  function consulta() {
    const l: LecturaCatalogo = {};
    lecturas.push(l);
    const resolver = () => {
      let r = filas;
      if (l.in) r = r.filter((f) => l.in!.includes(f.codigo));
      if (l.eq) r = r.filter((f) => (f as Record<string, unknown>)[l.eq![0]] === l.eq![1]);
      if (l.or) {
        const raices = l.or
          .split(",")
          .map((p) => /^busqueda_texto\.ilike\.%([a-z0-9]+)%$/.exec(p)?.[1])
          .filter((x): x is string => !!x);
        r = r.filter((f) => raices.some((x) => f.busqueda_texto.includes(x)));
      }
      if (l.like) {
        const prefijo = l.like.replace(/%$/, "");
        r = r.filter((f) => f.codigo.startsWith(prefijo));
      }
      if (l.limit !== undefined) r = r.slice(0, l.limit);
      return { data: r.map((f) => ({ ...f })), error: null };
    };
    const b = {
      select: () => b,
      in: (_c: string, v: string[]) => ((l.in = v), b),
      eq: (c: string, v: unknown) => ((l.eq = [c, v]), b),
      or: (v: string) => ((l.or = v), b),
      like: (_c: string, v: string) => ((l.like = v), b),
      limit: (n: number) => ((l.limit = n), b),
      then: <T>(ok: (x: ReturnType<typeof resolver>) => T, mal?: (e: unknown) => T) =>
        Promise.resolve(resolver()).then(ok, mal),
    };
    return b;
  }

  const cliente = { from: () => consulta() } as unknown as ClienteSupabase;
  return { cliente, lecturas };
}
