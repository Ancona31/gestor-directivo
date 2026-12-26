import { mkdirSync, appendFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { entrarDosPersonas, tarjetaDeChoque } from "./apoyo/dos-personas";
import { chip, uuid, quieto, type Escenario } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { psql } from "./apoyo/supabase";
const DIR = "/tmp/claude-0/s/083884356548/scratchpad/r257cap";
mkdirSync(DIR, { recursive: true });
const log = (...a: unknown[]) => { const l = a.map((x) => typeof x === "string" ? x : JSON.stringify(x)).join(" "); appendFileSync(`${DIR}/rev1.txt`, l + "\n"); };
test.setTimeout(400_000);
test.use({ actionTimeout: 12_000 });
const foto = async (p: Page, n: string) => { await quieto(p); await p.screenshot({ path: `${DIR}/${n}.png` }); };
const hay = (e: Escenario) => psql(`select concat_ws('|', coalesce(p.nombre_completo,'-'), coalesce(c.sangre_paquetes||c.sangre_tipo,'-'), coalesce(replace(c.notas,chr(10),' / '),'-'), coalesce(c.procedimiento_planeado_cie9||':'||c.procedimiento_planeado_texto,'-'), coalesce(c.diagnostico_cie10||':'||c.diagnostico_texto,'-')) from public.cirugias c left join public.personal p on p.id=c.cirujano_id where c.id='${uuid(e.cx.rosa)}'`);
const TAM = [["1280", { width: 1280, height: 800 }], ["390", { width: 390, height: 844 }]] as const;
async function abrir(page: Page, e: Escenario, editar = true) {
  await page.goto(`/quirofano?vista=${page.viewportSize()!.width < 700 ? "dia" : "semana"}&fecha=${e.dia(1)}`);
  await expect(chip(page, e.prog.rosa)).toBeVisible({ timeout: 30_000 });
  await esperarHidratacion(chip(page, e.prog.rosa));
  await chip(page, e.prog.rosa).click();
  const ficha = page.getByRole("dialog", { name: /Rosa May/ });
  const mas = ficha.locator("[data-ms-mas-datos]");
  await quieto(page);
  if (await mas.isVisible()) await mas.click();
  if (editar) await ficha.locator("[data-ms-cambiar-datos]").click();
  return { page, ficha, datos: ficha.locator("[data-ms-datos]"), notas: ficha.getByRole("textbox", { name: "Notas" }), cirujano: ficha.getByRole("combobox"), guardar: ficha.locator("[data-ms-guardar-datos]") };
}
const limpiar = (e: Escenario) => psql(`update public.cirugias set sangre_paquetes=null, sangre_tipo=null, cirujano_id=null, notas=null where id='${uuid(e.cx.rosa)}'`);
const estado = async (d: Awaited<ReturnType<typeof abrir>>) => ({
  ficha: await d.ficha.count(), editando: await d.guardar.count(), notas: (await d.notas.count()) ? await d.notas.inputValue() : null,
  tarjeta: await tarjetaDeChoque(d.page).count() });

for (const [n, viewport] of TAM) for (const activo of [false, true]) {
  test(`datos ${n} ${activo ? "on" : "off"}`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, activo);
    const [, m2, m3] = e.j.medicos;
    const t = `${n}-${activo ? "on" : "off"}`;
    limpiar(e);
    if (!activo) {
      const a = await abrir(paginas[0], e);
      await foto(a.page, `ficha-editar-${t}`);
      await a.cirujano.selectOption({ label: m2 });
      await a.ficha.getByRole("switch", { name: "Requiere sangre" }).click();
      await a.notas.fill("Torre");
      await a.guardar.click();
      await expect(a.datos).toHaveAttribute("data-ms-datos", "");
      log(t, "guardado completo:", hay(e));
      await foto(a.page, `ficha-guardada-${t}`);
      await cerrar(); return;
    }
    // salidas de la tarjeta de notas
    for (const salida of ["dejar", "x", "escape", "velo", "poner", "juntar"]) {
      limpiar(e);
      const [a, b] = await Promise.all(paginas.map((p) => abrir(p, e)));
      await a.notas.fill("Nota de Ana"); await b.notas.fill("Nota de Beto");
      await a.guardar.click(); await expect(a.datos).toHaveAttribute("data-ms-datos", "");
      await b.guardar.click();
      const c = tarjetaDeChoque(b.page);
      await expect(c).toBeVisible();
      if (salida === "dejar") { await foto(b.page, `notas-tarjeta-${t}`); log(t, "texto tarjeta notas:", (await c.innerText()).replace(/\n+/g, " | ")); }
      if (salida === "dejar") await c.getByRole("button", { name: /^Dejar/ }).click();
      if (salida === "x") await c.getByRole("button", { name: "Cerrar" }).click();
      if (salida === "escape") await b.page.keyboard.press("Escape");
      if (salida === "velo") await b.page.mouse.click(8, 8);
      if (salida === "poner") await c.getByRole("button", { name: /^Poner/ }).click();
      if (salida === "juntar") await c.getByRole("button", { name: "Guardar los dos" }).click();
      await b.page.waitForTimeout(1500);
      log(t, "notas ·", salida, await estado(b), hay(e));
      if (salida === "escape" || salida === "velo") await foto(b.page, `notas-tras-${salida}-${t}`);
    }
    // Trampa: mi cirujano no choca, mis notas si; dejo las de Ana
    limpiar(e);
    {
      const [a, b] = await Promise.all(paginas.map((p) => abrir(p, e)));
      await a.notas.fill("Nota de Ana"); await b.notas.fill("Nota de Beto"); await b.cirujano.selectOption({ label: m3 });
      await a.guardar.click(); await expect(a.datos).toHaveAttribute("data-ms-datos", "");
      await b.guardar.click();
      await tarjetaDeChoque(b.page).getByRole("button", { name: /^Dejar/ }).click();
      await b.page.waitForTimeout(1200);
      log(t, "cirujano mio + notas chocan, dejar:", await estado(b), hay(e));
      await foto(b.page, `mixto-tras-dejar-${t}`);
      await b.guardar.click(); await b.page.waitForTimeout(1500);
      log(t, "  y otra vez Guardar:", await estado(b), hay(e));
      await b.page.keyboard.press("Escape"); await b.page.waitForTimeout(600);
      await b.ficha.getByRole("button", { name: "Cancelar" }).click(); await b.page.waitForTimeout(1500);
      log(t, "  tras Cancelar ficha dice:", (await b.datos.innerText()).replace(/\n+/g, " | "), hay(e));
    }
    // Dos datos chocan: cirujano poner, notas dejar
    limpiar(e);
    {
      const [a, b] = await Promise.all(paginas.map((p) => abrir(p, e)));
      await a.notas.fill("Nota de Ana"); await a.cirujano.selectOption({ label: m2 });
      await b.notas.fill("Nota de Beto"); await b.cirujano.selectOption({ label: m3 });
      await a.guardar.click(); await expect(a.datos).toHaveAttribute("data-ms-datos", "");
      await b.guardar.click();
      const c = tarjetaDeChoque(b.page);
      await expect(c.getByRole("heading", { name: "El cirujano ya cambió" })).toBeVisible();
      await foto(b.page, `cirujano-tarjeta-${t}`);
      log(t, "texto cirujano:", (await c.innerText()).replace(/\n+/g, " | "));
      await c.getByRole("button", { name: /^Poner/ }).click();
      await b.page.waitForTimeout(2000);
      log(t, "poner cirujano →", (await c.count()) ? (await c.innerText()).replace(/\n+/g, " | ") : "sin tarjeta", hay(e));
      await foto(b.page, `segunda-tarjeta-${t}`);
      if (await c.count()) await c.getByRole("button", { name: /^Dejar/ }).click();
      await b.page.waitForTimeout(1200);
      log(t, "  dejar notas:", await estado(b), hay(e));
    }
    // Sangre
    limpiar(e);
    {
      const [a, b] = await Promise.all(paginas.map((p) => abrir(p, e)));
      await a.ficha.getByRole("switch", { name: "Requiere sangre" }).click();
      await b.ficha.getByRole("switch", { name: "Requiere sangre" }).click();
      await b.ficha.getByRole("button", { name: "4", exact: true }).click();
      await b.ficha.getByRole("button", { name: "O−", exact: true }).click();
      await a.guardar.click(); await expect(a.datos).toHaveAttribute("data-ms-datos", "");
      await b.guardar.click();
      const c = tarjetaDeChoque(b.page); await expect(c).toBeVisible();
      await foto(b.page, `sangre-tarjeta-${t}`);
      log(t, "texto sangre:", (await c.innerText()).replace(/\n+/g, " | "));
      await c.getByRole("button", { name: "Cerrar" }).click(); await b.page.waitForTimeout(800);
      log(t, "sangre · X", await estado(b), hay(e));
      await b.guardar.click(); await c.getByRole("button", { name: /^Poner/ }).click(); await b.page.waitForTimeout(1500);
      log(t, "sangre · poner", await estado(b), hay(e));
    }
    // Lo mismo igual por los dos: sin tarjeta
    limpiar(e);
    {
      const [a, b] = await Promise.all(paginas.map((p) => abrir(p, e)));
      await a.notas.fill("Igual"); await b.notas.fill("Igual ");
      await a.guardar.click(); await expect(a.datos).toHaveAttribute("data-ms-datos", "");
      await b.guardar.click(); await b.page.waitForTimeout(1500);
      log(t, "mismo valor:", await estado(b), hay(e));
    }
    await cerrar();
  });
}

const buscarCod = async (r: ReturnType<Page["locator"]>, codigo: string, comp: string) => {
  await r.getByRole("combobox").fill(codigo);
  await r.locator(`[role="option"][data-codigo="${codigo}"]`).first().click();
  await r.getByRole("textbox", { name: /Complemento/ }).fill(comp);
};
for (const [n, viewport] of TAM) test(`codigos ${n}`, async ({ browser }) => {
  const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
  const quitar = () => psql(`update public.cirugias set procedimiento_planeado_cie9=null, diagnostico_cie10=null, procedimiento_planeado_texto='Hombro izq.', diagnostico_texto='Fractura' where id='${uuid(e.cx.rosa)}'`);
  const abre = async (p: Page, op: string, dx: string, q: string) => {
    const f = await abrir(p, e, false);
    await f.ficha.getByRole("button", { name: "Poner código" }).click();
    await buscarCod(f.ficha.locator("[data-codigo-operacion]"), op, `Operación de ${q}`);
    await buscarCod(f.ficha.locator("[data-codigo-diagnostico]"), dx, `Diagnóstico de ${q}`);
    return { ...f, g: f.ficha.locator("[data-guardar-codigo]") };
  };
  for (const salida of ["escape", "x", "dejar-dejar", "poner-dejar", "poner-poner"]) {
    quitar();
    const [a, b] = await Promise.all([abre(paginas[0], "79.35", "S42.2", "Ana"), abre(paginas[1], "81.52", "S72.0", "Beto")]);
    if (salida === "escape") await foto(a.page, `codigo-captura-${n}`);
    await a.g.click(); await expect(a.g).toHaveCount(0);
    await b.g.click();
    const c = tarjetaDeChoque(b.page); await expect(c).toBeVisible();
    log(n, "codigo texto:", (await c.innerText()).replace(/\n+/g, " | "));
    if (salida === "escape") { await foto(b.page, `codigo-tarjeta-${n}`); await b.page.keyboard.press("Escape"); }
    else if (salida === "x") await c.getByRole("button", { name: "Cerrar" }).click();
    else {
      const [p1, p2] = salida.split("-");
      await c.getByRole("button", { name: p1 === "poner" ? /^Poner/ : /^Dejar/ }).click();
      await b.page.waitForTimeout(2000);
      if (await c.count()) {
        log(n, "  2a tarjeta:", (await c.innerText()).replace(/\n+/g, " | "), "·", hay(e));
        await foto(b.page, `codigo-segunda-${n}`);
        await c.getByRole("button", { name: p2 === "poner" ? /^Poner/ : /^Dejar/ }).click();
      }
    }
    await b.page.waitForTimeout(1500);
    const comp = b.ficha.locator("[data-codigo-operacion]").getByRole("textbox", { name: /Complemento/ });
    log(n, "codigo ·", salida, { ficha: await b.ficha.count(), captura: await b.g.count(), op: (await comp.count()) ? await comp.inputValue() : null }, hay(e));
    if (salida === "poner-dejar") await foto(b.page, `codigo-poner-dejar-${n}`);
  }
  log(n, "tablas historial", psql(`select string_agg(table_schema||'.'||table_name, ',') from information_schema.tables where table_name ilike '%bitacora%' or table_name ilike '%historial%' or table_name ilike '%auditoria%'`));
  await cerrar();
});
