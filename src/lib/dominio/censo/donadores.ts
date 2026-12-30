/**
 * Cuántos donadores llegaron (pedido 127 e y f, 1501). «Donadores» no se palomea: siempre pregunta
 * cuántos paquetes llegaron. Con 0 sigue abierto, con su comentario; con 1 o más se completa, aunque
 * falten. Lo que se pida después cubre primero lo que les faltó a los completados («1 de 2» → «2 de 2»);
 * lo pedido mientras otro sigue abierto se suma. Esa cuenta la hace la base. Lo completado sin decir
 * cuántos se lee «confirmados, sin número». Puro.
 */
/** Lo más que se anota en una cuenta (la base lo exige igual). */
export const MAX_LLEGARON = 20;

/** Una respuesta a «¿Cuántos paquetes llegaron?». */
export interface CuentaDonadores {
  id: string;
  llegaron: number;
  comentario: string | null;
  en: string;
  por: { id: string; nombre: string } | null;
}

/** Lo que llegó de lo que se pidió. */
export interface LlegadaDonadores {
  /** Paquetes pedidos; 0: no se sabe cuántos. */
  pedidos: number;
  llegaron: number;
  /** Lo último que se confirmó no dice cuántos. */
  sinNumero: boolean;
}

export interface DonadoresPaciente extends LlegadaDonadores {
  /** Ya se dijo algo: hay qué enseñar en la ficha. */
  contestado: boolean;
  /** Las cuentas de cada pendiente que sigue abierto, de la primera a la última. */
  abiertos: Record<string, CuentaDonadores[]>;
}

type Crudo = Record<string, unknown>;
const objeto = (x: unknown): Crudo | null =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Crudo) : null;
const entero = (x: unknown): number | null =>
  typeof x === "number" && Number.isInteger(x) && x >= 0 ? x : null;

/** Las cuentas como las devuelve la base; lo mal formado se descarta. */
export function cuentasDesdeBase(crudo: unknown): CuentaDonadores[] {
  if (!Array.isArray(crudo)) return [];
  return crudo.flatMap((x): CuentaDonadores[] => {
    const c = objeto(x);
    const llegaron = entero(c?.llegaron);
    if (!c || llegaron === null || typeof c.id !== "string" || typeof c.en !== "string") return [];
    const por = objeto(c.por);
    return [
      {
        id: c.id,
        llegaron,
        comentario: typeof c.comentario === "string" && c.comentario ? c.comentario : null,
        en: c.en,
        por:
          typeof por?.id === "string" && typeof por.nombre === "string"
            ? { id: por.id, nombre: por.nombre }
            : null,
      },
    ];
  });
}

/** Las cuentas sin las que esta pantalla ya deshizo: la lectura que las trae puede ser anterior. */
export const cuentasVigentes = (
  cuentas: readonly CuentaDonadores[],
  deshechas: ReadonlySet<string>,
): readonly CuentaDonadores[] => cuentas.filter((c) => !deshechas.has(c.id));

/** Pedidos y llegados de un renglón de la base; null si no tiene la forma esperada. */
export function llegadaDesdeBase(crudo: unknown): LlegadaDonadores | null {
  const c = objeto(crudo);
  const llegaron = entero(c?.llegaron);
  if (!c || llegaron === null) return null;
  return { pedidos: entero(c.pedidos) ?? 0, llegaron, sinNumero: c.sin_numero === true };
}

/** `app.donadores_de_pacientes`, por paciente (estancia). Nunca falla. */
export function donadoresDesdeBase(crudo: unknown): Map<string, DonadoresPaciente> {
  const salida = new Map<string, DonadoresPaciente>();
  if (!Array.isArray(crudo)) return salida;
  for (const x of crudo) {
    const c = objeto(x);
    const llegada = llegadaDesdeBase(c);
    if (!c || !llegada || typeof c.estancia_id !== "string") continue;
    salida.set(c.estancia_id, {
      ...llegada,
      contestado: c.contestado === true,
      abiertos: Object.fromEntries(
        Object.entries(objeto(c.abiertos) ?? {}).map(([id, v]) => [id, cuentasDesdeBase(v)]),
      ),
    });
  }
  return salida;
}

/** «1 de 2»; sin saber cuántos se pidieron, «1». */
export function cuantosDe(llegaron: number, pedidos: number | null | undefined): string {
  return pedidos ? `${llegaron} de ${pedidos}` : String(llegaron);
}

/**
 * Lo que dice la ficha: «Donadores: 1 de 2», «Donadores: confirmados, sin número». Verde si están
 * completos, naranja si faltan. null: nadie ha dicho cuántos llegaron.
 */
export function textoDonadores(
  d: Omit<DonadoresPaciente, "abiertos"> | null | undefined,
): { texto: string; tono: "verde" | "naranja" | "gris" } | null {
  if (!d?.contestado) return null;
  if (d.sinNumero) return { texto: "Donadores: confirmados, sin número", tono: "gris" };
  return {
    texto: `Donadores: ${cuantosDe(d.llegaron, d.pedidos)}`,
    tono: d.llegaron > 0 && d.llegaron >= d.pedidos ? "verde" : "naranja",
  };
}

/** Los números a un toque: de 0 a lo pedido; si es mucho, los primeros y el total. Lo demás, con «Más». */
export function opcionesDeLlegada(pedidos: number | null): number[] {
  if (!pedidos) return [0, 1, 2, 3];
  const hasta = pedidos <= 5 ? pedidos : 3;
  const primeros = Array.from({ length: hasta + 1 }, (_, i) => i);
  return pedidos <= 5 ? primeros : [...primeros, pedidos];
}
