import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { clienteJefe } from "./apoyo/mi-servicio-bloques";
import { rutaAparte } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  leerPorCambios,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Fase 3 · El Piso con el registro de cambios encendido (docs/propuestas/fase-3-registro-de-cambios.md):
 * lo de otra persona llega igual que siempre, pero la pantalla se relee solo si cambió algo de lo suyo, y
 * el interruptor se puede mover con la pantalla abierta. Las pruebas del en vivo de siempre corren también
 * así; apagado, con E2E_POR_CAMBIOS=0. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const EN_VIVO = { timeout: 5_000 };
/** Ya sin canal nuevo que espere: el aviso se junta en 1.5 s como mucho. */
const MARGEN_MS = 4_000;

async function escenario(porCambios: boolean) {
  const sufijo = Math.random().toString(16).slice(2, 6);
  const otra = `Andrea Prueba Chan ${sufijo}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: otra, grado: "R3", guardia: "B" }],
  });
  leerPorCambios(j.servicioId, porCambios);
  const d = await dispositivoDe(j.servicioId, otra);
  const nombre = `Manuel Prueba Dzul ${sufijo}`;
  const ingreso = {
    p_via_ingreso: "urgencias",
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S82.6",
    p_diagnostico_texto: "Fractura de tobillo, Weber B",
    p_lado: "izquierdo",
    p_requiere_protocolo: false,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  };
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    ...ingreso,
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
    p_nss: nssFicticio(),
    p_cama: "301",
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estancia = (data as { estancia_id: string }).estancia_id;
  /** Lo que hace la otra persona desde su equipo. */
  const agregar = async (texto: string) => {
    const r = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estancia,
      p_tipo: "otro",
      p_descripcion: texto,
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
  };
  const ingresar = async (otroNombre: string, cama: string) => {
    const r = await d.schema("app").rpc("fn_ingresar_paciente", {
      ...ingreso,
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: otroNombre,
      p_nss: nssFicticio(),
      p_cama: cama,
    } as never);
    if (r.error) throw new Error(`ingreso: ${r.error.message}`);
    return (r.data as unknown as { estancia_id: string }).estancia_id;
  };
  const cambiarCama = async (cama: string) => {
    const r = await d
      .schema("app")
      .rpc("fn_cambiar_cama", { p_estancia: estancia, p_cama: cama } as never);
    if (r.error) throw new Error(`cama: ${r.error.message}`);
  };
  const llamar = async (fn: string, args: Record<string, unknown>) => {
    const r = await d.schema("app").rpc(fn as never, args as never);
    if (r.error) throw new Error(`${fn}: ${r.error.message}`);
  };
  return { j, otra, nombre, estancia, agregar, ingresar, cambiarCama, llamar };
}

/** Una residente con la pantalla abierta, el canal listo y las veces que se releyó desde entonces. */
async function mirar(browser: Browser, j: { servicioId: string; residente: string }, ruta: string) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  const errores: string[] = [];
  page.on("pageerror", (x) => errores.push(x.message));
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.goto(ruta);
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) await enterado.click();
  await page.waitForLoadState("load");
  await page.waitForTimeout(MARGEN_MS);
  const releidas: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (
      u.pathname === ruta.split("?")[0] &&
      r.headers()["rsc"] === "1" &&
      !r.headers()["next-router-prefetch"]
    )
      releidas.push(u.pathname);
  });
  return { page, errores, releidas };
}

const tabla = (page: Page) =>
  page.getByRole("region", { name: "Pacientes del censo (datos de prueba)" });

test("Pendientes: lo de otra persona llega con una sola lectura, y lo que no es suyo no la relee", async ({
  browser,
}) => {
  const e = await escenario(true);
  const { page, errores, releidas } = await mirar(browser, e.j, "/pendientes");
  const pedidos = page.locator("[data-pedido-hoy]");
  let suyas = 0;
  page.on("request", (r) => {
    if (rutaAparte("pendientesPorPaciente").test(r.url())) suyas += 1;
  });

  // El nombre de un médico no sale en esta pantalla.
  psql(`update public.personal set nombre_completo = nombre_completo || ' Dos'
         where servicio_id = '${e.j.servicioId}' and nombre_completo = '${e.j.medicos[2]}'`);
  await page.waitForTimeout(MARGEN_MS);
  expect(releidas, "lo que no es suyo no la relee").toEqual([]);

  await e.agregar("Hablar con el familiar");
  await expect(pedidos.filter({ hasText: "Hablar con el familiar" })).toHaveCount(1, EN_VIVO);
  await page.waitForTimeout(MARGEN_MS);
  expect(suyas, "un cambio, una lectura").toBe(1);
  expect(releidas, "la página no se relee").toEqual([]);
  expect(errores).toEqual([]);
});

test("censo: el interruptor se apaga y se enciende con la pantalla abierta, y nada deja de llegar", async ({
  browser,
}) => {
  const e = await escenario(true);
  const { page, errores } = await mirar(browser, e.j, "/censo");
  await expect(tabla(page)).toContainText(e.nombre);
  await esperarHidratacion(tabla(page).locator("tr[data-clave]").first());
  const llega = async (texto: string) => {
    await e.agregar(texto);
    await expect(tabla(page)).toContainText(texto, EN_VIVO);
    await page.waitForTimeout(MARGEN_MS);
  };
  await llega("Revisar la férula");
  leerPorCambios(e.j.servicioId, false);
  await llega("Revisar el drenaje");
  await llega("Revisar el vendaje");
  leerPorCambios(e.j.servicioId, true);
  await llega("Revisar la glucosa");
  await llega("Revisar la presión");
  expect(errores).toEqual([]);
});

test("censo: si cambió, entró o salió un paciente se lee solo su renglón", async ({ browser }) => {
  const e = await escenario(true);
  await e.ingresar("Rosa Prueba Canul", "305");
  const { page, errores, releidas } = await mirar(browser, e.j, "/censo");
  const filas = tabla(page).locator("tr[data-clave]");
  await expect(filas).toHaveCount(2);
  let renglones = 0;
  page.on("request", (r) => {
    if (rutaAparte("renglonesDelCenso").test(r.url())) renglones += 1;
  });

  await e.agregar("Revisar la férula");
  await expect(tabla(page)).toContainText("Revisar la férula", EN_VIVO);
  // Pasa a la última cama: también cambia su lugar.
  await e.cambiarCama("309");
  await expect(filas.last()).toContainText(e.nombre, EN_VIVO);
  await expect(filas.last()).toContainText("309");
  await page.waitForTimeout(MARGEN_MS);
  expect(releidas, "la página no se relee").toEqual([]);
  expect(renglones, "un cambio, una lectura").toBe(2);

  // Lo juntado es lo mismo que la lectura completa.
  const juntado = await filas.allInnerTexts();
  await page.reload();
  await expect(filas).toHaveCount(2);
  await esperarHidratacion(filas.first());
  expect(await filas.allInnerTexts()).toEqual(juntado);

  await page.waitForTimeout(MARGEN_MS);
  releidas.length = 0;
  renglones = 0;
  const julia = await e.ingresar("Julia Prueba Poot", "302");
  await expect(filas).toHaveCount(3, EN_VIVO);
  await expect(tabla(page)).toContainText("Julia Prueba Poot");
  await page.waitForTimeout(MARGEN_MS);
  expect(releidas, "entró una: la página no se relee").toEqual([]);
  expect(renglones, "ella, una lectura").toBe(1);

  await e.llamar("fn_egresar_censo", {
    p_estancia: julia,
    p_tipo: "alta",
    p_medio: "propios_medios",
    p_pendientes: "no_aplican",
  });
  await expect(filas).toHaveCount(2, EN_VIVO);
  await page.waitForTimeout(MARGEN_MS);
  expect(releidas, "salió: la página no se relee").toEqual([]);
  expect(renglones, "lo que egresa se lee una vez").toBe(2);
  // Y los egresos de hoy llegaron con ella.
  await page
    .getByRole("radiogroup", { name: "Filtrar pacientes" })
    .filter({ visible: true })
    .locator("label")
    .filter({ hasText: /^Egresos$/ })
    .click();
  await expect(page.getByRole("region", { name: /^Egresos de hoy/ })).toContainText(
    "Julia Prueba Poot",
  );
  expect(errores).toEqual([]);
});

// Lo que la pantalla fue juntando, por paciente o entera, dice lo mismo que recién abierta.
for (const [pantalla, ruta, lectura] of [
  ["censo", "/censo", "renglonesDelCenso"],
  ["Resumen de piso", "/hoy", "hoyPorPaciente"],
  ["pase", "/hoy/pase", "pasePorPaciente"],
  ["Pendientes", "/pendientes", "pendientesPorPaciente"],
  ["modo pendientes", "/pendientes?vista=modo", "modoPorPaciente"],
] as const)
  test(`${pantalla}: lo leído por paciente dice lo mismo que la lectura completa`, async ({
    browser,
  }) => {
    const e = await escenario(true);
    const rosa = await e.ingresar("Rosa Prueba Canul", "305");
    const luis = await e.ingresar("Luis Prueba Chi", "307");
    // El pase se queda en la tarjeta que se estaba viendo: las dos pantallas, en la misma.
    const esta = ruta === "/hoy/pase" ? `${ruta}?paciente=${e.estancia}` : ruta;
    const { page, errores, releidas } = await mirar(browser, e.j, esta);
    let porPaciente = 0;
    page.on("request", (r) => {
      if (rutaAparte(lectura).test(r.url())) porPaciente += 1;
    });
    // El sondeo del modo pide la página si le gana al en vivo; aquí se cuenta solo lo del en vivo.
    await page.route(rutaAparte("latidoDelModo"), (r) => r.abort());
    const nueva = await page.context().newPage();
    const igual = async (paso: string) => {
      await page.waitForTimeout(MARGEN_MS);
      await nueva.goto(esta);
      await nueva.waitForLoadState("load");
      // El modo avisa que cambió lo que se estaba viendo; con un toque, sigue.
      const seguir = page.getByRole("button", { name: /^Seguir con/ });
      if (await seguir.isVisible()) await seguir.click();
      // Sin la hora a la que se leyó.
      const dice = async (p: Page) =>
        (await p.locator("#contenido").innerText({ timeout: 5_000 })).replace(/\d\d:\d\d/g, "");
      await expect(async () => expect(await dice(page), paso).toBe(await dice(nueva))).toPass({
        timeout: 12_000,
      });
    };
    await igual("al abrir");
    releidas.length = 0;

    await e.agregar("Revisar la férula");
    await igual("un pendiente");
    await e.cambiarCama("309");
    await igual("cambia de cama");
    await e.llamar("fn_marcar_grave", { p_estancia: rosa, p_grave: true, p_motivo: "Sangrado" });
    await igual("grave");
    await e.llamar("fn_a_cargo_otro_servicio", {
      p_estancia: luis,
      p_motivo: "Control de la glucosa",
      p_servicio: "Medicina interna",
    });
    await igual("lo lleva también otro servicio");
    expect(porPaciente, "un cambio, una lectura").toBe(4);

    await e.ingresar("Julia Prueba Poot", "302");
    await igual("entra una paciente");
    await e.llamar("fn_egresar_censo", {
      p_estancia: rosa,
      p_tipo: "alta",
      p_medio: "propios_medios",
      p_pendientes: "no_aplican",
    });
    await igual("se va una paciente");
    await e.llamar("fn_egresar_cambio_servicio", {
      p_estancia: luis,
      p_servicio: "Medicina interna",
      p_pendientes: "no_aplican",
    });
    await igual("pasa a otro servicio");
    await e.agregar("Hablar con el familiar");
    await igual("otro pendiente, después");
    expect(releidas, "la página no se relee").toEqual([]);
    expect(porPaciente, "un cambio, una lectura").toBe(8);
    expect(errores).toEqual([]);
  });

// El aviso del jefe es de todo el servicio: llega con lo del paciente que marcó y se va al decir «Enterado» en otra
// ventana, que solo lo sabe el sondeo. Ninguno relee la lista.
for (const [pantalla, ruta] of [
  ["censo", "/censo"],
  ["Resumen de piso", "/hoy"],
  ["pase", "/hoy/pase"],
  ["Pendientes", "/pendientes"],
  ["modo pendientes", "/pendientes?vista=modo"],
] as const)
  test(`${pantalla}: el aviso del jefe llega y se va con «Enterado» en otra ventana sin releer la página`, async ({
    browser,
  }) => {
    const e = await escenario(true);
    await e.agregar("Revisar la férula");
    const pendiente = psql(
      `select id from public.pendientes where estancia_id = '${e.estancia}' and descripcion = 'Revisar la férula'`,
    ).trim();
    const jefe = await clienteJefe(e.j);
    const { page, errores, releidas } = await mirar(browser, e.j, ruta);
    await page.route(rutaAparte("latidoDelModo"), (r) => r.abort());
    const hoja = page.getByRole("dialog").filter({ has: page.locator("[data-aviso-prioritario]") });
    const marcado = await jefe
      .schema("app")
      .rpc("fn_prioridad_marcar", { p_pendiente: pendiente, p_nota: "Antes del pase" } as never);
    expect(marcado.error).toBeNull();
    await expect(hoja).toBeVisible({ timeout: 10_000 });
    expect(releidas, "con lo del paciente").toEqual([]);

    // La misma persona, en otra ventana.
    const otra = await page.context().newPage();
    await otra.goto("/hoy");
    await otra.getByRole("button", { name: "Enterado" }).click({ timeout: 20_000 });
    await expect(otra.locator("[data-aviso-prioritario]")).toBeHidden();
    await expect(hoja).toBeHidden({ timeout: 35_000 });
    expect(releidas, "sin la lista").toEqual([]);
    expect(errores).toEqual([]);
  });

// A los 60 minutos la alerta sale sola. Si en ese rato nadie guardó nada, lo que se lee trae el mismo cursor que ya se
// tenía: la primera vez, el de la página, y hay que releerla; la segunda, el de lo último que se leyó suelto. Aquí mover la
// hora es un guardado, así que el cursor de esa lectura se cambia por el que traería.
test("censo: la alerta que sale con la hora se ve, también si ya se había leído algo suelto", async ({
  browser,
}) => {
  const e = await escenario(true);
  await e.agregar("Revisar la férula");
  const pendiente = psql(
    `select id from public.pendientes where estancia_id = '${e.estancia}' and descripcion = 'Revisar la férula'`,
  ).trim();
  const jefe = await clienteJefe(e.j);
  const marcado = await jefe
    .schema("app")
    .rpc("fn_prioridad_marcar", { p_pendiente: pendiente, p_nota: "Antes del pase" } as never);
  expect(marcado.error).toBeNull();
  // Sin disparadores, como si pasara el tiempo.
  const pasaUnaHora = () =>
    psql(`begin; set local session_replication_role = replica;
      update public.pendiente_prioridades set marcada_en = marcada_en - interval '61 minutes'
       where pendiente_id = '${pendiente}';
      update public.prioridad_avisos_vistos set desde = desde - interval '61 minutes'
       where prioridad_id in (select id from public.pendiente_prioridades where pendiente_id = '${pendiente}');
      commit`);
  const { page, errores, releidas } = await mirar(browser, e.j, "/censo");
  const hoja = page.getByRole("dialog").filter({ has: page.locator("[data-aviso-prioritario]") });
  // El de la marca, si la hoja salió después de que `mirar` la buscó.
  if (await hoja.isVisible()) await hoja.getByRole("button", { name: "Enterado" }).click();
  await expect(hoja).toBeHidden();
  await page.goto("/censo");
  await expect(tabla(page)).toContainText("Revisar la férula");
  await page.waitForTimeout(MARGEN_MS);
  const CURSOR = /[0-9a-f]{16}\.\d+:\d+:[\d,]*/;
  let mismo = CURSOR.exec(await page.content())![0];
  let lecturas = 0;
  await page.route(rutaAparte("renglonesDelCenso"), async (ruta) => {
    const respuesta = await ruta.fetch();
    const texto = await respuesta.text();
    lecturas += 1;
    if (!mismo) mismo = CURSOR.exec(texto)![0];
    await ruta.fulfill({ response: respuesta, body: texto.replace(CURSOR, mismo) });
  });
  releidas.length = 0;

  pasaUnaHora();
  await expect(hoja).toBeVisible({ timeout: 35_000 });
  expect(lecturas, "primero, sin la lista").toBe(1);
  expect(releidas.length, "no alcanzó: la página").toBeGreaterThan(0);
  await hoja.getByRole("button", { name: "Enterado" }).click();
  await expect(hoja).toBeHidden();
  await page.waitForTimeout(MARGEN_MS);

  mismo = "";
  await e.agregar("Revisar el drenaje");
  await expect(tabla(page)).toContainText("Revisar el drenaje", EN_VIVO);
  releidas.length = 0;
  pasaUnaHora();
  await expect(hoja).toBeVisible({ timeout: 35_000 });
  expect(releidas, "esta vez, sin la lista").toEqual([]);
  expect(errores).toEqual([]);
});
