// Guiones de medición de la sesión Rendimiento para el PR 339. No son pruebas: no fallan, anotan en
// `md-<COPIA>.jsonl` y `pn-<COPIA>.jsonl`. No unir. Solo base local y datos ficticios.
// Con la app ya compilada:
//   COPIA=pr SALIDA=/tmp/medicion REPS=1 npx playwright test toques339 -g "MD " --workers=2 --retries=0 --trace off
//   COPIA=pr SALIDA=/tmp/medicion REPS=1 npx playwright test toques339 -g "PN " --workers=3 --retries=0 --trace off
// MD: `segundo: true` = el segundo toque completó también lo del siguiente paciente (falla).
// PN: `perdidos` = toques propios que no quedaron. El total 39 de 96 suma solo los ritmos 300, 500 y 800.
import { expect, test, type Browser, type Page, type Locator } from "@playwright/test";
import { anota, cambios, contexto, dialogo, escenario, COMPUTADORA, EN_VIVO, IPAD, R, TELEFONO, type Escenario } from "./base339";
import { esperarHidratacion } from "./apoyo/reposo";
import { clienteAnonimo, crearEnlacePersona, psql } from "./apoyo/supabase";
import { fotoDeHoja } from "./apoyo/recorte";
test.describe.configure({ mode: "parallel", timeout: 200_000 });
const enlaces = new Map<string, string>();
const comoResidente = async (browser: Browser, e: Escenario, v = COMPUTADORA) => { const page = await contexto(browser, v); const k = await crearEnlacePersona(e.j.servicioId, e.j.residente); enlaces.set(e.s, k); await page.goto(`/e/${k}`); await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 }); return page; };
const REPS = Number(process.env.REPS ?? 2);
const VP = { compu: COMPUTADORA, ipad: IPAD, tel: TELEFONO } as const; type Ap = keyof typeof VP;
const limpio = async (page: Page) => { await page.waitForTimeout(1500); const b = page.locator("dialog[open]").getByRole("button", { name: /Enterado|Fui yo|Cerrar|Entendido/ }).first(); if (await b.isVisible().catch(() => false)) await b.click(); await expect(page.locator("dialog[open]")).toHaveCount(0); await page.waitForTimeout(700); await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); };
const alDia = async (e: Escenario) => { for (const p of e.pacientes) await e.pedir(e.d, "fn_actualizacion_diaria", { p_estancia: p.id, p_valor: "sigue_igual" }); };
const editar = (sql: string) => psql(`begin; alter table public.pendientes disable trigger fila_fija; ${sql}; alter table public.pendientes enable trigger fila_fija; commit;`);
const seis = async (letras = "ABCDEF") => { const e = await escenario("otro", "Avisar al familiar", letras); await alDia(e); e.pacientes.forEach((p, i) => editar(`update public.pendientes set descripcion = 'Cosa ${i}' where id = '${p.pendiente}'`)); return e; };
// ── Punto 4: varios seguidos con lo propio. Una persona mira dónde está el siguiente, tarda `reac` ms y toca ahí. ──
for (let r = 0; r < REPS; r++) for (const caso of ["sigue-igual", "deshacer"] as const) for (const ap of ["compu", "tel"] as const) for (const ritmo of [300, 500, 800, 1200, 1800]) for (const reac of [0, 250])
  test(`PN ${caso} ${ap} ${ritmo} reac${reac} r${r}`, async ({ browser }) => {
    const e = caso === "deshacer" ? await seis() : await escenario("otro", "Avisar al familiar", "ABCDEF"); const ids = e.pacientes.map((p) => `'${p.id}'`).join();
    if (caso === "sigue-igual") psql(`set session_replication_role = replica; update public.estancias set estado = 'en_evolucion', ingreso_en = now() - interval '3 days', estado_desde = now() - interval '2 days' where id in (${ids})`);
    const page = await comoResidente(browser, e, VP[ap]); let sel = "";
    if (caso === "sigue-igual") { await page.goto("/hoy"); await limpio(page); const a = page.getByRole("button", { name: /6 sin actualizar hoy/ }).first(); await esperarHidratacion(a); await a.click(); sel = "dialog[open] button[aria-label^='Sigue igual: ']"; await expect(page.locator(sel)).toHaveCount(6); await page.waitForTimeout(1000); }
    else { await page.goto("/pendientes"); await limpio(page); const t = page.locator('[data-filtro="todos"]'); await esperarHidratacion(t); await t.click(); await page.getByRole("radio", { name: "Por tipo" }).check({ force: true }); await page.waitForTimeout(1000); for (let i = 0; i < 5; i++) { await page.locator("[data-vigente] [data-circulo]:visible").nth(i).evaluate((x) => (x as HTMLElement).click()); await page.waitForTimeout(100); } await expect.poll(() => e.pacientes.filter((_, i) => e.estado(i) === "resuelto").length, EN_VIVO).toBe(5); await page.waitForTimeout(3500); await page.locator("[data-plegados]:visible").click(); sel = "[data-cerrados] [data-deshacer-hecho]"; await expect(page.locator(sel)).toHaveCount(5); await page.waitForTimeout(1500); await page.locator(sel).first().evaluate((x) => x.scrollIntoView({ block: "center" })); await page.waitForTimeout(800); }
    const apuntados: string[] = []; const cayeron: string[] = [];
    for (let i = 0; i < 4; i++) {
      const c = await page.evaluate(([s, ya]) => { for (const b of document.querySelectorAll<HTMLElement>(s as string)) { const li = b.closest("li,[data-vigente]") as HTMLElement; const n = /Prueba ([A-F])/.exec(li.innerText + (b.getAttribute("aria-label") ?? "") + (li.parentElement?.closest("li,section,article")?.textContent ?? ""))?.[1] ?? "?"; if ((ya as string[]).includes(n) || !b.offsetParent) continue; const g = b.getBoundingClientRect(); return { n, x: g.x + g.width / 2, y: g.y + g.height / 2 }; } return null; }, [sel, apuntados] as const);
      if (!c) { cayeron.push("sin botón"); await page.waitForTimeout(ritmo); continue; } apuntados.push(c.n); if (reac) await page.waitForTimeout(reac); if (ap === "compu") await page.mouse.click(c.x, c.y); else await page.touchscreen.tap(c.x, c.y); await page.waitForTimeout(Math.max(0, ritmo - reac));
    }
    await page.waitForTimeout(3500); const hechos = caso === "deshacer" ? e.pacientes.flatMap((_, i) => (Number(psql(`select count(*) from public.pendientes where estancia_id = '${e.pacientes[i].id}' and estado = 'abierto'`)) ? ["ABCDEF"[i]] : [])).filter((x) => x !== "F") : e.pacientes.flatMap((p, i) => (Number(psql(`select count(*) from public.pendiente_actualizaciones where estancia_id = '${p.id}'`)) ? ["ABCDEF"[i]] : []));
    anota("pn", { caso, ap, ritmo, reac, apuntados: apuntados.join(""), hechos: hechos.join(""), perdidos: apuntados.filter((x) => !hechos.includes(x)).length, ajenos: hechos.filter((x) => !apuntados.includes(x)).length, hoja: caso === "deshacer" ? (await dialogo(page)).slice(0, 80) : "" }); await page.context().close();
  });

// ── MD: doble toque de verdad en «Hecho» (dedo o ratón): ¿el segundo hace el del siguiente? ──
for (let r = 0; r < REPS; r++) for (const ap of ["tel", "ipad", "compu"] as const) for (const entre of [80, 200, 350, 500, 700])
  test(`MD ${ap} ${entre} r${r}`, async ({ browser }) => {
    const e = await escenario("solicitar_ambulancia", undefined, "ABCD"); await alDia(e); const page = await comoResidente(browser, e, VP[ap]); await page.goto("/pendientes?vista=modo"); const z = page.locator(ap === "compu" ? "[data-modo-escritorio] [data-caja=mio]" : "[data-modo-telefono]"); await esperarHidratacion(z.locator("[data-empezar]")); await limpio(page); await z.locator("[data-empezar]").click(); await expect(z.locator("[data-hacer]")).toBeEnabled(EN_VIVO); await page.waitForTimeout(2500);
    const g = (await z.locator("[data-hacer]").boundingBox())!; const [x, y] = [g.x + g.width * 0.4, g.y + g.height / 2]; await page.evaluate(() => { (window as any).__t = []; document.addEventListener("click", () => (window as any).__t.push(performance.now()), true); });
    if (ap === "compu") { await page.mouse.move(x, y); await page.mouse.down({ clickCount: 1 }); await page.mouse.up({ clickCount: 1 }); await page.waitForTimeout(entre); const n = entre < 400 ? 2 : 1; await page.mouse.down({ clickCount: n }); await page.mouse.up({ clickCount: n }); } else { await page.touchscreen.tap(x, y); await page.waitForTimeout(entre); await page.touchscreen.tap(x, y); }
    await page.waitForTimeout(3000); const t = await page.evaluate(() => (window as any).__t as number[]); const hechos = [0, 1, 2, 3].filter((i) => e.estado(i) === "resuelto"); anota("md", { ap, entre, real: t.length > 1 ? Math.round(t[1] - t[0]) : null, hechos, segundo: hechos.includes(1), MAL: hechos.some((i) => i > 1) }); await page.context().close();
  });

