import { test } from "@playwright/test";
import { revisarTarjeta, sembrarNombreLargo } from "./apoyo/nombre-en-telefono";
import { haySupabase, motivoSinSupabase } from "./apoyo/supabase";

// El nombre en la tarjeta del censo a 390 px con tres insignias (c1; ver apoyo/nombre-en-telefono).
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);

test("a 390 px el nombre tiene su renglón, en claro y en oscuro", async ({ browser }) => {
  const s = await sembrarNombreLargo();
  await revisarTarjeta(browser, s, "light");
  await revisarTarjeta(browser, s, "dark");
});

test("con fuentes más anchas el corto se ve entero (corto o en dos renglones)", async ({
  browser,
}) => {
  const s = await sembrarNombreLargo();
  await revisarTarjeta(browser, s, "light", { fuente: "ancha" });
  await revisarTarjeta(browser, s, "dark", { fuente: "muy-ancha" });
});
