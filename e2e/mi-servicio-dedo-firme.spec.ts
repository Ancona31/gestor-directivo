import { expect, test } from "@playwright/test";
import {
  chip,
  clave,
  clienteJefe,
  entrarJefe,
  quieto,
  sembrarMiServicio,
} from "./apoyo/mi-servicio-bloques";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";

/**
 * El dedo levanta la cirugía aunque la pantalla se esté poniendo al día.
 *  1. Programar cierra la hoja de elegir una sola vez: los repintados de guardar y releer no reinician
 *     su salida (mientras el <dialog> sigue abierto, la pantalla no responde aunque ya no se vea).
 *  2. Una relectura a media espera del dedo no la suelta.
 * Con el procesador frenado, como en un teléfono modesto. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ actionTimeout: 15_000, hasTouch: true, viewport: { width: 390, height: 844 } });

test("tras programar por toques se levanta en cuanto se fue la hoja, y con una relectura encima", async ({
  page,
  context,
}) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  const e = await sembrarMiServicio();
  const jefe = await clienteJefe(e.j);
  await entrarJefe(page, e.j);
  await page.goto(`/quirofano?vista=dia&fecha=${e.dia(1)}`);
  await expect(chip(page, e.prog.rosa)).toBeVisible({ timeout: 30_000 });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

  await page.locator(`[data-ms-libre='${clave(e.sala1, e.dia(1), "matutino", 1)}']`).click();
  const hoja = page.getByRole("dialog", { name: "¿A quién pones?" });
  await hoja.getByRole("tab", { name: /Externa/ }).click();
  await quieto(page);
  // Cuántas veces arranca la salida de la hoja.
  await page.evaluate(() => {
    const w = window as unknown as { salidas: number };
    w.salidas = 0;
    const animar = Element.prototype.animate;
    Element.prototype.animate = function (...a) {
      if (this.matches("dialog[open] [data-elevado]")) w.salidas += 1;
      return animar.apply(this, a);
    };
  });
  await hoja.locator(`[data-ms-cola-item='${e.cx.karla}']`).click();
  const karla = page.locator("[data-ms-chip]", { hasText: "Karla Puc" });
  await expect(karla).toBeVisible();
  await expect(page.locator("[data-ms-guardando]")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { salidas: number }).salidas)).toBe(1);

  // El dedo espera sobre ella mientras otra persona programa: la pantalla se relee.
  const caja = (await karla.boundingBox())!;
  const tocar = (type: "touchStart" | "touchEnd") =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints:
        type === "touchEnd" ? [] : [{ x: caja.x + caja.width / 2, y: caja.y + caja.height / 2 }],
    });
  await tocar("touchStart");
  const { error } = await jefe.schema("app").rpc("fn_ms_programar", {
    p_ref_tipo: "cirugia",
    p_ref_id: e.cx.pedro,
    p_sala: e.sala1,
    p_fecha: e.dia(1),
    p_turno: "vespertino",
    p_espacio: 1,
    p_duracion_min: 60,
    p_clave: crypto.randomUUID(),
  } as never);
  expect(error).toBeNull();
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
  await expect(page.locator("[data-ms-chip]", { hasText: "Pedro Ek" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
  await tocar("touchEnd");
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(0);
});
