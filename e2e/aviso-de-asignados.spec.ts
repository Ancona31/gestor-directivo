import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { elToqueCuenta, esperarHidratacion, vigilarLista } from "./apoyo/reposo";
import {
  clienteAnonimo,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Aviso de asignados (v4; 0595; docs/especificacion/origen/aviso-de-asignados.md). Ángel, 5 dic:
 * «al residente que se le asigne el pendiente, nunca le sale ninguna alerta de que el jefe le
 * asignó un pendiente».
 *  - El jefe asigna → al residente, con la app abierta y sin recargar, le sale «El jefe te asignó
 *    un pendiente» con «Ver» (la ficha abre en el pendiente) y la franja con su conteo en Resumen
 *    de piso; la misma franja en el censo (con «Para ti» en el renglón) y en el modo pendientes.
 *  - El médico de base asigna → igual, nombrándolo; la franja cuenta de quién es cada uno.
 *  - Al resolver, el conteo baja solo; otro residente no ve nada.
 *  - «Visto» (0602, Ángel 6 dic): lo que el aviso o la franja le mostraron al residente queda con
 *    su hora, y quien asignó lee discreto «visto 14:32»; los demás, no.
 * Datos ficticios. Con CAPTURAS_V4=1 deja capturas a 390 y 1280 en docs/capturas/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1280, height: 860 };
const CAPTURAS = process.env.CAPTURAS_V4 === "1";
const RAIZ = resolve("docs/capturas/v4-aviso-de-asignados");
/** Lo nuevo llega por la señal en vivo (o, sin canal, por el sondeo de 15 s). */
const SIN_RECARGAR = 35_000;

const nss = () => `96${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

interface Escenario {
  j: Jefatura;
  dos: string;
  estanciaId: string;
  paciente: string;
  cama: string;
  /** Pendientes del paciente, sin asignar. */
  p1: string;
  p2: string;
}

async function escenario(): Promise<Escenario> {
  const sufijo = Math.random().toString(16).slice(2, 8);
  const dos = `Residente Dos ${sufijo}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: dos, grado: "R1", guardia: "A" }],
  });
  const d = await dispositivoDe(j.servicioId, j.residente);
  const paciente = `Paciente Prueba Asignado ${sufijo}`;
  const cama = `3${sufijo.slice(0, 2)}`;
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "T14.2",
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: paciente,
    p_via_ingreso: "urgencias",
    p_nss: nss(),
    p_agregado: "1M1960OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: cama,
  });
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  const crear = async (texto: string) => {
    const r = await d
      .schema("app")
      .rpc("fn_crear_pendiente", { p_estancia: estanciaId, p_tipo: "otro", p_descripcion: texto });
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
    return (r.data as { id: string }).id;
  };
  return {
    j,
    dos,
    estanciaId,
    paciente,
    cama,
    p1: await crear("Llamar a la familia"),
    p2: await crear("Pedir placa de control"),
  };
}

async function clienteJefe(e: Escenario) {
  const c = clienteAnonimo();
  const s = await c.auth.signInWithPassword({ email: e.j.correo, password: e.j.contrasena });
  if (s.error) throw new Error(`jefe: ${s.error.message}`);
  return c;
}

/** El jefe asigna un pendiente (la misma operación de «Asignar» de la ficha). */
async function asignaElJefe(e: Escenario, pendienteId: string, para: string) {
  const r = await (await clienteJefe(e)).schema("app").rpc("fn_asignar_pendiente", {
    p_pendiente: pendienteId,
    p_para: await idDe(e.j.servicioId, para),
  });
  if (r.error) throw new Error(`asignar (jefe): ${r.error.message}`);
}

/** Un médico de base pide un pendiente y se lo asigna a un residente (0352). */
async function pideElMedico(e: Escenario, texto: string, para: string): Promise<string> {
  const d = await dispositivoDe(e.j.servicioId, e.j.medicos[0]);
  const r = await d.schema("app").rpc("fn_pedir_pendiente", {
    p_estancia: e.estanciaId,
    p_tipo: "otro",
    p_descripcion: texto,
    p_para: await idDe(e.j.servicioId, para),
  });
  if (r.error) throw new Error(`pedir (médico): ${r.error.message}`);
  return (r.data as { pendiente_id: string }).pendiente_id;
}

/**
 * «Hecho» desde otro aparato (el del jefe: el enlace del residente ya lo usa su navegador, y
 * regenerarlo cerraría su sesión).
 */
async function resolver(e: Escenario, pendienteId: string) {
  const r = await (
    await clienteJefe(e)
  )
    .schema("app")
    .rpc("fn_resolver_pendiente", { p_pendiente: pendienteId });
  if (r.error) throw new Error(`resolver: ${r.error.message}`);
}

async function entrar(browser: Browser, e: Escenario, nombre: string, viewport = ESCRITORIO) {
  const telefono = viewport.width < 600;
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: telefono ? 2 : 1,
    hasTouch: telefono,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  if (!/\/hoy$/.test(page.url())) await page.goto("/hoy");
  return page;
}

const franja = (page: Page) => page.locator("[data-franja-asignados]:visible");
const aviso = (page: Page) =>
  page.getByRole("status").filter({ has: page.locator("[data-aviso-asignado]") });

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

test("el jefe y el médico de base asignan → aviso sin recargar y franja en Resumen de piso, censo y modo pendientes; al resolver baja; otro residente no ve nada", async ({
  browser,
}) => {
  const e = await escenario();
  const page = await entrar(browser, e, e.j.residente);
  await expect(page.getByRole("heading", { name: "Resumen de piso" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(franja(page)).toHaveCount(0);
  // Que el marco ya esté vivo antes de asignar.
  await esperarHidratacion(page.getByRole("heading", { name: "Resumen de piso" }));

  // ── El jefe asigna, con la pantalla abierta: el aviso sale solo ────────────────
  await asignaElJefe(e, e.p1, e.j.residente);
  await expect(aviso(page)).toBeVisible({ timeout: SIN_RECARGAR });
  await expect(aviso(page)).toContainText("El jefe te asignó un pendiente");
  await expect(aviso(page)).toContainText(`Llamar a la familia · ${e.cama} · ${e.paciente}`);
  // Y la franja, también sin recargar.
  await expect(franja(page)).toContainText("El jefe te asignó un pendiente");
  await expect(franja(page)).toContainText("Del jefe");
  await foto(page, "1280-1-aviso-del-jefe");
  // «Ver»: la ficha en ese pendiente.
  await aviso(page).getByRole("button", { name: "Ver" }).click();
  await expect(page.locator(`[id="pendiente-${e.p1}"]:visible`)).toBeVisible();
  await page.keyboard.press("Escape");

  // ── El médico de base pide y asigna: igual, nombrándolo ───────────────────────
  await vigilarLista(page);
  const p3 = await pideElMedico(e, "Revisar herida", e.j.residente);
  await expect(aviso(page)).toContainText("te asignó un pendiente", { timeout: SIN_RECARGAR });
  await expect(aviso(page)).toContainText("Dr. Uno");
  await expect(franja(page)).toHaveAttribute("data-franja-asignados", "2");
  await expect(franja(page).locator("[data-titulo-asignados]")).toHaveText(
    "Tienes 2 pendientes asignados a ti: 1 del jefe, 1 del Dr. Uno",
  );
  await foto(page, "1280-2-franja-de-varios");
  // Un toque en un renglón de la franja: la ficha en ese pendiente.
  // Llegó solo y recorrió la lista: recibe el toque cuando se asienta.
  const recienLlegado = franja(page).locator(`[data-asignado="${p3}"]`);
  await elToqueCuenta(recienLlegado, "se movió");
  await recienLlegado.click();
  await expect(page.locator(`[id="pendiente-${p3}"]:visible`)).toBeVisible();
  await page.keyboard.press("Escape");

  // ── Visto: el aviso y la franja ya se le mostraron; quien asignó lo lee ────────
  const vistos = () =>
    psql(`select count(*) from public.pendiente_asignaciones
           where pendiente_id in ('${e.p1}', '${p3}') and retirada_en is null and vista_en is not null`);
  await expect.poll(vistos, { timeout: 20_000 }).toBe("2");
  const medico = await entrar(browser, e, e.j.medicos[0]);
  await medico.goto(`/censo?paciente=${e.estanciaId}`);
  await expect(
    medico.locator(`[id="pendiente-${p3}"]:visible`).getByText(/· visto \d{2}:\d{2}/),
  ).toBeVisible({ timeout: 20_000 });
  await foto(medico, "1280-2b-visto-para-quien-asigno");
  await medico.context().close();

  // ── Censo: la misma franja y «Para ti» en el renglón ──────────────────────────
  await page.goto("/censo");
  await expect(franja(page)).toHaveAttribute("data-franja-asignados", "2", { timeout: 20_000 });
  await expect(page.locator("[data-marca-para-ti]:visible").first()).toHaveText("2 para ti");
  await foto(page, "1280-3-censo");

  // ── Modo pendientes ───────────────────────────────────────────────────────────
  await page.goto("/pendientes?vista=modo");
  await expect(franja(page)).toHaveAttribute("data-franja-asignados", "2", { timeout: 20_000 });
  await foto(page, "1280-4-modo-pendientes");

  // ── Pase: la marca en la tarjeta ──────────────────────────────────────────────
  await page.goto(`/hoy/pase?paciente=${e.estanciaId}`);
  await expect(page.locator("[data-marca-para-ti]:visible").first()).toHaveText("2 para ti", {
    timeout: 20_000,
  });

  // ── Otro residente: nada ──────────────────────────────────────────────────────
  const otro = await entrar(browser, e, e.dos);
  await expect(otro.getByRole("heading", { name: "Resumen de piso" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(franja(otro)).toHaveCount(0);
  await otro.goto("/censo");
  await expect(otro.getByText(e.paciente).locator("visible=true").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(otro.locator("[data-marca-para-ti]")).toHaveCount(0);
  await expect(otro.getByText(/· visto \d{2}:\d{2}/)).toHaveCount(0);
  await otro.context().close();

  // ── Se apaga sola: al resolver, el conteo baja sin recargar ───────────────────
  await page.goto("/hoy");
  await expect(franja(page)).toHaveAttribute("data-franja-asignados", "2", { timeout: 20_000 });
  await esperarHidratacion(franja(page).locator("button").first());
  await resolver(e, e.p1);
  await expect(franja(page)).toHaveAttribute("data-franja-asignados", "1", {
    timeout: SIN_RECARGAR,
  });
  await expect(franja(page).locator("[data-titulo-asignados]")).toHaveText(
    "Dr. Uno te asignó un pendiente",
  );
  await resolver(e, p3);
  await expect(franja(page)).toHaveCount(0, { timeout: SIN_RECARGAR });
  await page.context().close();
});

test("teléfono (390): franja en Resumen de piso, «Para ti · del jefe» en el renglón del censo y franja plegada en el modo pendientes", async ({
  browser,
}) => {
  const e = await escenario();
  await asignaElJefe(e, e.p1, e.j.residente);
  await asignaElJefe(e, e.p2, e.j.residente);
  const page = await entrar(browser, e, e.j.residente, TELEFONO);
  await expect(franja(page)).toHaveAttribute("data-franja-asignados", "2", { timeout: 20_000 });
  await expect(franja(page).locator("[data-titulo-asignados]")).toHaveText(
    "El jefe te asignó 2 pendientes",
  );
  await expect(franja(page)).toContainText("Llamar a la familia");
  await foto(page, "390-1-resumen-de-piso");
  const renglon = franja(page).locator(`[data-asignado="${e.p2}"]`);
  await esperarHidratacion(renglon);
  await renglon.click();
  await expect(page.locator(`[id="pendiente-${e.p2}"]:visible`)).toBeVisible();
  await foto(page, "390-2-ficha-en-el-pendiente");

  await page.goto("/censo");
  await expect(page.locator("[data-marca-para-ti]:visible").first()).toHaveText(
    "2 para ti · del jefe",
    { timeout: 20_000 },
  );
  await expect(franja(page)).toHaveAttribute("data-franja-asignados", "2");
  await foto(page, "390-3-censo");

  await page.goto("/pendientes?vista=modo");
  const plegada = franja(page);
  await expect(plegada).toHaveAttribute("data-franja-asignados", "2", { timeout: 20_000 });
  await expect(plegada.locator("[data-asignado]")).toHaveCount(0);
  const titulo = plegada.getByRole("button", { name: /El jefe te asignó 2 pendientes/ });
  await esperarHidratacion(titulo);
  await titulo.click();
  await expect(plegada.locator("[data-asignado]")).toHaveCount(2);
  await foto(page, "390-4-modo-pendientes");
  await page.context().close();
});
