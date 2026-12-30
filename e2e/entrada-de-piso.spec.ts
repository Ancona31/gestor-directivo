import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  COMPUTADORA,
  TELEFONO,
  comoResidente,
  contexto,
  escenario,
  sinAviso,
  type Escenario,
} from "./apoyo/otro-paciente";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  clienteAnonimo,
  crearEnlacePersona,
  haySupabase,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";

/**
 * Resumen de piso con los pendientes primero (docs/especificacion/entrada-de-piso.md): cuántos
 * pacientes tienen pendientes, cuántos prioritarios faltan y un toque para entrar a hacerlos; el
 * número es el que se ve al entrar. Con CAPTURAS_ENTRADA=<carpeta> guarda las pantallas. Datos
 * ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const EN_VIVO = { timeout: 30_000 };
const APARATOS = [
  ["teléfono", TELEFONO],
  ["computadora", COMPUTADORA],
] as const;
type Aparato = (typeof APARATOS)[number][1];
const TIPOS = ["solicitar_ambulancia", "transfundir", "curacion"];

const foto = async (page: Page, nombre: string) => {
  if (!process.env.CAPTURAS_ENTRADA) return;
  await page.waitForTimeout(600);
  await page.screenshot({
    path: `${process.env.CAPTURAS_ENTRADA}/${nombre}.png`,
    fullPage: true,
  });
};
async function jefeEnLaBase(e: Escenario) {
  const c = clienteAnonimo();
  await c.auth.signInWithPassword({ email: e.j.correo, password: e.j.contrasena });
  return c;
}
async function priorizar(e: Escenario, cuantos: number) {
  const c = await jefeEnLaBase(e);
  for (const p of e.pacientes.slice(0, cuantos)) {
    const r = await c.schema("app").rpc("fn_prioridad_marcar", { p_pendiente: p.pendiente });
    if (r.error) throw new Error(r.error.message);
  }
}
async function comoJefe(browser: Browser, e: Escenario, v: Aparato) {
  const page = await contexto(browser, v);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(e.j.correo);
  await page.getByLabel("Contraseña").fill(e.j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return page;
}
async function comoMedico(browser: Browser, e: Escenario, v: Aparato) {
  const page = await contexto(browser, v);
  await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.j.medicos[0])}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  return page;
}
async function resumen(page: Page) {
  await page.goto("/hoy");
  const entrada = page.locator("[data-entrada-pendientes]");
  await esperarHidratacion(entrada.locator("[data-ir-a-pendientes]"));
  await page.waitForTimeout(1_000);
  await sinAviso(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  return entrada;
}
/** Ya en «Pendientes»: el filtro puesto y cuántos abiertos deja ver. */
async function enPendientes(page: Page, filtro: "todos" | "prioritarios", cuantos: number) {
  const f = page.locator(`[data-filtro="${filtro}"]`);
  await expect(f).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 });
  await expect(f).toContainText(String(cuantos));
}

for (const [aparato, v] of APARATOS) {
  test(`${aparato}: el residente ve el número y los prioritarios, y un toque lo lleva`, async ({
    browser,
  }) => {
    const e = await escenario(TIPOS);
    await e.actualizados();
    await priorizar(e, 2);
    const page = await comoResidente(browser, e, v);
    let entrada = await resumen(page);
    await expect(entrada.getByRole("heading")).toHaveText(/^3\s*pacientes con pendientes$/);
    await expect(entrada).toContainText("2 prioritarios por terminar");
    await expect(entrada.getByRole("button", { name: "Voy yo" })).toBeVisible();
    // Un solo botón relleno, y nada de la tarjeta «Ahora» además del panel.
    await expect(page.locator("#contenido .bg-acento-solido:visible")).toHaveCount(1);
    await expect(page.locator("[data-ahora]")).toHaveCount(1);
    await foto(page, `${aparato}-residente-con-prioritarios`);

    await entrada.locator("[data-ver-prioritarios]").click();
    await expect(page).toHaveURL(/\/pendientes\?filtro=prioritarios$/);
    await enPendientes(page, "prioritarios", 2);

    entrada = await resumen(page);
    await entrada.locator("[data-ir-a-pendientes]").click();
    await expect(page).toHaveURL(/\/pendientes$/);
    await enPendientes(page, "todos", 3);
    await page.context().close();
  });

  test(`${aparato}: sin prioritarios y sin nada`, async ({ browser }) => {
    const e = await escenario("solicitar_ambulancia", undefined, "AB");
    await e.actualizados();
    const page = await comoResidente(browser, e, v);
    const entrada = await resumen(page);
    await expect(entrada.getByRole("heading")).toHaveText(/^2\s*pacientes con pendientes$/);
    await expect(entrada).toContainText("Sin prioritarios");
    // El modo pendientes sigue, en tono suave.
    const modo = page.getByRole("link", { name: "Entrar a modo pendientes" });
    if (await modo.count()) await expect(modo).not.toHaveClass(/bg-acento-solido/);
    await expect(page.locator("#contenido .bg-acento-solido:visible")).toHaveCount(1);
    await foto(page, `${aparato}-residente-sin-prioritarios`);

    // Otra persona termina uno: la cuenta baja sola, en singular.
    await e.resolver(0);
    await expect(entrada.getByRole("heading")).toHaveText(/^1\s*paciente con pendientes$/, EN_VIVO);
    await e.resolver(1);
    await expect(entrada).toContainText("Ningún paciente con pendientes", EN_VIVO);
    await expect(page.getByRole("region", { name: "Pendientes del piso" })).toHaveCount(0);
    await expect(page.getByText("Piso al corriente")).toHaveCount(0);
    await foto(page, `${aparato}-residente-sin-pendientes`);
    await page.context().close();
  });

  test(`${aparato}: el jefe y el médico de base, en dos líneas; el médico entra con todos`, async ({
    browser,
  }) => {
    const e = await escenario(TIPOS);
    // Uno es del médico de base: sin el filtro, «Pendientes» le abriría en «Míos».
    psql(`update public.estancias set medico_tratante_id = (
            select id from public.personal
             where servicio_id = '${e.j.servicioId}' and nombre_completo = '${e.j.medicos[0]}')
           where id = '${e.pacientes[0].id}'`);
    await priorizar(e, 1);
    for (const [quien, entrar] of [
      ["jefe", comoJefe],
      ["medico-de-base", comoMedico],
    ] as const) {
      const page = await entrar(browser, e, v);
      let entrada = await resumen(page);
      await expect(entrada).toContainText("3 pacientes con pendientes");
      await expect(entrada).toContainText("1 prioritario por terminar");
      await expect(entrada).toContainText("301 · A quien lo tome");
      await expect(entrada.getByRole("button")).toHaveCount(0);
      await foto(page, `${aparato}-${quien}-con-prioritarios`);
      await entrada.locator("[data-ver-prioritarios]").click();
      await enPendientes(page, "prioritarios", 1);
      entrada = await resumen(page);
      await entrada.locator("[data-ir-a-pendientes]").click();
      await enPendientes(page, "todos", 3);
      await page.context().close();
    }
  });
}

for (const entre of [200, 600])
  test(`teléfono: dos toques en el último «Hecho» a ${entre} ms no se van a Pendientes`, async ({
    browser,
  }) => {
    const e = await escenario(TIPOS);
    await e.actualizados();
    await priorizar(e, 1);
    const page = await comoResidente(browser, e, TELEFONO);
    const entrada = await resumen(page);
    await entrada.getByRole("button", { name: "Voy yo" }).click();
    const hecho = entrada.locator("[data-hecho-prioritario]");
    await expect(hecho).toBeEnabled(EN_VIVO);
    await page.waitForTimeout(2_500);
    const c = (await hecho.boundingBox())!;
    const [x, y] = [c.x + c.width / 2, c.y + c.height / 2];
    // Al quitarse el panel, «Ir a Pendientes» sube a donde estaba «Hecho».
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(entre);
    await page.touchscreen.tap(x, y);
    await expect.poll(() => e.estado(0)).toBe("resuelto");
    await page.waitForTimeout(1_500);
    await expect(page).toHaveURL(/\/hoy$/);
    expect([e.estado(1), e.estado(2)]).toEqual(["abierto", "abierto"]);
    await expect(entrada).toContainText("Sin prioritarios");
    await page.context().close();
  });
