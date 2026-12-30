import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import {
  chromium,
  devices,
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { imprimirFormato } from "./apoyo/impresion";
import { nssFicticio } from "./apoyo/censo";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { esperarHidratacion, seAlcanzaALeer } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Pendientes que cierran su ciclo con un formato (docs/decisiones/2026-12-03-pendientes-con-formato.md;
// 0401): pedir → imprimir (o «Ya la entregué sin imprimir») → recabar → se cierra con su resultado;
// rápidos ligados a su hoja; «Otro» con nota; el médico de base completa (1000) y, fuera del pase,
// asigna aparte; el jefe hace lo que sigue, asigna aparte y ve lo atorado en «Ahora». Con CAPTURAS_I1=1 deja
// capturas a 390 y 1280. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_I1 === "1";
const RAIZ = resolve("docs/capturas/i1-pendientes-con-ciclo");
const CHROMIUM_LOCAL = "/opt/pw-browsers/chromium";

interface Escenario {
  j: Jefatura;
  estanciaId: string;
  paciente: string;
  crear: (tipo: string, texto?: string) => Promise<string>;
}

async function escenario(nombre: string): Promise<Escenario> {
  const s = Math.random().toString(16).slice(2, 6);
  const paciente = `${nombre} ${s}`;
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: paciente,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S72.1",
    p_diagnostico_texto: "Fractura transtrocantérica de fémur",
    p_lado: "derecho",
    p_cama: `C-${s.slice(0, 3)}`,
    p_requiere_protocolo: false,
    p_comorbilidades: ["hipertension"],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  const crear = async (tipo: string, texto?: string) => {
    const r = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: tipo,
      ...(texto ? { p_descripcion: texto } : {}),
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
    return (r.data as { id: string }).id;
  };
  return { j, estanciaId, paciente, crear };
}

async function contexto(browser: Browser, telefono = false): Promise<BrowserContext> {
  return browser.newContext({
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
    acceptDownloads: true,
  });
}

async function entrarPersona(ctx: BrowserContext, j: Jefatura, nombre: string): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  }
  await page.waitForLoadState("load");
  return page;
}

async function entrarJefe(ctx: BrowserContext, j: Jefatura): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return page;
}

async function ficha(page: Page, e: Escenario): Promise<Locator> {
  await page.goto(`/censo?paciente=${e.estanciaId}`);
  const f = page.getByRole("dialog", { name: e.paciente, exact: true });
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

const renglon = (f: Locator, id: string) => f.locator(`[id="pendiente-${id}"] > button`);

function solicitud(pendienteId: string): string {
  return psql(`select coalesce(string_agg(s.modo || ' ' || coalesce(s.folio::text, '-'), ','), 'ninguna')
                 from public.pendiente_solicitudes s
                where s.pendiente_id = '${pendienteId}' and s.deshecha_en is null`);
}
const estadoDe = (id: string) =>
  psql(
    `select estado || coalesce(' · ' || cierre_nota, '') from public.pendientes where id = '${id}'`,
  );

/**
 * Espera la vista previa y toca «Imprimir» (abre el diálogo de impresión; con él abierto se marca
 * sin preguntar, t2-impresion); devuelve el PDF registrado.
 */
async function imprimirHoja(page: Page, hoja: Locator): Promise<Buffer> {
  return imprimirFormato(page, hoja);
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

test("laboratorios: pedir → imprimir → «Recabar laboratorios» → capturar el resultado lo cierra", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Ciclo Labs");
  const id = await e.crear("actualizar_labs");
  const ctx = await contexto(browser);
  const page = await entrarPersona(ctx, e.j, e.j.residente);
  const f = await ficha(page, e);
  const r = renglon(f, id);
  await expect(r).toHaveAccessibleName(/^Imprimir solicitud: Actualizar laboratorios/);
  await expect(f.locator(`[id="pendiente-${id}"]`)).toContainText("Falta pedir");
  await esperarHidratacion(r);
  await r.click();
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · Laboratorio y rayos X/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  const pdf = await imprimirHoja(page, hoja);
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  await expect(page.getByText("Solicitud impresa", { exact: true })).toBeVisible();
  expect(solicitud(id)).toBe("impresa 1");
  // El MISMO pendiente evoluciona: otro texto, su folio y quién; la antigüedad no se tocó.
  await expect(f.locator(`[id="pendiente-${id}"]`)).toContainText("Recabar laboratorios", {
    timeout: 20_000,
  });
  await expect(f.locator(`[id="pendiente-${id}"]`)).toContainText(
    /Solicitud impresa · folio 000001 · R2/,
  );
  expect(psql(`select nacio_en = creado_en from public.pendientes where id = '${id}'`)).toBe("t");
  // Recabar: el cierre ES la captura del resultado.
  await renglon(f, id).click();
  // Recién impresa: primero pregunta si la hoja salió («No se imprimió»).
  await page.locator("[data-ya-lo-recabe]").click();
  const modal = page.getByRole("dialog", { name: "Capturar laboratorios" });
  await expect(modal).toBeVisible();
  await modal.getByRole("radio", { name: "Hoy", exact: true }).click();
  await modal.locator('input[data-bateria-campo="hb"]').fill("11.6");
  await modal.getByRole("button", { name: "Guardar" }).click();
  await expect(modal).toBeHidden({ timeout: 30_000 });
  await expect
    .poll(() => estadoDe(id), { timeout: 15_000 })
    .toBe("resuelto · Resultados capturados");
  await ctx.close();
});

test("«Ya la entregué sin imprimir» también avanza y queda registrado; «Deshacer» regresa a pedir", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Ciclo Sin Hoja");
  const id = await e.crear("rx_torax");
  const ctx = await contexto(browser);
  const page = await entrarPersona(ctx, e.j, e.j.residente);
  const f = await ficha(page, e);
  const r = renglon(f, id);
  await esperarHidratacion(r);
  await r.click();
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · Laboratorio y rayos X/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await hoja.getByRole("button", { name: "Ya la entregué sin imprimir" }).click();
  await expect(hoja).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText("Entregada sin imprimir")).toBeVisible();
  expect(solicitud(id)).toBe("sin_imprimir -");
  expect(psql(`select count(*) from public.formatos_emitidos where pendiente_id = '${id}'`)).toBe(
    "0",
  );
  await expect(f.locator(`[id="pendiente-${id}"]`)).toContainText("Recabar tele de tórax", {
    timeout: 20_000,
  });
  await expect(f.locator(`[id="pendiente-${id}"]`)).toContainText("Entregada sin hoja de Argus");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(() => solicitud(id), { timeout: 15_000 }).toBe("ninguna");
  await ctx.close();
});

test("transfundir: solicitud impresa, en espera de paquetes → «Ya se transfundió»", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Ciclo Sangre");
  const id = await e.crear("transfundir");
  const ctx = await contexto(browser);
  const page = await entrarPersona(ctx, e.j, e.j.residente);
  const f = await ficha(page, e);
  const r = renglon(f, id);
  await esperarHidratacion(r);
  await r.click();
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · Hemoderivados/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await imprimirHoja(page, hoja);
  expect(solicitud(id)).toBe("impresa 1");
  await expect(f.locator(`[id="pendiente-${id}"]`)).toContainText(
    "Transfundir · solicitud impresa, en espera de paquetes",
    { timeout: 20_000 },
  );
  await renglon(f, id).click();
  await page.locator("[data-ya-lo-recabe]").click();
  const cierre = page.getByRole("dialog", {
    name: "Transfundir · solicitud impresa, en espera de paquetes",
  });
  await expect(cierre).toBeVisible();
  await expect(cierre.getByRole("button", { name: "Reimprimir solicitud" })).toBeVisible();
  await cierre.getByRole("button", { name: "2", exact: true }).click();
  await cierre.getByRole("button", { name: "Ya se transfundió" }).click();
  await expect(cierre).toBeHidden();
  await expect
    .poll(() => estadoDe(id), { timeout: 15_000 })
    .toBe("resuelto · Ya se transfundió · 2 paquetes");
  await ctx.close();
});

test("tipo «Envío a otra unidad»: escrito con su tipo y su hoja es la 4-30-8", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Ciclo Envío");
  const ctx = await contexto(browser);
  const page = await entrarPersona(ctx, e.j, e.j.residente);
  const f = await ficha(page, e);
  const agregar = f.getByRole("button", { name: "Agregar pendiente", exact: true });
  await esperarHidratacion(agregar);
  await agregar.click();
  const modal = page.getByRole("dialog", { name: "Agregar pendiente" });
  await expect(modal).toBeVisible();
  // n1: sin rápidos; un solo camino. Sin hoja quirúrgica ni consentimiento en la lista.
  await expect(modal.locator("[data-rapido]")).toHaveCount(0);
  await modal.getByLabel("Pendiente", { exact: true }).fill("E");
  for (const t of ["hoja_quirurgica", "consentimiento"])
    await expect(modal.locator(`[data-categoria="${t}"]`)).toHaveCount(0);
  await expect(modal.locator('[data-categoria="material"]')).toBeVisible();
  await agregarPendiente(modal, {
    texto: "Envío a Hospital General Regional",
    tipo: "otra_unidad",
  });
  await expect(modal).toBeHidden();
  await expect
    .poll(() =>
      psql(`select count(*) from public.pendientes
             where estancia_id = '${e.estanciaId}' and tipo = 'otra_unidad' and estado = 'abierto'`),
    )
    .toBe("1");
  const id = psql(`select id from public.pendientes
                    where estancia_id = '${e.estanciaId}' and tipo = 'otra_unidad' and estado = 'abierto'`);
  await expect(renglon(f, id)).toHaveAccessibleName(
    /^Imprimir solicitud: Envío a Hospital General Regional/,
    {
      timeout: 20_000,
    },
  );
  await renglon(f, id).click();
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · 4-30-8/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await imprimirHoja(page, hoja);
  expect(
    psql(
      `select formato || ' ' || folio from public.formatos_emitidos where pendiente_id = '${id}'`,
    ),
  ).toBe("referencia 1");
  await expect(f.locator(`[id="pendiente-${id}"]`)).toContainText(
    "Esperar respuesta: Envío a Hospital General Regional",
    { timeout: 20_000 },
  );
  await ctx.close();
});

test("pendiente simple: un toque (p9); con evidencia, «¿Quedó hecho?» con nota de un toque", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Ciclo Otro");
  const id = await e.crear("otro", "Hablar con el familiar: no hay material");
  const simple = await e.crear("otro", "Avisar a camillería");
  // La base: sin nota también se cierra (0565; antes exigía nota o foto).
  const sinNota = await e.crear("otro", "Pedir silla de ruedas");
  const d = await dispositivoDe(e.j.servicioId, e.j.residente);
  const sin = await d.schema("app").rpc("fn_resolver_pendiente", { p_pendiente: sinNota });
  expect(sin.error).toBeNull();
  const ctx = await contexto(browser);
  const page = await entrarPersona(ctx, e.j, e.j.residente);
  const f = await ficha(page, e);
  // En la ficha, un toque y queda hecho (Ángel, 16 dic): sin hoja de por medio.
  const r = renglon(f, simple);
  await esperarHidratacion(r);
  await r.click();
  await expect(page.getByRole("dialog", { name: "¿Quedó hecho?" })).toHaveCount(0);
  await expect.poll(() => estadoDe(simple), { timeout: 15_000 }).toMatch(/^resuelto/);
  // Con evidencia (la tarjeta abierta en Pendientes): «¿Quedó hecho?» con nota y fotos.
  await page.goto("/pendientes");
  const tarjeta = page.locator(`[data-vigente="${id}"]`);
  await esperarHidratacion(tarjeta.locator("[data-abrir-pendiente]"));
  await tarjeta.locator("[data-abrir-pendiente]").click();
  await seAlcanzaALeer(page); // ahí estaba el pendiente de abajo
  await tarjeta.locator('[data-evidencia="hoja"]').click();
  const hoja = page.getByRole("dialog", { name: "¿Quedó hecho?" });
  await expect(hoja).toBeVisible();
  const hecho = hoja.getByRole("button", { name: "Hecho", exact: true });
  await expect(hecho).toBeEnabled();
  // La foto es un renglón que dice su estado (m3).
  await expect(hoja.getByRole("button", { name: /^Foto como evidencia\s*Sin foto/ })).toBeVisible();
  await foto(page, "escritorio-1280-otro-como-se-cumplio");
  // Una frase a medias («No fue posible: …») se completa antes de cerrar.
  await hoja.getByRole("button", { name: "No fue posible: …" }).click();
  await expect(hecho).toBeDisabled();
  await hoja.getByRole("button", { name: "Se habló con el familiar" }).click();
  await expect(hecho).toBeEnabled();
  await hecho.click();
  await expect(hoja).toBeHidden();
  await expect
    .poll(() => estadoDe(id), { timeout: 15_000 })
    .toBe("resuelto · Se habló con el familiar");
  expect(estadoDe(id)).not.toContain("abierto");
  await ctx.close();
});

test("médico de base: en la ficha tocar hace lo que sigue (1000) y asigna aparte a un residente", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Ciclo Base");
  const id = await e.crear("ecg");
  const otro = await e.crear("rx_torax");
  const medico = e.j.medicos[0];
  // La base lo deja completar como al residente.
  const d = await dispositivoDe(e.j.servicioId, medico);
  const r1 = await d.schema("app").rpc("fn_pendiente_solicitar", { p_pendiente: otro });
  expect(r1.error).toBeNull();
  expect(solicitud(otro)).not.toBe("ninguna");
  const ctx = await contexto(browser);
  const page = await entrarPersona(ctx, e.j, medico);
  const f = await ficha(page, e);
  const r = renglon(f, id);
  // Su toque es lo que sigue, como al residente; asignar es su botón aparte (Ángel, 26 dic).
  await expect(r).toHaveAccessibleName(/^Imprimir solicitud: .*lectrocardiograma/);
  await expect(f.locator(`[id="pendiente-${id}"] [data-tiempo="pedir"]`)).toHaveCount(1);
  await esperarHidratacion(r);
  await r.click();
  const imprimir = page.getByRole("dialog", { name: /Imprimir solicitud/ });
  await expect(imprimir).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Escape");
  await expect(imprimir).toBeHidden();
  await f.locator(`[data-asignar-pendiente="${id}"]`).click();
  const hoja = page.getByRole("dialog", { name: /Electrocardiograma/ });
  await expect(hoja.locator("[data-hoja-asignar]")).toBeVisible();
  await expect(hoja.getByRole("button", { name: "Completarlo yo" })).toBeVisible();
  await expect(hoja.getByRole("button", { name: /Imprimir/ })).toHaveCount(0);
  await hoja.getByRole("radio", { name: /R2/ }).click();
  await hoja.getByRole("button", { name: "Asignar", exact: true }).click();
  await expect(hoja).toBeHidden();
  const residenteId = await idDe(e.j.servicioId, e.j.residente);
  await expect
    .poll(() =>
      psql(`select asignada_a || ' ' || origen from public.pendiente_asignaciones
             where pendiente_id = '${id}' and retirada_en is null`),
    )
    .toBe(`${residenteId} medico_base`);
  expect(solicitud(id)).toBe("ninguna");
  expect(estadoDe(id)).toBe("abierto");
  await ctx.close();
});

test("jefe: tocar hace lo que sigue, «Asignar» va aparte y «Ahora» muestra lo atorado", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Ciclo Jefe");
  const id = await e.crear("rx_torax");
  // Una solicitud impresa hace 14 h sin recabar: atorada.
  const d = await dispositivoDe(e.j.servicioId, e.j.residente);
  const atorada = await e.crear("transfundir");
  const s = await d.schema("app").rpc("fn_pendiente_solicitar", { p_pendiente: atorada });
  if (s.error) throw new Error(s.error.message);
  psql(`alter table public.pendiente_solicitudes disable trigger fija;
        alter table public.pendientes disable trigger fila_fija;
        update public.pendientes set creado_en = now() - interval '15 hours', nacio_en = now() - interval '15 hours',
               proceso_desde = now() - interval '15 hours' where id = '${atorada}';
        update public.pendiente_solicitudes set desde = now() - interval '14 hours',
               creado_en = now() - interval '14 hours' where pendiente_id = '${atorada}';
        alter table public.pendientes enable trigger fila_fija;
        alter table public.pendiente_solicitudes enable trigger fija;`);
  const ctx = await contexto(browser);
  const page = await entrarJefe(ctx, e.j);
  await page.goto("/hoy");
  const ahora = page.locator("[data-ahora]");
  await expect(ahora).toHaveAttribute("data-ahora", "atorado", { timeout: 20_000 });
  await expect(ahora).toContainText("1 solicitud sin recabar hace más de 12 h");
  await expect(ahora.getByRole("button", { name: "Empezar" })).toHaveCount(0);
  await foto(page, "escritorio-1280-jefe-lo-atorado");
  await ficha(page, e);
  // Integración con «Estados automáticos» (0422): el jefe tampoco cambia el estado a mano; el
  // estado se lee en la ficha y «Más» ya no lo ofrece (sí «Alta voluntaria»).
  await expect(page.locator("[data-cambiar-estado]")).toHaveCount(0);
  await expect(page.locator("[data-estado-ficha]:visible").first()).toBeVisible();
  await page.getByRole("button", { name: "Abrir todo" }).first().click();
  await expect(page.getByText("Cambiar estado a mano")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Alta voluntaria/ }).first()).toBeVisible();
  // De nuevo la ficha, sin el menú abierto.
  const f = await ficha(page, e);
  const r = renglon(f, id);
  await expect(r).toHaveAccessibleName(/^Imprimir solicitud: .*ele de tórax/);
  await esperarHidratacion(r);
  await f.locator(`[data-asignar-pendiente="${id}"]`).click();
  const hoja = page.getByRole("dialog", { name: /Tele de tórax/ });
  await expect(hoja.locator("[data-hoja-asignar]")).toBeVisible();
  // Lo principal: asignar (relleno); «Prioritario» es un interruptor en el grupo (m3) y
  // completar, secundario (plano).
  await expect(hoja.getByRole("button", { name: "Asignar", exact: true })).toHaveClass(
    /bg-acento-solido/,
  );
  await expect(hoja.getByRole("switch", { name: /^Prioritario/ })).not.toBeChecked();
  await expect(hoja.getByRole("button", { name: "Completarlo yo" })).not.toHaveClass(
    /bg-acento-solido/,
  );
  await foto(page, "escritorio-1280-jefe-asignar");
  await hoja.getByRole("radio", { name: /R2/ }).click();
  await hoja.getByRole("button", { name: "Asignar", exact: true }).click();
  await expect(hoja).toBeHidden();
  const residenteId = await idDe(e.j.servicioId, e.j.residente);
  await expect
    .poll(() =>
      psql(`select asignada_a || ' ' || origen from public.pendiente_asignaciones
             where pendiente_id = '${id}' and retirada_en is null`),
    )
    .toBe(`${residenteId} jefe`);
  // Quién lo tiene y en qué tiempo, en el renglón.
  await expect(f.locator(`[id="pendiente-${id}"]`)).toContainText(/para R2/, { timeout: 20_000 });
  await expect(f.locator(`[id="pendiente-${id}"]`)).toContainText("Falta pedir");
  // «Completarlo yo» sigue a la mano: lleva al flujo del residente (imprimir la solicitud).
  await f.locator(`[data-asignar-pendiente="${id}"]`).click();
  await page
    .getByRole("dialog", { name: /Tele de tórax/ })
    .getByRole("button", { name: "Completarlo yo" })
    .click();
  await expect(
    page.getByRole("dialog", { name: /Imprimir solicitud · Laboratorio y rayos X/ }),
  ).toBeVisible({ timeout: 20_000 });
  await ctx.close();
});

// ── Capturas (CAPTURAS_I1=1): Chromium completo, con visor de PDF, a 390 y 1280 ──
test("capturas: pedir, recabar, cierre, «Otro», asignar y lo atorado a 390 y 1280", async () => {
  test.skip(!CAPTURAS, "Solo con CAPTURAS_I1=1");
  test.setTimeout(400_000);
  const navegador: Browser = await chromium.launch(
    !process.env.CI ? { executablePath: CHROMIUM_LOCAL } : { channel: "chromium" },
  );
  const { defaultBrowserType: _m, ...iphone } = devices["iPhone 15"];
  void _m;
  for (const ancho of [1280, 390]) {
    const telefono = ancho < 600;
    const n = telefono ? "telefono-390" : "escritorio-1280";
    const e = await escenario("Paciente Prueba Ciclo Capturas");
    const labs = await e.crear("actualizar_labs");
    const tele = await e.crear("rx_torax");
    const sangre = await e.crear("transfundir");
    await e.crear("otro", "Hablar con el familiar: no hay material");
    const d = await dispositivoDe(e.j.servicioId, e.j.residente);
    await d.schema("app").rpc("fn_pendiente_solicitar", { p_pendiente: tele });
    const em = await d.schema("app").rpc("fn_emitir_formato", {
      p_estancia: e.estanciaId,
      p_formato: "transfusion",
      p_contenido: { producto: "concentrado", paquetes: 2 },
      p_pendiente: sangre,
      p_clave: randomUUID(),
    } as never);
    if (em.error) throw new Error(em.error.message);
    const ctx = await navegador.newContext({
      ...(telefono ? iphone : {}),
      baseURL: `http://127.0.0.1:${process.env.E2E_PUERTO ?? 3100}`,
      viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      deviceScaleFactor: 2,
      colorScheme: "light",
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      serviceWorkers: "block",
    });
    const page = await entrarPersona(ctx, e.j, e.j.residente);
    const f = await ficha(page, e);
    await f.locator(`[id="pendiente-${labs}"]`).scrollIntoViewIfNeeded();
    await foto(page, `${n}-ficha-dos-tiempos`);
    await renglon(f, labs).click();
    const hoja = page.getByRole("dialog", { name: /Imprimir solicitud/ });
    await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
      "aria-busy",
      "true",
      { timeout: 45_000 },
    );
    await foto(page, `${n}-imprimir-solicitud`);
    await hoja.getByRole("button", { name: "Ya la entregué sin imprimir" }).click();
    await expect(hoja).toBeHidden();
    await foto(page, `${n}-aviso-con-deshacer`);
    await page.reload();
    const f2 = await ficha(page, e);
    await renglon(f2, sangre).click();
    await expect(page.getByRole("dialog", { name: /Transfundir/ })).toBeVisible();
    await foto(page, `${n}-ya-se-transfundio`);
    await page.keyboard.press("Escape");
    // Agregar pendiente (n1: un solo camino, sin rápidos).
    await f2.getByRole("button", { name: "Agregar pendiente", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Agregar pendiente" })).toBeVisible();
    await foto(page, `${n}-agregar-pendiente`);
    await page.keyboard.press("Escape");
    // Resumen de piso del residente.
    await page.goto("/hoy");
    await expect(page.locator("[data-entrada-pendientes]")).toBeVisible({ timeout: 20_000 });
    await foto(page, `${n}-resumen-de-piso`);
    // Médico de base: asignar.
    const pm = await entrarPersona(ctx, e.j, e.j.medicos[0]);
    const fm = await ficha(pm, e);
    await fm.locator(`[data-asignar-pendiente="${tele}"]`).click();
    await expect(pm.locator("[data-hoja-asignar]")).toBeVisible();
    await foto(pm, `${n}-medico-de-base-asigna`);
    await pm.close();
    // Jefe.
    const jctx = await navegador.newContext({
      ...(telefono ? iphone : {}),
      baseURL: `http://127.0.0.1:${process.env.E2E_PUERTO ?? 3100}`,
      viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      deviceScaleFactor: 2,
      colorScheme: "light",
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const pj = await entrarJefe(jctx, e.j);
    await pj.goto("/hoy");
    await expect(pj.locator("[data-ahora]")).toBeVisible({ timeout: 20_000 });
    await foto(pj, `${n}-jefe-resumen-de-piso`);
    const fj = await ficha(pj, e);
    await fj.locator(`[data-asignar-pendiente="${labs}"]`).click();
    await expect(pj.locator("[data-hoja-asignar]")).toBeVisible();
    await foto(pj, `${n}-jefe-asignar`);
    await jctx.close();
    await ctx.close();
  }
  await navegador.close();
});
