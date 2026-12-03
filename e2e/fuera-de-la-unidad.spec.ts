import { expect, test, type Locator, type Page } from "@playwright/test";
import { abrirSeccion } from "./apoyo/secciones";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { enLaEntrega } from "./apoyo/entrega";
import { camasDelCatalogo, estancia, fijarUnidadesDestino, pacienteEn } from "./apoyo/salidas";

/**
 * "Fuera de la unidad" (decisión del 30 nov, última sección) contra el Supabase local, con la
 * fricción medida desde la ficha ("Fila" = abrir al paciente en el censo = 1 toque):
 *   sale de la unidad (Fila, Sale de la unidad a la vista bajo el botón azul, lista del jefe,
 *   Estudio, Ahora, Se guarda: la última respuesta guarda, sin revisión ni «Listo»,
 *   e3-embudos-cortos) 6 · regresó 2 ·
 *   regresó y volvió a otra cama 4 · regresó a otra hora (escrita) 4 + 1 escrito.
 * Con "Se guarda" su cama queda apartada: no se libera, no se ofrece y la ocupación no cambia.
 * "Se libera" y lo que sigue (liberar después, «Liberar y usar», regresó pidiendo cama):
 * fuera-cama.spec.ts.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 } });
test.setTimeout(120_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

class Medidor {
  toques = 0;
  escritos = new Set<string>();
  constructor(private readonly page: Page) {}
  /** Abrir la ficha del paciente (la "Fila"): espera a que hidrate antes de actuar. */
  async fila(estanciaId: string, nombre: string) {
    await this.page.goto(`/censo?paciente=${estanciaId}`);
    await this.page.waitForLoadState("load");
    await expect(ficha(this.page, nombre)).toBeVisible({ timeout: 20_000 });
    this.toques++;
  }
  async toca(l: Locator) {
    await expect(l).toBeEnabled();
    await l.click();
    this.toques++;
  }
  async escribe(l: Locator, texto: string, campo: string) {
    await l.fill(texto);
    this.escritos.add(campo);
  }
}

const ficha = (page: Page, nombre: string) =>
  page
    .getByRole("complementary", { name: nombre })
    .or(page.getByRole("region", { name: nombre, exact: true }));
const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const resultado = (page: Page) => page.locator("[data-prueba=resultado-salida]:visible");
const masDeLaFicha = (page: Page) => page.getByRole("button", { name: /^Más/ }).first();

const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};

function ocupacion(servicioId: string) {
  return Number(
    psql(`select estancias_activas from app.ocupacion_servicio('${uuid(servicioId)}')`),
  );
}

function camasLibres(servicioId: string): string[] {
  return JSON.parse(psql(`select app.camas_libres('${uuid(servicioId)}')::text`)) as string[];
}

function salidas(estanciaId: string) {
  const filas = psql(
    `select coalesce(json_agg(json_build_object('destino', destino, 'motivo', motivo, 'cierre', cierre,
              'salio_en', salio_en, 'cerrada_en', cerrada_en) order by secuencia), '[]')
       from public.salidas_de_unidad where estancia_id = '${uuid(estanciaId)}'`,
  );
  return JSON.parse(filas) as {
    destino: string;
    motivo: string;
    cierre: string | null;
    salio_en: string;
    cerrada_en: string | null;
  }[];
}

/** Lleva hacia atrás la salida abierta (para el umbral de 8 h), como dueño. */
function salioHace(estanciaId: string, horas: number) {
  psql(`begin;
        alter table public.salidas_de_unidad disable trigger fijo;
        update public.salidas_de_unidad
           set salio_en = salio_en - interval '${Number(horas)} hours',
               creado_en = creado_en - interval '${Number(horas)} hours'
         where estancia_id = '${uuid(estanciaId)}' and cierre is null;
        alter table public.salidas_de_unidad enable trigger fijo;
        commit;`);
}

test("sale de la unidad en 6 toques (se guarda): su cama queda apartada; regresó en 2 y volvió a otra cama en 4", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["101", "102", "103"]);
  fijarUnidadesDestino(s.servicioId, ["HGZ de prueba 1", "UMAE de prueba"]);
  const nombre = `Paciente Prueba Fuera ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "101" });
  const ocupadas = ocupacion(s.servicioId);
  await entrarComoResidente(page, s);

  const m = new Medidor(page);
  await m.fila(estanciaId, nombre);
  await m.toca(page.getByRole("link", { name: /^Sale de la unidad/ }).first());
  await expect(pregunta(page)).toHaveText("¿A qué unidad va?");
  await m.toca(opcion(page, /^HGZ de prueba 1/));
  await expect(pregunta(page)).toHaveText("¿A qué va?");
  await m.toca(opcion(page, /^Estudio/));
  await expect(pregunta(page)).toHaveText("¿A qué hora salió?");
  await m.toca(opcion(page, /^Ahora/));
  // 0191: sin opción preseleccionada (un toque más que antes).
  await expect(pregunta(page)).toHaveText("¿Se guarda su cama?");
  await m.toca(opcion(page, /^Se guarda/));
  await expect(resultado(page)).toHaveText("Fuera de la unidad");
  await expect(page.locator("[data-barra-sigue]:visible")).toContainText(
    "su cama 101 queda apartada",
  );
  expect(m.toques, "sale de la unidad").toBeLessThanOrEqual(6);
  expect(m.escritos.size).toBe(0);

  // En la base: abierta, con destino y motivo; la cama sigue suya y ocupada.
  expect(salidas(estanciaId)).toMatchObject([
    { destino: "HGZ de prueba 1", motivo: "estudio", cierre: null },
  ]);
  expect(await estancia(estanciaId)).toMatchObject({ cama: "101", egreso_en: null });
  expect(ocupacion(s.servicioId)).toBe(ocupadas);
  expect(camasLibres(s.servicioId)).not.toContain("101");

  // La marca en el censo (lista del teléfono) y en la ficha, sobria.
  await page.goto("/censo");
  await page.waitForLoadState("load");
  await expect(
    page.locator("[data-fuera]:visible", { hasText: "Fuera · Estudio en HGZ de prueba 1 · desde" }),
  ).toBeVisible({ timeout: 20_000 });
  // El cambio de cama de otro paciente no la ofrece.
  // (Con el teléfono de un médico de base: el enlace del residente ya lo usa la página.)
  const otro = await pacienteEn(s, {
    nombre: `Paciente Prueba Otro ${s.sufijo}`,
    cama: "103",
    quien: s.medicos[0].nombre,
  });
  await page.goto(`/censo/${otro.estanciaId}/cama`);
  await page.waitForLoadState("load");
  await expect(pregunta(page)).toHaveText("¿A qué cama?", { timeout: 20_000 });
  await expect(actual(page).getByRole("button", { name: "102", exact: true })).toBeVisible();
  await expect(actual(page).getByRole("button", { name: "101", exact: true })).toHaveCount(0);

  // Regresó: un toque desde la ficha.
  const r = new Medidor(page);
  await r.fila(estanciaId, nombre);
  const tarjeta = ficha(page, nombre).locator("[data-tarjeta-fuera]");
  await expect(tarjeta).toContainText("Estudio en HGZ de prueba 1");
  await r.toca(tarjeta.getByRole("button", { name: `Regresó: ${nombre}` }));
  await expect(page.getByRole("button", { name: "Volvió a otra cama" }).first()).toBeVisible();
  expect(r.toques, "regresó").toBeLessThanOrEqual(2);
  await expect.poll(() => salidas(estanciaId)[0]?.cierre).toBe("regreso");
  // Volvió a otra cama: el cambio de cama de siempre, desde el aviso.
  await r.toca(page.getByRole("button", { name: "Volvió a otra cama" }).first());
  await expect(pregunta(page)).toHaveText("¿A qué cama?");
  await r.toca(actual(page).getByRole("button", { name: "102", exact: true }));
  await expect(resultado(page)).toHaveText("Cama 102");
  expect(r.toques, "regresó a otra cama").toBeLessThanOrEqual(4);
  expect(await estancia(estanciaId)).toMatchObject({ cama: "102" });
  expect(ocupacion(s.servicioId)).toBe(ocupadas + 1);
});

test("Deshacer la salida; regresó a otra hora; Hoy en el piso con «Regresó» y la alerta de 8 h", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Hora ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "201" });
  await entrarComoResidente(page, s);

  // Sin lista del jefe: se escribe la unidad. Otro motivo escrito. La última respuesta guarda y
  // «Deshacer» va en la barra «Sigue».
  await page.goto(`/censo/${estanciaId}/fuera`);
  await page.waitForLoadState("load");
  await expect(pregunta(page)).toHaveText("¿A qué unidad va?", { timeout: 20_000 });
  await embudo(page).getByLabel("Unidad de destino", { exact: true }).fill("Clínica de prueba");
  await opcion(page, "Continuar").click();
  await expect(pregunta(page)).toHaveText("¿A qué va?");
  await opcion(page, /^Otro/).click();
  await embudo(page).getByLabel("Motivo", { exact: true }).fill("Hemodiálisis");
  await opcion(page, "Continuar").click();
  await opcion(page, /^Ahora/).click();
  await opcion(page, /^Se guarda/).click();
  await expect(resultado(page)).toHaveText("Fuera de la unidad");
  await page
    .locator("[data-barra-sigue]:visible")
    .getByRole("button", { name: "Deshacer" })
    .click();
  await expect(resultado(page)).toHaveText("Sigue en la unidad");
  expect(salidas(estanciaId)).toMatchObject([{ cierre: "deshecho" }]);

  // Otra salida (estudio), hace 9 h: pasa del umbral de 8 h.
  await page.goto(`/censo/${estanciaId}/fuera`);
  await page.waitForLoadState("load");
  await expect(pregunta(page)).toHaveText("¿A qué unidad va?", { timeout: 20_000 });
  await embudo(page).getByLabel("Unidad de destino", { exact: true }).fill("HGZ de prueba 2");
  await opcion(page, "Continuar").click();
  await opcion(page, /^Interconsulta/).click();
  await opcion(page, /^Ahora/).click();
  await opcion(page, /^Se guarda/).click();
  await expect(resultado(page)).toHaveText("Fuera de la unidad");
  salioHace(estanciaId, 9);

  // Ficha: la antigüedad en tono de atención.
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
  const tarjeta = ficha(page, nombre).locator("[data-tarjeta-fuera]");
  await expect(tarjeta).toContainText("Interconsulta en HGZ de prueba 2", { timeout: 20_000 });
  await expect(tarjeta.locator("[data-antiguedad-fuera][data-alerta]")).toHaveText("hace 9 h");

  // Hoy en el piso: la cifra con su alerta, la lista y "Regresó" de un toque.
  await page.goto("/hoy");
  await page.waitForLoadState("load");
  await abrirSeccion(page, "atencion");
  // «Requiere atención» (opción B) dice quién pasó del umbral; la lista se abre desde «El piso ahora».
  await expect(page.locator('[data-atencion="fuera"]')).toContainText(
    "1 fuera de la unidad más de 8 h",
    { timeout: 20_000 },
  );
  const cifra = page
    .getByRole("region", { name: "El piso ahora" })
    .getByRole("button", { name: /1 fuera de la unidad/ });
  await cifra.click();
  const lista = page.getByRole("dialog", { name: /Fuera de la unidad/ });
  await expect(lista.getByText("Interconsulta en HGZ de prueba 2 · desde")).toBeVisible();
  await expect(lista.locator("[data-antiguedad-fuera][data-alerta]")).toBeVisible();
  await lista.getByRole("button", { name: `Regresó: ${nombre}` }).click();
  await expect(page.getByRole("button", { name: "Volvió a otra cama" }).first()).toBeVisible();
  await expect.poll(() => salidas(estanciaId)[1]?.cierre).toBe("regreso");
  // Deshacer desde el aviso: sigue fuera.
  await page.getByRole("button", { name: "Deshacer" }).first().click();
  await expect(page.getByText("Sigue fuera", { exact: true }).first()).toBeVisible();
  await expect.poll(() => salidas(estanciaId)[1]?.cierre ?? null).toBeNull();

  // Regresó antes (otra hora escrita): 4 toques y 1 escrito.
  const m = new Medidor(page);
  await m.fila(estanciaId, nombre);
  await m.toca(ficha(page, nombre).getByRole("link", { name: /^Regresó antes/ }));
  await expect(pregunta(page)).toHaveText("¿A qué hora regresó?");
  await m.toca(opcion(page, /^Otra hora/));
  const salio = new Date(salidas(estanciaId)[1].salio_en);
  const hhmm = new Date(salio.getTime() + 60 * 60_000 - 6 * 3_600_000).toISOString().slice(11, 16);
  await m.escribe(embudo(page).getByLabel("Hora", { exact: true }), hhmm, "hora");
  await m.toca(opcion(page, "Guardar"));
  await expect(resultado(page)).toHaveText("Regresó a la unidad");
  expect(m.toques, "regresó a otra hora").toBeLessThanOrEqual(4);
  const cerrada = salidas(estanciaId)[1];
  expect(cerrada.cierre).toBe("regreso");
  expect(new Date(cerrada.cerrada_en!).getTime() - salio.getTime()).toBeLessThan(61 * 60_000);
  // Queda en el historial de la ficha.
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
  await expect(ficha(page, nombre)).toBeVisible({ timeout: 20_000 });
  await masDeLaFicha(page).click();
  await expect(page.getByText("Salidas de la unidad · 1")).toBeVisible();
  await expect(page.getByText("Interconsulta en HGZ de prueba 2")).toBeVisible();
});

test("en cama de otro servicio no se ofrece «Sale de la unidad»", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Ajena ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, {
    nombre,
    cama: "mi-3",
    otroServicio: { servicio: "Medicina interna", motivo: "Manejo conjunto" },
  });
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
  await expect(ficha(page, nombre)).toBeVisible({ timeout: 20_000 });
  await masDeLaFicha(page).click();
  await expect(page.getByRole("link", { name: /^Pasa a otro servicio/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /^Sale de la unidad/ })).toHaveCount(0);
  // Por la ruta directa: lo explica y no cambia nada.
  await page.goto(`/censo/${estanciaId}/fuera`);
  await expect(page.getByText("Está en cama de otro servicio")).toBeVisible({ timeout: 20_000 });
  expect(salidas(estanciaId)).toEqual([]);
});

test("estando fuera pasa a cama de otro servicio: la salida se cierra sola y deshacer el pase la reabre", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Pase ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "310" });
  const c = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
  const llamar = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await c.schema("app").rpc(fn as never, args as never);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data;
  };
  await llamar("fn_sale_de_unidad", {
    p_estancia: estanciaId,
    p_destino: "HGZ de prueba 1",
    p_motivo: "estudio",
    p_guarda_cama: true,
  });
  // Entrevista 4 (0179): antes pedía "Regresó" primero; ahora el pase cierra la salida.
  await llamar("fn_pasa_a_otro_servicio", {
    p_estancia: estanciaId,
    p_servicio: "Cardiología",
    p_motivo: "Infarto",
    p_conserva: false,
    p_cama: "UC-1",
  });
  await expect.poll(() => salidas(estanciaId)[0]?.cierre).toBe("otro_servicio");
  expect(salidas(estanciaId)[0].cerrada_en).not.toBeNull();

  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
  const f = ficha(page, nombre);
  await expect(f).toBeVisible({ timeout: 20_000 });
  await expect(f.locator("[data-tarjeta-fuera]")).toHaveCount(0);
  // En el historial de la ficha (bajo «Más»), con su propio motivo de cierre.
  await masDeLaFicha(page).click();
  await expect(page.getByText("Salidas de la unidad · 1")).toBeVisible();
  await expect(page.getByText(/pasó a otro servicio estando fuera/)).toBeVisible();

  // Deshacer el pase la reabre (como deshacer el egreso).
  const cambio = psql(
    `select id from public.cambios_de_servicio where estancia_id = '${uuid(estanciaId)}'
      order by secuencia desc limit 1`,
  );
  await llamar("fn_deshacer_cambio_servicio", { p_cambio: cambio });
  await expect.poll(() => salidas(estanciaId)[0]?.cierre ?? null).toBeNull();
  await page.reload();
  await expect(ficha(page, nombre)).toBeVisible({ timeout: 20_000 });
  await expect(
    ficha(page, nombre)
      .locator("[data-tarjeta-fuera]")
      .filter({ hasText: "HGZ de prueba 1" })
      .first(),
  ).toBeVisible();
});

test("entrega de guardia: sección «Fuera de la unidad» entre detenidos y laboratorios (sin portada: 1 tarjeta por paciente)", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  // Todo en la guardia que se entrega (0331), a cualquier hora en que corra la prueba.
  const en = (min: number) => enLaEntrega(s.servicioId, min);
  const fuera = await pacienteEn(s, {
    nombre: `Paciente Prueba Afuera ${s.sufijo}`,
    cama: "301",
    ingresoEn: en(120),
  });
  const volvio = await pacienteEn(s, {
    nombre: `Paciente Prueba Volvio ${s.sufijo}`,
    cama: "302",
    ingresoEn: en(110),
  });
  await pacienteEn(s, {
    nombre: `Paciente Prueba Quieto ${s.sufijo}`,
    cama: "303",
    ingresoEn: en(100),
  });
  // Con el teléfono de un médico de base (el enlace del residente lo usa la página).
  const c = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
  const llamar = async (nombre: string, args: Record<string, unknown>) => {
    const { error } = await c.schema("app").rpc(nombre as never, args as never);
    if (error) throw new Error(`${nombre}: ${error.message}`);
  };
  await llamar("fn_sale_de_unidad", {
    p_estancia: fuera.estanciaId,
    p_destino: "HGZ de prueba 1",
    p_motivo: "estudio",
    p_guarda_cama: true,
    p_salio_en: en(60),
  });
  await llamar("fn_sale_de_unidad", {
    p_estancia: volvio.estanciaId,
    p_destino: "UMAE de prueba",
    p_motivo: "interconsulta",
    p_guarda_cama: true,
    p_salio_en: en(50),
  });
  await llamar("fn_regreso_a_unidad", { p_estancia: volvio.estanciaId, p_regreso_en: en(30) });
  await entrarComoResidente(page, s);
  await page.goto("/hoy/entrega");
  await page.waitForLoadState("load");
  // Sin portadas (2 dic): la entrega abre en el primer paciente; la sección va en un separador.
  await expect(actual(page).locator("[data-separador-seccion='ingresos']")).toContainText(
    "Ingresos de la guardia · 3",
    { timeout: 20_000 },
  );
  let toques = 1; // "Entregar"
  const secciones: string[] = [];
  let concentrado = 0;
  for (let i = 0; i < 40; i++) {
    const t = (await pregunta(page).textContent()) ?? "";
    if (/ entrega a Guardia /.test(t)) break;
    if (/^Pendientes · \d+$/.test(t)) concentrado = 1;
    const separador = actual(page).locator("[data-separador-seccion]");
    if (await separador.count()) {
      const sec = (await separador.getAttribute("data-separador-seccion")) ?? "";
      secciones.push(sec);
      if (sec === "fuera") {
        await expect(separador).toContainText("Fuera de la unidad · 2");
        // Primero el que está fuera (cama apartada), luego el que salió y regresó.
        await expect(
          actual(page)
            .locator("article [data-fuera]")
            .filter({ hasText: "Fuera · Estudio en HGZ de prueba 1 · desde" }),
        ).toBeVisible();
        await expect(actual(page).getByText(/su cama sigue apartada/)).toBeVisible();
        await opcion(page, "Siguiente").click();
        toques++;
        await expect(actual(page).locator("[data-etiqueta-seccion]")).toHaveText(
          "Fuera de la unidad · 2 de 2",
        );
        await expect(
          actual(page)
            .locator("article [data-regreso]")
            .filter({ hasText: "Regresó · Interconsulta en UMAE de prueba" }),
        ).toBeVisible();
      }
    }
    await opcion(page, "Siguiente").click();
    toques++;
  }
  // Solo las secciones con alguien; «fuera» entre los ingresos y los laboratorios.
  expect(secciones).toEqual(["ingresos", "fuera"]);
  // Fuera también se nombra en la revisión, entre detenidos y laboratorios.
  await expect(actual(page).locator("#s-fuera")).toContainText("2 pacientes");
  // 1 (Entregar) + 4 «Siguiente» entre 5 tarjetas + 1 a la revisión (+ concentrado). Antes, con
  // 7 portadas: 13.
  expect(toques).toBe(1 + 4 + 1 + concentrado);
});
