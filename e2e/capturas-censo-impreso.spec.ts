import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, webkit, type Browser, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  ampliarDispositivos,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
} from "./apoyo/supabase";

/**
 * Capturas y medición del censo impreso (f1-censo-impreso) con la semilla local
 * (`npm run supabase:semilla`): el botón «Imprimir» a 1440 y 390 px, claro y oscuro, el PDF de
 * ejemplo (semilla + 20 pacientes = 44) convertido a PNG por hoja y los tiempos de generación.
 * Solo con CAPTURAS_IMPRESO=1 (agrega 20 pacientes ficticios a la semilla local).
 */
test.skip(!haySupabase || !process.env.CAPTURAS_IMPRESO, "Solo con CAPTURAS_IMPRESO=1");
test.setTimeout(300_000);

const RAIZ = resolve("docs/capturas/f1-censo-impreso");
const SERVICIO = "5e3d0000-0000-4000-8000-000000000101"; // semilla local (supabase/seed)
const RESIDENTE = "Residente Prueba Uno";
const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";

async function entrar(navegador: Browser, ancho: number, tema: "light" | "dark") {
  const telefono = ancho < 600;
  const ctx = await navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(SERVICIO, RESIDENTE)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  await page.waitForLoadState("networkidle");
  await page.goto("/censo");
  await page.waitForLoadState("networkidle");
  return { ctx, page };
}

async function foto(page: Page, nombre: string) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

/** n pedidos seguidos del PDF: tiempo total del pedido y el desglose de Server-Timing. */
async function medir(page: Page, n: number) {
  const tiempos: { total: number; servidor: string; pacientes: string }[] = [];
  for (let i = 0; i < n; i++) {
    const t0 = Date.now();
    const r = await page.request.get("/api/censo/impreso");
    await r.body();
    tiempos.push({
      total: Date.now() - t0,
      servidor: r.headers()["server-timing"] ?? "",
      pacientes: r.headers()["x-censo-pacientes"] ?? "",
    });
  }
  return tiempos;
}

test("botón, PDF de ejemplo y tiempos", async ({ browser }) => {
  ampliarDispositivos(SERVICIO);
  const medidas: Record<string, unknown> = {};

  // Escritorio: el botón en la barra de la tabla, claro y oscuro; y el PDF de la semilla.
  for (const tema of ["light", "dark"] as const) {
    const { ctx, page } = await entrar(browser, 1440, tema);
    const boton = page.getByRole("button", { name: "Imprimir censo" });
    await esperarHidratacion(boton);
    await boton.hover();
    await foto(page, `boton-1440-${tema === "light" ? "claro" : "oscuro"}`);
    await ctx.close();
  }

  // Teléfono (WebKit 390): el menú «···» con «Imprimir censo».
  const wk = await webkit.launch({
    executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined,
  });
  try {
    for (const tema of ["light", "dark"] as const) {
      const { ctx, page } = await entrar(wk, 390, tema);
      const menu = page.getByRole("button", { name: "Más opciones del censo" });
      await esperarHidratacion(menu);
      await menu.click();
      await expect(page.getByRole("menuitem", { name: "Imprimir censo" })).toBeVisible();
      await foto(page, `menu-390-${tema === "light" ? "claro" : "oscuro"}`);
      await ctx.close();
    }
  } finally {
    await wk.close();
  }

  // 44 pacientes: 20 más en la semilla local (ficticios), PDF en varias hojas y tiempos.
  const cliente = await dispositivoDe(SERVICIO, RESIDENTE);
  for (let i = 1; i <= 20; i++) {
    const nombre = `Paciente Prueba Extra ${String(i).padStart(2, "0")}`;
    const args = {
      p_clave_idempotencia: `00000000-0000-4000-8000-${String(900000000000 + i)}`,
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "2F1975OR",
      p_diagnostico_cie10: "S82.6",
      p_diagnostico_texto:
        "Fractura bimaleolar de tobillo derecho, Weber B, con luxación posterior",
      p_lado: "derecho",
      p_cama: `${320 + Math.ceil(i / 2)}-${i % 2 ? "A" : "B"}`,
      p_comorbilidades: i % 3 ? ["hipertension"] : ["diabetes", "hipertension"],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
    };
    const r = await cliente.schema("app").rpc("fn_ingresar_paciente", args as never);
    if (r.error && !/ya|idempot/i.test(r.error.message)) {
      const r2 = await cliente
        .schema("app")
        .rpc("fn_ingresar_paciente", { ...args, p_cama: null } as never);
      if (r2.error && !/ya|idempot/i.test(r2.error.message)) throw new Error(r2.error.message);
    }
  }
  const { ctx, page } = await entrar(browser, 1440, "light");
  medidas.pacientes44 = await medir(page, 5);
  const pdf = await (await page.request.get("/api/censo/impreso")).body();
  for (const f of readdirSync(RAIZ).filter((x) => x.startsWith("censo-"))) rmSync(`${RAIZ}/${f}`);
  writeFileSync(`${RAIZ}/censo-ejemplo.pdf`, pdf);
  execFileSync("pdftoppm", [
    "-r",
    "110",
    "-png",
    `${RAIZ}/censo-ejemplo.pdf`,
    `${RAIZ}/censo-ejemplo`,
  ]);
  await ctx.close();
  console.log(JSON.stringify(medidas, null, 1));
});
