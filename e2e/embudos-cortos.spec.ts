import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { abrirSeccion } from "./apoyo/secciones";
import { clienteDePruebas, haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import {
  entrarComoResidente,
  estanciaDe,
  nssFicticio,
  pendientesDe,
  sembrarCensoIngreso,
  type ServicioCenso,
  estudioDeImagen,
} from "./apoyo/censo";
import { estancia, pacienteEn, pendientesAbiertos } from "./apoyo/salidas";

/**
 * Embudos cortos (entrevista del 2 de diciembre, puntos 6–9 y 21; mesa de Piso, paquetes 1 y 2),
 * contra el Supabase local con datos ficticios, a 390 px. Los toques se cuentan desde la ficha
 * abierta (como el recorrido de la mesa, docs/propuestas/mesa/02-piso.md):
 *   salir de la unidad (unidad escrita)  antes 8 → ahora 5
 *   egreso de un listo para alta         antes 4 → ahora 2
 *   actualizar hoy                       antes 3 → ahora 2
 *   «Sigue igual» desde la lista         antes 4 → ahora 1
 * El último toque guarda; la barra «Sigue» trae «Deshacer» (que revierte en la base) y UN botón
 * con lo siguiente. Sin «Revisa y confirma» ni «Listo» en esos tres. Los demás egresos conservan
 * la revisión. Ingreso: «Ir al resumen» como botón claro, TAC o RM cierran «Radiografía de la
 * lesión», y al terminar un solo botón («Completar protocolo · faltan N» o «Listo»).
 * Capturas en docs/capturas/e3-embudos-cortos/ solo con CAPTURAS_E3=1. Sin dependencia de la hora.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 } });
test.describe.configure({ timeout: 150_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.CAPTURAS_E3 === "1";
const RAIZ = resolve(process.env.CAPTURAS_DIR ?? "docs/capturas/e3-embudos-cortos");
async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const barra = (page: Page) => page.locator("[data-barra-sigue]:visible");
const resultado = (page: Page) => page.locator("[data-prueba=resultado-salida]:visible");
const ficha = (page: Page, nombre: string) =>
  page.getByRole("dialog", { name: nombre, exact: true });

/** Cuenta los toques del camino y vigila que no aparezca «Revisa y confirma». */
class Medidor {
  toques = 0;
  pantallas = new Set<string>();
  constructor(private readonly page: Page) {}
  async toca(l: Locator) {
    await expect(l).toBeEnabled();
    const p = await pregunta(this.page)
      .textContent({ timeout: 300 })
      .catch(() => null);
    if (p) this.pantallas.add(p);
    await l.click();
    this.toques++;
  }
}

async function abrirFicha(page: Page, estanciaId: string, nombre: string) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
  await expect(ficha(page, nombre).getByRole("heading").first()).toBeVisible();
}

async function actualizacionesDe(estanciaId: string) {
  const { data } = await clienteDePruebas()
    .from("pendiente_actualizaciones")
    .select("id, valor, origen, anulada_en, anulada_por, creado_por")
    .eq("estancia_id", estanciaId)
    .order("secuencia");
  return (data ?? []) as {
    id: string;
    valor: string | null;
    origen: string | null;
    anulada_en: string | null;
    anulada_por: string | null;
    creado_por: string | null;
  }[];
}

async function salidasDe(estanciaId: string) {
  const { data } = await clienteDePruebas()
    .from("salidas_de_unidad")
    .select("id, destino, cierre")
    .eq("estancia_id", estanciaId);
  return (data ?? []) as { id: string; destino: string; cierre: string | null }[];
}

async function personalId(nombre: string, servicioId: string) {
  const { data } = await clienteDePruebas()
    .from("personal")
    .select("id")
    .eq("servicio_id", servicioId)
    .eq("nombre_completo", nombre)
    .single();
  return (data as { id: string }).id;
}

let s: ServicioCenso;
test.beforeEach(async () => {
  s = await sembrarCensoIngreso();
});

test("acciones de la ficha a la mano: Sale de la unidad y Egresar bajo el botón azul", async ({
  page,
}) => {
  const nombre = `Paciente Prueba Acciones ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "301", pendientes: ["curacion"] });
  await entrarComoResidente(page, s);
  await abrirFicha(page, estanciaId, nombre);
  const f = ficha(page, nombre);
  const grupo = f.getByRole("group", { name: "Acciones del paciente" });
  await expect(grupo).toBeInViewport();
  await expect(grupo.getByRole("button", { name: "Agregar pendiente" })).toBeInViewport();
  await expect(grupo.getByRole("link", { name: "Sale de la unidad" })).toBeInViewport();
  await expect(grupo.getByRole("link", { name: "Egresar" })).toBeInViewport();
  // Una sola acción principal (relleno azul): la de «qué sigue». Las de la fila son secundarias.
  // Se cuentan botones y enlaces: la tarjeta muestra todos sus bloques y el azul sólido también
  // pinta marcas que no son acciones (medidores, casillas palomeadas).
  await expect(
    f.locator("[data-ficha-tarjeta] :is(button, a).bg-acento-solido:not(.sr-only):visible"),
  ).toHaveCount(1);
  // Ya no se repiten dentro de «Más».
  await f.getByRole("button", { name: "Abrir todo" }).click();
  await expect(f.getByRole("link", { name: "Sale de la unidad" })).toHaveCount(1);
  await expect(f.getByRole("link", { name: "Egresar" })).toHaveCount(1);
  await page.getByRole("button", { name: "Abrir todo" }).first().click();
  await captura(page, "01-ficha-acciones-390");
});

test("salir de la unidad: 5 toques sin teclado de más, sin revisión ni Listo; Deshacer en la base", async ({
  page,
}) => {
  const nombre = `Paciente Prueba Sale ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "302", pendientes: ["curacion"] });
  await entrarComoResidente(page, s);
  await abrirFicha(page, estanciaId, nombre);
  const m = new Medidor(page);
  await m.toca(ficha(page, nombre).getByRole("link", { name: "Sale de la unidad" }));
  await expect(pregunta(page)).toHaveText("¿A qué unidad va?");
  await embudo(page).getByRole("textbox").first().fill("HGZ 1");
  await m.toca(opcion(page, "Continuar"));
  await m.toca(opcion(page, /^Estudio/));
  await m.toca(opcion(page, /^Ahora/));
  await expect(pregunta(page)).toHaveText("¿Se guarda su cama?");
  await expect(embudo(page).getByText(/sin revisión/)).toBeVisible();
  await captura(page, "02-salida-ultima-pregunta-390");
  await m.toca(opcion(page, /^Se guarda/));
  // Guardó al último toque: de regreso en la ficha con la barra.
  await expect(resultado(page)).toHaveText("Fuera de la unidad");
  await expect(page).toHaveURL(/\/censo\?paciente=/);
  expect(m.toques, "salir de la unidad").toBe(5);
  expect([...m.pantallas]).not.toContain("Revisa y confirma");
  await expect(page.getByRole("button", { name: "Listo" })).toHaveCount(0);
  await expect(barra(page).getByRole("button", { name: "Deshacer" })).toBeVisible();
  await captura(page, "03-salida-barra-deshacer-390");
  const [salida] = await salidasDe(estanciaId);
  expect(salida.destino).toBe("HGZ 1");
  expect(salida.cierre).toBeNull();
  // Deshacer: la base la cierra como deshecha (no se borra).
  await barra(page).getByRole("button", { name: "Deshacer" }).click();
  await expect(resultado(page)).toHaveText("Sigue en la unidad");
  await expect.poll(async () => (await salidasDe(estanciaId))[0]?.cierre).toBe("deshecho");
});

test("egreso de un listo para alta: 2 toques, Deshacer en la base y Volver a Hoy", async ({
  page,
}) => {
  const nombre = `Paciente Prueba Egreso Corto ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "303", estado: "listo_para_alta" });
  await entrarComoResidente(page, s);
  await abrirFicha(page, estanciaId, nombre);
  const m = new Medidor(page);
  await m.toca(
    ficha(page, nombre)
      .getByRole("link", { name: /^Egresar/ })
      .first(),
  );
  await expect(pregunta(page)).toHaveText("¿Cómo se va?");
  await expect(embudo(page).getByText(/sin revisión/)).toBeVisible();
  await captura(page, "04-egreso-una-pregunta-390");
  await m.toca(opcion(page, /^Por sus medios/));
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  expect(m.toques, "egreso de listo para alta").toBe(2);
  expect([...m.pantallas]).not.toContain("Revisa y confirma");
  await expect(barra(page)).toContainText("cama 303 libre");
  let e = await estancia(estanciaId);
  expect(e?.egreso_tipo).toBe("alta");
  expect(e?.egreso_medio).toBe("propios_medios");
  // Ya no está en el censo: lo que sigue es volver a Hoy.
  await expect(barra(page).getByRole("button", { name: "Volver a Resumen" })).toBeVisible();
  await captura(page, "05-egreso-barra-deshacer-390");
  await barra(page).getByRole("button", { name: "Deshacer" }).click();
  await expect(resultado(page)).toHaveText("Sigue en el censo");
  e = await estancia(estanciaId);
  expect(e?.egreso_en).toBeNull();
  await captura(page, "06-egreso-deshecho-390");
});

test("egreso que no es de listo para alta: conserva «Revisa y confirma»", async ({ page }) => {
  const nombre = `Paciente Prueba Egreso Largo ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, {
    nombre,
    cama: "304",
    estado: "en_evolucion",
    motivo: "Manejo médico",
  });
  const listo = `Paciente Prueba Defuncion ${s.sufijo}`;
  const b = await pacienteEn(s, { nombre: listo, cama: "305", estado: "listo_para_alta" });
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${estanciaId}/egreso`);
  await opcion(page, /^Alta/).click();
  await opcion(page, /^Por sus medios/).click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  // Desde un listo para alta, cambiar a defunción también pide revisión.
  await page.goto(`/censo/${b.estanciaId}/egreso`);
  await actual(page)
    .getByRole("button", { name: /cambiar tipo de egreso/ })
    .click();
  await opcion(page, /^Defunción/).click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  expect((await estancia(b.estanciaId))?.egreso_en).toBeNull();
});

test("actualizar hoy: 2 toques y Deshacer que anula en la base", async ({ page }) => {
  const nombre = `Paciente Prueba Actualizar Corto ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, {
    nombre,
    cama: "306",
    estado: "en_evolucion",
    motivo: "Manejo médico",
  });
  await entrarComoResidente(page, s);
  await abrirFicha(page, estanciaId, nombre);
  const m = new Medidor(page);
  await m.toca(
    ficha(page, nombre)
      .getByRole("link", { name: /^Actualizar hoy/ })
      .first(),
  );
  await expect(pregunta(page)).toHaveText("¿Cómo sigue hoy?");
  await m.toca(opcion(page, /^Sigue igual/));
  await expect(resultado(page)).toHaveText("Actualizado · Sigue igual");
  expect(m.toques, "actualizar hoy").toBe(2);
  await expect(page.getByRole("button", { name: "Listo" })).toHaveCount(0);
  const [a] = await actualizacionesDe(estanciaId);
  expect(a).toMatchObject({ valor: "sigue_igual", origen: "embudo", anulada_en: null });
  await captura(page, "07-actualizar-barra-390");
  await barra(page).getByRole("button", { name: "Deshacer" }).click();
  await expect(resultado(page)).toHaveText("Se deshizo: falta la de hoy");
  await expect
    .poll(async () => (await actualizacionesDe(estanciaId))[0]?.anulada_en)
    .not.toBeNull();
  // Vuelve a pedir la actualización de hoy.
  await expect(
    ficha(page, nombre)
      .getByRole("link", { name: /^Actualizar hoy/ })
      .first(),
  ).toBeVisible();
});

test("«Sigue igual» de un toque en «Sin actualizar hoy», con quién, Deshacer y medición", async ({
  page,
}) => {
  const nombre = `Paciente Prueba Sigue Igual ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, {
    nombre,
    cama: "307",
    otroServicio: { servicio: "Medicina Interna", motivo: "Manejo conjunto" },
    // Sin ninguno abierto, «Pendientes del piso» no sale (pedido 136).
    pendientes: ["curacion"],
  });
  await entrarComoResidente(page, s);
  await page.goto("/hoy");
  await page.waitForLoadState("load");
  await abrirSeccion(page, "atencion", "pendientes");
  await page
    .getByRole("button", { name: /^Sin actualizar hoy: \d+/ })
    .first()
    .click();
  const lista = page.getByRole("dialog");
  const boton = lista.getByRole("button", { name: `Sigue igual: ${nombre}` });
  await expect(boton).toBeVisible();
  await captura(page, "08-sin-actualizar-lista-390");
  await boton.click(); // 1 toque
  await expect(resultado(page)).toHaveText("Sigue igual");
  await expect(barra(page).getByRole("button", { name: "Deshacer" })).toBeVisible();
  // La barra no compite con la tarjeta «Ahora» de Hoy (integración e1 + e3): un solo relleno.
  expect(
    await page.locator(":is(button, a).bg-acento-solido:not(.sr-only):visible").count(),
  ).toBeLessThanOrEqual(1);
  await captura(page, "09-sigue-igual-barra-390");
  let [a] = await actualizacionesDe(estanciaId);
  expect(a).toMatchObject({ valor: "sigue_igual", origen: "un_toque", anulada_en: null });
  const residenteId = await personalId(s.residente, s.servicioId);
  expect(a.creado_por).toBe(residenteId);
  // Deshacer: queda anulada (con quién), no se borra, y el renglón vuelve.
  await barra(page).getByRole("button", { name: "Deshacer" }).click();
  await expect(resultado(page)).toContainText("Falta la actualización de hoy");
  await expect
    .poll(async () => (await actualizacionesDe(estanciaId))[0]?.anulada_por)
    .toBe(residenteId);
  [a] = await actualizacionesDe(estanciaId);
  expect(a.anulada_en).not.toBeNull();
  await expect(lista.getByRole("button", { name: `Sigue igual: ${nombre}` })).toBeVisible();
});

test("barra «Sigue» tras palomear en la ficha: lo siguiente del paciente, un solo botón", async ({
  page,
}) => {
  const nombre = `Paciente Prueba Sigue ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, {
    nombre,
    cama: "308",
    pendientes: ["curacion", "rx_control"],
  });
  await entrarComoResidente(page, s);
  await abrirFicha(page, estanciaId, nombre);
  await ficha(page, nombre).getByRole("button", { name: "Resolver: Curación" }).click();
  await expect(resultado(page)).toHaveText("Resuelto");
  const principal = barra(page).locator("[data-barra-sigue-principal]");
  await expect(principal).toHaveCount(1);
  // En evolución sin la actualización de hoy: lo siguiente es actualizarlo (siguientePaso).
  await expect(principal).toHaveText("Sigue: Actualizar hoy");
  await captura(page, "10-ficha-barra-sigue-390");
  await principal.click();
  await expect(pregunta(page)).toHaveText("¿Cómo sigue hoy?");
  await opcion(page, /^Sigue igual/).click();
  // De regreso en la ficha: ya actualizado, lo siguiente es el pendiente que quedaba.
  await expect(resultado(page)).toHaveText("Actualizado · Sigue igual");
  await expect(principal).toHaveText("Sigue: Estudio de imagen", { timeout: 10_000 });
  // Un pendiente de solicitud (0401): lo siguiente abre su solicitud; sin imprimir también avanza
  // y el mismo pendiente sigue abierto, ahora en «recabar».
  await principal.click();
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · Laboratorio y rayos X/ });
  await hoja.getByRole("button", { name: "Ya la entregué sin imprimir" }).click();
  await expect(hoja).toBeHidden({ timeout: 15_000 });
  await expect(
    page.getByRole("status").filter({ hasText: "Entregada sin imprimir" }),
  ).toBeVisible();
  expect(await pendientesAbiertos(estanciaId)).toHaveLength(1);
  await expect(
    ficha(page, nombre).getByRole("button", { name: "Cerrar: Recabar estudio de imagen" }),
  ).toBeVisible({ timeout: 15_000 });
});

test("ingreso: «Ir al resumen» claro, TAC cierra la radiografía y un solo botón al terminar", async ({
  page,
}) => {
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  const nombre = `Paciente Prueba Ingreso Tac ${s.sufijo}`;
  await page.goto("/censo/ingresar?via=urgencias");
  await page.waitForLoadState("load");
  await embudo(page).getByLabel("NSS").fill(nss);
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill("1M1990OR");
  await opcion(page, "Continuar").click();
  await page.getByLabel("Nombre completo").fill(nombre);
  await opcion(page, "Continuar").click();
  await opcion(page, /Fractura de la epífisis inferior del radio/).click();
  await embudo(page)
    .getByLabel("Complemento diagnóstico")
    .fill("Fractura de radio distal izquierdo");
  await opcion(page, "Continuar").click();
  // Tomografía de la lesión (sin radiografía): un corte en «Fotos del estudio de la lesión» (1129).
  await estudioDeImagen(page, "tac");
  await opcion(page, /^Espera cama en urgencias/).click();
  await opcion(page, /^Acaba de llegar/).click();
  // «Ir al resumen»: botón claro (con fondo), sin «Pregunta N de M».
  const irResumen = embudo(page).getByRole("button", { name: /Ir al resumen/ });
  await expect(irResumen).toBeVisible();
  const fondo = await irResumen.evaluate((x) => getComputedStyle(x).backgroundColor);
  expect(fondo).not.toBe("rgba(0, 0, 0, 0)");
  expect((await irResumen.boundingBox())!.height).toBeGreaterThanOrEqual(34);
  await expect(embudo(page).getByText(/Pregunta \d+ de \d+/)).toHaveCount(0);
  await captura(page, "11-ingreso-ir-al-resumen-390");
  await opcion(page, /No, ninguna/).click();
  await opcion(page, /Sin alergias conocidas/).click();
  await opcion(page, /No toma/).click();
  await opcion(page, /^Sí, se va a operar/).click();
  await expect(pregunta(page)).toHaveText("¿Requiere material de osteosíntesis?");
  await opcion(page, /^No requiere material/).click();
  await opcion(page, /^No, pedirlos/).click();
  await expect(pregunta(page)).toHaveText("¿Qué estudios ya tiene?");
  // La imagen de la lesión ya no está aquí (tiene su paso de fotos).
  await expect(opcion(page, /^Tomografía/)).toHaveCount(0);
  await opcion(page, /Ninguno todavía/).click();
  // 36 años sin crónicas: no pide valoraciones; lo que sigue es el resumen.
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(actual(page).getByText(/radiografía de la lesión/i)).toHaveCount(0);
  await opcion(page, "Ingresar al censo").click();
  await expect(page.locator("[data-prueba=resultado-ingreso]")).toBeVisible({ timeout: 15_000 });

  const e = (await estanciaDe(nss, s.unidadId))!.estancias![0] as { id: string };
  const tipos = (await pendientesDe(e.id)).map((x) => x.tipo);
  expect(tipos).not.toContain("rx_lesion");
  const protocolo = tipos.filter((t) =>
    [
      "labs_prequirurgicos",
      "labs_tomados",
      "ecg",
      "rx_lesion",
      "rx_torax",
      "vpo",
      "vpa",
      "tomar_tsh",
    ].includes(t),
  ).length;
  expect(protocolo).toBeGreaterThan(0);
  // Un solo botón: «Completar protocolo · faltan N»; lo demás, texto.
  const completar = page.getByRole("link", {
    name: `Completar protocolo · ${protocolo === 1 ? "falta 1" : `faltan ${protocolo}`}`,
  });
  await expect(completar).toBeInViewport();
  await expect(page.getByRole("link", { name: "Listo" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ingresar otro paciente" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ir al censo" })).toBeVisible();
  await captura(page, "12-ingreso-aterrizaje-390");
});
