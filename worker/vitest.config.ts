import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["pruebas/**/*.test.ts"],
    globalSetup: ["pruebas/preparar-bd.ts"],
    // Las pruebas de base comparten una base local: en serie.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
