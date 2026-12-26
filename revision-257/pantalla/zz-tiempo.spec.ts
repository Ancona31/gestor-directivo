import { appendFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { chip, entrarJefe, sembrarMiServicio, uuid } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { ipDePrueba, psql } from "./apoyo/supabase";
const ROT = process.env.ROTULO ?? "?";
const log = (s: string) => appendFileSync("/tmp/claude-0/s/083884356548/scratchpad/r257cap/tiempo.txt", s + "\n");
test.setTimeout(500_000);
const med = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return `${Math.round((s[4] + s[5]) / 2)} (${Math.round(s[0])}–${Math.round(s[9])})`; };
for (const [n, viewport] of [["1280", { width: 1280, height: 800 }], ["390", { width: 390, height: 844 }]] as const) for (const activo of ROT === "develop" ? [false] : [false, true])
  test(`tiempo ${n} ${activo}`, async ({ browser }) => {
    const e = await sembrarMiServicio();
    psql(`update public.cirugias set notas=null where id='${uuid(e.cx.rosa)}'; insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id) values ('${e.unidadId}','${e.servicioId}','${e.jefePersonal}','${e.servicioId}')`);
    if (activo) psql(`select app.proteger_guardados('${e.servicioId}','quirofano',true)`);
    const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 700, extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
    const p: Page = await ctx.newPage(); await entrarJefe(p, e.j);
    let pets = 0; p.on("request", (r) => { if (/127\.0\.0\.1/.test(r.url()) && !/_next\/static|realtime/.test(r.url())) pets++; });
    const T: Record<string, number[]> = {}, R: Record<string, number[]> = {};
    const mide = async (k: string, f: () => Promise<unknown>) => { pets = 0; const t = performance.now(); await f(); (T[k] ??= []).push(performance.now() - t); const x = pets; await p.waitForTimeout(700); (R[k] ??= []).push(Math.max(x, pets)); };
    for (let i = 0; i < 11; i++) {
      await p.goto(`/quirofano?vista=${n === "390" ? "dia" : "semana"}&fecha=${e.dia(1)}`);
      const c = chip(p, e.prog.rosa); await expect(c).toBeVisible({ timeout: 30_000 }); await esperarHidratacion(c); await p.waitForTimeout(800);
      const f = p.getByRole("dialog", { name: /Rosa May/ });
      await mide("abrir ficha", async () => { await c.click(); await f.locator("[data-ms-mas-datos],[data-ms-cambiar-datos]").first().waitFor(); });
      const mas = f.locator("[data-ms-mas-datos]"); if (await mas.isVisible()) await mas.click();
      await f.locator("[data-ms-cambiar-datos]").click(); await f.getByRole("textbox", { name: "Notas" }).fill(`Nota ${i}`);
      await mide("guardar ficha", async () => { await f.locator("[data-ms-guardar-datos]").click(); await f.locator("[data-ms-datos='']").waitFor(); });
      await mide("abrir mesa", async () => { await p.goto(`/quirofano/colegiada?semana=${e.lunes}&vista=dia&dia=${e.dia(1)}`); await p.getByRole("button", { name: /R\.M\.K\./ }).first().waitFor(); });
      const s = p.getByRole("button", { name: /R\.M\.K\./ }).first(); await esperarHidratacion(s); await p.waitForTimeout(800); await s.click();
      const r = p.getByRole("dialog").locator("[data-requisitos]"); const nn = i % 2 ? "0 donadores" : "2 donadores";
      await r.getByRole("radio", { name: nn }).waitFor();
      await mide("guardar donadores", async () => { const w = p.waitForResponse((x) => x.request().method() === "POST" && !!x.request().headers()["next-action"]); await r.getByRole("radio", { name: nn }).click(); await w; });
    }
    for (const k of Object.keys(T)) log(`${ROT} ${n} ${activo ? "on" : "off"} · ${k}: ${med(T[k].slice(1))} ms · peticiones ${med(R[k].slice(1))}`);
    await ctx.close();
  });
