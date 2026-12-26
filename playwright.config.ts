import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";
import { archivosOmitidos } from "./e2e/apoyo/omitidos";

// Pruebas E2E contra la app compilada (`npm run build` antes de `npm run e2e`).
// Las de acceso usan el Supabase local: `npm run supabase:local` deja sus claves en .env.local,
// que `next start` lee solo; aquí se cargan también para el proceso de las pruebas.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PUERTO = Number(process.env.E2E_PUERTO ?? 3100);
const URL_BASE = `http://127.0.0.1:${PUERTO}`;
// Segunda copia de la app, sin Telegram (ver webServer).
const PUERTO_SIN_TELEGRAM = Number(process.env.E2E_PUERTO_SIN_TELEGRAM ?? PUERTO + 1);
// Tercera copia, sin la clave de los PIN (ACCESO_PIMIENTA): e2e/acceso-sin-pimienta.spec.ts.
const PUERTO_SIN_PIMIENTA = Number(process.env.E2E_PUERTO_SIN_PIMIENTA ?? PUERTO + 2);

// En el contenedor de desarrollo los navegadores ya vienen instalados en /opt/pw-browsers;
// en CI los instala `playwright install`. Aquí se usa el mismo tipo de binario que el CI: el
// Chromium «headless shell» (sin visor de PDF), no el Chromium completo. Se puede forzar otro con
// PW_CHROMIUM (p. ej. /opt/pw-browsers/chromium). Ojo: los del contenedor son la misma versión pero
// no la misma compilación que los de `playwright install`, y no siempre se comportan igual (ver
// «Nota: el impreso en el CI (2)» en docs/estado/reportes/f1-censo-impreso.md). Para correr con los
// mismos del CI: `PLAYWRIGHT_BROWSERS_PATH=<carpeta> npx playwright install chromium` y después
// `CI=1 PLAYWRIGHT_BROWSERS_PATH=<carpeta> npx playwright test`.
const CHROMIUM_LOCAL = "/opt/pw-browsers/chromium_headless_shell";
const ejecutable =
  process.env.PW_CHROMIUM ??
  (!process.env.CI && existsSync(CHROMIUM_LOCAL) ? CHROMIUM_LOCAL : undefined);

export default defineConfig({
  testDir: "e2e",
  // En el CI, lo que se omite entero (capturas y mediciones a mano) no cuenta en el reparto.
  testIgnore: process.env.CI ? archivosOmitidos("e2e").map((a) => `**/e2e/${a}`) : [],
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // El JSON lo lee scripts/resultado-de-la-corrida.mjs para anotar las que pasan al repetirse.
  reporter: process.env.CI
    ? [
        ["list"],
        ["html", { open: "never" }],
        ["json", { outputFile: "test-results/resultados.json" }],
      ]
    : "list",
  use: {
    baseURL: URL_BASE,
    trace: (process.env.E2E_TRAZAS as "on" | "retain-on-failure" | undefined) ?? "off",
    screenshot: "off",
    video: "off",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], launchOptions: { executablePath: ejecutable } },
    },
  ],
  webServer: [
    {
      command: `npm run start -- --port ${PUERTO} --hostname 127.0.0.1`,
      url: `${URL_BASE}/api/salud`,
      // Nunca reutilizar: otro escritor podría tener su propia app en el mismo puerto.
      // Si está ocupado, cambia E2E_PUERTO.
      reuseExistingServer: false,
      timeout: 60_000,
      // Cada prueba manda su propia IP en x-forwarded-for (ipDePrueba) para que los frenos de
      // intentos no se estorben. Solo aquí se confía en esa cabecera (src/lib/servidor/origen.ts);
      // en Vercel no tiene efecto.
      // Telegram Gateway simulado (src/lib/servidor/privilegiado/telegram-codigos.ts): las pruebas
      // nunca llaman a Telegram; responde según el teléfono. En Vercel no tiene efecto.
      env: { CONFIAR_X_FORWARDED_FOR: "1", TELEGRAM_GATEWAY_SIMULADO: "1" },
    },
    {
      // La misma app SIN Telegram (ni clave ni simulador), como va a estrenarse: los códigos se
      // comparten a mano o se imprimen. Solo la usa e2e/acceso-sin-telegram.spec.ts.
      command: `npm run start -- --port ${PUERTO_SIN_TELEGRAM} --hostname 127.0.0.1`,
      url: `http://127.0.0.1:${PUERTO_SIN_TELEGRAM}/api/salud`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        CONFIAR_X_FORWARDED_FOR: "1",
        TELEGRAM_GATEWAY_SIMULADO: "",
        TELEGRAM_GATEWAY_TOKEN: "",
      },
    },
    {
      // La misma app SIN ACCESO_PIMIENTA (un despliegue donde se olvidó ponerla): la jefatura ve el
      // aviso rojo, la persona el mensaje claro y /api/salud falla (503). Por eso se espera a
      // /entrar y no a /api/salud. Solo la usa e2e/acceso-sin-pimienta.spec.ts.
      command: `npm run start -- --port ${PUERTO_SIN_PIMIENTA} --hostname 127.0.0.1`,
      url: `http://127.0.0.1:${PUERTO_SIN_PIMIENTA}/entrar`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        CONFIAR_X_FORWARDED_FOR: "1",
        TELEGRAM_GATEWAY_SIMULADO: "1",
        ACCESO_PIMIENTA: "",
        ACCESO_PIMIENTA_ANTERIOR: "",
      },
    },
  ],
});
