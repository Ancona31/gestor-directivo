import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// q1 (Ángel, 6 dic): «tiene que haber varios, se deben poder poner varios tipos. Así que no, ese
// más bien es un defecto.» Un mismo paciente lleva dos curaciones abiertas, cada una con su texto;
// se ven y se cierran por separado. El doble toque en «Agregar» no duplica (clave del envío, 0605).
// No depende de la hora del día. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

async function paciente(j: Jefatura, nombre: string) {
  const s = Math.random().toString(16).slice(2, 6);
  const nombreCompleto = `${nombre} ${s}`;
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombreCompleto,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1968OR",
    p_diagnostico_cie10: "S12.2",
    p_diagnostico_texto: "Fractura de C6 estable, manejo con collarín",
    p_cama: `C-${s.slice(0, 3)}`,
    p_ingreso_en: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    p_requiere_protocolo: false,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  // Sin nada abierto de las reglas del ingreso: solo lo que agrega la prueba.
  psql(`update public.pendientes set estado = 'resuelto', cerrado_en = now(), cierre_decision = 'hecho'
         where estancia_id = '${estanciaId}' and estado = 'abierto'`);
  return { estanciaId, paciente: nombreCompleto };
}

async function contexto(browser: Browser): Promise<BrowserContext> {
  return browser.newContext({
    viewport: { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function entrar(ctx: BrowserContext, j: Jefatura): Promise<Page> {
  const page = await ctx.newPage();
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
  return page;
}

const curacionesAbiertas = (estanciaId: string) =>
  psql(
    `select coalesce(string_agg(id || '|' || descripcion, ';' order by creado_en), '') from public.pendientes
      where estancia_id = '${estanciaId}' and tipo = 'curacion' and estado = 'abierto'`,
  )
    .split(";")
    .filter(Boolean)
    .map((x) => {
      const [id, descripcion] = x.split("|");
      return { id, descripcion };
    });

test("1280 dos curaciones al mismo paciente: ambas quedan, se ven y se cierra una dejando la otra", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await paciente(j, "Paciente Prueba Dos Curaciones");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, j);
  await page.goto(`/censo?paciente=${p.estanciaId}`);
  const f = page
    .getByRole("complementary", { name: p.paciente })
    .or(page.getByRole("region", { name: p.paciente, exact: true }));
  await expect(f).toBeVisible({ timeout: 20_000 });

  const abrir = async () => {
    const boton = f.getByRole("button", { name: "Agregar pendiente", exact: true });
    await esperarHidratacion(boton);
    await boton.click();
    const modal = page.getByRole("dialog", { name: "Agregar pendiente" });
    await expect(modal).toBeVisible();
    return modal;
  };

  // Primera curación.
  const m1 = await abrir();
  await agregarPendiente(m1, { texto: "De herida quirúrgica de la pierna", tipo: "curacion" });
  await expect(m1).toBeHidden({ timeout: 20_000 });
  await expect.poll(() => curacionesAbiertas(p.estanciaId).length, { timeout: 15_000 }).toBe(1);

  // Segunda curación: «Curación» no se apaga ni dice «Ya hay uno abierto»; el doble toque en
  // «Agregar» deja una sola (la clave del envío).
  const m2 = await abrir();
  await agregarPendiente(m2, {
    texto: "Del sitio de fijador externo",
    tipo: "curacion",
    agregar: false,
  });
  await expect(m2.locator('[data-tipo-no-va=""]')).toHaveCount(0);
  await m2.getByRole("button", { name: "Agregar", exact: true }).dblclick();
  await expect(m2).toBeHidden({ timeout: 20_000 });
  await expect.poll(() => curacionesAbiertas(p.estanciaId).length, { timeout: 15_000 }).toBe(2);
  // Un momento más: el segundo toque no deja una tercera.
  await page.waitForTimeout(1_500);
  const [a, b] = curacionesAbiertas(p.estanciaId);
  expect([a.descripcion, b.descripcion]).toEqual([
    "Curación de herida quirúrgica de la pierna",
    "Curación del sitio de fijador externo",
  ]);

  // Las dos se ven en la ficha, cada una con su nombre.
  await expect(f.locator(`[id="pendiente-${a.id}"]`)).toContainText(a.descripcion, {
    timeout: 20_000,
  });
  await expect(f.locator(`[id="pendiente-${b.id}"]`)).toContainText(b.descripcion);

  // Cerrar la primera (la curación se resuelve de un toque) deja la segunda abierta.
  await f.getByRole("button", { name: `Resolver: ${a.descripcion}`, exact: true }).click();
  await expect
    .poll(() => psql(`select estado from public.pendientes where id = '${a.id}'`), {
      timeout: 15_000,
    })
    .toBe("resuelto");
  expect(psql(`select estado from public.pendientes where id = '${b.id}'`)).toBe("abierto");
  await expect(f.locator(`[id="pendiente-${b.id}"]`)).toContainText(b.descripcion);
  await expect(
    f.getByRole("button", { name: `Resolver: ${a.descripcion}`, exact: true }),
  ).toHaveCount(0);
  await ctx.close();
});
