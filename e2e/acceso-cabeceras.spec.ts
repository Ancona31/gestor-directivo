import { expect, test } from "@playwright/test";
import { abrirHospital, crearCodigo, equipoNuevo, sembrarHospital } from "./apoyo/entrada";
import {
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  sembrarServicio,
} from "./apoyo/supabase";

// Cierre de Acceso (parte N del plan técnico): las pantallas de acceso salen sin caché compartida
// y sin Referer, y el código de la hoja nunca queda en la dirección a la que se llega. Datos
// ficticios.
test.skip(!haySupabase, motivoSinSupabase);

function sinRastro(cabeceras: Record<string, string>, donde: string) {
  expect(cabeceras["cache-control"] ?? "", donde).toContain("no-store");
  expect(cabeceras["cache-control"] ?? "", donde).not.toContain("public");
  expect(cabeceras["referrer-policy"], donde).toBe("no-referrer");
}

test("dirección del hospital, entrada, jefatura y pantallas de acceso: sin caché compartida ni Referer", async ({
  playwright,
}) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const codigo = crearCodigo(await idDe(s.servicioId, s.residente), "alta");
  const peticion = await playwright.request.newContext({
    baseURL: test.info().project.use.baseURL,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });

  // El QR de la hoja: /h/<hospital>?c=<código> → /entrada, sin el código en la dirección.
  const h = await peticion.get(`/h/${hospital}?c=${codigo}`, { maxRedirects: 0 });
  expect(h.status()).toBe(303);
  sinRastro(h.headers(), "/h");
  expect(h.headers().location).toMatch(/\/entrada$/);
  expect(h.headers().location).not.toContain(codigo);

  for (const ruta of ["/entrada", "/entrada?paso=codigo", "/entrar", "/sin-acceso"]) {
    const r = await peticion.get(ruta, { maxRedirects: 0 });
    expect(r.status(), ruta).toBeLessThan(400);
    sinRastro(r.headers(), ruta);
  }
  // Sin sesión, las de dentro redirigen; la redirección tampoco se guarda.
  for (const ruta of [
    "/bienvenida",
    "/mi-acceso",
    "/desbloquear",
    "/colegiada",
    "/jefatura/accesos",
  ]) {
    const r = await peticion.get(ruta, { maxRedirects: 0 });
    sinRastro(r.headers(), ruta);
  }
  await peticion.dispose();
});

test("con el navegador: el código de la hoja no queda en la dirección ni en el almacenamiento", async ({
  browser,
}) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const codigo = crearCodigo(await idDe(s.servicioId, s.residente), "alta");
  const { contexto, page } = await equipoNuevo(browser);
  const respuestas: string[] = [];
  page.on("response", (r) => respuestas.push(r.url()));
  await abrirHospital(page, hospital, codigo);
  await expect(page.getByRole("heading", { name: /^Hola, / })).toBeVisible();
  expect(page.url()).not.toContain(codigo);
  // Solo la petición del QR lleva el código; ninguna otra (ni las de la página de /entrada).
  expect(respuestas.filter((u) => u.includes(codigo))).toEqual([
    expect.stringMatching(new RegExp(`/h/${hospital}\\?c=${codigo}$`)),
  ]);
  expect(
    await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage })),
  ).not.toContain(codigo);
  const galletas = await contexto.cookies();
  // Solo la cookie httpOnly de 10 minutos del QR (gd_codigo) lo guarda, y es httpOnly.
  for (const g of galletas.filter((c) => c.value.includes(codigo)))
    expect(g.httpOnly, g.name).toBe(true);
  await contexto.close();
});
