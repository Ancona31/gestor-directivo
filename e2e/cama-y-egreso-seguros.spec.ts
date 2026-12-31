import { expect, test, type Locator, type Page } from "@playwright/test";
import { tarjetaVista } from "./apoyo/avisos";
import { elToqueCuenta, vigilarLista } from "./apoyo/reposo";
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
 * Dos personas con el mismo paciente (1376): la que llega después con la pantalla de antes no pisa nada y se le dice quién,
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
  // Con la tarjeta (1419): dónde está, quién lo pasó, y no se ofrece ponerle la de aquí.
  const tarjeta = page.getByRole("dialog", { name: "Ya está con Medicina interna" });
  await expect(tarjeta).toContainText("MI-4 · Medicina interna");
  await expect(tarjeta).toContainText(/Dos · \d\d:\d\d/);
  await expect(tarjeta.getByRole("button", { name: "Regresarlo a Ortopedia" })).toBeVisible();
  await expect(tarjeta.getByRole("button", { name: /102/ })).toHaveCount(0);
  await expect(resultado(page)).toHaveCount(0);
  await tarjetaVista(page);
  await tarjeta.getByRole("button", { name: "Dejar la MI-4" }).click();
  await page.waitForURL(/\/censo(\?|$)/);
  expect(await estancia(estanciaId)).toMatchObject({ cama: "MI-4", cama_ajena: true });

  // Una persona sola sí le cambia la cama de allá, sin avisos.
  await page.goto(`/censo/${estanciaId}/cama`);
  await expect(pregunta(page)).toHaveText("¿En qué cama del otro servicio está?", {
    timeout: 20_000,
  });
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
  const pregunta = page.getByRole("dialog", { name: "Ya lo cambiaron de cama" });
  await expect(pregunta).toContainText("302");
  await tarjetaVista(page);
  await pregunta.getByRole("button", { name: "Dejar la 302" }).click();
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
  // Como quedaba antes de 1376, y lo que apunta la migración.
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
  // En la ficha, a la vista: sin abrir «Datos del paciente».
  await page.goto(`/censo?paciente=${a.estanciaId}`);
  await expect(
    page.getByRole("dialog", { name: uno, exact: true }).locator("[data-comparte-cama]"),
  ).toHaveText(`Comparte la 401 con ${dos}`, { timeout: 20_000 });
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

/** Lo que «Deshacer» debe regresar: su estado y sus pendientes abiertos, con quién y cuándo. */
const comoEstaba = (estanciaId: string) =>
  psql(`select e.estado || ' ' || e.requiere_protocolo || ' ' || coalesce(e.cama, '-') || ' ' ||
    (select string_agg(concat_ws(':', p.tipo, p.nacio_en, p.creado_por), ', ' order by p.tipo::text)
       from public.pendientes p where p.estancia_id = e.id and p.estado = 'abierto')
    from public.estancias e where e.id = '${estanciaId}'`);

/** Se guarda y la respuesta no llega, una vez (solo lo que lleva a ese paciente). */
async function perderLaRespuesta(page: Page, estanciaId: string) {
  let ya = false;
  await page.route("**/*", async (ruta) => {
    const pedido = ruta.request();
    if (ya || !pedido.headers()["next-action"] || !pedido.postData()?.includes(estanciaId))
      return ruta.continue();
    ya = true;
    await ruta.fetch();
    await ruta.abort();
  });
}

test("se va sin operarse y «Deshacer»: vuelve con su protocolo, su estado y sus pendientes", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Protocolo ${s.sufijo}`,
    cama: "211",
    protocolo: true,
  });
  await entrarComoResidente(page, s);
  const antes = comoEstaba(estanciaId);
  expect(antes).toMatch(/^recien_ingresado true .*ecg.*labs_prequirurgicos.*rx_lesion.*vpa/);
  // Elegir el motivo todavía no cambia nada: el protocolo se cierra al egresar.
  await page.goto(`/censo/${estanciaId}/alta-demorada`);
  await expect(pregunta(page)).toHaveText("¿Por qué se va sin operarse?", { timeout: 20_000 });
  await opcion(page, /^Alta voluntaria/).click();
  await page.waitForURL(/\/egreso\?tipo=alta_voluntaria/);
  expect(comoEstaba(estanciaId)).toBe(antes);
  for (const [tipo, boton, titulo] of [
    ["alta_voluntaria", "Egresar · Alta voluntaria", "Egresado · Alta voluntaria"],
    ["traslado", /^Egresar · Traslado/, /^Egresado · Traslado/],
  ] as const) {
    await page.goto(`/censo/${estanciaId}/egreso?tipo=${tipo}`);
    if (tipo === "traslado") {
      await actual(page).locator("input").fill("Hospital Dos");
      await actual(page).getByRole("button", { name: "Continuar" }).click();
    }
    await opcion(page, /^Por sus medios/).click();
    await opcion(page, boton).click();
    await expect(resultado(page)).toHaveText(titulo);
    await page.getByRole("button", { name: "Deshacer", exact: true }).click();
    await expect(resultado(page)).toHaveText("Sigue en el censo");
    expect(comoEstaba(estanciaId)).toBe(antes);
  }
});

test("se guardó, no llegó la respuesta y otra persona lo regresó: repetir no lo vuelve a sacar", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Repite ${s.sufijo}`,
    cama: "212",
    estado: "listo_para_alta",
  });
  const otra = await otraPersona(s);
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${estanciaId}/egreso`);
  await expect(pregunta(page)).toHaveText("¿Cómo se va?", { timeout: 20_000 });
  await perderLaRespuesta(page, estanciaId);
  await opcion(page, /^Por sus medios/).click();
  await expect(page.getByText(/No sabemos si se guardó/)).toBeVisible();
  const e = await estancia(estanciaId);
  expect(e).toMatchObject({ egreso_tipo: "alta" });
  await otra("fn_deshacer_egreso", {
    p_estancia: estanciaId,
    p_egreso: psql(
      `select to_jsonb(egreso_capturado_en) #>> '{}' from public.estancias where id = '${estanciaId}'`,
    ),
    p_de_otra_persona: true,
  });
  await opcion(page, /^Por sus medios/).click();
  const aviso = page.getByText(/^Ese egreso ya se había guardado y el paciente volvió al censo/);
  await expect(aviso).toContainText(`en la 212. Lo regresó ${s.medicos[1].nombre} a las`);
  expect(await estancia(estanciaId)).toMatchObject({ egreso_en: null, cama: "212" });
});

test("«Deshacer» del aviso sin respuesta: repetirlo dice que sigue en el censo y ya no se ofrece", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Aviso ${s.sufijo}`,
    cama: "213",
    estado: "listo_para_alta",
  });
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${estanciaId}/egreso`);
  await expect(pregunta(page)).toHaveText("¿Cómo se va?", { timeout: 20_000 });
  await opcion(page, /^Por sus medios/).click();
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  await perderLaRespuesta(page, estanciaId);
  const deshacer = page.getByRole("button", { name: "Deshacer", exact: true });
  await deshacer.click();
  await expect(page.getByText(/No sabemos si se guardó/)).toBeVisible();
  expect(await estancia(estanciaId)).toMatchObject({ egreso_en: null });
  await deshacer.click();
  await expect(resultado(page)).toHaveText("Sigue en el censo");
  await expect(deshacer).toHaveCount(0);
});

test("«Liberar y usar»: si su paciente ya está en otra lo dice y deja usarla; si no se le pudo poner, tampoco se libera (1419)", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["221", "222", "223", "224"]);
  const nombre = `Paciente Prueba Usa ${s.sufijo}`;
  const usa = await pacienteEn(s, { nombre, cama: "223" });
  const deja = await pacienteEn(s, { nombre: `Paciente Prueba Deja ${s.sufijo}`, cama: "221" });
  const otra = await otraPersona(s);
  await otra("fn_sale_de_unidad", {
    p_estancia: deja.estanciaId,
    p_destino: "HGZ de prueba 1",
    p_motivo: "estudio",
    p_guarda_cama: true,
  });
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${usa.estanciaId}/cama`);
  const liberar = async (cama: string) => {
    await page
      .getByRole("button", { name: `Liberar y usar la cama ${cama}` })
      .click({ timeout: 20_000 });
    await page.locator(`[data-confirmar-cama="${cama}"]`).click();
  };
  // El cambio llega mientras se toca.
  let n = 0;
  let alGuardar: (n: number) => Promise<void> = async () => {};
  await page.route("**/*", async (ruta) => {
    if (ruta.request().headers()["next-action"]) await alGuardar(++n);
    await ruta.continue();
  });
  alGuardar = async (i) => {
    if (i === 1) await otra("fn_cambiar_cama", { p_estancia: deja.estanciaId, p_cama: "222" });
  };
  await liberar("221");
  await expect(
    page.getByText(/La 221 ya no está apartada: su paciente ya está en la 222/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Usar la 221: está libre" }).click();
  await expect(resultado(page)).toHaveText("Cama 221");
  expect(await estancia(usa.estanciaId)).toMatchObject({ cama: "221" });
  expect(await estancia(deja.estanciaId)).toMatchObject({ cama: "222" });

  // Al tocar, ya pasó a otro servicio: no se le pone, y la 222 sigue apartada de quien está fuera.
  alGuardar = async () => {};
  await page.goto(`/censo/${usa.estanciaId}/cama`);
  n = 0;
  alGuardar = async (i) => {
    if (i === 1)
      await otra("fn_pasa_a_otro_servicio", {
        p_estancia: usa.estanciaId,
        p_servicio: "Medicina interna",
        p_motivo: "Neumonía",
        p_conserva: false,
        p_cama: "MI-4",
      });
  };
  await liberar("222");
  await expect(page.getByRole("dialog", { name: "Ya está con Medicina interna" })).toBeVisible();
  expect(await estancia(deja.estanciaId)).toMatchObject({ cama: "222" });
  expect(await estancia(usa.estanciaId)).toMatchObject({ cama: "MI-4" });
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
      await vigilarLista(page);
      await deshacerA(page, ajeno).click();
      await pregunta.getByRole("button", { name: "Regresar", exact: true }).click();
      await expect(page.getByText(`${ajeno} · cama 502`)).toBeVisible();
      await expect(deshacerA(page, ajeno)).toHaveCount(0);
      expect(await estancia(b.estanciaId)).toMatchObject({ egreso_en: null, cama: "502" });

      // El propio: un toque, sin pregunta. Al irse el otro la lista se acomodó.
      await elToqueCuenta(deshacerA(page, mio), "movió quien mira");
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
    // El renglón que se tocó ya no está: al cerrar, el foco queda en la lista.
    await page.getByRole("button", { name: "Entendido" }).click();
    await expect
      .poll(() => page.evaluate(() => document.activeElement !== document.body))
      .toBe(true);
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
    await expect(residente.getByText("Sin egresos hoy").locator("visible=true")).toBeVisible({
      timeout: 20_000,
    });
    await expect(residente.getByText(nombre).locator("visible=true")).toHaveCount(0);
    await ctx.close();

    // Al jefe le sale aparte, bajo su título: solo él puede regresarlo.
    const deHoy = `Paciente Prueba Hoy ${s.sufijo}`;
    const hoy = await pacienteEn(s, { nombre: deHoy, cama: "702", quien: s.medicos[0].nombre });
    await otra("fn_egresar_censo", { p_estancia: hoy.estanciaId, ...ALTA });
    await abrirEgresos(page, ancho);
    // Medidos: el texto que solo oye un lector de pantalla mide 1 px y toBeVisible lo da por bueno.
    const cajas = [];
    for (const titulo of ["Egresos de hoy · 1", "Antes del corte de las 07:00 · 1"]) {
      const t = page.getByRole("heading", { name: titulo }).locator("visible=true");
      await expect(t).toHaveCount(1, { timeout: 20_000 });
      const caja = (await t.boundingBox())!;
      expect(caja.height).toBeGreaterThan(12);
      expect(caja.width).toBeGreaterThan(100);
      cajas.push(caja);
    }
    // Cada paciente bajo el suyo, y su hora dentro de la pantalla sin desplazar.
    const y = async (quien: string) =>
      (await page.getByText(quien, { exact: true }).locator("visible=true").first().boundingBox())!
        .y;
    expect(cajas[0].y).toBeLessThan(await y(deHoy));
    expect(await y(deHoy)).toBeLessThan(cajas[1].y);
    expect(cajas[1].y).toBeLessThan(await y(nombre));
    for (const quien of [deHoy, nombre]) {
      const fila = page
        .locator(ancho < 1024 ? "li" : "tr")
        .filter({ hasText: quien })
        .locator("visible=true")
        .first();
      const hora = fila.getByText(/^(ayer )?\d\d:\d\d$/).first();
      // Solo hacia abajo: a los lados no hay que mover nada.
      await page.mouse.move(ancho / 2, 300);
      await expect(async () => {
        const c = (await hora.boundingBox())!;
        if (c.y + c.height > tamano.height) await page.mouse.wheel(0, 200);
        await expect(hora).toBeInViewport({ ratio: 1, timeout: 500 });
      }).toPass({ timeout: 10_000 });
      const caja = (await hora.boundingBox())!;
      expect(caja.x + caja.width).toBeLessThanOrEqual(ancho);
    }
    await foto(page, `dos-guardias-${ancho}`);
    await deshacerA(page, nombre).click();
    const hoja = page.getByRole("dialog", { name: `¿Regresar a ${nombre} al censo?` });
    await expect(hoja).toContainText(
      new RegExp(`Lo egresó ${s.medicos[1].nombre} a las 06:\\d\\d`),
    );
    await page.waitForTimeout(600);
    expect(await encimados(hoja)).toEqual([]);
    await foto(page, `motivo-${ancho}`);
    // Escape o la X no pierden lo escrito.
    await hoja.getByRole("button", { name: "Otro" }).click();
    await hoja.getByLabel("Motivo").fill("Lo confundieron");
    await page.keyboard.press("Escape");
    await expect(hoja).toBeHidden();
    // Al volver se elige otra vez de la lista; lo escrito sigue en «Otro».
    await deshacerA(page, nombre).click();
    await hoja.getByRole("button", { name: "Otro" }).click();
    await expect(hoja.getByLabel("Motivo")).toHaveValue("Lo confundieron");
    await hoja.getByRole("button", { name: "Regresar al censo" }).click();
    await expect(page.getByText(`${nombre} · cama 701`)).toBeVisible();
    expect(await estancia(estanciaId)).toMatchObject({ egreso_en: null, cama: "701" });
    expect(
      psql(
        `select despues_del_corte || ' ' || motivo from public.estancia_egresos_deshechos where estancia_id = '${estanciaId}'`,
      ),
    ).toBe("true Lo confundieron");
  });

test("«Egresos de hoy» con teclado a 1280: Enter y Espacio son de «Deshacer», no de la fila", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { s, idYo } = await conQuien(page, "residente");
  await camasDelCatalogo(s, ["801", "802"]);
  const mio = `Paciente Prueba Tecla ${s.sufijo}`;
  const ajeno = `Paciente Prueba Espacio ${s.sufijo}`;
  const a = await pacienteEn(s, { nombre: mio, cama: "801", quien: s.medicos[0].nombre });
  const b = await pacienteEn(s, { nombre: ajeno, cama: "802", quien: s.medicos[0].nombre });
  const otra = await otraPersona(s);
  await otra("fn_egresar_censo", { p_estancia: a.estanciaId, ...ALTA });
  await otra("fn_egresar_censo", { p_estancia: b.estanciaId, ...ALTA });
  psql(`begin; alter table public.estancias disable trigger estancia_egreso_sello;
    update public.estancias set egreso_registrado_por = '${idYo}' where id = '${a.estanciaId}';
    alter table public.estancias enable trigger estancia_egreso_sello; commit`);
  await abrirEgresos(page, 1280);
  await deshacerA(page, ajeno).focus({ timeout: 20_000 });
  await page.keyboard.press("Space");
  const pregunta = page.getByRole("alertdialog", { name: `¿Regresar a ${ajeno} al censo?` });
  await expect(pregunta).toBeVisible();
  await expect(page.locator('tr[aria-selected="true"]')).toHaveCount(0);
  await pregunta.getByRole("button", { name: "Cancelar" }).click();
  await expect(pregunta).toBeHidden();
  await deshacerA(page, mio).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(`${mio} · cama 801`)).toBeVisible();
  expect(await estancia(a.estanciaId)).toMatchObject({ egreso_en: null, cama: "801" });
});

test("pasa el corte con la pantalla abierta: al residente se le dice la regla, no que terminó su sesión", async ({
  page,
}) => {
  const { s } = await conQuien(page, "residente");
  const nombre = `Paciente Prueba Tarde ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "803", quien: s.medicos[0].nombre });
  const otra = await otraPersona(s);
  await otra("fn_egresar_censo", { p_estancia: estanciaId, ...ALTA });
  await abrirEgresos(page, 390);
  await deshacerA(page, nombre).click({ timeout: 20_000 });
  psql(`begin; set local session_replication_role = replica;
    update public.estancias set ingreso_en = now() - interval '7 hours', egreso_en = now() - interval '6 hours',
           egreso_capturado_en = now() - interval '6 hours' where id = '${estanciaId}'; commit`);
  await page
    .getByRole("alertdialog", { name: `¿Regresar a ${nombre} al censo?` })
    .getByRole("button", { name: "Regresar", exact: true })
    .click();
  const aviso = page.getByRole("alertdialog", { name: "No se regresó al censo" });
  await expect(aviso).toContainText("Ya pasó el corte de las 07:00: solo el jefe puede regresarlo");
  await expect(page.getByText(/Tu sesión terminó/)).toHaveCount(0);
  expect(await estancia(estanciaId)).toMatchObject({ egreso_tipo: "alta" });
});

test("«Egresos de hoy» sin respuesta: «Reintentar» dice que regresó al censo", async ({ page }) => {
  const { s } = await conQuien(page, "residente");
  const nombre = `Paciente Prueba Vuelve ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "804", quien: s.medicos[0].nombre });
  const otra = await otraPersona(s);
  await otra("fn_egresar_censo", { p_estancia: estanciaId, ...ALTA });
  await abrirEgresos(page, 390);
  await deshacerA(page, nombre).click({ timeout: 20_000 });
  await perderLaRespuesta(page, estanciaId);
  await page
    .getByRole("alertdialog", { name: `¿Regresar a ${nombre} al censo?` })
    .getByRole("button", { name: "Regresar", exact: true })
    .click();
  await page.getByRole("button", { name: "Reintentar" }).first().click();
  await expect(page.getByText(`${nombre} · cama 804`)).toBeVisible();
  await expect(page.getByText("No se regresó al censo")).toHaveCount(0);
  expect(await estancia(estanciaId)).toMatchObject({ egreso_en: null, cama: "804" });
});
