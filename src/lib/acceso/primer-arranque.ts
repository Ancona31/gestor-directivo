import { createHash, timingSafeEqual } from "node:crypto";

export * from "./reglas-primer-arranque";

/**
 * Reglas puras del primer arranque (0091): la instalación inicial de un despliegue vacío con el
 * código de INSTALACION_CODIGO. Sin acceso a la base ni a la red (se prueban en unidad).
 */

/** Largo mínimo del código que pone el dueño en Vercel. Uno más corto deja la ruta apagada. */
export const LARGO_MINIMO_CODIGO = 24;

/** El código configurado solo enciende la ruta si existe y es suficientemente largo. */
export function codigoConfigurado(valor: string | undefined | null): string | null {
  const limpio = valor?.trim() ?? "";
  return limpio.length >= LARGO_MINIMO_CODIGO ? limpio : null;
}

/**
 * Comparación en tiempo constante: se comparan las huellas SHA-256 (siempre del mismo largo), así
 * ni el largo ni el primer carácter distinto cambian el tiempo de respuesta.
 */
export function codigoCoincide(tecleado: string, configurado: string): boolean {
  const a = createHash("sha256").update(tecleado.trim(), "utf8").digest();
  const b = createHash("sha256").update(configurado, "utf8").digest();
  return timingSafeEqual(a, b);
}

/** Huella del código (la base guarda esta, nunca el código, para que sea de un solo uso). */
export function huellaCodigo(codigo: string): Buffer {
  return createHash("sha256").update(codigo, "utf8").digest();
}
