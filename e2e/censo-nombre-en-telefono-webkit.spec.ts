import { existsSync } from "node:fs";
import { test, webkit } from "@playwright/test";
import { revisarTarjeta, sembrarNombreLargo } from "./apoyo/nombre-en-telefono";
import { haySupabase, motivoSinSupabase } from "./apoyo/supabase";

// Lo mismo en WebKit (el motor del iPhone donde el jefe vio el defecto), si está instalado: el
// proyecto corre en Chromium y el CI no instala WebKit, así que sin él se salta.
const conWebkit = (() => {
  try {
    return existsSync(webkit.executablePath());
  } catch {
    return false;
  }
})();
test.skip(!haySupabase, motivoSinSupabase);
test.skip(!conWebkit, "WebKit no está instalado (npx playwright install webkit).");
test.setTimeout(120_000);

test("WebKit: a 390 px el nombre tiene su renglón", async () => {
  const s = await sembrarNombreLargo();
  // La ruta explícita: el proyecto le pasa a todo `launch` la de Chromium (playwright.config.ts).
  const navegador = await webkit.launch({ executablePath: webkit.executablePath() });
  try {
    await revisarTarjeta(navegador, s, "light", "-webkit");
    await revisarTarjeta(navegador, s, "dark", "-webkit");
  } finally {
    await navegador.close();
  }
});
