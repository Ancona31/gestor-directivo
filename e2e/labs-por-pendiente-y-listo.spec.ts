import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { nssFicticio } from "./apoyo/censo";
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
import { abrirBloque } from "./apoyo/tarjeta";

/**
 * El caso de Ángel (11 dic; docs/especificacion/origen/labs-por-pendiente-y-listo.md), de punta a
 * punta: un paciente «Listo para programar» con Hb 13; el residente agrega «Laboratorio» con Hb y
 * glucosa marcadas; captura la Hb (9.9) y el número entra a laboratorios; el paciente sale del
 * «listo» con su motivo («Corregir Hb 9.9, menor de 10»); el residente no puede programarlo, un
 * médico de base sí, con motivo; llega una Hb de 10 y la marca se quita sola. Datos ficticios; nada
 * depende de la hora (las tomas son «Hoy» y en el pasado).
 *
 * La regla (Ángel aclaró el 11 dic): «programar con menos de 10 de hemoglobina, esa es la regla,
 * no menos de 8». 9.9 detiene; 10 no. «Valorar transfusión» sigue en menos de 8 (no llega aquí).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 240_000 });

const RAIZ = resolve("docs/capturas/t1-labs-por-pendiente-y-listo");
const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1280, height: 900 };
const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};

interface Paciente {
  estanciaId: string;
  nombre: string;
}

const estado = (e: string) => psql(`select estado from public.estancias where id = '${uuid(e)}'`);

/** Protocolo completo y normal (Hb 13, glucosa 100), capturado por el residente: «listo». */
async function listo(j: Jefatura, nombre: string): Promise<Paciente> {
  const s = Math.random().toString(16).slice(2, 6);
  const completo = `${nombre} ${s}`;
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: completo,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M2000OR",
    p_diagnostico_cie10: "S72.0",
    p_diagnostico_texto: "Fractura de cadera de prueba",
    p_lado: "derecho",
    p_cama: `T1-${s.slice(0, 3)}`,
    p_requiere_protocolo: true,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = uuid((data as { estancia_id: string }).estancia_id);
  const labs = await d.schema("app").rpc("fn_capturar_laboratorios", {
    p_estancia: estanciaId,
    p_hb: 13,
    p_tp_seg: 12,
    p_plaquetas: 250000,
    p_glucosa: 100,
    p_tomado_en: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    p_contexto: "prequirurgico",
    p_clave_idempotencia: randomUUID(),
  } as never);
  if (labs.error) throw new Error(`labs: ${labs.error.message}`);
  for (const t of ["ecg", "rx_torax", "rx_lesion"]) {
    const id =
      psql(`select coalesce((select id::text from public.pendientes where estancia_id = '${estanciaId}'
                       and tipo = '${t}' and estado = 'abierto' order by nacio_en limit 1), '')`);
    if (!id) continue;
    const r = await d
      .schema("app")
      .rpc("fn_resolver_pendiente", { p_pendiente: id, p_nota: "Ya está" } as never);
    if (r.error) throw new Error(`${t}: ${r.error.message}`);
  }
  const v = await d.schema("app").rpc("fn_capturar_valoracion", {
    p_estancia: estanciaId,
    p_tipo: "vpa",
    p_resultado: "apto",
    p_clave_idempotencia: randomUUID(),
  } as never);
  if (v.error) throw new Error(`vpa: ${v.error.message}`);
  return { estanciaId, nombre: completo };
}

async function contexto(
  browser: Browser,
  viewport: { width: number; height: number },
): Promise<BrowserContext> {
  const telefono = viewport.width < 900;
  return browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    hasTouch: telefono,
    isMobile: telefono,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function entrar(ctx: BrowserContext, j: Jefatura, persona: string): Promise<Page> {
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, persona)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.waitForLoadState("load");
  return page;
}

async function ficha(page: Page, p: Paciente) {
  await page.goto(`/censo?paciente=${p.estanciaId}`);
  await page.waitForLoadState("load");
  const f = page.getByRole("dialog", { name: p.nombre, exact: true });
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

async function foto(page: Page, nombre: string) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

/** El modal «Capturar laboratorios» con solo los estudios que faltan: «Hoy», el valor y «Guardar». */
async function capturar(
  page: Page,
  faltan: string[],
  valores: Record<string, string>,
  nombre?: string,
) {
  const modal = page.getByRole("dialog", { name: "Capturar laboratorios" });
  await expect(modal).toBeVisible();
  await expect(modal.locator("input[data-bateria-campo]")).toHaveCount(faltan.length);
  for (const k of faltan)
    await expect(modal.locator(`input[data-bateria-campo="${k}"]`)).toBeVisible();
  await modal.getByRole("radio", { name: "Hoy", exact: true }).click();
  for (const [k, v] of Object.entries(valores))
    await modal.locator(`input[data-bateria-campo="${k}"]`).fill(v);
  if (nombre) await foto(page, nombre);
  await modal.getByRole("button", { name: "Guardar" }).click();
  await expect(modal).toBeHidden({ timeout: 30_000 });
}

test("el caso de Ángel: Laboratorio con Hb y glucosa, Hb baja saca del listo, un médico de base programa de todos modos", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await listo(j, "Paciente Prueba Labs");
  expect(estado(p.estanciaId)).toBe("listo_para_programar");

  // ── 1-2. El residente (teléfono) agrega «Laboratorio» con Hb y glucosa ──────────
  const ctxR = await contexto(browser, TELEFONO);
  const page = await entrar(ctxR, j, j.residente);
  let f = await ficha(page, p);
  await f.getByRole("button", { name: "Agregar pendiente", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "Agregar pendiente" });
  await agregarPendiente(modal, { texto: "hb y glucosa", tipo: "laboratorio", agregar: false });
  const estudios = modal.locator("[data-estudios-laboratorio]");
  await expect(estudios).toBeVisible();
  // Lo escrito ya tiene botón: un toque los marca y el campo queda vacío.
  await modal.locator('[data-sugerir-estudio="hb,glucosa"]').click();
  await expect(estudios.locator('[data-estudio="hb"][aria-pressed="true"]')).toBeVisible();
  await expect(estudios.locator('[data-estudio="glucosa"][aria-pressed="true"]')).toBeVisible();
  await expect(modal.getByLabel("Pendiente", { exact: true })).toHaveValue("");
  await foto(page, "390-1-agregar-laboratorio-con-botones");
  await modal.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(modal).toBeHidden({ timeout: 20_000 });
  const abierto = () =>
    psql(`select id from public.pendientes where estancia_id = '${p.estanciaId}' and tipo = 'lab_especial'
           and estado = 'abierto'`);
  // La hoja se cierra al momento; el pendiente existe cuando la base contesta.
  await expect.poll(abierto).not.toBe("");
  const pendienteId = uuid(abierto());
  expect(
    psql(`select descripcion || ' · ' || (datos -> 'estudios')::text from public.pendientes
           where id = '${pendienteId}'`),
  ).toBe('Labs: Hb, glucosa · ["hb", "glucosa"]');

  // Primer tiempo: «Ya la entregué sin imprimir».
  f = await ficha(page, p);
  await f
    .getByRole("button", { name: /Labs: Hb, glucosa/ })
    .first()
    .click();
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await hoja.getByRole("button", { name: "Ya la entregué sin imprimir" }).click();
  await expect(hoja).toBeHidden({ timeout: 20_000 });

  // ── 3. Captura la Hb (por partes): piden solo Hb y glucosa; entra a laboratorios ──
  f = await ficha(page, p);
  await f
    .getByRole("button", { name: /Labs: Hb, glucosa/ })
    .first()
    .click();
  await capturar(page, ["hb", "glucosa"], { hb: "9.9" }, "390-2-captura-solo-los-marcados");
  await expect(page.getByText("Guardados, pero sigue pendiente")).toBeVisible();
  await expect(page.getByText(/falta glucosa/)).toBeVisible();
  expect(
    psql(
      `select count(*) from public.laboratorios where estancia_id = '${p.estanciaId}' and hb = 9.9`,
    ),
  ).toBe("1");
  expect(psql(`select estado from public.pendientes where id = '${pendienteId}'`)).toBe("abierto");

  // ── 4. Sale del «listo» con su motivo; «Valorar transfusión» no (eso es menor de 8) ──
  await expect.poll(() => estado(p.estanciaId), { timeout: 15_000 }).toBe("recien_ingresado");
  expect(
    psql(`select count(*) from public.notificaciones where recurso_id = '${p.estanciaId}'
           and tipo = 'valorar_transfusion'`),
  ).toBe("0");
  f = await ficha(page, p);
  await expect(f.getByText(/Corregir Hb 9\.9, menor de 10/).first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(f.getByText(/falta glucosa/).first()).toBeVisible();
  await foto(page, "390-3-en-protocolo-con-su-motivo");

  // ── 5a. El residente no puede programarlo ───────────────────────────────────────
  await expect(f.locator("[data-programar-sin-protocolo]")).toHaveCount(0);
  await page.goto(`/censo/${p.estanciaId}/sin-protocolo`);
  await expect(page.getByText("Solo el jefe y los médicos de base")).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText(/Corregir Hb 9\.9, menor de 10/)).toBeVisible();
  await ctxR.close();

  // ── 5b. Un médico de base (computadora) sí, con motivo de un toque (el jefe entra con su cuenta) ──────────────────────────
  const ctxJ = await contexto(browser, ESCRITORIO);
  const pj = await entrar(ctxJ, j, j.medicos[0]);
  const fj = await ficha(pj, p);
  const ofrecer = fj.locator("[data-programar-sin-protocolo]");
  await expect(ofrecer).toHaveText("Programar de todos modos…");
  await ofrecer.click();
  await expect(pj).toHaveURL(new RegExp(`/censo/${p.estanciaId}/sin-protocolo$`), {
    timeout: 20_000,
  });
  await expect(pj.getByText("Tiene laboratorios alterados")).toBeVisible();
  await expect(pj.getByRole("region", { name: "Le falta" })).toContainText(
    "Corregir Hb 9.9, menor de 10",
  );
  const boton = pj.getByRole("button", { name: "Programar de todos modos" });
  await expect(boton).toBeDisabled();
  await pj.getByRole("button", { name: "Urgencia", exact: true }).click();
  await foto(pj, "1280-4-programar-de-todos-modos");
  await boton.click();
  await expect(pj).toHaveURL(/\/censo\?paciente=/, { timeout: 20_000 });
  await expect.poll(() => estado(p.estanciaId), { timeout: 15_000 }).toBe("listo_para_programar");
  expect(
    psql(`select motivo || ' · ' || (valores @> '[{"clave": "hb_baja", "valor": 9.9}]')::text
            from public.labs_alterados_excepciones where estancia_id = '${p.estanciaId}'`),
  ).toBe("urgencia · true");
  const fj2 = await ficha(pj, p);
  await expect(fj2.locator("[data-marca-labs-alterados]")).toContainText(
    "Programar con labs alterados · Corregir Hb 9.9, menor de 10 · Urgencia",
  );
  await foto(pj, "1280-5-marca-programar-con-labs-alterados");

  // ── 6. Llega la glucosa y una Hb de 10 (el borde no detiene): la marca se quita sola ──
  // Desde «Estudios y laboratorios» de la ficha (al médico de base el renglón le abre «Asignar»):
  // lo tomado después de pedirlo también cuenta para el pendiente.
  await abrirBloque(fj2, "laboratorios");
  await fj2.getByRole("button", { name: "Capturar laboratorios" }).first().click();
  const modalLabs = pj.getByRole("dialog", { name: "Capturar laboratorios" });
  await expect(modalLabs).toBeVisible();
  await modalLabs.getByRole("radio", { name: "Hoy", exact: true }).click();
  await modalLabs.locator('input[data-bateria-campo="hb"]').fill("10");
  await modalLabs.locator('input[data-bateria-campo="glucosa"]').fill("150");
  await modalLabs.getByRole("button", { name: "Guardar" }).click();
  await expect(modalLabs).toBeHidden({ timeout: 30_000 });
  await expect
    .poll(
      () =>
        psql(`select estado || ' · ' || coalesce(cierre_nota, '') from public.pendientes
                       where id = '${pendienteId}'`),
      { timeout: 15_000 },
    )
    .toMatch(/^resuelto · Hb (9\.9|10) g\/dL · glucosa 150 mg\/dL$/);
  await expect
    .poll(
      () =>
        psql(`select coalesce(terminada_nota, 'vigente') from public.labs_alterados_excepciones
               where estancia_id = '${p.estanciaId}'`),
      { timeout: 15_000 },
    )
    .toBe("Se corrigieron los laboratorios");
  expect(estado(p.estanciaId)).toBe("listo_para_programar");
  const fj4 = await ficha(pj, p);
  await expect(fj4.locator("[data-marca-labs-alterados]")).toHaveCount(0);
  await ctxJ.close();
});

test("teléfono y computadora: «En protocolo» con su motivo y «Programar de todos modos» con glucosa", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await listo(j, "Paciente Prueba Glucosa");
  const d = await dispositivoDe(j.servicioId, j.residente);
  // Los bordes de la Hb sin excepción de por medio: 9.9 lo saca del «listo»; 10 lo regresa solo.
  for (const [hb, esperado] of [
    [9.9, "recien_ingresado"],
    [10, "listo_para_programar"],
  ] as const) {
    const h = await d.schema("app").rpc("fn_capturar_laboratorios", {
      p_estancia: p.estanciaId,
      p_hb: hb,
      p_tomado_en: new Date(Date.now() - (hb === 10 ? 900_000 : 1_200_000)).toISOString(),
      p_contexto: "prequirurgico",
      p_clave_idempotencia: randomUUID(),
    } as never);
    if (h.error) throw new Error(`hb ${hb}: ${h.error.message}`);
    expect(estado(p.estanciaId)).toBe(esperado);
  }
  // La glucosa no operable (210), venga de donde venga: aquí, una captura suelta del residente.
  const r = await d.schema("app").rpc("fn_capturar_laboratorios", {
    p_estancia: p.estanciaId,
    p_glucosa: 210,
    p_tomado_en: new Date(Date.now() - 600_000).toISOString(),
    p_contexto: "prequirurgico",
    p_clave_idempotencia: randomUUID(),
  } as never);
  if (r.error) throw new Error(`glucosa: ${r.error.message}`);
  expect(estado(p.estanciaId)).toBe("recien_ingresado");
  for (const [vista, tam] of [
    ["390", TELEFONO],
    ["1280", ESCRITORIO],
  ] as const) {
    const ctx = await contexto(browser, tam);
    const page = await entrar(ctx, j, j.medicos[0]);
    const f = await ficha(page, p);
    await expect(f.getByText(/Glucosa 210 mg\/dL, mayor de 190/).first()).toBeVisible({
      timeout: 20_000,
    });
    await foto(page, `${vista}-6-glucosa-en-protocolo`);
    await f.locator("[data-programar-sin-protocolo]").click();
    await expect(page.getByText("Tiene laboratorios alterados")).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "Otro", exact: true }).click();
    await page.getByRole("textbox", { name: "Motivo" }).fill("Lo indica el jefe de cirugía");
    await foto(page, `${vista}-7-programar-de-todos-modos-glucosa`);
    await ctx.close();
  }
});
