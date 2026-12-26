/**
 * Los nombres del catálogo de los dos códigos de un choque (1461): el que hay y el que se quería poner. Van aparte del
 * choque, solo para enseñarse: no se comparan ni se mandan. Una lectura, y solo si hubo choque. Si no se pudo, {}.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { Choque } from "@/lib/dominio/guardado";

type Capturado = { codigo: string } | null | undefined;

export async function nombresDelChoque(
  cliente: ClienteSupabase,
  choque: Choque,
  mio: { operacion?: Capturado; diagnostico?: Capturado },
): Promise<Record<string, string>> {
  // La tarjeta dice un dato a la vez: el primero.
  const c = choque.tipo === "egresado" ? null : choque.datos[0];
  if (c?.dato !== "operacion" && c?.dato !== "diagnostico") return {};
  const ahora = (c.ahora as { codigo?: unknown } | null)?.codigo;
  const codigos = [ahora, mio[c.dato]?.codigo.trim()].filter(
    (x): x is string => typeof x === "string" && x !== "",
  );
  try {
    const { data } =
      c.dato === "operacion"
        ? await cliente.from("cat_cie9").select("codigo, descripcion").in("codigo", codigos)
        : await cliente
            .from("cat_diagnosticos")
            .select("codigo:cie10, descripcion")
            .in("cie10", codigos);
    return Object.fromEntries((data ?? []).map((x) => [x.codigo, x.descripcion]));
  } catch {
    return {};
  }
}
