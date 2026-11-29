import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  test: {
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.mjs"],
    // Nunca entrar a copias de otros escritores ni a dependencias o compilados.
    exclude: ["**/node_modules/**", "**/.next/**", ".claude/**", "scripts/pruebas/casos/**"],
  },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
