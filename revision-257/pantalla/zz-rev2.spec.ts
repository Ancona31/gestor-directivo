import { appendFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { entrarDosPersonas, tarjetaDeChoque } from "./apoyo/dos-personas";
import { clienteJefe, externa, sembrarMiServicio, uuid, quieto, type Escenario, entrarJefe } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { clienteDePruebas, idDe, ipDePrueba, psql } from "./apoyo/supabase";
const DIR = "/tmp/claude-0/s/083884356548/scratchpad/r257cap";
const log = (...a: unknown[]) => appendFileSync(`${DIR}/rev2.txt`, a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ") + "\n");
test.setTimeout(400_000);
test.use({ actionTimeout: 12_000 });
const foto = async (p: Page, n: string) => { await quieto(p); await p.screenshot({ path: `${DIR}/${n}.png` }); };
const plano = (s: string) => s.replace(/\n+/g, " | ");
const TAM = [["1280", { width: 1280, height: 800 }], ["390", { width: 390, height: 844 }]] as const;
const moderan = (e: Escenario, ids: string[]) => psql(`insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id) select '${e.unidadId}','${e.servicioId}',x,'${e.servicioId}' from unnest(array['${ids.join("','")}']::uuid[]) x on conflict do nothing`);
const paula = (e: Escenario) => psql(`with o as (insert into public.cirugias_otros_servicios (unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
   select '${e.unidadId}','${e.servicioId}',h.id,'Paula Ficticia Uc' from public.servicios_hospital h where h.unidad_id='${e.unidadId}' and h.abreviatura='CG' and h.quitado_en is null returning id, servicio_hospital_id)
   insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin, cirugia_otro_id, estado, espacio, origen)
   select '${e.unidadId}','${e.servicioId}',o.servicio_hospital_id,'${e.sala3}','${e.dia(1)}','vespertino',
     ('${e.dia(1)}'::timestamp + interval '15 hours') at time zone app.zona_horaria_unidad('${e.unidadId}'),
     ('${e.dia(1)}'::timestamp + interval '16 hours') at time zone app.zona_horaria_unidad('${e.unidadId}'), o.id,'programada',1,'apartado' from o`);
/** Sala con turnos de la colegiada y su ciclo en carga. */
const conSala = async (e: Escenario) => {
  const jefe = await clienteJefe(e.j);
  const { data, error } = await jefe.schema("app").rpc("fn_guardar_sala", { p_sala: null, p_datos: { nombre: "Sala 9", turnos: ["matutino", "vespertino"] }, p_version: null } as never);
  expect(error).toBeNull();
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
    select '${e.unidadId}','${e.servicioId}', j.id, '${e.lunes}'::date, daterange('${e.lunes}'::date,'${e.lunes}'::date+7), now()-interval '1 hour', now()+interval '1 day', now()+interval '1 day 3 hours'
    from public.colegiada_juntas j where j.unidad_id='${e.unidadId}' and j.quitada_en is null
    on conflict (unidad_id, junta_id, semana) do update set carga_desde=excluded.carga_desde, junta_en=excluded.junta_en, limite_en=excluded.limite_en`);
  return String(data);
};
const donBD = (e: Escenario) => psql(`select coalesce(max(donadores),0) from public.mesa_cirugia_datos where ref_id='${uuid(e.cx.rosa)}'`);
const anesBD = (e: Escenario) => psql(`select coalesce(string_agg(nombre, ',' order by creado_en),'-') from public.mesa_anestesiologos where unidad_id='${e.unidadId}' and anulado_en is null`);
const procBD = (e: Escenario) => psql(`select coalesce(max(procedencia),'-') from public.cirugias_otros_servicios where unidad_id='${e.unidadId}'`);
const abrirReq = async (page: Page, e: Escenario, base = "/quirofano/colegiada") => {
  await page.goto(`${base}?semana=${e.lunes}&vista=dia&dia=${e.dia(1)}`);
  const s = page.getByRole("button", { name: /R\.M\.K\./ }).first();
  await expect(s).toBeVisible({ timeout: 30_000 }); await esperarHidratacion(s); await s.click();
  const r = page.getByRole("dialog").locator("[data-requisitos]");
  await expect(r.getByRole("radio", { name: "0 donadores" })).toBeVisible();
  return r;
};
const abrirOf = async (page: Page, e: Escenario) => {
  await page.goto(`/quirofano/colegiada/oficial?dia=${e.dia(1)}`);
  const fila = page.locator("[data-fila-oficial]", { hasText: "Paula Ficticia" });
  await expect(fila).toBeVisible({ timeout: 30_000 }); await esperarHidratacion(fila);
  return { page, fila, turno: page.locator("[data-anestesiologo-turno]").first() };
};
const anes = async (p: { page: Page; turno: ReturnType<Page["locator"]> }, n: string) => { await p.turno.click(); await p.page.getByLabel("Buscar o escribir un nombre").fill(n); };

for (const [n, viewport] of TAM) for (const activo of [false, true]) test(`mesa y oficial ${n} ${activo ? "on" : "off"}`, async ({ browser }) => {
  const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, activo);
  const t = `${n}-${activo ? "on" : "off"}`;
  moderan(e, [uuid(await idDe(e.servicioId, e.j.medicos[0])), e.jefePersonal]);
  paula(e);
  // donadores
  for (const salida of [] as string[]) {
    psql(`update public.mesa_cirugia_datos set donadores=0 where ref_id='${uuid(e.cx.rosa)}'`);
    const [a, b] = await Promise.all(paginas.map((p) => abrirReq(p, e)));
    await a.getByRole("radio", { name: "2 donadores" }).click(); await expect.poll(() => donBD(e)).toBe("2");
    await b.getByRole("radio", { name: "1 donador" }).click(); await paginas[1].waitForTimeout(1500);
    const c = tarjetaDeChoque(paginas[1]);
    if (!activo) { log(t, "donadores: tarjeta", await c.count(), "bd", donBD(e)); await foto(paginas[1], `mesa-donadores-${t}`); continue; }
    if (salida === "x") { log(t, "donadores texto:", plano(await c.innerText())); await foto(paginas[1], `donadores-tarjeta-${t}`); }
    if (salida === "x") await c.getByRole("button", { name: "Cerrar" }).click();
    if (salida === "escape") await paginas[1].keyboard.press("Escape");
    if (salida === "dejar") await c.getByRole("button", { name: /^Dejar/ }).click();
    if (salida === "poner") await c.getByRole("button", { name: /^Poner/ }).click();
    await paginas[1].waitForTimeout(1200);
    log(t, "donadores ·", salida, "ficha abierta", await b.count(), "marcado", (await b.count()) ? await b.locator('[role=radio][aria-checked=true]').getAttribute("aria-label") : "-", "bd", donBD(e));
  }
  // anestesiólogo
  for (const salida of activo ? ["x", "escape", "dejar", "poner"] : ["-"]) {
    psql(`update public.mesa_anestesiologos set anulado_en=clock_timestamp(), anulado_por=puesto_por where unidad_id='${e.unidadId}' and anulado_en is null`);
    const [a, b] = await Promise.all(paginas.map((p) => abrirOf(p, e)));
    await anes(a, `Dra. Ficticia Uno ${salida}`); await anes(b, `Dr. Ficticio Dos ${salida}`);
    await a.page.locator("[data-poner-nuevo]").click(); await expect(a.turno).toContainText("Ficticia Uno", { timeout: 20_000 });
    await b.page.locator("[data-poner-nuevo]").click(); await b.page.waitForTimeout(1500);
    const c = tarjetaDeChoque(b.page);
    if (!activo) { log(t, "anestesiologo: bd", anesBD(e)); await foto(b.page, `oficial-anes-${t}`); continue; }
    if (salida === "x") { log(t, "anes texto:", plano(await c.innerText())); await foto(b.page, `anes-tarjeta-${t}`); await c.getByRole("button", { name: "Cerrar" }).click(); }
    if (salida === "escape") await b.page.keyboard.press("Escape");
    if (salida === "dejar") await c.getByRole("button", { name: /^Dejar/ }).click();
    if (salida === "poner") await c.getByRole("button", { name: /^Poner/ }).click();
    await b.page.waitForTimeout(1500);
    const campo = b.page.getByLabel("Buscar o escribir un nombre");
    log(t, "anes ·", salida, "escrito:", (await campo.count()) ? await campo.inputValue() : "(cerrada)", "bd", anesBD(e));
    if (salida === "escape") await foto(b.page, `anes-tras-escape-${t}`);
  }
  // procedencia
  for (const salida of activo ? ["x", "escape", "dejar", "poner"] : ["-"]) {
    psql(`update public.cirugias_otros_servicios set procedencia=null where unidad_id='${e.unidadId}'`);
    const [a, b] = await Promise.all(paginas.map((p) => abrirOf(p, e)));
    for (const p of [a, b]) await p.fila.click();
    await b.page.locator("[data-poner-procedencia]").getByRole("button", { name: "En cama" }).click();
    await b.page.getByLabel("Número de cama").fill("218");
    await a.page.locator("[data-poner-procedencia]").getByRole("button", { name: "Externo" }).click();
    await expect.poll(() => procBD(e)).toBe("Externo");
    await b.page.getByLabel("Número de cama").press("Enter"); await b.page.waitForTimeout(1500);
    const c = tarjetaDeChoque(b.page);
    if (!activo) { log(t, "procedencia bd", procBD(e)); await foto(b.page, `oficial-proc-${t}`); continue; }
    if (salida === "x") { log(t, "proc texto:", plano(await c.innerText())); await foto(b.page, `proc-tarjeta-${t}`); await c.getByRole("button", { name: "Cerrar" }).click(); }
    if (salida === "escape") await b.page.keyboard.press("Escape");
    if (salida === "dejar") await c.getByRole("button", { name: /^Dejar/ }).click();
    if (salida === "poner") await c.getByRole("button", { name: /^Poner/ }).click();
    await b.page.waitForTimeout(1500);
    const cama = b.page.getByLabel("Número de cama");
    log(t, "proc ·", salida, "cama:", (await cama.count()) ? await cama.inputValue() : "(sin campo)", "ficha:", (await b.page.locator("[data-ficha-oficial]").count()) ? plano(await b.page.locator("[data-ficha-oficial]").innerText()).slice(0, 160) : "cerrada", "bd", procBD(e));
    if (salida !== "poner") await foto(b.page, `proc-tras-${salida}-${t}`);
  }
  await cerrar();
});

for (const [n, viewport] of TAM) for (const activo of [false, true]) test(`moderador sin jefatura ${n} ${activo ? "on" : "off"}`, async ({ browser }) => {
  const e = await sembrarMiServicio(); paula(e); const s9 = await conSala(e);
  psql(`select app.proteger_guardados(id,'quirofano',${activo}) from public.servicios where unidad_id='${e.unidadId}'`);
  const t = `${n}-${activo ? "on" : "off"}`;
  const med = uuid(await idDe(e.servicioId, e.j.medicos[0])); const correo = `mod-${randomUUID().slice(0, 8)}@ejemplo.test`, contrasena = `Prueba-${randomUUID().slice(0, 12)}`;
  const { data: u } = await clienteDePruebas().auth.admin.createUser({ email: correo, password: contrasena, email_confirm: true });
  psql(`update public.personal set auth_user_id='${uuid(u.user!.id)}' where id='${med}'`); moderan(e, [med]);
  const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 700, extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
  ctx.setDefaultTimeout(15_000);
  const p = await ctx.newPage(); await p.goto("/entrar"); await p.getByLabel("Correo").fill(correo); await p.getByLabel("Contraseña").fill(contrasena); await p.getByRole("button", { name: "Entrar" }).click();
  await expect(p).toHaveURL(/\/colegiada$/, { timeout: 20_000 });
  const r = await abrirReq(p, e, "/colegiada/tablero");
  await r.getByRole("radio", { name: "2 donadores" }).click(); await p.waitForTimeout(1500);
  log(t, "MOD donadores bd", donBD(e), "alerta", await r.getByRole("alert").allInnerTexts()); await foto(p, `mod-donadores-${t}`);
  await p.keyboard.press("Escape"); await quieto(p);
  if (viewport.width > 700) await p.locator("[data-boton-oficial]").first().click(); else await p.goto(`/colegiada/tablero/oficial?dia=${e.dia(1)}`);
  await p.waitForTimeout(3000); log(t, "MOD url oficial", p.url().replace(/^.*:\d+/, ""));
  let fila = p.locator("[data-fila-oficial]", { hasText: "Paula Ficticia" });
  if (!(await fila.count())) { await p.goto(`/colegiada/tablero/oficial?dia=${e.dia(1)}`); await p.waitForTimeout(2500); fila = p.locator("[data-fila-oficial]", { hasText: "Paula Ficticia" }); }
  await foto(p, `mod-oficial-${t}`);
  if (await fila.count()) {
    await anes({ page: p, turno: p.locator("[data-anestesiologo-turno]").first() }, "Dra. Mod Uno"); await p.locator("[data-poner-nuevo]").click(); await p.waitForTimeout(2000);
    log(t, "MOD anes bd", anesBD(e));
    await fila.click(); await p.locator("[data-poner-procedencia]").getByRole("button", { name: "Externo" }).click(); await p.waitForTimeout(2000);
    log(t, "MOD proc bd", procBD(e)); await foto(p, `mod-proc-${t}`);
  }
  // código desde la mesa (de su servicio, sin código)
  psql(`update public.cirugias set procedimiento_planeado_cie9=null where id='${uuid(e.cx.pedro)}'; insert into public.mesa_cirugia_datos (unidad_id,servicio_id,ref_tipo,ref_id,servicio_hospital_id,subida_en,subida_por) values ('${e.unidadId}','${e.servicioId}','cirugia','${uuid(e.cx.pedro)}','${e.sh}',now(),'${med}')`);
  await p.goto(`/colegiada/tablero?semana=${e.lunes}&vista=dia&dia=${e.lunes}`); await p.waitForTimeout(2500);
  const mas = viewport.width > 700 ? p.locator('button[data-libre][aria-label^="Sala 9, "]').first() : p.locator(`[data-qt-celda*="${s9}"] [data-tipo="mas"]`).first();
  await mas.click().catch(() => log(t, "MOD sin + "));
  await quieto(p); await foto(p, `mod-cola-${t}`);
  const el = viewport.width > 700 ? p.locator(`[data-ref='${e.cx.pedro}'] button.mesa-eli-t`) : p.locator(`[data-item-cola='${e.cx.pedro}']`);
  if (await el.count()) {
    await el.first().click(); const cap = p.locator("[data-mesa-codigo]"); await cap.getByRole("combobox").fill("79.35"); await cap.locator('[role="option"][data-codigo="79.35"]').first().click(); await cap.getByRole("textbox", { name: /Complemento/ }).fill("De moderador");
    await cap.locator("[data-guardar-codigo]").click(); await p.waitForTimeout(2500);
    log(t, "MOD codigo bd", psql(`select procedimiento_planeado_cie9||':'||procedimiento_planeado_texto||':'||estado from public.cirugias where id='${uuid(e.cx.pedro)}'`));
  } else log(t, "MOD no ve la cirugía sin código");
  await foto(p, `mod-codigo-${t}`);
  await ctx.close();
});

for (const [n, viewport] of TAM) test(`codigo en la mesa, propio y ajeno ${n}`, async ({ browser }) => {
  const e = await sembrarMiServicio(); const s9 = await conSala(e);
  const s2 = randomUUID();
  psql(`insert into public.servicios (id, unidad_id, nombre, clave) values ('${s2}','${e.unidadId}','Cirugía General E2E','cirugia-general');
        insert into public.configuracion_servicio (servicio_id, unidad_id) values ('${s2}','${e.unidadId}') on conflict do nothing;
        update public.servicios_hospital set servicio_argus_id='${s2}' where unidad_id='${e.unidadId}' and abreviatura='CG'`);
  psql(`select app.proteger_guardados(id,'quirofano',true) from public.servicios where unidad_id='${e.unidadId}'`);
  const cg = uuid(psql(`select id from public.servicios_hospital where unidad_id='${e.unidadId}' and abreviatura='CG' and quitado_en is null`));
  const jefe2 = uuid(psql(`insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo) values ('${e.unidadId}','${s2}','jefe','Dra. Jefa Cirugía Ficticia') returning id`));
  const ajena = externa({ unidadId: e.unidadId, servicioId: s2, jefePersonal: jefe2 }, "karla");
  const medUro = e.cx.pedro;
  psql(`update public.cirugias set procedimiento_planeado_cie9=null where id in ('${ajena}','${uuid(medUro)}');
        insert into public.mesa_cirugia_datos (unidad_id,servicio_id,ref_tipo,ref_id,servicio_hospital_id,subida_en,subida_por) values
        ('${e.unidadId}','${e.servicioId}','cirugia','${uuid(medUro)}','${e.sh}',now(),'${e.jefePersonal}'), ('${e.unidadId}','${e.servicioId}','cirugia','${ajena}','${cg}',now(),'${e.jefePersonal}')`);
  const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 700, extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } }); ctx.setDefaultTimeout(15_000);
  const p = await ctx.newPage(); await entrarJefe(p, e.j);
  const bd = (id: string) => psql(`select coalesce(procedimiento_planeado_cie9,'-')||':'||coalesce(procedimiento_planeado_texto,'-')||':'||estado from public.cirugias where id='${id}'`);
  for (const [cual, id, sh] of [["ajena", ajena, "CG"], ["propia", medUro, "ORT"]] as const) {
    await p.goto(`/quirofano/colegiada?semana=${e.lunes}&vista=dia&dia=${e.lunes}`); await p.waitForTimeout(2500);
    const mas = viewport.width > 700 ? p.locator('button[data-libre][aria-label^="Sala 9, "]').first() : p.locator(`[data-qt-celda*="${s9}"] [data-tipo="mas"]`).first();
    await mas.click(); await quieto(p);
    const d = p.getByRole("dialog").last();
    let el = viewport.width > 700 ? p.locator(`[data-ref='${id}'] button.mesa-eli-t`) : p.locator(`[data-item-cola='${id}']`);
    if (!(await el.count())) for (const b of await d.locator(".mesa-stabs button, [role=group] button").all()) { await b.click().catch(() => undefined); await p.waitForTimeout(300); if (await el.count()) break; }
    await foto(p, `mesa-cola-${cual}-${n}`);
    if (!(await el.count())) { log(n, "MESA", cual, "no se ofrece en la cola:", plano(await d.innerText()).slice(0, 300)); continue; }
    await el.first().click();
    const cap = p.locator("[data-mesa-codigo]"); await cap.getByRole("combobox").fill("81.52"); await cap.locator('[role="option"][data-codigo="81.52"]').first().click(); await cap.getByRole("textbox", { name: /Complemento/ }).fill("Lo mío");
    psql(`update public.cirugias set procedimiento_planeado_cie9='79.35', procedimiento_planeado_texto='Del servicio' where id='${id}'`);
    await cap.locator("[data-guardar-codigo]").click(); await p.waitForTimeout(1800);
    const c = tarjetaDeChoque(p);
    log(n, "MESA", cual, "tarjeta:", (await c.count()) ? plano(await c.innerText()) : "no", "bd", bd(id)); await foto(p, `mesa-codigo-${cual}-${n}`);
    if (await c.count()) {
      await c.getByRole("button", { name: /^Dejar/ }).click(); await p.waitForTimeout(1200);
      log(n, "MESA", cual, "tras dejar: captura", await cap.count(), "bd", bd(id)); await foto(p, `mesa-codigo-${cual}-dejar-${n}`);
      await cap.locator("[data-guardar-codigo]").click(); await p.waitForTimeout(1500);
      const pon = c.getByRole("button", { name: /^Poner/ });
      if (await pon.count()) { await pon.click(); await p.waitForTimeout(2500); log(n, "MESA", cual, "tras poner: captura", await cap.count(), "error:", (await cap.count()) ? await cap.getByRole("alert").allInnerTexts() : "", "bd", bd(id)); await foto(p, `mesa-codigo-${cual}-poner-${n}`); }
    }
  }
  await ctx.close();
});
