/**
 * Códigos de un solo uso (Acceso, 0805; docs/especificacion/acceso.md §3 y §4.5). Reglas puras:
 * alfabeto, largo, cómo se escriben y cómo se generan. La huella que va a la base (HMAC con la
 * pimienta) la calcula solo el servidor: src/lib/servidor/privilegiado/pimienta.ts.
 *
 * - Alta: 8 caracteres, 7 días, se escribe «XXXX-XXXX» (la hoja de códigos).
 * - PIN olvidado: 6 caracteres, 10 minutos, «XXX XXX» (lo dicta el jefe).
 * Sin 0/O, 1/I/L, 2/Z, 5/S, 8/B: no se confunden al dictarlos ni al leerlos en papel.
 */

export const ALFABETO_CODIGO = "ACDEFGHJKMNPQRTUVWXY34679";

export type TipoCodigo = "alta" | "pin";

export const LARGO_CODIGO: Readonly<Record<TipoCodigo, number>> = { alta: 8, pin: 6 };

/** Mayúsculas, sin espacios ni guiones ni nada fuera del alfabeto (lo que va a la huella). */
export function normalizarCodigo(texto: string): string {
  return [...texto.toUpperCase()].filter((c) => ALFABETO_CODIGO.includes(c)).join("");
}

/** ¿El texto (ya normalizado) tiene la forma de un código de ese tipo? */
export function codigoConForma(codigo: string, tipo: TipoCodigo): boolean {
  return (
    codigo.length === LARGO_CODIGO[tipo] && [...codigo].every((c) => ALFABETO_CODIGO.includes(c))
  );
}

/** Tipo por el largo del código normalizado, o null. */
export function tipoPorLargo(codigo: string): TipoCodigo | null {
  if (codigoConForma(codigo, "alta")) return "alta";
  if (codigoConForma(codigo, "pin")) return "pin";
  return null;
}

/** «7KQM4DXP» → «7KQM-4DXP»; «K7QM4D» → «K7Q M4D». */
export function formatearCodigo(codigo: string): string {
  if (codigo.length === 8) return `${codigo.slice(0, 4)}-${codigo.slice(4)}`;
  if (codigo.length === 6) return `${codigo.slice(0, 3)} ${codigo.slice(3)}`;
  return codigo;
}

/** Lo que se va escribiendo en el campo del código de la hoja: «7KQM-4D…». */
export function escribiendoCodigoAlta(texto: string): string {
  const c = normalizarCodigo(texto).slice(0, 8);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

/**
 * Código nuevo con números aleatorios seguros (Web Crypto), sin sesgo: se descartan los bytes que
 * no caben en un múltiplo exacto de 25.
 */
export function generarCodigo(
  tipo: TipoCodigo,
  aleatorio: (bytes: Uint8Array) => Uint8Array = (b) => globalThis.crypto.getRandomValues(b),
): string {
  const largo = LARGO_CODIGO[tipo];
  const tope = 256 - (256 % ALFABETO_CODIGO.length); // 250
  let codigo = "";
  while (codigo.length < largo) {
    for (const byte of aleatorio(new Uint8Array(largo * 2))) {
      if (byte >= tope) continue;
      codigo += ALFABETO_CODIGO[byte % ALFABETO_CODIGO.length];
      if (codigo.length === largo) break;
    }
  }
  return codigo;
}
