import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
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

// Ronda de correcciones del censo (2 dic): pestañas «Oficial» y «Mi vista», filtros por columna
// con el aviso «Viendo N de M pacientes · Quitar filtros», colapsar una columna con doble clic,
// «Tarea» apagada de fábrica e imprimir lo que está en pantalla. Datos ficticios; sin depender de
// la hora del día.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });
test.use({
  viewport: { width: 1440, height: 900 },
  extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  serviceWorkers: "block",
  actionTimeout: 15_000,
});

const nss = () => `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

async function escenario(): Promise<{ j: Jefatura; nombres: string[] }> {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const nombres: string[] = [];
  const dx = [
    "Fractura de cadera derecha",
    "Fractura de tibia izquierda",
    "Fractura expuesta de radio y cúbito izquierdos con lesión de tejidos blandos y contaminación",
  ];
  for (const [i, texto] of dx.entries()) {
    const nombre = `Paciente Prueba Vistas ${i + 1} ${j.servicioId.slice(0, 6)}`;
    const { error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_diagnostico_cie10: "T14.2",
      p_clave_idempotencia: crypto.randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nss(),
      p_agregado: "1M1950OR",
      p_diagnostico_texto: texto,
      p_cama: `V-${i + 1}`,
    });
    if (error) throw new Error(`ingreso: ${error.message}`);
    nombres.push(nombre);
  }
  return { j, nombres };
}

async function entrarPersona(page: Page, j: Jefatura, nombre: string) {
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.waitForLoadState("load");
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

async function abrirCenso(page: Page) {
  await page.goto("/censo");
  await expect(page.getByRole("table")).toBeVisible();
  await esperarHidratacion(page.getByRole("button", { name: "Columnas", exact: true }));
}

const filas = (page: Page) => page.getByRole("table").locator("tbody tr[data-clave]");
const aviso = (page: Page) => page.locator("[data-aviso-filtro]:visible");

/** Las pestañas son radios nativos dentro de su etiqueta: se toca la etiqueta visible. */
function pestana(page: Page, nombre: "Oficial" | "Mi vista") {
  return page
    .locator("label:visible")
    .filter({ hasText: new RegExp(`^${nombre}$`) })
    .click();
}

function textoPDF(pdf: Buffer): string {
  const dir = mkdtempSync(join(tmpdir(), "censo-vistas-"));
  try {
    const archivo = join(dir, "censo.pdf");
    writeFileSync(archivo, pdf);
    return execFileSync("pdftotext", ["-layout", archivo, "-"], { encoding: "utf8" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function configDelServicio(j: Jefatura): string {
  return psql(`select banderas::text || '#' || version from public.configuracion_servicio
                where servicio_id = '${j.servicioId}'`);
}

test("Oficial de solo lectura; «Mi vista» filtra con aviso, se guarda por persona y se quita", async ({
  page,
}) => {
  const { j, nombres } = await escenario();
  const config = configDelServicio(j);
  await entrarPersona(page, j, j.residente);
  await abrirCenso(page);

  // Oficial (de fábrica): sin arrastre ni filtros por columna para un residente.
  await expect(page.getByRole("radio", { name: "Oficial" }).first()).toBeChecked();
  await expect(page.locator("thead th[data-movible]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Filtrar y ordenar/ })).toHaveCount(0);
  await expect(filas(page)).toHaveCount(3);
  await expect(aviso(page)).toHaveCount(0);

  // Mi vista: filtro «Nombre contiene … 2».
  await pestana(page, "Mi vista");
  await page.getByRole("button", { name: /^Filtrar y ordenar Nombre/ }).click();
  await page.getByPlaceholder("Contiene…").fill("Vistas 2");
  await page.keyboard.press("Escape");
  await expect(filas(page)).toHaveCount(1);
  await expect(aviso(page)).toContainText("Viendo 1 de 3 pacientes");
  await expect(aviso(page).getByRole("button", { name: "Quitar filtros" })).toBeVisible();

  // Se guarda por persona: al volver, abre en «Mi vista» con el filtro y el aviso.
  await expect
    .poll(() =>
      psql(`select v.pestana || '|' || coalesce(v.vista #>> '{filtros,nombre,texto}', '')
              from public.vistas_de_censo v join public.personal p on p.id = v.personal_id
             where p.nombre_completo = '${j.residente}'`),
    )
    .toBe("mi_vista|Vistas 2");
  await abrirCenso(page);
  await expect(page.getByRole("radio", { name: "Mi vista" }).first()).toBeChecked();
  await expect(filas(page)).toHaveCount(1);
  await expect(aviso(page)).toContainText("Viendo 1 de 3 pacientes");

  // En la oficial no hay filtros guardados: el piso completo.
  await pestana(page, "Oficial");
  await expect(filas(page)).toHaveCount(3);
  await expect(aviso(page)).toHaveCount(0);

  // Quitar filtros en «Mi vista».
  await pestana(page, "Mi vista");
  await aviso(page).getByRole("button", { name: "Quitar filtros" }).click();
  await expect(filas(page)).toHaveCount(3);
  await expect(aviso(page)).toHaveCount(0);
  for (const n of nombres) await expect(page.getByRole("table")).toContainText(n);

  // La vista personal no tocó la configuración del servicio (la oficial).
  expect(configDelServicio(j)).toBe(config);
});

test("colapsar una columna con doble clic; en «Mi vista» se recuerda", async ({ page }) => {
  const { j } = await escenario();
  await entrarPersona(page, j, j.residente);
  await abrirCenso(page);
  await pestana(page, "Mi vista");
  const dx = page.locator('thead th[data-columna="diagnostico"]');
  await expect(dx).not.toHaveAttribute("data-colapsada");
  await dx.getByRole("button").first().dblclick();
  await expect(dx).toHaveAttribute("data-colapsada", "true");
  expect((await dx.boundingBox())!.width).toBeLessThan(40);
  await expect(page.locator('tbody td[data-columna="diagnostico"][data-colapsada]')).toHaveCount(3);

  await expect
    .poll(() =>
      psql(`select coalesce(v.vista -> 'colapsadas', '[]')::text
              from public.vistas_de_censo v join public.personal p on p.id = v.personal_id
             where p.nombre_completo = '${j.residente}'`),
    )
    .toBe('["diagnostico"]');
  await abrirCenso(page);
  await expect(page.locator('thead th[data-columna="diagnostico"]')).toHaveAttribute(
    "data-colapsada",
    "true",
  );
  // Otro doble clic la expande.
  await page.locator('thead th[data-columna="diagnostico"] button').dblclick();
  await expect(page.locator('thead th[data-columna="diagnostico"]')).not.toHaveAttribute(
    "data-colapsada",
  );
  // El diagnóstico largo sale completo (sin «…»).
  await expect(page.getByRole("table")).toContainText("lesión de tejidos blandos y contaminación");
});

test("imprimir = lo que está en pantalla: con filtro, la leyenda «Viendo N de M»", async ({
  page,
}) => {
  const { j } = await escenario();
  await entrarPersona(page, j, j.residente);
  await abrirCenso(page);
  await pestana(page, "Mi vista");
  await page.getByRole("button", { name: /^Filtrar y ordenar Nombre/ }).click();
  await page.getByPlaceholder("Contiene…").fill("Vistas 3");
  await page.keyboard.press("Escape");
  await expect(aviso(page)).toContainText("Viendo 1 de 3 pacientes");

  // El botón «Imprimir» manda la pestaña y sus filtros (POST) para la vista previa del modal.
  const [peticion] = await Promise.all([
    page.waitForRequest((r) => r.url().endsWith("/api/censo/impreso") && r.method() === "POST"),
    page.getByRole("button", { name: "Imprimir censo" }).click(),
  ]);
  const cuerpo = peticion.postDataJSON() as { pestana: string; vista: { filtros: object } };
  expect(cuerpo.pestana).toBe("mi_vista");
  expect(cuerpo.vista.filtros).toEqual({ nombre: { tipo: "texto", texto: "Vistas 3" } });
  const r = await page.request.post("/api/censo/impreso", { data: cuerpo });
  expect(r.ok()).toBe(true);
  const texto = textoPDF(await r.body());
  expect(texto).toContain("Viendo 1 de 3 pacientes");
  expect(texto).toContain("Nombre contiene «Vistas 3»");
  expect(texto).toContain("Mi vista");
  expect(texto).toContain("Paciente Prueba Vistas 3");
  expect(texto).not.toContain("Paciente Prueba Vistas 1");

  // La oficial sin filtros se imprime como siempre (GET), sin leyenda.
  const oficial = await page.request.get("/api/censo/impreso");
  const textoOficial = textoPDF(await oficial.body());
  expect(textoOficial).not.toContain("Viendo");
  expect(textoOficial).toContain("Paciente Prueba Vistas 1");
});

test("Filas «Como en pantalla»: «Mi vista» por cama sale en el orden de la tabla; «Por grupos», con sus grupos", async ({
  page,
}) => {
  const { j, nombres } = await escenario();
  await entrarPersona(page, j, j.residente);
  await abrirCenso(page);
  await pestana(page, "Mi vista");
  // Ordenar «Mi vista» por Cama, de la Z a la A (V-3, V-2, V-1).
  await page.getByRole("button", { name: /^Filtrar y ordenar Cama/ }).click();
  await page.getByRole("button", { name: "Z → A" }).click();
  await page.keyboard.press("Escape");
  const enTabla = async () =>
    (await filas(page).allInnerTexts()).map((t) => nombres.find((n) => t.includes(n))!);
  await expect.poll(enTabla).toEqual([...nombres].reverse());
  const ordenTabla = await enTabla();

  // El modal abre en «Como en pantalla» en «Mi vista» y lo pide así.
  const [peticion] = await Promise.all([
    page.waitForRequest((r) => r.url().endsWith("/api/censo/impreso") && r.method() === "POST"),
    page.getByRole("button", { name: "Imprimir censo" }).click(),
  ]);
  const cuerpo = peticion.postDataJSON() as { opciones: { filas: string } };
  expect(cuerpo.opciones.filas).toBe("pantalla");
  const modal = page.getByRole("dialog", { name: "Imprimir censo" });
  await expect(
    modal
      .getByRole("radiogroup", { name: "Filas" })
      .getByRole("radio", { name: "Como en pantalla" }),
  ).toBeChecked();
  await expect(modal.locator("[data-ayuda-filas]")).toContainText("mismo orden que tu censo");
  const pdf = textoPDF(
    await (await page.request.post("/api/censo/impreso", { data: cuerpo })).body(),
  );
  // El nombre parte renglón en su celda: «Vistas N» basta para ubicar cada fila.
  const enPDF = ordenTabla.map((n) =>
    pdf.search(new RegExp(`Vistas ${/Vistas (\d)/.exec(n)![1]}\\b`)),
  );
  expect(enPDF.every((i) => i >= 0)).toBe(true);
  expect([...enPDF].sort((a, b) => a - b)).toEqual(enPDF);
  expect(pdf).toContain("Por cama (descendente) · 3");
  expect(pdf).not.toMatch(/En piso ·|Graves ·/);

  // «Por grupos»: los grupos de siempre; la elección se recuerda para «Mi vista».
  const [otra] = await Promise.all([
    page.waitForRequest((r) => r.url().endsWith("/api/censo/impreso") && r.method() === "POST"),
    modal
      .getByRole("radiogroup", { name: "Filas" })
      .getByRole("radio", { name: "Por grupos" })
      .check({ force: true }),
  ]);
  const cuerpoGrupos = otra.postDataJSON() as { opciones: { filas: string } };
  expect(cuerpoGrupos.opciones.filas).toBe("grupos");
  const grupos = textoPDF(
    await (await page.request.post("/api/censo/impreso", { data: cuerpoGrupos })).body(),
  );
  expect(grupos).toContain("En piso · 3");
  await expect
    .poll(() =>
      psql(`select v.impreso_filas ->> 'mi_vista'
              from public.vistas_de_censo v join public.personal p on p.id = v.personal_id
             where p.nombre_completo = '${j.residente}'`),
    )
    .toBe("grupos");
});

test("«Tarea» del jefe: apagada de fábrica, se prende desde «Columnas»", async ({ page }) => {
  const { j } = await escenario();
  await entrarJefe(page, j);
  await abrirCenso(page);
  await expect(page.locator('thead th[data-columna="tarea"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Columnas", exact: true }).click();
  await page.getByRole("checkbox", { name: "Mostrar Tarea" }).check();
  await page.keyboard.press("Escape");
  await expect(page.locator('thead th[data-columna="tarea"]')).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Agregar pendiente a / })).toHaveCount(3);
  // El jefe sigue ordenando la oficial (encabezados movibles); su «Tarea» es solo suya.
  await expect(page.locator("thead th[data-movible]").first()).toBeVisible();
  await expect
    .poll(() =>
      psql(`select coalesce(v.vista ->> 'tareaOficial', '')
              from public.vistas_de_censo v join public.personal p on p.id = v.personal_id
             where p.nombre_completo = '${j.jefe}'`),
    )
    .toBe("true");
});
