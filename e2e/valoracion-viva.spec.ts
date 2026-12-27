import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { dispositivoDe, haySupabase, ipDePrueba, psql, sembrarPersonas } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { camasDelCatalogo, pacienteEn } from "./apoyo/salidas";

/**
 * Entregas 3 y 4 de docs/propuestas/flujo-valoraciones-preoperatorias.md: el «No apto» ya no se
 * pierde y la valoración cambia de dueño. Los tres recorridos con datos ficticios:
 *  A. Interna: no apto por glucosa → pidió laboratorio e indicaciones → vuelve sola a «Solicitar
 *     revaloración», con la 4-30-200 ya redactada; se vuelve a pedir y la lista de pendientes y su
 *     PDF abren. En cada paso la lista dice lo mismo que la tarjeta (1303) y «Imprimir solicitudes»
 *     la ofrece solo cuando toca pedirla.
 *  B. Interna pasa la VPO a Cardiología; Cardiología pide ecocardiograma (4-30-200 a
 *     Electrodiagnóstico) y enzimas cardiacas.
 *  C. Anestesiología: VPA no apta por infección → antibiótico y que mejore; «Deshacer».
 * Con CAPTURAS_V2=1 además guarda las capturas (390 y 1280) en docs/capturas/v2-no-apto/.
 */
test.skip(!haySupabase, "Requiere el Supabase local");
test.setTimeout(240_000);
const CAPTURAS = Boolean(process.env.CAPTURAS_V2);
const DIR = resolve("docs/capturas/v2-no-apto");
if (CAPTURAS) mkdirSync(DIR, { recursive: true });

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const boton = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const continuar = (page: Page) => page.locator("#f-ok").filter({ visible: true }).first();

/** Decisión del 3 dic (a): tras el motivo, «¿Algún dato que lo complete?» es opcional. */
async function sinDato(page: Page) {
  await expect(pregunta(page)).toHaveText("¿Algún dato que lo complete?");
  await continuar(page).click();
}

function uuid(v: string) {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error("id inválido");
  return v;
}

// Lo que se hace «por fuera» (otro residente, en su celular) mientras el navegador sigue con su
// sesión: un solo dispositivo por servicio (cada enlace se canjea una vez).
const dispositivos = new Map<string, ReturnType<typeof dispositivoDe>>();
async function rpc(s: ServicioCenso, nombre: string, args: Record<string, unknown>) {
  if (!dispositivos.has(s.servicioId)) {
    const otro = `Residente Dos E2E ${s.sufijo}`;
    sembrarPersonas(s.unidadId, s.servicioId, [{ tipo: "residente", nombre: otro, grado: "R1" }]);
    dispositivos.set(s.servicioId, dispositivoDe(s.servicioId, otro));
  }
  const c = await dispositivos.get(s.servicioId)!;
  const { data, error } = await c.schema("app").rpc(nombre as never, args as never);
  if (error) throw new Error(`${nombre}: ${error.message}`);
  return data as unknown;
}

const abierto = (estanciaId: string, tipo: string, extra = "") =>
  psql(`select id from public.pendientes where estancia_id = '${uuid(estanciaId)}'
         and tipo = '${tipo}' and estado = 'abierto' ${extra} order by creado_en limit 1`);

/** Abre la ficha y toca el renglón del pendiente. */
async function tocarPendiente(page: Page, estanciaId: string, pendienteId: string) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
  const fila = page.locator(`[id="pendiente-${uuid(pendienteId)}"]`).filter({ visible: true });
  await expect(fila.first()).toBeVisible({ timeout: 20_000 });
  await fila.first().click();
}

/**
 * La lista de pendientes: el renglón de la valoración dice lo mismo que su tarjeta (1303) y
 * «Imprimir solicitudes» la ofrece (o no).
 */
async function enLaLista(
  page: Page,
  pendienteId: string,
  /** `circulo`: lo que sigue, que ahora es el nombre del círculo (26-dic). */
  o: {
    paciente: string;
    dice: string[];
    noDice: string[];
    circulo: string;
    seImprime: string | null;
  },
) {
  const fila = page.locator(`[data-pedido-hoy="${uuid(pendienteId)}"]`).first();
  await expect(async () => {
    await page.goto("/pendientes");
    for (const t of o.dice) await expect(fila).toContainText(t, { timeout: 5_000 });
  }).toPass({ timeout: 40_000 });
  for (const t of o.noDice) await expect(fila).not.toContainText(t);
  await expect(fila.locator("[data-circulo]")).toHaveAccessibleName(new RegExp(`^${o.circulo}: `));
  const documentos = page.getByRole("button", { name: "Imprimir y compartir" });
  await esperarHidratacion(documentos);
  const hoja = page.getByRole("dialog", { name: "Imprimir solicitudes" });
  await expect(async () => {
    if (!(await hoja.isVisible())) {
      await documentos.click();
      await page.getByRole("menuitem", { name: "Imprimir solicitudes" }).click({ timeout: 2_000 });
    }
    await expect(hoja).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  // Hay otras por imprimir (el protocolo): la hoja ya cargó.
  const filas = hoja.locator("[data-solicitudes-por-imprimir] li");
  await expect(filas.first()).toBeVisible();
  // La valoración, no lo que cuelga de ella («… · Para la VPO»).
  const suVpo = filas
    .filter({ hasText: o.paciente })
    .filter({ hasText: /VPO en espera|revaloración|valoración preoperatoria/ });
  await expect(suVpo).toHaveCount(o.seImprime ? 1 : 0);
  if (o.seImprime) await expect(suVpo).toContainText(o.seImprime);
  await page.keyboard.press("Escape");
}

/** Desde «¿Cómo salió?» de la valoración: «No apto» abre el embudo. */
async function noApto(page: Page, estanciaId: string, pendienteId: string) {
  await tocarPendiente(page, estanciaId, pendienteId);
  await page.getByRole("dialog").getByRole("button", { name: "No apto", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/censo/${estanciaId}/valoracion\\?pendiente=`));
  await expect(pregunta(page)).toHaveText("¿Por qué no es apto?", { timeout: 20_000 });
}

async function escenario() {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["201", "202", "203"]);
  const a = await pacienteEn(s, {
    nombre: "Paciente Prueba Glucosa",
    cama: "201",
    protocolo: true,
  });
  const b = await pacienteEn(s, { nombre: "Paciente Prueba Cardio", cama: "202", protocolo: true });
  const c = await pacienteEn(s, {
    nombre: "Paciente Prueba Via Aerea",
    cama: "203",
    protocolo: true,
  });
  // La valoración ya se pidió (su 4-30-200 entregada): está en «Revisar si ya valoró».
  for (const [x, t] of [
    [a, "vpo"],
    [b, "vpo"],
    [c, "vpa"],
  ] as const)
    await rpc(s, "fn_pendiente_solicitar", { p_pendiente: abierto(x.estanciaId, t) });
  return { s, a, b, c };
}

for (const [ancho, alto] of [
  [390, 844],
  [1280, 860],
] as const) {
  // Sin capturas basta un ancho: el de teléfono.
  if (!CAPTURAS && ancho !== 390) continue;
  test(`la valoración no se suelta: tres recorridos (${ancho})`, async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: ancho, height: alto },
      deviceScaleFactor: ancho === 390 ? 2 : 1,
      colorScheme: "light",
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    const foto = async (n: string) => {
      if (!CAPTURAS) return;
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${DIR}/${ancho}-${n}.png` });
    };
    const e = await escenario();
    await entrarComoResidente(page, e.s);

    // ── A. Interna, no apto por glucosa ───────────────────────────────────────
    const vpoA = abierto(e.a.estanciaId, "vpo");
    await noApto(page, e.a.estanciaId, vpoA);
    await foto("01-por-que-no-es-apto");
    await boton(page, /^Glucosa descontrolada/).click();
    await sinDato(page);
    await expect(pregunta(page)).toHaveText("¿Qué sigue?");
    await foto("02-que-sigue");
    await boton(page, /^Pidió algo y vuelve a valorar/).click();
    await expect(pregunta(page)).toHaveText("¿Qué pidió?");
    await boton(page, /^Laboratorios/).click();
    await boton(page, /^Ajustar indicaciones o tratamiento/).click();
    await foto("03-que-pidio");
    await continuar(page).click();
    await expect(pregunta(page)).toHaveText("¿Qué laboratorios?");
    await boton(page, /^Glucosa central$/).click();
    await expect(pregunta(page)).toHaveText("¿Qué indicaciones?");
    await page.getByRole("dialog").getByLabel("Indicaciones").fill("Esquema de insulina");
    await continuar(page).click();
    const resumen = page.locator("[data-esto-va-a-pasar]");
    await expect(resumen).toContainText("La VPO sigue abierta, en espera de lo que pidió.");
    await expect(resumen).toContainText("«Solicitar revaloración a Medicina interna»");
    await foto("04-esto-va-a-pasar");
    await page.locator("#f-confirm").click();
    await expect(page.locator("[data-barra-sigue]")).toContainText("VPO no apta · sigue viva", {
      timeout: 20_000,
    });
    // La madre sigue abierta, con sus hijos colgados.
    expect(psql(`select estado from public.pendientes where id = '${vpoA}'`)).toBe("abierto");
    const lab = abierto(e.a.estanciaId, "lab_especial", "and datos->>'para' = 'vpo'");
    const ind = abierto(e.a.estanciaId, "otro", "and datos->>'para' = 'vpo'");
    expect(lab).toMatch(/^[0-9a-f-]{36}$/);
    expect(ind).toMatch(/^[0-9a-f-]{36}$/);
    // La ficha: la VPO dice dónde está; el paciente, «En evolución · no apto (VPO)».
    await page.goto(`/censo?paciente=${e.a.estanciaId}`);
    await page.waitForLoadState("load");
    const madre = page.locator(`[id="pendiente-${vpoA}"]`).filter({ visible: true }).first();
    await expect(madre).toContainText("VPO en espera de:", { timeout: 20_000 });
    await expect(madre).toContainText("Glucosa central");
    await expect(madre).toContainText("No apto: Glucosa descontrolada");
    await expect(page.getByText("no apto (VPO)").filter({ visible: true }).first()).toBeVisible();
    await foto("05-ficha-vpo-en-espera");
    // La hoja del hilo: qué falta y, discreto, «Todavía no está en condiciones».
    await madre.click();
    await expect(page.locator("[data-hoja-hilo='espera']")).toBeVisible();
    await expect(page.locator("[data-espera]")).toHaveCount(2);
    await expect(page.locator("[data-todavia-no]")).toBeVisible();
    await foto("06-hoja-del-hilo");
    await page.keyboard.press("Escape");
    // La lista dice lo mismo que la tarjeta: en espera, no «falta recabar»; y no se imprime.
    const enTelefono = ancho === 390;
    if (enTelefono)
      await enLaLista(page, vpoA, {
        paciente: "Paciente Prueba Glucosa",
        dice: ["VPO en espera de:", "Glucosa central", "No apto: Glucosa descontrolada"],
        circulo: "Ver",
        noDice: ["falta recabar", "Falta pedir"],
        seImprime: null,
      });
    // Se cumple lo pedido: vuelve sola, con la 4-30-200 redactada.
    await rpc(e.s, "fn_capturar_bateria", {
      p_estancia: e.a.estanciaId,
      p_tomado_en: new Date().toISOString(),
      p_clave_idempotencia: randomUUID(),
      p_fijos: { glucosa: 118 },
      p_pendiente: lab,
    });
    await rpc(e.s, "fn_resolver_pendiente", { p_pendiente: ind, p_nota: "Indicado" });
    await tocarPendiente(page, e.a.estanciaId, vpoA);
    await expect(page.locator("[data-captura-formato]").filter({ visible: true })).toContainText(
      "En VPO previa se consideró no apto por: Glucosa descontrolada. Se cumplió con lo solicitado: glucosa 118 mg/dL.",
      { timeout: 20_000 },
    );
    await expect(page.locator("[data-aparte-solicitud]")).toHaveText(
      "Todavía no está en condiciones",
    );
    await foto("07-revaloracion-redactada");
    await page.keyboard.press("Escape");
    await page.goto(`/censo?paciente=${e.a.estanciaId}`);
    await expect(
      page.locator(`[id="pendiente-${vpoA}"]`).filter({ visible: true }).first(),
    ).toContainText("Con todo lo pedido · a la espera de revaloración", { timeout: 20_000 });
    await foto("08-ficha-solicitar-revaloracion");
    // Y la lista: toca pedir la revaloración, y «Imprimir solicitudes» la ofrece.
    if (enTelefono)
      await enLaLista(page, vpoA, {
        paciente: "Paciente Prueba Glucosa",
        dice: [
          "Solicitar revaloración a Medicina interna (VPO)",
          "Con todo lo pedido · a la espera de revaloración · Falta pedir",
        ],
        noDice: ["falta recabar", "en espera de:"],
        circulo: "Imprimir",
        seImprime: "Solicitar revaloración a Medicina interna (VPO)",
      });
    // Se vuelve a pedir (1296): la lista de pendientes y su PDF abren, con la solicitud nueva.
    await rpc(e.s, "fn_pendiente_solicitar", { p_pendiente: vpoA });
    expect(
      Number(
        psql(`select count(*) from public.pendiente_solicitudes
               where pendiente_id = '${uuid(vpoA)}' and deshecha_en is null`),
      ),
    ).toBe(2);
    await page.goto("/pendientes");
    await expect(page.getByRole("heading", { name: "Pendientes", exact: true })).toBeVisible();
    await expect(
      page.locator(`[data-pedido-hoy="${vpoA}"]`).first().locator('[data-tiempo-hoy="recabar"]'),
    ).toContainText("falta recabar", { timeout: 20_000 });
    const pdf = await page.request.get("/api/pendientes-de-hoy/impreso");
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toContain("application/pdf");

    // ── B. Interna pasa la VPO a Cardiología; Cardiología pide eco y enzimas ──
    const vpoB = abierto(e.b.estanciaId, "vpo");
    await noApto(page, e.b.estanciaId, vpoB);
    await boton(page, /^Cardiopatía por estudiar/).click();
    await sinDato(page);
    await boton(page, /^Pidió valoración por otro servicio/).click();
    await expect(pregunta(page)).toHaveText("¿A qué servicio?");
    await foto("09-a-que-servicio");
    await boton(page, /^Cardiología/).click();
    await expect(page.locator("[data-esto-va-a-pasar]")).toContainText(
      "La VPO pasa a Cardiología y ya no regresa a Medicina interna.",
    );
    await page.locator("#f-confirm").click();
    await expect(page.locator("[data-barra-sigue]")).toContainText("pasa a Cardiología", {
      timeout: 20_000,
    });
    // Ya es de Cardiología: se pide y Cardiología contesta.
    await rpc(e.s, "fn_pendiente_solicitar", { p_pendiente: vpoB });
    await noApto(page, e.b.estanciaId, vpoB);
    await expect(actual(page)).toContainText("Lo que dice la nota de Cardiología.");
    await boton(page, /^Cardiopatía por estudiar/).click();
    await sinDato(page);
    await boton(page, /^Pidió algo y vuelve a valorar/).click();
    await boton(page, /^Laboratorios/).click();
    await boton(page, /^Un estudio/).click();
    await continuar(page).click();
    await boton(page, /^Enzimas cardiacas$/).click();
    await expect(pregunta(page)).toHaveText("¿Qué estudio?");
    await boton(page, /^Ecocardiograma/).click();
    await expect(page.locator("[data-esto-va-a-pasar]")).toContainText(
      "Nace: Ecocardiograma · 4-30-200 a electrodiagnóstico",
    );
    await foto("10-cardiologia-pide-eco");
    await page.locator("#f-confirm").click();
    await expect(page.locator("[data-barra-sigue]")).toBeVisible({ timeout: 20_000 });
    expect(
      psql(`select datos->>'servicio' from public.pendientes
             where estancia_id = '${uuid(e.b.estanciaId)}' and tipo = 'estudio_gabinete' and estado = 'abierto'`),
    ).toBe("Electrodiagnóstico");
    expect(
      psql(`select string_agg(valoro, ',' order by creado_en) from public.valoraciones
             where estancia_id = '${uuid(e.b.estanciaId)}' and anulado_en is null`),
    ).toBe("Medicina interna,Cardiología");

    // ── C. VPA no apta por infección: la revalora Anestesiología; «Deshacer» ──
    const vpaC = abierto(e.c.estanciaId, "vpa");
    await noApto(page, e.c.estanciaId, vpaC);
    await boton(page, /^Infección de vías respiratorias/).click();
    await sinDato(page);
    // La VPA no se pasa a otro servicio.
    await expect(boton(page, /^Pidió valoración por otro servicio/)).toHaveCount(0);
    await boton(page, /^Pidió algo y vuelve a valorar/).click();
    await boton(page, /^Que mejore el paciente/).click();
    await boton(page, /^Ajustar indicaciones o tratamiento/).click();
    await continuar(page).click();
    await page.getByRole("dialog").getByLabel("Indicaciones").fill("Antibiótico 7 días");
    await continuar(page).click();
    await expect(page.locator("[data-esto-va-a-pasar]")).toContainText(
      "Nace: Revisar si ya está en condiciones",
    );
    await page.locator("#f-confirm").click();
    const barra = page.locator("[data-barra-sigue]");
    await expect(barra).toContainText("VPA no apta · sigue viva", { timeout: 20_000 });
    await foto("11-sigue-con-deshacer");
    expect(
      Number(
        psql(`select count(*) from public.pendientes
                         where estancia_id = '${uuid(e.c.estanciaId)}' and tipo = 'en_condiciones' and estado = 'abierto'`),
      ),
    ).toBe(1);
    await barra.getByRole("button", { name: "Deshacer" }).click();
    await expect(barra).toContainText("Se deshizo", { timeout: 20_000 });
    // Lo que nadie había pedido se cancela; la VPA vuelve a «Revisar si ya valoró».
    expect(
      Number(
        psql(`select count(*) from public.pendientes
                         where estancia_id = '${uuid(e.c.estanciaId)}' and tipo = 'en_condiciones' and estado = 'abierto'`),
      ),
    ).toBe(0);
    expect(psql(`select estado from public.pendientes where id = '${vpaC}'`)).toBe("abierto");
    expect(
      Number(
        psql(`select count(*) from public.valoracion_vueltas
                    where estancia_id = '${uuid(e.c.estanciaId)}' and anulada_en is null`),
      ),
    ).toBe(0);
    await ctx.close();
  });
}
