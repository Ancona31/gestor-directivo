import { appendFileSync } from "node:fs";
import { expect, test, type Page, type Route } from "@playwright/test";
import { entrarDosPersonas, tarjetaDeChoque } from "./apoyo/dos-personas";
import { arrastrarRaton, abrirCola, chip, entrarJefe, quieto, sembrarMiServicio, uuid, type Escenario } from "./apoyo/mi-servicio-bloques";
import { cajaVisible } from "./apoyo/caja-visible";
import { esperarHidratacion } from "./apoyo/reposo";
import { clienteAnonimo, idDe, ipDePrueba, psql } from "./apoyo/supabase";
const DIR = "/tmp/claude-0/s/083884356548/scratchpad/r257cap";
const log = (...a: unknown[]) => appendFileSync(`${DIR}/rev3.txt`, a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ") + "\n");
test.setTimeout(400_000); test.use({ actionTimeout: 12_000 });
const foto = async (p: Page, n: string) => { await quieto(p); await p.screenshot({ path: `${DIR}/${n}.png` }); };
const plano = (s: string) => s.replace(/\n+/g, " | ");
const TAM = [["1280", { width: 1280, height: 800 }], ["390", { width: 390, height: 844 }]] as const;
async function romper(page: Page, modo: "sin red" | "perdida", una = false) {
  let n = 0;
  const manejar = async (ruta: Route) => { const p = ruta.request(); if (p.method() !== "POST" || !p.headers()["next-action"] || (una && n > 0)) return ruta.fallback(); n++; if (modo === "perdida") await ruta.fetch(); return ruta.abort("connectionreset"); };
  await page.route("**/*", manejar); return () => page.unroute("**/*", manejar);
}
const hay = (e: Escenario) => psql(`select concat_ws('|', coalesce(p.nombre_completo,'-'), coalesce(c.sangre_paquetes||c.sangre_tipo,'-'), coalesce(replace(c.notas,chr(10),' / '),'-'), coalesce(c.procedimiento_planeado_cie9||':'||c.procedimiento_planeado_texto,'-')) from public.cirugias c left join public.personal p on p.id=c.cirujano_id where c.id='${uuid(e.cx.rosa)}'`);
const cambios = (e: Escenario) => psql(`select count(*) from auditoria.cambios where registro_id::text='${uuid(e.cx.rosa)}'`);
async function abrir(page: Page, e: Escenario, editar = true) {
  await page.goto(`/quirofano?vista=${page.viewportSize()!.width < 700 ? "dia" : "semana"}&fecha=${e.dia(1)}`);
  await expect(chip(page, e.prog.rosa)).toBeVisible({ timeout: 30_000 }); await esperarHidratacion(chip(page, e.prog.rosa)); await chip(page, e.prog.rosa).click();
  const ficha = page.getByRole("dialog", { name: /Rosa May/ }); await quieto(page);
  const mas = ficha.locator("[data-ms-mas-datos]"); if (await mas.isVisible()) await mas.click();
  if (editar) await ficha.locator("[data-ms-cambiar-datos]").click();
  return { page, ficha, datos: ficha.locator("[data-ms-datos]"), notas: ficha.getByRole("textbox", { name: "Notas" }), guardar: ficha.locator("[data-ms-guardar-datos]") };
}
for (const [n, viewport] of TAM) test(`red ${n}`, async ({ browser }) => {
  const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true); const [p, q] = paginas;
  for (const modo of ["sin red", "perdida"] as const) {
    psql(`update public.cirugias set notas=null where id='${uuid(e.cx.rosa)}'`);
    const d = await abrir(p, e); const antes = cambios(e);
    await d.notas.fill(`Nota ${modo}`); const rep = await romper(p, modo); await d.guardar.click(); await p.waitForTimeout(7000);
    log(n, "datos", modo, "→ alerta", await d.ficha.getByRole("alert").allInnerTexts(), "notas", (await d.notas.count()) ? await d.notas.inputValue() : "(cerrado)", hay(e));
    await foto(p, `red-datos-${modo.replace(" ", "")}-${n}`); await rep();
    if (await d.guardar.count()) { await d.guardar.click(); await p.waitForTimeout(2500); }
    log(n, "  repetir → tarjeta", await tarjetaDeChoque(p).count(), "editando", await d.guardar.count(), hay(e), "cambios", Number(cambios(e)) - Number(antes));
  }
  { // se pierde la respuesta, otra persona cambia y luego repito
    psql(`update public.cirugias set notas=null where id='${uuid(e.cx.rosa)}'`);
    const [a, b] = await Promise.all([abrir(p, e), abrir(q, e)]);
    await a.notas.fill("De Ana"); const rep = await romper(p, "perdida"); await a.guardar.click(); await p.waitForTimeout(6500);
    await b.notas.fill("De Beto"); await b.guardar.click(); await q.waitForTimeout(1500); const c = tarjetaDeChoque(q); if (await c.count()) await c.getByRole("button", { name: /^Poner/ }).click(); await q.waitForTimeout(1500);
    log(n, "perdida+otro: bd", hay(e)); await rep(); await a.guardar.click(); await p.waitForTimeout(2500);
    log(n, "  Ana repite: tarjeta", await tarjetaDeChoque(p).count(), "editando", await a.guardar.count(), "bd", hay(e), "dice:", (await a.guardar.count()) ? "" : plano(await a.datos.innerText())); await foto(p, `red-otro-${n}`);
  }
  { // la tarjeta abierta y se corta al «Poner»
    psql(`update public.cirugias set notas=null where id='${uuid(e.cx.rosa)}'`);
    const [a, b] = await Promise.all([abrir(p, e), abrir(q, e)]);
    await a.notas.fill("Primera"); await a.guardar.click(); await p.waitForTimeout(1500); await b.notas.fill("Segunda"); await b.guardar.click(); const c = tarjetaDeChoque(q); await expect(c).toBeVisible();
    const rep = await romper(q, "sin red"); await c.getByRole("button", { name: "Guardar los dos" }).click(); await q.waitForTimeout(7000);
    log(n, "corte en la tarjeta (los dos): tarjeta", await c.count(), "alerta", await b.ficha.getByRole("alert").allInnerTexts(), "notas", (await b.notas.count()) ? plano(await b.notas.inputValue()) : "-", hay(e)); await foto(q, `red-tarjeta-${n}`); await rep();
    if (await c.count()) await c.getByRole("button", { name: "Cerrar" }).click();
    if (await b.guardar.count()) { await b.guardar.click(); await q.waitForTimeout(2000); if (await c.count()) log(n, "  repite: tarjeta otra vez", plano(await c.innerText())); }
    log(n, "  final", hay(e), "tarjeta", await c.count()); await foto(q, `red-tarjeta-repite-${n}`);
  }
  { // código
    psql(`update public.cirugias set procedimiento_planeado_cie9=null, diagnostico_cie10='S42.2', diagnostico_texto='F' where id='${uuid(e.cx.rosa)}'`);
    const d = await abrir(p, e, false); await d.ficha.getByRole("button", { name: "Poner código" }).click(); const op = d.ficha.locator("[data-codigo-operacion]");
    await op.getByRole("combobox").fill("79.35"); await op.locator('[role="option"][data-codigo="79.35"]').first().click(); await op.getByRole("textbox", { name: /Complemento/ }).fill("Con red mala");
    const g = d.ficha.locator("[data-guardar-codigo]"); const antes = cambios(e); const rep = await romper(p, "perdida"); await g.click(); await p.waitForTimeout(3000);
    log(n, "codigo perdida: alerta", await d.ficha.getByRole("alert").allInnerTexts(), "bd", hay(e)); await foto(p, `red-codigo-${n}`); await rep(); await g.click(); await p.waitForTimeout(2000);
    log(n, "  repetir: tarjeta", await tarjetaDeChoque(p).count(), "captura", await g.count(), "bd", hay(e), "cambios", Number(cambios(e)) - Number(antes));
  }
  await cerrar();
});
for (const [n, viewport] of TAM) for (const activo of [false, true]) test(`cola ${n} ${activo}`, async ({ browser }) => {
  const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, activo); const tel = viewport.width < 700, t = `${n}-${activo ? "on" : "off"}`;
  const bd = () => psql(`select coalesce(string_agg(split_part(pa.nombre_completo,' ',1),',' order by o.posicion),'(sugerido)') from public.cola_orden o join public.cirugias c on c.id=o.cirugia_id join public.pacientes pa on pa.id=c.paciente_id where o.servicio_id='${e.servicioId}' and cola='externa' and o.anulado_en is null`);
  const abre = async (p: Page) => { await p.goto(`/quirofano?vista=${tel ? "dia" : "semana"}&fecha=${e.dia(1)}`);
    if (tel) { const b = p.locator("[data-boton-por-programar]"); await expect(b).toBeVisible({ timeout: 30_000 }); await esperarHidratacion(b); await b.click(); await p.getByRole("dialog").locator("[data-ms-pestana='externa']").click(); }
    else { const x = p.locator("[data-ms-tira-cola='externa'], [data-ms-pestana='externa']").first(); await expect(x).toBeVisible({ timeout: 30_000 }); await esperarHidratacion(x); await abrirCola(p, "externa"); await p.locator("[data-ms-acomodar-boton]").click(); } await quieto(p); };
  const ids = (p: Page) => p.locator("[data-ms-cola-item]:visible").evaluateAll((l) => l.map((x) => x.getAttribute("data-ms-cola-item")!));
  const subir = async (p: Page, k: number) => { const l = await ids(p); const f = (i: string) => p.locator(`[data-ms-cola-item='${i}']:visible`);
    if (tel) { const cdp = await p.context().newCDPSession(p); const ev = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      const a = await cajaVisible(p.locator(`[data-ms-asa-de='${l[k]}']`)); const x = a.x + a.width / 2, y = a.y + a.height / 2; await ev("touchStart", x, y); await ev("touchMove", x, y - 8); await expect(p.locator("body[data-ms-arrastrando]")).toHaveCount(1); const b = await cajaVisible(f(l[0])); for (let i = 1; i <= 12; i++) await ev("touchMove", x, y + ((b.y + 5 - y) * i) / 12); await ev("touchEnd"); await expect(p.locator("body[data-ms-arrastrando]")).toHaveCount(0); await cdp.detach(); }
    else { const g = await arrastrarRaton(p, f(l[k]), () => f(l[0])); const b = await cajaVisible(f(l[0])); await p.mouse.move(b.x + b.width / 2, b.y + 5, { steps: 4 }); await g.soltar(); } };
  for (const salida of activo ? ["poner"] : ["-"]) {
    psql(`delete from public.cola_orden where servicio_id='${e.servicioId}'`); await paginas[1].routeWebSocket(/\/realtime\//, () => undefined); await Promise.all(paginas.map(abre)); const c = tarjetaDeChoque(paginas[1]);
    await subir(paginas[0], 2); await paginas[0].waitForTimeout(2000); const ana = bd(); await subir(paginas[1], 1); await paginas[1].waitForTimeout(2000); log(t, "· ana", ana, "tarjeta", await c.count(), bd());
    if (!activo) { log(t, "cola ana", ana, "tras beto", bd(), "tarjeta", await c.count()); await foto(paginas[1], `cola-${t}`); continue; }
    if (salida === "escape") { log(t, "cola texto", plano(await c.innerText())); await foto(paginas[1], `cola-tarjeta-${t}`); await paginas[1].keyboard.press("Escape"); }
    if (salida === "x") await c.getByRole("button", { name: "Cerrar" }).click(); if (salida === "poner") await c.getByRole("button", { name: /^Poner/ }).click();
    await paginas[1].waitForTimeout(2500); log(t, "cola ·", salida, "ana", ana, "bd", bd(), "pantalla", plano((await paginas[1].locator("[data-ms-cola-item]:visible").allInnerTexts()).map((x) => x.split("\n").find((y) => /[a-z]{3}/.test(y)) ?? "").join(","))); await foto(paginas[1], `cola-tras-${salida}-${t}`);
    if (salida === "poner") { await subir(paginas[1], 2); await subir(paginas[1], 1); await paginas[1].waitForTimeout(3000); log(t, "cola dos seguidas mías: tarjeta", await c.count(), bd()); }
  }
  await cerrar();
});
test("segundo hospital", async ({ browser }) => {
  const [e1, e2] = [await sembrarMiServicio(), await sembrarMiServicio()];
  for (const e of [e1, e2]) psql(`select app.proteger_guardados('${e.servicioId}','quirofano',true)`);
  psql(`update public.pacientes set nombre_completo='Zulema Secreta Uno' where id=(select paciente_id from public.cirugias where id='${uuid(e1.cx.rosa)}')`);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } }); const p = await ctx.newPage(); await entrarJefe(p, e2.j);
  for (const u of [`/quirofano?vista=semana&fecha=${e1.dia(1)}`, `/quirofano/colegiada?semana=${e1.lunes}`, `/quirofano/colegiada/oficial?dia=${e1.dia(1)}`]) { await p.goto(u); await p.waitForTimeout(3000); log("H2", u.split("?")[0], "ve Zulema:", (await p.content()).includes("Zulema"), "programación ajena:", (await p.content()).includes(e1.prog.rosa)); await foto(p, `h2-${u.split("?")[0].replace(/\//g, "_")}`); }
  const c = clienteAnonimo(); await c.auth.signInWithPassword({ email: e2.j.correo, password: e2.j.contrasena }); const app = c.schema("app");
  const k = crypto.randomUUID();
  for (const [f, a] of [["fn_ms_datos", { p_programacion: e1.prog.rosa, p_version: null, p_notas: "intruso", p_visto: { notas: null }, p_clave: k }], ["fn_completar_codigo", { p_cirugia: e1.cx.rosa, p_procedimiento_cie9: "79.35", p_procedimiento_texto: "x", p_visto: { operacion: null } }], ["fn_mesa_completar_codigo", { p_ref_tipo: "cirugia", p_ref_id: e1.cx.rosa, p_procedimiento_cie9: "79.35", p_procedimiento_texto: "x", p_visto: { operacion: null } }], ["fn_mesa_requisitos", { p_ref_tipo: "cirugia", p_ref_id: e1.cx.rosa, p_datos: { donadores: 2 }, p_visto: { donadores: 1 } }], ["fn_mesa_poner_anestesiologo", { p_fecha: e1.dia(1), p_sala: e1.sala3, p_turno: "matutino", p_programacion: null, p_nombre: "x", p_visto: { nombre: "y" } }], ["fn_mesa_poner_procedencia", { p_programacion: e1.prog.rosa, p_procedencia: "Externo", p_visto: { procedencia: null } }], ["fn_ordenar_cola", { p_cola: "externa", p_ids: [e1.cx.luis, e1.cx.pedro], p_visto: { orden: [], lista: [] } }]] as const) {
    const { data, error } = await app.rpc(f as never, a as never); log("H2", f, error ? `${error.code} ${error.message} ${error.details ?? ""}` : data as object);
  }
  await ctx.close();
});
test("historial y mesa: dejar y cancelar", async ({ browser }) => {
  const { e, paginas, cerrar } = await entrarDosPersonas(browser, { width: 1280, height: 800 }, true);
  psql(`update public.cirugias set procedimiento_planeado_cie9=null where id='${uuid(e.cx.rosa)}'`);
  const pon = async (p: Page, cod: string, x: string) => { const d = await abrir(p, e, false); await d.ficha.getByRole("button", { name: "Poner código" }).click(); for (const [s, c] of [["operacion", cod], ["diagnostico", "S42.2"]]) { const o = d.ficha.locator(`[data-codigo-${s}]`); await o.getByRole("combobox").fill(c); await o.locator(`[role="option"][data-codigo="${c}"]`).first().click(); await o.getByRole("textbox", { name: /Complemento/ }).fill(s === "operacion" ? x : "Igual"); } return d.ficha.locator("[data-guardar-codigo]"); };
  const [ga, gb] = [await pon(paginas[0], "79.35", "Ana"), await pon(paginas[1], "81.52", "Beto")]; await ga.click(); await paginas[0].waitForTimeout(1500); await gb.click(); await tarjetaDeChoque(paginas[1]).getByRole("button", { name: /^Poner/ }).click(); await paginas[1].waitForTimeout(1500);
  log("HIST", psql(`select string_agg(to_jsonb(x)::text, chr(10) order by x.id) from (select * from auditoria.cambios where registro_id::text='${uuid(e.cx.rosa)}' order by 1 desc limit 2) x`).slice(0, 2500));
  await cerrar();
});

for (const [n, viewport] of TAM) test(`salir del aviso en la mesa ${n}`, async ({ browser }) => {
  const e = await sembrarMiServicio(); const jefe = clienteAnonimo(); await jefe.auth.signInWithPassword({ email: e.j.correo, password: e.j.contrasena });
  const { error, data } = await jefe.schema("app").rpc("fn_guardar_sala", { p_sala: null, p_datos: { nombre: "Sala 9", turnos: ["matutino"] }, p_version: null } as never); expect(error).toBeNull(); const s9 = String(data);
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en) select '${e.unidadId}','${e.servicioId}', j.id, '${e.lunes}'::date, daterange('${e.lunes}'::date,'${e.lunes}'::date+7), now()-interval '1 hour', now()+interval '1 day', now()+interval '1 day 3 hours' from public.colegiada_juntas j where j.unidad_id='${e.unidadId}' and j.quitada_en is null on conflict (unidad_id, junta_id, semana) do update set carga_desde=excluded.carga_desde, junta_en=excluded.junta_en, limite_en=excluded.limite_en;
    select app.proteger_guardados('${e.servicioId}','quirofano',true); update public.cirugias set procedimiento_planeado_cie9=null where id='${uuid(e.cx.pedro)}';
    insert into public.mesa_cirugia_datos (unidad_id,servicio_id,ref_tipo,ref_id,servicio_hospital_id,subida_en,subida_por) values ('${e.unidadId}','${e.servicioId}','cirugia','${uuid(e.cx.pedro)}','${e.sh}',now(),'${e.jefePersonal}')`);
  const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 700, extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } }); ctx.setDefaultTimeout(12_000); const p = await ctx.newPage(); await entrarJefe(p, e.j);
  await p.goto(`/quirofano/colegiada?semana=${e.lunes}&vista=dia&dia=${e.lunes}`); await p.waitForTimeout(2500); const pc = viewport.width > 700;
  await (pc ? p.locator('button[data-libre][aria-label^="Sala 9, "]').first() : p.locator(`[data-qt-celda*="${s9}"] [data-tipo="mas"]`).first()).click();
  const el = pc ? p.locator(`[data-ref='${e.cx.pedro}'] button.mesa-eli-t`) : p.locator(`[data-item-cola='${e.cx.pedro}']`); await el.first().click();
  const cap = p.locator("[data-mesa-codigo]"); await cap.getByRole("combobox").fill("81.52"); await cap.locator('[role="option"][data-codigo="81.52"]').first().click(); await cap.getByRole("textbox", { name: /Complemento/ }).fill("Lo mío");
  { const r = await jefe.schema("app").rpc("fn_mesa_completar_codigo", { p_ref_tipo: "cirugia", p_ref_id: e.cx.pedro, p_procedimiento_cie9: "79.35", p_procedimiento_texto: "De otra" } as never); expect(r.error).toBeNull(); }
  p.on("request", (r) => { if (r.method() === "POST") log(n, "   POST", r.url().replace(/.*:\d+/, "").slice(0, 60), (r.postData() ?? "").slice(0, 60)); });
  await cap.locator("[data-guardar-codigo]").click(); await tarjetaDeChoque(p).getByRole("button", { name: /^Dejar/ }).click(); await p.waitForTimeout(800); await foto(p, `mesa-tras-dejar-${n}`);
  await cap.getByRole("button", { name: "Cancelar" }).click(); await p.waitForTimeout(3000); await el.first().click(); await p.waitForTimeout(2500);
  log(n, "mesa: dejar, cancelar y tocarla otra vez → pide código otra vez:", await cap.count(), "estado", psql(`select estado from public.cirugias where id='${uuid(e.cx.pedro)}'`)); await foto(p, `mesa-tras-dejar-otra-${n}`);
  await cap.getByRole("button", { name: "Cancelar" }).click(); await p.waitForTimeout(20_000); await el.first().click(); await p.waitForTimeout(2500);
  log(n, "  cancelar, esperar 20 s con la hoja abierta: pide código", await cap.count());
  if (await cap.count()) { await cap.getByRole("button", { name: "Cancelar" }).click(); await p.waitForTimeout(400); for (let k = 0; k < 3 && (await p.getByRole("dialog").count()); k++) { await p.keyboard.press("Escape"); await p.waitForTimeout(500); } log(n, "  hojas abiertas", await p.getByRole("dialog").count()); await p.waitForTimeout(15_000);
    await (pc ? p.locator('button[data-libre][aria-label^="Sala 9, "]').first() : p.locator(`[data-qt-celda*="${s9}"] [data-tipo="mas"]`).first()).click(); await el.first().click(); await p.waitForTimeout(2500); log(n, "  cerrar todo, esperar 15 s: pide código", await cap.count(), "estado", psql(`select estado from public.cirugias where id='${uuid(e.cx.pedro)}'`)); }
  await ctx.close();
});
