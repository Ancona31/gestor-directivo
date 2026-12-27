import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { retenerCanal } from "./apoyo/canal";
import { guardarCaptura } from "./apoyo/captura";
import { colisiones } from "./apoyo/colisiones";
import {
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Q4A · Ciclo de la colegiada (Configuración › Colegiada y el encabezado del ciclo), contra el
 * Supabase local con datos ficticios. Maqueta: quirofano-colegiada.html (`vConfig`, `momInfo`).
 * Cada prueba siembra su propio hospital (unidad nueva) y lo estrena; el jefe titular del servicio
 * anfitrión es moderador de fábrica.
 *
 * Sin depender de la hora: la junta se pone (por psql) en un día distinto de hoy, para que la tarea
 * programada (cada minuto) no abra nada sola mientras corre la prueba; el ciclo se abre con
 * «Abrir la carga ahora».
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);

const RUTA = "/quirofano/configuracion/colegiada";
const CAPTURAS = "docs/capturas/q4a-ciclo-colegiada";

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

const unidadDe = (servicioId: string) =>
  psql(`select unidad_id from public.servicios where id = '${servicioId}'`);

/** Estrena el quirófano (primera visita) y deja la junta fuera de hoy. */
async function estrenar(page: Page, j: Jefatura): Promise<string> {
  await page.goto("/quirofano/configuracion");
  await expect(page).toHaveURL(/\/servicios\?primera=1$/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page).toHaveURL(/\/servicios$/);
  const u = unidadDe(j.servicioId);
  fueraDeHoy(u);
  return u;
}

/**
 * Las juntas de la unidad, en un día de lunes a viernes distinto de hoy (en la zona de la unidad):
 * su ventana de esta semana queda entera antes o después de ahora y la tarea no abre nada sola.
 * Si la tarea (cada minuto) alcanzó a abrir sola el ciclo de la junta de fábrica (jueves de 12:00 a
 * 15:00) entre el estreno y este cambio, se retira: con él, un jueves a mediodía la prueba nacía «en
 * sesión». Con el candado de la tarea, para que no abra otro con la junta vieja mientras tanto.
 */
function fueraDeHoy(u: string) {
  psql(
    `select pg_advisory_xact_lock(hashtextextended('colegiada_ciclos:${u}', 0));
     update public.colegiada_juntas
        set dia_semana = (extract(isodow from app.hoy_de_la_unidad('${u}'))::int % 5) + 1,
            apertura = 'dia', apertura_hora = '08:00',
            apertura_dia = (extract(isodow from app.hoy_de_la_unidad('${u}'))::int % 5) + 1
      where unidad_id = '${u}' and quitada_en is null;
     delete from public.colegiada_ciclos
      where unidad_id = '${u}' and abierta_por is null and cerrada_en is null`,
  );
}

const ciclo = (page: Page) => page.getByRole("region", { name: "Ciclo de la colegiada" });
const fase = (page: Page) => ciclo(page).locator(".qc-fase");
// El aviso (no los contadores de la configuración de la mesa, que también son «status»).
const aviso = (page: Page) =>
  page.getByRole("status").and(page.locator(":not(output)")).filter({ hasText: /\S/ }).last();

test.describe("escritorio 1280", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("configura las juntas, pausa, y lleva el ciclo de la carga al cierre", async ({ page }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    const u = await estrenar(page, j);
    await page.goto(RUTA);
    // La ruta de antes lleva a Configuración › Quirófano › Colegiada (entrega 2A; desde el 19-dic,
    // un solo grupo con la mesa).
    await expect(page).toHaveURL(/\/configuracion\/quirofano\/colegiada$/);
    await expect(page.getByRole("heading", { level: 1, name: "Colegiada" })).toBeVisible();
    // De fábrica: una junta, sin ciclo abierto todavía.
    await expect(fase(page)).toHaveText("Por abrir");
    await expect(ciclo(page)).toContainText("La carga abre");
    await expect(page.getByRole("group", { name: "La junta", exact: true })).toBeVisible();
    await expect(page.getByLabel("Días que reparte")).toHaveValue("sig");
    // El detalle va en la burbuja de la «i».
    await ciclo(page).getByRole("button", { name: "Por abrir" }).click();
    await expect(page.getByRole("tooltip")).toContainText("Cada servicio carga lo suyo");
    await page.keyboard.press("Escape");

    // Cambiar la hora: se guarda al elegir.
    await page.getByLabel("Hora de la junta").selectOption("11:00");
    await expect(aviso(page)).toContainText("Guardado");
    expect(
      psql(`select to_char(hora, 'HH24:MI') from public.colegiada_juntas where unidad_id = '${u}'`),
    ).toBe("11:00");
    await page.getByLabel("Hora límite para cerrar").selectOption("14:00");
    await expect
      .poll(() =>
        psql(
          `select to_char(limite_hora, 'HH24:MI') from public.colegiada_juntas where unidad_id = '${u}'`,
        ),
      )
      .toBe("14:00");
    await expect(page.getByLabel("Días que reparte")).toBeEnabled();

    // Otra junta: primero se deja libre el fin de semana.
    await page.getByLabel("Días que reparte").selectOption("lv");
    await expect(page.getByLabel("Días que reparte")).toHaveValue("lv");
    await page.getByRole("button", { name: "Agregar otra junta" }).click();
    await expect(page.getByRole("group", { name: "Junta 2", exact: true })).toBeVisible();
    await expect(
      page.getByRole("group", { name: "Junta 2", exact: true }).getByLabel("Días que reparte"),
    ).toHaveValue("propio");
    expect(
      psql(
        `select string_agg(rango_dias::text, ' ' order by orden) from public.colegiada_juntas
          where unidad_id = '${u}' and quitada_en is null`,
      ),
    ).toBe("{0,1,2,3,4} {5,6}");
    await page
      .getByRole("group", { name: "Junta 2", exact: true })
      .getByRole("button", { name: "Quitar" })
      .click();
    await expect(page.getByRole("group", { name: "Junta 2", exact: true })).toHaveCount(0);
    await page.getByLabel("Días que reparte").selectOption("sig");
    await expect(aviso(page)).toContainText("Guardado");

    // Pausa por tiempo indefinido.
    await page.getByRole("switch", { name: /Pausar por tiempo indefinido/ }).click();
    await expect(fase(page)).toHaveText("En pausa");
    await expect(ciclo(page).getByRole("button", { name: "Reanudar" })).toBeVisible();
    await ciclo(page).getByRole("button", { name: "Reanudar" }).click();
    await expect(fase(page)).toHaveText("Por abrir");

    // Abrir la carga antes → carga preliminar.
    await ciclo(page).getByRole("button", { name: "Abrir la carga ahora" }).click();
    await expect(fase(page)).toHaveText("Carga preliminar");
    await expect(ciclo(page)).toContainText("La junta es");
    await expect(ciclo(page)).toContainText("Cubre lunes");
    expect(
      psql(
        `select count(*) || ' ' || bool_and(abierta_manual) from public.colegiada_ciclos
          where unidad_id = '${u}' and cerrada_en is null`,
      ),
    ).toBe("1 true");
    await guardarCaptura(page, `${CAPTURAS}/1280-carga`);

    // Mover la junta: el límite se corre igual.
    await ciclo(page).getByRole("button", { name: "Mover la junta" }).click();
    const dialogo = page.getByRole("dialog", { name: "Mover la junta" });
    await dialogo.getByLabel("Hora").fill("10:30");
    await expect(dialogo).toContainText("La hora límite para cerrar pasa a las 13:30");
    await dialogo.getByRole("button", { name: "Mover", exact: true }).click();
    await expect(dialogo).toBeHidden();
    await expect(ciclo(page)).toContainText("a las 10:30");

    // Iniciar la junta → en sesión; cerrar → cerrada.
    await ciclo(page).getByRole("button", { name: "Iniciar la junta" }).click();
    await page.getByRole("button", { name: "Sí, iniciar" }).click();
    await expect(fase(page)).toHaveText("En sesión");
    await guardarCaptura(page, `${CAPTURAS}/1280-en-sesion`);
    await ciclo(page).getByRole("button", { name: "Cerrar colegiada" }).click();
    const alerta = page.getByRole("alertdialog");
    await expect(alerta).toContainText("No hay cirugías propuestas");
    await alerta.getByRole("button", { name: "Cerrar", exact: true }).click();
    await expect(fase(page)).toHaveText("Cerrada");
    expect(
      psql(
        `select count(*) from public.colegiada_ciclos where unidad_id = '${u}' and cerrada_en is not null`,
      ),
    ).toBe("1");

    // En /colegiada el moderador ve el mismo encabezado, con sus controles, y (plegados) los días
    // y horas de la junta: el moderador que no es jefe los edita ahí (E4A).
    await page.goto("/colegiada");
    await expect(fase(page)).toHaveText("Cerrada");
    // Con el quirófano estrenado la lista de personas es una sola (Personas): /colegiada ya no
    // trae la suya, sino el acceso a esa lista; los moderadores siguen aquí.
    await expect(page.getByRole("region", { name: "Personas de la colegiada" })).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "Colegiada en Quirófano" }).getByRole("link", {
        name: /^Personas/,
      }),
    ).toHaveAttribute("href", "/colegiada/personas");
    await expect(page.getByText("Moderadores", { exact: true })).toBeVisible();
    const plegado = page.getByRole("button", { name: /Días y horas de la junta/ });
    await expect(plegado).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByLabel("Hora de la junta")).toHaveCount(0);
    await plegado.click();
    await expect(plegado).toHaveAttribute("aria-expanded", "true");
    await page.getByLabel("Hora de la junta").selectOption("10:00");
    await expect(aviso(page)).toContainText("Guardado");
    await expect
      .poll(() =>
        psql(
          `select count(*) from public.colegiada_juntas
            where unidad_id = '${u}' and quitada_en is null and to_char(hora, 'HH24:MI') = '10:00'`,
        ),
      )
      .toBe("1");
  });

  test("otra sesión ve el cambio sin recargar", async ({ browser, page }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await estrenar(page, j);
    await page.goto(RUTA);
    const otro = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await otro.context().setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
    await entrarJefe(otro, j);
    await otro.goto(RUTA);
    await expect(fase(otro)).toHaveText("Por abrir");
    // Se nota que la otra sesión ya oye el canal antes de cambiar nada.
    await otro.waitForTimeout(1500);
    await page.getByRole("switch", { name: /Pausar por tiempo indefinido/ }).click();
    await expect(fase(page)).toHaveText("En pausa");
    await expect(fase(otro)).toHaveText("En pausa", { timeout: 15_000 });
    await otro.close();
  });

  test("/colegiada: lo que cambia justo antes de quedar conectada en vivo se ve sin recargar", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    const u = await estrenar(page, j);
    const canal = await retenerCanal(page, "/colegiada");
    await page.goto("/colegiada");
    await expect(fase(page)).toHaveText("Por abrir");
    await canal.union;
    psql(
      `insert into public.colegiada_pausas (unidad_id, servicio_id, pausada_por)
       select unidad_id, servicio_id, id from public.personal
        where unidad_id = '${u}' and servicio_id = '${j.servicioId}' and tipo = 'jefe'`,
    );
    canal.soltar();
    await expect(fase(page)).toHaveText("En pausa", { timeout: 15_000 });
  });
});

// ── Sin elementos encimados a 1440, 1280, 820, 390 y 320; claro y oscuro ──────────────────────

async function contexto(browser: Browser, ancho: number, oscuro: boolean) {
  const telefono = ancho < 600;
  const { userAgent } = devices["iPhone 15"];
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 },
    colorScheme: oscuro ? "dark" : "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    ...(telefono ? { userAgent, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
  });
  return ctx.newPage();
}

test("sin elementos encimados ni recortados en ningún tamaño, claro y oscuro", async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const j = await sembrarJefatura();
  const preparar = await contexto(browser, 1280, false);
  await entrarJefe(preparar, j);
  const u = await estrenar(preparar, j);
  // Dos juntas y un ciclo abierto: lo más cargado de la pantalla.
  await preparar.goto(RUTA);
  await preparar.getByLabel("Días que reparte").selectOption("lv");
  await expect(preparar.getByLabel("Días que reparte")).toHaveValue("lv");
  await preparar.getByRole("button", { name: "Agregar otra junta" }).click();
  await expect(preparar.getByRole("group", { name: "Junta 2", exact: true })).toBeVisible();
  fueraDeHoy(u);
  await preparar.reload();
  await ciclo(preparar).getByRole("button", { name: "Abrir la carga ahora" }).click();
  await expect(fase(preparar)).toHaveText("Carga preliminar");
  await preparar.context().close();
  const fallas: string[] = [];
  for (const ancho of [1440, 1280, 820, 390, 320])
    for (const oscuro of [false, true]) {
      const page = await contexto(browser, ancho, oscuro);
      await entrarJefe(page, j);
      await page.goto(RUTA);
      await expect(fase(page)).toHaveText("Carga preliminar");
      await page.waitForTimeout(350);
      for (const f of await colisiones(page))
        fallas.push(`${ancho}${oscuro ? " oscuro" : ""} colegiada: ${f}`);
      // Las cinco pestañas: cada nombre cabe en la suya (en lo angosto, la barra se desplaza).
      const apretadas = await page
        .locator(".cq-pestana")
        .evaluateAll((ps) =>
          ps.filter((p) => p.scrollWidth > p.clientWidth + 1).map((p) => p.textContent),
        );
      for (const p of apretadas)
        fallas.push(`${ancho}${oscuro ? " oscuro" : ""}: la pestaña «${p}» no cabe`);
      // Sin desplazamiento de lado.
      const lado = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (lado > 1)
        fallas.push(`${ancho}${oscuro ? " oscuro" : ""}: se sale ${lado} px a lo ancho`);
      await guardarCaptura(page, `${CAPTURAS}/${ancho}-${oscuro ? "oscuro" : "claro"}`);
      // «Mover la junta» abierto.
      await ciclo(page).getByRole("button", { name: "Mover la junta" }).click();
      await expect(page.getByRole("dialog", { name: "Mover la junta" })).toBeVisible();
      await page.waitForTimeout(450);
      for (const f of await colisiones(page))
        fallas.push(`${ancho}${oscuro ? " oscuro" : ""} mover: ${f}`);
      await page.context().close();
    }
  expect(fallas).toEqual([]);
});
