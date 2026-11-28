import { expect, test } from "@playwright/test";

test("la portada carga", async ({ page }) => {
  const respuesta = await page.goto("/");
  expect(respuesta?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
});

test("/api/salud responde estado ok", async ({ request }) => {
  const respuesta = await request.get("/api/salud");
  expect(respuesta.ok()).toBe(true);
  expect(await respuesta.json()).toMatchObject({ estado: "ok" });
});
