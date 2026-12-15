import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { imprimirFormato } from "./apoyo/impresion";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// «Iniciar protocolo quirúrgico» y «Pedir material de osteosíntesis» (0510; Ángel, t3:
// docs/especificacion/origen/iniciar-protocolo-y-material.md). El infectado en evolución que no
// mejora: una pantalla con lo que lleva el protocolo (lo que ya tiene, desmarcado), se desmarca la
// radiografía y se confirma → pendientes en «pedir», VPO/VPA con su hilo y «Completar protocolo»;
// «Deshacer»; volver a pedirlo sin duplicar; el material imprime su vale y se confirma que llegó.
// Con CAPTURAS_T3=1 deja capturas a 390 y 1280. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_T3 === "1";
const RAIZ = resolve("docs/capturas/t3-iniciar-protocolo-y-material");

interface Escenario {
  j: Jefatura;
  estanciaId: string;
  paciente: string;
}

/** Paciente de prueba. Sin protocolo: manejo médico («en evolución»), ingresó hace dos días. */
async function escenario(
  nombre: string,
  o: { protocolo?: boolean; labs?: boolean } = {},
): Promise<Escenario> {
  const s = Math.random().toString(16).slice(2, 6);
  const paciente = `${nombre} ${s}`;
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: paciente,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1975OR",
    p_diagnostico_cie10: "M00.9",
    p_diagnostico_texto: "Artritis séptica de rodilla derecha",
    p_lado: "derecho",
    p_cama: `C-${s.slice(0, 3)}`,
    p_ingreso_en: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    p_requiere_protocolo: o.protocolo === true,
    p_comorbilidades: ["diabetes"],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  if (o.labs) {
    const r = await d.schema("app").rpc("fn_capturar_laboratorios", {
      p_estancia: estanciaId,
      p_hb: 12.4,
      p_tp_seg: 12.1,
      p_plaquetas: 310000,
      p_glucosa: 142,
      p_tomado_en: new Date(Date.now() - 20 * 3_600_000).toISOString(),
    } as never);
    if (r.error) throw new Error(`laboratorios: ${r.error.message}`);
  }
  return { j, estanciaId, paciente };
}

async function contexto(browser: Browser, telefono = false): Promise<BrowserContext> {
  return browser.newContext({
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
    acceptDownloads: true,
  });
}

async function entrar(ctx: BrowserContext, j: Jefatura): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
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

async function ficha(page: Page, e: Escenario): Promise<Locator> {
  await page.goto(`/censo?paciente=${e.estanciaId}`);
  const f = page
    .getByRole("complementary", { name: e.paciente })
    .or(page.getByRole("region", { name: e.paciente, exact: true }));
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

const abiertos = (e: Escenario, tipo: string) =>
  psql(`select count(*) from public.pendientes
         where estancia_id = '${e.estanciaId}' and tipo = '${tipo}' and estado = 'abierto'`);
const estancia = (e: Escenario) =>
  psql(
    `select estado || ' ' || requiere_protocolo from public.estancias where id = '${e.estanciaId}'`,
  );
const renglon = (d: Locator, tipo: string) => d.locator(`[data-renglon-protocolo="${tipo}"]`);

test("en evolución → «Iniciar protocolo quirúrgico»: sin la radiografía; pendientes, VPO/VPA y «Completar protocolo»; Deshacer", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Infectado", { labs: true });
  expect(estancia(e)).toBe("en_evolucion false");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j);
  const f = await ficha(page, e);
  // A la vista, bajo el botón azul (no hay que buscarlo en «Más»).
  const accion = f.locator('[data-accion-ficha="iniciar-protocolo"]');
  await esperarHidratacion(accion);
  await accion.click();
  const d = page.getByRole("dialog", { name: "Iniciar protocolo quirúrgico" });
  await expect(d).toBeVisible({ timeout: 20_000 });
  // Lo que falta, marcado; los laboratorios del día, desmarcados con su leyenda.
  for (const t of ["ecg", "rx_torax", "rx_lesion", "vpo", "vpa"])
    await expect(renglon(d, t)).toHaveAttribute("aria-pressed", "true");
  await expect(renglon(d, "labs_prequirurgicos")).toHaveAttribute("aria-pressed", "false");
  await expect(renglon(d, "labs_prequirurgicos")).toContainText(/Ya tiene · (hoy|ayer) \d\d:\d\d/);
  // El material ya no es casilla: Sí / No obligatoria, sin valor por omisión (0968).
  await expect(renglon(d, "material_osteosintesis")).toHaveCount(0);
  await expect(d.locator("#f-iniciar-protocolo")).toHaveText("Iniciar protocolo · 5");
  await expect(d.locator("#f-iniciar-protocolo")).toBeDisabled();
  await d.locator("#o-material-no").click();
  // «Ya no se ocupa»: un toque desmarca la radiografía de la lesión.
  await renglon(d, "rx_lesion").click();
  await expect(renglon(d, "rx_lesion")).toHaveAttribute("aria-pressed", "false");
  await foto(page, "01-iniciar-protocolo-1280");
  await d.locator("#f-iniciar-protocolo").click();
  await expect(d).toBeHidden({ timeout: 20_000 });
  await expect(page.getByText("Protocolo quirúrgico iniciado")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => estancia(e), { timeout: 15_000 }).toBe("recien_ingresado true");
  for (const t of ["ecg", "rx_torax", "vpo", "vpa"]) expect(abiertos(e, t)).toBe("1");
  expect(abiertos(e, "rx_lesion")).toBe("0");
  expect(abiertos(e, "labs_prequirurgicos")).toBe("0");
  // «No» queda distinto de «sin contestar».
  expect(psql(`select requiere_material from public.estancias where id = '${e.estanciaId}'`)).toBe(
    "f",
  );
  expect(abiertos(e, "material_osteosintesis")).toBe("0");
  expect(
    psql(`select array_to_string(omitidos, ',') from public.protocolo_inicios
           where estancia_id = '${e.estanciaId}'`),
  ).toBe("rx_lesion");
  // En su primer tiempo: «Imprimir solicitud» (desemboca en su formato); y «Completar protocolo».
  await expect(f.getByText("Completar protocolo").first()).toBeVisible({ timeout: 20_000 });
  const ecg = psql(`select id from public.pendientes where estancia_id = '${e.estanciaId}'
                      and tipo = 'ecg' and estado = 'abierto'`);
  await expect(f.locator(`[id="pendiente-${ecg}"] > button`)).toHaveAccessibleName(
    /^Imprimir solicitud: Electrocardiograma/,
    { timeout: 20_000 },
  );
  await foto(page, "02-protocolo-iniciado-1280");
  // Deshacer: vuelve como estaba, sin pendientes nuevos.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(() => estancia(e), { timeout: 15_000 }).toBe("en_evolucion false");
  for (const t of ["ecg", "rx_torax", "vpo", "vpa"]) expect(abiertos(e, t)).toBe("0");
  expect(
    psql(`select count(*) from public.protocolo_inicios
           where estancia_id = '${e.estanciaId}' and deshecho_en is not null`),
  ).toBe("1");
  await ctx.close();
});

test("«Volver a pedir el protocolo» desde «Más»: lo ya pedido no se duplica", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Volver", { protocolo: true });
  // La radiografía de la lesión se cerró («no aplica»); lo demás sigue pedido.
  const rx = psql(`select id from public.pendientes where estancia_id = '${e.estanciaId}'
                     and tipo = 'rx_lesion' and estado = 'abierto'`);
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica',
          cierre_nota = 'Ya traía radiografía' where id = '${rx}'`);
  const ctx = await contexto(browser, true);
  const page = await entrar(ctx, e.j);
  const f = await ficha(page, e);
  await expect(f.locator('[data-accion-ficha="iniciar-protocolo"]')).toHaveCount(0);
  const mas = f.getByRole("button", { name: /^Más/ });
  await esperarHidratacion(mas);
  await mas.click();
  await f.getByRole("link", { name: /^Volver a pedir el protocolo/ }).click();
  const d = page.getByRole("dialog", { name: "Volver a pedir el protocolo" });
  await expect(d).toBeVisible({ timeout: 20_000 });
  for (const t of ["labs_prequirurgicos", "ecg", "rx_torax", "vpo", "vpa"]) {
    await expect(renglon(d, t)).toBeDisabled();
    await expect(renglon(d, t)).toContainText("Ya pedido");
  }
  await expect(renglon(d, "rx_lesion")).toHaveAttribute("aria-pressed", "true");
  await expect(d.locator("#f-iniciar-protocolo")).toHaveText("Volver a pedir · 1");
  await d.locator("#o-material-no").click();
  await foto(page, "03-volver-a-pedir-390");
  await d.locator("#f-iniciar-protocolo").click();
  await expect(d).toBeHidden({ timeout: 20_000 });
  await expect(page.getByText("Protocolo pedido de nuevo")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => abiertos(e, "rx_lesion"), { timeout: 15_000 }).toBe("1");
  for (const t of ["labs_prequirurgicos", "ecg", "rx_torax", "vpo", "vpa"])
    expect(abiertos(e, t)).toBe("1");
  await ctx.close();
});

test("«Pedir material de osteosíntesis»: un toque lo agrega e imprime su vale; ahí termina: «Material solicitado»", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Material", { protocolo: true });
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j);
  const f = await ficha(page, e);
  const agregar = f.getByRole("button", { name: "Agregar pendiente", exact: true });
  await esperarHidratacion(agregar);
  await agregar.click();
  const modal = page.getByRole("dialog", { name: "Agregar pendiente" });
  // n1: escrito, con su tipo.
  await agregarPendiente(modal, { texto: "Placa de compresión de 4.5 mm", tipo: "material" });
  await expect(modal).toBeHidden();
  await expect.poll(() => abiertos(e, "material_osteosintesis"), { timeout: 15_000 }).toBe("1");
  const id = psql(`select id from public.pendientes where estancia_id = '${e.estanciaId}'
                     and tipo = 'material_osteosintesis' and estado = 'abierto'`);
  const r = f.locator(`[id="pendiente-${id}"] > button`);
  await expect(r).toHaveAccessibleName(/^Imprimir solicitud: Placa de compresión de 4\.5 mm/, {
    timeout: 20_000,
  });
  await r.click();
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · Vale de material/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
    "aria-busy",
    "true",
    { timeout: 45_000 },
  );
  await foto(page, "04-vale-de-material-1280");
  // «Imprimir» abre el diálogo de impresión; con él abierto se marca sin preguntar (t2-impresion).
  const pdf = await imprimirFormato(page, hoja);
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(
    psql(
      `select formato || ' ' || (folio > 0) from public.formatos_emitidos where pendiente_id = '${id}'`,
    ),
  ).toBe("material true");
  // Ángel (6 dic): «al imprimir la hoja o al entregarla ahí se termina el pendiente, debe salir
  // como material solicitado, no es necesario recabar nada» (0642).
  await expect
    .poll(
      () =>
        psql(
          `select estado || ' · ' || coalesce(cierre_nota, '') from public.pendientes where id = '${id}'`,
        ),
      { timeout: 15_000 },
    )
    .toBe("resuelto · Material solicitado");
  // El dato queda para Quirófano: solicitado, cuándo y quién.
  expect(
    psql(`select (app.material_solicitado_de(e) ->> 'solicitado') || ' · ' ||
                 (app.material_solicitado_de(e) ->> 'modo')
            from public.estancias e where e.id = '${e.estanciaId}'`),
  ).toBe("true · impresa");
  await ctx.close();
});

test("capturas a 390: la pantalla del protocolo y la ficha en evolución", async ({ browser }) => {
  test.skip(!CAPTURAS, "Solo con CAPTURAS_T3=1");
  const e = await escenario("Paciente Prueba Capturas", { labs: true });
  const ctx = await contexto(browser, true);
  const page = await entrar(ctx, e.j);
  const f = await ficha(page, e);
  const accion = f.locator('[data-accion-ficha="iniciar-protocolo"]');
  await esperarHidratacion(accion);
  await accion.scrollIntoViewIfNeeded();
  await foto(page, "06-ficha-en-evolucion-390");
  await accion.click();
  const d = page.getByRole("dialog", { name: "Iniciar protocolo quirúrgico" });
  await expect(d).toBeVisible({ timeout: 20_000 });
  await d.locator("#o-material-si").click();
  await foto(page, "07-iniciar-protocolo-con-material-390");
  await ctx.close();
});
