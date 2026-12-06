import { existsSync } from "node:fs";
import { test, webkit } from "@playwright/test";
import { revisarTarjeta, sembrarNombreLargo } from "./apoyo/nombre-en-telefono";
import { haySupabase, motivoSinSupabase } from "./apoyo/supabase";

// Lo mismo en WebKit (el motor del iPhone donde el jefe vio el defecto), si está instalado (el
// CI lo instala; en local puede faltar). En el CI, WebKit pinta la pila del sistema con DejaVu
// Sans, más ancha que la de Chromium: ahí el corto no cabe en un renglón a 390 px.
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

async function conNavegador(fn: (n: Awaited<ReturnType<typeof webkit.launch>>) => Promise<void>) {
  // La ruta explícita: el proyecto le pasa a todo `launch` la de Chromium (playwright.config.ts).
  const navegador = await webkit.launch({ executablePath: webkit.executablePath() });
  try {
    await fn(navegador);
  } finally {
    await navegador.close();
  }
}

test("WebKit: a 390 px el nombre tiene su renglón", async () => {
  const s = await sembrarNombreLargo();
  await conNavegador(async (navegador) => {
    await revisarTarjeta(navegador, s, "light", { sufijo: "-webkit" });
    await revisarTarjeta(navegador, s, "dark", { sufijo: "-webkit" });
  });
});

test("WebKit: con fuentes más anchas el corto se ve entero", async () => {
  const s = await sembrarNombreLargo();
  await conNavegador(async (navegador) => {
    await revisarTarjeta(navegador, s, "light", { fuente: "ancha" });
    await revisarTarjeta(navegador, s, "dark", { fuente: "muy-ancha" });
  });
});
