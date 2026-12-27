import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

/**
 * Únicos lugares que pueden importar el módulo con la clave de servicio de Supabase
 * (AUDITORIA §5.2). Para agregar una ruta de servidor más, lístala aquí de forma explícita
 * y justifícalo en el PR. Ojo: en los globs, los corchetes de rutas dinámicas de Next se
 * escapan, p. ej. "src/app/(publico)/e/\\[token\\]/route.ts".
 */
export const RUTAS_CON_ACCESO_PRIVILEGIADO = [
  "src/lib/servidor/**",
  "src/app/api/**",
  // Canje del enlace secreto por sesión de dispositivo (F0-06). Solo el route.ts, no las páginas.
  "src/app/\\(publico\\)/e/\\[token\\]/route.ts",
];

// Cubre el alias (@/lib/servidor/privilegiado[/...]) y cualquier ruta relativa equivalente
// (../servidor/privilegiado, ../../lib/servidor/privilegiado/acceso, etc.).
const PRIVILEGIADO = String.raw`(^|/)servidor/privilegiado(/|$)`;
// Misma expresión para los selectores de esquery, que no admiten "/" dentro de /.../.
const PRIVILEGIADO_SELECTOR = PRIVILEGIADO.replaceAll("/", String.raw`\x2F`);
const MENSAJE =
  "La clave de servicio de Supabase solo se usa desde src/lib/servidor/, src/app/api/ o el canje src/app/(publico)/e/[token]/route.ts (AUDITORIA §5.2).";

const SIN_CLAVE_DE_SERVICIO = [
  {
    selector: `ImportExpression[source.value=/${PRIVILEGIADO_SELECTOR}/]`,
    message: MENSAJE,
  },
  {
    selector: `CallExpression[callee.name='require'][arguments.0.value=/${PRIVILEGIADO_SELECTOR}/]`,
    message: MENSAJE,
  },
];

/**
 * Con `null`, Next adopta la dirección nueva con la página de la anterior y puede recargar el documento
 * entero (src/lib/navegacion/direccion-propia.ts). La misma dirección (`window.location.href`) sí se puede.
 */
const SIN_AVISARLE_A_NEXT = {
  selector:
    "CallExpression[callee.property.name=/^(push|replace)State$/][arguments.0.raw='null']:not([arguments.2.property.name='href'])",
  message:
    "Para cambiar la dirección sin navegar, usa useDireccionPropia (componentes/navegacion).",
};
/** Las piezas que lo necesitan, y pantallas comprobadas: no coinciden dos lecturas. No agregues sin comprobarlo. */
const PUEDEN_AVISARLE_A_NEXT = [
  "src/lib/navegacion/direccion-propia.ts",
  "src/lib/navegacion/sin-red.ts",
  "src/app/CuidaPestana.tsx",
  "src/app/\\(publico\\)/q/entrar/Identificarse.tsx",
  "src/app/\\(personal\\)/configuracion/personas/_personas/ListaPersonas.tsx",
  "src/componentes/quirofano/mi-servicio/useCargaMs.ts",
  "**/*.test.{ts,tsx}",
  "e2e/**",
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Copias de trabajo de otros escritores, dependencias y compilados en cualquier nivel.
    ".claude/**",
    "**/node_modules/**",
    "**/.next/**",
    "worker/dist/**",
    // Casos sembrados que las pruebas de scripts/ analizan a propósito.
    "scripts/pruebas/casos/**",
    "playwright-report/**",
    // Archivos de terceros del OCR local, copiados de node_modules (scripts/copiar-ocr.mjs).
    "public/ocr/**",
    // Worker de pdf.js local, copiado de node_modules (scripts/copiar-pdfjs.mjs).
    "public/pdfjs/**",
    "test-results/**",
  ]),
  {
    files: ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    ignores: RUTAS_CON_ACCESO_PRIVILEGIADO,
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ regex: PRIVILEGIADO, message: MENSAJE }] }],
      "no-restricted-syntax": ["error", ...SIN_CLAVE_DE_SERVICIO, SIN_AVISARLE_A_NEXT],
    },
  },
  {
    files: PUEDEN_AVISARLE_A_NEXT,
    rules: { "no-restricted-syntax": ["error", ...SIN_CLAVE_DE_SERVICIO] },
  },
  // Apaga las reglas de estilo que chocan con Prettier; va al final.
  prettier,
]);

export default eslintConfig;
