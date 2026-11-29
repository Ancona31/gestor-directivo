import { expect, test, type Page, type Response } from "@playwright/test";
import {
  crearEnlace,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  revocarSesion,
  sembrarServicio,
  sesionDeCookies,
  sesionesDe,
  tokenFalso,
  ultimaBitacoraDeSesion,
} from "./apoyo/supabase";

// Canje del enlace secreto contra el Supabase local (AUDITORIA §5.2, F0-06).
test.skip(!haySupabase, motivoSinSupabase);

// Cada prueba usa una IP propia: el freno de intentos es por IP y no deben estorbarse.
// (Con test.use el valor se calcularía una sola vez para todo el archivo.)
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const SIN_ACCESO = "Pide el enlace a tu jefe de servicio";

/** Respuesta del canje (/e/…), para revisar sus cabeceras. */
function esperarCanje(page: Page): Promise<Response> {
  return page.waitForResponse((r) => new URL(r.url()).pathname.startsWith("/e/"));
}

test("canjear el enlace, elegir nombre y ver el saludo", async ({ page }) => {
  const { servicioId, residente } = await sembrarServicio();
  const token = await crearEnlace(servicioId);

  const canje = esperarCanje(page);
  await page.goto(`/e/${token}`);
  const respuesta = await canje;

  // Redirige a una URL limpia y la respuesta con el token no deja rastro.
  expect(respuesta.status()).toBe(303);
  expect(respuesta.headers()["referrer-policy"]).toBe("no-referrer");
  expect(respuesta.headers()["cache-control"]).toContain("no-store");
  await expect(page).toHaveURL(/\/elige-nombre$/);
  expect(page.url()).not.toContain(token);
  expect(await page.evaluate(() => document.referrer)).not.toContain(token);

  // La sesión quedó registrada sin nombre todavía.
  let sesiones = await sesionesDe(servicioId);
  expect(sesiones).toHaveLength(1);
  expect(sesiones[0].personal_declarado_id).toBeNull();
  expect(sesiones[0].ip).toMatch(/^2001:db8:/);

  // Un toque sobre el nombre lo guarda y lleva a Hoy en el piso (pasa por /inicio).
  await page.getByText(residente, { exact: true }).click();
  await expect(page).toHaveURL(/\/hoy$/);
  await expect(page.getByText(residente).first()).toBeVisible(); // Hoy en el piso, con su nombre

  // La elección vive en la sesión de dispositivo (no solo en el navegador) y se recuerda.
  sesiones = await sesionesDe(servicioId);
  expect(sesiones[0].personal_declarado_id).not.toBeNull();

  // La bitácora de esa declaración lleva el navegador real del dispositivo, reenviado por el
  // servidor de Next en x-dispositivo-navegador (no el "node" del servidor).
  const bitacora = ultimaBitacoraDeSesion(sesiones[0].id);
  expect(bitacora).toMatchObject({
    operacion: "U",
    navegador: await page.evaluate(() => navigator.userAgent),
    contexto_origen: "cabeceras_app",
  });
  expect(bitacora?.campos).toContain("personal_declarado_id");
  expect(bitacora?.ip).toMatch(/^2001:db8:/);

  await page.reload();
  await expect(page.getByText(residente).first()).toBeVisible(); // Hoy en el piso, con su nombre
  await page.goto("/elige-nombre");
  await expect(page.getByRole("radio", { name: residente })).toBeChecked();
});

test("token inexistente y token revocado dan el mismo error genérico", async ({ page }) => {
  const { servicioId } = await sembrarServicio();
  const revocado = await crearEnlace(servicioId);
  await crearEnlace(servicioId); // regenerar revoca el anterior

  const vistas: { status: number; location: string | undefined; texto: string }[] = [];
  for (const token of [tokenFalso(), revocado, "corto"]) {
    const canje = esperarCanje(page);
    await page.goto(`/e/${token}`);
    const respuesta = await canje;
    await expect(page).toHaveURL(/\/sin-acceso$/);
    await expect(page.getByText(SIN_ACCESO)).toBeVisible();
    expect(respuesta.headers()["referrer-policy"]).toBe("no-referrer");
    vistas.push({
      status: respuesta.status(),
      location: respuesta.headers()["location"],
      texto: await page.locator("main").innerText(),
    });
  }
  expect(vistas[1]).toEqual(vistas[0]);
  expect(vistas[2]).toEqual(vistas[0]);

  // Ningún intento fallido deja sesión ni cookies de sesión.
  expect(await sesionesDe(servicioId)).toHaveLength(0);
  const cookies = await page.context().cookies();
  expect(cookies.filter((c) => c.name.startsWith("sb-"))).toHaveLength(0);
});

test("revocar la sesión desde la base deja fuera en la siguiente navegación", async ({ page }) => {
  const { servicioId, medico } = await sembrarServicio();
  await page.goto(`/e/${await crearEnlace(servicioId)}`);
  await page.getByText(medico, { exact: true }).click();
  await expect(page.getByText(medico).first()).toBeVisible(); // Hoy en el piso, con su nombre

  const [sesion] = await sesionesDe(servicioId);
  await revocarSesion(sesion.id);

  await page.goto("/inicio");
  await expect(page).toHaveURL(/\/sin-acceso$/);
  await expect(page.getByText(SIN_ACCESO)).toBeVisible();
  // Y no vuelve a entrar con las mismas cookies.
  await page.goto("/elige-nombre");
  await expect(page).toHaveURL(/\/sin-acceso$/);
});

test("volver a abrir el enlace en el mismo dispositivo conserva el nombre", async ({ page }) => {
  const { servicioId, residente } = await sembrarServicio();
  const token = await crearEnlace(servicioId);
  await page.goto(`/e/${token}`);
  await page.getByText(residente, { exact: true }).click();
  await expect(page.getByText(residente).first()).toBeVisible(); // Hoy en el piso, con su nombre

  await page.goto(`/e/${token}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await expect(page.getByText(residente).first()).toBeVisible(); // Hoy en el piso, con su nombre

  // La sesión anterior queda revocada; la nueva hereda el nombre.
  const sesiones = await sesionesDe(servicioId);
  expect(sesiones).toHaveLength(2);
  expect(sesiones[0].revocada_en).not.toBeNull();
  expect(sesiones[1].revocada_en).toBeNull();
  expect(sesiones[1].personal_declarado_id).toBe(sesiones[0].personal_declarado_id);
});

for (const ambito of ["kiosko", "pantalla"] as const) {
  test(`un enlace de ${ambito} lleva a su marcador, sin datos ni /inicio`, async ({ page }) => {
    const { servicioId, residente } = await sembrarServicio();
    await page.goto(`/e/${await crearEnlace(servicioId, ambito)}`);
    await expect(page).toHaveURL(/\/dispositivo$/);
    await expect(page.getByText("Este dispositivo no tiene pantallas todavía")).toBeVisible();
    await expect(page.getByText(residente)).toHaveCount(0);

    // Las páginas de personal lo devuelven a su marcador.
    for (const ruta of ["/inicio", "/elige-nombre"]) {
      await page.goto(ruta);
      await expect(page).toHaveURL(/\/dispositivo$/);
    }
    await expect(page.getByText(residente)).toHaveCount(0);
  });
}

test("un dispositivo personal no se queda en el marcador de kiosko", async ({ page }) => {
  const { servicioId } = await sembrarServicio();
  await page.goto(`/e/${await crearEnlace(servicioId)}`);
  await page.goto("/dispositivo");
  await expect(page).toHaveURL(/\/elige-nombre$/);
});

test("la sesión sobrevive a que el token venza (refresco real)", async ({ page, context }) => {
  // supabase/config.toml: jwt_expiry = 120 en local. Se deja el dispositivo quieto hasta
  // pasar el vencimiento real y luego se navega: el proxy debe refrescar con el refresh token.
  test.setTimeout(200_000);
  const { servicioId, residente } = await sembrarServicio();
  await page.goto(`/e/${await crearEnlace(servicioId)}`);
  await page.getByText(residente, { exact: true }).click();
  await expect(page.getByText(residente).first()).toBeVisible(); // Hoy en el piso, con su nombre

  const antes = sesionDeCookies(await context.cookies());
  expect(antes).not.toBeNull();
  const vida = antes!.expires_at * 1000 - Date.now();
  expect(vida).toBeLessThanOrEqual(125_000); // confirma el jwt_expiry corto del config local
  await page.waitForTimeout(Math.max(0, vida) + 3_000);
  expect(Date.now()).toBeGreaterThan(antes!.expires_at * 1000);

  await page.goto("/inicio");
  await expect(page).toHaveURL(/\/hoy$/);
  await expect(page.getByText(residente).first()).toBeVisible(); // Hoy en el piso, con su nombre

  const despues = sesionDeCookies(await context.cookies());
  expect(despues!.access_token).not.toBe(antes!.access_token);
  expect(despues!.refresh_token).not.toBe(antes!.refresh_token);
  expect(despues!.expires_at).toBeGreaterThan(antes!.expires_at);

  // La sesión de dispositivo es la misma: el refresco no crea otra ni la revoca.
  const sesiones = await sesionesDe(servicioId);
  expect(sesiones).toHaveLength(1);
  expect(sesiones[0].revocada_en).toBeNull();

  // Y la siguiente navegación sigue dentro con el token nuevo.
  await page.goto("/elige-nombre");
  await expect(page.getByRole("radio", { name: residente })).toBeChecked();
});

test("sin sesión, las páginas personales no revelan nada", async ({ page }) => {
  for (const ruta of ["/inicio", "/elige-nombre", "/hoy", "/censo"]) {
    await page.goto(ruta);
    await expect(page).toHaveURL(/\/sin-acceso$/);
    await expect(page.getByText(SIN_ACCESO)).toBeVisible();
  }
});

test("el freno de intentos corta incluso con un token válido", async ({ request }) => {
  const { servicioId } = await sembrarServicio();
  const valido = await crearEnlace(servicioId);
  const ip = ipDePrueba();
  const pedir = (token: string) =>
    request.get(`/e/${token}`, { maxRedirects: 0, headers: { "x-forwarded-for": ip } });

  for (let i = 0; i < 10; i++) {
    expect((await pedir(tokenFalso())).headers()["location"]).toMatch(/\/sin-acceso$/);
  }
  expect((await pedir(valido)).headers()["location"]).toMatch(/\/sin-acceso$/);
  expect(await sesionesDe(servicioId)).toHaveLength(0);

  // Desde otra IP el mismo token sí entra.
  const otra = await request.get(`/e/${valido}`, {
    maxRedirects: 0,
    headers: { "x-forwarded-for": ipDePrueba() },
  });
  expect(otra.headers()["location"]).toMatch(/\/elige-nombre$/);
});
