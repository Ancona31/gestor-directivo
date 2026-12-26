import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { sembrarCensoIngreso } from "./apoyo/censo";
import { abrirHospital, elegirNombre, escribirPin, sembrarHospital } from "./apoyo/entrada";
import { sembrarContratoDhs } from "./apoyo/material";
import { panelDeMaterial, terminarSinImprimir } from "./apoyo/material-piso";
import {
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import {
  ampliarDispositivos,
  clienteDePruebas,
  crearEnlacePersona,
  darPin,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarPersonas,
} from "./apoyo/supabase";
import { abrirBloque, tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * Fase 1 de guardados en Material, con el interruptor encendido solo en el servicio de cada prueba: dos
 * personas a la vez. Lo distinto se queda de las dos; lo mismo enseña la tarjeta con quién y cuándo, y no se
 * guarda nada hasta elegir. Datos ficticios. La regla de la base se prueba en supabase/tests/1341 a 1365.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);

const encendidos: string[] = [];
const interruptor = (servicio: string, activo: boolean) =>
  psql(`select app.proteger_guardados('${uuid(servicio)}', 'material', ${activo})`);
function encender(servicio: string) {
  ampliarDispositivos(servicio);
  interruptor(servicio, true);
  encendidos.push(servicio);
}
test.afterEach(() => {
  for (const servicio of encendidos.splice(0)) interruptor(servicio, false);
});

/** Otra persona, en su teléfono. */
async function telefono(browser: Browser) {
  const contexto = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return contexto.newPage();
}
const aviso = (page: Page) =>
  page
    .getByRole("dialog")
    .filter({ has: page.locator('[data-prueba="choque-de-guardado"]') })
    .last();
const renglon = (page: Page, cual: "ahora" | "tuyo") =>
  aviso(page).locator(`[data-choque-renglon="${cual}"]`);
/** La tarjeta salió, con quién y cuándo. */
async function avisa(page: Page, titulo: string, quien: string) {
  await expect(aviso(page).getByRole("heading", { name: titulo })).toBeVisible({ timeout: 20_000 });
  await expect(renglon(page, "ahora")).toContainText(new RegExp(`${quien} · .*hace`));
}
const elegir = (page: Page, boton: string) =>
  aviso(page).getByRole("button", { name: boton, exact: true }).click();
/** La X (o Escape) solo cierra la tarjeta: lo escrito sigue en la pantalla. */
async function conLaX(page: Page, conEscape = false) {
  // Mientras la respuesta termina de llegar, la tarjeta no se cierra.
  await expect(aviso(page).getByRole("button", { name: /^Dejar/ })).toBeEnabled();
  if (conEscape) await page.keyboard.press("Escape");
  else await elegir(page, "Cerrar");
  await expect(aviso(page)).toHaveCount(0);
}

/** El servicio con dos personas en la jefatura, cada una en su teléfono. */
async function dosJefes(browser: Browser) {
  const e = await sembrarMiServicio();
  encender(e.servicioId);
  const correo = `jefa-${randomBytes(3).toString("hex")}@ejemplo.test`;
  const contrasena = `Prueba-${randomBytes(6).toString("hex")}`;
  const { data, error } = await clienteDePruebas().auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`cuenta de la jefa: ${error?.message}`);
  sembrarPersonas(e.unidadId, e.servicioId, [
    { tipo: "jefe", nombre: "Berta Canul Ek", authUserId: data.user.id },
  ]);
  const [canul, otra] = [await telefono(browser), await telefono(browser)];
  await entrarJefe(canul, { ...e.j, correo, contrasena });
  await entrarJefe(otra, e.j);
  return { e, canul, otra };
}

const PLACA = "060.725.6609";
const TORNILLO = "060.899.1808";
/** Un DHS con una placa y tres tornillos para la cirugía de Ana, el lunes. */
async function pedirDhs(e: Escenario, jefe: Awaited<ReturnType<typeof clienteJefe>>) {
  const { data, error } = await jefe.schema("app").rpc("fn_pedir_material", {
    p_cirugia: e.cx.ana,
    p_estancia: null,
    p_opciones: [
      {
        sistema_id: psql(`select id from public.sistemas_material
                           where servicio_id = '${e.servicioId}' and nombre = 'DHS'`),
        renglones: [
          { tipo: "pieza", clave: PLACA, cantidad: 1 },
          { tipo: "pieza", clave: TORNILLO, cantidad: 3 },
        ],
      },
    ],
    p_observaciones: "Lo primero",
  } as never);
  expect(error).toBeNull();
  return uuid((data as unknown as { solicitud_id: string }).solicitud_id);
}

test("proveedor: lo contrario de la misma pieza avisa; piezas distintas se guardan las dos", async ({
  browser,
}) => {
  const e = await sembrarMiServicio();
  encender(e.servicioId);
  const jefe = await clienteJefe(e.j);
  const empresa = await sembrarContratoDhs(e, jefe);
  const solicitud = await pedirDhs(e, jefe);
  const estado = () =>
    psql(`select string_agg(estado::text, ',' order by clave) from public.solicitud_material_claves
           where solicitud_id = '${solicitud}'`);
  const entrar = async (nombre: string) => {
    const persona = uuid(
      psql(`insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
            values ('${e.unidadId}', '${e.servicioId}', 'proveedor', '${nombre}') returning id`),
    );
    psql(`insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre,
                                                   referencia_externa)
          values ('${persona}', '${e.unidadId}', '${e.servicioId}', 'Ortopédica Ejemplo del Norte', '${empresa}')`);
    darPin(persona, PIN_DE_PRUEBA);
    const page = await telefono(browser);
    await abrirHospital(page, sembrarHospital(e.servicioId));
    await elegirNombre(page, nombre);
    await escribirPin(page, PIN_DE_PRUEBA);
    await expect(page.getByRole("heading", { name: /^Listo/ })).toBeVisible({ timeout: 20_000 });
    return page;
  };
  const pech = await entrar("Pedro Pech Uno");
  const tun = await entrar("Teresa Tun Dos");
  const abrir = async (page: Page) => {
    await page.goto(`/proveedor?solicitud=${solicitud}`);
    await esperarHidratacion(page.getByRole("checkbox").first());
  };
  const tocar = (page: Page, pieza: RegExp) => page.getByRole("checkbox", { name: pieza }).click();
  const [placa, tornillo] = [/Placa DHS/, /Tornillo cortical/];
  const guardar = (page: Page, boton: string) =>
    page.getByRole("button", { name: boton, exact: true }).click();
  const listo = (page: Page) =>
    expect(page.getByText("Listo. La jefatura ya lo ve.")).toBeVisible({ timeout: 20_000 });

  await abrir(pech);
  await abrir(tun);
  await guardar(pech, "Tengo todo");
  await guardar(pech, "Confirmar");
  await listo(pech);
  await tocar(tun, tornillo);
  await tun.getByLabel(/^Nota/).fill("Llega el lunes");
  await guardar(tun, "Confirmar");
  await avisa(tun, "Tu empresa ya contestó", "Pech");
  await expect(renglon(tun, "ahora")).toContainText("Tenemos: Placa DHS");
  await expect(renglon(tun, "tuyo")).toContainText("No tenemos: Placa DHS");
  // Con la X todo sigue como lo marcó, y confirmar otra vez vuelve a avisar: nunca pisa en silencio.
  await conLaX(tun);
  await expect(tun.getByRole("checkbox", { name: placa })).not.toBeChecked();
  await expect(tun.getByRole("checkbox", { name: tornillo })).toBeChecked();
  await expect(tun.getByLabel(/^Nota/)).toHaveValue("Llega el lunes");
  await guardar(tun, "Confirmar");
  await avisa(tun, "Tu empresa ya contestó", "Pech");
  expect(estado()).toBe("confirmada,confirmada");
  await elegir(tun, "Dejar lo de ahora");
  await expect(aviso(tun)).toHaveCount(0);
  await expect(tun.getByRole("checkbox", { name: placa })).toBeChecked();
  expect(estado()).toBe("confirmada,confirmada");
  // La nota no chocaba: sigue escrita, y se guarda sin tocar las piezas.
  await expect(tun.getByLabel(/^Nota/)).toHaveValue("Llega el lunes");
  await expect(tun.getByText("Lo demás que cambiaste sigue aquí")).toBeVisible();
  await guardar(tun, "Guardar cambio");
  await listo(tun);
  expect(estado()).toBe("confirmada,confirmada");
  expect(
    psql(`select string_agg(distinct nota, ',') from public.solicitud_material_claves
           where solicitud_id = '${solicitud}'`),
  ).toBe("Llega el lunes");

  // Cada quien quita una pieza distinta: quedan las dos, sin aviso.
  await abrir(pech);
  await abrir(tun);
  await tocar(pech, placa);
  await guardar(pech, "Guardar cambio");
  await listo(pech);
  await tocar(tun, tornillo);
  await guardar(tun, "Guardar cambio");
  await listo(tun);
  expect(estado()).toBe("sin_existencia,sin_existencia");

  // Lo mismo otra vez, y ahora «Poner lo mío»: solo cambia esa pieza.
  psql(`update public.solicitud_material_claves
           set estado = 'pendiente', respondida_por = null, respondida_en = null
         where solicitud_id = '${solicitud}'`);
  await abrir(pech);
  await abrir(tun);
  await guardar(pech, "Tengo todo");
  await guardar(pech, "Confirmar");
  await listo(pech);
  await tocar(tun, tornillo);
  await guardar(tun, "Confirmar");
  await avisa(tun, "Tu empresa ya contestó", "Pech");
  await elegir(tun, "Poner lo mío");
  await listo(tun);
  expect(estado()).toBe("sin_existencia,confirmada");
});

test("ficha: «No requiere» cuando otra persona ya agregó el material avisa y deja elegir", async ({
  browser,
}) => {
  const s = await sembrarCensoIngreso();
  encender(s.servicioId);
  const nombre = "Paciente Prueba Choque";
  const { estanciaId } = await pacienteEn(s, { nombre, protocolo: true });
  const pendiente = () =>
    psql(`select coalesce(string_agg(estado::text, ',' order by creado_en), '-') from public.pendientes
           where estancia_id = '${uuid(estanciaId)}' and tipo = 'material_osteosintesis'`);
  const entrar = async (quien: string) => {
    const page = await telefono(browser);
    await page.goto(`/e/${await crearEnlacePersona(s.servicioId, quien)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
    await page.goto(`/censo?paciente=${estanciaId}`);
    const ficha = tarjetaPaciente(page, nombre);
    await expect(ficha).toBeVisible({ timeout: 20_000 });
    return { page, ficha, bloque: await abrirBloque(ficha, "material") };
  };
  const a = await entrar(s.residente);
  const b = await entrar(s.medicos[1].nombre);
  const noRequiere = b.bloque.getByRole("button", { name: "No requiere", exact: true });
  await esperarHidratacion(noRequiere);

  const agregar = a.ficha.getByRole("button", { name: "Agregar pendiente", exact: true });
  await esperarHidratacion(agregar);
  await agregar.click();
  const modal = a.page.getByRole("dialog", { name: "Agregar pendiente" });
  await agregarPendiente(modal, { texto: "Placa de tercio de caña", tipo: "material" });
  await expect(modal).toBeHidden();
  await expect.poll(pendiente, { timeout: 15_000 }).toBe("abierto");

  await noRequiere.click();
  await avisa(b.page, "Ya contestaron que sí requiere", "R2 .+");
  await elegir(b.page, "Dejar «Sí requiere»");
  await expect(aviso(b.page)).toHaveCount(0);
  await expect(b.bloque.locator('[data-tarjeta-material="falta_pedir"]')).toBeVisible({
    timeout: 20_000,
  });
  expect(pendiente()).toBe("abierto");
  // Ya sabiendo que sí, «No requiere» se guarda sin otro aviso.
  await noRequiere.click();
  await expect(b.bloque.locator('[data-tarjeta-material="no_requiere"]')).toBeVisible({
    timeout: 20_000,
  });
  expect(pendiente()).toBe("cancelado");
});

/** El pedido de la cirugía de Ana, en la base y en su panel. */
function delPedido(e: Escenario) {
  /** «placa|tornillos|observaciones». */
  const pedido = () =>
    psql(`select string_agg(r.cantidad::text, '|' order by r.clave) || '|' || max(p.observaciones)
            from public.solicitudes_material m
            join public.solicitud_material_pedidos p on p.solicitud_id = m.id and p.anulado_en is null
            join public.solicitud_material_opciones o on o.solicitud_id = m.id and o.anulada_en is null
            join public.solicitud_material_renglones r on r.opcion_id = o.id
           where m.cirugia_id = '${uuid(e.cx.ana)}' and m.anulada_en is null`);
  const abrir = async (page: Page) => {
    await page.goto(`/quirofano?vista=dia&fecha=${e.dia(0)}`);
    const chip = page.locator(`[data-ms-chip="${e.prog.ana}"]`).filter({ visible: true }).first();
    await esperarHidratacion(chip);
    await chip.click();
    await page.getByRole("button", { name: "Cambiar el pedido" }).click({ timeout: 20_000 });
    await expect(panelDeMaterial(page).locator("[data-editor-opcion]")).toBeVisible();
  };
  const unaMas = (page: Page, clave: string) =>
    panelDeMaterial(page)
      .locator(`[data-pieza="${clave}"]`)
      .getByRole("button", { name: "Una más" })
      .click();
  const cuantas = (page: Page, clave: string) =>
    panelDeMaterial(page).locator(`[data-pieza="${clave}"] output`).first();
  const observaciones = (page: Page) => panelDeMaterial(page).getByLabel("Observaciones");
  const guardar = (page: Page) =>
    panelDeMaterial(page).getByRole("button", { name: "Guardar material", exact: true }).click();
  return { pedido, abrir, unaMas, cuantas, observaciones, guardar };
}

test("pedido: la opción de una y las observaciones de otra quedan; la misma opción avisa", async ({
  browser,
}) => {
  const { e, canul, otra } = await dosJefes(browser);
  await pedirDhs(e, await clienteJefe(e.j));
  const { pedido, abrir, unaMas, cuantas, observaciones, guardar } = delPedido(e);

  await abrir(canul);
  await abrir(otra);
  await unaMas(canul, TORNILLO);
  await guardar(canul);
  await terminarSinImprimir(canul);
  await observaciones(otra).fill("Traer motor");
  await guardar(otra);
  await terminarSinImprimir(otra);
  expect(pedido()).toBe("1|4|Traer motor");

  await abrir(canul);
  await abrir(otra);
  await unaMas(canul, PLACA);
  await guardar(canul);
  await terminarSinImprimir(canul);
  await unaMas(otra, TORNILLO);
  await observaciones(otra).fill("Traer dos motores");
  await guardar(otra);
  await avisa(otra, "El pedido ya cambió", "Canul");
  // Nada se guardó, y lo escrito sigue en el panel.
  expect(pedido()).toBe("2|4|Traer motor");
  await expect(observaciones(otra)).toHaveValue("Traer dos motores");
  // La X tampoco lo suelta, y guardar otra vez vuelve a avisar.
  await conLaX(otra);
  await expect(observaciones(otra)).toHaveValue("Traer dos motores");
  await expect(cuantas(otra, TORNILLO)).toHaveText("5");
  await guardar(otra);
  await avisa(otra, "El pedido ya cambió", "Canul");
  expect(pedido()).toBe("2|4|Traer motor");
  await elegir(otra, "Poner el mío");
  await terminarSinImprimir(otra);
  expect(pedido()).toBe("1|5|Traer dos motores");

  // «Dejar el de ahora»: el panel sigue abierto con el pedido de ahora y lo suyo que no chocó.
  await abrir(canul);
  await abrir(otra);
  await unaMas(canul, PLACA);
  await guardar(canul);
  await terminarSinImprimir(canul);
  await unaMas(otra, TORNILLO);
  await observaciones(otra).fill("Traer tres motores");
  await guardar(otra);
  await avisa(otra, "El pedido ya cambió", "Canul");
  await elegir(otra, "Dejar el de ahora");
  await expect(aviso(otra)).toHaveCount(0);
  await expect(panelDeMaterial(otra).getByText("falta guardarlo")).toBeVisible({
    timeout: 20_000,
  });
  await expect(observaciones(otra)).toHaveValue("Traer tres motores");
  await expect(cuantas(otra, PLACA)).toHaveText("2");
  await expect(cuantas(otra, TORNILLO)).toHaveText("5");
  expect(pedido()).toBe("2|5|Traer dos motores");
  await guardar(otra);
  await terminarSinImprimir(otra);
  expect(pedido()).toBe("2|5|Traer tres motores");
});

/** El siguiente guardado llega a la base, pero su respuesta se pierde. */
async function pierdeLaRespuesta(page: Page) {
  let ya = false;
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (ya || r.method() !== "POST" || !r.headers()["next-action"]) return ruta.continue();
    ya = true;
    await ruta.fetch();
    return ruta.abort();
  });
}

for (const encendida of [true, false]) {
  const caso = encendida ? "encendida" : "apagada";
  test(`pedido, ${caso}: repetir tras perder la respuesta no dice que se guardó si otra persona lo cambió`, async ({
    browser,
  }) => {
    const { e, canul, otra } = await dosJefes(browser);
    interruptor(e.servicioId, encendida);
    await pedirDhs(e, await clienteJefe(e.j));
    const { pedido, abrir, unaMas, guardar } = delPedido(e);
    const sinConexion = (page: Page) =>
      expect(panelDeMaterial(page).getByRole("alert")).toBeVisible({ timeout: 20_000 });

    // Nadie lo cambió: repetir termina bien y no lo guarda dos veces.
    await abrir(canul);
    await unaMas(canul, TORNILLO);
    await pierdeLaRespuesta(canul);
    await guardar(canul);
    await sinConexion(canul);
    expect(pedido()).toBe("1|4|Lo primero");
    await guardar(canul);
    await terminarSinImprimir(canul);
    expect(pedido()).toBe("1|4|Lo primero");

    await abrir(canul);
    await unaMas(canul, TORNILLO);
    await pierdeLaRespuesta(canul);
    await guardar(canul);
    await sinConexion(canul);
    expect(pedido()).toBe("1|5|Lo primero");
    await abrir(otra);
    await unaMas(otra, PLACA);
    await guardar(otra);
    await terminarSinImprimir(otra);
    expect(pedido()).toBe("2|5|Lo primero");
    await guardar(canul);
    if (encendida) await expect(aviso(canul)).toBeVisible({ timeout: 20_000 });
    else
      await expect(panelDeMaterial(canul).getByRole("alert")).toContainText(
        "Alguien cambió este pedido",
        { timeout: 20_000 },
      );
    expect(pedido()).toBe("2|5|Lo primero");
    if (encendida) return;
    // Al abrirlo otra vez, trae lo de ahora y se puede cambiar.
    await abrir(canul);
    await unaMas(canul, TORNILLO);
    await guardar(canul);
    await terminarSinImprimir(canul);
    expect(pedido()).toBe("2|6|Lo primero");
  });
}

test("ficha del proveedor: la X conserva lo escrito y «Dejar» suelta solo lo que chocó", async ({
  browser,
}) => {
  const { e, canul, otra } = await dosJefes(browser);
  const empresa = await sembrarContratoDhs(e, await clienteJefe(e.j));
  const datos = () =>
    psql(`select concat_ws('|', contacto, telefono, correo) from public.empresas_proveedoras
           where id = '${empresa}'`);
  const abrir = async (page: Page) => {
    await page.goto("/configuracion/material/proveedores");
    const fila = page
      .getByRole("list", { name: "Proveedores" })
      .getByRole("button", { name: /Ortopédica Ejemplo del Norte/ });
    await esperarHidratacion(fila);
    await fila.click();
    await expect(page.getByLabel("Teléfono")).toBeVisible({ timeout: 20_000 });
  };
  const guardar = (page: Page) =>
    page.getByRole("button", { name: "Guardar", exact: true }).click();
  const guardado = (page: Page) =>
    expect(page.getByText("Datos del proveedor guardados.")).toBeVisible({ timeout: 20_000 });

  await abrir(canul);
  await abrir(otra);
  await canul.getByLabel("Teléfono").fill("999 000 0001");
  await guardar(canul);
  await guardado(canul);
  await otra.getByLabel("Teléfono").fill("999 000 0002");
  await otra.getByLabel("Correo").fill("ventas@ejemplo.test");
  await guardar(otra);
  await avisa(otra, "El teléfono ya cambió", "Canul");
  // En el teléfono la ficha es una pantalla empujada: el Escape de la tarjeta no la regresa a la lista.
  for (const conEscape of [false, true]) {
    await conLaX(otra, conEscape);
    await expect(otra.getByLabel("Teléfono")).toHaveValue("999 000 0002");
    await expect(otra.getByLabel("Correo")).toHaveValue("ventas@ejemplo.test");
    await guardar(otra);
    await avisa(otra, "El teléfono ya cambió", "Canul");
  }
  expect(datos()).toBe("999 000 0001");
  await elegir(otra, "Dejar 999 000 0001");
  await expect(aviso(otra)).toHaveCount(0);
  await expect(otra.getByLabel("Teléfono")).toHaveValue("999 000 0001");
  await expect(otra.getByLabel("Correo")).toHaveValue("ventas@ejemplo.test");
  expect(datos()).toBe("999 000 0001");
  await guardar(otra);
  await guardado(otra);
  expect(datos()).toBe("999 000 0001|ventas@ejemplo.test");
});

test("sistemas: cada quien agrega una pieza y quedan las dos; la misma pieza avisa", async ({
  browser,
}) => {
  const { e, canul, otra } = await dosJefes(browser);
  const CORTICAL = "060.899.0305";
  const DCP = "060.725.1642";
  const piezas = () =>
    psql(`select string_agg(r.clave || case when r.opcional then ' opcional' else '' end, ',' order by r.clave)
            from public.sistema_renglones r join public.sistemas_material s on s.id = r.sistema_id
           where s.servicio_id = '${e.servicioId}' and s.nombre = 'DHS' and r.activo
             and r.clave in ('${CORTICAL}', '${DCP}')`);
  const abrir = async (page: Page) => {
    await page.goto("/configuracion/material/sistemas");
    const buscar = page.getByRole("searchbox", { name: "Buscar sistema" });
    await esperarHidratacion(buscar);
    await buscar.fill("DHS");
    await page.getByRole("button", { name: /^DHS, / }).click({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Agregar pieza" })).toBeVisible({
      timeout: 20_000,
    });
  };
  const agregar = async (page: Page, clave: string) => {
    await page.getByRole("button", { name: "Agregar pieza" }).click();
    await page.getByLabel("Buscar una pieza del catálogo").fill(clave);
    const fila = page.getByRole("listitem").filter({ hasText: clave }).last();
    await fila.getByRole("button", { name: /^Agregar / }).click({ timeout: 20_000 });
  };
  const guardar = (page: Page) =>
    page.getByRole("button", { name: "Guardar", exact: true }).click();
  const guardado = (page: Page) =>
    expect(page.getByText("«DHS» quedó guardado.")).toBeVisible({ timeout: 20_000 });
  const pieza = (page: Page, clave: string) =>
    page
      .locator("li")
      .filter({ hasText: clave })
      .filter({ has: page.getByRole("switch") })
      .last();

  await abrir(canul);
  await abrir(otra);
  await agregar(canul, CORTICAL);
  await agregar(otra, DCP);
  await guardar(canul);
  await guardado(canul);
  await guardar(otra);
  await guardado(otra);
  expect(piezas()).toBe(`${DCP},${CORTICAL}`);

  await abrir(canul);
  await abrir(otra);
  await pieza(canul, CORTICAL).getByRole("radio", { name: "Opcional" }).check({ force: true });
  await guardar(canul);
  await guardado(canul);
  await pieza(otra, CORTICAL).getByRole("switch").uncheck({ force: true });
  await pieza(otra, DCP).getByRole("radio", { name: "Opcional" }).check({ force: true });
  await guardar(otra);
  await avisa(otra, "Tornillo cortical 3.5 ya cambió", "Canul");
  await expect(renglon(otra, "tuyo")).toContainText("No está en el sistema");
  await elegir(otra, "Dejar lo de ahora");
  await expect(aviso(otra)).toHaveCount(0);
  expect(piezas()).toBe(`${DCP},${CORTICAL} opcional`);
  // Lo demás que había cambiado sigue ahí, listo para guardar.
  await guardar(otra);
  await guardado(otra);
  expect(piezas()).toBe(`${DCP} opcional,${CORTICAL} opcional`);
});
