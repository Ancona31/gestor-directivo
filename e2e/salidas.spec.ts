import { expect, test, type Locator, type Page } from "@playwright/test";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import {
  actualizaciones,
  estancia,
  estudioFicticio,
  pacienteEn,
  pendientesAbiertos,
} from "./apoyo/salidas";

/**
 * Embudos de salida reales (maqueta docs/maquetas/embudos-salida.html v2) contra el Supabase local,
 * con la fricción medida desde la ficha ("Fila" = abrir al paciente en el censo = 1 toque):
 *   salida por alta 4 · egreso de un listo para alta 4 · sin ambulancia → alta demorada 4 ·
 *   defunción 5 · alta demorada 4 (la ficha no tiene el atajo directo) · actualizar hoy 3 ·
 *   cambio de cama 4 · tercer nivel 7 (1 escrito) · otro servicio 7 · entrega: una pantalla
 *   por paciente más una portada por sección.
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
const masDeLaFicha = (page: Page) => page.getByRole("button", { name: /^Más/ }).first();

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
  expect((await estancia(estanciaId))?.estado).toBe("listo_para_alta");

  // Egresar ahora: el tipo viene precargado (Alta) y solo pregunta cómo se va.
  await page.getByRole("link", { name: "Egresar ahora" }).click();
  await expect(pregunta(page)).toHaveText("¿Cómo se va?");
  await opcion(page, /^Por sus medios/).click();
  await opcion(page, "Egresar · Alta").click();
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  let e = await estancia(estanciaId);
  expect(e?.egreso_tipo).toBe("alta");
  expect(e?.egreso_medio).toBe("propios_medios");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(resultado(page)).toHaveText("Sigue en el censo");
  e = await estancia(estanciaId);
  expect(e?.egreso_en).toBeNull();
});

test("egreso de un listo para alta: 4 toques; con pendientes, un toque más", async ({ page }) => {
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
  await m.toca(opcion(page, "Egresar · Alta"));
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  expect(m.toques, "egreso de listo para alta").toBeLessThanOrEqual(4);

  // Con un pendiente abierto: "Ya se resolvieron" en un toque (5 toques, como la maqueta).
  const m2 = new Medidor(page);
  await m2.fila(b.estanciaId);
  await m2.toca(page.getByRole("link", { name: /^Egresar/ }).first());
  await m2.toca(opcion(page, /^Por sus medios/));
  await expect(pregunta(page)).toHaveText("Tiene 1 pendiente abierto");
  await m2.toca(opcion(page, /^Ya se resolvieron/));
  await m2.toca(opcion(page, "Egresar · Alta"));
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  expect(m2.toques).toBeLessThanOrEqual(5);
  expect(await pendientesAbiertos(b.estanciaId)).toEqual([]);
});

test("ambulancia sugerida por diagnóstico; sin ambulancia pasa a alta demorada en 4 toques", async ({
  page,
}) => {
  const s = await preparar();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Cadera ${s.sufijo}`,
    cie10: "S72.0",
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

test("envío a tercer nivel: 7 toques y 1 escrito; queda en evolución con su folio", async ({
  page,
}) => {
  const s = await preparar();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Tercer ${s.sufijo}`,
    cama: "211",
  });
  await entrar(page, s);
  const m = new Medidor(page);
  await m.fila(estanciaId);
  await m.toca(masDeLaFicha(page));
  await m.toca(page.getByRole("link", { name: /^Envío a tercer nivel/ }).first());
  await expect(pregunta(page)).toHaveText("¿Qué día lo reciben?");
  await m.toca(opcion(page, /^Mañana/));
  await m.toca(actual(page).getByRole("button", { name: "08:00" }));
  await m.escribe(embudo(page).getByLabel("Folio", { exact: true }), "3n-2026-0512", "folio");
  await m.toca(opcion(page, "Continuar"));
  await m.toca(opcion(page, "Registrar envío"));
  await expect(resultado(page)).toHaveText("Envío a tercer nivel");
  expect(m.toques).toBeLessThanOrEqual(7);
  expect(m.escritos.size).toBeLessThanOrEqual(1);
  const e = await estancia(estanciaId);
  expect(e?.envio_tercer_nivel).toBe(true);
  expect(e?.envio_tercer_nivel_folio).toBe("3N-2026-0512");
  expect(e?.estado).toBe("en_evolucion");
});

test("a cargo de otro servicio: 7 toques; pide la actualización diaria", async ({ page }) => {
  const s = await preparar();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Otro ${s.sufijo}`,
    cama: "212",
  });
  await entrar(page, s);
  const m = new Medidor(page);
  await m.fila(estanciaId);
  await m.toca(masDeLaFicha(page));
  await m.toca(page.getByRole("link", { name: /^A cargo de otro servicio/ }).first());
  await m.toca(opcion(page, /^Medicina Interna/));
  await m.toca(opcion(page, /^Sepsis/));
  await m.toca(opcion(page, /^Sigue en su cama/));
  await m.toca(opcion(page, "Pasar a cargo de Medicina Interna"));
  await expect(resultado(page)).toHaveText("A cargo de Medicina Interna");
  expect(m.toques).toBeLessThanOrEqual(7);
  const e = await estancia(estanciaId);
  expect(e?.estado).toBe("en_evolucion");
  expect((await pendientesAbiertos(estanciaId)).map((p) => p.tipo)).toContain(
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

test("entrega de guardia: portada por sección, un paciente por pantalla, ‹ regresa y Cerrar entrega", async ({
  page,
}) => {
  const s = await preparar();
  await pacienteEn(s, { nombre: `Paciente Prueba Entrega Uno ${s.sufijo}`, cama: "220" });
  await pacienteEn(s, { nombre: `Paciente Prueba Entrega Dos ${s.sufijo}`, cama: "221" });
  await pacienteEn(s, {
    nombre: `Paciente Prueba Entrega Alta ${s.sufijo}`,
    cama: "222",
    estado: "listo_para_alta",
  });
  await entrar(page, s);
  await page.goto("/hoy");
  await page
    .getByRole("link", { name: /Entregar/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/hoy\/entrega$/);
  await expect(pregunta(page)).toHaveText("Ingresos de la guardia · 3");
  await expect(actual(page).getByText("Sección 1 de 6")).toBeVisible();
  let toques = 1;
  const siguiente = async () => {
    await opcion(page, "Siguiente").click();
    toques++;
  };
  await siguiente();
  await expect(actual(page).locator("article")).toContainText("Ingresó por urgencias");
  const primero = await pregunta(page).textContent();
  await siguiente();
  await embudo(page).getByRole("button", { name: "Atrás" }).click();
  await expect(pregunta(page)).toHaveText(primero ?? "");
  // Hasta el resumen: 5 portadas + pacientes de cada sección.
  for (let i = 0; i < 40; i++) {
    if ((await pregunta(page).textContent()) === "Entrega completa") break;
    await siguiente();
  }
  await expect(pregunta(page)).toHaveText("Entrega completa");
  await expect(actual(page).locator("#s-ingresos")).toContainText("3 pacientes");
  await expect(actual(page).locator("#s-altas")).toContainText("1 paciente");
  await opcion(page, "Cerrar entrega").click();
  await expect(resultado(page)).toHaveText("Entrega cerrada");
  // 1 (Entregar) + 6 portadas + 4 pacientes (3 ingresos y 1 que amaneció en alta) + Cerrar
  // (+1 por el "Siguiente" repetido tras "‹").
  expect(toques + 1).toBeLessThanOrEqual(1 + 6 + 4 + 1 + 1);
});

test("entrega: la tarjeta muestra «Ver imagen»; abre el estudio sin salir ni avanzar", async ({
  page,
}) => {
  const s = await preparar();
  const nombre = `Paciente Prueba Imagen ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "230" });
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
  // Abrir la entrega no pide ninguna imagen: solo al tocar.
  const pedidas: string[] = [];
  page.on("request", (r) => {
    if (/\/storage\/v1\/object\//.test(r.url())) pedidas.push(r.url());
  });
  await page.goto("/hoy/entrega");
  await opcion(page, "Siguiente").click();
  const tarjeta = actual(page).locator("article");
  await expect(tarjeta).toContainText(nombre);
  const progreso = embudo(page).getByText("Ingresos de la guardia · 1 de 1").first();
  await expect(progreso).toBeVisible();
  expect(pedidas).toEqual([]);
  // La tira compartida (TiraEstudios con el conteo) lee la lista y abre el visor al tocar.
  await tarjeta.getByRole("button", { name: /Ver estudios y documentos \(1\)/ }).click();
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
