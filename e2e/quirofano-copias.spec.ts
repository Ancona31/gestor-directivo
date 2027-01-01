import { devices, expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { abrirHospital, elegirNombre, escribirPin, sembrarHospital } from "./apoyo/entrada";
import {
  abrirSemana,
  entrarJefe,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import {
  ampliarDispositivos,
  darPin,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * La copia guardada de la programación (1470): se llega por el menú de «Mi servicio» y por el reloj de
 * la colegiada, se ve como quedó aunque después cambie, y nada se puede tocar. Datos ficticios. Las
 * copias se toman con la misma función de la tarea, a las 23:59 que les tocaría.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES =
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(
    " ",
  );
const conDia = (f: string) => `${DIAS[new Date(`${f}T12:00Z`).getUTCDay()]} ${Number(f.slice(8))}`;
const mes = (f: string) => MESES[Number(f.slice(5, 7)) - 1];
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const rutaDia = (f: string) => `/quirofano/anteriores/${f.replaceAll("-", "/")}`;
/** Las 23:59 del día `f`, en la zona del hospital. */
const alas2359 = (f: string, u: string) =>
  `(timestamp '${f} 23:59:05' at time zone app.zona_horaria_unidad('${u}'))`;

let e: Escenario;
let ciclo: string;
let medico: string;

test.beforeAll(async () => {
  e = await sembrarMiServicio();
  ampliarDispositivos(e.servicioId);
  // La copia de cada día, de la noche anterior.
  for (const n of [0, 1, 2])
    expect(
      psql(
        `select app.guardar_programacion_del_servicio('${e.servicioId}', ${alas2359(e.dia(n - 1), e.unidadId)})`,
      ),
    ).toBe("t");
  // Una colegiada de viernes a jueves, ya terminada, y su copia. La tarea de cada minuto pudo abrir la suya
  // mientras se sembraba: se quita con su candado, para que no se encimen.
  ciclo = uuid(
    psql(`do $$ begin
            perform pg_advisory_xact_lock(hashtextextended('colegiada_ciclos:${e.unidadId}', 0));
          end $$;
          delete from public.colegiada_ciclos where unidad_id = '${e.unidadId}';
          insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en,
                 limite_en, dia_junta)
          select '${e.unidadId}', '${e.servicioId}', j.id, '${e.lunes}', daterange('${e.dia(-3)}', '${e.dia(4)}'),
                 now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours', '${e.dia(-4)}'
            from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
          returning id`),
  );
  expect(psql(`select app.guardar_colegiada('${ciclo}', ${alas2359(e.dia(3), e.unidadId)})`)).toBe(
    "t",
  );
  medico = `Dra. Urología ${e.servicioId.slice(0, 4)}`;
  const id = uuid(
    psql(`with p as (
            insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
            values ('${e.unidadId}', '${e.servicioId}', 'colegiada_medico', '${medico}')
            returning id, unidad_id, servicio_id, tipo)
          insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
          select id, unidad_id, servicio_id, tipo, 'Urología' from p returning personal_id`),
  );
  darPin(id, PIN_DE_PRUEBA);
  // Después de guardar, la programación cambia: la copia no.
  psql(`update public.pacientes set nombre_completo = 'Nombre Cambiado Después'
         where id = (select paciente_id from public.cirugias where id = '${e.cx.rosa}')`);
});

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** El fondo de las listas se mueve sin parar: no se espera a que termine. */
async function capturar(page: Page, nombre: string) {
  if (!process.env.MS_CAPTURAS) return;
  await page.waitForTimeout(500);
  await page.screenshot({
    path: `${process.env.MS_CAPTURAS}/${nombre}.png`,
    animations: "disabled",
  });
}

/** La copia a la vista (la pantalla de la que se viene sigue montada, oculta). */
const laCopia = (page: Page) => page.locator("[data-copia-dia], [data-copia-colegiada]");

/** Dentro de la copia solo se toca lo de arriba (volver y las vecinas). */
async function nadaQueTocar(page: Page) {
  const copia = laCopia(page).filter({ visible: true });
  await expect(copia).toBeVisible();
  await expect(copia.locator("button")).toHaveCount(0);
  await expect(copia.locator("a:not([data-copia-cabecera] a)")).toHaveCount(0);
}

async function sinDesbordar(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(1);
}

for (const tema of ["light", "dark"] as const)
  test.describe(`computadora, ${tema}`, () => {
    test.use({ viewport: { width: 1280, height: 900 }, colorScheme: tema });

    test("Mi servicio: del menú al mes, al día y al de junto", async ({ page }) => {
      await entrarJefe(page, e.j);
      await abrirSemana(page, e);
      await page.getByRole("button", { name: "Más opciones" }).click();
      await page.getByRole("menuitem", { name: "Programaciones anteriores" }).click();
      await expect(page).toHaveURL(/\/quirofano\/anteriores$/);
      const f = e.dia(1);
      await page
        .getByRole("link", { name: new RegExp(`^${mayuscula(mes(f))} de ${f.slice(0, 4)}:`) })
        .click();
      const dia = page.getByRole("link", { name: new RegExp(`^${mayuscula(conDia(f))}`) });
      await expect(dia).toContainText("23:59 · 2 cirugías");
      expect(await colisiones(page)).toEqual([]);
      await capturar(page, `copias-mes-1280-${tema}`);
      await dia.click();
      await expect(
        page.getByRole("heading", {
          name: `${mayuscula(conDia(f))} de ${mes(f)} de ${f.slice(0, 4)}`,
        }),
      ).toBeVisible();
      await expect(page.locator("[data-copia-guardada]")).toContainText(
        `Guardada el ${conDia(e.dia(0))} a las 23:59 · Copia de solo lectura`,
      );
      // Como quedó: con el nombre de entonces, lo de la colegiada y los libres, sin «+».
      await expect(page.locator(`[data-copia-dia] [data-ms-chip='${e.prog.rosa}']`)).toContainText(
        "Rosa May Kú",
      );
      await expect(laCopia(page).getByText("Nombre Cambiado Después")).toHaveCount(0);
      await expect(laCopia(page).locator("[data-ms-franja]")).toContainText("Damaris Uc Tec");
      await expect(
        laCopia(page)
          .getByText(/^Libre · quedan 5 h 30$/)
          .first(),
      ).toBeVisible();
      await nadaQueTocar(page);
      await sinDesbordar(page);
      await capturar(page, `copias-dia-1280-${tema}`);
      // De una a otra; después de la última guardada no hay «siguiente».
      const alaVista = (cual: "anterior" | "siguiente") =>
        page.locator(`[data-copia-${cual}]`).filter({ visible: true });
      await alaVista("anterior").click();
      await expect(page).toHaveURL(new RegExp(`${rutaDia(e.dia(0))}$`));
      await expect(
        laCopia(page).locator(`[data-ms-chip='${e.prog.ana}']`).filter({ visible: true }),
      ).toBeVisible();
      await page.goto(rutaDia(e.dia(1)));
      await alaVista("siguiente").click();
      await expect(page).toHaveURL(new RegExp(`${rutaDia(e.dia(2))}$`));
      await expect(alaVista("anterior")).toContainText("Mar");
      await expect(alaVista("siguiente")).toHaveCount(0);
    });

    test("colegiada: del reloj a la copia, con sus días en orden", async ({ page }) => {
      await entrarJefe(page, e.j);
      await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
      await page.getByRole("link", { name: "Colegiadas anteriores" }).click();
      await expect(page).toHaveURL(/\/quirofano\/colegiada\/anteriores$/);
      await capturar(page, `copias-colegiadas-1280-${tema}`);
      expect(await colisiones(page)).toEqual([]);
      const fila = page.locator(`[data-colegiada-guardada='${e.dia(-3)}']`);
      await expect(fila).toContainText(`Viernes ${Number(e.dia(-3).slice(8))}`);
      await fila.click();
      await expect(page).toHaveURL(new RegExp(`/anteriores/${ciclo}$`));
      await expect(laCopia(page).locator("h1")).toContainText(
        /^Colegiada del viernes \d+.* al jueves \d+/,
      );
      const dias = laCopia(page).locator(".mesa-hd-dn");
      await expect(dias).toHaveText([/^Vie/, /^Sáb/, /^Dom/, /^Lun/, /^Mar/, /^Mié/, /^Jue/]);
      await expect(laCopia(page).locator(".mesa-rej")).not.toContainText(/libre/i);
      await expect(laCopia(page).locator("[data-mesa-rejilla]")).toContainText("Rodilla izq.");
      await nadaQueTocar(page);
      await sinDesbordar(page);
      await capturar(page, `copias-colegiada-1280-${tema}`);
      await laCopia(page).getByRole("link", { name: "Colegiadas anteriores" }).click();
      await expect(page).toHaveURL(/\/quirofano\/colegiada\/anteriores$/);
    });
  });

test("una fecha sin copia o que no es fecha no se encuentra", async ({ page }) => {
  await entrarJefe(page, e.j);
  for (const ruta of [
    rutaDia(e.dia(5)),
    "/quirofano/anteriores/2027/02/30",
    "/quirofano/anteriores/2001/01",
    "/quirofano/colegiada/anteriores/x",
  ]) {
    await page.goto(ruta);
    await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
    await expect(page.locator("[data-copia-dia], [data-copia-colegiada]")).toHaveCount(0);
  }
});

test("la jefatura de otro hospital no abre las copias de este", async ({ page }) => {
  const otra = await sembrarJefatura();
  await entrarJefe(page, otra);
  await page.goto("/quirofano/anteriores");
  await expect(page.getByText("Aún no hay copias")).toBeVisible();
  for (const ruta of [rutaDia(e.dia(1)), `/quirofano/colegiada/anteriores/${ciclo}`]) {
    await page.goto(ruta);
    await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
    await expect(page.locator("[data-copia-dia], [data-copia-colegiada]")).toHaveCount(0);
  }
});

for (const ancho of [390, 768])
  test(`a ${ancho} px: las dos copias caben y no se tocan`, async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: ancho, height: ancho === 390 ? 844 : 1024 },
      userAgent: devices["iPhone 15"].userAgent,
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
    await page.getByRole("button", { name: "Más opciones de Mi servicio" }).tap();
    await page.getByRole("menuitem", { name: "Programaciones anteriores" }).tap();
    await expect(page).toHaveURL(/\/quirofano\/anteriores$/);
    expect(await colisiones(page)).toEqual([]);
    await page.goto(rutaDia(e.dia(1)));
    await expect(page.locator(`[data-copia-dia] [data-ms-chip='${e.prog.rosa}']`)).toBeVisible();
    await expect(page.locator("[data-ms-libre]").first()).toContainText("Libre · 5 h 30");
    await nadaQueTocar(page);
    await sinDesbordar(page);
    expect(await colisiones(page, "[data-copia-cabecera]")).toEqual([]);
    await capturar(page, `copias-dia-${ancho}`);
    await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
    if (ancho === 390) await page.locator("[data-mas]").tap();
    await page.getByRole("link", { name: "Colegiadas anteriores" }).tap();
    await expect(page).toHaveURL(/\/quirofano\/colegiada\/anteriores$/);
    expect(await colisiones(page)).toEqual([]);
    await page.locator(`[data-colegiada-guardada='${e.dia(-3)}']`).tap();
    await expect(page.locator("[data-copia-colegiada]")).toBeVisible();
    await nadaQueTocar(page);
    await sinDesbordar(page);
    expect(await colisiones(page, "[data-copia-cabecera]")).toEqual([]);
    await capturar(page, `copias-colegiada-${ancho}`);
    await ctx.close();
  });

test("con nombre y PIN: llega desde su mesa, sin los nombres de otro servicio", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await abrirHospital(page, sembrarHospital(e.servicioId));
  await elegirNombre(page, medico, medico.split(" ").slice(-2).join(" "));
  await escribirPin(page, PIN_DE_PRUEBA);
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/colegiada(\/tablero)?$/);
  await page.goto(`/colegiada/tablero?semana=${e.lunes}`);
  await page.getByRole("link", { name: "Colegiadas anteriores" }).click();
  await expect(page).toHaveURL(/\/colegiada\/tablero\/anteriores$/);
  await page.locator(`[data-colegiada-guardada='${e.dia(-3)}']`).click();
  await expect(page).toHaveURL(new RegExp(`/colegiada/tablero/anteriores/${ciclo}$`));
  await expect(laCopia(page).locator("[data-mesa-rejilla]")).toContainText("R.M.K.");
  await expect(page.locator("[data-copia-colegiada]")).not.toContainText("Rosa May");
  await nadaQueTocar(page);
  await capturar(page, "copias-pin-1280");
  // Mi servicio no es suyo.
  await page.goto(rutaDia(e.dia(1)));
  await expect(page).not.toHaveURL(/\/quirofano\/anteriores/);
  await expect(page.locator("[data-copia-dia]")).toHaveCount(0);
});
