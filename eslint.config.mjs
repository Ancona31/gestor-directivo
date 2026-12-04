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
      "no-restricted-syntax": [
        "error",
        {
          selector: `ImportExpression[source.value=/${PRIVILEGIADO_SELECTOR}/]`,
          message: MENSAJE,
        },
        {
          selector: `CallExpression[callee.name='require'][arguments.0.value=/${PRIVILEGIADO_SELECTOR}/]`,
          message: MENSAJE,
        },
      ],
    },
  },
  // Apaga las reglas de estilo que chocan con Prettier; va al final.
  prettier,
]);

export default eslintConfig;
