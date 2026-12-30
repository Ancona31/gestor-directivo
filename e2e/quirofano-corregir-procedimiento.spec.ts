import { expect, test, type Page } from "@playwright/test";
import { entrarDosPersonas, sinEnVivo, tarjetaDeChoque, TAMANOS } from "./apoyo/dos-personas";
import { capturar, chip, uuid, type Escenario } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Corregir el procedimiento de una cirugía ya programada (1498; Ángel, 29-dic), con la jefa y su suplente: «Cambiar» en la
 * ficha abre el buscador, queda escrito qué decía, quién y cuándo, y avisa si ya había hoja impresa. Igual en la
 * colegiada. Si otra persona ya lo cambió, no se pisa. Datos ficticios; todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });

const hay = (cx: string) =>
  psql(`select procedimiento_planeado_cie9 || '|' || coalesce(procedimiento_planeado_texto, '-')
          from public.cirugias where id = '${uuid(cx)}'`);
const correcciones = (cx: string) =>
  psql(`select count(*) from public.procedimiento_correcciones where cirugia_id = '${uuid(cx)}'`);

function ficha(page: Page, nombre: RegExp) {
  const f = page.getByRole("dialog", { name: nombre });
  return {
    page,
    f,
    cambiar: f.locator("[data-corregir-procedimiento]"),
    panel: f.locator("[data-corregir-panel]"),
    antes: f.locator("[data-procedimiento-antes]"),
    revisar: f.locator("[data-procedimiento-revisar]"),
    guardar: f.locator("[data-guardar-procedimiento]"),
    async elegir(codigo: string) {
      await f.getByRole("combobox", { name: /código CIE-9/ }).fill(codigo);
      await f.getByRole("option").filter({ hasText: codigo }).first().click();
    },
  };
}

async function abrirRosa(page: Page, e: Escenario) {
  const vista = page.viewportSize()!.width < 700 ? "dia" : "semana";
  await page.goto(`/quirofano?vista=${vista}&fecha=${e.dia(1)}`);
  await expect(chip(page, e.prog.rosa)).toBeVisible({ timeout: 30_000 });
  await esperarHidratacion(chip(page, e.prog.rosa));
  await chip(page, e.prog.rosa).click();
  return ficha(page, /Rosa May/);
}

for (const [nombre, viewport] of TAMANOS) {
  test(`${nombre}: en Mi servicio se corrige y queda escrito qué decía`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    psql(`insert into public.impresos_quirofano (unidad_id, servicio_id, tipo, fecha, cirugia_id, contenido, emitido_por)
          values ('${e.unidadId}', '${e.servicioId}', 'hoja_quirurgica', '${e.dia(1)}', '${uuid(e.cx.rosa)}', '{}', '${e.jefePersonal}')`);
    for (const p of paginas) await sinEnVivo(p);
    const ana = await abrirRosa(paginas[0], e);
    const beto = await abrirRosa(paginas[1], e);
    await expect(ana.antes).toHaveCount(0);
    await capturar(ana.page, `corregir-antes-${nombre}`);

    // Abre con el código de ahora buscado: con el mismo y el mismo complemento no hay nada que guardar.
    await ana.cambiar.click();
    await expect(ana.f.getByRole("combobox", { name: /código CIE-9/ })).toHaveValue("81.54");
    await expect(ana.guardar).toBeDisabled();
    await expect(ana.revisar).toHaveText(
      "Ya se imprimió su hoja: imprímela otra vez con el procedimiento nuevo.",
    );
    await capturar(ana.page, `corregir-buscador-${nombre}`);
    await ana.elegir("81.54");
    await expect(ana.panel).toContainText("Es el mismo que ya tiene.");
    // Se corrige solo el complemento.
    await ana.f.getByRole("textbox", { name: /Complemento/ }).fill("Hombro der.");
    await ana.guardar.click();
    await expect(ana.panel).toHaveCount(0);
    await expect(ana.antes).toContainText("Antes: 81.54 Hombro izq. Lo cambió ");
    await expect(ana.revisar).toBeVisible();
    expect(hay(e.cx.rosa)).toBe("81.54|Hombro der.");
    await capturar(ana.page, `corregir-despues-${nombre}`);

    // Su suplente todavía veía el de antes: se le dice cuál hay y elige.
    await beto.cambiar.click();
    await beto.elegir("81.80");
    await beto.guardar.click();
    const t = tarjetaDeChoque(beto.page);
    await expect(
      t.getByRole("heading", { name: "Otra persona cambió el procedimiento" }),
    ).toBeVisible();
    await expect(t.locator("[data-choque-renglon=ahora]")).toContainText("Hombro der.");
    await expect(t.locator("[data-choque-renglon=tuyo]")).toContainText("Hombro izq.");
    await capturar(beto.page, `corregir-choque-${nombre}`);
    expect(correcciones(e.cx.rosa)).toBe("1");
    await t.getByRole("button", { name: "Poner el mío" }).click();
    await expect(beto.panel).toHaveCount(0);
    await expect(beto.antes).toContainText("Antes: 81.54 Hombro der. Lo cambió ");
    expect(hay(e.cx.rosa)).toBe("81.80|Hombro izq.");
    expect(correcciones(e.cx.rosa)).toBe("2");
    await cerrar();
  });

  test(`${nombre}: en la colegiada, igual`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const [page] = paginas;
    const prog = uuid(
      psql(`select id from public.programaciones_quirofano where cirugia_id = '${e.cx.colegiada}'`),
    );
    // La Sala 3, abierta ese día en la colegiada.
    psql(`insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
          select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', 2, 'matutino', 'colegiada'
           where not exists (select from public.sala_semana_tipo x
                              where x.sala_id = '${e.sala3}' and x.dia_semana = 2 and x.turno = 'matutino')`);
    // Falta elegir su material (no es un pedido) y su hoja ya se imprimió en «Mi servicio».
    psql(`update public.cirugias set requiere_material = true where id = '${uuid(e.cx.colegiada)}';
          insert into public.impresos_quirofano (unidad_id, servicio_id, tipo, fecha, cirugia_id, contenido, emitido_por)
          values ('${e.unidadId}', '${e.servicioId}', 'hoja_quirurgica', '${e.dia(1)}', '${uuid(e.cx.colegiada)}', '{}', '${e.jefePersonal}')`);
    await page.goto(`/quirofano/colegiada?vista=dia&semana=${e.lunes}&dia=${e.dia(1)}`);
    const tarjeta = page.locator(`button[data-programacion='${prog}']`);
    await expect(tarjeta).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(tarjeta);
    await tarjeta.click();
    const ana = ficha(page, /./);
    await capturar(page, `corregir-mesa-antes-${nombre}`);
    await ana.cambiar.click();
    await expect(ana.revisar).toHaveText(
      "Ya se imprimió su hoja: imprímela otra vez con el procedimiento nuevo.",
    );
    await ana.elegir("81.55");
    await capturar(page, `corregir-mesa-buscador-${nombre}`);
    await ana.guardar.click();
    await expect(ana.panel).toHaveCount(0);
    await expect(ana.antes).toContainText("Antes: 81.54 Rodilla izq. Lo cambió ");
    expect(hay(e.cx.colegiada)).toBe("81.55|Rodilla izq.");
    await capturar(page, `corregir-mesa-despues-${nombre}`);
    await cerrar();
  });
}
