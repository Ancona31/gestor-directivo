import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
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

// «Donadores» siempre pregunta cuántos llegaron (Ángel, 29-dic-2026; 1501): con 0 sigue abierto y guarda su
// comentario; con 1 o más se completa y la ficha dice «1 de 2». Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1280, height: 860 };

interface Caso {
  j: Jefatura;
  estancia: string;
  id: string;
}

const enApp = async (servicioId: string, nombre: string) =>
  (await dispositivoDe(servicioId, nombre)).schema("app");

/** Donadores de `paquetes`, ya con su solicitud entregada: solo falta decir cuántos llegaron. */
async function pedir(j: Jefatura, estancia: string, paquetes: number, quien = j.residente) {
  const d = await enApp(j.servicioId, quien);
  const r = await d.rpc("fn_crear_pendiente", {
    p_estancia: estancia,
    p_tipo: "donadores",
    p_datos: { paquetes },
  } as never);
  if (r.error) throw new Error(`pendiente: ${r.error.message}`);
  const { id } = r.data as { id: string };
  const s = await d.rpc("fn_pendiente_solicitar", { p_pendiente: id } as never);
  if (s.error) throw new Error(`solicitar: ${s.error.message}`);
  return id;
}

async function caso(paquetes = 2): Promise<Caso> {
  const j = await sembrarJefatura();
  const d = await enApp(j.servicioId, j.residente);
  const { data, error } = await d.rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: `Paciente Prueba Donadores ${randomUUID().slice(0, 6)}`,
    p_via_ingreso: "urgencias",
    p_nss: `96${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
    p_agregado: "1M1960OR",
    p_diagnostico_cie10: "S52.5",
    p_diagnostico_texto: "Fractura de prueba",
    p_lado: "izquierdo",
    p_cama: "301",
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_requiere_protocolo: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estancia = (data as { estancia_id: string }).estancia_id;
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
         where estancia_id = '${estancia}' and estado = 'abierto'`);
  return { j, estancia, id: await pedir(j, estancia, paquetes) };
}

async function entrar(browser: Browser, c: Caso, nombre: string, viewport = TELEFONO) {
  const ctx = await browser.newContext({
    viewport,
    hasTouch: viewport.width < 600,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(c.j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  return page;
}

async function aPendientes(page: Page) {
  await page.goto("/pendientes");
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) await enterado.click();
  const todos = page.locator('[data-filtro="todos"]');
  await esperarHidratacion(todos);
  await todos.click();
  await expect(todos).toHaveAttribute("aria-pressed", "true");
}
const circulo = (page: Page, id: string) =>
  page.locator(`[data-vigente="${id}"]`).locator("[data-circulo]");
const hojaDe = (page: Page) => page.getByRole("dialog", { name: "¿Cuántos paquetes llegaron?" });
const numero = (page: Page, n: string) => hojaDe(page).getByRole("radio", { name: n, exact: true });
const deshacer = (page: Page) => page.getByRole("button", { name: "Deshacer", exact: true });
const estado = (id: string) => psql(`select estado from public.pendientes where id = '${id}'`);
const abiertos = (estancia: string) =>
  psql(`select count(*) from public.pendientes
         where estancia_id = '${estancia}' and tipo = 'donadores' and estado = 'abierto'`);
const cuentas = (estancia: string) =>
  psql(`select coalesce(string_agg(llegaron || coalesce(':' || comentario, ''), ',' order by creado_en), '')
          from public.pendiente_donadores where estancia_id = '${estancia}' and anulado_en is null`);
async function pastilla(page: Page, c: Caso) {
  await page.goto(`/censo?paciente=${c.estancia}`);
  return page.locator("[data-donadores-ficha]");
}

for (const [equipo, viewport] of [
  ["teléfono", TELEFONO],
  ["computadora", ESCRITORIO],
] as const)
  test(`${equipo}: 1 de 2 se completa en tres toques; llega el que faltaba y dice 2 de 2`, async ({
    browser,
  }) => {
    const c = await caso();
    const page = await entrar(browser, c, c.j.residente, viewport);
    await aPendientes(page);
    await circulo(page, c.id).click();
    const hoja = hojaDe(page);
    await expect(hoja).toContainText("Se pidieron 2");
    await expect(hoja.getByLabel("Comentario (opcional)")).toHaveValue("");
    // Sin número no se guarda, y el toque no lo completó.
    await expect(hoja.locator("[data-guardar-donadores]")).toBeDisabled();
    expect(estado(c.id)).toBe("abierto");
    await numero(page, "1").click();
    await hoja.getByRole("button", { name: "Guardar 1 de 2" }).click();
    await expect(hoja).toBeHidden();
    await expect.poll(() => estado(c.id)).toBe("resuelto");
    await expect(page.getByRole("status").filter({ hasText: "Donadores · 1 de 2" })).toBeVisible();
    await expect(await pastilla(page, c)).toHaveText("Donadores: 1 de 2");

    // Lo pide otra persona: `entrar` renovó el enlace del residente y el de su primer dispositivo ya no vale.
    const otro = await pedir(c.j, c.estancia, 1, c.j.medicos[0]);
    await aPendientes(page);
    await circulo(page, otro).click();
    await numero(page, "1").click();
    await hojaDe(page).locator("[data-guardar-donadores]").click();
    await expect.poll(() => estado(otro)).toBe("resuelto");
    await expect(await pastilla(page, c)).toHaveText("Donadores: 2 de 2");
    await page.context().close();
  });

test("0 de 2: guarda el comentario y sigue abierto; «Deshacer» lo quita; «Más» admite otro número", async ({
  browser,
}) => {
  const c = await caso();
  const page = await entrar(browser, c, c.j.residente);
  await aPendientes(page);
  await circulo(page, c.id).click();
  await numero(page, "0").click();
  await hojaDe(page).getByLabel("Comentario (opcional)").fill("Vienen mañana");
  await hojaDe(page).getByRole("button", { name: "Guardar 0 de 2" }).click();
  await expect.poll(() => cuentas(c.estancia)).toBe("0:Vienen mañana");
  expect(estado(c.id)).toBe("abierto");
  await expect(circulo(page, c.id)).toBeVisible();
  // Reabierta, enseña lo que se dijo en cuanto llega la lectura.
  await circulo(page, c.id).click();
  await expect(hojaDe(page).locator("[data-ultima-cuenta]")).toContainText("Vienen mañana");
  await hojaDe(page).getByRole("button", { name: "Cancelar" }).click();
  await expect(hojaDe(page)).toBeHidden();
  // Lo deshecho ya está en la base y la pantalla aún no lo sabe: su respuesta se detiene.
  const cuenta = psql(
    `select id from public.pendiente_donadores where estancia_id = '${c.estancia}' and anulado_en is null`,
  );
  let soltar = () => {};
  const detenido = new Promise<void>((r) => (soltar = r));
  await page.route(/\/pendientes(\?|$)/, async (ruta) => {
    const respuesta = await ruta.fetch();
    if (ruta.request().postData()?.includes(cuenta)) await detenido;
    await ruta.fulfill({ response: respuesta });
  });
  await deshacer(page).click();
  await expect.poll(() => cuentas(c.estancia)).toBe("");

  // Se abre enseguida: ni un instante lo que se acaba de deshacer, ni antes ni después de leerlo.
  await circulo(page, c.id).click();
  await expect(hojaDe(page)).toBeVisible();
  expect(await hojaDe(page).locator("[data-ultima-cuenta]").count()).toBe(0);
  soltar();
  await expect(page.getByRole("status").filter({ hasText: "Se deshizo" })).toBeVisible();
  expect(await hojaDe(page).locator("[data-ultima-cuenta]").count()).toBe(0);
  await page.unrouteAll({ behavior: "wait" });
  await numero(page, "0").click();
  await hojaDe(page).getByLabel("Comentario (opcional)").fill("Vienen el lunes");
  await hojaDe(page).locator("[data-guardar-donadores]").click();
  await expect.poll(() => cuentas(c.estancia)).toBe("0:Vienen el lunes");
  const p = await pastilla(page, c);
  await expect(p).toHaveText("Donadores: 0 de 2");
  await expect(page.getByText("Vienen el lunes")).toBeVisible();

  // La siguiente vez se ve lo que se dijo; llegaron más de los pedidos.
  await aPendientes(page);
  await circulo(page, c.id).click();
  await expect(hojaDe(page).locator("[data-ultima-cuenta]")).toContainText("Vienen el lunes");
  await numero(page, "Más").click();
  await hojaDe(page).locator("[data-llegaron-escritos]").fill("3");
  await hojaDe(page).getByRole("button", { name: "Guardar 3 de 2" }).click();
  await expect.poll(() => estado(c.id)).toBe("resuelto");
  await deshacer(page).click();
  // Vuelve en otra fila (1386).
  await expect.poll(() => abiertos(c.estancia)).toBe("1");
  await expect(await pastilla(page, c)).toHaveText("Donadores: 0 de 2");
  await page.context().close();
});

test("dos personas a la vez: lo que una guardó no se pisa y la otra ve quién y cuántos", async ({
  browser,
}) => {
  const c = await caso();
  const ana = await entrar(browser, c, c.j.residente);
  const beto = await entrar(browser, c, c.j.medicos[0], ESCRITORIO);
  await Promise.all([aPendientes(ana), aPendientes(beto)]);
  await circulo(ana, c.id).click();
  await circulo(beto, c.id).click();
  await numero(ana, "0").click();
  await hojaDe(ana).getByLabel("Comentario (opcional)").fill("Vienen mañana");
  await numero(beto, "1").click();
  await hojaDe(beto).getByLabel("Comentario (opcional)").fill("Llegó uno");
  await hojaDe(ana).locator("[data-guardar-donadores]").click();
  await expect.poll(() => cuentas(c.estancia)).toBe("0:Vienen mañana");
  // La hoja abierta de Beto enseña lo de Ana y conserva lo que él ya eligió y escribió.
  await expect(hojaDe(beto).locator("[data-ultima-cuenta]")).toContainText("Vienen mañana");
  await expect(numero(beto, "1")).toBeChecked();
  await expect(hojaDe(beto).getByLabel("Comentario (opcional)")).toHaveValue("Llegó uno");
  // Eligió antes de verlo: no se guarda encima.
  await hojaDe(beto).locator("[data-guardar-donadores]").click();
  await expect(
    beto.getByRole("status").filter({ hasText: /ya anotó que llegaron 0 · Vienen mañana/ }),
  ).toBeVisible();
  expect(cuentas(c.estancia)).toBe("0:Vienen mañana");
  expect(estado(c.id)).toBe("abierto");
  // Ya con lo de Ana a la vista, el suyo sí queda.
  await expect(hojaDe(beto)).toBeHidden();
  await expect(async () => {
    if (!(await hojaDe(beto).isVisible())) await circulo(beto, c.id).click();
    await expect(hojaDe(beto).locator("[data-ultima-cuenta]")).toContainText("Vienen mañana", {
      timeout: 1_000,
    });
  }).toPass({ timeout: 20_000 });
  await numero(beto, "1").click();
  await hojaDe(beto).locator("[data-guardar-donadores]").click();
  await expect.poll(() => cuentas(c.estancia)).toBe("0:Vienen mañana,1");
  await expect.poll(() => estado(c.id)).toBe("resuelto");
  await Promise.all([ana.context().close(), beto.context().close()]);
});
