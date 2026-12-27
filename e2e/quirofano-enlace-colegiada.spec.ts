import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { entrarModerador } from "./apoyo/dos-personas";
import { entrarJefe, sembrarMiServicio, uuid, type Escenario } from "./apoyo/mi-servicio-bloques";
import { perderLaSiguienteRespuesta } from "./apoyo/red";
import { conRelojDeLaOficial, ponerHora } from "./apoyo/reloj-oficial";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * El enlace semanal de la colegiada (1415), siempre el mismo:
 *  1. Antes del cierre no enseña nada; al autorizarse aparece solo, y la semana que termina deja de verse. Con dos
 *     semanas autorizadas abre la primera y se puede elegir la otra. Al taparse y volver, se sigue donde se estaba.
 *  2. Apagarlo y encenderlo no lo cambia; cambiarlo por otro, sí. La página abierta se tapa sola.
 *  3. Al quitar a alguien o a un moderador, «Cambiar también el enlace» sale marcado; con dos moderadores o sin respuesta, se dice
 *     cómo quedó y nada se hace dos veces.
 * Datos ficticios. Nada depende del día ni de la hora en que corra. CAPTURAS_ENLACE=<carpeta> guarda las pantallas.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
const CAPTURAS = process.env.CAPTURAS_ENLACE ?? "";
const ACTAS = "/colegiada/actas";
const PERSONAS = "/colegiada/personas";
const COMPUTADORA = { width: 1280, height: 900 };
const CELULAR = { width: 390, height: 844 };

test.beforeAll(() => conRelojDeLaOficial());
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const hoja = (p: Page) => p.locator("[data-hoja-compartir]");
async function abrirHoja(p: Page) {
  await p.goto(ACTAS);
  await p.locator("[data-abrir-compartir]").click();
  await expect(hoja(p).locator("[data-cambiar-dia]")).toBeVisible();
}
const direccion = async (p: Page) =>
  new URL((await p.locator("[data-ver-publica]").getAttribute("href"))!).pathname;
async function cambiar(p: Page) {
  await p.locator("[data-cambiar-dia]").click();
  await p.getByRole("button", { name: "Cambiar", exact: true }).click();
}

/** La semana `s` (0: la que siembra el escenario), de lunes a viernes, autorizada o no. */
function semana(e: Escenario, s: number, autorizada: boolean) {
  const cierre = autorizada ? [`now()`, `'${e.jefePersonal}'`] : ["null", "null"];
  psql(`delete from public.colegiada_ciclos
         where unidad_id = '${e.unidadId}' and semana = '${e.dia(7 * s)}';
        insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en,
                                             limite_en, cerrada_en, cerrada_por)
        select j.unidad_id, j.servicio_id, j.id, '${e.dia(7 * s)}', daterange('${e.dia(7 * s)}', '${e.dia(7 * s + 5)}'),
               now() - interval '3 hours', now() - interval '2 hours', now() + interval '1 hour', ${cierre.join(", ")}
          from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null`);
}
const autorizar = (e: Escenario, s: number) =>
  psql(`update public.colegiada_ciclos set cerrada_en = now(), cerrada_por = '${e.jefePersonal}'
         where unidad_id = '${e.unidadId}' and semana = '${e.dia(7 * s)}'`);
/** Alguien de la colegiada, sin PIN todavía. */
function persona(e: Escenario, nombre: string) {
  const id = uuid(
    psql(`with p as (
            insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
            values ('${e.unidadId}', '${e.servicioId}', 'colegiada_medico', '${nombre}')
            returning id, unidad_id, servicio_id, tipo)
          insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
          select id, unidad_id, servicio_id, tipo, 'Urología' from p returning personal_id`),
  );
  return { nombre, activa: () => psql(`select activo from public.personal where id = '${id}'`) };
}
/** Cuántos enlaces ha habido y cuántos siguen encendidos. */
const enlaces = (e: Escenario) =>
  psql(`select count(*), count(*) filter (where cambiado_en is null and apagado_en is null)
          from privado.programacion_enlaces where unidad_id = '${e.unidadId}' and que = 'colegiada'`);

async function anonimo(browser: Browser, viewport = CELULAR, userAgent?: string) {
  const ctx = await browser.newContext({
    viewport,
    ...(userAgent ? { userAgent } : {}),
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return ctx.newPage();
}
const inactivo = (p: Page) => p.getByRole("heading", { name: "Este enlace no está activo" });
const ficha = (p: Page) => p.getByRole("region", { name: /Datos de la cirugía/ });
const ver = (p: Page, estado: "hidden" | "visible") =>
  p.evaluate((x) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => x });
    document.dispatchEvent(new Event("visibilitychange"));
  }, estado);

async function revisar(p: Page, nombre: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await p.emulateMedia({ colorScheme });
    await p.waitForTimeout(400);
    if (CAPTURAS) {
      mkdirSync(CAPTURAS, { recursive: true });
      await p.screenshot({ path: `${CAPTURAS}/colegiada-${nombre}-${colorScheme}.png` });
    }
    expect(await colisiones(p), `${nombre} · ${colorScheme}`).toEqual([]);
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `${nombre}: sin desplazamiento lateral`,
    ).toBe(true);
  }
  await p.emulateMedia({ colorScheme: "light" });
}

test("siempre la misma dirección: antes del cierre nada, aparece sola y cada semana termina", async ({
  page,
  browser,
}) => {
  const e = await sembrarMiServicio();
  psql(`update public.programaciones_quirofano set estado = 'programada'
         where unidad_id = '${e.unidadId}' and liberada_en is null`);
  semana(e, 0, false);
  ponerHora(e.unidadId, e.dia(0), "07:00");
  await page.setViewportSize(COMPUTADORA);
  await entrarJefe(page, e.j);
  await page.goto(ACTAS);
  const fila = page.locator("[data-enlace-publico]");
  await expect(fila).toContainText("Aún no se crea");
  await abrirHoja(page);
  await expect(hoja(page)).toContainText("antes del cierre no muestra nada");
  await expect(hoja(page)).toContainText("dejan de servir: hay que repartir el nuevo");
  await expect(fila).toContainText("Encendido, siempre el mismo");
  const ruta = await direccion(page);
  expect(ruta).toMatch(/^\/programacion\/[A-Za-z0-9_-]{43}$/);
  await revisar(page, "1280-hoja");
  await page.setViewportSize(CELULAR);
  // Con las letras más anchas que le pueden tocar, la dirección no se parte a media palabra.
  await hoja(page)
    .locator(".po-url span")
    .last()
    .evaluate((n) => (n.firstChild!.nodeValue = "WWWW…"));
  await revisar(page, "390-hoja");
  await page.setViewportSize(COMPUTADORA);

  const pub = await anonimo(browser);
  const r = await pub.goto(ruta);
  for (const [nombre, valor] of [
    ["cache-control", "no-store"],
    ["x-robots-tag", "noindex"],
    ["referrer-policy", "no-referrer"],
    ["x-frame-options", "DENY"],
  ])
    expect(r!.headers()[nombre], nombre).toContain(valor);
  await expect(pub.getByRole("heading", { level: 1 })).toHaveText(
    "La colegiada de esta semana aún no está autorizada",
  );
  await revisar(pub, "390-antes");
  // Se autoriza: aparece sola, sin recargar; los datos nunca vienen en el código de la página.
  autorizar(e, 0);
  await expect(pub.getByRole("heading", { name: "Programación quirúrgica" })).toBeVisible({
    timeout: 30_000,
  });
  expect(await (await pub.request.get(ruta)).text()).not.toContain("Rosa");

  // Se abre una cirugía de otro día; al salir de la página no queda nada, y al volver sigue en la misma.
  await pub.getByRole("button", { name: "Día siguiente" }).click();
  await pub.getByText(/Rosa/).first().click();
  await expect(ficha(pub)).toContainText("Rosa");
  await revisar(pub, "390-ficha");
  await ver(pub, "hidden");
  await expect(pub.locator("main")).not.toContainText("Rosa");
  await ver(pub, "visible");
  await expect(ficha(pub)).toContainText("Rosa");
  // Solo lectura: ni un campo para escribir.
  await expect(pub.locator("input, textarea, form")).toHaveCount(0);

  // Otra semana autorizada: la misma dirección abre la primera y deja elegir.
  semana(e, 1, true);
  const semanas = pub.getByRole("radiogroup", { name: "Semana" });
  await expect(semanas.getByRole("radio")).toHaveCount(2, { timeout: 30_000 });
  await expect(ficha(pub)).toContainText("Rosa");
  await expect(semanas.getByRole("radio").first()).toBeChecked();
  await semanas.getByRole("radio").last().click();
  await expect(pub.locator("main")).not.toContainText("Rosa");
  await revisar(pub, "390-dos-semanas");
  // Termina la primera: solo queda la otra. Termina la otra: nada, y la dirección sigue siendo la misma.
  await semanas.getByRole("radio").first().click();
  ponerHora(e.unidadId, e.dia(5), "00:01");
  await expect(semanas).toHaveCount(0, { timeout: 30_000 });
  await expect(pub.locator("main")).not.toContainText("Rosa");
  ponerHora(e.unidadId, e.dia(12), "00:01");
  await expect(pub.getByRole("heading", { level: 1 })).toHaveText(/aún no está autorizada/, {
    timeout: 30_000,
  });
  ponerHora(e.unidadId, e.dia(0), "07:00");

  // Apagarlo tapa la página abierta; encenderlo devuelve el mismo.
  await expect(pub.getByRole("heading", { name: "Programación quirúrgica" })).toBeVisible({
    timeout: 30_000,
  });
  await abrirHoja(page);
  await page.locator("[data-apagar-dia]").click();
  await expect(inactivo(pub)).toBeVisible({ timeout: 30_000 });
  await expect(fila).toContainText("Apagado");
  await page.locator("[data-encender-dia]").click();
  await expect(page.locator("[data-ver-publica]")).toBeVisible();
  expect(await direccion(page)).toBe(ruta);
  await pub.goto(ruta);
  await expect(pub.getByRole("heading", { name: "Programación quirúrgica" })).toBeVisible();
  // Cambiarlo por otro: el de antes se tapa y no vuelve; el nuevo abre.
  await cambiar(page);
  await expect(hoja(page)).toContainText("Enlace nuevo");
  const nueva = await direccion(page);
  expect(nueva).not.toBe(ruta);
  await expect(inactivo(pub)).toBeVisible({ timeout: 30_000 });
  await pub.goto(nueva);
  await expect(pub.getByRole("heading", { name: "Programación quirúrgica" })).toBeVisible();

  // Al robot de la vista previa y a un buscador, solo el título.
  const robot = await anonimo(browser, CELULAR, "WhatsApp/2.23.20.0");
  await robot.goto(nueva);
  await expect(robot.locator("[data-vista-previa]")).toHaveText("Programación quirúrgica");
  const api = await robot.request.post("/api/quirofano/programacion", {
    data: { token: nueva.split("/")[2], que: "programacion" },
  });
  expect(await api.json()).toEqual({ programacion: { estado: "no_disponible" } });
});

test("dos moderadores: al quitar a alguien también se cambia el enlace, y se dice cómo quedó", async ({
  page,
  browser,
}) => {
  const e = await sembrarMiServicio();
  const [uno, dos, tres, cuatro] = ["Uno", "Dos", "Tres", "Cuatro"].map((n) =>
    persona(e, `Dra. Prueba ${n}`),
  );
  await page.setViewportSize(COMPUTADORA);
  await entrarJefe(page, e.j);
  const b = await entrarModerador(browser, COMPUTADORA, e);
  await abrirHoja(page);
  const primera = await direccion(page);

  const alerta = (p: Page) => p.getByRole("alertdialog");
  const casilla = (p: Page) =>
    alerta(p).getByRole("checkbox", { name: "Cambiar también el enlace" });
  const pedirQuitar = async (p: Page, nombre: string) => {
    await p.goto(PERSONAS);
    await p.locator(".pe-renglon", { hasText: nombre }).click();
    await p.getByRole("button", { name: "Quitar de la colegiada" }).click();
    await expect(casilla(p)).toBeChecked();
  };
  const quitar = (p: Page) =>
    alerta(p).getByRole("button", { name: "Quitar", exact: true }).click();
  const dice = (p: Page, texto: RegExp) =>
    expect(p.getByRole("status").filter({ hasText: texto }).last()).toBeVisible({
      timeout: 15_000,
    });

  // Marcada: sale uno nuevo en el mismo toque.
  await pedirQuitar(page, uno.nombre);
  await expect(alerta(page)).toContainText("hay que repartir el nuevo");
  await revisar(page, "1280-quitar");
  await quitar(page);
  await dice(page, /Se quitó a Dra\. Prueba Uno[\s\S]*El enlace cambió: reparte el nuevo/);
  expect(uno.activa()).toBe("f");
  expect(enlaces(e)).toBe("2|1");
  await abrirHoja(page);
  const segunda = await direccion(page);
  expect(segunda).not.toBe(primera);

  // Desmarcada: el mismo.
  await pedirQuitar(page, dos.nombre);
  await casilla(page).uncheck();
  await quitar(page);
  await dice(page, /Se quitó a Dra\. Prueba Dos/);
  expect(dos.activa()).toBe("f");
  expect(enlaces(e)).toBe("2|1");

  // Con la pregunta abierta, la otra persona ya cambió el enlace: se quita, no se cambia otra vez y se dice quién fue.
  await pedirQuitar(page, tres.nombre);
  await abrirHoja(b.page);
  await cambiar(b.page);
  await expect(hoja(b.page)).toContainText("Enlace nuevo");
  await quitar(page);
  await dice(page, /Se quitó a Dra\. Prueba Tres[\s\S]*Del enlace: Lo cambió por otro/);
  expect(tres.activa()).toBe("f");
  expect(enlaces(e)).toBe("3|1");

  // Se pierde la respuesta: se quitó y el enlace cambió una sola vez; se dice así.
  await pedirQuitar(page, cuatro.nombre);
  await pedirQuitar(b.page, cuatro.nombre);
  const perdida = await perderLaSiguienteRespuesta(page, `"movimiento"`);
  await quitar(page);
  await perdida.ocurrio;
  await dice(page, /Se quitó a Dra\. Prueba Cuatro[\s\S]*El enlace cambió: reparte el nuevo/);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  expect(cuatro.activa()).toBe("f");
  expect(enlaces(e)).toBe("4|1");
  // La otra persona, con lo de antes a la vista: ya estaba quitada, el enlace no se vuelve a mover y se dice quién.
  await quitar(b.page);
  await dice(b.page, /Ya se había quitado a Dra\. Prueba Cuatro/);
  expect(enlaces(e)).toBe("4|1");

  // Cambiar y perder la respuesta; al repetir contesta como la primera vez, sin cambiarlo dos veces.
  await abrirHoja(page);
  const otra = await perderLaSiguienteRespuesta(page, `"accion":"cambiar"`);
  await cambiar(page);
  await otra.ocurrio;
  await expect(hoja(page).getByRole("status")).toContainText("No sabemos si");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await cambiar(page);
  await expect(hoja(page).getByRole("status")).toContainText("Enlace nuevo");
  expect(enlaces(e)).toBe("5|1");
  // Uno lo apaga; el otro, que lo veía encendido, no lo enciende ni lo cambia sin saberlo.
  await abrirHoja(b.page);
  await page.locator("[data-apagar-dia]").click();
  await expect(page.locator("[data-encender-dia]")).toBeVisible();
  await cambiar(b.page);
  await expect(hoja(b.page).getByRole("status")).toContainText("Lo apagó");
  expect(enlaces(e)).toBe("5|0");
});

test("quitar a un moderador: también se ofrece cambiar el enlace, y se dice cómo quedó", async ({
  page,
}) => {
  const e = await sembrarMiServicio();
  const [uno, dos] = [e.j.medicos[1], e.j.medicos[2]];
  for (const nombre of [uno, dos])
    psql(`insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
          select unidad_id, servicio_id, id, servicio_id from public.personal
           where servicio_id = '${e.servicioId}' and nombre_completo = '${nombre}'`);
  const moderan = () =>
    psql(`select count(*) from public.moderadores_colegiada
           where unidad_id = '${e.unidadId}' and anulado_en is null`);
  await page.setViewportSize(COMPUTADORA);
  await entrarJefe(page, e.j);
  await abrirHoja(page);
  const primera = await direccion(page);

  const alerta = page.getByRole("alertdialog");
  const casilla = alerta.getByRole("checkbox", { name: "Cambiar también el enlace" });
  const pedirQuitar = async (nombre: string) => {
    await page.goto("/colegiada");
    await page.getByRole("button", { name: `Acciones para ${nombre}` }).click();
    await page.getByRole("menuitem", { name: "Quitar moderador" }).click();
    await expect(casilla).toBeChecked();
  };
  const dice = (texto: RegExp) =>
    expect(page.getByRole("status").filter({ hasText: texto }).last()).toBeVisible({
      timeout: 15_000,
    });

  await pedirQuitar(uno);
  await revisar(page, "1280-quitar-moderador");
  await alerta.getByRole("button", { name: "Quitar", exact: true }).click();
  await dice(/ya no modera[\s\S]*El enlace cambió: reparte el nuevo/);
  expect(moderan()).toBe("1");
  expect(enlaces(e)).toBe("2|1");

  // Desmarcada: se quita y el enlace queda igual.
  await pedirQuitar(dos);
  await casilla.uncheck();
  await alerta.getByRole("button", { name: "Quitar", exact: true }).click();
  await dice(/ya no modera/);
  expect(moderan()).toBe("0");
  expect(enlaces(e)).toBe("2|1");
  await abrirHoja(page);
  expect(await direccion(page)).not.toBe(primera);
});
