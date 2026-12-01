import { expect, test, type Locator, type Page } from "@playwright/test";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import { entrarComoResidente, estanciaDe, nssFicticio, sembrarCensoIngreso } from "./apoyo/censo";
import { camasDelCatalogo, estancia, fijarUnidadesDestino, pacienteEn } from "./apoyo/salidas";

/**
 * "Sale de la unidad": ¿se guarda su cama o se libera? (0180–0181), contra el Supabase local, con
 * los toques medidos desde la ficha ("Fila" = abrir al paciente en el censo = 1 toque):
 *   sale y se libera 8 (uno más que antes: la pregunta de la cama, sin opción preseleccionada) ·
 *   regresó pidiendo cama, a la suya que sigue libre, 3 · liberar después desde la ficha 3 ·
 *   «Liberar y usar» en el cambio de cama de otro paciente 3 (desde su paso de cama).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 } });
test.setTimeout(150_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

class Medidor {
  toques = 0;
  constructor(private readonly page: Page) {}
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
const ocupacion = (servicioId: string) =>
  Number(psql(`select estancias_activas from app.ocupacion_servicio('${uuid(servicioId)}')`));
const camasLibres = (servicioId: string) =>
  JSON.parse(psql(`select app.camas_libres('${uuid(servicioId)}')::text`)) as string[];
function salidaAbierta(estanciaId: string) {
  const t = psql(
    `select coalesce((select row_to_json(x) from (
        select s.id, s.cierre, s.cama_liberada, s.cama_liberada_en, s.cama_liberada_por, s.cama_al_regresar
          from public.salidas_de_unidad s where s.estancia_id = '${uuid(estanciaId)}'
         order by s.secuencia desc limit 1) x)::text, 'null')`,
  );
  return JSON.parse(t) as {
    id: string;
    cierre: string | null;
    cama_liberada: string | null;
    cama_liberada_en: string | null;
    cama_liberada_por: string | null;
    cama_al_regresar: string | null;
  } | null;
}

async function llamadorDe(servicioId: string, nombre: string) {
  const c = await dispositivoDe(servicioId, nombre);
  return async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await c.schema("app").rpc(fn as never, args as never);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data as Record<string, unknown>;
  };
}

test("sale y se libera en 8 toques: la cama queda libre de verdad; regresó pide cama y vuelve a la suya en 3", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["101", "102", "103"]);
  fijarUnidadesDestino(s.servicioId, ["HGZ de prueba 1", "UMAE de prueba"]);
  const nombre = `Paciente Prueba Libera ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "101" });
  const ocupadas = ocupacion(s.servicioId);
  await entrarComoResidente(page, s);

  const m = new Medidor(page);
  await m.fila(estanciaId, nombre);
  await m.toca(masDeLaFicha(page));
  await m.toca(page.getByRole("link", { name: /^Sale de la unidad/ }).first());
  await m.toca(opcion(page, /^HGZ de prueba 1/));
  await m.toca(opcion(page, /^Estudio/));
  await m.toca(opcion(page, /^Ahora/));
  await expect(pregunta(page)).toHaveText("¿Se guarda su cama?");
  // Sin opción preseleccionada.
  await expect(actual(page).locator("[aria-pressed=true]")).toHaveCount(0);
  await expect(actual(page).getByText("Sugerido")).toHaveCount(0);
  await m.toca(opcion(page, /^Se libera/));
  await expect(embudo(page).getByText("Su cama 101 queda libre para otro paciente")).toBeVisible();
  await expect(embudo(page).getByText("Se libera la 101")).toBeVisible();
  await m.toca(opcion(page, "Registrar salida"));
  await expect(resultado(page)).toHaveText("Fuera de la unidad");
  await expect(page.getByText(/su cama 101 queda libre para otro paciente/)).toBeVisible();
  expect(m.toques, "sale y se libera").toBeLessThanOrEqual(8);

  // En la base: sin cama, la salida con la cama liberada; la cama libre de verdad.
  expect(await estancia(estanciaId)).toMatchObject({ cama: null, egreso_en: null });
  expect(salidaAbierta(estanciaId)).toMatchObject({ cierre: null, cama_liberada: "101" });
  expect(ocupacion(s.servicioId)).toBe(ocupadas - 1);
  expect(camasLibres(s.servicioId)).toContain("101");

  // Sigue en el censo con su marca "sin cama"; la ficha dice que su cama se liberó.
  await page.goto("/censo");
  await page.waitForLoadState("load");
  await expect(
    page.locator("[data-fuera]:visible", { hasText: "Fuera · Estudio en HGZ de prueba 1" }),
  ).toContainText("sin cama", { timeout: 20_000 });

  // Regresó: pide cama; la que tenía sigue libre y va primero (un toque).
  const r = new Medidor(page);
  await r.fila(estanciaId, nombre);
  const tarjeta = ficha(page, nombre).locator("[data-tarjeta-fuera]");
  await expect(tarjeta.locator("[data-cama-fuera]")).toHaveText(" · su cama 101 se liberó");
  await r.toca(tarjeta.getByRole("button", { name: `Regresó: ${nombre}` }));
  await expect(pregunta(page)).toHaveText("¿A qué cama regresa?", { timeout: 20_000 });
  await expect(actual(page).getByText("Su cama 101 se liberó y sigue libre.")).toBeVisible();
  await r.toca(opcion(page, "101 · su cama"));
  await expect(resultado(page)).toHaveText("Regresó a la unidad");
  expect(r.toques, "regresó pidiendo cama").toBeLessThanOrEqual(3);
  expect(await estancia(estanciaId)).toMatchObject({ cama: "101" });
  expect(salidaAbierta(estanciaId)).toMatchObject({ cierre: "regreso", cama_al_regresar: "101" });
  expect(ocupacion(s.servicioId)).toBe(ocupadas);

  // Deshacer el regreso: otra vez fuera y sin cama.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(resultado(page)).toHaveText("Sigue fuera de la unidad, sin cama");
  expect(await estancia(estanciaId)).toMatchObject({ cama: null });

  // El historial (tras regresar de verdad) dice qué cama se liberó.
  const llamar = await llamadorDe(s.servicioId, s.medicos[0].nombre);
  await llamar("fn_regreso_a_unidad", { p_estancia: estanciaId, p_cama: "102" });
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
  await expect(ficha(page, nombre)).toBeVisible({ timeout: 20_000 });
  await masDeLaFicha(page).click();
  await expect(page.getByText(/cama 101 liberada .*regresó a la 102/)).toBeVisible();
});

test("liberar después desde la ficha (confirmación en la tarjeta) y deshacer; deshacer la salida con su cama ya ocupada no se puede", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["201", "202"]);
  const nombre = `Paciente Prueba Despues ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "201" });
  const llamar = await llamadorDe(s.servicioId, s.medicos[0].nombre);
  await llamar("fn_sale_de_unidad", {
    p_estancia: estanciaId,
    p_destino: "HGZ de prueba 1",
    p_motivo: "estudio",
    p_guarda_cama: true,
  });
  await entrarComoResidente(page, s);

  const m = new Medidor(page);
  await m.fila(estanciaId, nombre);
  const tarjeta = ficha(page, nombre).locator("[data-tarjeta-fuera]");
  await expect(tarjeta.locator("[data-cama-fuera]")).toHaveText(" · cama 201 apartada");
  await m.toca(tarjeta.getByRole("button", { name: "Liberar su cama" }));
  // Confirmación integrada (sin diálogo del navegador).
  const confirmar = tarjeta.locator("[data-confirmar-liberar]");
  await expect(confirmar).toContainText("¿Liberar la cama 201?");
  await m.toca(confirmar.getByRole("button", { name: "Liberar la 201" }));
  await expect(page.getByText("Cama 201 liberada").first()).toBeVisible();
  expect(m.toques, "liberar después").toBeLessThanOrEqual(3);
  await expect.poll(async () => (await estancia(estanciaId))?.cama ?? null).toBeNull();
  const lib = salidaAbierta(estanciaId)!;
  expect(lib).toMatchObject({ cierre: null, cama_liberada: "201" });
  expect(lib.cama_liberada_por).not.toBeNull();
  expect(camasLibres(s.servicioId)).toContain("201");

  // Deshacer desde el aviso: apartada otra vez.
  await page.getByRole("button", { name: "Deshacer" }).first().click();
  await expect(page.getByText("Cama 201 apartada otra vez").first()).toBeVisible();
  await expect.poll(async () => (await estancia(estanciaId))?.cama ?? null).toBe("201");
  // Auditado: la liberación y su deshacer quedan en la bitácora.
  expect(
    Number(
      psql(`select count(*) from auditoria.cambios where tabla = 'public.salidas_de_unidad'
             and registro_id = '${uuid(lib.id)}' and operacion = 'U'
             and (antes ->> 'cama_liberada' = '201' or despues ->> 'cama_liberada' = '201')`),
    ),
  ).toBe(2);

  // Otra salida que se libera desde el embudo; otro paciente toma la cama; Deshacer dice por qué no.
  await llamar("fn_regreso_a_unidad", { p_estancia: estanciaId });
  await page.goto(`/censo/${estanciaId}/fuera`);
  await page.waitForLoadState("load");
  await expect(pregunta(page)).toHaveText("¿A qué unidad va?", { timeout: 20_000 });
  await embudo(page).getByLabel("Unidad de destino", { exact: true }).fill("Clínica de prueba");
  await opcion(page, "Continuar").click();
  await opcion(page, /^Procedimiento/).click();
  await opcion(page, /^Ahora/).click();
  await opcion(page, /^Se libera/).click();
  await opcion(page, "Registrar salida").click();
  await expect(resultado(page)).toHaveText("Fuera de la unidad");
  // (Con el teléfono de otro médico: el enlace del residente ya lo usa la página.)
  await pacienteEn(s, {
    nombre: `Paciente Prueba Toma ${s.sufijo}`,
    cama: "201",
    quien: s.medicos[1].nombre,
  });
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(
    page.getByText(
      /No se puede deshacer la salida: registra «Regresó» y elige cama\. La cama 201 ya la ocupa Paciente Prueba Toma/,
    ),
  ).toBeVisible();
  expect(salidaAbierta(estanciaId)).toMatchObject({ cierre: null, cama_liberada: "201" });
});

test("cambio de cama: la apartada se ve «Apartada · Nombre · fuera desde …» y «Liberar y usar» con confirmación", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["301", "302"]);
  const nombreFuera = `Paciente Prueba Apartada ${s.sufijo}`;
  const fuera = await pacienteEn(s, { nombre: nombreFuera, cama: "301" });
  const nombre = `Paciente Prueba Mueve ${s.sufijo}`;
  const otro = await pacienteEn(s, { nombre, cama: "302" });
  const llamar = await llamadorDe(s.servicioId, s.medicos[0].nombre);
  await llamar("fn_sale_de_unidad", {
    p_estancia: fuera.estanciaId,
    p_destino: "UMAE de prueba",
    p_motivo: "interconsulta",
    p_guarda_cama: true,
  });
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${otro.estanciaId}/cama`);
  await page.waitForLoadState("load");
  await expect(pregunta(page)).toHaveText("¿A qué cama?", { timeout: 20_000 });
  // No se ofrece como libre; se ve apartada, con quién y desde cuándo.
  await expect(actual(page).getByRole("button", { name: "301", exact: true })).toHaveCount(0);
  const fila = actual(page).locator("[data-cama-apartada='301']");
  await expect(fila).toContainText(`Apartada · ${nombreFuera}`);
  await expect(fila).toContainText("Fuera desde");
  let toques = 0;
  await fila.getByRole("button", { name: "Liberar y usar la cama 301" }).click();
  toques++;
  await expect(fila.locator("[data-confirmar-liberar]")).toContainText(
    `${nombreFuera} sigue en el censo, sin cama`,
  );
  // Cancelar no cambia nada.
  await fila.getByRole("button", { name: "Cancelar" }).click();
  expect(salidaAbierta(fuera.estanciaId)?.cama_liberada).toBeNull();
  await fila.getByRole("button", { name: "Liberar y usar la cama 301" }).click();
  await fila.getByRole("button", { name: "Liberar y usar la 301" }).click();
  toques++;
  await expect(resultado(page)).toHaveText("Cama 301");
  expect(toques + 1, "liberar y usar desde el paso de cama").toBeLessThanOrEqual(3);
  expect(await estancia(otro.estanciaId)).toMatchObject({ cama: "301" });
  expect(await estancia(fuera.estanciaId)).toMatchObject({ cama: null, egreso_en: null });
  expect(salidaAbierta(fuera.estanciaId)).toMatchObject({ cierre: null, cama_liberada: "301" });
});

test("ingreso: la apartada se libera y se usa; regresó sin camas libres queda en espera", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["401"]);
  const nombreFuera = `Paciente Prueba Lejos ${s.sufijo}`;
  const fuera = await pacienteEn(s, { nombre: nombreFuera, cama: "401" });
  const llamar = await llamadorDe(s.servicioId, s.medicos[0].nombre);
  await llamar("fn_sale_de_unidad", {
    p_estancia: fuera.estanciaId,
    p_destino: "HGZ de prueba 1",
    p_motivo: "estudio",
    p_guarda_cama: true,
  });
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  await page.goto("/censo/ingresar?via=urgencias");
  await opcion(page, /Escribir a mano/).click();
  await page.getByLabel("Nombre completo").fill(`Paciente Prueba Nuevo ${s.sufijo}`);
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("NSS").fill(nss);
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill("1M1980OR");
  await opcion(page, "Continuar").click();
  await opcion(page, /Fractura de la epífisis inferior del radio/).click();
  await embudo(page).getByLabel("Complemento diagnóstico").fill("Fractura de radio distal");
  await opcion(page, "Continuar").click();
  await opcion(page, /Izquierdo/).click();
  await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
  const fila = actual(page).locator("[data-cama-apartada='401']");
  await expect(fila).toContainText(`Apartada · ${nombreFuera}`);
  await fila.getByRole("button", { name: "Liberar y usar la cama 401" }).click();
  await fila.getByRole("button", { name: "Liberar y usar la 401" }).click();
  // Se liberó ya (queda registrado) y el embudo sigue con la 401 elegida.
  await expect(pregunta(page)).not.toHaveText("¿En qué cama queda?");
  expect(salidaAbierta(fuera.estanciaId)).toMatchObject({ cama_liberada: "401" });
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(embudo(page).getByText("401", { exact: true }).first()).toBeVisible();
  await opcion(page, "Ingresar al censo").click();
  await expect(page.locator("[data-prueba=resultado-ingreso]")).toBeVisible({ timeout: 15_000 });
  const nuevo = await estanciaDe(nss, s.unidadId);
  expect((nuevo?.estancias as { cama: string | null }[] | undefined)?.[0]?.cama).toBe("401");

  // Su regreso: no hay camas libres; lo dice y regresa en espera de cama.
  await page.goto(`/censo/${fuera.estanciaId}/regreso?hora=ahora`);
  await page.waitForLoadState("load");
  await expect(pregunta(page)).toHaveText("¿A qué cama regresa?", { timeout: 20_000 });
  await expect(actual(page).getByText(/^No hay camas libres/)).toBeVisible();
  await opcion(page, /^Sin cama · espera en Urgencias/).click();
  await expect(resultado(page)).toHaveText("Regresó a la unidad");
  await expect(page.getByText(/en espera de cama/).first()).toBeVisible();
  expect(await estancia(fuera.estanciaId)).toMatchObject({ cama: null });
  expect(salidaAbierta(fuera.estanciaId)).toMatchObject({
    cierre: "regreso",
    cama_al_regresar: null,
  });
});
