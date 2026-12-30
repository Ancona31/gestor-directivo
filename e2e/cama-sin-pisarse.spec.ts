import { expect, test, type Locator, type Page } from "@playwright/test";
import { tarjetaVista } from "./apoyo/avisos";
import {
  PIN_DE_PRUEBA,
  dispositivoDe,
  envejecerSesion,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sesionesDe,
} from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { camasDelCatalogo, estancia, pacienteEn } from "./apoyo/salidas";

/**
 * Dos personas y la cama de un paciente, con la protección de guardados encendida o apagada (1419): la que llega después ve
 * qué hay, quién lo puso y elige. Una persona sola no ve nada nuevo ni da un toque más. «Deshacer» regresa solo lo suyo. La otra
 * persona guarda desde su equipo, sin pantalla.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const resultado = (page: Page) => page.locator("[data-prueba=resultado-salida]:visible");
const deshacer = (page: Page) => page.getByRole("button", { name: "Deshacer", exact: true });
const tarjeta = (page: Page, titulo: string) => page.getByRole("dialog", { name: titulo });
const renglon = (t: Locator, cual: "ahora" | "tuyo") =>
  t.locator(`[data-choque-renglon="${cual}"]`);

const CAPTURAS = process.env.CAPTURAS_CAMA;
async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

/** Lo que se sale de la pantalla o de su botón. */
const salidos = (t: Locator) =>
  t.evaluate((raiz) =>
    [...raiz.querySelectorAll<HTMLElement>("button, dd, dt, h2")]
      .filter((x) => {
        const r = x.getBoundingClientRect();
        return (
          r.width > 0 && (r.left < 0 || r.right > innerWidth || x.scrollWidth > x.clientWidth + 1)
        );
      })
      .map((x) => x.textContent?.trim())
      .filter(Boolean),
  );

async function conProteccion(camas: string[], encendida = true) {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, camas);
  psql(`select app.proteger_guardados('${s.servicioId}', 'piso', ${encendida})`);
  const c = await dispositivoDe(s.servicioId, s.medicos[1].nombre);
  const otra = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await c.schema("app").rpc(fn as never, args as never);
    if (error) throw new Error(`${fn}: ${error.message}`);
  };
  return { s, otra };
}

async function abrirCama(page: Page, estanciaId: string) {
  await page.goto(`/censo/${estanciaId}/cama`);
  await expect(pregunta(page)).toHaveText("¿A qué cama?", { timeout: 20_000 });
}

for (const ancho of [320, 1280]) {
  const viewport = { width: ancho, height: ancho < 1024 ? 640 : 900 };

  test(`dos personas, ${ancho} px: dice qué cama hay y quién; se deja o se pone`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const { s, otra } = await conProteccion(["101", "102", "103", "104"]);
    const nombre = `Paciente Prueba Cama ${s.sufijo}`;
    const { estanciaId } = await pacienteEn(s, { nombre, cama: "101" });
    await entrarComoResidente(page, s);
    await abrirCama(page, estanciaId);
    await otra("fn_cambiar_cama", { p_estancia: estanciaId, p_cama: "102" });
    await opcion(page, "103").click();
    const t = tarjeta(page, "Ya lo cambiaron de cama");
    await expect(renglon(t, "ahora")).toContainText("102", { timeout: 20_000 });
    await expect(renglon(t, "ahora")).toContainText(/Dos · \d\d:\d\d/);
    await expect(renglon(t, "tuyo")).toContainText("103");
    await expect(renglon(t, "tuyo")).toContainText("Al abrir decía 101");
    await expect(t).toContainText(nombre);
    await page.waitForTimeout(500);
    expect(await salidos(t)).toEqual([]);
    await foto(page, `elegir-${ancho}`);
    expect(await estancia(estanciaId)).toMatchObject({ cama: "102" });

    // La X no guarda; volver a tocar vuelve a preguntar.
    await tarjetaVista(page);
    await t.getByRole("button", { name: /^Cerrar/ }).click();
    await expect(t).toHaveCount(0);
    await opcion(page, "103").click();
    await tarjetaVista(page);
    await t.getByRole("button", { name: "Poner la 103" }).click();
    await expect(resultado(page)).toHaveText("Cama 103", { timeout: 20_000 });
    expect(await estancia(estanciaId)).toMatchObject({ cama: "103" });

    // «Deshacer» regresa lo que reemplazó: la 102 que había puesto la otra persona.
    await deshacer(page).click();
    await expect(resultado(page)).toHaveText("Sigue en la cama 102");
    expect(await estancia(estanciaId)).toMatchObject({ cama: "102" });

    // «Dejar»: gana la que está y se sale.
    await abrirCama(page, estanciaId);
    await otra("fn_cambiar_cama", { p_estancia: estanciaId, p_cama: "104" });
    await opcion(page, "101").click();
    await tarjetaVista(page);
    await t.getByRole("button", { name: "Dejar la 104" }).click();
    await page.waitForURL(/\/censo(\?|$)/);
    expect(await estancia(estanciaId)).toMatchObject({ cama: "104" });
  });

  for (const encendida of [false, true])
    test(`301 → 377 → 355, ${ancho} px, protección ${encendida ? "encendida" : "apagada"}: no se guarda sin avisar`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const { s, otra } = await conProteccion(["301", "355", "377"], encendida);
      const { estanciaId } = await pacienteEn(s, {
        nombre: `Paciente Prueba Pasos ${s.sufijo}`,
        cama: "301",
      });
      await entrarComoResidente(page, s);
      await abrirCama(page, estanciaId);
      await otra("fn_cambiar_cama", { p_estancia: estanciaId, p_cama: "377" });
      await opcion(page, "355").click();
      const t = tarjeta(page, "Ya lo cambiaron de cama");
      await expect(renglon(t, "ahora")).toContainText("377", { timeout: 20_000 });
      await expect(renglon(t, "ahora")).toContainText(/Dos · \d\d:\d\d/);
      expect(await estancia(estanciaId)).toMatchObject({ cama: "377" });
      await tarjetaVista(page);
      await t.getByRole("button", { name: "Poner la 355" }).click();
      await expect(resultado(page)).toHaveText("Cama 355", { timeout: 20_000 });
      expect(await estancia(estanciaId)).toMatchObject({ cama: "355" });
    });

  test(`«Deshacer», ${ancho} px: si ya la cambió otra persona, no toca nada y lo enseña`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const { s, otra } = await conProteccion(["201", "202", "203"]);
    // También apagada.
    if (ancho === 320) psql(`select app.proteger_guardados('${s.servicioId}', 'piso', false)`);
    const { estanciaId } = await pacienteEn(s, {
      nombre: `Paciente Prueba Deshace ${s.sufijo}`,
      cama: "201",
    });
    await entrarComoResidente(page, s);
    await abrirCama(page, estanciaId);
    await opcion(page, "202").click();
    await expect(resultado(page)).toHaveText("Cama 202", { timeout: 20_000 });
    // La ficha se abre un instante después de la barra: la tarjeta tiene que quedar encima de ella.
    await otra("fn_cambiar_cama", { p_estancia: estanciaId, p_cama: "203" });
    await deshacer(page).click();
    const t = tarjeta(page, "Ya no se puede deshacer");
    await expect(renglon(t, "ahora")).toContainText("203");
    await expect(renglon(t, "ahora")).toContainText(/Dos · \d\d:\d\d/);
    await expect(renglon(t, "tuyo")).toContainText("202");
    await page.waitForTimeout(500);
    expect(await salidos(t)).toEqual([]);
    await foto(page, `deshacer-${ancho}`);
    await t.getByRole("button", { name: "Entendido" }).click();
    await expect(t).toHaveCount(0);
    await expect(deshacer(page)).toHaveCount(0);
    expect(await estancia(estanciaId)).toMatchObject({ cama: "203" });
  });

  test(`una persona sola, ${ancho} px: los mismos toques y ningún aviso`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const { s } = await conProteccion(["301", "302", "303"]);
    const nombre = `Paciente Prueba Sola ${s.sufijo}`;
    const { estanciaId } = await pacienteEn(s, { nombre, cama: "301" });
    await entrarComoResidente(page, s);
    await abrirCama(page, estanciaId);
    await opcion(page, "302").click();
    await expect(resultado(page)).toHaveText("Cama 302", { timeout: 20_000 });
    await expect(page.getByText(`${nombre} · antes 301`)).toBeVisible();
    // Enseguida otra vez, por dentro de la app y sin esperar a que la pantalla se ponga al día.
    await abrirCama(page, estanciaId);
    await opcion(page, "303").click();
    await expect(resultado(page)).toHaveText("Cama 303", { timeout: 20_000 });
    await deshacer(page).click();
    await expect(resultado(page)).toHaveText("Sigue en la cama 302");
    await abrirCama(page, estanciaId);
    await opcion(page, /^En espera|^Espera/).click();
    await expect(resultado(page)).toHaveText("Espera cama", { timeout: 20_000 });
    await deshacer(page).click();
    await expect(resultado(page)).toHaveText("Sigue en la cama 302");
    await expect(page.locator("[data-prueba=choque-de-guardado]")).toHaveCount(0);
    expect(await estancia(estanciaId)).toMatchObject({ cama: "302" });
  });
}

test("ya está en otro servicio: no ofrece ponerle la de aquí, sino regresarlo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { s, otra } = await conProteccion(["401", "402"]);
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Pasa ${s.sufijo}`,
    cama: "401",
  });
  await entrarComoResidente(page, s);
  await abrirCama(page, estanciaId);
  await otra("fn_pasa_a_otro_servicio", {
    p_estancia: estanciaId,
    p_servicio: "Medicina interna",
    p_motivo: "Neumonía",
    p_conserva: false,
    p_cama: "MI-4",
  });
  await opcion(page, "402").click();
  const t = tarjeta(page, "Ya está con Medicina interna");
  await expect(renglon(t, "ahora")).toContainText("MI-4 · Medicina interna");
  await expect(t.getByRole("button", { name: "Dejar la MI-4" })).toBeVisible();
  await expect(t.getByRole("button", { name: /402/ })).toHaveCount(0);
  await tarjetaVista(page);
  await t.getByRole("button", { name: "Regresarlo a Ortopedia" }).click();
  await expect(page).toHaveURL(new RegExp(`/censo/${estanciaId}/regresa$`));
  expect(await estancia(estanciaId)).toMatchObject({ cama: "MI-4", cama_ajena: true });
});

test("a medias y tras un bloqueo: lo elegido se compara con lo que se veía al abrir", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { s, otra } = await conProteccion(["501", "502"]);
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Borrador ${s.sufijo}`,
    cama: "501",
  });
  await entrarComoResidente(page, s);
  await abrirCama(page, estanciaId);
  await opcion(page, /^Otra/).click();
  await actual(page).getByLabel("Cama", { exact: true }).fill("509");
  await page.waitForTimeout(400);
  const sesiones = await sesionesDe(s.servicioId);
  envejecerSesion(sesiones[sesiones.length - 1].id, 16);
  const ruta = `/censo/${estanciaId}/cama`;
  await page.evaluate(
    (r) => window.location.replace(`/desbloquear?siguiente=${encodeURIComponent(r)}`),
    ruta,
  );
  await expect(page).toHaveURL(/\/desbloquear/);
  await otra("fn_cambiar_cama", { p_estancia: estanciaId, p_cama: "502" });
  await page.getByLabel("Tu PIN").fill(PIN_DE_PRUEBA);
  await expect(page).toHaveURL(new RegExp(`${ruta}$`));
  await expect(actual(page).getByLabel("Cama", { exact: true })).toHaveValue("509");
  await opcion(page, "Guardar").click();
  const t = tarjeta(page, "Ya lo cambiaron de cama");
  await expect(renglon(t, "ahora")).toContainText("502", { timeout: 20_000 });
  await expect(renglon(t, "tuyo")).toContainText("Al abrir decía 501");
  expect(await estancia(estanciaId)).toMatchObject({ cama: "502" });
});

test("«Liberar y usar»: cambian los dos, y «Deshacer» regresa a los dos", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { s, otra } = await conProteccion(["601", "602", "603"]);
  const fuera = `Paciente Prueba Fuera ${s.sufijo}`;
  const f = await pacienteEn(s, { nombre: fuera, cama: "601" });
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Usa ${s.sufijo}`,
    cama: "602",
    quien: s.medicos[1].nombre,
  });
  await otra("fn_sale_de_unidad", {
    p_estancia: f.estanciaId,
    p_destino: "HGZ de prueba 1",
    p_motivo: "estudio",
    p_guarda_cama: true,
  });
  await entrarComoResidente(page, s);
  const usar = async () => {
    await abrirCama(page, estanciaId);
    await actual(page).getByRole("button", { name: "Liberar y usar la cama 601" }).click();
    await actual(page).getByRole("button", { name: "Liberar y usar la 601", exact: true }).click();
  };
  await usar();
  await expect(resultado(page)).toHaveText("Cama 601", { timeout: 20_000 });
  expect(await estancia(estanciaId)).toMatchObject({ cama: "601" });
  expect(await estancia(f.estanciaId)).toMatchObject({ cama: null });
  await deshacer(page).click();
  await expect(resultado(page)).toHaveText(`Sigue en la cama 602; la 601 vuelve a ser de ${fuera}`);
  expect(await estancia(estanciaId)).toMatchObject({ cama: "602" });
  expect(await estancia(f.estanciaId)).toMatchObject({ cama: "601" });

  // A quien la va a usar ya lo movieron: se pregunta en la misma tarjeta y la 601 sigue apartada.
  await abrirCama(page, estanciaId);
  await actual(page).getByRole("button", { name: "Liberar y usar la cama 601" }).click();
  await otra("fn_cambiar_cama", { p_estancia: estanciaId, p_cama: "603" });
  await actual(page).getByRole("button", { name: "Liberar y usar la 601", exact: true }).click();
  const t = tarjeta(page, "Ya lo cambiaron de cama");
  await expect(renglon(t, "ahora")).toContainText("603", { timeout: 20_000 });
  expect(await estancia(f.estanciaId)).toMatchObject({ cama: "601" });
  await tarjetaVista(page);
  await t.getByRole("button", { name: "Poner la 601" }).click();
  await expect(resultado(page)).toHaveText("Cama 601", { timeout: 20_000 });
  expect(await estancia(estanciaId)).toMatchObject({ cama: "601" });
});

test("sale y se libera su cama, si ya está en otra: se elige cuál, y la salida se registra", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const { s, otra } = await conProteccion(["701", "702"]);
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Sale ${s.sufijo}`,
    cama: "701",
  });
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${estanciaId}/fuera`);
  await expect(pregunta(page)).toBeVisible({ timeout: 20_000 });
  // Hasta la última pregunta, la de su cama.
  await contestarSalida(page);
  await expect(actual(page)).toContainText("701");
  await otra("fn_cambiar_cama", { p_estancia: estanciaId, p_cama: "702" });
  await opcion(page, /^Se libera/).click();
  const t = tarjeta(page, "Ya lo cambiaron de cama");
  await expect(renglon(t, "ahora")).toContainText("702", { timeout: 20_000 });
  await page.waitForTimeout(500);
  expect(await salidos(t)).toEqual([]);
  await foto(page, "sale-320");
  await tarjetaVista(page);
  await t.getByRole("button", { name: "Sale y se guarda la 702" }).click();
  await expect(resultado(page)).toHaveText("Fuera de la unidad", { timeout: 20_000 });
  expect(await estancia(estanciaId)).toMatchObject({ cama: "702" });
  expect(
    psql(
      `select count(*) from public.salidas_de_unidad where estancia_id = '${estanciaId}' and cierre is null and cama_liberada is null`,
    ),
  ).toBe("1");
});

/** Destino, motivo y hora: lo primero que ofrece cada pregunta. */
async function contestarSalida(page: Page) {
  for (let i = 0; i < 6; i++) {
    const p = (await pregunta(page).textContent()) ?? "";
    if (/cama/i.test(p)) return;
    if (await actual(page).getByRole("textbox").first().isVisible()) {
      await actual(page).getByRole("textbox").first().fill("HGZ de prueba");
      await page.locator("#f-ok").click();
    } else {
      const ahora = opcion(page, /^Ahora/);
      if (await ahora.isVisible()) await ahora.click();
      else if (await opcion(page, /^Estudio/).isVisible()) await opcion(page, /^Estudio/).click();
      else await opcion(page, /^Otra/).click();
    }
    await expect(pregunta(page)).not.toHaveText(p);
  }
}

test("«Regresó» eligiendo cama, si ya le dieron una: regresa a esa", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { s, otra } = await conProteccion(["801", "802", "803"]);
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Regresa ${s.sufijo}`,
    cama: "801",
  });
  await otra("fn_sale_de_unidad", {
    p_estancia: estanciaId,
    p_destino: "HGZ de prueba 1",
    p_motivo: "estudio",
    p_guarda_cama: false,
    p_cama: "801",
  });
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${estanciaId}/regreso?hora=ahora`);
  await expect(opcion(page, /803/)).toBeVisible({ timeout: 20_000 });
  await otra("fn_cambiar_cama", { p_estancia: estanciaId, p_cama: "802" });
  await opcion(page, /803/).click();
  const t = tarjeta(page, "Ya le dieron cama");
  await expect(renglon(t, "ahora")).toContainText("802", { timeout: 20_000 });
  await tarjetaVista(page);
  await t.getByRole("button", { name: "Regresa a la 802" }).click();
  await expect(resultado(page)).toHaveText("Regresó a la unidad", { timeout: 20_000 });
  expect(await estancia(estanciaId)).toMatchObject({ cama: "802" });
});

test("«Liberar su cama» desde la ficha: pregunta por la que tiene ahora", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { s, otra } = await conProteccion(["901", "902"]);
  const nombre = `Paciente Prueba Libera ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "901" });
  await otra("fn_sale_de_unidad", {
    p_estancia: estanciaId,
    p_destino: "HGZ de prueba 1",
    p_motivo: "estudio",
    p_guarda_cama: true,
  });
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${estanciaId}`);
  const ficha = page
    .getByRole("dialog", { name: nombre, exact: true })
    .locator("[data-tarjeta-fuera]");
  await ficha.getByRole("button", { name: "Liberar su cama" }).click({ timeout: 20_000 });
  await otra("fn_cambiar_cama", { p_estancia: estanciaId, p_cama: "902" });
  // La confirmación sigue hablando de la que se veía, aunque la ficha ya se haya puesto al día.
  await ficha.getByRole("button", { name: "Liberar la 901" }).click();
  const t = tarjeta(page, "Ya lo cambiaron de cama");
  await expect(renglon(t, "ahora")).toContainText("902", { timeout: 20_000 });
  expect(await estancia(estanciaId)).toMatchObject({ cama: "902" });
  await foto(page, "liberar-390");
  await t.getByRole("button", { name: "Liberar la 902" }).click();
  await expect(page.getByText("Cama 902 liberada")).toBeVisible({ timeout: 20_000 });
  expect(await estancia(estanciaId)).toMatchObject({ cama: null });
});

test("dónde espera cama: el lugar pregunta; solo la hora no borra lo de otra persona", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const { s, otra } = await conProteccion(["951"]);
  const nombre = `Paciente Prueba Espera ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre });
  const donde = () =>
    psql(
      `select lugar || ' ' || coalesce(detalle, '-') from public.esperas_de_cama where estancia_id = '${estanciaId}' and hasta is null`,
    );
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${estanciaId}`);
  const ficha = page
    .getByRole("dialog", { name: nombre, exact: true })
    .locator("[data-tarjeta-espera]");
  await ficha.getByRole("button", { name: "Cambiar dónde espera" }).click({ timeout: 20_000 });
  await otra("fn_espera_cama", { p_estancia: estanciaId, p_lugar: "recuperacion" });
  await ficha.getByRole("button", { name: "Pasillo", exact: true }).click();
  await ficha.getByLabel(/^Número de pasillo/).fill("3");
  await ficha.getByRole("button", { name: "Guardar", exact: true }).click();
  const t = tarjeta(page, "Ya cambiaron dónde espera");
  await expect(renglon(t, "ahora")).toContainText("Recuperación", { timeout: 20_000 });
  await expect(renglon(t, "tuyo")).toContainText("Urgencias · Pasillo 3");
  await page.waitForTimeout(500);
  expect(await salidos(t)).toEqual([]);
  await foto(page, "espera-320");
  expect(donde()).toBe("recuperacion -");
  await tarjetaVista(page);
  await t.getByRole("button", { name: "Dejar «Recuperación»" }).click();
  await expect(t).toHaveCount(0);

  await expect(ficha).toHaveAttribute("data-lugar", "recuperacion", { timeout: 20_000 });
  await ficha.getByRole("button", { name: "Cambiar dónde espera" }).click();
  await otra("fn_espera_cama", {
    p_estancia: estanciaId,
    p_lugar: "recuperacion",
    p_detalle: "Cama 4",
  });
  await ficha.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(ficha.getByRole("button", { name: "Cambiar dónde espera" })).toBeVisible();
  expect(donde()).toBe("recuperacion Cama 4");
});

test("«Sale de la unidad», una persona sola: los mismos toques y ningún aviso", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { s } = await conProteccion(["961", "962"]);
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Va ${s.sufijo}`,
    cama: "961",
  });
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${estanciaId}/fuera`);
  await expect(pregunta(page)).toBeVisible({ timeout: 20_000 });
  await contestarSalida(page);
  await opcion(page, /^Se libera/).click();
  await expect(resultado(page)).toHaveText("Fuera de la unidad", { timeout: 20_000 });
  await deshacer(page).click();
  await expect(resultado(page)).toHaveText("Sigue en la unidad");
  expect(await estancia(estanciaId)).toMatchObject({ cama: "961" });
  await expect(page.locator("[data-prueba=choque-de-guardado]")).toHaveCount(0);
});

// ── Estado y grave: la base ya aceptaba la versión y la pantalla no la mandaba (2026-12-26-82) ─────

const causa = (page: Page, n: RegExp) => opcion(page, n).click();

for (const encendida of [false, true]) {
  const modo = encendida ? "encendida" : "apagada";

  test(`alta demorada, protección ${modo}: si otra persona cambió el estado se elige, y «Deshacer» es solo de lo suyo`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: encendida ? 1280 : 320, height: 700 });
    const { s, otra } = await conProteccion(["101"], encendida);
    const { estanciaId } = await pacienteEn(s, {
      nombre: `Paciente Prueba Demora ${s.sufijo}`,
      cama: "101",
      estado: "listo_para_alta",
    });
    await entrarComoResidente(page, s);
    await page.goto(`/censo/${estanciaId}/alta-demorada`);
    await expect(pregunta(page)).toBeVisible({ timeout: 20_000 });
    await otra("fn_actualizacion_diaria", {
      p_estancia: estanciaId,
      p_valor: "empeoro",
      p_nota: "Fiebre",
    });
    await causa(page, /papeleo/i);
    const t = tarjeta(page, "Ya cambió su estado");
    await expect(renglon(t, "ahora")).toContainText("En evolución", { timeout: 20_000 });
    await expect(renglon(t, "ahora")).toContainText(/Dos · \d\d:\d\d/);
    await page.waitForTimeout(500);
    expect(await salidos(t)).toEqual([]);
    await foto(page, `estado-${modo}`);
    expect(await estancia(estanciaId)).toMatchObject({ estado: "en_evolucion" });
    await tarjetaVista(page);
    await t.getByRole("button", { name: "Poner Alta demorada" }).click();
    await expect(resultado(page)).toHaveText("Alta demorada", { timeout: 20_000 });

    await otra("fn_cambiar_estado", {
      p_estancia: estanciaId,
      p_estado: "alta_demorada",
      p_motivo: "Sin ambulancia",
    });
    await deshacer(page).click();
    const no = tarjeta(page, "Ya no se puede deshacer");
    await expect(renglon(no, "ahora")).toContainText("Alta demorada · Sin ambulancia");
    expect(await estancia(estanciaId)).toMatchObject({ estado_motivo: "Sin ambulancia" });
  });

  test(`traslado, protección ${modo}: se registra sin tocar el estado que puso otra persona`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { s, otra } = await conProteccion(["111"], encendida);
    const { estanciaId } = await pacienteEn(s, {
      nombre: `Paciente Prueba Traslado ${s.sufijo}`,
      cama: "111",
      estado: "listo_para_alta",
    });
    await entrarComoResidente(page, s);
    await page.goto(`/censo/${estanciaId}/tercer-nivel`);
    await expect(pregunta(page)).toBeVisible({ timeout: 20_000 });
    await actual(page).locator("input").fill("Hospital Dos");
    await opcion(page, "Continuar").click();
    await opcion(page, /^Hoy/).click();
    await opcion(page, "08:00").click();
    await opcion(page, "Después").click();
    await expect(opcion(page, "Registrar traslado")).toBeVisible();
    await otra("fn_cambiar_estado", {
      p_estancia: estanciaId,
      p_estado: "alta_demorada",
      p_motivo: "Papeleo",
    });
    await page.locator("#f-confirm").click();
    const t = tarjeta(page, "Ya cambió su estado");
    await expect(renglon(t, "ahora")).toContainText("Alta demorada · Papeleo", { timeout: 20_000 });
    expect(await estancia(estanciaId)).toMatchObject({ envio_tercer_nivel: false });
    await tarjetaVista(page);
    await t.getByRole("button", { name: "Registrar sin tocar su estado" }).click();
    await expect(resultado(page)).toHaveText("Traslado a otra unidad", { timeout: 20_000 });
    expect(await estancia(estanciaId)).toMatchObject({
      estado: "alta_demorada",
      estado_motivo: "Papeleo",
      envio_tercer_nivel: true,
    });
  });
}

for (const encendida of [false, true])
  test(`salida del operado, protección ${encendida ? "encendida" : "apagada"}: grave no cambia el motivo que puso otra persona`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: encendida ? 320 : 1280, height: 700 });
    const { s, otra } = await conProteccion(["121"], encendida);
    const { estanciaId } = await pacienteEn(s, {
      nombre: `Paciente Prueba Operado ${s.sufijo}`,
      cama: "121",
      operado: { sangradoMl: 80 },
    });
    await entrarComoResidente(page, s);
    await page.goto(`/censo/${estanciaId}/salida`);
    await expect(pregunta(page)).toHaveText("¿Cómo sale?", { timeout: 20_000 });
    await otra("fn_marcar_grave", {
      p_estancia: estanciaId,
      p_grave: true,
      p_motivo: "Choque séptico",
    });
    await opcion(page, /^En evolución/).click();
    for (let i = 0; i < 8; i++) {
      const p = (await pregunta(page).textContent()) ?? "";
      if (p === "Revisa y confirma") break;
      await opcion(page, /^(Se agravó|Sí, marcar grave|Derrame pleural|No)/).click();
      await expect(pregunta(page)).not.toHaveText(p);
    }
    await opcion(page, "Guardar · En evolución").click();
    const t = tarjeta(page, "Ya cambiaron si está grave");
    await expect(renglon(t, "ahora")).toContainText("Grave: Choque séptico", { timeout: 20_000 });
    expect(
      psql(`select count(*) from public.salidas_operado where estancia_id = '${estanciaId}'`),
    ).toBe("0");
    await tarjetaVista(page);
    await t.getByRole("button", { name: "Dejar lo que ya dice" }).click();
    await expect(resultado(page)).toHaveText("En evolución", { timeout: 20_000 });
    expect(await estancia(estanciaId)).toMatchObject({ grave_motivo: "Choque séptico" });
    expect(
      psql(`select count(*) from public.salidas_operado where estancia_id = '${estanciaId}'`),
    ).toBe("1");
  });

test("«Deshacer» antes de que se abra la ficha: la tarjeta queda encima de la ficha, no debajo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { s, otra } = await conProteccion(["131", "132", "133"]);
  const nombre = `Paciente Prueba Rapida ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "131" });
  await entrarComoResidente(page, s);
  await abrirCama(page, estanciaId);
  // La ficha tarda en llegar: la barra y su tarjeta salen antes que ella.
  await page.route("**/censo?**", async (r) => {
    if (r.request().headers()["rsc"]) await new Promise((listo) => setTimeout(listo, 3_000));
    await r.continue();
  });
  await opcion(page, "132").click();
  await expect(resultado(page)).toHaveText("Cama 132", { timeout: 20_000 });
  await otra("fn_cambiar_cama", { p_estancia: estanciaId, p_cama: "133" });
  await deshacer(page).click();
  const t = tarjeta(page, "Ya no se puede deshacer");
  await expect(renglon(t, "ahora")).toContainText("133");
  const ficha = page.getByRole("dialog", { name: nombre, exact: true });
  await expect(ficha).toBeVisible({ timeout: 20_000 });
  await t.getByRole("button", { name: "Entendido" }).click();
  await expect(t).toHaveCount(0);
  await expect(ficha).toBeVisible();
});
