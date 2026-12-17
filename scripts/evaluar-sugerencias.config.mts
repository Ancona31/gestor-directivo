/**
 * `npm run evaluar:sugerencias`: corre la lista de evaluación de las sugerencias de procedimientos
 * (src/lib/dominio/quirofano/evaluacion-sugerencias.ts) contra la API REAL de Anthropic, solo si
 * hay ANTHROPIC_API_KEY en el entorno. No es parte de `npm run pruebas` ni del CI (cuesta dinero y
 * depende de la red): se corre a mano al cambiar el prompt.
 */
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

if (!process.env.ANTHROPIC_API_KEY?.trim()) {
  console.warn("evaluar:sugerencias · sin ANTHROPIC_API_KEY en el entorno: se salta.");
}

export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  test: {
    include: ["scripts/evaluar-sugerencias.eval.ts"],
    testTimeout: 20 * 60_000,
  },
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
});
