import { expect, test, type Page, type Route } from "@playwright/test";
import {
  COMPUTADORA,
  TELEFONO,
  comoResidente,
  escenario,
  sinAviso,
  sinAvisoTardio,
  type Escenario,
} from "./apoyo/otro-paciente";
import { esAccion } from "./apoyo/red";
import { esperarHidratacion, recibeToques } from "./apoyo/reposo";
import { clienteAnonimo, envejecerSesion, psql, sesionesDe } from "./apoyo/supabase";

/**
 * «No se pudo» con mala red (pedido 157): lo que cierra un pendiente espera al «No se pudo» de ESE
 * pendiente, y si no se guardó se dice en cualquier pantalla, con su motivo. Datos ficticios.
 */
test.describe.configure({ timeout: 180_000 });

const NOTA = "Nota de prueba";
const aviso = (page: Page) => page.locator("[data-aviso-no-se-pudo]:visible");
const TITULO = (cama: string) => `No se guardó tu «No se pudo» de la ${cama}`;

const comunes = (e: Escenario, n = 0) =>
  psql(`select count(*) || ' ' || coalesce(max(motivo), '-') from public.pendiente_aplazamientos
         where pendiente_id = '${e.pacientes[n].pendiente}' and clase = 'no_se_pudo'`);
const delJefe = (e: Escenario) =>
  psql(`select count(*) from public.prioridad_no_se_pudo n
          join public.pendiente_prioridades r on r.id = n.prioridad_id
         where r.pendiente_id = '${e.pacientes[0].pendiente}' and n.nota = '${NOTA}'`);
const prioridad = (e: Escenario) =>
  psql(`select id from public.pendiente_prioridades
         where pendiente_id = '${e.pacientes[0].pendiente}' and retirada_en is null`);

async function comoJefe(e: Escenario, fn: string, args: object) {
  const c = clienteAnonimo();
  await c.auth.signInWithPassword({ email: e.j.correo, password: e.j.contrasena });
  const r = await c.schema("app").rpc(fn as never, args as never);
  if (r.error) throw new Error(r.error.message);
}

/** Lo que se hace con cada envío que lleve `con`, por orden; los que sobren pasan normales. */
async function envios(page: Page, con: string, ...hacer: ((r: Route) => Promise<void>)[]) {
  let n = 0;
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (!esAccion(r) || !r.postData()?.includes(con)) return ruta.fallback();
    const que = hacer[n++];
    await (que ? que(ruta) : ruta.fallback());
  });
  return () => n;
}
/** No sale del aparato. */
const sinRed = (r: Route) => r.abort("failed");
/** Llega y se guarda, pero su respuesta se pierde. */
const seGuardaCallado = async (r: Route) => {
  await r.fetch();
  await r.abort("connectionreset");
};
/** Se queda en camino hasta `soltar()`. */
function detenido() {
  let soltar = () => {};
  const suelto = new Promise<void>((ok) => (soltar = ok));
  return {
    soltar: () => soltar(),
    pasar: async (r: Route) => {
      await suelto;
      await r.continue().catch(() => {});
    },
    fallar: async (r: Route) => {
      await suelto;
      await r.abort("failed").catch(() => {});
    },
  };
}

const ir = (page: Page, ruta: string) =>
  page.evaluate(
    (x) =>
      (window as unknown as { next: { router: { push: (r: string) => void } } }).next.router.push(
        x,
      ),
    ruta,
  );
const circulo = (page: Page, e: Escenario, n = 0) =>
  page.locator(`[data-vigente="${e.pacientes[n].pendiente}"] [data-circulo]:visible`).first();

/** En el modo pendientes, con la hoja «¿Qué pasó con…?» abierta y un motivo elegido. */
async function modoConMotivo(page: Page, telefono: boolean) {
  await page.goto("/pendientes?vista=modo");
  const zona = page.locator(telefono ? "[data-modo-telefono] main" : "[data-caja=mio]");
  await esperarHidratacion(zona.locator("[data-hacer],[data-empezar]").first());
  await page.waitForTimeout(800);
  await sinAviso(page);
  const empezar = zona.locator("[data-empezar]");
  if (await empezar.isVisible()) await empezar.click();
  await expect(zona.locator("[data-hacer]").first()).toBeEnabled({ timeout: 30_000 });
  await recibeToques(page);
  await zona.locator("[data-no-ahora]").first().click();
  await page.getByRole("dialog").getByText("Sin material", { exact: true }).click();
}
const enviarComun = (page: Page) => page.getByRole("dialog").locator("[data-seguir]").click();

/** En el Resumen de piso, su prioritario tomado y la hoja «No se pudo» llena. */
async function prioritarioConMotivo(page: Page, e: Escenario) {
  await prioritarioEnPantalla(page, e, 0, () => page.goto("/hoy"));
}
async function prioritarioEnPantalla(
  page: Page,
  e: Escenario,
  n: number,
  llegar: () => Promise<unknown> = () => ir(page, "/hoy"),
) {
  await comoJefe(e, "fn_prioridad_marcar", { p_pendiente: e.pacientes[n].pendiente });
  await llegar();
  await sinAvisoTardio(page);
  // Ya es suyo si lo llevaba en la tanda del modo.
  await esperarHidratacion(
    page.locator("[data-voy-yo]:visible, [data-hecho-prioritario]:visible").first(),
  );
  await page.waitForTimeout(800);
  const voy = page.locator("[data-voy-yo]:visible").first();
  if (await voy.isVisible()) await voy.click();
  await expect(page.locator("[data-hecho-prioritario]:visible").first()).toBeEnabled();
  await page.waitForTimeout(1_500);
  await page
    .locator("[data-botones-prioritario]:visible")
    .first()
    .getByRole("button", { name: "No se pudo" })
    .click();
  await page
    .locator("[data-hoja-no-se-pudo]")
    .getByText(/material/i)
    .first()
    .click();
  await page.getByPlaceholder("Ej. está en tomografía").fill(NOTA);
}
const enviarPrioritario = (page: Page) =>
  page.getByRole("button", { name: "Avisar al jefe" }).click();
async function cerrarHoja(page: Page) {
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
}

for (const [aparato, vista] of [
  ["computadora", COMPUTADORA],
  ["teléfono", TELEFONO],
] as const) {
  const telefono = vista === TELEFONO;
  const foto = async (page: Page, nombre: string) => {
    const a = process.env.FOTOS_157;
    if (a) await page.screenshot({ path: `${a}/${nombre}-${vista.width}.png` });
  };

  test(`${aparato}: al salir del modo, «Hecho» espera al «No se pudo» de ese pendiente y a ningún otro`, async ({
    browser,
  }) => {
    const e = await escenario("solicitar_ambulancia");
    const page = await comoResidente(browser, e, vista);
    await modoConMotivo(page, telefono);
    const lento = detenido();
    const mandados = await envios(page, "sin_material", lento.pasar);
    await enviarComun(page);
    await cerrarHoja(page);
    await ir(page, "/pendientes");
    await expect(circulo(page, e)).toBeVisible({ timeout: 20_000 });
    expect(mandados()).toBe(1);
    await circulo(page, e).click();
    await circulo(page, e, 1).click();
    // El de otro paciente se guarda ya; el suyo espera, y en la pantalla ya se ve hecho.
    await expect.poll(() => e.estado(1)).toBe("resuelto");
    expect(e.estado(0)).toBe("abierto");
    await expect(circulo(page, e)).toHaveCount(0);
    lento.soltar();
    await expect.poll(() => e.estado(0)).toBe("resuelto");
    expect(comunes(e)).toBe("1 sin_material");
    await expect(aviso(page)).toHaveCount(0);
    await page.context().close();
  });

  test(`${aparato}: si el «No se pudo» falla, «Hecho» sigue su camino y el motivo se dice sin «Reintentar»`, async ({
    browser,
  }) => {
    const e = await escenario("solicitar_ambulancia");
    const page = await comoResidente(browser, e, vista);
    await modoConMotivo(page, telefono);
    const lento = detenido();
    await envios(page, "sin_material", lento.fallar, sinRed);
    await enviarComun(page);
    await cerrarHoja(page);
    await ir(page, "/pendientes");
    await circulo(page, e).click({ timeout: 20_000 });
    lento.soltar();
    await expect.poll(() => e.estado(0)).toBe("resuelto");
    await expect(aviso(page)).toContainText(TITULO("301"));
    await expect(aviso(page)).toContainText("Sin material");
    await expect(aviso(page).getByRole("button", { name: "Reintentar" })).toHaveCount(0);
    await page.context().close();
  });

  test(`${aparato}: otra persona cierra antes el prioritario y el motivo se dice, también en otra pantalla`, async ({
    browser,
  }) => {
    const e = await escenario("solicitar_ambulancia");
    const page = await comoResidente(browser, e, vista);
    await prioritarioConMotivo(page, e);
    const lento = detenido();
    await envios(page, NOTA, lento.pasar);
    await enviarPrioritario(page);
    await cerrarHoja(page);
    await e.resolver(0);
    lento.soltar();
    await expect(aviso(page)).toContainText(TITULO("301"));
    await expect(aviso(page)).toContainText(NOTA);
    await expect(aviso(page).getByRole("button", { name: "Reintentar" })).toHaveCount(0);
    await foto(page, "cerrado-por-otra");
    await ir(page, "/censo");
    await expect(page).toHaveURL(/\/censo/);
    await expect(aviso(page)).toContainText(TITULO("301"));
    await aviso(page).getByRole("button", { name: "Entendido" }).click();
    await expect(aviso(page)).toHaveCount(0);
    expect(delJefe(e)).toBe("0");
    await page.context().close();
  });

  test(`${aparato}: el prioritario sin red avisa con la hoja cerrada y «Reintentar» lo guarda una vez`, async ({
    browser,
  }) => {
    const e = await escenario("solicitar_ambulancia");
    const page = await comoResidente(browser, e, vista);
    await prioritarioConMotivo(page, e);
    const lento = detenido();
    const mandados = await envios(page, NOTA, lento.fallar, sinRed);
    await enviarPrioritario(page);
    await cerrarHoja(page);
    lento.soltar();
    await expect(aviso(page)).toContainText(TITULO("301"));
    await expect(aviso(page)).toContainText(NOTA);
    // Un solo aviso por lo mismo.
    await expect(page.getByText("No sabemos si se guardó")).toHaveCount(0);
    await foto(page, "con-reintentar");
    await ir(page, "/pendientes");
    await expect(page).toHaveURL(/\/pendientes/);
    await page.waitForTimeout(800);
    await foto(page, "en-otra-pantalla");
    await aviso(page).getByRole("button", { name: "Reintentar" }).dblclick();
    await expect(aviso(page)).toHaveCount(0);
    expect(delJefe(e)).toBe("1");
    expect(mandados()).toBe(3);
    await page.context().close();
  });
}

test("sí se guardó y se perdió la respuesta: «Reintentar» no lo repite, aunque el jefe ya lo haya atendido", async ({
  browser,
}) => {
  const e = await escenario("solicitar_ambulancia");
  const page = await comoResidente(browser, e, TELEFONO);
  await prioritarioConMotivo(page, e);
  await envios(page, NOTA, seGuardaCallado, sinRed);
  await enviarPrioritario(page);
  await cerrarHoja(page);
  await expect(aviso(page)).toContainText(TITULO("301"));
  expect(delJefe(e)).toBe("1");
  // Se lo regresa a la misma persona: la base sola aceptaría otro igual.
  await comoJefe(e, "fn_prioridad_dirigir", {
    p_prioridad: prioridad(e),
    p_para: psql(
      `select id from public.personal where servicio_id = '${e.j.servicioId}' and nombre_completo = '${e.j.residente}'`,
    ),
  });
  await aviso(page).getByRole("button", { name: "Reintentar" }).click();
  await expect(aviso(page)).toHaveCount(0);
  expect(delJefe(e)).toBe("1");
  await page.context().close();
});

test("el común que sí se guardó y se perdió su respuesta: se comprueba solo, sin aviso ni repetirlo", async ({
  browser,
}) => {
  const e = await escenario("solicitar_ambulancia");
  const page = await comoResidente(browser, e, TELEFONO);
  await modoConMotivo(page, true);
  const mandados = await envios(page, "sin_material", seGuardaCallado);
  await enviarComun(page);
  await expect(page.getByText("Anotado con tu nombre")).toBeVisible();
  await expect(aviso(page)).toHaveCount(0);
  expect(mandados()).toBe(2);
  expect(comunes(e)).toBe("1 sin_material");
  await page.context().close();
});

test("varios que fallan se ven todos, sin cama dicen de quién, y al bloquearse la sesión no quedan", async ({
  browser,
}) => {
  const e = await escenario("solicitar_ambulancia", undefined, "ABC", false, true);
  const page = await comoResidente(browser, e, TELEFONO);
  await modoConMotivo(page, true);
  await envios(page, "sin_material", sinRed, sinRed);
  await enviarComun(page);
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  // Con su hoja abierta se dice en ella; al cerrarla, en el aviso.
  await expect(aviso(page)).toHaveCount(0);
  await cerrarHoja(page);
  await expect(aviso(page)).toContainText("de quien espera en urgencias");
  await ir(page, "/pendientes");
  await prioritarioEnPantalla(page, e, 2);
  await envios(page, NOTA, sinRed, sinRed);
  await enviarPrioritario(page);
  await cerrarHoja(page);
  await expect(aviso(page)).toHaveCount(2);
  await expect(aviso(page).nth(1)).toContainText(`de ${e.pacientes[2].nombre}`);
  for (const n of [0, 1]) await expect(aviso(page).nth(n)).toBeInViewport({ ratio: 1 });
  if (process.env.FOTOS_157) await page.screenshot({ path: `${process.env.FOTOS_157}/dos.png` });
  for (const x of await sesionesDe(e.j.servicioId)) if (!x.revocada_en) envejecerSesion(x.id, 16);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page).toHaveURL(/\/desbloquear/);
  await expect(aviso(page)).toHaveCount(0);
  await expect(page.getByText(NOTA).filter({ visible: true })).toHaveCount(0);
  await page.context().close();
});
