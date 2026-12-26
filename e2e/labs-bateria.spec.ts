import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, webkit, type Locator, type Page } from "@playwright/test";
import {
  clienteDePruebas,
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
} from "./apoyo/supabase";
import {
  materialSiLoPide,
  entrarComoResidente,
  estanciaDe,
  irAlCensoTrasIngresar,
  nssFicticio,
  pendientesDe,
  prepararCirugia,
  prepararRecienIngresado,
  sembrarCensoIngreso,
  estudioDeImagen,
} from "./apoyo/censo";
import { fotoDeHoja, jpegDePdf, pasoRecorte, revisarPdf, usarRecorte } from "./apoyo/recorte";
import { abrirBloque } from "./apoyo/tarjeta";

/**
 * Laboratorios por batería (docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md,
 * §2) contra el Supabase local, con datos ficticios:
 *   - la fecha de toma la elige la persona ("Hoy", "Ayer", "Antier", "Otra fecha"); sin ella no
 *     se avanza ni se guarda;
 *   - la batería es UNA pantalla: Enter salta al siguiente renglón; los vacíos no se guardan;
 *   - se guarda en UNA operación atómica e idempotente (un corte de red no duplica ni pierde);
 *   - en el ingreso no sube los toques del camino de captura (se miden aquí);
 *   - foto opcional de la hoja (recorte → PDF) ligada a la batería y visible junto a ella.
 * Capturas en docs/capturas/f1-labs-bateria/ solo con CAPTURAS_BATERIA=1.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.CAPTURAS_BATERIA === "1";
const RAIZ = resolve(process.env.CAPTURAS_DIR ?? "docs/capturas/f1-labs-bateria");
const bd = () => clienteDePruebas();

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const atajo = (zona: Locator, n: "Hoy" | "Ayer" | "Antier" | "Otra fecha") =>
  zona.getByRole("radio", { name: n, exact: true });

/** AAAA-MM-DD en Mérida, n días antes de hoy. */
function diaMerida(menos = 0) {
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Merida" });
  const [a, m, d] = hoy.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d - menos)).toISOString().slice(0, 10);
}
const fechaMeridaDe = (iso: string) =>
  new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Merida" });
const horaMeridaDe = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: "America/Merida",
    hour: "2-digit",
    minute: "2-digit",
  });

async function bateriasDe(estanciaId: string) {
  const { data } = await bd()
    .from("baterias_laboratorio")
    .select("id, tomado_en, con_hora, contexto, clave_idempotencia")
    .eq("estancia_id", estanciaId)
    .order("tomado_en");
  return data ?? [];
}
async function fijosDe(estanciaId: string) {
  const { data } = await bd()
    .from("laboratorios")
    .select("bateria_id, tomado_en, hb, tp_seg, plaquetas, glucosa, tsh, contexto")
    .eq("estancia_id", estanciaId);
  return data ?? [];
}
async function otrosDe(estanciaId: string) {
  const { data } = await bd()
    .from("laboratorios_personalizados")
    .select("bateria_id, nombre, valor, unidad, tomado_en")
    .eq("estancia_id", estanciaId);
  return data ?? [];
}

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

/** Urgencias a mano hasta la pregunta del protocolo (con diabetes para ver la glucosa). */
async function hastaElProtocolo(page: Page, nss: string, nombre: string) {
  await page.goto("/censo/ingresar?via=urgencias");
  await page.waitForLoadState("load");
  await embudo(page).getByLabel("NSS").fill(nss);
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill("1M1960OR");
  await opcion(page, "Continuar").click();
  await page.getByLabel("Nombre completo").fill(nombre);
  await opcion(page, "Continuar").click();
  await opcion(page, /Fractura de la epífisis inferior del radio/).click();
  await embudo(page)
    .getByLabel("Complemento diagnóstico")
    .fill("Fractura de radio distal izquierdo");
  await opcion(page, "Continuar").click();
  await estudioDeImagen(page, "sin_estudio");
  await opcion(page, /^Espera cama en urgencias/).click();
  await opcion(page, /^Acaba de llegar/).click();
  await opcion(page, /No, ninguna/).click();
  await opcion(page, /Sin alergias conocidas/).click();
  await opcion(page, /No toma/).click();
  await expect(pregunta(page)).toHaveText("¿Requiere protocolo prequirúrgico?");
  await opcion(page, /^Sí, se va a operar/).click();
  await expect(pregunta(page)).toHaveText("¿Requiere material de osteosíntesis?");
  await opcion(page, /^No requiere material/).click();
  await expect(pregunta(page)).toHaveText("¿Ya tiene laboratorios?");
}

test("ingreso: la batería en una pantalla con la fecha elegida, sin subir los toques", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  await hastaElProtocolo(page, nss, "Paciente Prueba Bateria Ingreso");
  // Nada viene elegido: el sistema no sugiere ni asume la fecha.
  for (const n of ["Hoy", "Ayer", "Antier", "Otra fecha"] as const)
    await expect(atajo(actual(page), n)).toHaveAttribute("aria-checked", "false");
  await captura(page, "01-ingreso-pregunta-390");

  // Camino de captura medido: Ayer (1) · Hb ⏎ TP ⏎ Plaquetas ⏎ Glucosa (3 ⏎) · Siguiente (1).
  let toques = 0;
  const escritos = new Set<string>();
  await atajo(actual(page), "Ayer").click();
  toques++;
  await expect(pregunta(page)).toHaveText("Resultados de laboratorio");
  // D9 (mesa de Piso): la fecha ya se eligió; aquí no se pregunta otra vez, solo se lee.
  await expect(atajo(actual(page), "Ayer")).toHaveCount(0);
  await expect(actual(page).getByText(/^Tomados el /)).toBeVisible();
  await expect(actual(page).locator("[data-cambiar-fecha]")).toBeVisible();
  // El foco ya está en el primer renglón (teclado numérico del teléfono).
  const hb = actual(page).locator('input[data-bateria-campo="hb"]');
  await expect(hb).toBeFocused();
  await expect(hb).toHaveAttribute("inputmode", "decimal");
  for (const [campo, valor] of [
    ["hb", "12.4"],
    ["tp", "13.1"],
    ["plaquetas", "245"],
  ] as const) {
    await page.keyboard.type(valor);
    escritos.add(campo);
    await page.keyboard.press("Enter");
    toques++;
  }
  await expect(actual(page).locator('input[data-bateria-campo="glucosa"]')).toBeFocused();
  await expect(actual(page).getByText("= 245,000 plaquetas por µL")).toBeVisible();
  // Glucosa vacía: no se guarda. "Siguiente" (o ⏎ en el último).
  await captura(page, "02-ingreso-bateria-390");
  await opcion(page, "Siguiente").click();
  toques++;
  await expect(pregunta(page)).toHaveText(/estudios/);
  // Antes: "Sí, capturarlos" + Siguiente en cada uno de los 4 = 5 toques y 4 escritos.
  expect(toques, "toques de la captura").toBeLessThanOrEqual(5);
  expect(escritos.size, "campos escritos").toBe(3);

  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await materialSiLoPide(page);
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(embudo(page).locator("#s-labs")).toContainText("Ayer");
  await opcion(page, "Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);

  const e = (await estanciaDe(nss, s.unidadId))!.estancias![0];
  const b = await bateriasDe(e.id);
  expect(b).toHaveLength(1);
  expect(fechaMeridaDe(b[0].tomado_en)).toBe(diaMerida(1));
  expect(b[0].con_hora).toBe(false);
  expect(b[0].contexto).toBe("prequirurgico");
  const f = await fijosDe(e.id);
  expect(f).toHaveLength(1);
  expect(f[0]).toMatchObject({
    bateria_id: b[0].id,
    hb: 12.4,
    tp_seg: 13.1,
    plaquetas: 245000,
    glucosa: null,
  });
  // Hb, TP y plaquetas cierran "Pedir laboratorios".
  expect((await pendientesDe(e.id)).map((x) => x.tipo)).not.toContain("labs_prequirurgicos");
});

test("ingreso: cambiar a «Ayer» y enseguida «Siguiente», con la hora en duda y el servidor lento", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await page.clock.install({ time: new Date() });
  await entrarComoResidente(page, s);
  await hastaElProtocolo(page, nssFicticio(), "Paciente Prueba Bateria Lenta");
  await atajo(actual(page), "Hoy").click();
  await actual(page).locator('input[data-bateria-campo="hb"]').fill("12.4");
  await page.route("**/api/version", async (r) => {
    await new Promise((listo) => setTimeout(listo, 1_500));
    await r.continue();
  });
  // Le mueven la hora al aparato: se confirma con el servidor.
  await page.clock.setSystemTime(new Date(Date.now() + 2 * 86_400_000));
  await opcion(page, "Cambiar fecha").click();
  await atajo(actual(page), "Ayer").click();
  await opcion(page, "Siguiente").click();
  await expect(pregunta(page)).toHaveText(/estudios/);
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await materialSiLoPide(page);
  await expect(embudo(page).locator("#s-labs")).toContainText("Ayer");
});

test("ingreso: sin fecha no avanza; «Otra fecha» con hora opcional", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  await hastaElProtocolo(page, nss, "Paciente Prueba Bateria Sin Fecha");
  await atajo(actual(page), "Otra fecha").click();
  await expect(pregunta(page)).toHaveText("Resultados de laboratorio");
  const dia = actual(page).locator("input[data-bateria-dia]");
  await expect(dia).toHaveValue("");
  await actual(page).locator('input[data-bateria-campo="hb"]').fill("9.4");
  await expect(actual(page).getByText("Menor de 10 g/dL · quedará en rojo")).toBeVisible();
  await opcion(page, "Siguiente").click();
  await expect(actual(page).getByRole("alert")).toHaveText("Elige la fecha de la toma");
  await expect(pregunta(page)).toHaveText("Resultados de laboratorio");
  // Un renglón agregado a mano y la hora.
  await actual(page).getByRole("button", { name: "Agregar otro" }).click();
  await actual(page).getByLabel("Nombre del laboratorio").fill("Procalcitonina");
  await actual(page).getByLabel("Valor").fill("< 0.05");
  await actual(page).getByLabel("Unidad").fill("ng/mL");
  await dia.fill(diaMerida(3));
  await actual(page).getByRole("button", { name: "Agregar hora" }).click();
  await actual(page).getByLabel("Hora de la toma (opcional)").fill("06:30");
  await opcion(page, "Siguiente").click();
  await expect(pregunta(page)).toHaveText(/estudios/);
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await materialSiLoPide(page);
  await opcion(page, "Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);
  const e = (await estanciaDe(nss, s.unidadId))!.estancias![0];
  const [b] = await bateriasDe(e.id);
  expect(fechaMeridaDe(b.tomado_en)).toBe(diaMerida(3));
  expect(horaMeridaDe(b.tomado_en)).toBe("06:30");
  expect(b.con_hora).toBe(true);
  expect(await otrosDe(e.id)).toEqual([
    expect.objectContaining({
      bateria_id: b.id,
      nombre: "Procalcitonina",
      valor: "< 0.05",
      unidad: "ng/mL",
    }),
  ]);
});

test("posquirúrgico: la Hb de control es una batería de un renglón con su fecha", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const cx = await prepararCirugia(s);
  await entrarComoResidente(page, s);
  await page.goto("/censo/ingresar?via=posquirurgico");
  await page.waitForLoadState("load");
  await opcion(page, new RegExp(cx.nombre)).click();
  await estudioDeImagen(page);
  await estudioDeImagen(page, "en_espera", "resultado");
  await embudo(page).locator('[data-cama="305-A"]').click();
  await opcion(page, /Sí, cirugía mayor/).click();
  await expect(pregunta(page)).toHaveText("Hemoglobina posquirúrgica");
  // Lo principal es pedirla; «Ya tiene resultados» (discreto) abre la captura de siempre.
  await actual(page).getByRole("button", { name: "Ya tiene resultados" }).click();
  await atajo(actual(page), "Hoy").click();
  await expect(actual(page).locator("input[data-bateria-campo]").first()).toBeFocused();
  await page.keyboard.type("7.6");
  // Riesgo real: el bloque aparece en el paso donde importa.
  await expect(actual(page).locator("[data-riesgo]")).toBeVisible();
  await captura(page, "03-ingreso-hb-posqx-390");
  await page.keyboard.press("Enter");
  await expect(pregunta(page)).toHaveText("¿Pidieron algún laboratorio especial?");
  await opcion(page, /^Ninguno/).click();
  await opcion(page, /^Prealta/).click();
  await expect(embudo(page).locator("#s-hbpq")).toContainText("7.6 g/dL · Hoy");
  await opcion(page, "Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);
  const e = (await estanciaDe(cx.nss, s.unidadId))!.estancias!.find((x) => !x.egreso_en)!;
  const [b] = await bateriasDe(e.id);
  expect(b.contexto).toBe("posquirurgico");
  expect(fechaMeridaDe(b.tomado_en)).toBe(diaMerida(0));
  expect((await fijosDe(e.id))[0]).toMatchObject({ hb: 7.6, contexto: "posquirurgico" });
  expect((await pendientesDe(e.id)).map((x) => x.tipo)).not.toContain("hb_posquirurgica");
});

test("completar protocolo: «Hoy» abre la batería con lo que falta marcado", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  const { estanciaId } = await prepararRecienIngresado(s);
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${estanciaId}/protocolo`);
  await page.waitForLoadState("load");
  await expect(pregunta(page)).toHaveText(/^Faltan /);
  // Hoy (1) · Hb ⏎ TP ⏎ (2) · Plaquetas y Siguiente (1) = 4, como antes (Sí, capturarlos +
  // Siguiente en cada uno de los 3 que faltan).
  let toques = 0;
  await atajo(actual(page), "Hoy").click();
  toques++;
  await expect(pregunta(page)).toHaveText("Resultados de laboratorio");
  await expect(actual(page).getByText("Falta para el protocolo")).toHaveCount(3);
  await expect(actual(page).locator('input[data-bateria-campo="hb"]')).toBeFocused();
  for (const v of ["11", "12"]) {
    await page.keyboard.type(v);
    await page.keyboard.press("Enter");
    toques++;
  }
  await page.keyboard.type("190");
  await opcion(page, "Siguiente").click();
  toques++;
  expect(toques, "toques de la captura").toBeLessThanOrEqual(4);
  for (const q of [
    "¿Ya tiene electrocardiograma?",
    "¿Ya tiene radiografía de la lesión?",
    "¿Ya tiene tele de tórax?",
    "Valoración preoperatoria (VPO)",
    "Valoración preanestésica (VPA)",
  ]) {
    await expect(pregunta(page)).toHaveText(q);
    await opcion(page, /^Aún no/).click();
  }
  await expect(pregunta(page)).toHaveText("Revisa y guarda");
  await expect(embudo(page).locator("#s-hb")).toContainText("Hoy");
  await opcion(page, "Guardar protocolo").click();
  await expect(page).toHaveURL(/listo|\/censo\?paciente=/, { timeout: 15_000 });
  await expect.poll(async () => (await bateriasDe(estanciaId)).length).toBe(1);
  expect((await fijosDe(estanciaId))[0]).toMatchObject({ hb: 11, tp_seg: 12, plaquetas: 190000 });
});

/** La ficha del paciente en la pestaña "Estudios y labs". */
async function fichaEstudios(page: Page, estanciaId: string, nombre: string) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
  const f = page.getByRole("dialog", { name: nombre, exact: true });
  await expect(f).toBeVisible({ timeout: 20_000 });
  await abrirBloque(f, "laboratorios");
  await expect(f.locator("[data-baterias]")).toBeVisible();
  return f;
}

for (const ancho of [390, 1440] as const) {
  test(`ficha (${ancho} px): batería con hoja de laboratorio; un corte de red no duplica ni pierde`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: ancho === 390 ? 844 : 900 });
    const s = await sembrarCensoIngreso();
    const { estanciaId } = await prepararRecienIngresado(s);
    const nombre = `Paciente Prueba Protocolo ${s.sufijo}`;
    await entrarComoResidente(page, s);
    const f = await fichaEstudios(page, estanciaId, nombre);
    await f.getByRole("button", { name: "Capturar laboratorios" }).click();
    const modal = page.getByRole("dialog", { name: "Capturar laboratorios" });
    await expect(modal).toBeVisible();
    // Los cinco habituales, sin fecha elegida.
    for (const k of ["hb", "tp", "plaquetas", "glucosa", "tsh"])
      await expect(modal.locator(`input[data-bateria-campo="${k}"]`)).toBeVisible();
    await expect(modal.getByRole("radio", { checked: true })).toHaveCount(0);
    await modal.locator('input[data-bateria-campo="hb"]').fill("10.8");
    await modal.getByRole("button", { name: "Guardar" }).click();
    await expect(modal.getByRole("alert")).toHaveText("Elige la fecha de la toma");
    await atajo(modal, "Antier").click();
    await modal.getByRole("button", { name: "Agregar hora" }).click();
    await modal.getByLabel("Hora de la toma (opcional)").fill("06:40");
    await modal.locator('input[data-bateria-campo="tsh"]').fill("2.35");
    await modal.getByRole("button", { name: "Agregar otro" }).click();
    await modal.getByLabel("Nombre del laboratorio").fill("NT-proBNP");
    await modal.getByLabel("Valor").fill("1450");
    await modal.getByLabel("Unidad").fill("pg/mL");
    // Foto de la hoja: cámara → recorte (la hoja se detecta por ser papel) → lista.
    const elegir = page.waitForEvent("filechooser");
    await modal.getByRole("button", { name: "Tomar foto" }).click();
    await (
      await elegir
    ).setFiles({ name: "hoja.jpg", mimeType: "image/jpeg", buffer: await fotoDeHoja(page) });
    // Papel: el recorte abre en la hoja (cuatro puntos), no en el marco de los estudios.
    await expect(pasoRecorte(page)).toHaveAttribute("data-modo-recorte", "hoja", {
      timeout: 20_000,
    });
    await expect(pasoRecorte(page).getByText("Se encontró la hoja.", { exact: false })).toBeVisible(
      {
        timeout: 20_000,
      },
    );
    await usarRecorte(page);
    await expect(modal.getByText("Foto de la hoja lista")).toBeVisible();
    if (ancho === 390) await captura(page, "04-ficha-captura-390");
    else await captura(page, "04-ficha-captura-1440");

    // Primer intento: la red se corta. Lo capturado se queda y el mensaje lleva referencia.
    let cortar = true;
    await page.route("**/censo**", (r) => {
      if (cortar && r.request().method() === "POST" && r.request().headers()["next-action"]) {
        cortar = false;
        return r.abort("internetdisconnected");
      }
      return r.continue();
    });
    await modal.getByRole("button", { name: "Guardar" }).click();
    await expect(modal.getByRole("alert")).toContainText("ref.: laboratorios");
    await expect(modal.locator('input[data-bateria-campo="hb"]')).toHaveValue("10.8");
    expect(await bateriasDe(estanciaId)).toHaveLength(0);
    // Reintento con doble toque: una sola batería.
    await modal.getByRole("button", { name: "Guardar" }).dblclick();
    await expect(modal).toBeHidden({ timeout: 30_000 });
    const b = await bateriasDe(estanciaId);
    expect(b).toHaveLength(1);
    expect(fechaMeridaDe(b[0].tomado_en)).toBe(diaMerida(2));
    expect(horaMeridaDe(b[0].tomado_en)).toBe("06:40");
    expect((await fijosDe(estanciaId))[0]).toMatchObject({
      bateria_id: b[0].id,
      hb: 10.8,
      tsh: 2.35,
      tp_seg: null,
    });
    expect(await otrosDe(estanciaId)).toEqual([
      expect.objectContaining({ bateria_id: b[0].id, nombre: "NT-proBNP", valor: "1450" }),
    ]);

    // La hoja quedó ligada a la batería, como PDF de una página sin márgenes.
    const { data: adj } = await bd()
      .from("adjuntos")
      .select("titulo, tipo, bateria_id, archivo_id, fecha")
      .eq("estancia_id", estanciaId);
    expect(adj).toEqual([
      expect.objectContaining({
        titulo: "Hoja de laboratorio",
        tipo: "documento",
        bateria_id: b[0].id,
        fecha: diaMerida(2),
      }),
    ]);
    const { data: a } = await bd()
      .from("archivos")
      .select("bucket, ruta")
      .eq("id", adj![0].archivo_id)
      .single();
    const { data: pdf } = await bd().storage.from(a!.bucket).download(a!.ruta);
    const bytes = Buffer.from(await pdf!.arrayBuffer());
    // Una página, sin márgenes: el borde de la página es el borde de la hoja.
    expect([...bytes.toString("latin1").matchAll(/\/MediaBox/g)]).toHaveLength(1);
    expect(jpegDePdf(bytes).length).toBeGreaterThan(1000);
    const rev = await revisarPdf(page, bytes);
    expect(rev.blancosEnBorde, `relleno blanco en el borde: ${JSON.stringify(rev)}`).toBe(0);

    // Agrupado por toma en "Estudios y labs", con su fecha, su antigüedad y la hoja.
    const toma = f.locator(`[data-toma="${b[0].id}"]`).locator("xpath=ancestor::section[1]");
    await expect(toma).toContainText("Antier · 06:40");
    await expect(toma).toContainText("hace 2 días");
    await expect(toma).toContainText("Hemoglobina");
    await expect(toma).toContainText("NT-proBNP");
    await toma.getByRole("button", { name: /Ver la hoja de laboratorio/ }).click();
    await expect(page.getByRole("button", { name: /Descargar/ }).first()).toBeVisible({
      timeout: 20_000,
    });
    await captura(page, `05-ficha-hoja-${ancho}`);
    await page
      .getByRole("dialog", { name: "Hoja de laboratorio" })
      .getByRole("button", { name: "Cerrar" })
      .click();

    // Otra toma, más reciente y sin hoja: la Hb anterior deja de ser la vigente.
    await f.getByRole("button", { name: "Capturar laboratorios" }).click();
    await atajo(modal, "Hoy").click();
    await expect(modal.locator("input[data-bateria-campo]").first()).toBeFocused();
    await page.keyboard.type("11.2");
    await page.keyboard.press("Enter");
    await modal.getByRole("button", { name: "Guardar" }).click();
    await expect(modal).toBeHidden({ timeout: 30_000 });
    await expect(f.locator("[data-toma]")).toHaveCount(2);
    await expect(f.locator("[data-toma]").first()).toHaveText("Hoy");
    await expect(toma).toContainText("Hay uno más reciente");
    await expect(
      f.locator("[data-toma]").first().locator("xpath=ancestor::section[1]").getByRole("button", {
        name: "Agregar foto de la hoja",
      }),
    ).toBeVisible();
    await captura(page, `06-ficha-tomas-${ancho}`);
  });
}

test("capturas en oscuro (390 y 1440)", async ({ browser }) => {
  test.skip(!CAPTURAS, "solo con CAPTURAS_BATERIA=1");
  for (const ancho of [390, 1440] as const) {
    const ctx = await browser.newContext({
      viewport: { width: ancho, height: ancho === 390 ? 844 : 900 },
      colorScheme: "dark",
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    const s = await sembrarCensoIngreso();
    const { estanciaId } = await prepararRecienIngresado(s);
    await entrarComoResidente(page, s);
    await hastaElProtocolo(page, nssFicticio(), "Paciente Prueba Bateria Oscuro");
    await captura(page, `07-ingreso-pregunta-oscuro-${ancho}`);
    await atajo(actual(page), "Hoy").click();
    await expect(actual(page).locator("input[data-bateria-campo]").first()).toBeFocused();
    for (const v of ["9.4", "13", "182", "245"]) {
      await page.keyboard.type(v);
      await page.keyboard.press("Tab");
    }
    await captura(page, `08-ingreso-bateria-oscuro-${ancho}`);
    const f = await fichaEstudios(page, estanciaId, `Paciente Prueba Protocolo ${s.sufijo}`);
    await f.getByRole("button", { name: "Capturar laboratorios" }).click();
    const modal = page.getByRole("dialog", { name: "Capturar laboratorios" });
    await atajo(modal, "Ayer").click();
    await expect(modal.locator("input[data-bateria-campo]").first()).toBeFocused();
    await page.keyboard.type("12.1");
    await captura(page, `09-ficha-captura-oscuro-${ancho}`);
    await modal.getByRole("button", { name: "Guardar" }).click();
    await expect(modal).toBeHidden({ timeout: 30_000 });
    await captura(page, `10-ficha-tomas-oscuro-${ancho}`);
    await ctx.close();
  }
});

test("capturas en claro a 1440 del ingreso", async ({ page }) => {
  test.skip(!CAPTURAS, "solo con CAPTURAS_BATERIA=1");
  await page.setViewportSize({ width: 1440, height: 900 });
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  await hastaElProtocolo(page, nssFicticio(), "Paciente Prueba Bateria Claro");
  await captura(page, "01-ingreso-pregunta-1440");
  await atajo(actual(page), "Ayer").click();
  await expect(actual(page).locator("input[data-bateria-campo]").first()).toBeFocused();
  for (const v of ["12.4", "13.1", "245"]) {
    await page.keyboard.type(v);
    await page.keyboard.press("Enter");
  }
  await captura(page, "02-ingreso-bateria-1440");
});

test("iPhone (WebKit, 390 px), claro y oscuro: batería con hoja en la ficha", async ({
  baseURL,
}) => {
  test.skip(process.env.E2E_WEBKIT === "0", "E2E_WEBKIT=0");
  const navegador = await webkit.launch({ executablePath: webkit.executablePath() });
  try {
    for (const tema of ["light", "dark"] as const) {
      const s = await sembrarCensoIngreso();
      const { estanciaId } = await prepararRecienIngresado(s);
      const ctx = await navegador.newContext({
        ...devices["iPhone 13"],
        baseURL,
        colorScheme: tema,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      const page = await ctx.newPage();
      await page.goto(`/e/${await crearEnlacePersona(s.servicioId, s.residente)}`);
      // Se espera el destino final (no un paso intermedio que todavía redirige) y su carga:
      // navegar antes de que termine la redirección la interrumpe.
      await expect(page).toHaveURL(/\/(hoy|proteger)$/, { timeout: 20_000 });
      await page.waitForLoadState("load");
      if (/\/proteger$/.test(page.url())) {
        await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
        await page.getByLabel("PIN nuevo").fill("583920");
        await page.getByLabel("Escríbelo otra vez").fill("583920");
        await page.getByRole("button", { name: "Guardar PIN" }).click();
        await expect(page).toHaveURL(/\/hoy$/);
      }
      const sufijo = tema === "light" ? "claro" : "oscuro";
      const f = await fichaEstudios(page, estanciaId, `Paciente Prueba Protocolo ${s.sufijo}`);
      await f.getByRole("button", { name: "Capturar laboratorios" }).click();
      const modal = page.getByRole("dialog", { name: "Capturar laboratorios" });
      await atajo(modal, "Ayer").click();
      await modal.locator('input[data-bateria-campo="hb"]').fill("12.1");
      await modal.locator('input[data-bateria-campo="plaquetas"]').fill("182");
      const elegir = page.waitForEvent("filechooser");
      await modal.getByRole("button", { name: "Tomar foto" }).click();
      await (
        await elegir
      ).setFiles({
        name: "IMG_0002.jpg",
        mimeType: "image/jpeg",
        buffer: await fotoDeHoja(page),
      });
      await usarRecorte(page, { detectada: true });
      await expect(modal.getByText("Foto de la hoja lista")).toBeVisible();
      await captura(page, `11-iphone-captura-${sufijo}`);
      await modal.getByRole("button", { name: "Guardar" }).click();
      await expect(modal).toBeHidden({ timeout: 30_000 });
      const [b] = await bateriasDe(estanciaId);
      expect(fechaMeridaDe(b.tomado_en)).toBe(diaMerida(1));
      await expect(f.locator(`[data-toma="${b.id}"]`)).toHaveText("Ayer");
      await expect(f.getByRole("button", { name: /Ver la hoja de laboratorio/ })).toBeVisible({
        timeout: 20_000,
      });
      await captura(page, `12-iphone-tomas-${sufijo}`);
      await ctx.close();
    }
  } finally {
    await navegador.close();
  }
});
