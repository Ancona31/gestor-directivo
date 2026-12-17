import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { capturarPdfs, simularImpresora, textoDePdf } from "./apoyo/impresion";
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

/**
 * Reporte del piso (v5; 0596; docs/especificacion/origen/reporte-del-piso.md): el jefe lo imprime
 * desde el bloque «Piso» del tablero; sale UNA hoja carta vertical con las MISMAS cifras que la
 * pantalla (carga real, camas propias, graves, pacientes a cargo), con camas y sin nombres. El
 * residente no ve el botón y, si pide el PDF por la URL, la base lo rechaza (403). Datos
 * ficticios. Con CAPTURAS_V5=1 deja las capturas y el PDF en docs/capturas/v5-reporte-del-piso/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const ESCRITORIO = { width: 1280, height: 900 };
const CAPTURAS = resolve("docs/capturas/v5-reporte-del-piso");
const RUTA = "/api/reporte-del-piso/impreso";

const nss = () => `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};

interface Piso {
  j: Jefatura;
  sufijo: string;
}

/**
 * Servicio con dos camas en el catálogo (201 y 202) y tres pacientes: dos en ellas y uno en una
 * cama de otro servicio (301). El de la 202, grave. Carga real 3 de 2 = 150 %.
 */
async function piso(): Promise<Piso> {
  const sufijo = Math.random().toString(16).slice(2, 8);
  const j = await sembrarJefatura();
  psql(`insert into public.camas (unidad_id, servicio_id, identificador, orden)
        select s.unidad_id, s.id, c, n from public.servicios s,
               unnest(array['201', '202']) with ordinality as x(c, n)
         where s.id = '${uuid(j.servicioId)}'`);
  const d = await dispositivoDe(j.servicioId, j.residente);
  const estancias: Record<string, string> = {};
  for (const [i, cama] of ["201", "202", "301"].entries()) {
    const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `Paciente Prueba ${["Uno", "Dos", "Tres"][i]} ${sufijo}`,
      p_via_ingreso: "urgencias",
      p_nss: nss(),
      p_agregado: "1M1960OR",
      p_diagnostico_cie10: "S52.5",
      p_diagnostico_texto: "Fractura de prueba",
      p_lado: "izquierdo",
      p_cama: cama,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_requiere_protocolo: false,
    } as never);
    if (error) throw new Error(`ingreso: ${error.message}`);
    estancias[cama] = (data as { estancia_id: string }).estancia_id;
  }
  const { error } = await d.schema("app").rpc("fn_marcar_grave", {
    p_estancia: estancias["202"],
    p_grave: true,
    p_motivo: "Prueba",
  } as never);
  if (error) throw new Error(`grave: ${error.message}`);
  return { j, sufijo };
}

async function entrarJefe(browser: Browser, p: Piso): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: ESCRITORIO,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(p.j.correo);
  await page.getByLabel("Contraseña").fill(p.j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return page;
}

async function foto(page: Page, nombre: string) {
  if (!process.env.CAPTURAS_V5) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.jpg`, type: "jpeg", quality: 80 });
}

async function hojasDePdf(pdf: Buffer): Promise<{ hojas: number; ancho: number; alto: number }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const tarea = pdfjs.getDocument({ data: new Uint8Array(pdf), useSystemFonts: true });
  const doc = await tarea.promise;
  const [, , ancho, alto] = (await doc.getPage(1)).view;
  const hojas = doc.numPages;
  await tarea.destroy();
  return { hojas, ancho, alto };
}

/** El texto de una cifra del tablero, sin espacios de más. */
async function cifraDelTablero(page: Page, clave: string): Promise<string> {
  const t = await page.locator(`[data-bloque="piso"] [data-cifra="${clave}"]`).first().innerText();
  return t.replace(/\s+/g, " ").trim();
}

test("el jefe imprime el reporte del piso: una hoja carta, las cifras del tablero, sin nombres", async ({
  browser,
}) => {
  const p = await piso();
  const page = await entrarJefe(browser, p);
  const bloque = page.locator('[data-bloque="piso"]');
  await expect(bloque).toBeVisible({ timeout: 20_000 });

  // Lo que dice la pantalla.
  await expect(bloque.getByText("3 pacientes a cargo · 2 camas censables")).toBeVisible();
  // Tablero del servicio (17 dic): Piso da carga real, graves, esperan cama y salen hoy.
  expect(await cifraDelTablero(page, "carga-real")).toMatch(/^Carga real 150 ?%/);
  expect(await cifraDelTablero(page, "graves")).toMatch(/Graves 1 cama 202/);
  await foto(page, "tablero");

  // Un toque: la vista previa y «Imprimir» (el diálogo de impresión, simulado).
  await page.evaluate(simularImpresora);
  const { servidos, soltar } = await capturarPdfs(page, `**${RUTA}`);
  try {
    await bloque.locator("[data-imprimir-reporte-piso]").click();
    const hoja = page.getByRole("dialog", { name: "Reporte del piso" });
    await expect(hoja).toBeVisible();
    await expect(hoja.locator("[data-vista-previa-reporte]")).not.toHaveAttribute(
      "aria-busy",
      "true",
      { timeout: 45_000 },
    );
    await expect.poll(() => servidos.length, { timeout: 45_000 }).toBeGreaterThan(0);
    // La vista previa dibuja UNA hoja.
    await expect(hoja.locator("[data-hoja-previa]")).toHaveCount(1, { timeout: 45_000 });
    await foto(page, "vista-previa");
    const boton = hoja.locator("[data-imprimir-reporte-modal]");
    await expect(boton).toBeEnabled({ timeout: 20_000 });
    await boton.click();
    await expect
      .poll(
        () =>
          page.evaluate(
            () => (window as unknown as { __impresion: { llamadas: number } }).__impresion.llamadas,
          ),
        { timeout: 45_000 },
      )
      .toBe(1);
    // Una sola hoja al papel.
    expect(
      await page.evaluate(
        () => (window as unknown as { __impresion: { hojas: number[] } }).__impresion.hojas,
      ),
    ).toEqual([1]);
  } finally {
    await soltar();
  }

  // El PDF: una hoja carta vertical con las mismas cifras.
  const pdf = servidos[0].pdf;
  expect(await hojasDePdf(pdf)).toEqual({ hojas: 1, ancho: 612, alto: 792 });
  const texto = await textoDePdf(pdf);
  const plano = texto.replace(/\s+/g, "");
  expect(plano).toContain("REPORTEDELPISO");
  expect(texto).toMatch(/PACIENTES A CARGO|P\s*A\s*C\s*I\s*E\s*N\s*T\s*E\s*S/);
  expect(texto).toContain("3 pacientes / 2 camas"); // detalle de la carga real
  expect(texto).toMatch(/150 %/); // carga real, igual que el tablero
  expect(texto).toMatch(/50 %/); // sobreocupación
  expect(texto).toContain("de 2 camas · 100 % ocupadas"); // camas propias 2/2
  expect(texto).toContain("cama 202"); // graves: 1, con su cama
  expect(texto).toContain("Información directiva");
  // Decisiones del 6 dic (0602): envío a otra unidad, voluntarias aparte, estancia promedio y las
  // series (pendientes que se repiten).
  expect(texto).toContain("Esperan envío a otra unidad");
  expect(texto).not.toMatch(/[Ee]speran traslado/);
  expect(texto).toContain("Voluntarias de ayer");
  expect(texto).toMatch(/promedio: (\d+(\.\d)? días \(\d+ internados?\)|sin internados)/);
  expect(plano).toContain("PENDIENTESQUESEREPITEN");
  expect(texto).toContain(p.j.jefe); // la firma
  expect(texto).not.toContain("Paciente Prueba"); // sin nombres
  for (const m of p.j.medicos) expect(texto).not.toContain(m);
  expect(texto).not.toContain(p.j.residente);
  if (process.env.CAPTURAS_V5) {
    mkdirSync(CAPTURAS, { recursive: true });
    writeFileSync(`${CAPTURAS}/reporte-del-piso-e2e.pdf`, pdf);
  }
  await page.context().close();
});

test("el residente no ve el botón y la base le niega el PDF por la URL", async ({ browser }) => {
  const p = await piso();
  const ctx = await browser.newContext({
    viewport: ESCRITORIO,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(p.j.servicioId, p.j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.goto("/jefatura");
  await page.waitForLoadState("load");
  await expect(page.locator("[data-imprimir-reporte-piso]")).toHaveCount(0);
  const r = await page.request.get(RUTA);
  expect(r.status()).toBe(403);
  expect(r.headers()["content-type"] ?? "").not.toContain("application/pdf");
  await ctx.close();
});
