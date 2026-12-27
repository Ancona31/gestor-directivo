import { devices, expect, test, type Page } from "@playwright/test";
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
 * Qué días reparte la colegiada (1571): al elegir el día de la junta se ofrece cubrir los siete que
 * siguen, aunque crucen dos semanas. Datos ficticios; cada prueba siembra su hospital. La junta se
 * pone en un día distinto de hoy para que la tarea de cada minuto no abra nada sola.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);

const RUTA = "/configuracion/quirofano/colegiada";
const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
/** «De viernes a jueves», para la junta de ese día (1 a 5). */
const siete = (dia: number) => `De ${DIAS[dia % 7]} a ${DIAS[dia - 1]}`;

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

async function entrar(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

/** Estrena el quirófano y deja la junta en un día distinto de hoy, con otros dos libres para mover. */
async function estrenar(page: Page, j: Jefatura) {
  await page.goto("/quirofano/configuracion");
  await expect(page).toHaveURL(/\/servicios\?primera=1$/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page).toHaveURL(/\/servicios$/);
  const u = psql(`select unidad_id from public.servicios where id = '${j.servicioId}'`);
  const hoy = Number(psql(`select extract(isodow from app.hoy_de_la_unidad('${u}'))::int`));
  const [a, b, c] = [1, 2, 3, 4, 5].filter((d) => d !== hoy);
  psql(
    `select pg_advisory_xact_lock(hashtextextended('colegiada_ciclos:${u}', 0));
     update public.colegiada_juntas set dia_semana = ${a}, apertura = 'dia', apertura_dia = 1,
            apertura_hora = '00:00' where unidad_id = '${u}';
     delete from public.colegiada_ciclos where unidad_id = '${u}'`,
  );
  return { u, dias: [a, b, c] as const };
}

const dia = (page: Page) => page.getByLabel("Día de la junta");
const reparte = (page: Page) => page.getByLabel("Días que reparte");
const oferta = (page: Page) => page.getByRole("group", { name: "Cambiar lo que reparte" });
const rango = (u: string) =>
  psql(
    `select dia_semana || ' ' || rango_dias::text from public.colegiada_juntas where unidad_id = '${u}'`,
  );
const suRango = (d: number) => `${d} {${Array.from({ length: 7 }, (_, i) => d - 7 + i).join(",")}}`;

test.describe("escritorio", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("se ofrece al elegir el día; dejarlo igual no cambia nada y aceptarlo va con la junta", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrar(page, j);
    const { u, dias } = await estrenar(page, j);
    await page.goto(RUTA);
    await expect(reparte(page)).toHaveValue("sig");
    await expect(oferta(page)).toHaveCount(0);

    await dia(page).selectOption(String(dias[1]));
    await expect(oferta(page)).toContainText(`¿Que reparta ${siete(dias[1]).toLowerCase()}?`);
    await oferta(page).getByRole("button", { name: "Dejar igual" }).click();
    await expect(oferta(page)).toHaveCount(0);
    expect(rango(u)).toBe(`${dias[1]} {0,1,2,3,4,5,6}`);

    await dia(page).selectOption(String(dias[2]));
    await oferta(page).getByRole("button", { name: "Sí, cambiar" }).click();
    await expect(reparte(page)).toHaveValue("siete");
    await expect(oferta(page)).toHaveCount(0);
    await expect(
      page.getByText(`${siete(dias[2])}, desde el día siguiente a la junta`),
    ).toBeVisible();
    expect(rango(u)).toBe(suRango(dias[2]));

    // Al volver a mover la junta, sus siete días van con ella, sin preguntar otra vez.
    await dia(page).selectOption(String(dias[0]));
    await expect.poll(() => rango(u)).toBe(suRango(dias[0]));
    await expect(dia(page)).toBeEnabled();
    await expect(oferta(page)).toHaveCount(0);
    await expect(reparte(page).locator("option:checked")).toHaveText(siete(dias[0]));

    // También se elige en la lista, y se regresa a lunes a domingo.
    await reparte(page).selectOption("sig");
    await expect.poll(() => rango(u)).toBe(`${dias[0]} {0,1,2,3,4,5,6}`);
  });

  test("con una ya abierta: no se mueve, y la que sigue empieza donde termina", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrar(page, j);
    const { u, dias } = await estrenar(page, j);
    await page.goto(RUTA);
    await page.getByRole("button", { name: "Abrir la carga ahora" }).click();
    await expect(page.getByText("Se abrió la carga preliminar")).toBeVisible();
    const abiertas = () =>
      psql(
        `select string_agg(rango::text, ' ' order by rango) from public.colegiada_ciclos where unidad_id = '${u}'`,
      );
    const antes = abiertas();
    await expect(reparte(page)).toBeEnabled();
    await reparte(page).selectOption("siete");
    await expect.poll(() => rango(u)).toBe(suRango(dias[0]));
    await expect(reparte(page)).toHaveValue("siete");
    expect(abiertas()).toBe(antes);
    // La siguiente por abrir: del día que sigue al último repartido, hasta su día de siempre.
    expect(
      psql(
        `select (lower(p.rango) = upper(c.rango)) || ' ' || extract(isodow from upper(p.rango) - 1)
           from app.colegiada_proximo('${u}', null, now()) p, public.colegiada_ciclos c where c.unidad_id = '${u}'`,
      ),
    ).toBe(`true ${dias[0]}`);
  });

  test("una semana de la mesa con dos colegiadas enseña la que está en curso", async ({ page }) => {
    const j = await sembrarJefatura();
    await entrar(page, j);
    const { u } = await estrenar(page, j);
    // Dos semanas adelante: la que termina a media semana ya cerró y la que sigue está en carga.
    psql(
      `insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en,
              limite_en, dia_junta, cerrada_en, cerrada_por)
       select u.id, j.servicio_id, j.id, l.lunes + s.k, daterange(l.lunes + s.k - 3, l.lunes + s.k + 4),
              now() - interval '2 days', now() + s.junta, now() + s.junta + interval '3 hours', l.lunes + s.k - 4,
              case when s.k = 0 then now() end, case when s.k = 0 then p.id end
         from public.unidades u
         join public.colegiada_juntas j on j.unidad_id = u.id
         join public.personal p on p.unidad_id = u.id and p.tipo = 'jefe' and p.servicio_id = j.servicio_id
        cross join lateral (select app.lunes_de(app.hoy_de_la_unidad(u.id)) + 14 as lunes) l
        cross join (values (0, interval '-1 day'), (7, interval '1 day')) s (k, junta)
        where u.id = '${u}'`,
    );
    const lunes = psql(`select app.lunes_de(app.hoy_de_la_unidad('${u}')) + 14`);
    await page.goto(`/quirofano/colegiada?semana=${lunes}`);
    await expect(page.locator("[data-mesa-fase]")).toHaveAttribute("data-mesa-fase", "carga");
    // La semana de antes, solo la cerrada.
    const previa = psql(`select date '${lunes}' - 7`);
    await page.goto(`/quirofano/colegiada?semana=${previa}`);
    await expect(page.locator("[data-mesa-fase]")).toHaveAttribute("data-mesa-fase", "cerrada");
  });
});

test("en el teléfono la oferta cabe y se contesta con el dedo", async ({ browser }) => {
  const j = await sembrarJefatura();
  const { userAgent } = devices["iPhone 15"];
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await entrar(page, j);
  const { u, dias } = await estrenar(page, j);
  await page.goto(RUTA);
  await dia(page).selectOption(String(dias[1]));
  await expect(oferta(page)).toBeVisible();
  await expect(page.getByText("Guardado", { exact: true })).toHaveCount(0, { timeout: 15_000 });
  expect(await colisiones(page)).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(1);
  if (process.env.MS_CAPTURAS)
    await page.screenshot({ path: `${process.env.MS_CAPTURAS}/dias-390.png` });
  await oferta(page).getByRole("button", { name: "Sí, cambiar" }).tap();
  await expect.poll(() => rango(u)).toBe(suRango(dias[1]));
  await ctx.close();
});
