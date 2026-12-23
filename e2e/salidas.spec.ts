import { expect, test, type Locator, type Page } from "@playwright/test";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { cierreAbiertoEnBD, enLaEntrega, relojEnVentanaEntrega } from "./apoyo/entrega";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import {
  actualizaciones,
  documentosDe,
  entregasDe,
  estancia,
  estudioFicticio,
  fijarUnidadesDestino,
  pacienteEn,
  pendientesAbiertos,
} from "./apoyo/salidas";
import { usarRecorte } from "./apoyo/recorte";

/**
 * Embudos de salida reales (maqueta docs/maquetas/embudos-salida.html v2) contra el Supabase local,
 * con la fricción medida desde la ficha ("Fila" = abrir al paciente en el censo = 1 toque):
 *   salida por alta 4 · egreso de un listo para alta 3 (Fila, Egresar, cómo se va: guarda y deja
 *   «Deshacer» en la barra «Sigue», e3-embudos-cortos) · sin ambulancia → alta demorada 4 (y en
 *   espera con quién y cuándo; «Ya se fue» egresa en 3, p20) ·
 *   defunción 5 · alta demorada 4 (la ficha no tiene el atajo directo) · actualizar hoy 3 ·
 *   cambio de cama 4 · traslado a otra unidad 8 (1 escrito; la unidad de destino es de un toque) · otro
 *   servicio 7 · traslado 7 (desde un listo para alta) · entrega: una pantalla por paciente (sin
 *   portadas, 2 dic) y «Entregar guardia» (cierra y queda registrada).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 } });
test.setTimeout(90_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

class Medidor {
  toques = 0;
  escritos = new Set<string>();
  constructor(private readonly page: Page) {}
  /** Abrir la ficha del paciente (la "Fila" de la maqueta). */
  async fila(estanciaId: string) {
    await this.page.goto(`/censo?paciente=${estanciaId}`);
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

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const resultado = (page: Page) => page.locator("[data-prueba=resultado-salida]:visible");
const masDeLaFicha = (page: Page) => page.getByRole("button", { name: "Abrir todo" }).first();

const preparar = () => sembrarCensoIngreso();
async function entrar(page: Page, s: ServicioCenso) {
  await entrarComoResidente(page, s);
}

test("salida del operado por alta: 4 toques; luego egresar y Deshacer", async ({ page }) => {
  const s = await preparar();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Salida ${s.sufijo}`,
    cama: "201",
    operado: { sangradoMl: 80 },
  });
  await entrar(page, s);
  const m = new Medidor(page);
  await m.fila(estanciaId);
  await m.toca(page.getByRole("link", { name: /Marcar salida del operado/ }).first());
  await expect(pregunta(page)).toHaveText("¿Cómo sale?");
  await m.toca(opcion(page, /^Alta/));
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await m.toca(opcion(page, "Guardar · Alta"));
  await expect(resultado(page)).toHaveText("Listo para alta");
  expect(m.toques, "salida por alta").toBeLessThanOrEqual(4);
  // Sin pantalla «Listo»: de regreso en la ficha, la barra «Sigue» ofrece lo siguiente.
  await expect(page).toHaveURL(/\/censo\?paciente=/);
  expect((await estancia(estanciaId))?.estado).toBe("listo_para_alta");

  // Sigue: Egresar. El tipo viene precargado (Alta) y solo pregunta cómo se va.
  await page
    .locator("[data-barra-sigue-principal]:visible")
    .filter({ hasText: "Sigue: Egresar" })
    .click();
  await expect(pregunta(page)).toHaveText("¿Cómo se va?");
  await opcion(page, /^Por sus medios/).click();
  // Operado: su radiografía de control nació sola al registrar la cirugía (0139) y sigue abierta.
  await expect(pregunta(page)).toHaveText("Tiene 1 pendiente abierto");
  // Listo para alta: la última respuesta egresa, sin «Revisa y confirma» (e3-embudos-cortos).
  await opcion(page, /^Ya se resolvieron/).click();
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  let e = await estancia(estanciaId);
  expect(e?.egreso_tipo).toBe("alta");
  expect(e?.egreso_medio).toBe("propios_medios");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(resultado(page)).toHaveText("Sigue en el censo");
  e = await estancia(estanciaId);
  expect(e?.egreso_en).toBeNull();
});

test("egreso de un listo para alta: 3 toques; con pendientes, un toque más", async ({ page }) => {
  const s = await preparar();
  const a = await pacienteEn(s, {
    nombre: `Paciente Prueba Listo ${s.sufijo}`,
    cama: "202",
    estado: "listo_para_alta",
  });
  const b = await pacienteEn(s, {
    nombre: `Paciente Prueba Pendiente ${s.sufijo}`,
    cama: "203",
    estado: "listo_para_alta",
    pendientes: ["rx_control"],
  });
  await entrar(page, s);
  const m = new Medidor(page);
  await m.fila(a.estanciaId);
  await m.toca(page.getByRole("link", { name: /^Egresar/ }).first());
  await m.toca(opcion(page, /^Por sus medios/));
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  expect(m.toques, "egreso de listo para alta").toBeLessThanOrEqual(3);

  // Con un pendiente abierto: "Ya se resolvieron" en un toque (5 toques, como la maqueta).
  const m2 = new Medidor(page);
  await m2.fila(b.estanciaId);
  await m2.toca(page.getByRole("link", { name: /^Egresar/ }).first());
  await m2.toca(opcion(page, /^Por sus medios/));
  await expect(pregunta(page)).toHaveText("Tiene 1 pendiente abierto");
  await m2.toca(opcion(page, /^Ya se resolvieron/));
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  expect(m2.toques).toBeLessThanOrEqual(4);
  expect(await pendientesAbiertos(b.estanciaId)).toEqual([]);
});

test("ambulancia sugerida por diagnóstico; sin ambulancia pasa a alta demorada en 4 toques", async ({
  page,
}) => {
  const s = await preparar();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Cadera ${s.sufijo}`,
    cie10: "S72.0",
    complemento: "Fractura de cuello femoral izquierdo",
    cama: "204",
    estado: "listo_para_alta",
  });
  await entrar(page, s);
  const m = new Medidor(page);
  await m.fila(estanciaId);
  await m.toca(page.getByRole("link", { name: /^Egresar/ }).first());
  await expect(actual(page).getByText(/Sugerido por su diagnóstico/)).toBeVisible();
  await expect(opcion(page, /^En ambulancia/)).toContainText("Sugerido");
  await m.toca(opcion(page, /^En ambulancia/));
  await expect(pregunta(page)).toHaveText("¿Ya está la ambulancia?");
  await m.toca(opcion(page, /^Ya se pidió, no hay ambulancia/));
  await expect(resultado(page)).toHaveText("Alta demorada · sin ambulancia");
  expect(m.toques).toBeLessThanOrEqual(4);
  const e = await estancia(estanciaId);
  expect(e?.estado).toBe("alta_demorada");
  expect(e?.egreso_en).toBeNull();
});

test("alta demorada sin ambulancia: en espera con quién y cuándo; «Ya se fue» egresa sin volver a preguntar", async ({
  page,
}) => {
  const s = await preparar();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Espera ${s.sufijo}`,
    cie10: "S72.0",
    complemento: "Fractura de cuello femoral derecho",
    cama: "209",
    estado: "listo_para_alta",
  });
  await entrar(page, s);
  // Sin ambulancia: «Ya se pidió».
  await page.goto(`/censo/${estanciaId}/egreso`);
  await opcion(page, /^En ambulancia/).click();
  await opcion(page, /^Ya se pidió, no hay ambulancia/).click();
  await expect(resultado(page)).toHaveText("Alta demorada · sin ambulancia");

  // El residente ya no ve «Egresar» como tarea: ni en «Ahora» ni en el modo pendientes.
  await page.goto("/hoy");
  await expect(page.locator("[data-ahora]")).toBeVisible();
  await expect(page.locator("[data-ahora]")).not.toContainText("209");
  await expect(page.locator("[data-ahora]")).not.toContainText("ya puede irse");
  await page.goto("/pendientes?vista=modo");
  await expect(page.locator("main")).not.toContainText("Egresar · la 209");

  // La ficha: la espera con causa, quién y cuándo, y un solo «Ya se fue».
  const m = new Medidor(page);
  await m.fila(estanciaId);
  const espera = page.getByRole("status").filter({ hasText: "En espera: sin ambulancia" });
  await expect(espera).toBeVisible();
  await expect(espera).toContainText(/la marcó .+ a las \d{2}:\d{2}/);
  await expect(page.getByRole("link", { name: /^Egresar/ })).toHaveCount(0);
  const tarjeta = page.locator("[data-demora]");
  await expect(tarjeta).toContainText(/Sin ambulancia · la marcó/);
  await expect(tarjeta.locator("[data-ambulancia-pedida]")).toContainText("Ambulancia pedida por");
  await m.toca(tarjeta.getByRole("link", { name: "Ya se fue" }));
  await expect(pregunta(page)).toHaveText("¿Cómo se va?");
  await m.toca(opcion(page, /^En ambulancia/));
  // No vuelve a preguntar por la ambulancia: egresa.
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  expect(m.toques).toBeLessThanOrEqual(3);
  const e = await estancia(estanciaId);
  expect(e?.egreso_en).not.toBeNull();
  expect(e?.egreso_medio).toBe("ambulancia");
  expect(await pendientesAbiertos(estanciaId)).toEqual([]);
});

test("defunción desde un listo para alta: 5 toques, tono sobrio, sin medio de egreso", async ({
  page,
}) => {
  const s = await preparar();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Defuncion ${s.sufijo}`,
    cama: "205",
    estado: "listo_para_alta",
  });
  await entrar(page, s);
  const m = new Medidor(page);
  await m.fila(estanciaId);
  await m.toca(page.getByRole("link", { name: /^Egresar/ }).first());
  await m.toca(actual(page).getByRole("button", { name: "No es alta: cambiar tipo de egreso" }));
  await expect(pregunta(page)).toHaveText("¿Cómo egresa?");
  await m.toca(opcion(page, /^Defunción/));
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(embudo(page)).toHaveAccessibleName(/^Egreso por defunción/);
  await expect(actual(page).locator("#s-medio")).toHaveCount(0);
  await m.toca(opcion(page, "Registrar defunción"));
  await expect(resultado(page)).toHaveText("Defunción registrada");
  expect(m.toques).toBeLessThanOrEqual(5);
  const e = await estancia(estanciaId);
  expect(e?.egreso_tipo).toBe("defuncion");
  expect(e?.egreso_medio).toBeNull();
});

test("salida en evolución exige motivo; complicación escrita y Hb sugerida por sangrado", async ({
  page,
}) => {
  const s = await preparar();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Evolucion ${s.sufijo}`,
    cama: "206",
    operado: { sangradoMl: 180 },
  });
  await entrar(page, s);
  await page.goto(`/censo/${estanciaId}/salida`);
  await opcion(page, /^En evolución/).click();
  await expect(pregunta(page)).toHaveText("¿Por qué sigue en evolución?");
  await opcion(page, /^Complicación/).click();
  await expect(pregunta(page)).toHaveText("¿Qué complicación?");
  await opcion(page, /^Otra$/).click();
  await embudo(page).getByLabel("Complicación", { exact: true }).fill("Seroma de la herida");
  await opcion(page, "Continuar").click();
  await expect(pregunta(page)).toHaveText("¿Pedimos Hb posquirúrgica?");
  await expect(opcion(page, /^Sí, agregar pendiente/)).toContainText("Sugerido");
  await opcion(page, /^Sí, agregar pendiente/).click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await opcion(page, "Guardar · En evolución").click();
  await expect(resultado(page)).toHaveText("En evolución");
  const e = await estancia(estanciaId);
  expect(e?.estado).toBe("en_evolucion");
  expect(e?.estado_motivo).toBe("Complicación posquirúrgica: Seroma de la herida");
  expect((await pendientesAbiertos(estanciaId)).map((p) => p.tipo)).toContain("hb_posquirurgica");
});

test("alta demorada desde la ficha («¿No puede irse aún?»): 3 toques y Deshacer", async ({
  page,
}) => {
  const s = await preparar();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Demora ${s.sufijo}`,
    cama: "207",
    estado: "listo_para_alta",
  });
  await entrar(page, s);
  const m = new Medidor(page);
  await m.fila(estanciaId);
  await m.toca(page.getByRole("link", { name: "¿No puede irse aún?" }).first());
  await expect(pregunta(page)).toHaveText("¿Por qué sigue en piso?");
  await m.toca(opcion(page, /^Papeleo/));
  await expect(resultado(page)).toHaveText("Alta demorada");
  expect(m.toques).toBeLessThanOrEqual(3);
  expect((await estancia(estanciaId))?.estado_motivo).toBe("Papeleo");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(resultado(page)).toHaveText("Sigue en listo para alta");
  expect((await estancia(estanciaId))?.estado).toBe("listo_para_alta");
});

test("actualizar hoy: 3 toques con nota opcional", async ({ page }) => {
  const s = await preparar();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Actualizar ${s.sufijo}`,
    cama: "208",
    estado: "en_evolucion",
    motivo: "Manejo médico",
  });
  await entrar(page, s);
  const m = new Medidor(page);
  await m.fila(estanciaId);
  await m.toca(page.getByRole("link", { name: /^Actualizar hoy/ }).first());
  await expect(pregunta(page)).toHaveText("¿Cómo sigue hoy?");
  await m.escribe(
    embudo(page).getByLabel("Nota (opcional)"),
    "Afebril, tolera la vía oral",
    "nota",
  );
  await m.toca(opcion(page, /^Sigue igual/));
  await expect(resultado(page)).toHaveText("Actualizado · Sigue igual");
  expect(m.toques).toBeLessThanOrEqual(3);
  expect(await actualizaciones(estanciaId)).toEqual([
    expect.objectContaining({ valor: "sigue_igual", texto: "Afebril, tolera la vía oral" }),
  ]);
});

test("cambio de cama del catálogo: 4 toques y Deshacer", async ({ page }) => {
  const s = await preparar();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Cama ${s.sufijo}`,
    cama: "209",
  });
  await pacienteEn(s, { nombre: `Paciente Prueba Vecino ${s.sufijo}`, cama: "210" });
  await entrar(page, s);
  const m = new Medidor(page);
  await m.fila(estanciaId);
  await m.toca(masDeLaFicha(page));
  await m.toca(page.getByRole("link", { name: /^Cambiar de cama/ }).first());
  await expect(pregunta(page)).toHaveText("¿A qué cama?");
  await expect(actual(page).locator('[data-opcion="210"]')).toHaveCount(0); // ocupada
  await m.toca(actual(page).getByRole("button", { name: "Otra" }));
  await embudo(page).getByLabel("Cama", { exact: true }).fill("215");
  await opcion(page, "Guardar").click();
  await expect(resultado(page)).toHaveText("Cama 215");
  expect((await estancia(estanciaId))?.cama).toBe("215");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(resultado(page)).toHaveText("Sigue en la cama 209");
  expect((await estancia(estanciaId))?.cama).toBe("209");
});

test("traslado a otra unidad: 8 toques y 1 escrito; unidad de la lista del jefe; queda en evolución con su folio", async ({
  page,
}) => {
  const s = await preparar();
  fijarUnidadesDestino(s.servicioId, ["UMAE de Prueba Uno", "Hospital de Prueba Dos"]);
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Tercer ${s.sufijo}`,
    cama: "211",
  });
  await entrar(page, s);
  const m = new Medidor(page);
  await m.fila(estanciaId);
  await m.toca(masDeLaFicha(page));
  await m.toca(page.getByRole("link", { name: /^Traslado a otra unidad/ }).first());
  await expect(pregunta(page)).toHaveText("¿Qué unidad lo recibe?");
  await expect(opcion(page, "Otra unidad")).toBeVisible();
  await m.toca(opcion(page, "UMAE de Prueba Uno"));
  await expect(pregunta(page)).toHaveText("¿Qué día lo reciben?");
  await m.toca(opcion(page, /^Mañana/));
  await m.toca(actual(page).getByRole("button", { name: "08:00" }));
  await m.escribe(embudo(page).getByLabel("Folio", { exact: true }), "3n-2026-0512", "folio");
  await m.toca(opcion(page, "Continuar"));
  await m.toca(opcion(page, "Registrar traslado"));
  await expect(resultado(page)).toHaveText("Traslado a otra unidad");
  expect(m.toques).toBeLessThanOrEqual(8);
  expect(m.escritos.size).toBeLessThanOrEqual(1);
  const e = await estancia(estanciaId);
  expect(e?.envio_tercer_nivel).toBe(true);
  expect(e?.envio_tercer_nivel_folio).toBe("3N-2026-0512");
  expect(e?.envio_tercer_nivel_destino).toBe("UMAE de Prueba Uno");
  expect(e?.estado).toBe("en_evolucion");
});

test("manejo conjunto conservando su cama: 8 toques; la marca, no un pendiente", async ({
  page,
}) => {
  const s = await preparar();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Otro ${s.sufijo}`,
    cama: "212",
  });
  await entrar(page, s);
  const m = new Medidor(page);
  await m.fila(estanciaId);
  await m.toca(masDeLaFicha(page));
  await m.toca(page.getByRole("link", { name: /^Otro servicio/ }).first());
  await m.toca(opcion(page, /^Manejo conjunto/));
  await m.toca(opcion(page, /^Medicina interna/));
  await m.toca(opcion(page, /^Sepsis/));
  await m.toca(opcion(page, /^Conserva su cama/));
  await m.toca(opcion(page, "Guardar manejo conjunto"));
  await expect(resultado(page)).toHaveText("Manejo conjunto · Medicina interna");
  expect(m.toques).toBeLessThanOrEqual(8);
  expect((await estancia(estanciaId))?.cama).toBe("212");
  const e = await estancia(estanciaId);
  expect(e?.estado).toBe("en_evolucion");
  // Manejo conjunto (0556): una marca, no el pendiente «a cargo de otro servicio».
  expect((await pendientesAbiertos(estanciaId)).map((p) => p.tipo)).not.toContain(
    "a_cargo_otro_servicio",
  );
});

test("marcar grave con motivo de un toque y Deshacer", async ({ page }) => {
  const s = await preparar();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Grave ${s.sufijo}`,
    cama: "213",
  });
  await entrar(page, s);
  await page.goto(`/censo/${estanciaId}/grave`);
  await expect(pregunta(page)).toHaveText("¿Por qué está grave?");
  await opcion(page, /^Derrame pleural/).click();
  await expect(resultado(page)).toHaveText("Marcado grave");
  expect((await estancia(estanciaId))?.grave_motivo).toBe("Derrame pleural");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(resultado(page)).toHaveText("Ya no está grave");
  expect((await estancia(estanciaId))?.grave).toBe(false);
});

test("entrega de guardia: una tarjeta por paciente (sin portadas), ‹ regresa y la guardia entrega a la guardia", async ({
  page,
}) => {
  const s = await preparar();
  // Ingresaron en la guardia que se entrega (0331), a cualquier hora en que corra la prueba.
  await pacienteEn(s, {
    nombre: `Paciente Prueba Entrega Uno ${s.sufijo}`,
    cama: "220",
    ingresoEn: enLaEntrega(s.servicioId, 30),
  });
  await pacienteEn(s, {
    nombre: `Paciente Prueba Entrega Dos ${s.sufijo}`,
    cama: "221",
    ingresoEn: enLaEntrega(s.servicioId, 20),
  });
  await pacienteEn(s, {
    nombre: `Paciente Prueba Entrega Alta ${s.sufijo}`,
    cama: "222",
    estado: "listo_para_alta",
    ingresoEn: enLaEntrega(s.servicioId, 10),
  });
  // La base solo acepta el cierre de las 05:00 a las 07:00 siguientes (0330, 0592).
  test.skip(!cierreAbiertoEnBD(s.servicioId), "La base está fuera del horario de la entrega");
  // El acceso a la entrega solo se ve de las 05:00 a las 07:00 siguientes (2 dic, punto 3; 0592).
  await relojEnVentanaEntrega(page, s.servicioId);
  await entrar(page, s);
  await page.goto("/hoy");
  await page
    .getByRole("link", { name: /Entregar/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/hoy\/entrega$/);
  // Sin portada: la primera pantalla ya es el primer paciente, con su sección en un separador
  // ligero y en una etiqueta de la tarjeta; un solo avance para toda la entrega.
  await expect(actual(page).locator("article")).toContainText("Ingresó por urgencias");
  await expect(actual(page).locator("[data-separador-seccion='ingresos']")).toContainText(
    "Ingresos de la guardia · 3",
  );
  await expect(actual(page).locator("[data-etiqueta-seccion]")).toHaveText(
    "Ingresos de la guardia · 1 de 3",
  );
  await expect(embudo(page).getByText("1 de 4", { exact: true }).first()).toBeVisible();
  await expect(actual(page).getByText(/^Sección \d+ de \d+$/)).toHaveCount(0);
  let toques = 1;
  const siguiente = async () => {
    await opcion(page, "Siguiente").click();
    toques++;
  };
  const primero = await pregunta(page).textContent();
  await siguiente();
  // El segundo de la misma sección: sin separador, con su etiqueta.
  await expect(actual(page).locator("[data-separador-seccion]")).toHaveCount(0);
  await expect(actual(page).locator("[data-etiqueta-seccion]")).toHaveText(
    "Ingresos de la guardia · 2 de 3",
  );
  await embudo(page).getByRole("button", { name: "Atrás" }).click();
  await expect(pregunta(page)).toHaveText(primero ?? "");
  // Hasta el resumen: un «Siguiente» por paciente (+ el concentrado de pendientes, si hay alguno:
  // ronda del 2 dic, punto 28). Ninguna pantalla sin paciente.
  let concentrado = 0;
  for (let i = 0; i < 40; i++) {
    const t = (await pregunta(page).textContent()) ?? "";
    if (/ entrega a Guardia /.test(t)) break;
    if (/^Pendientes · \d+$/.test(t)) concentrado = 1;
    else await expect(actual(page).locator("article")).toHaveCount(1);
    await siguiente();
  }
  // De guardia a guardia (0185): el servicio de prueba tiene una sola guardia (A), así que la
  // rotación es A → A. Nadie se elige: no hay lista de personas.
  await expect(pregunta(page)).toHaveText("Guardia A entrega a Guardia A");
  await expect(actual(page).locator("#s-ingresos")).toContainText("3 pacientes");
  await expect(actual(page).locator("#s-altas")).toContainText("1 paciente");
  // Las secciones vacías solo se nombran aquí.
  await expect(actual(page).locator("#s-posoperados")).toContainText("Sin pacientes");
  await expect(actual(page).locator("[data-equipo='entrega'] [data-integrante]")).toContainText([
    s.residente,
  ]);
  await expect(opcion(page, s.medicos[0].nombre)).toHaveCount(0);
  // Un solo botón cierra y registra.
  await opcion(page, "Entregar guardia").click();
  toques++;
  await expect(resultado(page)).toHaveText("Entrega cerrada");
  await expect(
    page.getByText(/^Guardia A → Guardia A · \d{1,2} \w{3} \d{2}:\d{2} · 4 pacientes$/),
  ).toBeVisible();
  // 1 (abrir) + 3 «Siguiente» entre los 4 pacientes + 1 a la revisión (+ el concentrado) +
  // «Entregar guardia» (+1 por el «Siguiente» repetido tras «‹»). Antes, con 6 portadas: 13.
  expect(toques).toBe(1 + 3 + 1 + concentrado + 1 + 1);
  await expect.poll(async () => (await entregasDe(s.servicioId)).length).toBe(1);
  const [registro] = await entregasDe(s.servicioId);
  expect(registro.recibe_id).toBeNull();
  expect(registro.entrega_por).toBeTruthy(); // quién tocó el botón: solo auditoría
  expect(registro.guardia_entrega_id).toBeTruthy();
  expect(registro.guardia_recibe_id).toBeTruthy();
  expect(registro.pacientes).toBe(4);
  expect((registro.secciones as Record<string, number>).ingresos).toBe(3);
});

test("entrega: la tarjeta muestra «Radiografías 1»; abre el estudio sin salir ni avanzar", async ({
  page,
}) => {
  const s = await preparar();
  const nombre = `Paciente Prueba Imagen ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, {
    nombre,
    cama: "230",
    ingresoEn: enLaEntrega(s.servicioId),
  });
  // Un JPEG generado en el navegador (cuadro gris con una línea): nada de una persona.
  const base64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 240;
    const x = c.getContext("2d")!;
    x.fillStyle = "#333";
    x.fillRect(0, 0, 320, 240);
    x.strokeStyle = "#ddd";
    x.lineWidth = 8;
    x.beginPath();
    x.moveTo(60, 200);
    x.lineTo(260, 40);
    x.stroke();
    return c.toDataURL("image/jpeg", 0.8).split(",")[1];
  });
  await estudioFicticio(s, estanciaId, Buffer.from(base64, "base64"));
  // El enlace del residente se crea después: un enlace nuevo deja sin valor al anterior.
  await entrar(page, s);
  // Abrir la entrega no pide ninguna imagen (solo la lista de lo adjunto): la imagen, al tocar.
  const pedidas: string[] = [];
  page.on("request", (r) => {
    if (/\/storage\/v1\/object\//.test(r.url())) pedidas.push(r.url());
  });
  await page.goto("/hoy/entrega");
  // Sin portada: la entrega abre en el primer paciente.
  const tarjeta = actual(page).locator("article");
  await expect(tarjeta).toContainText(nombre);
  const progreso = embudo(page).getByText("Ingresos de la guardia · 1 de 1").first();
  await expect(progreso).toBeVisible();
  expect(pedidas).toEqual([]);
  // Lo que tiene en la ficha, por tipo (ronda del 2 dic, punto 27): «Radiografías 1» abre el visor.
  await tarjeta.getByRole("button", { name: "Ver radiografías (1)" }).click();
  const visor = page.getByRole("dialog", { name: "Radiografía · Muñeca izquierda AP" });
  const img = visor.getByRole("img", { name: "Radiografía · Muñeca izquierda AP" });
  await expect(img).toBeVisible();
  await expect
    .poll(() => img.evaluate((i: HTMLImageElement) => (i.complete ? i.naturalWidth : 0)))
    .toBe(320);
  await visor.getByRole("button", { name: "Cerrar" }).first().click();
  await expect(visor).toHaveCount(0);
  // Sigue en el mismo paciente y el mismo progreso.
  await expect(tarjeta).toContainText(nombre);
  await expect(progreso).toBeVisible();
});

test("anular ingreso desde la ficha durante el plazo, con el tiempo en palabras", async ({
  page,
}) => {
  const s = await preparar();
  const { estanciaId, nss } = await pacienteEn(s, {
    nombre: `Paciente Prueba Anular ${s.sufijo}`,
    cama: "250",
  });
  await entrar(page, s);
  await page.goto(`/censo?paciente=${estanciaId}`);
  const anular = page.getByRole("button", { name: /^Anular ingreso · quedan 1[45] minutos$/ });
  await expect(anular).toBeVisible();
  await anular.click();
  await expect(page.getByText("Ingreso anulado").first()).toBeVisible();
  await expect
    .poll(async () => (await estancia(estanciaId))?.egreso_tipo)
    .toBe("registro_invalido");
  expect(nss).toBeTruthy();
});

test("anular ingreso: quien no hizo el ingreso no ve el botón", async ({ page }) => {
  const s = await preparar();
  // Lo ingresa otra persona del servicio (un médico de base), dentro del plazo.
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Ajeno ${s.sufijo}`,
    cama: "251",
    quien: s.medicos[0].nombre,
  });
  await entrar(page, s);
  await page.goto(`/censo?paciente=${estanciaId}`);
  await expect(page.getByText(`Paciente Prueba Ajeno ${s.sufijo}`).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Anular ingreso/ })).toHaveCount(0);
});

test("traslado: unidad de la lista del jefe («Otra» escrita también); queda en el egreso", async ({
  page,
}) => {
  const s = await preparar();
  fijarUnidadesDestino(s.servicioId, ["UMAE de Prueba Uno"]);
  const a = await pacienteEn(s, {
    nombre: `Paciente Prueba Traslado ${s.sufijo}`,
    cama: "260",
    estado: "listo_para_alta",
  });
  const b = await pacienteEn(s, {
    nombre: `Paciente Prueba Traslado Otra ${s.sufijo}`,
    cama: "261",
    estado: "listo_para_alta",
  });
  await entrar(page, s);
  const m = new Medidor(page);
  await m.fila(a.estanciaId);
  await m.toca(page.getByRole("link", { name: /^Egresar/ }).first());
  await m.toca(actual(page).getByRole("button", { name: "No es alta: cambiar tipo de egreso" }));
  await m.toca(opcion(page, /^Traslado a otra unidad/));
  await expect(pregunta(page)).toHaveText("¿A qué unidad va?");
  await m.toca(opcion(page, "UMAE de Prueba Uno"));
  await m.toca(opcion(page, /^Por sus medios/));
  await expect(actual(page).locator("#s-ud")).toContainText("UMAE de Prueba Uno");
  await m.toca(opcion(page, "Egresar · Traslado"));
  await expect(resultado(page)).toHaveText("Egresado · Traslado");
  // Como la defunción (5) más la unidad y cómo se va.
  expect(m.toques).toBeLessThanOrEqual(7);
  const e = await estancia(a.estanciaId);
  expect(e?.egreso_tipo).toBe("traslado");
  expect(e?.egreso_destino).toBe("UMAE de Prueba Uno");

  // "Otra unidad": se escribe.
  await page.goto(`/censo/${b.estanciaId}/egreso`);
  await actual(page).getByRole("button", { name: "No es alta: cambiar tipo de egreso" }).click();
  await opcion(page, /^Traslado a otra unidad/).click();
  await expect(pregunta(page)).toHaveText("¿A qué unidad va?");
  await opcion(page, "Otra unidad").click();
  await expect(pregunta(page)).toHaveText("¿Qué unidad?");
  await embudo(page)
    .getByLabel("Unidad de destino", { exact: true })
    .fill("Hospital de Prueba Tres");
  await opcion(page, "Continuar").click();
  await expect(pregunta(page)).toHaveText("¿Cómo se va?");
  await opcion(page, /^Por sus medios/).click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await opcion(page, "Egresar · Traslado").click();
  await expect(resultado(page)).toHaveText("Egresado · Traslado");
  expect((await estancia(b.estanciaId))?.egreso_destino).toBe("Hospital de Prueba Tres");
});

test("alta voluntaria: foto del formato firmado opcional en el resumen; no bloquea", async ({
  page,
}) => {
  const s = await preparar();
  const a = await pacienteEn(s, {
    nombre: `Paciente Prueba Voluntaria ${s.sufijo}`,
    cama: "262",
    estado: "listo_para_alta",
  });
  const b = await pacienteEn(s, {
    nombre: `Paciente Prueba Voluntaria Sin ${s.sufijo}`,
    cama: "263",
    estado: "listo_para_alta",
  });
  await entrar(page, s);
  // Con foto: una foto generada en el navegador (un cuadro gris, nada de nadie).
  await page.goto(`/censo/${a.estanciaId}/egreso`);
  await actual(page).getByRole("button", { name: "No es alta: cambiar tipo de egreso" }).click();
  await opcion(page, /^Alta voluntaria/).click();
  await expect(pregunta(page)).toHaveText("¿Cómo se va?");
  await opcion(page, /^Por sus medios/).click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(actual(page).getByText("Opcional; no detiene el egreso.")).toBeVisible();
  const base64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 600;
    c.height = 800;
    const x = c.getContext("2d")!;
    x.fillStyle = "#eee";
    x.fillRect(0, 0, 600, 800);
    x.fillStyle = "#999";
    x.fillRect(60, 80, 480, 20);
    return c.toDataURL("image/jpeg", 0.8).split(",")[1];
  });
  await page.locator("input[data-entrada=formato-alta-voluntaria]").setInputFiles({
    name: "formato.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(base64, "base64"),
  });
  // Paso de recorte (la foto sintética es toda hoja: no hay borde que encontrar).
  await usarRecorte(page, { detectada: false });
  await expect(actual(page).getByText("Formato firmado guardado")).toBeVisible({ timeout: 20_000 });
  await opcion(page, "Egresar · Alta voluntaria").click();
  await expect(resultado(page)).toHaveText("Egresado · Alta voluntaria");
  expect((await estancia(a.estanciaId))?.egreso_tipo).toBe("alta_voluntaria");
  expect(await documentosDe(a.estanciaId)).toEqual([
    { titulo: "Formato de alta voluntaria firmado", paginas: 1 },
  ]);

  // Sin foto: egresa igual.
  await page.goto(`/censo/${b.estanciaId}/egreso`);
  await actual(page).getByRole("button", { name: "No es alta: cambiar tipo de egreso" }).click();
  await opcion(page, /^Alta voluntaria/).click();
  await expect(pregunta(page)).toHaveText("¿Cómo se va?");
  await opcion(page, /^Por sus medios/).click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await opcion(page, "Egresar · Alta voluntaria").click();
  await expect(resultado(page)).toHaveText("Egresado · Alta voluntaria");
  expect(await documentosDe(b.estanciaId)).toEqual([]);
});
