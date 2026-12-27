import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { textoDePdf } from "./apoyo/impresion";
import { entrarJefe, sembrarMiServicio } from "./apoyo/mi-servicio-bloques";
import { conRelojDeLaOficial, ponerHora } from "./apoyo/reloj-oficial";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Lo escrito ya es el complemento y el lado se lee de lo escrito (Ángel, 26-dic, «Propuesta 1 con
 * aviso»; quirofano.md):
 *  1. Con el teclado: buscar, elegir y seguir escribiendo donde se quedó, sin tocar nada.
 *  2. Otro código: lo que no se tocó cambia con lo nuevo; lo editado se queda.
 *  3. El lado: pasa solo del diagnóstico a la operación, o se avisa con tres botones, o no se dice
 *     nada si no tiene lado. Nunca detiene.
 *  4. El lado escrito se ve en todo lo que enseña la cirugía: Mi servicio, la mesa, la programación
 *     oficial en pantalla y papel, la hoja del día, la hoja quirúrgica y el enlace público.
 * Datos ficticios. DX_CAPTURAS=<carpeta> guarda las pantallas; la cuenta de toques sale en la consola.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.DX_CAPTURAS ?? "";
async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

const bloque = (page: Page, cual: "cie10" | "cie9") =>
  page.locator(`[data-buscador-cie="${cual}"]`);
const complemento = (b: Locator) => b.getByLabel("Complemento");

/** Baja con las flechas hasta ese código y lo elige con Enter. */
async function elegirConTeclado(page: Page, b: Locator, codigo: string) {
  const opcion = b.locator(`[role="option"][data-codigo="${codigo}"]`);
  await expect(opcion).toBeVisible({ timeout: 15_000 });
  await expect(async () => {
    if ((await opcion.getAttribute("aria-selected")) !== "true")
      await page.keyboard.press("ArrowDown");
    await expect(opcion).toHaveAttribute("aria-selected", "true", { timeout: 100 });
  }).toPass({ intervals: [50] });
  await page.keyboard.press("Enter");
  await expect(b.getByText(codigo, { exact: true })).toBeVisible();
}

for (const t of [
  { nombre: "390", viewport: { width: 390, height: 844 }, hasTouch: true },
  { nombre: "1280", viewport: { width: 1280, height: 800 }, hasTouch: false },
] as const)
  test.describe(`solicitar (${t.nombre})`, () => {
    test.use({ viewport: t.viewport, hasTouch: t.hasTouch });

    async function abrir(page: Page) {
      const j = await sembrarJefatura();
      await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
      await expect(page).toHaveURL(/\/hoy$/);
      return async () => {
        await page.goto("/quirofano/solicitar");
        const paso = page.locator('[data-paso="1"]');
        await expect(async () => {
          if (await paso.isVisible()) {
            await paso.click();
            await expect(paso).toHaveAttribute("aria-current", "step", { timeout: 500 });
          }
          await expect(bloque(page, "cie10").getByRole("combobox")).toBeVisible({ timeout: 500 });
        }).toPass();
      };
    }

    test("con el teclado: lo escrito pasa solo, se sigue al final y lo editado no se pisa", async ({
      page,
    }) => {
      const nueva = await abrir(page);
      await nueva();
      const dx = bloque(page, "cie10");
      const op = bloque(page, "cie9");

      // Sin lado: apendicitis. Ni pregunta ni aviso, y no se repite nada.
      await dx.getByRole("combobox").click();
      await page.keyboard.type("apendicitis aguda");
      await elegirConTeclado(page, dx, "K35.8");
      await expect(complemento(dx)).toHaveValue("Apendicitis aguda");
      await expect(complemento(dx)).toBeFocused();
      await page.keyboard.type(" de 12 horas");
      await expect(complemento(dx)).toHaveValue("Apendicitis aguda de 12 horas");
      await op.getByRole("combobox").click();
      await page.keyboard.type("apendicectomia");
      await elegirConTeclado(page, op, "47.09");
      await expect(complemento(op)).toHaveValue(/^Apendicectom[ií]a$/);
      await expect(complemento(op)).toBeFocused();
      await expect(page.getByText("¿De qué lado?")).toHaveCount(0);
      await expect(page.locator("[data-aviso-lado], [data-lado-puesto]")).toHaveCount(0);
      expect(await colisiones(page)).toEqual([]);
      await foto(page, `${t.nombre}-1-sin-lado`);

      // Otro código sin haber tocado el texto: entra lo nuevo.
      await op.getByRole("button", { name: "Cambiar" }).click();
      await expect(op.getByRole("combobox")).toBeFocused();
      await page.keyboard.type("apendicectomia laparoscopica");
      await elegirConTeclado(page, op, "47.01");
      await expect(complemento(op)).toHaveValue(/^Apendicectom[ií]a laparosc[oó]pica$/);
      // Ya editado: solo cambia el código, y lo dice.
      await page.keyboard.type(" con drenaje");
      await op.getByRole("button", { name: "Cambiar" }).click();
      await expect(op.getByRole("combobox")).toBeFocused();
      await page.keyboard.type("apendicectomia");
      await elegirConTeclado(page, op, "47.09");
      await expect(complemento(op)).toHaveValue(/ con drenaje$/);
      await expect(op.locator("[data-notas-complemento]")).toContainText(
        "Cambió solo el código. Lo que escribiste se quedó igual.",
      );
      // Borrado a mano se queda borrado: nada vuelve solo.
      await complemento(op).fill("");
      await complemento(dx).fill("Apendicitis aguda perforada");
      await expect(complemento(op)).toHaveValue("");
    });

    test("el lado: pasa solo, se borra, o se pone con un botón; nunca detiene", async ({
      page,
    }) => {
      const nueva = await abrir(page);
      await nueva();
      const dx = bloque(page, "cie10");
      const op = bloque(page, "cie9");
      const falta = op.locator('[data-aviso-lado="falta"]');

      // El diagnóstico lo dice: la operación lo trae, a la vista y con su porqué.
      await dx.getByRole("combobox").click();
      await page.keyboard.type("coxartrosis derecha");
      await elegirConTeclado(page, dx, "M16.1");
      await op.getByRole("combobox").click();
      await page.keyboard.type("protesis total de cadera");
      await elegirConTeclado(page, op, "81.51");
      await expect(complemento(op)).toHaveValue(/^Pr[oó]tesis total de cadera derecha$/);
      await expect(op.locator("[data-lado-puesto]")).toHaveText(
        "«derecha» se puso solo porque lo dice el diagnóstico. Bórralo si no va.",
      );
      // Se ve sin desplazarse: la barra de abajo no lo tapa.
      const libre = (l: Locator) =>
        l.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.left + 20, r.bottom - 3));
        });
      expect(await libre(complemento(op)), "complemento a la vista").toBe(true);
      expect(await libre(op.locator("[data-lado-puesto]")), "nota a la vista").toBe(true);
      expect(await colisiones(page)).toEqual([]);
      await foto(page, `${t.nombre}-2-lado-solo`);
      // Se corrige el diagnóstico y nadie ha tocado la operación: lo sigue.
      await complemento(dx).fill("Coxartrosis izquierda");
      await expect(complemento(op)).toHaveValue(/cadera izquierda$/);
      // Se borra: no vuelve.
      const sinLado = (await complemento(op).inputValue()).replace(/ izquierda$/, "");
      await complemento(op).fill(sinLado);
      await expect(op.locator("[data-lado-puesto]")).toHaveCount(0);
      await expect(complemento(op)).toHaveValue(sinLado);
      // Lados distintos: se dice.
      await complemento(op).fill(`${sinLado} derecha`);
      await expect(op.locator('[data-aviso-lado="distintos"]')).toHaveText(
        "El diagnóstico y la operación dicen lados distintos. Revísalo.",
      );

      // Nadie lo dice: aviso con sus tres botones, cada uno en un toque.
      await complemento(dx).fill("Coxartrosis");
      for (const [boton, dicho] of [
        ["Derecha", "derecha"],
        ["Izquierda", "izquierda"],
        ["Ambos", "bilateral"],
      ] as const) {
        await complemento(op).fill(sinLado);
        await expect(falta).toContainText("No dice de qué lado.");
        if (boton === "Derecha") {
          expect(await colisiones(page)).toEqual([]);
          await foto(page, `${t.nombre}-3-aviso`);
        }
        await falta.getByRole("button", { name: boton, exact: true }).click();
        await expect(complemento(op)).toHaveValue(`${sinLado} ${dicho}`);
        await expect(complemento(op)).toBeFocused();
        await expect(falta).toHaveCount(0);
      }
      // Con el aviso a la vista, el lado no aparece entre lo que falta para enviar.
      await complemento(op).fill(sinLado);
      await expect(falta).toBeVisible();
      await page.locator("[data-enviar]").click();
      await expect(page.getByText(/Falta el lado/)).toHaveCount(0);
      expect(await colisiones(page)).toEqual([]);
    });
  });

test.describe("dónde se ve el lado escrito (1280)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test.beforeAll(() => conRelojDeLaOficial());

  test("Mi servicio, mesa, oficial, hojas y enlace público dicen el lado", async ({
    page,
    browser,
  }) => {
    const e = await sembrarMiServicio();
    const DX = "Artrosis primaria de hombro izquierda";
    const OP = "Artroplastia de hombro izquierda";
    psql(`update public.cirugias set diagnostico_cie10 = 'M19.0', diagnostico_texto = '${DX}',
                 procedimiento_planeado_cie9 = '81.80', procedimiento_planeado_texto = '${OP}'
           where id in ('${e.cx.rosa}', '${e.cx.colegiada}')`);
    await entrarJefe(page, e.j);

    // Mi servicio: el chip y su ficha.
    await page.goto(`/quirofano?vista=dia&fecha=${e.dia(1)}`);
    const chip = page.locator(`[data-ms-chip='${e.prog.rosa}']`);
    await expect(chip).toContainText(OP);
    await foto(page, "ver-1-mi-servicio");
    await chip.click();
    const ficha = page.getByRole("dialog").filter({ has: page.locator("[data-ms-datos]") });
    await expect(ficha).toContainText(OP);
    await expect(ficha.locator("[data-ms-datos]")).toContainText(DX);
    await foto(page, "ver-2-ficha");
    await page.keyboard.press("Escape");

    // La mesa de la colegiada.
    await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
    const enMesa = page.locator(`[data-chip][data-programacion="${e.prog.rosa}"]`);
    await expect(enMesa).toBeVisible();
    await enMesa.click();
    await expect(page.getByRole("dialog").filter({ hasText: OP }).first()).toBeVisible();
    await foto(page, "ver-3-mesa");
    await page.keyboard.press("Escape");

    // Hojas del día y quirúrgica, como salen en papel.
    psql(`update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'suspendida'
           where unidad_id = '${e.unidadId}' and liberada_en is null and fecha = '${e.dia(0)}';
          update public.programaciones_quirofano set estado = 'programada'
           where unidad_id = '${e.unidadId}' and liberada_en is null`);
    const pdf = async (consulta: string) => {
      const r = await page.request.get(`/api/quirofano/pdf?${consulta}`);
      expect(r.status(), consulta).toBe(200);
      return (await textoDePdf(Buffer.from(await r.body()))).replace(/\s+/g, " ");
    };
    expect(
      await pdf(`tipo=hoja_dia&fecha=${e.dia(1)}&clave=${randomUUID()}`),
      "hoja del día",
    ).toContain(OP);
    const quirurgica = await pdf(`tipo=hoja_quirurgica&cirugia=${e.cx.rosa}`);
    expect(quirurgica, "hoja quirúrgica, operación").toContain(OP);
    expect(quirurgica, "hoja quirúrgica, diagnóstico").toContain(DX);

    // La programación oficial: pantalla y papel.
    ponerHora(e.unidadId, e.dia(0), "14:05");
    await page.goto(`/quirofano/colegiada/oficial?dia=${e.dia(1)}`);
    const oficial = page.locator("[data-programacion-oficial]");
    await oficial
      .getByRole("button", { name: /Rosa May/ })
      .first()
      .click();
    const detalle = page.locator("[data-ficha-oficial]");
    await expect(detalle).toContainText(OP);
    await expect(detalle).toContainText(DX);
    await foto(page, "ver-4-oficial");
    const papel = await pdf(`tipo=programacion_oficial&dias=${e.dia(1)}`);
    expect(papel, "oficial en papel, operación").toContain(OP);
    expect(papel, "oficial en papel, diagnóstico").toContain(DX);

    // El enlace público (sin diagnóstico por acuerdo): la operación dice el lado.
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "share", { value: undefined, configurable: true }),
    );
    await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
    await page.locator("[data-franja-oficial]").getByRole("button").click();
    await page.locator("[data-franja-liberar]").click();
    await expect(page.locator(`[data-papel-oficial='${e.dia(1)}']`)).toBeVisible({
      timeout: 30_000,
    });
    await page.keyboard.press("Escape");
    await page.locator("[data-compartir-dia]").click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/dia\//);
    const url = await page.evaluate(() => navigator.clipboard.readText());
    const otro = await browser.newContext({
      viewport: { width: 390, height: 844 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const publica = await otro.newPage();
    await publica.goto(new URL(url).pathname);
    await expect(publica.locator("[data-programacion-del-dia]")).toContainText(OP);
    await expect(publica.locator("body")).not.toContainText(DX);
    await foto(publica, "ver-5-enlace-publico");
    await otro.close();
  });
});
