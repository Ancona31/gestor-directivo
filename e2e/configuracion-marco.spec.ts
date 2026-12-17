import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Configuración en siete partes (propuesta configuracion-organizacion.md, entrega 1) contra el
// Supabase local, con datos ficticios: el jefe ve las siete partes y el buscador; el residente,
// solo «Mi cuenta»; a 360 px nada se sale a lo ancho ni se encima.
test.skip(!haySupabase, motivoSinSupabase);

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const PARTES = [
  "Personas y acceso",
  "Hospital e identidad",
  "Piso",
  "Quirófano",
  "Material",
  "Avisos",
  "Mi cuenta",
];

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

test.describe("escritorio", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("el jefe ve las siete partes, busca un ajuste y llega a su grupo", async ({ page }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await page.locator("[data-engrane]:visible").click();
    await expect(page).toHaveURL(/\/configuracion$/);
    const lateral = page.getByRole("navigation", { name: "Secciones" });
    for (const n of PARTES)
      await expect(lateral.getByRole("link", { name: new RegExp(`^${n}`) })).toBeVisible();

    // Buscar en configuración: filtra por nombre y lleva al lugar del ajuste. Se escribe con el
    // marco ya listo (el de espera se reemplaza entero al llegar los datos).
    await expect(lateral.getByText(j.jefe)).toBeVisible();
    await lateral.getByRole("searchbox", { name: "Buscar en configuración" }).fill("vigencia lab");
    await lateral.getByRole("link", { name: /Vigencia de laboratorios prequirúrgicos/ }).click();
    await expect(page).toHaveURL(/\/configuracion\/piso\/laboratorios$/);
    await expect(page.getByRole("heading", { level: 1, name: "Laboratorios" })).toBeVisible();
    await expect(
      page.getByText("Vigencia de laboratorios prequirúrgicos", { exact: true }),
    ).toBeVisible();
    await expect(lateral.getByRole("link", { name: /^Piso/ })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // Piso › Camas y censo: solo lo de su grupo.
    await page.goto("/configuracion/piso/camas");
    await expect(page.getByRole("heading", { level: 1, name: "Camas y censo" })).toBeVisible();
    await expect(page.getByText("Camas censables", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Cómo se asigna el médico tratante", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Rangos de laboratorio")).toHaveCount(0);
    await expect(page.getByText("Versiones")).toHaveCount(0);

    // Horario de atención de la jefatura: el nombre nuevo de «Turnos».
    await page.goto("/configuracion/hospital/horario");
    await expect(
      page.getByRole("heading", { level: 1, name: "Horario de atención de la jefatura" }),
    ).toBeVisible();
  });
});

test.describe("teléfono a 360 px", () => {
  const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone SE"];
  test.use({
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
    viewport: { width: 360, height: 740 },
  });

  test("jefe: lista de partes → parte → grupo, con «‹ volver» y sin salirse a lo ancho", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await page.goto("/configuracion");
    await expect(page.getByRole("heading", { level: 1, name: "Configuración" })).toBeVisible();
    const contenido = page.locator("#contenido");
    for (const n of PARTES)
      await expect(contenido.getByRole("link", { name: new RegExp(`^${n}`) })).toBeVisible();
    expect(await colisiones(page, "#contenido")).toEqual([]);

    await contenido.getByRole("link", { name: /^Piso/ }).click();
    await expect(page).toHaveURL(/\/configuracion\/piso$/);
    await expect(page.getByRole("link", { name: "Configuración", exact: true })).toBeVisible();
    await contenido.getByRole("link", { name: /^Camas y censo/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Camas y censo" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Piso", exact: true })).toBeVisible();
    expect(await colisiones(page, "#contenido")).toEqual([]);
  });

  test("residente: su Configuración es solo «Mi cuenta», sin lista de partes", async ({ page }) => {
    const j = await sembrarJefatura();
    await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
    await expect(page).toHaveURL(/\/hoy$/);
    await page.goto("/configuracion");
    await expect(page.getByRole("heading", { level: 1, name: "Mi cuenta" })).toBeVisible();
    for (const n of PARTES.slice(0, 6))
      await expect(page.getByRole("link", { name: new RegExp(`^${n}`) })).toHaveCount(0);
    expect(await colisiones(page, "#contenido")).toEqual([]);
    // Lo de la jefatura no le responde.
    await page.goto("/configuracion/piso");
    await expect(page).toHaveURL(/\/entrar/);
  });
});

// Capturas de la entrega (docs/capturas/cfg1-marco/): 390 y 1440, claro y oscuro, de
// /configuracion y de Piso › Camas y censo. Solo con CAPTURAS_CFG1=1.
test.describe("capturas", () => {
  test.skip(!process.env.CAPTURAS_CFG1, "Solo con CAPTURAS_CFG1=1");
  const RAIZ = resolve("docs/capturas/cfg1-marco");

  async function contexto(navegador: Browser, ancho: number, tema: "light" | "dark") {
    const telefono = ancho < 600;
    return navegador.newContext({
      ...(telefono ? devices["iPhone 15"] : {}),
      baseURL: `http://127.0.0.1:${process.env.E2E_PUERTO ?? 3100}`,
      viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      deviceScaleFactor: telefono ? 2 : 1,
      colorScheme: tema,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
  }

  test("390 y 1440, claro y oscuro", async ({ browser }) => {
    test.setTimeout(240_000);
    mkdirSync(RAIZ, { recursive: true });
    const j = await sembrarJefatura();
    for (const ancho of [390, 1440])
      for (const tema of ["light", "dark"] as const) {
        const ctx = await contexto(browser, ancho, tema);
        const page = await ctx.newPage();
        await entrarJefe(page, j);
        for (const [nombre, ruta] of [
          ["configuracion", "/configuracion"],
          ["piso-camas", "/configuracion/piso/camas"],
        ] as const) {
          await page.goto(ruta);
          await expect(page.locator("h1:visible").first()).toBeVisible();
          await page.waitForLoadState("networkidle");
          await page.waitForTimeout(600);
          await page.screenshot({
            path: `${RAIZ}/${ancho}-${tema === "light" ? "claro" : "oscuro"}-${nombre}.png`,
          });
        }
        await ctx.close();
      }
  });
});
