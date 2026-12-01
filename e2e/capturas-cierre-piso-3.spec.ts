import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium, devices, expect, test, webkit, type Page } from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import { sembrarCensoIngreso, entrarComoResidente } from "./apoyo/censo";
import { pacienteEn } from "./apoyo/salidas";
import { haySupabase, ipDePrueba, psql, sembrarJefatura, type Jefatura } from "./apoyo/supabase";

/**
 * Capturas del cierre de Piso 3 (docs/capturas/f1-cierre-piso-3/): el tablero y Hoy con «No se
 * entregó · le tocaba a la Guardia …» y la cuenta del mes, Configuración › Servicio con la carga
 * real y las camas propias, y «Otra hora» del egreso con hoy, ayer o antier. 1440 (Chromium) y
 * 390 (WebKit, iPhone), claro y oscuro. Solo con CAPTURAS_CIERRE3=1: el aviso del día depende de la
 * hora (se ve entre la hora de corte y las 19:00), por eso no es una prueba sino un barrido.
 */
test.skip(!haySupabase || process.env.CAPTURAS_CIERRE3 !== "1", "Solo con CAPTURAS_CIERRE3=1");
test.setTimeout(300_000);

const RAIZ = resolve("docs/capturas/f1-cierre-piso-3");
const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";
const SHELL_LOCAL = "/opt/pw-browsers/chromium_headless_shell";

async function foto(page: Page, nombre: string) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

async function navegador(motor: "chromium" | "webkit") {
  return motor === "webkit"
    ? webkit.launch({ executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined })
    : chromium.launch({ executablePath: existsSync(SHELL_LOCAL) ? SHELL_LOCAL : undefined });
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

/**
 * Servicio con cuatro guardias (rotación de hace 12 días), corte a las 07:15 y una sola entrega
 * registrada hace 8 días: desde entonces ninguna, así hay «No se entregó» y cuenta del mes.
 */
async function escenarioEntrega(): Promise<Jefatura> {
  const j = await sembrarJefatura({
    otrosResidentes: ["B", "C", "D"].map((g) => ({
      nombre: `Residente Guardia ${g} ${Math.random().toString(16).slice(2, 6)}`,
      grado: "R1",
      guardia: g,
    })),
  });
  psql(`update public.configuracion_servicio
           set banderas = jsonb_set(banderas, '{censo,entrega_hora_corte}', '"07:15"')
         where servicio_id = '${j.servicioId}';
        insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde,
                                             pacientes, entregada_en)
        select s.unidad_id, s.id, gen_random_uuid(), now(), 4,
               ((app.dia_de_guardia(now()) - 8) + time '08:00') at time zone u.zona_horaria
          from public.servicios s join public.unidades u on u.id = s.unidad_id
         where s.id = '${j.servicioId}';`);
  return j;
}

for (const [motor, ancho, tema] of [
  ["chromium", 1440, "light"],
  ["chromium", 1440, "dark"],
  ["webkit", 390, "light"],
  ["webkit", 390, "dark"],
] as const)
  test(`${motor} ${ancho} ${tema}: entrega no hecha, cuenta del mes y Servicio`, async ({
    baseURL,
  }) => {
    const j = await escenarioEntrega();
    const b = await navegador(motor);
    try {
      const ctx = await b.newContext({
        ...(ancho < 600 ? devices["iPhone 13"] : { viewport: { width: 1440, height: 900 } }),
        baseURL,
        colorScheme: tema,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
        serviceWorkers: "block",
      });
      const page = await ctx.newPage();
      await entrarJefe(page, j);
      await page.waitForLoadState("networkidle");
      await foto(page, `${ancho}-tablero-entrega-${tema}`);
      await page.goto("/hoy");
      await page.waitForLoadState("networkidle");
      await foto(page, `${ancho}-hoy-entrega-${tema}`);
      await page.goto("/jefatura/servicio");
      await esperarHidratacion(page.getByRole("button", { name: /Tipo de hospital/ }));
      await page.getByText("Camas censables", { exact: true }).first().scrollIntoViewIfNeeded();
      await foto(page, `${ancho}-servicio-camas-${tema}`);
      await page.getByRole("button", { name: /Tipo de hospital/ }).click();
      await expect(page.getByRole("dialog", { name: "Tipo de hospital" })).toBeVisible();
      await foto(page, `${ancho}-pregunta-un-toque-${tema}`);
    } finally {
      await b.close();
    }
  });

test("webkit 390: Hoy en el piso y «Otra hora» del egreso (hoy, ayer o antier)", async ({
  baseURL,
}) => {
  const s = await sembrarCensoIngreso();
  const p = await pacienteEn(s, {
    nombre: `Paciente Prueba Antier ${s.sufijo}`,
    cama: "305",
    estado: "listo_para_alta",
    ingresoHaceHoras: 80,
  });
  const b = await navegador("webkit");
  try {
    const ctx = await b.newContext({
      ...devices["iPhone 13"],
      baseURL,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      serviceWorkers: "block",
    });
    const page = await ctx.newPage();
    await entrarComoResidente(page, s);
    await page.goto(`/censo/${p.estanciaId}/egreso`);
    const actual = page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
    await actual.getByRole("button", { name: /^Por sus medios/ }).tap();
    await actual.getByRole("button", { name: /^Hora del egreso/ }).tap();
    await foto(page, "390-egreso-hora");
    await actual.getByRole("button", { name: /^Otra hora · hoy, ayer o antier/ }).tap();
    await expect(actual.locator("[data-pregunta]")).toHaveText("¿Qué día egresó?");
    await foto(page, "390-egreso-que-dia");
    await actual.getByRole("button", { name: /^Antier/ }).tap();
    await actual.locator("input").fill("12:00");
    await foto(page, "390-egreso-a-que-hora");
    await actual.getByRole("button", { name: "Continuar" }).tap();
    await expect(actual.locator("[data-pregunta]")).toHaveText("Revisa y confirma");
    await foto(page, "390-egreso-resumen-antier");
  } finally {
    await b.close();
  }
});
