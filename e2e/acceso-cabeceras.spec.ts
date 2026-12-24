import { expect, test } from "@playwright/test";
import { abrirHospital, crearCodigo, equipoNuevo, sembrarHospital } from "./apoyo/entrada";
import {
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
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

  // La dirección del hospital → /entrada. Una consulta vieja (?c=, antes de 0816) ya no se lee:
  // ni viaja a /entrada ni deja cookie con el código.
  const h = await peticion.get(`/h/${hospital}?c=${codigo}`, { maxRedirects: 0 });
  expect(h.status()).toBe(303);
  sinRastro(h.headers(), "/h");
  expect(h.headers().location).toMatch(/\/entrada$/);
  expect(h.headers().location).not.toContain(codigo);
  expect(h.headers()["set-cookie"] ?? "").not.toContain(codigo);
  expect(h.headers()["set-cookie"] ?? "").not.toContain("gd_codigo");

  // El enlace de invitación del servicio → /registro, recordado en una cookie httpOnly.
  const invitacion = psql(`select codigo from privado.invitaciones_registro
                            where servicio_id = '${s.servicioId}' and revocado_en is null`);
  expect(invitacion).toMatch(/^[a-z0-9]{4}(-[a-z0-9]{4}){2}$/);
  const r = await peticion.get(`/r/${invitacion}`, { maxRedirects: 0 });
  expect(r.status()).toBe(303);
  sinRastro(r.headers(), "/r");
  expect(r.headers().location).toMatch(/\/registro$/);
  const recordada = r
    .headersArray()
    .filter((c) => c.name.toLowerCase() === "set-cookie" && c.value.startsWith("gd_registro="));
  expect(recordada).toHaveLength(1);
  expect(recordada[0].value).toMatch(/;\s*httponly/i);
  const registro = await peticion.get("/registro", { maxRedirects: 0 });
  expect(registro.status()).toBe(200);
  sinRastro(registro.headers(), "/registro");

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
    "/configuracion/personas",
  ]) {
    const r = await peticion.get(ruta, { maxRedirects: 0 });
    sinRastro(r.headers(), ruta);
  }
  await peticion.dispose();
});

test("con el navegador: el código del QR viaja en el fragmento y no queda en ningún lado", async ({
  browser,
}) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const persona = await idDe(s.servicioId, s.residente);
  const codigo = crearCodigo(persona, "alta");
  const { contexto, page } = await equipoNuevo(browser);
  const peticiones: { url: string; referer: string }[] = [];
  page.on("request", (r) => peticiones.push({ url: r.url(), referer: r.headers().referer ?? "" }));
  await abrirHospital(page, hospital, { persona, codigo });
  await expect(page.getByRole("heading", { name: /^Hola, / })).toBeVisible();
  // La página borró el fragmento de la barra (history.replaceState).
  expect(page.url()).not.toContain(codigo);
  expect(page.url()).not.toContain("#");
  // El fragmento nunca sale del navegador: ninguna petición (ni su Referer) lleva el código.
  expect(peticiones.length).toBeGreaterThan(0);
  for (const p of peticiones) {
    expect(p.url, "petición").not.toContain(codigo);
    expect(p.referer, "Referer").not.toContain(codigo);
  }
  expect(
    await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage })),
  ).not.toContain(codigo);
  // Ninguna cookie lo guarda (ya no existe gd_codigo).
  const galletas = await contexto.cookies();
  expect(galletas.filter((c) => c.value.includes(codigo) || c.name === "gd_codigo")).toEqual([]);
  await contexto.close();
});
