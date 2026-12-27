import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { sembrarCensoIngreso } from "./apoyo/censo";
import { abrirHospital, elegirNombre, escribirPin, sembrarHospital } from "./apoyo/entrada";
import { sembrarContratoDhs } from "./apoyo/material";
import { sinEnVivo } from "./apoyo/dos-personas";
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
 * guarda nada hasta elegir. Datos ficticios. La regla de la base se prueba en supabase/tests/1341 a 1387.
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
  const entrar = async (quien: string, enVivo = true) => {
    const page = await telefono(browser);
    if (!enVivo) await sinEnVivo(page);
    await page.goto(`/e/${await crearEnlacePersona(s.servicioId, quien)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
    await page.goto(`/censo?paciente=${estanciaId}`);
    const ficha = tarjetaPaciente(page, nombre);
    await expect(ficha).toBeVisible({ timeout: 20_000 });
    return { page, ficha, bloque: await abrirBloque(ficha, "material") };
  };
  const a = await entrar(s.residente);
  // Si le llegara el aviso en vivo, su pantalla ya estaría al día y no habría qué avisar.
  const b = await entrar(s.medicos[1].nombre, false);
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
async function pierdeLaRespuesta(page: Page, cual?: RegExp) {
  let ya = false;
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (ya || r.method() !== "POST" || !r.headers()["next-action"]) return ruta.continue();
    if (cual && !cual.test(r.postData() ?? "")) return ruta.continue();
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
    await pierdeLaRespuesta(canul, /renglones/);
    await guardar(canul);
    await sinConexion(canul);
    expect(pedido()).toBe("1|4|Lo primero");
    await guardar(canul);
    await terminarSinImprimir(canul);
    expect(pedido()).toBe("1|4|Lo primero");

    await abrir(canul);
    await unaMas(canul, TORNILLO);
    await pierdeLaRespuesta(canul, /renglones/);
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

test("juego: el nombre que cambió otra persona avisa; la pieza que agregó una se queda", async ({
  browser,
}) => {
  const { e, canul, otra } = await dosJefes(browser);
  const DCP = "060.725.1642";
  const [id, nombre] = psql(`select concat_ws('~', id, nombre) from public.juegos_material
                              where servicio_id = '${uuid(e.servicioId)}' and activo order by nombre limit 1`).split(
    "~",
  );
  const juego = () =>
    psql(`select j.nombre || '|' || (exists (select from public.juego_claves k
                                              where k.juego_id = j.id and k.clave = '${DCP}' and k.activo))
            from public.juegos_material j where j.id = '${uuid(id)}'`);
  const abrir = async (page: Page) => {
    await page.goto("/configuracion/material/sistemas");
    const juegos = page.getByRole("list", { name: "Juegos completos" });
    const region = juegos.getByRole("button", { name: /^Juegos completos/ });
    await esperarHidratacion(region);
    await region.click();
    await juegos.getByRole("button", { name: nombre }).click();
    await expect(page.getByLabel("Nombre del juego")).toHaveValue(nombre, { timeout: 20_000 });
  };
  const guardar = (page: Page) =>
    page.getByRole("button", { name: "Guardar", exact: true }).click();
  await abrir(canul);
  await abrir(otra);
  await canul.getByLabel("Nombre del juego").fill("Tornillos de Canul");
  await guardar(canul);
  await expect(canul.getByText("«Tornillos de Canul» quedó guardado.")).toBeVisible({
    timeout: 20_000,
  });
  await otra.getByLabel("Nombre del juego").fill("Tornillos de la otra");
  await otra.getByLabel("Buscar una pieza para el juego").fill(DCP);
  await otra
    .getByRole("listitem")
    .filter({ hasText: DCP })
    .last()
    .getByRole("button", { name: /^Agregar / })
    .click({ timeout: 20_000 });
  await guardar(otra);
  await avisa(otra, "El nombre ya cambió", "Canul");
  expect(juego()).toBe("Tornillos de Canul|false");
  await elegir(otra, "Dejar Tornillos de Canul");
  await expect(aviso(otra)).toHaveCount(0);
  await expect(otra.getByLabel("Nombre del juego")).toHaveValue("Tornillos de Canul");
  await guardar(otra);
  await expect(otra.getByText("«Tornillos de Canul» quedó guardado.")).toBeVisible({
    timeout: 20_000,
  });
  expect(juego()).toBe("Tornillos de Canul|true");
});

test("clave: el nombre corto y «es la misma pieza» que ya decidió otra persona avisan", async ({
  browser,
}) => {
  const { e, canul, otra } = await dosJefes(browser);
  const [UNA, DOS] = ["060.725.1642", "060.899.0305"];
  const nombre = () =>
    psql(`select nombre_corto from public.claves_material
           where servicio_id = '${uuid(e.servicioId)}' and clave = '${UNA}'`);
  const veredicto = () =>
    psql(`select coalesce(string_agg(veredicto::text, ','), '-') from public.claves_equivalentes
           where servicio_id = '${uuid(e.servicioId)}'`);
  const campo = (page: Page) => page.getByRole("textbox", { name: "Nombre corto", exact: true });
  const abrir = async (page: Page) => {
    await page.goto(`/configuracion/material/claves?clave=${UNA}`);
    await expect(campo(page)).toBeVisible({ timeout: 20_000 });
    await esperarHidratacion(campo(page));
  };
  const nombrar = async (page: Page, como: string) => {
    await campo(page).fill(como);
    await campo(page).press("Enter");
  };
  const igualar = async (page: Page) => {
    await page.getByRole("button", { name: "Agregar una clave que es la misma pieza" }).click();
    await page.getByLabel("Buscar la otra clave").fill(DOS);
    await page
      .getByRole("button", { name: new RegExp(`${DOS}: es la misma pieza`) })
      .click({ timeout: 20_000 });
  };
  const antes = veredicto();
  await abrir(canul);
  await abrir(otra);
  await nombrar(canul, "Placa de Canul");
  await expect(canul.getByText("Nombre corto guardado: «Placa de Canul».")).toBeVisible({
    timeout: 20_000,
  });
  await nombrar(otra, "Placa de la otra");
  await avisa(otra, "El nombre corto ya cambió", "Canul");
  expect(nombre()).toBe("Placa de Canul");
  await elegir(otra, "Dejar Placa de Canul");
  await expect(aviso(otra)).toHaveCount(0);
  await expect(campo(otra)).toHaveValue("Placa de Canul");

  await abrir(otra);
  await igualar(canul);
  await expect(canul.getByText(/^Es la misma pieza que «/)).toBeVisible({ timeout: 20_000 });
  const juntas = veredicto();
  expect(juntas).not.toBe(antes);
  await canul.getByRole("button", { name: /^Quitar: .* no es la misma pieza$/ }).click();
  await expect(canul.getByText(/^Ya no se toma como la misma pieza/)).toBeVisible({
    timeout: 20_000,
  });
  const separadas = veredicto();
  await igualar(otra);
  await avisa(otra, "Alguien ya lo decidió", "Canul");
  expect(veredicto()).toBe(separadas);
  await elegir(otra, "Dejarlo así");
  await expect(aviso(otra)).toHaveCount(0);
  expect(veredicto()).toBe(separadas);
});

/** La respuesta de «Aplicar» se pierde; antes, el ensayo de los pedidos que cambian sí contesta. */
const pierdeAlAplicar = (page: Page) =>
  pierdeLaRespuesta(page, new RegExp(`"${PLACA}\\":\\d+|"${PLACA}":\\d+`));

for (const encendida of [true, false]) {
  const caso = encendida ? "encendida" : "apagada";
  test(`Excel, ${caso}: no pisa en silencio un precio puesto después, ni al repetir`, async ({
    browser,
  }) => {
    const { e, canul } = await dosJefes(browser);
    interruptor(e.servicioId, encendida);
    const jefe = await clienteJefe(e.j);
    await sembrarContratoDhs(e, jefe);
    const fila = () =>
      psql(`select concat_ws('|', id, version, coalesce(precio_unitario::float::text, '-')) from public.contrato_claves
             where servicio_id = '${uuid(e.servicioId)}' and clave = '${PLACA}' and activo`).split(
        "|",
      );
    const poner = async (precio: number) => {
      const [id, version] = fila();
      const { error } = await jefe.schema("app").rpc("fn_poner_precio_contrato", {
        p_fila: id,
        p_precio: precio,
        p_version: Number(version),
      } as never);
      expect(error).toBeNull();
    };
    const cargas = () =>
      psql(
        `select count(*) from public.importaciones_contrato where servicio_id = '${uuid(e.servicioId)}'`,
      );
    await poner(100);
    const descripcion = psql(
      `select descripcion_completa from public.claves_material_nacional where clave = '${PLACA}'`,
    );
    // El lector de Excel se baja de su CDN: aquí, uno que contesta este libro.
    await canul.addInitScript(
      ([clave, texto]) => {
        const celdas = [
          ["SISTEMA", "CLAVE", "DESCRIPCIÓN", "PRECIO UNITARIO"],
          ["Cadera", clave, texto, 180],
        ];
        const hoja: Record<string, unknown> = { "!ref": "A1:D2" };
        celdas.forEach((f, r) => f.forEach((v, c) => (hoja["ABCD"[c] + (r + 1)] = { v })));
        Object.assign(window, {
          XLSX: { read: () => ({ SheetNames: ["Anexo"], Sheets: { Anexo: hoja } }) },
        });
      },
      [PLACA, descripcion] as const,
    );
    await canul.goto("/configuracion/material/proveedores");
    const empresa = canul
      .getByRole("list", { name: "Proveedores" })
      .getByRole("button", { name: /Ortopédica Ejemplo del Norte/ });
    await esperarHidratacion(empresa);
    await empresa.click();
    await canul.getByRole("button", { name: "Subir su Excel" }).first().click({ timeout: 20_000 });
    await canul.getByLabel("Excel del contrato").setInputFiles({
      name: "precios.xlsx",
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: Buffer.from("de prueba"),
    });
    await canul.getByRole("button", { name: "Siguiente" }).click();
    await canul.getByRole("button", { name: "Así está bien" }).click();
    const aplicar = canul.getByRole("button", { name: "Aplicar", exact: true });
    await expect(aplicar).toBeEnabled({ timeout: 20_000 });

    if (encendida) {
      await poner(250);
      await aplicar.click();
      await expect(aviso(canul).getByRole("heading", { name: "Cambiaron un precio" })).toBeVisible({
        timeout: 20_000,
      });
      await expect(renglon(canul, "ahora")).toContainText("250");
      await expect(renglon(canul, "tuyo")).toContainText("180");
      expect(fila()[2]).toBe("250");
      await elegir(canul, "No aplicar todavía");
      await expect(aviso(canul)).toHaveCount(0);
      expect(cargas()).toBe("0");
      await aplicar.click();
      await expect(aviso(canul)).toBeVisible({ timeout: 20_000 });
      await pierdeAlAplicar(canul);
      await elegir(canul, "Poner los del Excel");
    } else {
      await pierdeAlAplicar(canul);
      await aplicar.click();
    }
    // Se aplicó, pero la respuesta se perdió; otra persona cambia el precio y se repite.
    await expect.poll(cargas, { timeout: 20_000 }).toBe("1");
    expect(fila()[2]).toBe("180");
    await expect(canul.getByText("No se aplicó").first()).toBeVisible({ timeout: 20_000 });
    await poner(320);
    await expect(aviso(canul)).toHaveCount(0);
    await aplicar.click();
    await expect(canul.getByText(/Este contrato cambió después de que se aplicó/)).toBeVisible({
      timeout: 20_000,
    });
    expect(fila()[2]).toBe("320");
    expect(cargas()).toBe("1");
  });

  test(`pedido en texto, ${caso}: lo que otra persona ya completó no se pisa`, async ({
    browser,
  }) => {
    const { e, canul, otra } = await dosJefes(browser);
    interruptor(e.servicioId, encendida);
    psql(`insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre)
          values ('${uuid(e.unidadId)}', '${uuid(e.servicioId)}', 'externa', '${uuid(e.cx.ana)}', 'DHS escrito')`);
    const { pedido, unaMas } = delPedido(e);
    const abrir = async (page: Page) => {
      await page.goto(`/quirofano?vista=dia&fecha=${e.dia(0)}`);
      const chip = page.locator(`[data-ms-chip="${e.prog.ana}"]`).filter({ visible: true }).first();
      await esperarHidratacion(chip);
      await chip.click();
      await page.getByRole("button", { name: "Completar pedido" }).click({ timeout: 20_000 });
      const panel = panelDeMaterial(page);
      await panel.getByLabel("Buscar sistema").fill("DHS");
      await panel.locator('[data-sistema="DHS"]').first().click();
      await expect(panel.locator("[data-editor-opcion]")).toBeVisible();
    };
    const guardar = (page: Page) =>
      panelDeMaterial(page).getByRole("button", { name: "Guardar material", exact: true }).click();
    await abrir(canul);
    await abrir(otra);
    await unaMas(canul, PLACA);
    await panelDeMaterial(canul).getByLabel("Observaciones").fill("De Canul");
    await guardar(canul);
    await terminarSinImprimir(canul);
    const deCanul = pedido();
    expect(deCanul).toContain("De Canul");
    await unaMas(otra, PLACA);
    await unaMas(otra, PLACA);
    await guardar(otra);
    if (encendida) {
      await avisa(otra, "El pedido ya cambió", "Canul");
      expect(pedido()).toBe(deCanul);
      await elegir(otra, "Dejar el de ahora");
      await expect(aviso(otra)).toHaveCount(0);
    } else
      await expect(panelDeMaterial(otra).getByRole("alert")).toContainText(
        "Alguien cambió este pedido",
        { timeout: 20_000 },
      );
    expect(pedido()).toBe(deCanul);
  });
}
