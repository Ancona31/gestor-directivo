import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { comparticiones, simularCompartir, simularImpresora } from "./apoyo/impresion";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  clienteAnonimo,
  idDe,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Tras imprimir o compartir una solicitud, la pantalla sigue al día: la hoja cerrada no deja su botón
 * «cargando», que detenía la puesta al día hasta recargar o cambiar de módulo.
 * Datos ficticios; nada depende de la hora del día.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const COMPUTADORA = { width: 1280, height: 860 };
const TELEFONO = { width: 390, height: 844 };

const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};
const impresa = (id: string) =>
  psql(`select count(*) from public.pendiente_solicitudes
         where pendiente_id = '${uuid(id)}' and deshecha_en is null`);

/** Un servicio con tres pacientes sin pendientes; los pendientes los agrega OTRA persona. */
async function escenario() {
  const otra = `Residente Prueba Otra ${randomUUID().slice(0, 6)}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: otra, grado: "R3", guardia: "B" }],
  });
  const d = await dispositivoDe(j.servicioId, otra);
  const estancias: Record<string, string> = {};
  for (const cama of ["501", "502", "503"]) {
    const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `Paciente Prueba Al Dia ${cama}`,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1960OR",
      p_diagnostico_cie10: "S52.5",
      p_diagnostico_texto: "Fractura de radio distal izquierdo",
      p_lado: "izquierdo",
      p_cama: cama,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_requiere_protocolo: false,
    } as never);
    if (error) throw new Error(`ingreso: ${error.message}`);
    estancias[cama] = (data as { estancia_id: string }).estancia_id;
  }
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(),
               cierre_decision = 'no_aplica'
         where servicio_id = '${uuid(j.servicioId)}' and estado = 'abierto'`);
  const otraAgrega = async (cama: string, tipo = "actualizar_labs", texto = "") => {
    const r = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estancias[cama],
      p_tipo: tipo, ...(texto ? { p_descripcion: texto } : {}),
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
    return (r.data as { id: string }).id;
  };
  return { j, otraAgrega, estancias };
}

async function enPendientes(
  browser: Browser,
  vista: { width: number; height: number },
  guiones: (() => void)[],
  j: { servicioId: string; residente: string },
): Promise<{ ctx: BrowserContext; page: Page }> {
  const telefono = vista.width < 1280;
  const ctx = await browser.newContext({
    viewport: vista,
    hasTouch: telefono,
    isMobile: vista === TELEFONO,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  for (const g of guiones) await ctx.addInitScript(g);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  }
  await page.waitForLoadState("load");
  await page.goto("/pendientes");
  return { ctx, page };
}

const renglon = (page: Page, id: string) => page.locator(`[data-vigente="${id}"]:visible`).first();
const hojaDe = (page: Page) => page.getByRole("dialog", { name: /Imprimir solicitud ·/ });

/** Antes de imprimir, lo de la otra persona ya llega solo: el en vivo está conectado. */
async function conectado(page: Page, otraAgrega: (cama: string) => Promise<string>, id: string) {
  await expect(renglon(page, id)).toBeVisible({ timeout: 20_000 });
  await esperarHidratacion(renglon(page, id).locator("[data-circulo]"));
  const previo = await otraAgrega("502");
  await expect(renglon(page, previo)).toBeVisible({ timeout: 20_000 });
}

async function tocarImprimir(page: Page, id: string) {
  await renglon(page, id).locator("[data-circulo]").click();
  const boton = hojaDe(page).locator("[data-imprimir-formato]");
  await expect(boton).toBeEnabled({ timeout: 45_000 });
  await boton.click();
}

/** La hoja ya se cerró y quedó marcada: lo que agregue otra persona llega solo. */
async function loDeOtraLlegaSolo(
  page: Page,
  otraAgrega: (cama: string) => Promise<string>,
  id: string,
) {
  await expect(hojaDe(page)).toBeHidden({ timeout: 45_000 });
  await expect.poll(() => impresa(id), { timeout: 20_000 }).toBe("1");
  await expect(page.getByText("Solicitud impresa", { exact: true })).toBeVisible();
  // La puesta al día propia, por haber marcado, ya pasó: lo que llegue después es por lo de la otra.
  await page.waitForTimeout(3_000);
  await page.evaluate(() => {
    (window as unknown as { __misma: boolean }).__misma = true;
  });
  const nuevo = await otraAgrega("503");
  await expect(renglon(page, nuevo)).toBeVisible({ timeout: 20_000 });
  // Llegó sin recargar la página.
  expect(await page.evaluate(() => "__misma" in window)).toBe(true);
  await expect(page.locator('button[aria-busy="true"]')).toHaveCount(0);
}


import { appendFileSync } from "node:fs";
test.describe.configure({ mode: "parallel" });
const IPAD = { width: 820, height: 1180 };
const di = (o: object) => appendFileSync(process.env.RACHA_SALIDA!, JSON.stringify({ copia: process.env.COPIA, ...o }) + "\n");
const QUE = (process.env.QUE ?? "A,Ap,B,C").split(","); const REPS = Number(process.env.REPS ?? 1);
/** Comparticiones que la prueba suelta una por una. */
function compartirPorTurno() { const w = window as any; w.__sh = []; Object.defineProperty(Navigator.prototype, "canShare", { configurable: true, value: () => true }); Object.defineProperty(Navigator.prototype, "share", { configurable: true, value: () => new Promise<void>((si, no) => w.__sh.push({ si, no })) }); }
/** Imprimir que no detiene la página (Safari, Firefox): avisa `tarda` ms después. */
function imprimirSinDetener() { const w = window as any; w.__pr = []; w.__tarda = 0; window.print = () => { const p = { t: performance.now(), hojas: [...document.querySelectorAll<HTMLImageElement>("div[data-impresion-argus] img")].map((x) => x.src) }; w.__pr.push(p); const avisa = () => { window.dispatchEvent(new Event("beforeprint")); window.dispatchEvent(new Event("afterprint")); }; if (w.__tarda) setTimeout(avisa, w.__tarda); else avisa(); }; }
const comoIpad = () => { Object.defineProperty(Navigator.prototype, "platform", { configurable: true, get: () => "MacIntel" }); Object.defineProperty(Navigator.prototype, "maxTouchPoints", { configurable: true, get: () => 5 }); Object.defineProperty(Navigator.prototype, "userAgentData", { configurable: true, get: () => undefined }); };
const filasDe = (ids: string[]) => JSON.parse(psql(`select coalesce(json_agg(json_build_object('p', array_position(array['${ids.join("','")}'], pendiente_id::text), 'clave', left(clave_idempotencia::text, 8), 'modo', modo, 'deshecha', deshecha_en is not null) order by creado_en), '[]') from public.pendiente_solicitudes where pendiente_id in ('${ids.join("','")}')`)) as { p: number; clave: string; modo: string; deshecha: boolean }[];
const emitidos = (id: string) => Number(psql(`select count(*) from public.formatos_emitidos where pendiente_id = '${id}'`));
const cierra = async (page: Page) => { await hojaDe(page).getByLabel("Cerrar", { exact: true }).click(); await expect(hojaDe(page)).toBeHidden({ timeout: 5_000 }); };
const camaDe: Record<string, string> = {};
/** En iPad la vista «Por cama» enseña una sola cama: hay que ir a ella. */
const ve = async (page: Page, id: string) => { const b = page.getByRole("navigation", { name: "Camas" }).getByRole("button", { name: new RegExp(`^Cama ${camaDe[id] ?? "503"},`) }); if (page.viewportSize()!.width === 820) { await b.click({ timeout: 20_000 }); await page.waitForTimeout(300); } };
const abre = async (page: Page, id: string) => { await ve(page, id); await renglon(page, id).locator("[data-circulo]").click(); await expect(hojaDe(page)).toBeVisible(); };
const listo = async (page: Page) => { const b = hojaDe(page).locator("[data-imprimir-formato]"); await expect(b).toBeEnabled({ timeout: 45_000 }); return b; };
/** Imprime; si el toque se gastó esperando a la red, toca «Compartir o imprimir». */
const comparte = async (page: Page, n: number) => { await (await listo(page)).click(); for (let k = 0; k < 200; k++) { if ((await page.evaluate(() => (window as any).__sh.length)) >= n) return; const c = hojaDe(page).locator("[data-compartir-formato]"); if (await c.isVisible()) await c.click().catch(() => {}); await page.waitForTimeout(100); } throw new Error("no compartió"); };
const suelta = (page: Page, i: number, como: "si" | "cancela" = "si") => page.evaluate(([i, c]) => { const s = (window as any).__sh[i as number]; if (c === "si") s.si(); else s.no(new DOMException("x", "AbortError")); }, [i, como] as const);
const avisos = (page: Page) => page.evaluate(() => { const w = window as any; w.__av = []; new MutationObserver(() => { for (const x of document.querySelectorAll<HTMLElement>('[role="status"], [role="alert"]')) { const t = x.innerText.replace(/\s+/g, " ").trim(); if (t && !w.__av.includes(t)) w.__av.push(t.slice(0, 160)); } }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
const dichos = (page: Page) => page.evaluate(() => (window as any).__av as string[]);
const mundo = async (browser: Browser, vista: { width: number; height: number }, guiones: (() => void)[]) => { const { j, otraAgrega } = await escenario(); const A = await otraAgrega("501"), B = await otraAgrega("502"); camaDe[A] = "501"; camaDe[B] = "502"; const { ctx, page } = await enPendientes(browser, vista, guiones, j); await ve(page, B); await expect(renglon(page, B)).toBeVisible({ timeout: 20_000 }); await ve(page, A); await esperarHidratacion(renglon(page, A).locator("[data-circulo]")); await page.waitForTimeout(2_500); await avisos(page); return { ctx, page, otraAgrega, A, B }; };

const REPS2 = Number(process.env.REPS ?? 5);
/** Lo que pasa en la red de la página: acciones que guardan y lecturas de la pantalla. */
async function oir(page: Page, ms: number, modo: string) {
  const t0 = Date.now(); const h: { q: string; a: number }[] = []; let parar = false; let detenida: Promise<void> | null = null;
  page.on("request", (r) => { const c = r.headers(); if (r.method() === "GET" && c["rsc"] && !c["next-router-prefetch"] && !c["next-router-segment-prefetch"]) h.push({ q: "lectura", a: Date.now() - t0 }); });
  await page.route("**/*", async (ruta) => {
    const r = ruta.request(); if (r.method() !== "POST" || !r.headers()["next-action"] || !parar) return ruta.fallback().catch(() => {});
    const n = h.filter((x) => x.q.startsWith("sale")).length + 1; h.push({ q: `sale${n}[${(r.postData() ?? "").replace(/[0-9a-f-]{36}/g, "ID").replace(/\s+/g, " ").slice(0, 45)}]`, a: Date.now() - t0 });
    if (n === 1) { if (modo === "respuesta") { const x = await r.frame().page().context().request.fetch(r, { maxRedirects: 0 }).catch(() => null); h.push({ q: "base1", a: Date.now() - t0 }); await new Promise((z) => setTimeout(z, ms)); h.push({ q: "contesta1", a: Date.now() - t0 }); return x ? ruta.fulfill({ response: x }).catch(() => {}) : ruta.abort(); } await new Promise((z) => setTimeout(z, ms)); h.push({ q: "llega1", a: Date.now() - t0 }); }
    return ruta.fallback().catch(() => {});
  });
  return { h, arma: () => { parar = true; h.length = 0; } };
}
const clienteDelJefe = async (j: { correo: string; contrasena: string }) => { const c = clienteAnonimo(); const { error } = await c.auth.signInWithPassword({ email: j.correo, password: j.contrasena }); if (error) throw new Error(error.message); return c; };
const cierraTodo = async (page: Page) => { for (let i = 0; i < 4; i++) { const d = page.locator("dialog[open]:not([data-tarjeta-paciente])"); const n = await d.count(); if (!n) return; await d.last().getByRole("button", { name: /^Cerrar$/ }).first().click({ timeout: 1500 }).catch(() => page.keyboard.press("Escape")); await page.waitForTimeout(450); } };
const parpadeo = (page: Page, sel: string) => page.evaluate((sel) => { const w = window as any; w.__pz = []; const f = () => { const x = [...document.querySelectorAll<HTMLElement>(sel)].filter((q) => q.getClientRects().length).map((q) => q.innerText.replace(/\s+/g, " ").slice(0, 70)).join(" / "); if (w.__pz.at(-1) !== x) w.__pz.push(x); requestAnimationFrame(f); }; f(); }, sel);
for (const caso of (process.env.CASOS ?? "solicitud,nosepudo,especial").split(",")) for (const modo of (process.env.MODOS ?? "respuesta,orden").split(",")) for (let r = 0; r < REPS2; r++) test(`guardado ${caso} ${modo} ${r}`, async ({ browser }) => {
  const { j, otraAgrega, estancias } = await escenario(); const A = await otraAgrega("501"); const O = await otraAgrega("501", "otro", "Avisar al familiar"); const enF = caso === "solicitudficha"; const tel = caso.startsWith("solicitud"); let pri = "";
  if (caso === "nosepudo") { const c = await clienteDelJefe(j as any); const { data, error } = await c.schema("app").rpc("fn_prioridad_marcar", { p_pendiente: O, p_para: await idDe(j.servicioId, j.residente) } as never); if (error) throw new Error(error.message); pri = (data as any).prioridad_id; }
  if (caso === "especial") psql(`begin; set local session_replication_role = replica; update public.pendientes set tipo = 'lab_especial', descripcion = 'Ferritina', estado = 'resuelto', cerrado_en = now(), cierre_decision = 'hecho' where id = '${A}'; commit;`);
  const { ctx, page } = await enPendientes(browser, tel ? TELEFONO : COMPUTADORA, tel ? [compartirPorTurno] : [], j); let segundo = O;
  if (tel && !enF) await expect(renglon(page, A)).toBeVisible({ timeout: 20_000 }); else { await page.goto(`/censo?paciente=${estancias["501"]}`); await expect(page.locator("[data-tarjeta-paciente]")).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(1500); const ent = page.getByRole("button", { name: "Enterado" }); if (await ent.count()) await ent.first().click(); }
  if (caso === "nosepudo") segundo = O; const red = await oir(page, 6000, modo); await page.waitForTimeout(3000); await avisos(page); let cerro = false; const paso: string[] = [];
  if (tel) { if (enF) { await page.locator("[data-tarjeta-paciente]").getByRole("button", { name: /Imprimir( solicitud)?: Actualizar laboratorios/ }).first().click(); await expect(hojaDe(page)).toBeVisible(); } else await abre(page, A); await comparte(page, 1); await cierra(page); await page.waitForTimeout(5000); red.arma(); await suelta(page, 0); cerro = true; }
  else if (caso === "nosepudo") { await page.locator("[data-tarjeta-paciente]").getByRole("button", { name: "No se pudo" }).first().click(); const h = page.getByRole("dialog", { name: "No se pudo" }); await h.getByRole("radio", { name: "Falta material o insumo" }).click(); red.arma(); await h.getByRole("button", { name: "Avisar al jefe" }).click(); await page.waitForTimeout(300); await h.getByRole("button", { name: "Cerrar", exact: true }).last().click(); await expect(h).toBeHidden({ timeout: 4000 }).then(() => (cerro = true), () => {}); }
  else { await page.locator("[data-tarjeta-paciente]").getByRole("button", { name: /^Otros pendientes completados/ }).click(); await page.getByRole("dialog", { name: "Otros pendientes completados" }).getByRole("button", { name: /^Ver: .*Ferritina/ }).last().click(); await page.locator("[data-agregar-resultado]").click(); const h = page.locator("dialog[open]:not([data-tarjeta-paciente])").filter({ has: page.locator("[data-hoja-especial='agregar']") }); await h.getByLabel("Resultado").fill("Ferritina 480"); red.arma(); await h.locator("[data-cerrar-especial]").click(); await page.waitForTimeout(300); await h.getByRole("button", { name: /^Cerrar$/ }).first().click({ timeout: 2000 }).catch(() => paso.push("no cerró con Cerrar")); await page.waitForTimeout(500); await cierraTodo(page); cerro = !(await page.locator("dialog[open]:not([data-tarjeta-paciente])").count()); }
  await page.waitForTimeout(300); const ocup = await page.evaluate(() => [...document.querySelectorAll('button[aria-busy="true"]')].map((b) => `${b.closest("dialog:not([open])") ? "CERRADA" : b.closest("dialog") ? "abierta" : "suelto"}: ${((b as HTMLElement).innerText || b.getAttribute("aria-label") || "").slice(0, 30)}`)); paso.push(...ocup); await page.evaluate(() => { const w = window as any; w.__st = []; const t = performance.now(); const f = () => { const x = `dialogos ${[...document.querySelectorAll("dialog[open]")].map((d) => (d.getAttribute("aria-label") ?? d.getAttribute("aria-labelledby") ?? "?").slice(0, 20) + (d.matches("[data-tarjeta-paciente]") ? "(ficha)" : "")).join(",")} ocupados ${[...document.querySelectorAll('button[aria-busy="true"]')].map((b) => (b.closest("dialog:not([open])") ? "C" : b.closest("dialog") ? "A" : "S")).join("")} foco ${(document.activeElement as HTMLElement)?.tagName}`; if (w.__st.at(-1)?.[1] !== x) w.__st.push([Math.round(performance.now() - t), x]); requestAnimationFrame(f); }; f(); }); const t0 = Date.now(); const X = await otraAgrega("501", "otro", "Lo de otra persona");
  const vio = await page.getByText("Lo de otra persona").locator("visible=true").first().waitFor({ timeout: 3500 }).then(() => Date.now() - t0, () => -1);
  if (caso === "solicitudmisma") { await abre(page, A); await (await listo(page)).click({ timeout: 25_000 }); for (let k = 0; k < 150 && (await page.evaluate(() => (window as any).__sh.length)) < 2; k++) { const c = hojaDe(page).locator("[data-compartir-formato]"); if (await c.isVisible()) await c.click().catch(() => {}); await page.waitForTimeout(100); } red.h.push({ q: "comparte2", a: -1 }); await suelta(page, 1).catch(() => paso.push("no llegó a compartir 2")); }
  if (caso === "solicitudmisma") segundo = A; const c2 = page.locator(`[data-vigente="${segundo}"]:visible [data-circulo], [data-circulo="${segundo}"]:visible`).first(); let toco = "no hay"; if (caso === "solicitudmisma") toco = "otra vez"; else if (await c2.count()) { toco = await c2.click({ timeout: 1500 }).then(() => "sí", () => "no se pudo tocar"); } else { const b = page.locator("[data-tarjeta-paciente]").getByRole("button", { name: /Avisar al familiar/ }); toco = `por nombre ${await b.count()}: ${(await b.first().getAttribute("aria-label").catch(() => "")) ?? ""}`; await b.first().click({ timeout: 1500 }).catch(() => (toco += " X")); } red.h.push({ q: "toco2", a: -1 });
  await page.waitForTimeout(9500); const vioFin = vio >= 0 || (await page.getByText("Lo de otra persona").locator("visible=true").count()) > 0;
  const bd = tel ? psql(`select count(*) from public.pendiente_solicitudes where pendiente_id='${A}' and deshecha_en is null`) : caso === "nosepudo" ? psql(`select count(*) from public.prioridad_no_se_pudo where prioridad_id='${pri}'`) : psql(`select count(*) from public.pendiente_resultados_agregados where pendiente_id='${A}'`);
  di({ filas: tel ? filasDe([A]) : null, url: page.url().replace(/^.*?\/\/[^/]*/, "").replace(/=[0-9a-f-]{36}/, "=ID"), caso, modo, r, cerro, ocup: paso, st: await page.evaluate(() => (window as any).__st), ficha: await page.locator("[data-tarjeta-paciente]").count(), vio, vioFin, toco, red: red.h.map((x) => `${x.q}@${x.a}`).join(" "), bd1: bd, bd2: psql(`select estado from public.pendientes where id='${segundo}'`), x: psql(`select estado from public.pendientes where id='${X}'`), dicho: (await dichos(page)).filter((x) => !/Generando|^Hoja lista/.test(x)).map((x) => x.slice(0, 90)), quedan: await page.locator('button[aria-busy="true"]').count() }); await page.screenshot({ path: `${process.env.RACHA_SALIDA}-${caso}-${modo}-${r}.png` }); await ctx.close();
});

/** Cuadro por cuadro: cuántas veces se ve lo de la otra persona y cómo está el renglón propio. */
const vigila = (page: Page) => page.evaluate(() => { const w = window as any; w.__q = []; const t = performance.now(); const f = () => { const vis = (q: HTMLElement) => q.getClientRects().length > 0; const X = [...document.querySelectorAll<HTMLElement>("[data-vigente]")].filter((q) => vis(q) && /Lo de otra persona/.test(q.innerText)).length; const mios = [...document.querySelectorAll<HTMLElement>("[data-vigente]")].filter((q) => vis(q) && !/Lo de otra persona/.test(q.innerText)).map((q) => q.innerText.replace(/\s+/g, " ").replace(/Pidió.*?Guardia ./, "").slice(0, 60)).join(" / "); const x = `otra ${X} | ${mios}`; if (w.__q.at(-1)?.[1] !== x) w.__q.push([Math.round(performance.now() - t), x]); requestAnimationFrame(f); }; f(); });
const frena = async (page: Page, ms: number) => { const ev: string[] = []; const t0 = Date.now(); await page.route("**/*", async (ruta) => { const r = ruta.request(); if (r.method() === "POST" && r.headers()["next-action"] && (r.postData() ?? "").length > 6) { ev.push(`sale@${Date.now() - t0}`); await new Promise((z) => setTimeout(z, ms)); ev.push(`llega@${Date.now() - t0}`); } return ruta.fallback().catch(() => {}); }); return { ev, t0 }; };
const Q2 = (process.env.Q2 ?? "").split(",");
if (Q2.includes("2")) for (const donde of ["suelto", "abierta"]) for (let r = 0; r < REPS2; r++) test(`p2 ${donde} ${r}`, async ({ browser }) => {
  const { j, otraAgrega } = await escenario(); const A = await otraAgrega("501"); const O = await otraAgrega("501", "otro", "Avisar al familiar"); const { ctx, page } = await enPendientes(browser, TELEFONO, [compartirPorTurno], j); await expect(renglon(page, A)).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(3000);
  if (donde === "abierta") { await abre(page, A); await comparte(page, 1); await page.waitForTimeout(3000); } const { ev, t0 } = await frena(page, 4500); if (donde === "abierta") await suelta(page, 0); else await renglon(page, O).locator("[data-circulo]").click(); await page.waitForTimeout(400); const ocup = await page.evaluate(() => [...document.querySelectorAll('button[aria-busy="true"]')].map((b) => (b.closest("dialog[open]") ? "en hoja abierta" : "suelto")));
  const x0 = Date.now() - t0; await otraAgrega("502", "otro", "Lo de otra persona"); const v = await page.getByText("Lo de otra persona").locator("visible=true").first().waitFor({ timeout: 25_000 }).then(() => Date.now() - t0, () => -1);
  di({ p: 2, donde, r, ocup, ajenoA: x0, vistoA: v, ev: ev.join(" ") }); await ctx.close();
});
if (Q2.includes("3")) for (const cual of ["solicitud", "agregar", "completar"]) for (let r = 0; r < REPS2; r++) test(`p3 ${cual} ${r}`, async ({ browser }) => {
  const { j, otraAgrega } = await escenario(); const A = await otraAgrega("501"); const O = await otraAgrega("501", "otro", "Avisar al familiar"); const { ctx, page } = await enPendientes(browser, TELEFONO, [compartirPorTurno], j); await expect(renglon(page, A)).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(3000);
  if (cual === "solicitud") { await abre(page, A); await comparte(page, 1); await cierra(page); await page.waitForTimeout(5000); } const { ev, t0 } = await frena(page, 5000); await vigila(page); if (cual === "solicitud") await suelta(page, 0); else await renglon(page, O).locator("[data-circulo]").click(); await page.waitForTimeout(700); await otraAgrega("502", "otro", "Lo de otra persona"); await page.waitForTimeout(14_000); if (cual === "completar") await page.waitForTimeout(1);
  di({ p: 3, cual, r, ev: ev.join(" "), q: await page.evaluate(() => (window as any).__q), solicitudes: impresa(A), O: psql(`select estado from public.pendientes where id='${O}'`) }); await ctx.close(); void t0;
});
if (Q2.includes("4")) for (const arreglo of [false, true]) for (const toque of (process.env.TQ ?? "nada,hoja,enlace").split(",")) { if (!arreglo && toque !== "nada" && toque !== "enlace") continue; for (let r = 0; r < Number(process.env.R4 ?? 1); r++) test(`p4 ${arreglo ? "con el botón suelto" : "tal cual"} ${toque} ${r}`, async ({ browser }) => {
  const { j, otraAgrega } = await escenario(); const A = await otraAgrega("501"); const B = await otraAgrega("502"); const O = await otraAgrega("501", "otro", "Avisar al familiar"); const { ctx, page } = await enPendientes(browser, { width: 820, height: 1181 }, [comoIpad, imprimirSinDetener], j); const riel = (c: string) => page.getByRole("navigation", { name: "Camas" }).getByRole("button", { name: new RegExp(`^Cama ${c},`) }); await riel("501").click(); await expect(renglon(page, A)).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(15_000); let pidio = 0; let cargas = 0; page.on("load", () => cargas++);
  await page.route("**/api/version", (q) => { pidio++; return (process.env.NOVER ? q.fallback() : q.fulfill({ json: { version: "otra-version" } })); }); await renglon(page, A).locator("[data-circulo]").click(); await expect(hojaDe(page)).toBeVisible(); await page.evaluate(() => window.dispatchEvent(new Event("focus"))); await page.waitForTimeout(1200); await (await listo(page)).click(); await page.waitForFunction(() => (window as any).__pr.length === 1, undefined, { timeout: 30_000 }); await expect(hojaDe(page)).toBeHidden({ timeout: 10_000 });
  const papel = () => page.evaluate(() => document.querySelectorAll("div[data-impresion-argus] img").length).catch(() => -1); if (arreglo) await page.evaluate(() => void setInterval(() => document.querySelectorAll('dialog:not([open]) button[aria-busy="true"]').forEach((b) => b.removeAttribute("aria-busy")), 20));
  const tX = Date.now(); await otraAgrega("503", "otro", "Lo de otra persona"); const vio = await riel("503").waitFor({ timeout: 8000 }).then(() => Date.now() - tX, () => -1); await page.waitForTimeout(Math.max(0, 10_000 - (Date.now() - tX))); const a10 = { cargas, papel: await papel(), pidio, senal: await page.evaluate(() => ({ dial: [...document.querySelectorAll("dialog[open], [role=dialog], [popover]:popover-open")].length, busy: [...document.querySelectorAll('button[aria-busy="true"]')].length, capt: document.querySelectorAll("[data-captura-en-curso]").length, vis: document.visibilityState, texto: [...document.querySelectorAll<HTMLInputElement>("input,textarea")].filter((i) => i.value && !i.closest("[role=search]") && i.type !== "radio" && i.type !== "checkbox").length })) }; const t0 = Date.now(); let recargo = -1; page.once("load", () => (recargo = Date.now() - t0));
  if (toque === "nada") await page.touchscreen.tap(400, 20); else if (toque === "enlace") await page.getByRole("link", { name: "Censo" }).filter({ visible: true }).first().click(); else if (toque === "resolver") await renglon(page, O).locator("[data-circulo]").click(); else if (toque === "menu" || toque === "detalle") { await page.evaluate(() => { new MutationObserver(() => { const n = [...document.querySelectorAll<HTMLElement>("dialog[open], [role=menu], [role=dialog]")].filter((d) => d.getClientRects().length).map((d) => d.innerText.slice(0, 30)).join("|"); if (n) sessionStorage.setItem("__m", n); }).observe(document.body, { subtree: true, childList: true, attributes: true }); }); if (toque === "menu") await renglon(page, O).getByRole("button", { name: /^(Opciones|Más)/ }).first().click(); else await renglon(page, O).getByRole("button", { name: /Avisar al familiar/ }).last().click(); if (toque === "detalle") for (let k = 0; k < 6; k++) { await page.waitForTimeout(100); await page.screenshot({ path: `${process.env.RACHA_SALIDA}-det-${r}-${k}.png` }).catch(() => {}); } } else await renglon(page, A).locator("[data-circulo]").click(); let quedo = "";
  if (toque === "hoja" || toque === "completar") { quedo = `tras elegir cama cargas ${cargas}; `; }
  await page.waitForTimeout(6000); quedo += page.url().replace(/^.*?\/\/[^/]*/, ""); if (toque === "hoja" || toque === "completar") quedo += " abiertas " + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll("dialog[open], [role=menu], [popover]:popover-open")].map((d) => (d as HTMLElement).innerText.slice(0, 40)))); di({ p: 4, arreglo, toque, r, vio, a10, recargo, cargas, papel: await papel(), quedo, marcada: impresa(A), O: psql(`select estado from public.pendientes where id='${O}'`), abrio: await page.evaluate(() => sessionStorage.getItem("__m")), alFinal: await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("dialog[open], [role=menu]")].map((d) => d.innerText.slice(0, 30)).join("|")), botones: await renglon(page, O).locator("button").evaluateAll((b) => b.map((x) => x.getAttribute("aria-label") ?? (x as HTMLElement).innerText)).catch(() => []) }); await ctx.close();
}); }
if (Q2.includes("4b")) for (let r = 0; r < Number(process.env.R4 ?? 2); r++) test(`p4b guardado en hoja cerrada ${r}`, async ({ browser }) => {
  const { j, otraAgrega } = await escenario(); const A = await otraAgrega("501"); const { ctx, page } = await enPendientes(browser, TELEFONO, [compartirPorTurno], j); await expect(renglon(page, A)).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(15_000); let recargo = -1; await page.route("**/api/version", (q) => q.fulfill({ json: { version: "otra-version" } })); await abre(page, A); await comparte(page, 1); await page.evaluate(() => window.dispatchEvent(new Event("focus"))); await page.waitForTimeout(1200); await cierra(page).catch(() => {}); 
  const { ev, t0 } = await frena(page, 6000); page.once("load", () => (recargo = Date.now() - t0)); await suelta(page, 0).catch(() => ev.push("ya se había ido")); await page.waitForTimeout(12_000); di({ p: "4b", r, ev: ev.join(" "), recargo, marcada: impresa(A) }); await ctx.close();
});
if (Q2.includes("4c")) test("p4c sin nada pendiente", async ({ browser }) => {
  const { j, otraAgrega } = await escenario(); const A = await otraAgrega("501"); const { ctx, page } = await enPendientes(browser, COMPUTADORA, [], j); await expect(renglon(page, A)).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(15_000); await page.route("**/api/version", (q) => q.fulfill({ json: { version: "otra-version" } })); const t0 = Date.now(); let recargo = -1; page.once("load", () => (recargo = Date.now() - t0)); await page.evaluate(() => window.dispatchEvent(new Event("focus"))); await page.waitForTimeout(5000); di({ p: "4c", recargo }); await ctx.close();
});

if (Q2.includes("2s")) for (let r = 0; r < REPS2; r++) test(`p2s botón suelto ${r}`, async ({ browser }) => {
  const { j, otraAgrega } = await escenario(); const A = await otraAgrega("501"); const { ctx, page } = await enPendientes(browser, TELEFONO, [], j); await expect(renglon(page, A)).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(3000); const t0 = Date.now(); await page.evaluate(() => { const b = document.createElement("button"); b.setAttribute("aria-busy", "true"); b.textContent = "Prueba"; document.querySelector("main, body")!.append(b); setTimeout(() => b.remove(), 4500); });
  await otraAgrega("502", "otro", "Lo de otra persona"); const v = await page.getByText("Lo de otra persona").locator("visible=true").first().waitFor({ timeout: 15_000 }).then(() => Date.now() - t0, () => -1); di({ p: "2s", r, vistoA: v }); await ctx.close();
});
