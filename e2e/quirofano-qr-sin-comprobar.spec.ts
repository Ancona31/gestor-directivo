import { expect, test } from "@playwright/test";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";

/**
 * El QR de cirugía cuando falló la lectura: lo dice, no pide el nombre y «Reintentar» abre otra vez el mismo QR. La falla
 * de la base se provoca en las pruebas unitarias (qr.test.ts y q/[token]/route.test.ts); aquí, la pantalla a la que lleva.
 */
test.skip(!haySupabase, motivoSinSupabase);

for (const [nombre, viewport] of [
  ["computadora", { width: 1280, height: 900 }],
  ["teléfono", { width: 390, height: 844 }],
] as const)
  test(`${nombre}: «no pudimos comprobar» se reintenta con el mismo QR`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
    const token = "b".repeat(64);
    await page.goto(`/q/entrar?r=sin_comprobar#t=${token}`);
    await expect(
      page.getByText("No pudimos comprobar tu acceso. Vuelve a intentarlo."),
    ).toBeVisible();
    await expect(page.getByText("Este teléfono no está registrado")).toHaveCount(0);
    await expect(page.getByRole("textbox")).toHaveCount(0);
    expect(page.url(), "el código no queda en la barra").not.toContain(token);
    // Este navegador de verdad no trae sesión: al leerse bien, ahora sí pide el nombre.
    const [otra] = await Promise.all([
      page.waitForRequest((r) => r.url().endsWith(`/q/${token}`)),
      page.getByRole("button", { name: "Reintentar" }).click(),
    ]);
    expect(otra.method()).toBe("GET");
    await expect(page.getByRole("heading", { name: "¿Quién registra la cirugía?" })).toBeVisible();
  });
