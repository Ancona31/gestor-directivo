/**
 * Corregir el procedimiento de una cirugía ya programada (1595; Ángel, 29-dic): lo corrigen quien la programó, el jefe y su
 * suplente, hasta que se cierra. Queda escrito qué decía, quién lo cambió y cuándo. Puro; la regla que manda es la de la base.
 */
import { congelar, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";
import type { EstadoPedido } from "@/lib/material/pedido";
import { errorComplementoDe, type CodigoYComplemento } from "./cie";
import type { CodigosVistos } from "./choque-codigo";
import type { CirugiaMesa } from "./mesa/tipos";
import { textoMarca } from "./mi-servicio/fechas";

type Procedimiento = Pick<CirugiaMesa, "codigo" | "complemento">;

/** `suya`: quien mira es el jefe (o suplente) del servicio de la cirugía. */
export const puedeCorregir = (
  c: Procedimiento & Pick<CirugiaMesa, "laProgramaste">,
  { suya, cerrada }: { suya: boolean; cerrada: boolean },
): boolean => !cerrada && !!c.codigo && (suya || c.laProgramaste === true);

/** Lo que se tenía enfrente al tocar «Cambiar». */
export const vistoDeProcedimiento = (c: Procedimiento): Visto<CodigosVistos> =>
  congelar<CodigosVistos>({
    operacion: c.codigo ? { codigo: c.codigo, texto: c.complemento || null } : null,
  });

/** Lo que falta para guardar, en una frase, o null. */
export function faltaParaCorregir(antes: Procedimiento, x: CodigoYComplemento): string | null {
  if (!x.codigo) return "Falta elegir el procedimiento.";
  const e = errorComplementoDe("cie9", x);
  if (e) return `${e}.`;
  return x.codigo.codigo === antes.codigo && limpio(x.texto) === limpio(antes.complemento)
    ? "Es el mismo que ya tiene."
    : null;
}

export const limpio = (t: string) => t.replace(/\s+/g, " ").trim();

/** «Antes: 81.54 Cadera der. Lo cambió Ana, mar 29 · 17:40»; "" si nadie lo ha corregido. */
export function textoAntes(c: Pick<CirugiaMesa, "correccion">, zona: string): string {
  const x = c.correccion;
  if (!x) return "";
  const antes = [x.codigo, x.texto].filter(Boolean).join(" ").replace(/\.$/, "");
  const cuando = textoMarca(x.en, zona);
  return `Antes: ${antes}. ${x.por ? `Lo cambió ${x.por}` : "Se cambió"}${cuando ? `, ${cuando}` : ""}`;
}

/** Falta pedirlo, sin contestar o no requiere: no hay pedido que revisar. */
export const materialYaPedido = (estado: EstadoPedido | null | undefined): boolean =>
  estado === "solicitado" || estado === "confirmado" || estado === "sin_existencia";

/** Lo que ya se hizo con el procedimiento de antes y hay que revisar; "" si nada. */
export function textoRevisar(x: { material: boolean; hoja: boolean }): string {
  if (x.material && x.hoja)
    return "Ya se pidió material y ya se imprimió su hoja: revísalos con el procedimiento nuevo.";
  if (x.material) return "Ya se pidió material: revísalo con el procedimiento nuevo.";
  return x.hoja ? "Ya se imprimió su hoja: imprímela otra vez con el procedimiento nuevo." : "";
}

/** La tarjeta si otra persona lo cambió mientras tanto. */
export function textosDeCorreccion(
  c: DatoCambiado,
  antes: Procedimiento,
  mio: { codigo: string; complemento: string },
  nombres: Record<string, string> = {},
  descripcion?: string,
) {
  const escribir = (codigo: unknown, texto: unknown) =>
    [codigo, typeof codigo === "string" ? nombres[codigo] : null, texto]
      .filter((t) => typeof t === "string" && t)
      .join(" · ");
  const ahora = c.ahora as { codigo?: unknown; texto?: unknown } | null;
  return {
    titulo: "Otra persona cambió el procedimiento",
    ahora: escribir(ahora?.codigo, ahora?.texto) || "Sin código",
    tuyo: escribir(mio.codigo, mio.complemento),
    alAbrir: `Al abrir decía ${escribir(antes.codigo, antes.complemento)}`,
    textoDejar: "Dejar el de ahora",
    textoPoner: "Poner el mío",
    descripcion,
  };
}
