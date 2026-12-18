import { expect, test, type Page } from "@playwright/test";
import { abrirSeccion } from "./apoyo/secciones";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import {
  materialSiLoPide,
  entrarComoResidente,
  estanciaDe,
  nssFicticio,
  sembrarCensoIngreso,
  estudioDeImagen,
} from "./apoyo/censo";
import { camasDelCatalogo, estancia, pacienteEn } from "./apoyo/salidas";
import { enLaEntrega } from "./apoyo/entrega";

/**
 * «Espera cama» en urgencias (0193, 0410), contra el Supabase local:
 *   ingreso (ronda del 2-dic; k1): en el paso de la cama, primero escribirla y las libres; al final
 *   «Espera cama en urgencias» (un toque por lugar), que pregunta «¿Desde qué hora está en
 *   urgencias?»: «Acaba de llegar» (un toque) o poner la hora (el detalle —chips Camilla, Pasillo,
 *   Choque y su número— es opcional y no agrega toques) · el censo la lee
 *   en la columna de cama y la marca, con el filtro «Espera» (más antiguo primero) · la ficha
 *   cambia dónde espera (un toque + texto) y «Asignar cama» la cierra guardando cuánto duró ·
 *   Hoy en el piso cuenta los que pasan del umbral · la entrega lo dice en su portada.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 } });
test.setTimeout(150_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const ficha = (page: Page, nombre: string) =>
  page
    .getByRole("complementary", { name: nombre })
    .or(page.getByRole("region", { name: nombre, exact: true }));

const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};
function espera(estanciaId: string) {
  const t = psql(
    `select coalesce((select row_to_json(x) from (
        select lugar, detalle, desde, hasta, cierre, cama, llegada_aproximada from public.esperas_de_cama
         where estancia_id = '${uuid(estanciaId)}' order by secuencia desc limit 1) x)::text, 'null')`,
  );
  return JSON.parse(t) as {
    lugar: string;
    detalle: string | null;
    desde: string;
    hasta: string | null;
    cierre: string | null;
    cama: string | null;
    llegada_aproximada: boolean;
  } | null;
}
/** Lleva hacia atrás el inicio de la espera abierta, como dueño (para el umbral de 8 h). */
function esperaDesdeHace(estanciaId: string, horas: number) {
  psql(`update public.esperas_de_cama set desde = now() - interval '${Number(horas)} hours'
         where estancia_id = '${uuid(estanciaId)}' and hasta is null`);
}

test("ingreso sin cama: un botón y «Acaba de llegar» (2 toques), con dónde espera opcional", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["101", "102"]);
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  const nombre = `Paciente Prueba Urgencias ${s.sufijo}`;
  await page.goto("/censo/ingresar?via=urgencias");
  await embudo(page).getByLabel("NSS").fill(nss);
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill("1M1980OR");
  await opcion(page, "Continuar").click();
  await page.getByLabel("Nombre completo").fill(nombre);
  await opcion(page, "Continuar").click();
  await opcion(page, /Fractura de la epífisis inferior del radio/).click();
  await embudo(page).getByLabel("Complemento diagnóstico").fill("Fractura de radio distal");
  await opcion(page, "Continuar").click();
  await opcion(page, /Izquierdo/).click();
  await estudioDeImagen(page);
  await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
  // Primero escribirla y las camas libres; lo de sin cama va al final, en un solo botón.
  await expect(actual(page).locator("[data-cama='101']")).toBeVisible();
  const orden = await actual(page).evaluate((raiz) => {
    const y = (sel: string) => raiz.querySelector(sel)?.getBoundingClientRect().top ?? -1;
    return {
      escrita: y("input[data-campo='cama']"),
      libre: y("[data-cama='101']"),
      sinCama: y("#o-cama-espera"),
    };
  });
  expect(orden.escrita).toBeLessThan(orden.libre);
  expect(orden.libre).toBeLessThan(orden.sinCama);
  await expect(actual(page).getByRole("button", { name: /llegó antes|aproximad/i })).toHaveCount(0);
  let toques = 0;
  await opcion(page, /^Espera cama en urgencias/).click();
  toques++;
  await expect(pregunta(page)).toHaveText("¿Desde qué hora está en urgencias?");
  // Detalle con un chip de un toque y su número (no cuenta como toque del flujo).
  await actual(page).getByRole("button", { name: "Pasillo", exact: true }).click();
  await embudo(page).getByLabel("Número de pasillo (opcional)").fill("1");
  await opcion(page, /^Acaba de llegar/).click();
  toques++;
  await expect(pregunta(page)).not.toHaveText("¿Desde qué hora está en urgencias?");
  expect(toques, "sin cama y acaba de llegar").toBe(2);
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await materialSiLoPide(page);
  await expect(embudo(page).getByText("Espera cama · Urgencias · Pasillo 1")).toBeVisible();
  await opcion(page, "Ingresar al censo").click();
  await expect(page.locator("[data-prueba=resultado-ingreso]")).toBeVisible({ timeout: 15_000 });
  const e = (await estanciaDe(nss, s.unidadId))?.estancias as { id: string; cama: string | null }[];
  expect(e[0].cama).toBeNull();
  await expect.poll(() => espera(e[0].id)?.detalle).toBe("Pasillo 1");
  expect(espera(e[0].id)?.lugar).toBe("urgencias");
  expect(espera(e[0].id)).toMatchObject({ hasta: null, cierre: null });
});

test("ingreso sin cama, llegó antes: la hora anotada (nunca futura) es el inicio de la espera", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  await page.goto("/censo/ingresar?via=urgencias");
  await embudo(page).getByLabel("NSS").fill(nss);
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill("1M1980OR");
  await opcion(page, "Continuar").click();
  await page.getByLabel("Nombre completo").fill(`Paciente Prueba Llego Antes ${s.sufijo}`);
  await opcion(page, "Continuar").click();
  await opcion(page, /Fractura de la epífisis inferior del radio/).click();
  await embudo(page).getByLabel("Complemento diagnóstico").fill("Fractura de radio distal");
  await opcion(page, "Continuar").click();
  await opcion(page, /Izquierdo/).click();
  await estudioDeImagen(page);
  await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
  await opcion(page, /^Espera cama en urgencias/).click();
  await expect(pregunta(page)).toHaveText("¿Desde qué hora está en urgencias?");
  await opcion(page, /^Poner la hora/).click();
  // Hace 3 h, en hora de Mérida (UTC−6, sin horario de verano).
  const hace3 = new Date(Date.now() - 3 * 3_600_000 - 6 * 3_600_000).toISOString().slice(11, 16);
  await embudo(page).getByLabel("Llegó a urgencias", { exact: true }).fill(hace3);
  await opcion(page, "Continuar").click();
  await expect(pregunta(page)).not.toHaveText("¿Desde qué hora está en urgencias?");
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await materialSiLoPide(page);
  await expect(embudo(page).getByText(/^Espera cama · Urgencias · llegó/)).toBeVisible();
  await opcion(page, "Ingresar al censo").click();
  await expect(page.locator("[data-prueba=resultado-ingreso]")).toBeVisible({ timeout: 15_000 });
  const e = (await estanciaDe(nss, s.unidadId))?.estancias as { id: string }[];
  await expect
    .poll(() => (Date.now() - Date.parse(espera(e[0].id)?.desde ?? "")) / 3_600_000)
    .toBeGreaterThan(2.9);
  const h = (Date.now() - Date.parse(espera(e[0].id)!.desde)) / 3_600_000;
  expect(h).toBeLessThan(3.1);
  expect(espera(e[0].id)).toMatchObject({ lugar: "urgencias", detalle: null });
});

test("ingreso sin cama, no se sabe cuándo llegó: cuenta desde el ingreso, marcada aproximada", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  const nombre = `Paciente Prueba Llegada Aprox ${s.sufijo}`;
  await page.goto("/censo/ingresar?via=urgencias");
  await embudo(page).getByLabel("NSS").fill(nss);
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill("1M1980OR");
  await opcion(page, "Continuar").click();
  await page.getByLabel("Nombre completo").fill(nombre);
  await opcion(page, "Continuar").click();
  await opcion(page, /Fractura de la epífisis inferior del radio/).click();
  await embudo(page).getByLabel("Complemento diagnóstico").fill("Fractura de radio distal");
  await opcion(page, "Continuar").click();
  await opcion(page, /Izquierdo/).click();
  await estudioDeImagen(page);
  await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
  // La aproximada vive dentro de «Poner la hora» (lo discreto): no se sabe la hora.
  await opcion(page, /^Espera cama en urgencias/).click();
  await opcion(page, /^Poner la hora/).click();
  await opcion(page, /^No se sabe la hora/).click();
  await expect(pregunta(page)).not.toHaveText("¿Desde qué hora está en urgencias?");
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await materialSiLoPide(page);
  await expect(
    embudo(page).getByText("Espera cama · Urgencias · llegada aprox. (ingreso)"),
  ).toBeVisible();
  await opcion(page, "Ingresar al censo").click();
  await expect(page.locator("[data-prueba=resultado-ingreso]")).toBeVisible({ timeout: 15_000 });
  const e = (await estanciaDe(nss, s.unidadId))?.estancias as { id: string }[];
  await expect.poll(() => espera(e[0].id)?.llegada_aproximada).toBe(true);
  // Desde el ingreso (la base lo pone; no se inventa una hora).
  const ingreso = psql(
    `select to_json(ingreso_en)::text from public.estancias where id = '${uuid(e[0].id)}'`,
  );
  expect(Date.parse(espera(e[0].id)!.desde)).toBe(Date.parse(JSON.parse(ingreso)));
  // La ficha lo dice.
  await page.goto(`/censo?paciente=${e[0].id}`);
  await page.waitForLoadState("load");
  const tarjeta = ficha(page, nombre).locator("[data-tarjeta-espera]");
  await expect(tarjeta.locator("[data-llegada-aproximada]")).toHaveText(
    " (aprox., hora del ingreso)",
    { timeout: 20_000 },
  );
  await expect(tarjeta.locator("[data-tiempo-espera]")).toHaveText(/^~/);
});

test("censo, ficha, Hoy y entrega: se lee dónde espera y cuánto; «Asignar cama» la cierra guardando lo que duró", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["101", "102"]);
  const viejo = `Paciente Prueba Espera Larga ${s.sufijo}`;
  const nuevo = `Paciente Prueba Espera Corta ${s.sufijo}`;
  // En la guardia que se entrega (0331), para leerlo en la entrega a cualquier hora.
  const a = await pacienteEn(s, { nombre: viejo, ingresoEn: enLaEntrega(s.servicioId) });
  const b = await pacienteEn(s, { nombre: nuevo });
  await pacienteEn(s, { nombre: `Paciente Prueba Con Cama ${s.sufijo}`, cama: "102" });
  esperaDesdeHace(a.estanciaId, 19);
  esperaDesdeHace(b.estanciaId, 2);
  await entrarComoResidente(page, s);

  // Censo (teléfono): la marca y el filtro «Espera», el más antiguo primero.
  await page.goto("/censo");
  await page.waitForLoadState("load");
  const marca = page.locator("[data-espera-cama]:visible", { hasText: "URG · 19 h" });
  await expect(marca).toBeVisible({ timeout: 20_000 });
  await expect(marca.locator("[data-tiempo-espera][data-alerta]")).toBeVisible();
  // Grupo propio «Esperando cama», el que lleva más tiempo primero.
  await expect(page.getByText("Esperando cama · 2", { exact: true })).toBeVisible();
  const nombres = page.locator("[data-espera-cama]:visible");
  await expect(nombres).toHaveCount(2);
  await expect(nombres.first()).toContainText("19 h");
  await expect(nombres.nth(1)).toContainText("2 h");

  // Ficha: dónde espera (un toque + texto) y la hora de llegada.
  await page.goto(`/censo?paciente=${a.estanciaId}`);
  await page.waitForLoadState("load");
  const tarjeta = ficha(page, viejo).locator("[data-tarjeta-espera]");
  await expect(tarjeta).toContainText("URG · desde", { timeout: 20_000 });
  await expect(tarjeta).toContainText("Espera cama · Urgencias");
  await tarjeta.getByRole("button", { name: "Cambiar dónde espera" }).click();
  await tarjeta.getByRole("button", { name: "Camilla", exact: true }).click();
  await tarjeta.getByLabel("Número de camilla (opcional)").fill("4");
  await tarjeta.getByRole("button", { name: "Guardar" }).click();
  await expect.poll(() => espera(a.estanciaId)?.detalle).toBe("Camilla 4");
  await expect(tarjeta.locator("[data-lugar-espera]")).toHaveText("URG · Camilla 4");

  // Hoy en el piso: la cifra con su alerta y la lista, el más antiguo arriba.
  await page.goto("/hoy");
  await page.waitForLoadState("load");
  await abrirSeccion(page, "atencion");
  // «Requiere atención» (opción B): el renglón de quien espera más que el umbral.
  // Cada paciente con «Asignar cama» a la vista (k1-espera-cama).
  const renglon = page.locator('[data-atencion="espera"]');
  await expect(renglon).toContainText("1 esperando cama más de 8 h", { timeout: 20_000 });
  await expect(renglon.getByRole("link", { name: `Asignar cama: ${viejo}` })).toBeVisible();
  // La cifra chica del mosaico de Ocupación (tablero, 16 dic) abre la lista.
  await page
    .locator('[data-seccion="piso"]')
    .getByRole("button", { name: "2 esperan cama" })
    .click();
  const lista = page.getByRole("dialog", { name: /Esperando cama/ });
  await expect(lista.getByText(/URG · Camilla 4/)).toBeVisible();
  await expect(lista.locator("[data-tiempo-espera][data-alerta]")).toHaveCount(1);
  await page.keyboard.press("Escape");

  // Entrega de guardia (sin portadas, 2 dic): en su tarjeta se lee dónde y cuánto.
  await page.goto("/hoy/entrega");
  await page.waitForLoadState("load");
  const tarjetaEntrega = embudo(page).locator("[data-paso]:not([data-saliente]) article");
  await expect(tarjetaEntrega).toBeVisible({ timeout: 20_000 });
  for (let i = 0; i < 10; i++) {
    if (((await tarjetaEntrega.textContent()) ?? "").includes(viejo)) break;
    await embudo(page).getByRole("button", { name: "Siguiente" }).first().click();
  }
  await expect(tarjetaEntrega).toContainText(viejo);
  await expect(tarjetaEntrega.locator("[data-espera-cama]")).toContainText(
    /Espera cama · Urgencias · Camilla 4 · 19 h/,
  );

  // Sube a piso: el cambio de cama de siempre cierra la espera y guarda cuánto duró.
  await page.goto(`/censo?paciente=${a.estanciaId}`);
  await page.waitForLoadState("load");
  let toques = 1; // la fila
  await ficha(page, viejo)
    .locator("[data-tarjeta-espera]")
    .getByRole("link", { name: `Asignar cama: ${viejo}` })
    .click();
  toques++;
  await expect(pregunta(page)).toHaveText("¿A qué cama?", { timeout: 20_000 });
  await actual(page).getByRole("button", { name: "101", exact: true }).click();
  toques++;
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText("Cama 101");
  await expect(page.getByText(/esperó 19 h en urgencias \(Camilla 4\)/)).toBeVisible();
  expect(toques, "subir a piso desde la ficha").toBeLessThanOrEqual(3);
  expect(await estancia(a.estanciaId)).toMatchObject({ cama: "101" });
  const cerrada = espera(a.estanciaId)!;
  expect(cerrada).toMatchObject({ cierre: "cama", cama: "101", detalle: "Camilla 4" });
  const horas = (Date.parse(cerrada.hasta!) - Date.parse(cerrada.desde)) / 3_600_000;
  expect(horas).toBeGreaterThan(18.9);
  expect(horas).toBeLessThan(19.5);
});

test("cadera: el reloj corre desde la llegada a urgencias y no se reinicia al subir a piso", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Cadera ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cie10: "S72.0" });
  // Llegó a urgencias hace 30 h (la hora que anota quien lo ingresa).
  esperaDesdeHace(estanciaId, 30);
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
  const reloj = ficha(page, nombre).locator("[data-tarjeta-espera] [data-reloj-meta]");
  await expect(reloj).toHaveText(/30 h de 48 h desde que llegó/, { timeout: 20_000 });
  // Sube a piso: la espera se cierra y el reloj sigue desde la llegada (no desde la cama).
  const c = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
  const { error } = await c.schema("app").rpc("fn_cambiar_cama", {
    p_estancia: estanciaId,
    p_cama: "MI-30",
  } as never);
  if (error) throw new Error(error.message);
  await page.reload();
  await expect(ficha(page, nombre)).toBeVisible({ timeout: 20_000 });
  await expect(ficha(page, nombre).locator("[data-tarjeta-espera]")).toHaveCount(0);
  await page.getByRole("button", { name: /^Más/ }).first().click();
  await expect(page.getByText(/Desde la llegada a urgencias/)).toBeVisible();
  expect(espera(estanciaId)).toMatchObject({ cierre: "cama", cama: "MI-30" });
});

test("ocupación única (0243): el que espera y la cama fuera del catálogo no ocupan cama propia; Hoy dice lo de la base", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["101", "102"]);
  await pacienteEn(s, { nombre: `Paciente Prueba Propia ${s.sufijo}`, cama: "101" });
  await pacienteEn(s, { nombre: `Paciente Prueba Pasillo ${s.sufijo}`, cama: "PASILLO9" });
  await pacienteEn(s, { nombre: `Paciente Prueba Espera ${s.sufijo}` });
  // La base: 1 cama propia de 2 (50 %); carga real 3 de 2 (150 %), sobreocupación real +50.
  const o = JSON.parse(
    psql(`select row_to_json(o)::text from app.ocupacion_servicio('${uuid(s.servicioId)}') o`),
  ) as Record<string, number>;
  expect(o).toMatchObject({
    estancias_activas: 1,
    camas_censables: 2,
    en_espera_cama: 1,
    fuera_de_catalogo: 1,
    carga_real: 3,
    carga_real_pct: 150,
    sobreocupacion: 50,
  });
  await entrarComoResidente(page, s);
  await page.goto("/hoy");
  await page.waitForLoadState("load");
  // El mosaico de Ocupación (tablero, 16 dic): la carga real sobre las camas, con lo que la forma:
  // 1 en cama propia, 1 en cama ajena (fuera del catálogo) y 1 esperando cama.
  const piso = page.locator('[data-seccion="piso"]');
  await expect(piso.getByRole("link", { name: /^Ocupación: 150 %, 3 de 2 camas/ })).toBeVisible({
    timeout: 20_000,
  });
  await expect(piso).toContainText("· 3/2");
  await expect(piso.getByText("Sobreocupación +50 %")).toBeVisible();
  await expect(
    piso.getByRole("img", { name: "1 en piso, 1 en otro servicio, 1 esperando cama" }),
  ).toBeVisible();
});
