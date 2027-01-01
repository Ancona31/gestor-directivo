import { expect, test, type Page, type Response } from "@playwright/test";
import {
  crearEnlacePersona,
  enlaceSinPersona,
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

// Canje del enlace secreto contra el Supabase local (AUDITORIA §5.2, F0-06). Desde 0050 el
// enlace del personal es por persona: el dispositivo queda ligado a ella, sin elegir nombre.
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

test("el enlace de una persona entra directo con su nombre, sin elegirlo", async ({ page }) => {
  const { servicioId, residente } = await sembrarServicio();
  const token = await crearEnlacePersona(servicioId, residente);

  const canje = esperarCanje(page);
  await page.goto(`/e/${token}`);
  const respuesta = await canje;

  // Redirige a una URL limpia y la respuesta con el token no deja rastro.
  expect(respuesta.status()).toBe(303);
  expect(respuesta.headers()["referrer-policy"]).toBe("no-referrer");
  expect(respuesta.headers()["cache-control"]).toContain("no-store");
  await expect(page).toHaveURL(/\/hoy$/);
  expect(page.url()).not.toContain(token);
  expect(await page.evaluate(() => document.referrer)).not.toContain(token);
  await expect(page.getByText(residente).first()).toBeVisible(); // Hoy en el piso, con su nombre
  // Su dispositivo no ofrece cambiar de nombre.
  await expect(page.getByText("No soy yo")).toHaveCount(0);

  // La sesión nace con su persona; la bitácora lleva el navegador real del dispositivo.
  const sesiones = await sesionesDe(servicioId);
  expect(sesiones).toHaveLength(1);
  expect(sesiones[0].personal_declarado_id).not.toBeNull();
  expect(sesiones[0].ip).toMatch(/^2001:/);
  const bitacora = ultimaBitacoraDeSesion(sesiones[0].id);
  expect(bitacora).toMatchObject({ operacion: "I" });

  // "Elige tu nombre" ya no existe para él: regresa a su inicio.
  await page.goto("/elige-nombre");
  await expect(page).toHaveURL(/\/hoy$/);
  await page.reload();
  await expect(page.getByText(residente).first()).toBeVisible(); // Hoy en el piso, con su nombre
});

test("token inexistente y token revocado dan el mismo error genérico", async ({ page }) => {
  const { servicioId, residente } = await sembrarServicio();
  const revocado = await crearEnlacePersona(servicioId, residente);
  await crearEnlacePersona(servicioId, residente); // regenerar revoca el anterior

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

test("sin acceso: el jefe que cerró sesión llega a la entrada con cuenta", async ({ page }) => {
  await page.goto("/sin-acceso");
  await page.getByRole("link", { name: "Jefatura" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await expect(page.getByLabel("Correo")).toBeVisible();
});

test("revocar la sesión desde la base deja fuera en la siguiente navegación", async ({ page }) => {
  const { servicioId, medico } = await sembrarServicio();
  await page.goto(`/e/${await crearEnlacePersona(servicioId, medico)}`);
  await expect(page.getByText(medico).first()).toBeVisible(); // Hoy en el piso, con su nombre

  const [sesion] = await sesionesDe(servicioId);
  await revocarSesion(sesion.id);

  await page.goto("/inicio");
  await expect(page).toHaveURL(/\/sin-acceso$/);
  await expect(page.getByText(SIN_ACCESO)).toBeVisible();
  await page.goto("/elige-nombre");
  await expect(page).toHaveURL(/\/sin-acceso$/);
});

test("volver a abrir el enlace en el mismo dispositivo reemplaza la sesión", async ({ page }) => {
  const { servicioId, residente } = await sembrarServicio();
  const token = await crearEnlacePersona(servicioId, residente);
  await page.goto(`/e/${token}`);
  await expect(page.getByText(residente).first()).toBeVisible(); // Hoy en el piso, con su nombre

  await page.goto(`/e/${token}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await expect(page.getByText(residente).first()).toBeVisible(); // Hoy en el piso, con su nombre

  const sesiones = await sesionesDe(servicioId);
  expect(sesiones).toHaveLength(2);
  expect(sesiones[0].revocada_en).not.toBeNull();
  expect(sesiones[1].revocada_en).toBeNull();
  expect(sesiones[1].personal_declarado_id).toBe(sesiones[0].personal_declarado_id);
});

test("una precarga tardía con la sesión anterior no pisa la sesión nueva al reabrir el enlace", async ({
  page,
  context,
}) => {
  // Reproduce la carrera de forma determinista: una precarga de "Hoy en el piso" sale con la
  // sesión A, el enlace se reabre (sesión B, A queda cerrada) y la respuesta de la precarga
  // llega DESPUÉS. Antes del arreglo esa respuesta borraba las cookies y la siguiente página caía
  // en /sin-acceso.
  const { servicioId, residente } = await sembrarServicio();
  const token = await crearEnlacePersona(servicioId, residente);
  await page.goto(`/e/${token}`);
  await expect(page).toHaveURL(/\/hoy$/);
  const cookiesA = (await context.cookies())
    .filter((c) => /^sb-.+-auth-token/.test(c.name))
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
  expect(cookiesA).not.toBe("");

  // La precarga "en vuelo": se retiene hasta que el enlace ya se reabrió.
  let soltar!: () => void;
  const retenida = new Promise<void>((r) => (soltar = r));
  await page.route("**/censo?precarga-tardia=1", async (route) => {
    await retenida;
    // Sale al servidor con las cookies que llevaba al salir (sesión A), como la precarga real.
    const respuesta = await route.fetch({
      headers: { ...route.request().headers(), cookie: cookiesA },
    });
    await route.fulfill({ response: respuesta });
  });
  const precarga = page.evaluate(() =>
    fetch("/censo?precarga-tardia=1", {
      headers: { RSC: "1", "Next-Router-Prefetch": "1" },
      redirect: "manual",
    }).then((r) => r.status),
  );

  // Reabre el enlace en el mismo navegador (fetch del documento vivo: así la precarga retenida
  // sigue perteneciendo a una página abierta y su respuesta se aplica).
  await page.evaluate((t) => fetch(`/e/${t}`, { redirect: "manual" }).then((r) => r.status), token);
  await expect.poll(async () => (await sesionesDe(servicioId)).length).toBe(2);
  soltar();
  await precarga;

  await page.goto("/hoy");
  await expect(page).toHaveURL(/\/hoy$/);
  await expect(page.getByText(residente).first()).toBeVisible();
  const sesiones = await sesionesDe(servicioId);
  expect(sesiones[0].revocada_en).not.toBeNull();
  expect(sesiones[1].revocada_en).toBeNull();
});

test("regenerar el enlace de una persona saca solo sus dispositivos", async ({ page, browser }) => {
  const { servicioId, residente, medico } = await sembrarServicio();
  await page.goto(`/e/${await crearEnlacePersona(servicioId, residente)}`);
  await expect(page.getByText(residente).first()).toBeVisible(); // Hoy en el piso, con su nombre

  const otro = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
  const celular = await otro.newPage();
  await celular.goto(`/e/${await crearEnlacePersona(servicioId, medico)}`);
  await expect(celular.getByText(medico).first()).toBeVisible(); // Hoy en el piso, con su nombre

  const nuevo = await crearEnlacePersona(servicioId, residente);
  await page.goto("/inicio");
  await expect(page).toHaveURL(/\/sin-acceso$/);
  await celular.goto("/inicio");
  await expect(celular.getByText(medico).first()).toBeVisible(); // Hoy en el piso, con su nombre

  // Con el enlace nuevo vuelve a entrar.
  await page.goto(`/e/${nuevo}`);
  await expect(page.getByText(residente).first()).toBeVisible(); // Hoy en el piso, con su nombre
  await otro.close();
});

for (const ambito of ["personal", "quirofano", "kiosko", "pantalla"] as const) {
  test(`un enlace sin persona (${ambito}) no abre: lleva a la entrada sin acceso`, async ({
    page,
  }) => {
    const { servicioId, residente } = await sembrarServicio();
    await page.goto(`/e/${enlaceSinPersona(servicioId, ambito)}`);
    await expect(page).toHaveURL(/\/sin-acceso$/);
    await expect(page.getByText(SIN_ACCESO)).toBeVisible();
    await expect(page.getByText(residente)).toHaveCount(0);
    expect(await sesionesDe(servicioId)).toHaveLength(0);
    for (const ruta of ["/inicio", "/elige-nombre", "/dispositivo", "/hoy"]) {
      await page.goto(ruta);
      await expect(page).toHaveURL(/\/(sin-acceso|entrar)(\?|$)/);
      await expect(page.getByText(residente)).toHaveCount(0);
    }
  });
}

test("un dispositivo personal no se queda en el marcador de kiosko", async ({ page }) => {
  const { servicioId, residente } = await sembrarServicio();
  await page.goto(`/e/${await crearEnlacePersona(servicioId, residente)}`);
  await page.goto("/dispositivo");
  await expect(page).toHaveURL(/\/hoy$/);
});

test("la sesión sobrevive a que el token venza (refresco real)", async ({ page, context }) => {
  // supabase/config.toml: jwt_expiry = 120 en local. Se deja el dispositivo quieto hasta
  // pasar el vencimiento real y luego se navega: el proxy debe refrescar con el refresh token.
  test.setTimeout(200_000);
  const { servicioId, residente } = await sembrarServicio();
  await page.goto(`/e/${await crearEnlacePersona(servicioId, residente)}`);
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
});

test("sin sesión, las páginas personales no revelan nada", async ({ page }) => {
  for (const ruta of ["/inicio", "/elige-nombre", "/hoy", "/censo"]) {
    await page.goto(ruta);
    await expect(page).toHaveURL(/\/sin-acceso$/);
    await expect(page.getByText(SIN_ACCESO)).toBeVisible();
  }
});

test("el enlace solo se canjea cuando una persona lo abre", async ({ page, request }) => {
  const { servicioId, residente } = await sembrarServicio();
  const ruta = `/e/${await crearEnlacePersona(servicioId, residente)}`;
  const robot = await request.get(ruta, {
    maxRedirects: 0,
    headers: { "user-agent": "UnBot/1.0" },
  });
  expect(robot.status()).toBe(200);
  expect(robot.headers()["set-cookie"]).toBeUndefined();
  expect((await request.head(ruta, { maxRedirects: 0 })).status()).toBe(200);
  expect(await sesionesDe(servicioId)).toHaveLength(0);

  await page.goto(ruta);
  await expect(page).toHaveURL(/\/hoy$/);
  expect(await sesionesDe(servicioId)).toHaveLength(1);
});

test("el freno de intentos corta incluso con un token válido", async ({ request }) => {
  const { servicioId, residente } = await sembrarServicio();
  const valido = await crearEnlacePersona(servicioId, residente);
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
  expect(otra.headers()["location"]).toMatch(/\/hoy$/); // el personal entra directo a Hoy en el piso
});
