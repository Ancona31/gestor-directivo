import { expect, test, type Browser } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  capturar,
  clave,
  entrarJefe,
  quieto,
  sembrarMiServicio,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { recortes } from "./apoyo/recortes";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Prestar cualquiera de los espacios del turno (Ángel, 24-dic: «se deben de poder prestar los 2 por
 * igual y ahorrarse ese texto»): primero el 1 y luego el 2, y al revés, con «Deshacer» y recuperando.
 * En computadora, cada «+» presta el suyo; en teléfono el «+» que junta los dos ofrece un botón por cada uno.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ actionTimeout: 15_000 });
test.describe.configure({ mode: "serial" });

let e: Escenario;
test.beforeAll(async () => {
  e = await sembrarMiServicio();
});
// Cada prueba empieza sin nada prestado.
test.beforeEach(() => {
  psql(`update public.mesa_prestamos set recuperado_en = now(), recuperado_por = prestado_por
         where unidad_id = '${e.unidadId}' and recuperado_en is null`);
});

let fecha = "";
let turno = "";
const vivos = () =>
  psql(`select coalesce(string_agg(espacio::text, ',' order by espacio), '') from public.mesa_prestamos
         where sala_id = '${e.sala1}' and fecha = '${fecha}' and turno = '${turno}' and recuperado_en is null`);

async function abrir(browser: Browser, ancho: number, alto: number, esquema: "light" | "dark") {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: alto },
    hasTouch: ancho < 1000,
    colorScheme: esquema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await entrarJefe(page, e.j);
  return { ctx, page };
}

for (const [ancho, alto] of [
  [1440, 900],
  [390, 844],
] as const)
  for (const [primero, segundo, esquema] of [
    [1, 2, "light"],
    [2, 1, "dark"],
  ] as const)
    test(`A ${ancho} (${esquema}): primero el ${primero} y luego el ${segundo}`, async ({
      browser,
    }) => {
      // Un turno vacío de la Sala 1, el que sea.
      [fecha, turno] = psql(`select t.fecha || '|' || t.turno
          from app.tramos_de_la_unidad('${e.unidadId}', '${e.lunes}', '${e.lunes}'::date + 4, '${e.sala1}') t
         where t.asignacion in ('servicio', 'colegiada')
           and not exists (select from public.programaciones_quirofano p where p.sala_id = t.sala_id
                              and p.fecha = t.fecha and p.turno = t.turno and p.liberada_en is null)
         order by t.fecha desc, t.turno limit 1`).split("|");
      const telefono = ancho < 700;
      const { ctx, page } = await abrir(browser, ancho, alto, esquema);
      await page.goto(`/quirofano?vista=dia&fecha=${fecha}`);
      const libre = (n: number) =>
        page.locator(`[data-ms-libre='${clave(e.sala1, fecha, turno, n)}']`);
      const hoja = page.getByRole("dialog");
      const prestados = page.locator("[data-ms-prestado][data-estado='libre']");

      // El primero, con los dos libres.
      const prestarPrimero = async (captura?: string) => {
        await libre(telefono ? 1 : primero).click({ timeout: 30_000 });
        const ranura = hoja.locator("[data-ms-prestar]");
        await expect(ranura).toBeVisible();
        await expect(ranura.getByRole("button")).toHaveText(
          telefono
            ? ["Prestar espacio 1", "Prestar espacio 2", "Prestar el turno completo"]
            : ["Prestar este espacio", "Prestar el turno completo"],
        );
        // Sin párrafo: solo los botones.
        await expect(ranura.locator("p")).toHaveCount(0);
        if (captura) {
          await quieto(page);
          expect(await recortes(page, "[data-ms-prestar]")).toEqual([]);
          expect(await colisiones(page)).toEqual([]);
          await capturar(page, captura);
        }
        await ranura
          .getByRole("button", {
            name: telefono ? `Prestar espacio ${primero}` : "Prestar este espacio",
          })
          .click();
        await expect(hoja).toHaveCount(0);
        await expect(prestados).toHaveCount(1);
        expect(vivos()).toBe(String(primero));
      };
      await prestarPrimero(`prestar-${ancho}-${esquema}`);
      await page.locator("[data-ms-deshacer]").click();
      await expect(prestados).toHaveCount(0);
      await expect.poll(vivos).toBe("");
      await prestarPrimero();

      // El otro: ya es el único libre.
      await libre(segundo).click();
      await expect(hoja.locator("[data-ms-prestar]").getByRole("button")).toHaveText([
        "Prestar este espacio",
      ]);
      await quieto(page);
      await capturar(page, `prestar-el-otro-${ancho}-${esquema}`);
      await hoja.getByRole("button", { name: "Prestar este espacio" }).click();
      await expect(prestados).toHaveCount(2);
      expect(vivos()).toBe("1,2");
      await quieto(page);
      await capturar(page, `prestados-${ancho}-${esquema}`);

      // Se recupera el 1; «Deshacer» presta ese mismo.
      await prestados.first().click();
      await hoja.getByRole("button", { name: "Recuperar" }).click();
      await expect(prestados).toHaveCount(1);
      await expect.poll(vivos).toBe("2");
      await page.locator("[data-ms-deshacer]").click();
      await expect(prestados).toHaveCount(2);
      await expect.poll(vivos).toBe("1,2");
      await ctx.close();
    });
