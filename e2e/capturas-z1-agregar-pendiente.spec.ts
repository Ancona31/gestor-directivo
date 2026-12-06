import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import {
  chromium,
  expect,
  test,
  webkit,
  type Browser,
  type BrowserType,
  type Page,
} from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Capturas de «Agregar pendiente» en su diseño de lista de ajustes (z1): jefe, médico de base y
 * residente; iPad y teléfono de 375 px; claro y oscuro; Chromium y WebKit (si está instalado). Con
 * «Se repite» encendido y un renglón abierto, y el interruptor entero. Solo con CAPTURAS_Z1=1; las
 * fotos van a CAPTURAS_Z1_DIR (fuera del repo) o a docs/capturas/z1-agregar-pendiente.
 */
test.skip(!haySupabase || process.env.CAPTURAS_Z1 !== "1", "Solo con CAPTURAS_Z1=1");
test.describe.configure({ mode: "serial" });
test.setTimeout(900_000);

const RAIZ = resolve(process.env.CAPTURAS_Z1_DIR ?? "docs/capturas/z1-agregar-pendiente");
const SHELL_LOCAL = "/opt/pw-browsers/chromium_headless_shell";
const URL_BASE = `http://127.0.0.1:${process.env.E2E_PUERTO ?? 3100}`;
const ANCHOS = { ipad: { width: 820, height: 1180 }, telefono: { width: 375, height: 812 } };
type Rol = "jefe" | "medico" | "residente";

async function escenario(): Promise<{ j: Jefatura; estanciaId: string; paciente: string }> {
  const sufijo = Math.random().toString(16).slice(2, 8);
  const j = await sembrarJefatura({
    otrosResidentes: [
      { nombre: `Ana Canul Pech ${sufijo}`, grado: "R4", guardia: "A" },
      { nombre: `Luis Tun Chan ${sufijo}`, grado: "R3", guardia: "B" },
      { nombre: `Rosa May Uc ${sufijo}`, grado: "R1", guardia: "C" },
      { nombre: `Juan Ek Cocom ${sufijo}`, grado: "R1", guardia: "D" },
    ],
  });
  const d = await dispositivoDe(j.servicioId, j.residente);
  const paciente = `Paciente Prueba Ajustes ${sufijo}`;
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: paciente,
    p_via_ingreso: "urgencias",
    p_nss: `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
    p_agregado: "1M1960OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: `5${sufijo.slice(0, 2)}`,
  });
  if (error) throw new Error(`ingreso: ${error.message}`);
  return { j, estanciaId: (data as { estancia_id: string }).estancia_id, paciente };
}

async function entrar(
  navegador: Browser,
  j: Jefatura,
  rol: Rol,
  ancho: keyof typeof ANCHOS,
  tema: "light" | "dark",
): Promise<Page> {
  const ctx = await navegador.newContext({
    baseURL: URL_BASE,
    viewport: ANCHOS[ancho],
    deviceScaleFactor: 2,
    hasTouch: true,
    colorScheme: tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  if (rol === "jefe") {
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill(j.correo);
    await page.getByLabel("Contraseña").fill(j.contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/jefatura$/, { timeout: 30_000 });
  } else {
    const persona = rol === "medico" ? j.medicos[0] : j.residente;
    await page.goto(`/e/${await crearEnlacePersona(j.servicioId, persona)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 30_000 });
  }
  return page;
}

async function abrirModal(page: Page, estanciaId: string, paciente: string) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  const f = page
    .getByRole("complementary", { name: paciente })
    .or(page.getByRole("region", { name: paciente, exact: true }));
  await expect(f).toBeVisible({ timeout: 30_000 });
  const boton = f.getByRole("button", { name: "Agregar pendiente", exact: true });
  await esperarHidratacion(boton);
  await boton.click();
  const d = page.getByRole("dialog", { name: "Agregar pendiente" });
  await expect(d).toBeVisible();
  return d;
}

async function foto(page: Page, nombre: string) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

const NAVEGADORES: [string, BrowserType, string | undefined][] = [
  ["chromium", chromium, existsSync(SHELL_LOCAL) ? SHELL_LOCAL : undefined],
  ["webkit", webkit, undefined],
];

test("capturas de «Agregar pendiente» (lista de ajustes)", async () => {
  const e = await escenario();
  for (const [nombreNav, tipo, ejecutable] of NAVEGADORES) {
    let navegador: Browser;
    try {
      navegador = await tipo.launch({ executablePath: ejecutable });
    } catch {
      console.log(`sin ${nombreNav}: se omite`);
      continue;
    }
    for (const rol of ["jefe", "medico", "residente"] as const)
      for (const ancho of ["ipad", "telefono"] as const)
        for (const tema of ["light", "dark"] as const) {
          const nombre = `${nombreNav}-${rol}-${ancho}-${tema === "light" ? "claro" : "oscuro"}`;
          const page = await entrar(navegador, e.j, rol, ancho, tema);
          const d = await abrirModal(page, e.estanciaId, e.paciente);
          // 1. Recién abierto: campo, grupo y los 8 rápidos.
          await foto(page, `${nombre}-1-abierto`);
          // 2. Con texto, «Se repite» encendido y un renglón abierto.
          await d.getByLabel("Pendiente", { exact: true }).fill("Curación de herida quirúrgica");
          await d.getByRole("switch", { name: "Se repite" }).check();
          if (rol === "residente") await d.locator('[data-renglon="hasta"] > button').click();
          else {
            await expect(d.locator('[data-renglon="para"]')).toBeVisible({ timeout: 15_000 });
            await d.locator('[data-renglon="para"] > button').click();
          }
          if (rol === "jefe") await d.getByRole("switch", { name: "Prioritario" }).check();
          await foto(page, `${nombre}-2-se-repite-renglon-abierto`);
          // 3. «¿Qué es?» abierto (con la Hb dentro de Laboratorio) y abajo los rápidos.
          await d.locator('[data-renglon="categoria"] > button').click();
          await foto(page, `${nombre}-3-que-es`);
          await d.locator('[data-renglon="categoria"] > button').click();
          await d
            .getByRole("group", { name: "Pendientes rápidos" })
            .scrollIntoViewIfNeeded()
            .catch(() => {});
          await foto(page, `${nombre}-4-rapidos`);
          await page.context().close();
        }
    await navegador.close();
  }
});
