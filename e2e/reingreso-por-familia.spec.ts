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
 * El NSS es por familia (docs/decisiones/2026-12-03-flujo-valoraciones-y-reingreso.md,
 * «Reingreso»; 0445). Tras «Es otro paciente con este número», el paso del agregado muestra
 * quiénes ya tienen ese número; un agregado casi igual al de alguien guardado pregunta «¿Es la
 * misma persona?» (sí → su registro; no → paciente nuevo). Si es la misma persona y su agregado
 * cambió (régimen), se actualiza a propósito desde el resumen. Datos ficticios. Deja las capturas
 * de docs/capturas/m2-reingreso-familia/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
const DIR = resolve("docs/capturas/m2-reingreso-familia");

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();

function sinError<T>(r: { data: T | null; error: { message: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.message}`);
  return r.data as T;
}

/** Titular y beneficiaria con el mismo NSS, los dos ya egresados. */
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

/** Los pacientes de la unidad con ese NSS: agregado → nombre y número de estancias. */
async function familiaEnLaBase(s: ServicioCenso, nss: string) {
  const { data } = await clienteDePruebas()
    .from("pacientes")
    .select("id, nombre_completo, agregado, estancias(reingreso_de_id, egreso_en)")
    .eq("unidad_id", s.unidadId)
    .eq("nss", nss);
  return new Map(
    (
      (data ?? []) as unknown as {
        id: string;
        nombre_completo: string;
        agregado: string;
        estancias: { reingreso_de_id: string | null; egreso_en: string | null }[];
      }[]
    ).map((p) => [p.agregado, p]),
  );
}

/** Tras «Es otro paciente con este número»: el agregado, con la familia a la vista. */
async function otroPaciente(page: Page, f: { nss: string; titular: string; beneficiaria: string }) {
  await embudo(page).getByLabel("NSS").fill(f.nss);
  await opcion(page, /Es otro paciente con este número/).click();
  await expect(pregunta(page)).toHaveText("Agregado");
  const familia = actual(page).locator("[data-familia]");
  await expect(actual(page).getByText("Ya hay 2 pacientes con este número")).toBeVisible();
  await expect(familia.locator('[data-familiar="1M1970OR"]')).toContainText(f.titular);
  await expect(familia.locator('[data-familiar="2F1974OR"]')).toContainText(f.beneficiaria);
}

for (const ancho of [390, 1280] as const) {
  test(`${ancho} · agregado casi igual: «Sí, es la misma persona» y su agregado se actualiza a propósito`, async ({
    browser,
  }) => {
    const { page, cerrar } = await telefonoO(browser, ancho);
    try {
      const s = await sembrarCensoIngreso();
      const f = await familiaEgresada(s);
      await entrarComoResidente(page, s);
      await page.goto("/censo/ingresar?via=urgencias");
      await otroPaciente(page, f);
      await captura(page, `01-familia-${ancho}`);
      // Se pensionó: OR → PE. Casi igual al de la titular: pregunta en lugar de «Continuar».
      await embudo(page).getByLabel("Agregado").fill("1M1970PE");
      await expect(actual(page).getByText("¿Es la misma persona?")).toBeVisible();
      await expect(actual(page).getByRole("button", { name: "Continuar" })).toHaveCount(0);
      await expect(opcion(page, /No, es otra persona/)).toBeVisible();
      const misma = opcion(page, new RegExp(`Sí, es ${f.titular}`));
      await expect(misma).toContainText("Guardado con 1M1970OR");
      await captura(page, `02-misma-persona-${ancho}`);
      // Sí: su registro guardado; no se pregunta el nombre.
      await misma.click();
      await expect(pregunta(page)).toHaveText("¿Cuál es el diagnóstico?");
      await diagnosticoYResumen(page);
      await expect(actual(page).locator("#s-nombre")).toContainText(f.titular);
      await expect(actual(page).locator("#s-nombre")).toContainText(/Reingreso · egresó el/);
      // Lo escrito no cambió nada todavía: sigue el agregado guardado.
      await expect(actual(page).locator("#s-agregado")).toContainText("1M1970OR");
      // A propósito: «Actualizar el agregado», con lo escrito ya propuesto.
      await actual(page).locator("#s-agregado").click();
      await expect(pregunta(page)).toHaveText("Actualizar el agregado");
      const campo = embudo(page).getByLabel("Agregado nuevo");
      await expect(campo).toHaveValue("1M1970PE");
      const guardar = actual(page).getByRole("button", { name: "Guardar el agregado nuevo" });
      // Nunca el de otro familiar.
      await campo.fill("2F1974OR");
      await expect(guardar).toBeDisabled();
      await expect(actual(page).getByText(/es de .*Beneficiaria.*otra persona/)).toBeVisible();
      await campo.fill("1M1970PE");
      await expect(guardar).toBeEnabled();
      await captura(page, `03-actualizar-agregado-${ancho}`);
      await guardar.click();
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
      await expect(actual(page).locator("#s-agregado")).toContainText("1M1970PE");
      await expect(actual(page).locator("#s-agregado")).toContainText(
        "Actualizado · guardado: 1M1970OR",
      );
      // La ficha de arriba también lo dice.
      await expect(actual(page).getByText(`NSS ${f.nss} · 1M1970PE`)).toBeVisible();
      await actual(page).locator("#s-agregado").scrollIntoViewIfNeeded();
      await captura(page, `04-resumen-${ancho}`);
      await opcion(page, "Ingresar al censo").click();
      await irAlCensoTrasIngresar(page);
      // La misma persona, con el agregado nuevo y su reingreso; nadie más.
      const b = await familiaEnLaBase(s, f.nss);
      expect([...b.keys()].sort()).toEqual(["1M1970PE", "2F1974OR"]);
      const t = b.get("1M1970PE")!;
      expect(t.nombre_completo).toBe(f.titular);
      expect(t.estancias).toHaveLength(2);
      expect(t.estancias.find((e) => e.egreso_en === null)?.reingreso_de_id).toBeTruthy();
      // Quién y cuándo.
      const { data: registro } = await clienteDePruebas()
        .from("pacientes_agregados_cambiados")
        .select(
          "agregado_anterior, agregado_nuevo, cambiado_en, servicio_id, quien:personal(nombre_completo)",
        )
        .eq("paciente_id", t.id);
      expect(registro).toHaveLength(1);
      expect(registro![0]).toMatchObject({
        agregado_anterior: "1M1970OR",
        agregado_nuevo: "1M1970PE",
        quien: { nombre_completo: s.residente },
        servicio_id: s.servicioId,
      });
      expect(registro![0].cambiado_en).toBeTruthy();
    } finally {
      await cerrar();
    }
  });
}

test("familiar nuevo de verdad: sin toques de más; casi igual pero «No, es otra persona» lo crea", async ({
  browser,
}) => {
  const { page, cerrar } = await telefonoO(browser, 390);
  try {
    const s = await sembrarCensoIngreso();
    const f = await familiaEgresada(s);
    await entrarComoResidente(page, s);
    await page.goto("/censo/ingresar?via=urgencias");
    await otroPaciente(page, f);
    // Un hijo de 2001: nada parecido. «Continuar» como siempre, sin pregunta.
    await embudo(page).getByLabel("Agregado").fill("3M2001OR");
    await expect(actual(page).getByRole("button", { name: "Continuar" })).toBeEnabled();
    await expect(actual(page).getByText("¿Es la misma persona?")).toHaveCount(0);
    // Mismo sexo y año que el titular (solo cambia el primer número): podría ser él. Pregunta.
    await embudo(page).getByLabel("Agregado").fill("3M1970OR");
    await expect(actual(page).getByText("¿Es la misma persona?")).toBeVisible();
    await expect(actual(page).getByRole("button", { name: "Continuar" })).toHaveCount(0);
    // «No, es otra persona» ocupa el lugar de «Continuar»: el mismo número de toques.
    await opcion(page, /No, es otra persona/).click();
    await expect(pregunta(page)).toHaveText("¿Cómo se llama?");
    const nuevo = `Paciente Prueba Hijo ${s.sufijo}`;
    await embudo(page).getByLabel("Nombre completo").fill(nuevo);
    await opcion(page, "Continuar").click();
    await expect(pregunta(page)).toHaveText("¿Cuál es el diagnóstico?");
    await diagnosticoYResumen(page);
    await expect(actual(page).locator("#s-agregado")).toContainText("3M1970OR");
    await opcion(page, "Ingresar al censo").click();
    await irAlCensoTrasIngresar(page);
    const b = await familiaEnLaBase(s, f.nss);
    expect([...b.keys()].sort()).toEqual(["1M1970OR", "2F1974OR", "3M1970OR"]);
    expect(b.get("3M1970OR")?.nombre_completo).toBe(nuevo);
    expect(b.get("3M1970OR")?.estancias[0].reingreso_de_id).toBeNull();
    // La titular no se tocó.
    expect(b.get("1M1970OR")?.nombre_completo).toBe(f.titular);
    expect(b.get("1M1970OR")?.estancias).toHaveLength(1);
  } finally {
    await cerrar();
  }
});

test("el agregado no se pudo cambiar: lo dice en el resumen y lo escrito sigue ahí", async ({
  browser,
}) => {
  const { page, cerrar } = await telefonoO(browser, 390);
  try {
    const s = await sembrarCensoIngreso();
    const f = await familiaEgresada(s);
    // Otro servicio del mismo hospital ya tiene ese agregado con ese NSS.
    const otroServicio = randomUUID();
    sinError(
      await clienteDePruebas()
        .from("servicios")
        .insert({
          id: otroServicio,
          unidad_id: s.unidadId,
          nombre: `Otro servicio E2E ${s.sufijo}`,
          clave: "otro",
        }),
      "otro servicio",
    );
    sinError(
      await clienteDePruebas()
        .from("pacientes")
        .insert({
          unidad_id: s.unidadId,
          servicio_id: otroServicio,
          nombre_completo: `Paciente Prueba Ajeno ${s.sufijo}`,
          nss: f.nss,
          agregado: "1M1970PE",
        }),
      "paciente del otro servicio",
    );
    await entrarComoResidente(page, s);
    await page.goto("/censo/ingresar?via=urgencias");
    await otroPaciente(page, f);
    await embudo(page).getByLabel("Agregado").fill("1M1970PE");
    await opcion(page, new RegExp(`Sí, es ${f.titular}`)).click();
    await expect(pregunta(page)).toHaveText("¿Cuál es el diagnóstico?");
    await diagnosticoYResumen(page);
    await actual(page).locator("#s-agregado").click();
    await actual(page).getByRole("button", { name: "Guardar el agregado nuevo" }).click();
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await opcion(page, "Ingresar al censo").click();
    await expect(
      actual(page).getByText(
        "No se pudo cambiar el agregado. Revisa el NSS y el agregado en su credencial.",
      ),
    ).toBeVisible();
    // Sigue en el resumen, con todo lo capturado, y no ingresó a nadie.
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await expect(actual(page).locator("#s-nombre")).toContainText(f.titular);
    await expect(actual(page).locator("#s-agregado")).toContainText("1M1970PE");
    await expect(
      actual(page).getByText("Fractura de radio distal izquierdo").first(),
    ).toBeVisible();
    const antes = await familiaEnLaBase(s, f.nss);
    expect(antes.get("1M1970OR")?.estancias).toHaveLength(1);
    // Corregido, el mismo ingreso entra.
    await actual(page).locator("#s-agregado").click();
    await embudo(page).getByLabel("Agregado nuevo").fill("1M1970ES");
    await actual(page).getByRole("button", { name: "Guardar el agregado nuevo" }).click();
    await opcion(page, "Ingresar al censo").click();
    await irAlCensoTrasIngresar(page);
    const b = await familiaEnLaBase(s, f.nss);
    expect(b.get("1M1970ES")?.estancias).toHaveLength(2);
  } finally {
    await cerrar();
  }
});
