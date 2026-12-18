/**
 * El nombre a mostrar del procedimiento de una cirugía, leído en TypeScript con la misma regla que
 * la base (app.procedimiento_de_cirugia, 1137): el complemento si lo hay; si no, el nombre OFICIAL
 * CIE-9-MC de su código; si solo tiene la entrada de la lista del servicio, el oficial del código de
 * esa entrada y, solo si la entrada no tiene código, su nombre como último recurso. La lista del
 * servicio nunca es el nombre cuando hay código.
 *
 * Lee con la sesión de quien mira: la RLS de `cat_procedimientos` limita la lista al servicio de la
 * sesión; `cat_cie9` es global. Si una lectura falla, el nombre sale con lo que sí se leyó.
 */
import { nombreProcedimiento } from "@/lib/dominio/calendario-servicio/fuentes";
import type { ClienteSupabase } from "./cookies";

/** Lo que una cirugía guarda de un procedimiento (planeado o realizado). */
export interface ProcedimientoGuardado {
  texto: string | null;
  id: string | null;
  cie9: string | null;
}

export interface ProcedimientoResuelto {
  /** El nombre a mostrar; "" si no hay nada. */
  nombre: string;
  /** El código CIE-9-MC (el guardado o el de su entrada de la lista); null si no hay. */
  cie9: string | null;
}

/** Lee los nombres oficiales que hacen falta y devuelve con qué resolver cada procedimiento. */
export async function leerResolverProcedimiento(
  cliente: ClienteSupabase,
  partes: readonly ProcedimientoGuardado[],
): Promise<(p: ProcedimientoGuardado) => ProcedimientoResuelto> {
  const ids = [...new Set(partes.map((p) => p.id))].filter((x): x is string => !!x);
  const lista = ids.length
    ? await cliente.from("cat_procedimientos").select("id, nombre, cie9mc").in("id", ids)
    : null;
  const entrada = new Map(
    ((lista?.data ?? []) as { id: string; nombre: string; cie9mc: string | null }[]).map((x) => [
      x.id,
      x,
    ]),
  );
  const codigos = [
    ...new Set([...partes.map((p) => p.cie9), ...[...entrada.values()].map((x) => x.cie9mc)]),
  ].filter((x): x is string => !!x);
  const oficiales = codigos.length
    ? await cliente.from("cat_cie9").select("codigo, descripcion").in("codigo", codigos)
    : null;
  const oficial = new Map(
    ((oficiales?.data ?? []) as { codigo: string; descripcion: string }[]).map((x) => [
      x.codigo,
      x.descripcion,
    ]),
  );
  return (p) => {
    const e = p.id ? entrada.get(p.id) : undefined;
    const codigoLista = e?.cie9mc && oficial.has(e.cie9mc) ? e.cie9mc : null;
    return {
      nombre: nombreProcedimiento({
        texto: p.texto,
        cie9: p.cie9 ? oficial.get(p.cie9) : null,
        cie9Lista: codigoLista ? oficial.get(codigoLista) : null,
        catalogo: e?.nombre ?? null,
      }),
      cie9: p.cie9 ?? codigoLista,
    };
  };
}
