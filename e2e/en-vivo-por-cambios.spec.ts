import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  leerPorCambios,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Fase 3 · El Piso con el registro de cambios encendido (docs/propuestas/fase-3-registro-de-cambios.md):
 * lo de otra persona llega igual que siempre, pero la pantalla se relee solo si cambió algo de lo suyo, y
 * el interruptor se puede mover con la pantalla abierta. Las pruebas del en vivo de siempre corren también
 * así con E2E_POR_CAMBIOS=1. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const EN_VIVO = { timeout: 5_000 };
/** Ya sin canal nuevo que espere: el aviso se junta en 1.5 s como mucho. */
const MARGEN_MS = 4_000;

async function escenario(porCambios: boolean) {
  const sufijo = Math.random().toString(16).slice(2, 6);
  const otra = `Andrea Prueba Chan ${sufijo}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: otra, grado: "R3", guardia: "B" }],
  });
  leerPorCambios(j.servicioId, porCambios);
  const d = await dispositivoDe(j.servicioId, otra);
  const nombre = `Manuel Prueba Dzul ${sufijo}`;
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S82.6",
    p_diagnostico_texto: "Fractura de tobillo, Weber B",
    p_lado: "izquierdo",
    p_cama: "301",
    p_requiere_protocolo: false,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estancia = (data as { estancia_id: string }).estancia_id;
  /** Lo que hace la otra persona desde su equipo. */
  const agregar = async (texto: string) => {
    const r = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estancia,
      p_tipo: "otro",
      p_descripcion: texto,
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
  };
  return { j, otra, nombre, agregar };
}

/** Una residente con la pantalla abierta, el canal listo y las veces que se releyó desde entonces. */
async function mirar(browser: Browser, j: { servicioId: string; residente: string }, ruta: string) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  const errores: string[] = [];
  page.on("pageerror", (x) => errores.push(x.message));
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.goto(ruta);
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) await enterado.click();
  await expect(page.locator("main")).toBeVisible();
  await page.waitForTimeout(MARGEN_MS);
  const releidas: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname === ruta && r.headers()["rsc"] === "1" && !r.headers()["next-router-prefetch"])
      releidas.push(u.pathname);
  });
  return { page, errores, releidas };
}

const tabla = (page: Page) =>
  page.getByRole("region", { name: "Pacientes del censo (datos de prueba)" });

test("Pendientes: lo de otra persona llega con una sola lectura, y lo que no es suyo no la relee", async ({
  browser,
}) => {
  const e = await escenario(true);
  const { page, errores, releidas } = await mirar(browser, e.j, "/pendientes");
  const pedidos = page.locator("[data-pedido-hoy]");

  // El nombre de un médico no sale en esta pantalla.
  psql(`update public.personal set nombre_completo = nombre_completo || ' Dos'
         where servicio_id = '${e.j.servicioId}' and nombre_completo = '${e.j.medicos[2]}'`);
  await page.waitForTimeout(MARGEN_MS);
  expect(releidas, "lo que no es suyo no la relee").toEqual([]);

  await e.agregar("Hablar con el familiar");
  await expect(pedidos.filter({ hasText: "Hablar con el familiar" })).toHaveCount(1, EN_VIVO);
  await page.waitForTimeout(MARGEN_MS);
  expect(releidas, "un cambio, una lectura").toHaveLength(1);
  expect(errores).toEqual([]);
});

test("censo: el interruptor se apaga y se enciende con la pantalla abierta, y nada deja de llegar", async ({
  browser,
}) => {
  const e = await escenario(true);
  const { page, errores } = await mirar(browser, e.j, "/censo");
  await expect(tabla(page)).toContainText(e.nombre);
  await esperarHidratacion(tabla(page).locator("tr[data-clave]").first());
  const llega = async (texto: string) => {
    await e.agregar(texto);
    await expect(tabla(page)).toContainText(texto, EN_VIVO);
    await page.waitForTimeout(MARGEN_MS);
  };
  await llega("Revisar la férula");
  leerPorCambios(e.j.servicioId, false);
  await llega("Revisar el drenaje");
  await llega("Revisar el vendaje");
  leerPorCambios(e.j.servicioId, true);
  await llega("Revisar la glucosa");
  await llega("Revisar la presión");
  expect(errores).toEqual([]);
});
