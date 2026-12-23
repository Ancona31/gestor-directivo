import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { clienteDePruebas, haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import {
  entrarComoResidente,
  estanciaDe,
  irAlCensoTrasIngresar,
  nssFicticio,
  pendientesDe,
  prepararCirugia,
  sembrarCensoIngreso,
  estudioDeImagen,
} from "./apoyo/censo";
import { camasDelCatalogo } from "./apoyo/salidas";

/**
 * Ronda de correcciones de Piso del 2 de diciembre, bloque Ingresar (puntos 15, 20–25;
 * docs/decisiones/2026-12-02-ronda-de-correcciones-piso.md), contra el Supabase local con datos
 * ficticios:
 *   20 · laboratorios de hace tres meses (consulta externa) se capturan en el ingreso;
 *   21 · con «Radiografía» de la lesión marcada, el resumen no la anuncia y no nace pendiente;
 *   22 · paso de la cama: escribirla y las libres primero, lo de sin cama al final;
 *   23 · «Espera cama» (antes «Sin cama, se queda en urgencias»; k1: un toque por lugar) →
 *        «¿Desde qué hora está en urgencias?»;
 *   24 · cirugía mayor Sí/No con su explicación;
 *   25 · «Pedir Hb posquirúrgica» con lista corta (biometría hemática marcada) → el pendiente con lo
 *        pedido; «Ya tiene resultados» es lo discreto;
 *   15 · «Agregar pendiente» a la vista en la ficha, a un toque.
 * Capturas a 390 px en docs/capturas/c2-ingresar-correcciones/ solo con CAPTURAS_C2=1.
 * Sin dependencia de la hora del día: las horas se calculan relativas a ahora.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.CAPTURAS_C2 === "1";
const RAIZ = resolve(process.env.CAPTURAS_DIR ?? "docs/capturas/c2-ingresar-correcciones");

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const atajo = (zona: Locator, n: "Hoy" | "Ayer" | "Antier" | "Otra fecha") =>
  zona.getByRole("radio", { name: n, exact: true });

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

/** AAAA-MM-DD de hace n días (el día exacto no importa: la prueba mira meses, no horas). */
const haceDias = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
/** HH:MM de hace una hora en la pared de la unidad de prueba (UTC−6, sin horario de verano). */
const haceUnaHora = () =>
  new Date(Date.now() - 3_600_000 - 6 * 3_600_000).toISOString().slice(11, 16);

async function baterias(estanciaId: string) {
  const { data } = await clienteDePruebas()
    .from("baterias_laboratorio")
    .select("id, tomado_en")
    .eq("estancia_id", estanciaId);
  return data ?? [];
}

test("urgencias: cama primero, sin cama con la hora, labs de tres meses y radiografía marcada", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["101", "102"]);
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  const nombre = `Paciente Prueba Ronda Ingreso ${s.sufijo}`;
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
  // 21 (1129) · La radiografía de la lesión la cierra su foto: solo la AP basta (sin lateral no
  // queda pendiente).
  await estudioDeImagen(page, "ap");

  // 22 · Escríbela y las libres primero; lo de sin cama, al final y en un solo botón.
  await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
  await expect(actual(page).locator('[data-cama="101"]')).toBeVisible();
  const y = async (l: Locator) => (await l.boundingBox())!.y;
  const escrita = actual(page).locator("input[data-campo='cama']");
  const libre = actual(page).locator('[data-cama="101"]');
  const sinCama = opcion(page, /^Espera cama en urgencias/);
  expect(await y(escrita)).toBeLessThan(await y(libre));
  expect(await y(libre)).toBeLessThan(await y(sinCama));
  // k1-espera-cama: un toque por lugar (urgencias, recuperación, otro), urgencias primero.
  await expect(actual(page).getByRole("button", { name: /^Espera cama en / })).toHaveCount(3);
  await captura(page, "01-cama-390");

  // 23 · Un toque, y la pregunta de la hora.
  await sinCama.click();
  await expect(pregunta(page)).toHaveText("¿Desde qué hora está en urgencias?");
  await expect(opcion(page, /^Acaba de llegar/)).toBeVisible();
  await opcion(page, /^Poner la hora/).click();
  await embudo(page).getByLabel("Llegó a urgencias", { exact: true }).fill(haceUnaHora());
  await expect(opcion(page, /^No se sabe la hora/)).toBeVisible();
  await captura(page, "02-sin-cama-hora-390");
  await opcion(page, "Continuar").click();

  await opcion(page, /No, ninguna/).click();
  await opcion(page, /Sin alergias conocidas/).click();
  await opcion(page, /No toma/).click();
  await opcion(page, /^Sí, se va a operar/).click();
  await expect(pregunta(page)).toHaveText("¿Requiere material de osteosíntesis?");
  await opcion(page, /^No requiere material/).click();
  await expect(pregunta(page)).toHaveText("¿Ya tiene laboratorios?");

  // 20 · Laboratorios de hace tres meses: se aceptan (antes, «no corresponde a este internamiento»).
  await atajo(actual(page), "Otra fecha").click();
  await expect(pregunta(page)).toHaveText("Resultados de laboratorio");
  const dia = actual(page).locator("input[data-bateria-dia]");
  // El mínimo del selector: dos años antes del ingreso (antes, 30 días).
  const minimo = (await dia.getAttribute("min")) ?? "";
  expect(minimo).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(Date.parse(minimo)).toBeLessThan(Date.parse(haceDias(700)));
  await dia.fill(haceDias(92));
  await actual(page).locator('input[data-bateria-campo="hb"]').fill("12.4");
  await actual(page).locator('input[data-bateria-campo="tp"]').fill("13");
  await actual(page).locator('input[data-bateria-campo="plaquetas"]').fill("245");
  await opcion(page, "Siguiente").click();
  await expect(actual(page).getByRole("alert")).toHaveCount(0);
  await expect(pregunta(page)).toHaveText("¿Qué estudios ya tiene?");

  // 21 · Con la foto de la lesión, ni el resumen ni la base la dejan pendiente.
  await expect(opcion(page, /^Radiografía/)).toHaveCount(0);
  await opcion(page, /^Electrocardiograma/).click();
  // Desde 0598 la VPO y la VPA son casillas de esta pantalla: sin marcar, «Listo» lleva al resumen.
  await opcion(page, "Listo").click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(actual(page).getByText(/radiografía de la lesión/i)).toHaveCount(0);
  await expect(
    actual(page)
      .getByText(/Tele de tórax/)
      .first(),
  ).toBeVisible();
  await expect(actual(page).locator("#s-cama")).toContainText("llegó");
  await opcion(page, "Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);

  const e = (await estanciaDe(nss, s.unidadId))!.estancias![0] as { id: string };
  const tipos = (await pendientesDe(e.id)).map((x) => x.tipo);
  expect(tipos).not.toContain("rx_lesion");
  expect(tipos).not.toContain("ecg");
  expect(tipos).toContain("rx_torax");
  const b = await baterias(e.id);
  expect(b).toHaveLength(1);
  expect(Date.now() - Date.parse(b[0].tomado_en)).toBeGreaterThan(90 * 86_400_000);

  // 15 · En la ficha, «Agregar pendiente» a la vista y a un toque. En el teléfono la placa va
  // arriba (Ángel, 18 dic: identificación, placas y luego el botón azul con las acciones) y aun
  // así, al abrir, el botón se ve entero sin desplazar.
  await page.goto(`/censo?paciente=${e.id}`);
  await page.waitForLoadState("load");
  const ficha = page.getByRole("dialog", { name: nombre, exact: true });
  const agregar = ficha.getByRole("button", { name: "Agregar pendiente" });
  await expect(agregar).toHaveCount(1);
  await expect(agregar).toBeInViewport({ ratio: 1 });
  await expect(ficha.locator("[data-cuerpo-tarjeta]")).toHaveJSProperty("scrollTop", 0);
  const placas = ficha.locator("[data-placas-tarjeta]");
  await expect(placas).toBeInViewport();
  expect((await placas.boundingBox())!.y).toBeLessThan((await agregar.boundingBox())!.y);
  await captura(page, "05-ficha-agregar-pendiente-390");
  await agregar.click();
  await expect(page.getByRole("dialog", { name: "Agregar pendiente" })).toBeVisible();
});

test("posquirúrgico: cirugía mayor explicada y «Pedir Hb posquirúrgica» con lo pedido", async ({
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

  // 24 · Cada opción con su explicación breve.
  await expect(pregunta(page)).toHaveText("¿Fue cirugía mayor?");
  await expect(opcion(page, /Sí, cirugía mayor/)).toContainText(
    "Cirugía grande que probablemente requiera internamiento para seguimiento",
  );
  await expect(opcion(page, /^No/)).toContainText("Cirugía pequeña que egresa pronto");
  await captura(page, "03-cirugia-mayor-390");
  await opcion(page, /Sí, cirugía mayor/).click();

  // 25 · Lo principal es pedirla; la biometría hemática ya viene marcada.
  await expect(pregunta(page)).toHaveText("Hemoglobina posquirúrgica");
  await expect(opcion(page, "Biometría hemática")).toHaveAttribute("aria-pressed", "true");
  for (const n of ["Química sanguínea", "Electrolitos", "Tiempos de coagulación", "Otro"])
    await expect(opcion(page, n)).toHaveAttribute("aria-pressed", "false");
  await expect(actual(page).getByRole("button", { name: "Ya tiene resultados" })).toBeVisible();
  await opcion(page, "Química sanguínea").click();
  await opcion(page, "Otro").click();
  await embudo(page).getByLabel("¿Qué otro?").fill("Ferritina");
  await captura(page, "04-hb-posqx-390");
  // No bloquea: «Pedir Hb posquirúrgica» siempre avanza.
  await opcion(page, "Pedir Hb posquirúrgica").click();
  await expect(pregunta(page)).toHaveText("¿Pidieron algún laboratorio especial?");
  await opcion(page, /^Ninguno/).click();
  await opcion(page, /^Prealta/).click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(embudo(page).locator("#s-hbpq")).toContainText(
    "Se pedirá: Biometría hemática, Química sanguínea, Ferritina",
  );
  await expect(
    embudo(page).getByText("Hb posquirúrgica: biometría hemática, química sanguínea y Ferritina"),
  ).toBeVisible();
  await opcion(page, "Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);
  const e = (await estanciaDe(cx.nss, s.unidadId))!.estancias!.find((x) => !x.egreso_en)!;
  const hb = (await pendientesDe(e.id)).find((x) => x.tipo === "hb_posquirurgica");
  expect(hb?.descripcion).toBe("biometría hemática, química sanguínea y Ferritina");
});
