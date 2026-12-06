import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  clienteDePruebas,
  crearEnlacePersona,
  crearEnlacePiso,
  darPin,
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Entrevista del 2 dic, puntos 17–19 (e4): orden de fábrica que enseña qué falta, «Mis pacientes»
// de un toque, filtros rápidos visibles en el teléfono, la columna colapsada no sale en el impreso
// y el médico de base pide pendientes a su nombre (y los asigna a un residente). Datos ficticios;
// sin depender de la hora del día.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });
test.use({
  viewport: { width: 1440, height: 900 },
  extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  serviceWorkers: "block",
  actionTimeout: 15_000,
});

const nss = () => `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const RESIDENTE_DOS = "Residente Dos Prueba";

interface Escenario {
  j: Jefatura;
  nombres: string[];
  medico: string;
}

/**
 * Tres pacientes: dos del primer médico de base y uno del segundo (cada uno los ingresa: el
 * médico de base que ingresa se queda como tratante, modo de fábrica); dos residentes.
 */
async function escenario(): Promise<Escenario> {
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: RESIDENTE_DOS, grado: "R1", guardia: "A" }],
  });
  const tratantes = [j.medicos[0], j.medicos[0], j.medicos[1]];
  const nombres: string[] = [];
  for (const [i, medico] of tratantes.entries()) {
    const d = await dispositivoDe(j.servicioId, medico);
    const nombre = `Paciente Prueba Mios ${i + 1} ${j.servicioId.slice(0, 6)}`;
    const { error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: crypto.randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nss(),
      p_agregado: "1M1950OR",
      p_diagnostico_texto: `Fractura de prueba ${i + 1}`,
      p_cama: `M-${i + 1}`,
    });
    if (error) throw new Error(`ingreso: ${error.message}`);
    nombres.push(nombre);
  }
  return { j, nombres, medico: j.medicos[0] };
}

async function entrarPersona(page: Page, j: Jefatura, nombre: string) {
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.waitForLoadState("load");
}

async function abrirCenso(page: Page) {
  await page.goto("/censo");
  await expect(page.getByRole("table")).toBeVisible();
  await esperarHidratacion(page.getByRole("button", { name: "Columnas", exact: true }));
}

async function telefono(browser: Browser, j: Jefatura, nombre: string) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await entrarPersona(page, j, nombre);
  await page.goto("/censo");
  await esperarHidratacion(page.locator("[data-chips-rapidos]:visible"));
  return { ctx, page };
}

const filas = (page: Page) => page.getByRole("table").locator("tbody tr[data-clave]");
const aviso = (page: Page) => page.locator("[data-aviso-filtro]:visible");

function textoPDF(pdf: Buffer): string {
  const dir = mkdtempSync(join(tmpdir(), "censo-e4-"));
  try {
    const archivo = join(dir, "censo.pdf");
    writeFileSync(archivo, pdf);
    return execFileSync("pdftotext", ["-layout", archivo, "-"], { encoding: "utf8" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("orden de fábrica: Cama · Nombre · Diagnóstico · Estado · Pendientes, y a 1280 se ven", async ({
  page,
}) => {
  const { j } = await escenario();
  await page.setViewportSize({ width: 1280, height: 800 });
  await entrarPersona(page, j, j.residente);
  await abrirCenso(page);
  const claves = await page
    .locator("thead th[data-columna]")
    .evaluateAll((ths) => ths.map((th) => th.getAttribute("data-columna")));
  expect(claves.slice(0, 6)).toEqual([
    "cama",
    "nombre",
    "diagnostico",
    "estado",
    "pendientes",
    "medico",
  ]);
  // Estado y Pendientes, sin desplazar: su encabezado empieza dentro de la ventana.
  for (const c of ["estado", "pendientes"]) {
    const caja = await page.locator(`thead th[data-columna="${c}"]`).boundingBox();
    expect(caja, c).not.toBeNull();
    expect(caja!.x + 40, c).toBeLessThan(1280);
  }
});

test("«Mis pacientes»: el médico de base abre con los suyos; un toque muestra a todos", async ({
  page,
}) => {
  const { j, nombres, medico } = await escenario();
  await entrarPersona(page, j, medico);
  await abrirCenso(page);
  const boton = page.locator("button[data-mis-pacientes]");
  await expect(boton).toHaveAttribute("aria-pressed", "true");
  await expect(filas(page)).toHaveCount(2);
  await expect(aviso(page)).toContainText("Viendo 2 de 3 pacientes");
  await expect(aviso(page)).toContainText("mis pacientes");
  await expect(page.getByRole("table")).not.toContainText(nombres[2]);

  // Imprimir lo respeta: el cuerpo lleva «mios» y el servidor sabe quién es por la sesión.
  const [peticion] = await Promise.all([
    page.waitForRequest((r) => r.url().endsWith("/api/censo/impreso") && r.method() === "POST"),
    page.getByRole("button", { name: "Imprimir censo" }).click(),
  ]);
  const cuerpo = peticion.postDataJSON() as { rapidos: { mios?: boolean } };
  expect(cuerpo.rapidos.mios).toBe(true);
  const r = await page.request.post("/api/censo/impreso", { data: cuerpo });
  const texto = textoPDF(await r.body());
  expect(texto).toContain("Viendo 2 de 3 pacientes");
  expect(texto).not.toContain(nombres[2]);
  // «Imprimir» abrió el modal con la vista previa (g1): se cierra para seguir.
  await expect(page.getByRole("dialog", { name: "Imprimir censo" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Imprimir censo" })).toBeHidden();

  await boton.click();
  await expect(boton).toHaveAttribute("aria-pressed", "false");
  await expect(filas(page)).toHaveCount(3);
  await expect(aviso(page)).toHaveCount(0);
  // «Quitar filtros» también lo quita.
  await boton.click();
  await aviso(page).getByRole("button", { name: "Quitar filtros" }).click();
  await expect(filas(page)).toHaveCount(3);
});

test("el residente no tiene «Mis pacientes» (no hay pacientes asignados a residentes)", async ({
  page,
}) => {
  const { j } = await escenario();
  await entrarPersona(page, j, j.residente);
  await abrirCenso(page);
  await expect(page.locator("button[data-mis-pacientes]")).toHaveCount(0);
  await expect(filas(page)).toHaveCount(3);
});

test("teléfono: filtros rápidos a la vista; «Mis pacientes» de un toque; buscar esconde las cifras", async ({
  browser,
}) => {
  const { j, medico } = await escenario();
  const res = await telefono(browser, j, j.residente);
  const chips = res.page.locator("[data-chips-rapidos]:visible");
  for (const t of ["Con pendientes", "+7 días", "Sin actualizar"])
    await expect(
      chips.getByRole("button", { name: t === "+7 días" ? /Estancia mayor/ : t }),
    ).toBeVisible();
  await expect(chips.locator('[data-chip="mios"]')).toHaveCount(0);
  await chips.getByRole("button", { name: "Con pendientes" }).click();
  await expect(chips.getByRole("button", { name: "Con pendientes" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // Buscar: las tarjetas de cifras se esconden mientras se busca.
  // (La barra del escritorio dice lo mismo, oculta en el teléfono: solo cuenta lo visible.)
  const cifraIngresos = res.page.getByText("Ingresos ayer").filter({ visible: true });
  await expect(cifraIngresos).toBeVisible();
  await res.page.getByRole("searchbox").fill("Mios 1");
  await expect(cifraIngresos).toHaveCount(0);
  await res.ctx.close();

  const med = await telefono(browser, j, medico);
  const mios = med.page.locator('[data-chips-rapidos]:visible [data-chip="mios"]');
  await expect(mios).toHaveAttribute("aria-pressed", "true");
  await expect(med.page.locator("[data-aviso-filtro]:visible")).toContainText(
    "Viendo 2 de 3 pacientes",
  );
  // Un toque: todos (antes eran 6 toques por el menú de columnas).
  await mios.click();
  await expect(mios).toHaveAttribute("aria-pressed", "false");
  await expect(med.page.locator("[data-aviso-filtro]:visible")).toHaveCount(0);
  await med.ctx.close();
});

test("la columna colapsada no sale en el impreso (oficial)", async ({ page }) => {
  const { j } = await escenario();
  await entrarPersona(page, j, j.residente);
  await abrirCenso(page);
  await page.locator('thead th[data-columna="diagnostico"] button').first().dblclick();
  await expect(page.locator('thead th[data-columna="diagnostico"]')).toHaveAttribute(
    "data-colapsada",
    "true",
  );
  const [peticion] = await Promise.all([
    page.waitForRequest((r) => r.url().endsWith("/api/censo/impreso") && r.method() === "POST"),
    page.getByRole("button", { name: "Imprimir censo" }).click(),
  ]);
  const cuerpo = peticion.postDataJSON() as { pestana: string; colapsadas: string[] };
  expect(cuerpo.pestana).toBe("oficial");
  expect(cuerpo.colapsadas).toEqual(["diagnostico"]);
  const texto = textoPDF(
    await (await page.request.post("/api/censo/impreso", { data: cuerpo })).body(),
  );
  expect(texto).not.toContain("Fractura de prueba");
  const completo = textoPDF(await (await page.request.get("/api/censo/impreso")).body());
  expect(completo).toContain("Fractura de prueba");
});

test("el médico de base pide un pendiente a su nombre y lo asigna a un residente", async ({
  page,
  browser,
}) => {
  const { j, nombres, medico } = await escenario();
  await entrarPersona(page, j, medico);
  await abrirCenso(page);
  await page
    .getByRole("region", { name: "Pacientes del censo (datos de prueba)" })
    .locator("tr[data-clave]", { hasText: nombres[0] })
    .locator('td[data-columna="diagnostico"]')
    .click();
  const ficha = page.getByRole("complementary", { name: nombres[0] });
  await expect(ficha).toBeVisible();
  await ficha.getByRole("button", { name: "Agregar pendiente" }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar pendiente" });
  await expect(dialogo).toContainText("Solicitado por Dr. Uno");
  // «Para» se abre en el sitio (z1), un toque elige al residente (opcional); luego texto, «Tipo» y «Agregar» (n1).
  await dialogo.locator('[data-renglon="para"] > button').click();
  const para = dialogo.getByRole("radiogroup", { name: "Asignar a un residente" });
  await expect(para.getByRole("radio", { name: "Nadie en especial" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await para.getByRole("radio", { name: "R1 Dos" }).click();
  await agregarPendiente(dialogo, { texto: "Curación", tipo: "curacion" });
  await expect(dialogo).toBeHidden();

  // En la base: pendiente común (no del jefe) con su leyenda, y la asignación aparte.
  const bd = clienteDePruebas();
  await expect
    .poll(async () => {
      const { data } = await bd
        .from("pendiente_asignaciones")
        .select("asignada_a, retirada_en")
        .eq("servicio_id", j.servicioId);
      return data ?? [];
    })
    .toEqual([{ asignada_a: await idDe(j.servicioId, RESIDENTE_DOS), retirada_en: null }]);
  const { data: p } = await bd
    .from("pendientes")
    .select("del_jefe, datos, origen")
    .eq("servicio_id", j.servicioId)
    .eq("tipo", "curacion")
    .single();
  expect(p?.del_jefe).toBe(false);
  expect((p?.datos as { solicitado_por?: { nombre: string } }).solicitado_por?.nombre).toBe(medico);

  // Quien lo pidió ve a quién lo asignó (ficha y censo).
  await expect(ficha).toContainText("Curación · Solicitado por Dr. Uno · para R1 Dos");

  // El residente asignado lo ve «para ti»; el otro, a quién se asignó.
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const dos = await ctx.newPage();
  await entrarPersona(dos, j, RESIDENTE_DOS);
  await abrirCenso(dos);
  await expect(dos.getByRole("table")).toContainText("Curación · Para ti · lo pidió Dr. Uno");
  await ctx.close();
  await entrarPersona(page, j, j.residente);
  await abrirCenso(page);
  await expect(page.getByRole("table")).toContainText(
    "Curación · Solicitado por Dr. Uno · para R1 Dos",
  );
});

test("computadora del piso: «Mi vista» se guarda a nombre de quien la desbloqueó", async ({
  page,
}) => {
  const { j } = await escenario();
  const residenteId = await idDe(j.servicioId, j.residente);
  darPin(residenteId, "1357");
  await page.goto(`/e/${await crearEnlacePiso(j.servicioId)}`);
  await expect(page).toHaveURL(/\/desbloquear/);
  await page.getByText(j.residente, { exact: true }).click();
  await page.getByLabel("PIN", { exact: true }).fill("1357");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  await abrirCenso(page);
  await page
    .locator("label:visible")
    .filter({ hasText: /^Mi vista$/ })
    .click();
  await expect(page.getByText("Solo para ti · se guarda sola")).toBeVisible();
  // Colapsar una columna en «Mi vista»: se guarda para esta persona, como en su teléfono.
  await page.locator('thead th[data-columna="medico"] button').first().dblclick();
  const bd = clienteDePruebas();
  await expect
    .poll(async () => {
      const { data } = await bd
        .from("vistas_de_censo")
        .select("personal_id, pestana, vista")
        .eq("servicio_id", j.servicioId);
      return (data ?? []).map((v) => ({
        persona: v.personal_id,
        pestana: v.pestana,
        colapsadas: (v.vista as { colapsadas?: string[] } | null)?.colapsadas ?? null,
      }));
    })
    .toEqual([{ persona: residenteId, pestana: "mi_vista", colapsadas: ["medico"] }]);
});
