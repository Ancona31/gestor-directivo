import { expect, test, type Page } from "@playwright/test";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { camasDelCatalogo, estancia, pacienteEn } from "./apoyo/salidas";

/**
 * Dos personas con el mismo paciente (1358): la que llega después con la pantalla de antes no pisa nada y se le dice quién,
 * cuándo y qué quedó. La otra persona guarda desde su equipo, sin pantalla. La protección de guardados queda apagada, como
 * nace: estas reglas valen siempre.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const resultado = (page: Page) => page.locator("[data-prueba=resultado-salida]:visible");

async function otraPersona(s: ServicioCenso) {
  const c = await dispositivoDe(s.servicioId, s.medicos[1].nombre);
  return async (fn: string, args: Record<string, unknown>) => {
    const { error } = await c.schema("app").rpc(fn as never, args as never);
    if (error) throw new Error(`${fn}: ${error.message}`);
  };
}

test("ya pasó a otro servicio: la pantalla de antes no le pone una cama de aquí y se pone al día", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["101", "102"]);
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Pasa ${s.sufijo}`,
    cama: "101",
  });
  const otra = await otraPersona(s);
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${estanciaId}/cama`);
  await expect(pregunta(page)).toHaveText("¿A qué cama?", { timeout: 20_000 });
  await otra("fn_pasa_a_otro_servicio", {
    p_estancia: estanciaId,
    p_servicio: "Medicina interna",
    p_motivo: "Neumonía",
    p_conserva: false,
    p_cama: "MI-4",
  });
  await opcion(page, "102").click();
  const aviso = page.getByText(/No se cambió la cama: el paciente está con Medicina interna/);
  await expect(aviso).toContainText("en la cama MI-4");
  await expect(aviso).toContainText(s.medicos[1].nombre);
  await expect(aviso).toContainText("usa «Regresa a Ortopedia»");
  await expect(resultado(page)).toHaveCount(0);
  await expect(pregunta(page)).toHaveText("¿En qué cama del otro servicio está?");
  expect(await estancia(estanciaId)).toMatchObject({ cama: "MI-4", cama_ajena: true });

  // Una persona sola sí le cambia la cama de allá, sin avisos.
  await opcion(page, /^Escribir la cama/).click();
  await actual(page).getByLabel("Cama", { exact: true }).fill("MI-7");
  await opcion(page, "Guardar").click();
  await expect(resultado(page)).toHaveText("Cama MI-7");
});

test("otra persona ya lo egresó: no dice «Egresado», dice quién, cuándo y qué quedó", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Egresa ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, {
    nombre,
    cama: "201",
    estado: "listo_para_alta",
  });
  const otra = await otraPersona(s);
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page
    .getByRole("dialog", { name: nombre, exact: true })
    .getByRole("link", { name: /^Egresar/ })
    .first()
    .click({ timeout: 20_000 });
  await expect(pregunta(page)).toHaveText("¿Cómo se va?", { timeout: 20_000 });
  await otra("fn_egresar_censo", {
    p_estancia: estanciaId,
    p_tipo: "traslado",
    p_medio: "ambulancia",
    p_destino: "Hospital Dos",
    p_pendientes: "no_aplican",
  });
  await opcion(page, /^Por sus medios/).click();
  const aviso = page.getByText(/^Ya estaba egresado: traslado a otra unidad \(Hospital Dos\)/);
  await expect(aviso).toContainText(new RegExp(`${s.medicos[1].nombre} a las \\d\\d:\\d\\d`));
  await expect(aviso).toContainText("Lo que pusiste no se guardó.");
  await expect(resultado(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Deshacer", exact: true })).toHaveCount(0);
  expect(await estancia(estanciaId)).toMatchObject({
    egreso_tipo: "traslado",
    egreso_destino: "Hospital Dos",
  });
  // El aviso no se va solo; al salir, el censo ya está al día.
  await page.waitForTimeout(3_000);
  await expect(aviso).toBeVisible();
  await page
    .getByRole("button", { name: /^Cerrar/ })
    .first()
    .click();
  await page.waitForURL(/\/censo(\?|$)/);
  await expect(page.getByText(nombre).locator("visible=true")).toHaveCount(0, { timeout: 20_000 });
});

test("«Deshacer» deshace su egreso; si ya hay otro, no lo toca y lo dice", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Deshace ${s.sufijo}`,
    cama: "201",
    estado: "listo_para_alta",
  });
  const otra = await otraPersona(s);
  await entrarComoResidente(page, s);
  const egresar = async () => {
    await page.goto(`/censo/${estanciaId}/egreso`);
    await expect(pregunta(page)).toHaveText("¿Cómo se va?", { timeout: 20_000 });
    await opcion(page, /^Por sus medios/).click();
    await expect(resultado(page)).toHaveText("Egresado · Alta");
  };
  const deshacer = page.getByRole("button", { name: "Deshacer", exact: true });
  await egresar();
  await deshacer.click();
  await expect(resultado(page)).toHaveText("Sigue en el censo");
  expect(await estancia(estanciaId)).toMatchObject({ egreso_en: null });

  await egresar();
  // Regresó al censo por otro lado y otra persona lo egresó de nuevo.
  psql(
    `update public.estancias set egreso_en = null, egreso_tipo = null where id = '${estanciaId}'`,
  );
  await otra("fn_egresar_censo", {
    p_estancia: estanciaId,
    p_tipo: "alta_voluntaria",
    p_medio: "propios_medios",
    p_pendientes: "no_aplican",
  });
  await deshacer.click();
  await expect(page.getByRole("alert").filter({ hasText: "No se deshizo" })).toContainText(
    /Ahora hay otro egreso, que no se tocó: alta voluntaria.*Dr\. Prueba Dos/,
  );
  expect(await estancia(estanciaId)).toMatchObject({ egreso_tipo: "alta_voluntaria" });
});

test("«Liberar la 301» no libera la 302: dice en cuál está y la ficha se pone al día", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["301", "302"]);
  const nombre = `Paciente Prueba Libera ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "301" });
  const otra = await otraPersona(s);
  await otra("fn_sale_de_unidad", {
    p_estancia: estanciaId,
    p_destino: "HGZ de prueba 1",
    p_motivo: "estudio",
    p_guarda_cama: true,
  });
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${estanciaId}`);
  const tarjeta = page
    .getByRole("dialog", { name: nombre, exact: true })
    .locator("[data-tarjeta-fuera]");
  await tarjeta.getByRole("button", { name: "Liberar su cama" }).click({ timeout: 20_000 });
  // El en vivo pondría la ficha al día antes del toque: el cambio llega mientras se toca.
  await page.route("**/*", async (ruta) => {
    if (ruta.request().headers()["next-action"])
      await otra("fn_cambiar_cama", { p_estancia: estanciaId, p_cama: "302" }).catch(() => null);
    await ruta.continue();
  });
  await tarjeta.getByRole("button", { name: "Liberar la 301" }).click();
  await expect(
    page.getByText(/No se liberó ninguna cama: el paciente ya está en la 302/).first(),
  ).toBeVisible();
  await page.unroute("**/*");
  expect(await estancia(estanciaId)).toMatchObject({ cama: "302" });
  await expect(tarjeta.locator("[data-cama-fuera]")).toHaveText(" · cama 302 apartada", {
    timeout: 20_000,
  });
});

test("dos pacientes que ya estaban en la misma cama: se ven los dos y se corrige cambiando a uno", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["401", "402", "403"]);
  const uno = `Paciente Prueba Uno ${s.sufijo}`;
  const dos = `Paciente Prueba Otro ${s.sufijo}`;
  const a = await pacienteEn(s, { nombre: uno, cama: "401" });
  const b = await pacienteEn(s, { nombre: dos, cama: "402", quien: s.medicos[0].nombre });
  const otra = await otraPersona(s);
  await otra("fn_pasa_a_otro_servicio", {
    p_estancia: b.estanciaId,
    p_servicio: "Medicina interna",
    p_motivo: "Neumonía",
    p_conserva: false,
    p_cama: "MI-4",
  });
  // Como quedaba antes de 1358, y lo que apunta la migración.
  psql(`update public.estancias set cama = '401' where id = '${b.estanciaId}'`);
  psql("select app.apuntar_camas_por_aclarar()");
  await entrarComoResidente(page, s);
  const marcas = page.locator("[data-comparte-cama]:visible");
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1280, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/censo");
    await expect(marcas).toHaveCount(2, { timeout: 20_000 });
    await expect(marcas.filter({ hasText: `Comparte la 401 con ${dos}` })).toHaveCount(1);
    await expect(marcas.filter({ hasText: `Comparte la 401 con ${uno}` })).toHaveCount(1);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/censo/${a.estanciaId}/cama`);
  await expect(actual(page).getByText(`la comparte con ${dos}`)).toBeVisible({ timeout: 20_000 });
  await opcion(page, "403").click();
  await expect(resultado(page)).toHaveText("Cama 403");
  expect(await estancia(a.estanciaId)).toMatchObject({ cama: "403" });
  await page.goto("/censo");
  await expect(page.getByText(uno).locator("visible=true").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(marcas).toHaveCount(0);
  // Sigue ocupada por el otro: no se ofrece ni entra nadie más.
  expect(psql(`select app.camas_libres('${s.servicioId}') ? '401'`)).toBe("f");
});
