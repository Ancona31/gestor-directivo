import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  clienteDePruebas,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
} from "./apoyo/supabase";
import {
  materialSiLoPide,
  entrarComoResidente,
  irAlCensoTrasIngresar,
  nssFicticio,
  sembrarCensoIngreso,
  type ServicioCenso,
  estudioDeImagen,
} from "./apoyo/censo";

/**
 * Reingreso por afiliación (docs/decisiones/2026-12-03-reingreso-y-cuelgue-del-ingreso.md, 0440):
 * el embudo pide primero el NSS; si el paciente ya existe en el servicio, se elige y sus datos se
 * cargan solos, con la marca «Reingreso». Su tratante sale del rol (no vuelve con su médico
 * anterior) y un nombre distinto no pisa el guardado salvo «Corregir el nombre». Datos ficticios.
 * Deja las capturas de docs/capturas/m1-reingreso/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
const DIR = resolve("docs/capturas/m1-reingreso");

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();

function sinError<T>(r: { data: T | null; error: { message: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.message}`);
  return r.data as T;
}

/** Titular y beneficiaria con el mismo NSS, los dos ya egresados (Uno y Dos, por rol). */
async function familiaEgresada(s: ServicioCenso) {
  const cliente = await dispositivoDe(s.servicioId, s.residente);
  const nss = nssFicticio();
  const titular = `Paciente Prueba Titular ${s.sufijo}`;
  const beneficiaria = `Paciente Prueba Beneficiaria ${s.sufijo}`;
  for (const [nombre, agregado] of [
    [titular, "1M1970OR"],
    [beneficiaria, "2F1974OR"],
  ]) {
    const r = sinError(
      await cliente.schema("app").rpc("fn_ingresar_paciente", {
        p_clave_idempotencia: randomUUID(),
        p_nombre_completo: nombre,
        p_via_ingreso: "urgencias",
        p_nss: nss,
        p_agregado: agregado,
        p_diagnostico_cie10: "S52.5",
        p_diagnostico_texto: "Fractura de radio distal izquierdo",
        p_lado: "izquierdo",
        p_comorbilidades: [],
        p_sin_alergias_conocidas: true,
        p_anticoagulante: false,
        p_requiere_protocolo: false,
        p_ingreso_en: new Date(Date.now() - 5 * 86_400_000).toISOString(),
      } as never),
      "ingreso previo",
    ) as unknown as { estancia_id: string };
    sinError(
      await cliente.schema("app").rpc("fn_egresar_censo", {
        p_estancia: r.estancia_id,
        p_pendientes: "no_aplican", // 0593: ningún egreso deja pendientes sin decidir.
        p_tipo: "alta",
        p_medio: "propios_medios",
      } as never),
      "egreso previo",
    );
  }
  return { nss, titular, beneficiaria };
}

async function telefonoO(browser: Browser, ancho: 390 | 1280) {
  const ctx = await browser.newContext({
    viewport: ancho === 390 ? { width: 390, height: 844 } : { width: 1280, height: 900 },
    isMobile: ancho === 390,
    hasTouch: ancho === 390,
    deviceScaleFactor: ancho === 390 ? 2 : 1,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return { page: await ctx.newPage(), cerrar: () => ctx.close() };
}

async function captura(page: Page, nombre: string) {
  mkdirSync(DIR, { recursive: true });
  await page.waitForTimeout(650);
  await page.screenshot({ path: `${DIR}/${nombre}.png` });
}

/** Del diagnóstico al resumen (radio distal izquierdo; el lado sale del complemento). */
async function diagnosticoYResumen(page: Page) {
  await opcion(page, /Fractura de la epífisis inferior del radio/).click();
  await embudo(page)
    .getByLabel("Complemento diagnóstico")
    .fill("Fractura de radio distal izquierdo");
  await opcion(page, "Continuar").click();
  await estudioDeImagen(page);
  await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await materialSiLoPide(page);
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
}

/** Lo que quedó en la base: el paciente (uno solo por NSS y agregado) y su última estancia. */
async function enLaBase(s: ServicioCenso, nss: string, agregado: string) {
  const { data } = await clienteDePruebas()
    .from("pacientes")
    .select(
      "nombre_completo, estancias(ingreso_en, egreso_en, reingreso_de_id, medico_tratante_id)",
    )
    .eq("unidad_id", s.unidadId)
    .eq("nss", nss)
    .eq("agregado", agregado);
  expect(data).toHaveLength(1);
  const p = data![0] as unknown as {
    nombre_completo: string;
    estancias: {
      ingreso_en: string;
      egreso_en: string | null;
      reingreso_de_id: string | null;
      medico_tratante_id: string | null;
    }[];
  };
  const activa = p.estancias.find((e) => e.egreso_en === null);
  return { nombre: p.nombre_completo, estancias: p.estancias.length, activa };
}

for (const ancho of [390, 1280] as const) {
  test(`${ancho} · NSS primero: elige a la titular, se carga sola, «Reingreso», por rol y sin pisar su nombre`, async ({
    browser,
  }) => {
    const { page, cerrar } = await telefonoO(browser, ancho);
    try {
      const s = await sembrarCensoIngreso();
      const f = await familiaEgresada(s);
      await entrarComoResidente(page, s);
      await page.goto("/censo/ingresar?via=urgencias");
      // 1. Lo primero: el NSS (con la foto de la cartilla a la mano).
      await expect(pregunta(page)).toHaveText("Número de seguridad social");
      await expect(opcion(page, /Tomar foto de la cartilla/)).toBeVisible();
      await expect(embudo(page).getByRole("button", { name: /Escribir a mano/ })).toHaveCount(0);
      await captura(page, `01-nss-vacio-${ancho}`);
      // 2. El NSS de la familia: los dos, con su agregado; ninguno se elige solo.
      await embudo(page).getByLabel("NSS").fill(f.nss);
      const titular = opcion(page, new RegExp(f.titular));
      await expect(titular).toBeVisible();
      await expect(titular).toContainText("1M1970OR");
      await expect(titular).toContainText("Reingreso");
      await expect(opcion(page, new RegExp(f.beneficiaria))).toContainText("2F1974OR");
      await expect(opcion(page, /Es otro paciente con este número/)).toBeVisible();
      await expect(actual(page).getByRole("button", { name: "Continuar" })).toHaveCount(0);
      await captura(page, `02-nss-conocido-${ancho}`);
      // 3. Un toque: sus datos se cargan y no se pregunta agregado ni nombre.
      await titular.click();
      await expect(pregunta(page)).toHaveText("¿Cuál es el diagnóstico?");
      await diagnosticoYResumen(page);
      const ficha = actual(page).getByRole("heading", { level: 3 });
      await expect(ficha).toContainText(f.titular);
      await expect(ficha).toContainText("Reingreso");
      await expect(actual(page).locator("#s-nombre")).toContainText(/Reingreso · egresó el/);
      await expect(actual(page).locator("#s-agregado")).toContainText("1M1970OR");
      // El tratante, por rol: al tercero (Uno y Dos ya los tomaron), no a su médico anterior.
      await expect(actual(page).locator("#s-med")).toContainText(s.medicos[2].nombre);
      await expect(actual(page).locator("#s-med")).toContainText("Por rol");
      await expect(page.getByText(/Vuelve con|médico anterior|el rol no avanza/)).toHaveCount(0);
      await captura(page, `03-resumen-${ancho}`);
      // Tocar el nombre no lo cambia: «Dejar el nombre guardado».
      await actual(page).locator("#s-nombre").click();
      await expect(pregunta(page)).toHaveText("Corregir el nombre");
      await expect(
        actual(page).getByRole("button", { name: "Guardar el nombre corregido" }),
      ).toBeDisabled();
      await opcion(page, /Dejar el nombre guardado/).click();
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
      await opcion(page, "Ingresar al censo").click();
      await irAlCensoTrasIngresar(page);
      const b = await enLaBase(s, f.nss, "1M1970OR");
      expect(b.nombre).toBe(f.titular);
      expect(b.estancias).toBe(2);
      expect(b.activa?.reingreso_de_id).toBeTruthy();
      expect(b.activa?.medico_tratante_id).toBe(s.medicos[2].id);
    } finally {
      await cerrar();
    }
  });
}

test("«Es otro paciente» y su agregado ya existe: se reconoce solo; el nombre se corrige solo a propósito", async ({
  browser,
}) => {
  const { page, cerrar } = await telefonoO(browser, 390);
  try {
    const s = await sembrarCensoIngreso();
    const f = await familiaEgresada(s);
    await entrarComoResidente(page, s);
    await page.goto("/censo/ingresar?via=urgencias");
    await embudo(page).getByLabel("NSS").fill(f.nss);
    await opcion(page, /Es otro paciente con este número/).click();
    await expect(pregunta(page)).toHaveText("Agregado");
    await embudo(page).getByLabel("Agregado").fill("2F1974OR");
    // Es la beneficiaria: se avisa y no se le pregunta el nombre.
    await expect(actual(page).locator("[data-conocido]")).toContainText(f.beneficiaria);
    await opcion(page, "Continuar").click();
    await expect(pregunta(page)).toHaveText("¿Cuál es el diagnóstico?");
    await diagnosticoYResumen(page);
    // Corregir a propósito: el nombre guardado se cambia y se dice.
    const corregido = `Paciente Prueba Beneficiaria Corregida ${s.sufijo}`;
    await actual(page).locator("#s-nombre").click();
    await expect(pregunta(page)).toHaveText("Corregir el nombre");
    await embudo(page).getByLabel("Nombre completo").fill(corregido);
    await opcion(page, "Guardar el nombre corregido").click();
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await expect(actual(page).locator("#s-nombre")).toContainText(corregido);
    await expect(actual(page).locator("#s-nombre")).toContainText(
      `Corregido · guardado: ${f.beneficiaria}`,
    );
    await opcion(page, "Ingresar al censo").click();
    await irAlCensoTrasIngresar(page);
    const b = await enLaBase(s, f.nss, "2F1974OR");
    expect(b.nombre).toBe(corregido);
    expect(b.activa?.reingreso_de_id).toBeTruthy();
    // La titular no se tocó.
    expect((await enLaBase(s, f.nss, "1M1970OR")).nombre).toBe(f.titular);
  } finally {
    await cerrar();
  }
});
