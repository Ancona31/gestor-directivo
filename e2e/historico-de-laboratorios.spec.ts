import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  clienteDePruebas,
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
 * r3 · Histórico de laboratorios (docs/estado/reportes/r3-historico-de-laboratorios.md) contra el
 * Supabase local, con datos ficticios. Las tomas son relativas a «ahora» (nada depende de la hora):
 *   - el renglón «Histórico de laboratorios · N tomas» de la ficha y los mosaicos abren la hoja;
 *   - la gráfica: banda normal, punto fuera (forma y color), lectura al tocar, «capturado como
 *     otro» y la PCR convertida; Hb 9.5 roja y 10.5 no; glucosa 150 y 132 en alerta (amarilla) y 195 en rojo (s1, 9 dic);
 *   - la tabla: anulado tachado, corregido marcado; la impresión carta horizontal;
 *   - la batería captura INR, creatinina, PCR… como renglones numéricos, sin toques de más;
 *   - en el pase, tocar un laboratorio abre la hoja sin salir del pase;
 *   - el jefe cambia la unidad de la PCR, un rango y los 5 del pase, y se ve el efecto.
 * Con CAPTURAS_R3=1 deja capturas en docs/capturas/r3-historico-de-laboratorios/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_R3 === "1";
const RAIZ = resolve("docs/capturas/r3-historico-de-laboratorios");
const bd = () => clienteDePruebas();
const HORA = 3_600_000;
const hace = (h: number) => new Date(Date.now() - h * HORA).toISOString();

interface Escenario {
  j: Jefatura;
  estanciaId: string;
  nombre: string;
  /** Renglón fijo anulado (TP 19 s de hace 4 días). */
  anulado: string;
  /** «Ferritina» capturada como otro y corregida. */
  corregido: string;
}

function sinError<T>(r: { data: T | null; error: { message: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.message}`);
  return r.data as T;
}

async function escenario(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const s = Math.random().toString(16).slice(2, 6);
  const nombre = `Elena Prueba Pech ${s}`;
  const ing = sinError(
    await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "2F1956OR",
      p_diagnostico_cie10: "S72.0",
      p_diagnostico_texto: "Fractura de cuello femoral derecho",
      p_lado: "derecho",
      p_cama: "312",
      p_requiere_protocolo: false,
      p_comorbilidades: ["diabetes"],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_ingreso_en: hace(120),
    } as never),
    "ingreso",
  ) as unknown as { estancia_id: string; paciente_id: string };
  const estanciaId = ing.estancia_id;
  const bateria = async (horas: number, fijos: Record<string, number>, otros: unknown[] = []) =>
    sinError(
      await d.schema("app").rpc("fn_capturar_bateria", {
        p_estancia: estanciaId,
        p_tomado_en: hace(horas),
        p_con_hora: true,
        p_clave_idempotencia: randomUUID(),
        p_fijos: fijos,
        p_otros: otros,
      } as never),
      `batería de hace ${horas} h`,
    ) as unknown as { bateria_id: string; laboratorio_id: string | null; otros: string[] };

  // Una toma que se anula (queda tachada en la tabla, fuera de la gráfica).
  const b0 = await bateria(100, { tp_seg: 19 });
  sinError(
    await d.schema("app").rpc("fn_anular_laboratorio", {
      p_laboratorio: b0.laboratorio_id!,
      p_motivo: "Muestra hemolizada",
    }),
    "anular",
  );
  await bateria(
    72,
    { hb: 9.5, tp_seg: 12.4, plaquetas: 182000, glucosa: 150, creatinina: 1.1, pcr: 12 },
    [{ nombre: "Ferritina", valor: "250", unidad: "ng/mL" }],
  );
  await bateria(48, { hb: 10.5, glucosa: 195, inr: 1.05, creatinina: 1.4, pcr: 4.2 });
  await bateria(20, { hb: 11.2, tp_seg: 12.9, plaquetas: 205000, glucosa: 132 });
  const { data: ferr } = await bd()
    .from("laboratorios_personalizados")
    .select("id")
    .eq("estancia_id", estanciaId)
    .eq("nombre", "Ferritina")
    .single();
  sinError(
    await d.schema("app").rpc("fn_corregir_laboratorio_personalizado", {
      p_laboratorio: ferr!.id,
      p_nombre: "Ferritina",
      p_valor: "265",
      p_unidad: "ng/mL",
    }),
    "corregir",
  );
  // Un «otro» de texto libre de antes de 0710: hoy ya no se acepta con ese nombre (tiene su
  // renglón), por eso se siembra directo. Se reconoce y se grafica marcado «capturado como otro».
  psql(`insert into public.laboratorios_personalizados
          (unidad_id, servicio_id, estancia_id, nombre, valor, unidad, tomado_en)
        select e.unidad_id, e.servicio_id, e.id, 'Proteína C reactiva', '2.1', 'mg/dL',
               now() - interval '30 hours'
          from public.estancias e where e.id = '${estanciaId}'`);
  // La cirugía: el único evento de la gráfica.
  psql(`insert into public.cirugias
          (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_cie10,
           diagnostico_texto, procedimiento_realizado_texto, entrada_quirofano, salida_quirofano,
           cerrada_en)
        select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'externa', 'realizada', 'S72.0',
               'Fractura de cuello femoral derecho', 'Hemiartroplastia de cadera derecha',
               now() - interval '60 hours', now() - interval '58 hours', now() - interval '58 hours'
          from public.estancias e where e.id = '${estanciaId}'`);
  return { j, estanciaId, nombre, anulado: b0.laboratorio_id!, corregido: ferr!.id };
}

async function contexto(
  browser: Browser,
  ancho: number,
  o: { oscuro?: boolean; tactil?: boolean } = {},
): Promise<BrowserContext> {
  return browser.newContext({
    viewport: { width: ancho, height: ancho < 500 ? 844 : ancho < 1000 ? 1180 : 900 },
    hasTouch: !!o.tactil,
    isMobile: !!o.tactil,
    colorScheme: o.oscuro ? "dark" : "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function entrarResidente(ctx: BrowserContext, j: Jefatura): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  }
  await page.waitForLoadState("load");
  return page;
}

async function entrarJefe(ctx: BrowserContext, j: Jefatura): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return page;
}

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

/** La ficha del paciente en «Estudios y laboratorios». */
async function fichaEstudios(page: Page, e: Escenario) {
  await page.goto(`/censo?paciente=${e.estanciaId}`);
  await page.waitForLoadState("load");
  const f = page
    .getByRole("complementary", { name: e.nombre })
    .or(page.getByRole("region", { name: e.nombre, exact: true }));
  await expect(f).toBeVisible({ timeout: 20_000 });
  const r = f.getByRole("radio", { name: /^Estudios y laboratorios/ });
  await r.evaluate((x: HTMLInputElement) => x.click());
  await expect(r).toBeChecked();
  await expect(f.locator("[data-baterias]")).toBeVisible();
  return f;
}

const hoja = (page: Page) => page.getByRole("dialog", { name: "Histórico de laboratorios" });
const punto = (page: Page, i: number) => hoja(page).locator(`[data-punto="${i}"]`);

async function elegir(page: Page, clave: string) {
  await hoja(page).locator(`[data-chip="${clave}"]`).click();
  await expect(hoja(page).locator(`[data-chip="${clave}"]`)).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(hoja(page).locator(`[data-grafica="${clave}"]`)).toBeVisible();
}

async function cerrarHoja(page: Page) {
  await hoja(page).getByRole("button", { name: "Cerrar" }).first().click();
  await expect(hoja(page)).toBeHidden();
}

/** «Tabla» en el control segmentado (el radio va tapado por su etiqueta, como un toque real). */
async function verTabla(page: Page) {
  await hoja(page)
    .locator("label")
    .filter({ hasText: /^Tabla$/ })
    .click();
  await expect(hoja(page).getByRole("radio", { name: "Tabla" })).toBeChecked();
}

/** Niveles (normal, alerta, rojo) de los puntos de la gráfica visible, en orden de tiempo. */
async function niveles(page: Page) {
  return hoja(page)
    .locator("[data-punto]")
    .evaluateAll((xs) => xs.map((x) => x.getAttribute("data-nivel")));
}

/** Estados de los puntos de la gráfica visible, en orden de tiempo. */
async function estados(page: Page) {
  return hoja(page)
    .locator("[data-punto]")
    .evaluateAll((xs) => xs.map((x) => x.getAttribute("data-estado")));
}

for (const ancho of [390, 1440] as const) {
  test(`ficha (${ancho} px): histórico con banda, puntos fuera, tabla, impresión y captura ampliada`, async ({
    browser,
  }) => {
    const e = await escenario();
    const ctx = await contexto(browser, ancho, { tactil: ancho === 390 });
    const page = await entrarResidente(ctx, e.j);
    const f = await fichaEstudios(page, e);

    // El renglón de entrada dice cuántas tomas hay: 4 (la anulada entera no cuenta; el «otro»
    // suelto de antes, sí), y la hoja dice lo mismo.
    const entrada = f.getByRole("button", { name: "Histórico de laboratorios, 4 tomas" });
    await expect(entrada).toBeVisible();
    await captura(page, `01-ficha-${ancho}`);
    await esperarHidratacion(entrada);
    await entrada.click();
    await expect(hoja(page)).toBeVisible();
    await expect(hoja(page)).toContainText("Cama 312");
    await expect(hoja(page)).toContainText("4 tomas desde el");

    // Hb: banda «Normal ≥ 10»; 9.5 abajo (rojo, triángulo) y 10.5 dentro.
    await elegir(page, "hb");
    await expect(hoja(page).locator("[data-banda]")).toContainText("Normal");
    expect(await estados(page)).toEqual(["abajo", "dentro", "dentro"]);
    await expect(punto(page, 0).locator("path, polygon")).toHaveCount(1); // triángulo: fuera
    await expect(punto(page, 1).locator("circle").first()).toBeAttached();
    await expect(hoja(page).locator("[data-corte]")).not.toHaveCount(0);
    await expect(hoja(page).locator("[data-cirugia]")).toHaveCount(1);
    await punto(page, 0).click();
    await expect(hoja(page).locator("[data-lectura]")).toContainText("9.5");
    await expect(hoja(page).locator("[data-lectura]")).toContainText(/abajo|bajo|Anemia/i);
    await captura(page, `02-grafica-hb-${ancho}`);

    // Glucosa (tres bandas, s1): 150 y 132 arriba del normal (60–125) pero en alerta, amarilla;
    // 195 pasa el corte de no operable (190) y va en rojo.
    await elegir(page, "glucosa");
    expect(await estados(page)).toEqual(["arriba", "arriba", "arriba"]);
    expect(await niveles(page)).toEqual(["alerta", "rojo", "alerta"]);
    await expect(hoja(page).locator("[data-banda-alerta]")).toHaveCount(1);
    await punto(page, 1).click();
    await expect(hoja(page).locator("[data-lectura]")).toContainText("195");
    await expect(hoja(page).locator("[data-lectura]")).toContainText("150"); // el anterior

    // PCR: el «otro» viejo (2.1 mg/dL) se reconoce, se convierte a 21 mg/L y lo dice.
    await elegir(page, "pcr");
    await expect(hoja(page).locator("[data-punto][data-otro]")).toHaveCount(1);
    await hoja(page).locator("[data-punto][data-otro]").click();
    await expect(hoja(page).locator("[data-lectura]")).toContainText("21");
    await expect(hoja(page).locator("[data-capturado-como-otro]")).toContainText("2.1 mg/dL");
    await expect(hoja(page).locator("[data-pcr-convertida]")).toBeVisible();
    await captura(page, `03-grafica-pcr-otro-${ancho}`);

    // Tabla: lo más reciente a la izquierda; anulado tachado; corregido marcado; ↑↓ en lo fuera.
    await verTabla(page);
    const tabla = hoja(page).locator("[data-tabla-labs]");
    await expect(tabla).toBeVisible();
    await expect(tabla.locator("[data-anulado]")).toHaveCount(1);
    await expect(tabla.locator("[data-anulado]")).toContainText("19");
    await expect(tabla.locator("[data-corregido]")).toHaveCount(1);
    await expect(tabla.locator('[data-fila="hb"] [data-fuera="abajo"]')).toHaveCount(1);
    await expect(tabla.locator('[data-fila="glucosa"] [data-fuera="arriba"]')).toHaveCount(3);
    await expect(tabla.locator('[data-fila="glucosa"] [data-nivel="alerta"]')).toHaveCount(2);
    await expect(tabla.locator('[data-fila="glucosa"] [data-nivel="rojo"]')).toHaveCount(1);
    await expect(tabla.locator("[data-fila]").filter({ hasText: "Ferritina" })).toHaveCount(1);
    const fechas = await tabla
      .locator("[data-columna-toma]")
      .evaluateAll((xs) => xs.map((x) => x.getAttribute("data-columna-toma")));
    expect(fechas.length).toBeGreaterThanOrEqual(5);
    await captura(page, `04-tabla-${ancho}`);

    // Impresión: la vista previa y el PDF (carta horizontal) del mismo mecanismo de siempre.
    const pdf = await page.request.get(
      `/api/laboratorios/historico/impreso?estancia=${e.estanciaId}`,
    );
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toContain("application/pdf");
    const cuerpo = Buffer.from(await pdf.body()).toString("latin1");
    expect(cuerpo.startsWith("%PDF")).toBe(true);
    expect(cuerpo).toMatch(/\/MediaBox \[0 0 792 612\]/);
    await hoja(page).locator("[data-imprimir-historico]").click();
    const impresion = page.getByRole("dialog", { name: "Imprimir histórico de laboratorios" });
    await expect(impresion).toBeVisible();
    await expect(impresion.getByRole("button", { name: /Descargar|Imprimir/ }).first()).toBeVisible(
      { timeout: 30_000 },
    );
    await expect(impresion.locator("[data-vista-previa]")).not.toHaveAttribute(
      "aria-busy",
      "true",
      {
        timeout: 30_000,
      },
    );
    await captura(page, `05-impresion-${ancho}`);
    if (CAPTURAS) writeFileSync(`${RAIZ}/impreso-${ancho}.pdf`, Buffer.from(await pdf.body()));
    await impresion.getByRole("button", { name: "Cerrar" }).first().click();
    await expect(impresion).toBeHidden();
    await expect(hoja(page)).toBeVisible(); // cerrar la impresión regresa a la hoja
    await cerrarHoja(page);

    // Un mosaico abre la hoja en su laboratorio.
    const mosaico = f.locator('[data-mosaico-lab="glucosa"]');
    await expect(mosaico).toHaveAttribute("data-nivel", "amarillo"); // la última, 132: alerta
    await mosaico.click();
    await expect(hoja(page).locator('[data-chip="glucosa"]')).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await cerrarHoja(page);

    // Captura: INR, TTPa, creatinina, PCR y procalcitonina son renglones de la misma batería;
    // Enter en los habituales no se detiene en ellos.
    await f.getByRole("button", { name: "Capturar laboratorios" }).click();
    const modal = page.getByRole("dialog", { name: "Capturar laboratorios" });
    await expect(modal).toBeVisible();
    const ampliados = modal.locator("[data-bateria-ampliados]");
    for (const k of ["inr", "ttpa", "creatinina", "pcr", "procalcitonina"])
      await expect(ampliados.locator(`input[data-bateria-ampliado="${k}"]`)).toBeVisible();
    await expect(ampliados).toContainText("mg/L"); // la PCR con la unidad del servicio
    await modal.getByRole("radio", { name: "Hoy", exact: true }).click();
    await expect(modal.locator("input[data-bateria-campo]").first()).toBeFocused();
    await page.keyboard.type("10.9");
    await ampliados.locator('input[data-bateria-ampliado="inr"]').fill("1.3");
    await ampliados.locator('input[data-bateria-ampliado="creatinina"]').fill("0.9");
    await ampliados.locator('input[data-bateria-ampliado="procalcitonina"]').fill("0.6");
    await captura(page, `06-captura-ampliada-${ancho}`);
    await modal.getByRole("button", { name: "Guardar" }).click();
    await expect(modal).toBeHidden({ timeout: 30_000 });
    const { data: filas } = await bd()
      .from("laboratorios")
      .select("hb, inr, creatinina, procalcitonina, pcr, pcr_unidad")
      .eq("estancia_id", e.estanciaId)
      .is("anulado_en", null)
      .not("procalcitonina", "is", null);
    expect(filas).toEqual([
      expect.objectContaining({ inr: 1.3, creatinina: 0.9, procalcitonina: 0.6, pcr: null }),
    ]);
    // Y la procalcitonina nueva se ve en su mosaico, en rojo (≥ 0.5: fuera de < 0.1).
    await expect(f.locator('[data-mosaico-lab="procalcitonina"]')).toContainText("0.6");
    await ctx.close();
  });
}

test("pase: tocar un laboratorio abre su gráfica sin salir del pase", async ({ browser }) => {
  const e = await escenario();
  for (const ancho of [390, 1440] as const) {
    const ctx = await contexto(browser, ancho, { tactil: ancho === 390 });
    const page = await entrarResidente(ctx, e.j);
    await page.goto(`/hoy/pase?paciente=${e.estanciaId}&filtro=todos`);
    const t = page.locator("[data-tarjeta-pase][data-actual]:visible");
    await expect(t).toHaveAttribute("data-tarjeta-pase", e.estanciaId, { timeout: 20_000 });
    // Los 5 de fábrica: Hb, TP, Plaquetas, Glucosa, Creatinina (la TSH ya no).
    await expect(t.locator("[data-lab]")).toHaveCount(5);
    const claves = await t
      .locator("[data-lab]")
      .evaluateAll((xs) => xs.map((x) => x.getAttribute("data-lab")));
    expect(claves).toEqual(["hb", "tp", "plaquetas", "glucosa", "creatinina"]);
    // La última creatinina (1.4) está fuera de 0.7–1.3 y subió desde 1.1: ▴.
    await expect(t.locator('[data-lab="creatinina"]')).toHaveAttribute("data-fuera", /.*/);
    await expect(t.locator('[data-lab="creatinina"]')).toHaveAttribute("data-tendencia", "sube");
    // La glucosa (132) va en alerta, amarilla, no en rojo.
    await expect(t.locator('[data-lab="glucosa"]')).toHaveAttribute("data-alerta", "");
    await expect(t.locator('[data-lab="glucosa"]')).not.toHaveAttribute("data-fuera", /.*/);
    await captura(page, `07-pase-${ancho}`);
    const hb = t.locator('[data-lab="hb"]');
    await esperarHidratacion(hb);
    await hb.click();
    await expect(hoja(page)).toBeVisible();
    await expect(hoja(page).locator('[data-chip="hb"]')).toHaveAttribute("aria-checked", "true");
    await expect(page).toHaveURL(new RegExp(`/hoy/pase\\?paciente=${e.estanciaId}`));
    await captura(page, `08-pase-historico-${ancho}`);
    await cerrarHoja(page);
    await expect(page).toHaveURL(new RegExp(`/hoy/pase\\?paciente=${e.estanciaId}`));
    await expect(t).toHaveAttribute("data-tarjeta-pase", e.estanciaId);
    await ctx.close();
  }
});

test("jefatura: unidad de la PCR, un rango y los 5 del pase cambian lo que se ve", async ({
  browser,
}) => {
  const e = await escenario();
  const ctxJ = await contexto(browser, 1440);
  const jefe = await entrarJefe(ctxJ, e.j);
  await jefe.goto("/jefatura/servicio");
  const rangos = jefe.locator("[data-rangos-laboratorio]");
  await expect(rangos).toBeVisible({ timeout: 20_000 });
  await expect(rangos).toContainText("60–125");
  await rangos.evaluate((x) => x.scrollIntoView({ block: "start" }));
  await captura(jefe, "09-jefatura-rangos-1440");

  // Glucosa: normal hasta 160 (así 150 y 132 dejan de ser alerta). No puede pasar del corte de
  // no operable (190): el editor lo dice y no guarda.
  const glu = rangos.getByRole("button", { name: /^Glucosa: normal/ });
  await esperarHidratacion(glu);
  await glu.click();
  const editor = jefe.getByRole("dialog", { name: "Glucosa: rango normal" });
  await editor.getByLabel("Máximo").fill("200");
  await editor.getByRole("button", { name: "Guardar" }).click();
  await expect(editor).toContainText("debajo del corte de no operable");
  await editor.getByLabel("Máximo").fill("160");
  await editor.getByRole("button", { name: "Guardar" }).click();
  await expect(editor).toBeHidden();
  await expect(glu).toHaveAccessibleName(/60–160/);
  await expect(glu).toHaveAccessibleName(/alerta hasta 190/);

  // PCR en mg/dL: su rango de fábrica pasa a < 0.5.
  await rangos.getByRole("button", { name: /^mg\/dL/ }).click();
  await expect(
    rangos.getByRole("button", { name: /^Proteína C reactiva: normal/ }),
  ).toHaveAccessibleName(/0\.5 mg\/dL/);

  // Lugar 5 de la tarjeta: PCR en vez de creatinina.
  await rangos.getByRole("button", { name: /^Lugar 5:/ }).click();
  const lugar = jefe.getByRole("dialog", { name: "Lugar 5 de la tarjeta" });
  await lugar.getByRole("button", { name: /^Proteína C reactiva/ }).click();
  await expect(lugar).toBeHidden();
  await expect(rangos.getByRole("button", { name: /^Lugar 5: Proteína C reactiva/ })).toBeVisible();
  const cfg = psql(`select (banderas -> 'labs') from public.configuracion_servicio
                     where servicio_id = '${e.j.servicioId}'`);
  expect(cfg).toContain('"pcr_unidad": "mg/dL"');
  await rangos.getByRole("button", { name: /^mg\/dL/ }).scrollIntoViewIfNeeded();
  await captura(jefe, "10-jefatura-cambiada-1440");

  // El residente lo ve: 150 y 132 ya no son alerta (195 sigue en rojo), la PCR en mg/dL, y la PCR en la tarjeta del pase.
  const ctx = await contexto(browser, 390, { tactil: true });
  const page = await entrarResidente(ctx, e.j);
  await page.goto(`/hoy/pase?paciente=${e.estanciaId}&filtro=todos`);
  const t = page.locator("[data-tarjeta-pase][data-actual]:visible");
  await expect(t).toHaveAttribute("data-tarjeta-pase", e.estanciaId, { timeout: 20_000 });
  await expect(t.locator('[data-lab="pcr"]')).toBeVisible();
  await expect(t.locator('[data-lab="creatinina"]')).toHaveCount(0);
  const pcr = t.locator('[data-lab="pcr"]');
  await esperarHidratacion(pcr);
  await pcr.click();
  await expect(hoja(page).locator('[data-chip="pcr"]')).toHaveAttribute("aria-checked", "true");
  await expect(hoja(page).locator("[data-ultimo]")).toContainText("mg/dL");
  await expect(hoja(page).locator("[data-pcr-convertida]")).toContainText("mg/L");
  await elegir(page, "glucosa");
  expect(await estados(page)).toEqual(["dentro", "arriba", "dentro"]);
  expect(await niveles(page)).toEqual(["normal", "rojo", "normal"]);
  await ctx.close();

  // «Restaurar valores de fábrica» lo devuelve todo; lo capturado no cambió.
  await rangos.getByRole("button", { name: "Restaurar valores de fábrica" }).click();
  await jefe.getByRole("button", { name: "Restaurar", exact: true }).click();
  await expect(rangos).toContainText("60–125");
  // Los 5 del pase son aparte: tienen su propio «Volver a los de fábrica».
  await expect(rangos.getByRole("button", { name: /^Lugar 5: Proteína C reactiva/ })).toBeVisible();
  expect(psql(`select app.config_labs('${e.j.servicioId}') ->> 'pcr_unidad'`)).toBe("mg/L");
  await rangos.getByRole("button", { name: "Volver a los de fábrica" }).click();
  await expect(rangos.getByRole("button", { name: /^Lugar 5: Creatinina/ })).toBeVisible();
  const { data: glus } = await bd()
    .from("laboratorios")
    .select("glucosa")
    .eq("estancia_id", e.estanciaId)
    .not("glucosa", "is", null);
  expect((glus ?? []).map((x) => x.glucosa).sort()).toEqual([132, 150, 195]);
  await ctxJ.close();
});

test("capturas: claro y oscuro en teléfono, iPad y escritorio", async ({ browser }) => {
  test.skip(!CAPTURAS, "solo con CAPTURAS_R3=1");
  const e = await escenario();
  for (const [ancho, oscuro] of [
    [390, false],
    [390, true],
    [820, false],
    [820, true],
    [1440, true],
  ] as const) {
    const ctx = await contexto(browser, ancho, { oscuro, tactil: ancho < 1000 });
    const page = await entrarResidente(ctx, e.j);
    const f = await fichaEstudios(page, e);
    const sufijo = `${ancho}-${oscuro ? "oscuro" : "claro"}`;
    await captura(page, `20-ficha-${sufijo}`);
    const entrada = f.getByRole("button", { name: /^Histórico de laboratorios/ });
    await esperarHidratacion(entrada);
    await entrada.click();
    await elegir(page, "hb");
    await punto(page, 0).click();
    await captura(page, `21-grafica-${sufijo}`);
    await verTabla(page);
    await captura(page, `22-tabla-${sufijo}`);
    await ctx.close();
  }
});
