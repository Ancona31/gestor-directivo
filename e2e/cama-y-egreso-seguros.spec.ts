import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  ponerZonaFija,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { camasDelCatalogo, estancia, pacienteEn } from "./apoyo/salidas";

/**
 * Dos personas con el mismo paciente (1359): la que llega después con la pantalla de antes no pisa nada y se le dice quién,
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
  // Como quedaba antes de 1359, y lo que apunta la migración.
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

// ── «Deshacer» desde «Egresos de hoy» ──────────────────────────────────────────

/** Textos y botones que se enciman o se salen de su caja. */
const encimados = (r: Locator) =>
  r.evaluate((raiz) => {
    const cajas: { que: string; r: DOMRect }[] = [];
    const caminante = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
    for (let n = caminante.nextNode(); n; n = caminante.nextNode()) {
      const texto = n.textContent?.trim();
      const padre = n.parentElement;
      if (!texto || !padre || padre.closest(".sr-only, button")) continue;
      const rango = document.createRange();
      rango.selectNodeContents(n);
      // Lo que recorta su propia caja («…») no se pinta fuera de ella.
      const tope = padre.getBoundingClientRect();
      for (const c of rango.getClientRects()) {
        const x = Math.max(c.left, tope.left);
        const y = Math.max(c.top, tope.top);
        const ancho = Math.min(c.right, tope.right) - x;
        const alto = Math.min(c.bottom, tope.bottom) - y;
        if (ancho > 1 && alto > 1) cajas.push({ que: texto, r: new DOMRect(x, y, ancho, alto) });
      }
    }
    for (const b of raiz.querySelectorAll("button"))
      cajas.push({ que: `[${b.textContent?.trim()}]`, r: b.getBoundingClientRect() });
    const fallas: string[] = [];
    for (const [i, a] of cajas.entries()) {
      if (a.r.left < 0 || a.r.right > innerWidth) fallas.push(`fuera: ${a.que}`);
      for (const b of cajas.slice(i + 1)) {
        const ancho = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const alto = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (ancho > 1 && alto > 2) fallas.push(`${a.que} × ${b.que}`);
      }
    }
    return fallas;
  });

const CAPTURAS = process.env.CAPTURAS_EGRESOS;
async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

/** Una jefa con su cuenta y dos personas más; `yo` es quien mira. */
async function conQuien(page: Page, quien: "residente" | "jefe") {
  const j = await sembrarJefatura();
  const unidadId = psql(`select unidad_id from public.servicios where id = '${j.servicioId}'`);
  const medicos = await Promise.all(
    j.medicos.map(async (nombre) => ({ nombre, id: await idDe(j.servicioId, nombre) })),
  );
  const s: ServicioCenso = {
    servicioId: j.servicioId,
    unidadId,
    residente: j.residente,
    medicos,
    sufijo: j.jefe.split(" ").at(-1)!,
  };
  // Donde ahora es mediodía: ni la medianoche ni el corte de las 07:00 caen a media prueba.
  const n = 12 - new Date().getUTCHours();
  ponerZonaFija(unidadId, n > 0 ? `Etc/GMT-${n}` : n < 0 ? `Etc/GMT+${-n}` : "Etc/GMT");
  if (quien === "residente") await entrarComoResidente(page, s);
  else {
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill(j.correo);
    await page.getByLabel("Contraseña").fill(j.contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  }
  return {
    s,
    yo: quien === "residente" ? j.residente : j.jefe,
    idYo: await idDe(j.servicioId, quien === "residente" ? j.residente : j.jefe),
  };
}

async function abrirEgresos(page: Page, ancho: number) {
  await page.goto("/censo");
  if (ancho < 1024)
    await page.locator('[data-chips-rapidos]:visible [data-chip="egresos"]').click();
  else
    await page
      .getByRole("radiogroup", { name: "Filtrar pacientes" })
      .filter({ visible: true })
      .locator("label")
      .filter({ hasText: /^Egresos$/ })
      .click();
}
const ALTA = { p_tipo: "alta", p_medio: "propios_medios", p_pendientes: "no_aplican" };
const deshacerA = (page: Page, nombre: string) =>
  page.getByRole("button", { name: `Deshacer el egreso de ${nombre}` });

for (const quien of ["residente", "jefe"] as const)
  for (const ancho of [320, 1280])
    test(`«Egresos de hoy», ${quien}, ${ancho} px: el propio de un toque; el de otra persona, viendo quién y confirmando`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: ancho, height: ancho < 1024 ? 700 : 900 });
      const { s, idYo } = await conQuien(page, quien);
      await camasDelCatalogo(s, ["501", "502", "503"]);
      const mio = `Paciente Prueba Propio ${s.sufijo}`;
      const ajeno = `Paciente Prueba Ajeno ${s.sufijo}`;
      const a = await pacienteEn(s, { nombre: mio, cama: "501", quien: s.medicos[0].nombre });
      const b = await pacienteEn(s, { nombre: ajeno, cama: "502", quien: s.medicos[0].nombre });
      const otra = await otraPersona(s);
      await otra("fn_egresar_censo", { p_estancia: a.estanciaId, ...ALTA });
      await otra("fn_egresar_censo", { p_estancia: b.estanciaId, ...ALTA });
      // El propio: lo egresó quien mira.
      psql(`begin; alter table public.estancias disable trigger estancia_egreso_sello;
        update public.estancias set egreso_registrado_por = '${idYo}' where id = '${a.estanciaId}';
        alter table public.estancias enable trigger estancia_egreso_sello; commit`);
      await abrirEgresos(page, ancho);
      const lista =
        ancho < 1024
          ? page.locator("[data-egresos-total]")
          : page.getByRole("table", { name: /Egresos de hoy/ });
      await expect(deshacerA(page, ajeno)).toBeVisible({ timeout: 20_000 });
      for (const nombre of [mio, ajeno]) {
        // En la tabla se ve sin desplazarla; en el teléfono, al bajar.
        if (ancho < 1024) await deshacerA(page, nombre).scrollIntoViewIfNeeded();
        await expect(deshacerA(page, nombre)).toBeInViewport({ ratio: 1 });
      }
      if (ancho < 1024) expect(await encimados(lista)).toEqual([]);
      else
        for (const fila of await lista.locator("tbody tr").all())
          for (const columna of ["nombre", "deshacer"])
            expect(await encimados(fila.locator(`td[data-columna="${columna}"]`))).toEqual([]);
      await foto(page, `lista-${quien}-${ancho}`);

      // El de otra persona: un toque lo pide y enseña quién y a qué hora; cancelar no hace nada.
      const pregunta = page.getByRole("alertdialog", { name: `¿Regresar a ${ajeno} al censo?` });
      await deshacerA(page, ajeno).click();
      await expect(pregunta).toContainText(
        new RegExp(`Alta\\. Lo egresó ${s.medicos[1].nombre} a las 12:\\d\\d\\.`),
      );
      await page.waitForTimeout(600);
      expect(await encimados(pregunta)).toEqual([]);
      await foto(page, `pregunta-${quien}-${ancho}`);
      await pregunta.getByRole("button", { name: "Cancelar" }).click();
      await expect(pregunta).toBeHidden();
      expect(await estancia(b.estanciaId)).toMatchObject({ egreso_tipo: "alta" });
      // Dos toques en total.
      await deshacerA(page, ajeno).click();
      await pregunta.getByRole("button", { name: "Regresar", exact: true }).click();
      await expect(page.getByText(`${ajeno} · cama 502`)).toBeVisible();
      await expect(deshacerA(page, ajeno)).toHaveCount(0);
      expect(await estancia(b.estanciaId)).toMatchObject({ egreso_en: null, cama: "502" });

      // El propio: un toque, sin pregunta.
      await deshacerA(page, mio).click();
      await expect(page.getByText(`${mio} · cama 501`)).toBeVisible();
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
      expect(await estancia(a.estanciaId)).toMatchObject({ egreso_en: null, cama: "501" });
    });

for (const ancho of [320, 1280])
  test(`«Egresos de hoy», ${ancho} px: si ya hay otro egreso no lo toca y enseña el de ahora; si su cama ya es de otro, lo dice`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: ancho < 1024 ? 700 : 900 });
    const { s } = await conQuien(page, "residente");
    await camasDelCatalogo(s, ["601", "602"]);
    const nombre = `Paciente Prueba Cambia ${s.sufijo}`;
    const { estanciaId } = await pacienteEn(s, {
      nombre,
      cama: "601",
      quien: s.medicos[0].nombre,
    });
    const otra = await otraPersona(s);
    await otra("fn_egresar_censo", { p_estancia: estanciaId, ...ALTA });
    await abrirEgresos(page, ancho);
    await deshacerA(page, nombre).click({ timeout: 20_000 });
    const pregunta = page.getByRole("alertdialog", { name: `¿Regresar a ${nombre} al censo?` });
    await expect(pregunta).toBeVisible();
    // Con la pregunta abierta, regresó y lo volvieron a egresar.
    psql(
      `update public.estancias set egreso_en = null, egreso_tipo = null where id = '${estanciaId}'`,
    );
    await otra("fn_egresar_censo", {
      p_estancia: estanciaId,
      ...ALTA,
      p_tipo: "alta_voluntaria",
    });
    await pregunta.getByRole("button", { name: "Regresar", exact: true }).click();
    const aviso = page.getByRole("alertdialog", { name: "No se regresó al censo" });
    await expect(aviso).toContainText(
      new RegExp(
        `Ahora hay otro egreso, que no se tocó: alta voluntaria.*${s.medicos[1].nombre} a las`,
      ),
    );
    expect(await estancia(estanciaId)).toMatchObject({ egreso_tipo: "alta_voluntaria" });
    await page.waitForTimeout(600);
    expect(await encimados(aviso)).toEqual([]);
    await foto(page, `aviso-${ancho}`);
    await aviso.getByRole("button", { name: "Entendido" }).click();
    await expect(page.getByText("Alta voluntaria").locator("visible=true").first()).toBeVisible();

    // Su cama ya la ocupa otro.
    const ocupa = await pacienteEn(s, {
      nombre: `Paciente Prueba Ocupa ${s.sufijo}`,
      cama: "601",
      quien: s.medicos[0].nombre,
    });
    await deshacerA(page, nombre).click();
    await pregunta.getByRole("button", { name: "Regresar", exact: true }).click();
    await expect(
      page.getByRole("alertdialog", { name: "Regresó al censo, sin cama" }),
    ).toContainText(`${nombre} quedó en espera de cama: la 601 ya la ocupa otro paciente.`);
    expect(await estancia(estanciaId)).toMatchObject({ egreso_en: null, cama: null });
    expect(await estancia(ocupa.estanciaId)).toMatchObject({ cama: "601" });
  });

for (const ancho of [320, 1280])
  test(`«Egresos de hoy», ${ancho} px, pasado el corte: el residente no puede; el jefe, con motivo`, async ({
    page,
    browser,
    baseURL,
  }) => {
    const tamano = { width: ancho, height: ancho < 1024 ? 700 : 900 };
    await page.setViewportSize(tamano);
    const { s } = await conQuien(page, "jefe");
    const nombre = `Paciente Prueba Corte ${s.sufijo}`;
    const { estanciaId } = await pacienteEn(s, {
      nombre,
      cama: "701",
      quien: s.medicos[0].nombre,
    });
    const otra = await otraPersona(s);
    await otra("fn_egresar_censo", { p_estancia: estanciaId, ...ALTA });
    // Hoy antes de las 07:00 (en su unidad ahora es mediodía).
    psql(`begin; set local session_replication_role = replica;
      update public.estancias set ingreso_en = now() - interval '7 hours', egreso_en = now() - interval '6 hours',
             egreso_capturado_en = now() - interval '6 hours' where id = '${estanciaId}'; commit`);
    const ctx = await browser.newContext({
      baseURL,
      viewport: tamano,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const residente = await ctx.newPage();
    await entrarComoResidente(residente, s);
    await abrirEgresos(residente, ancho);
    await expect(residente.getByText(nombre).locator("visible=true").first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(residente.locator("[data-deshacer-egreso]")).toHaveCount(0);
    await ctx.close();

    await abrirEgresos(page, ancho);
    await deshacerA(page, nombre).click({ timeout: 20_000 });
    const hoja = page.getByRole("dialog", { name: `¿Regresar a ${nombre} al censo?` });
    await expect(hoja).toContainText(
      new RegExp(`Lo egresó ${s.medicos[1].nombre} a las 06:\\d\\d`),
    );
    await page.waitForTimeout(600);
    expect(await encimados(hoja)).toEqual([]);
    await foto(page, `motivo-${ancho}`);
    await hoja.getByRole("button", { name: "No se fue" }).click();
    await expect(page.getByText(`${nombre} · cama 701`)).toBeVisible();
    expect(await estancia(estanciaId)).toMatchObject({ egreso_en: null, cama: "701" });
    expect(
      psql(
        `select despues_del_corte || ' ' || motivo from public.estancia_egresos_deshechos where estancia_id = '${estanciaId}'`,
      ),
    ).toBe("true No se fue");
  });
