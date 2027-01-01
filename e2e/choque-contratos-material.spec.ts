import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { clienteJefe } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  clienteDePruebas,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  sembrarPersonas,
  type Jefatura,
} from "./apoyo/supabase";

// Configuración › Material › Proveedores y contratos con dos personas de jefatura, Ana y Beto (1357), contra el Supabase local y
// con datos ficticios.
//  · Protección encendida: quien guarda después ve el choque y elige.
//  · Se pierde la RESPUESTA de un guardado (la base sí guardó), otra persona lo cambia y se repite: encendida o apagada, nunca
//    dice que guardó, y la base conserva lo de la otra persona.
//  · Repetir sin cambios de nadie termina bien y no guarda dos veces.
// Cada prueba enciende o apaga la protección solo en su propio hospital y al terminar la deja como estaba.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);

const RUTA = "/configuracion/material/proveedores";
const YA_CAMBIO = "Alguien cambió esto al mismo tiempo";
const SIN_RESPUESTA = "No hubo conexión. Vuelve a intentarlo.";

interface Escena {
  servicioId: string;
  ana: Jefatura;
  beto: Jefatura;
  /** Beto, sin pantalla: las mismas funciones de la base con su sesión. */
  clienteBeto: Awaited<ReturnType<typeof clienteJefe>>;
  empresa: string;
  contrato: string;
  fila: string;
  persona: string;
}

let alTerminar: (() => unknown)[] = [];
test.afterEach(async () => {
  for (const f of alTerminar) await f();
  alTerminar = [];
});

/** La protección de Material de ese hospital; al terminar la prueba queda como estaba. */
function proteger(servicioId: string, encendida: boolean) {
  const estaba = psql(
    `select activo from public.proteccion_guardados where servicio_id = '${servicioId}' and modulo = 'material'`,
  );
  alTerminar.push(() =>
    psql(`select app.proteger_guardados('${servicioId}', 'material', ${estaba === "t"})`),
  );
  psql(`select app.proteger_guardados('${servicioId}', 'material', ${encendida})`);
}

/** Dos cuentas de jefatura, una empresa con su contrato, dos grupos y una clave, y una persona proveedora sin ligar. */
async function sembrar(encendida: boolean): Promise<Escena> {
  const ana = await sembrarJefatura();
  const { servicioId } = ana;
  const unidadId = psql(`select unidad_id from public.servicios where id = '${servicioId}'`);
  const beto = {
    ...ana,
    correo: `beto-${randomBytes(4).toString("hex")}@ejemplo.test`,
    contrasena: `Prueba-${randomBytes(6).toString("hex")}`,
    jefe: "Beto Quintal",
  };
  const { data, error } = await clienteDePruebas().auth.admin.createUser({
    email: beto.correo,
    password: beto.contrasena,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`cuenta de Beto: ${error?.message}`);
  sembrarPersonas(unidadId, servicioId, [
    { tipo: "jefe", nombre: beto.jefe, authUserId: data.user.id },
  ]);
  proteger(servicioId, encendida);
  const clienteBeto = await clienteJefe(beto);
  const anio = new Date().getFullYear();
  const alta = await clienteBeto.schema("app").rpc("fn_agregar_contrato_material", {
    p_empresa: null,
    p_proveedor: { nombre: "Ortopédica Ficticia" },
    p_contrato: {
      numero: "LP-CHOQUE-1",
      anio,
      vigente_desde: `${anio - 1}-01-01`,
      vigente_hasta: `${anio + 1}-12-31`,
    },
    p_grupos: [
      { nombre: "Grupo uno", claves: ["060.725.1642"] },
      { nombre: "Grupo dos", claves: [] },
    ],
  } as never);
  expect(alta.error).toBeNull();
  const { empresa_id, contrato_id } = (
    alta.data as unknown as { empresa_id: string; contrato_id: string }[]
  )[0];
  return {
    servicioId,
    ana,
    beto,
    clienteBeto,
    empresa: empresa_id,
    contrato: contrato_id,
    fila: psql(`select id from public.contrato_claves where contrato_id = '${contrato_id}'`),
    persona:
      psql(`with p as (insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
                     values ('${unidadId}', '${servicioId}', 'proveedor', 'Persona Ficticia') returning id)
                   insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
                   select id, '${unidadId}', '${servicioId}', 'Sin ligar' from p returning personal_id`),
  };
}

/** Entra con su propia sesión y abre la ficha del proveedor. */
async function entrar(browser: Browser, j: Jefatura): Promise<Page> {
  const contexto = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await contexto.newPage();
  alTerminar.push(() => contexto.close());
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  await page.goto(RUTA);
  await esperarHidratacion(page.getByRole("button", { name: "Agregar contrato" }));
  return page;
}
async function abrirGrupo(page: Page) {
  await page.getByRole("button", { name: /Grupo uno/ }).click();
  await expect(precio(page)).toBeVisible();
}

const precio = (page: Page) => page.getByLabel(/^Precio de /);
async function ponerPrecio(page: Page, valor: string) {
  await precio(page).fill(valor);
  await precio(page).press("Enter");
}
/** Volver a guardar lo que sigue escrito en el campo. */
async function repetirPrecio(page: Page) {
  await precio(page).focus();
  await precio(page).press("Enter");
}

const contenido = (page: Page) => page.locator("[data-prueba=choque-de-guardado]:visible");
const tarjeta = (page: Page) => contenido(page).locator("xpath=ancestor::dialog[1]");
/** Ningún aviso de que se guardó, ni a la vista ni para el lector de pantalla. */
const noDiceGuardado = (page: Page) =>
  expect(
    page
      .getByText(/\bguardados?\b|^Listo:|pasó a otro grupo/)
      .filter({ hasNotText: "sin guardar" }),
  ).toHaveCount(0);

/** Deja que la siguiente acción que lleve `texto` llegue y se guarde, y corta su respuesta. */
async function cortarRespuesta(page: Page, texto: string) {
  const corte = { hechas: 0 };
  await page.route(`**${RUTA}**`, async (ruta) => {
    const p = ruta.request();
    if (
      corte.hechas ||
      p.method() !== "POST" ||
      !p.headers()["next-action"] ||
      !p.postData()?.includes(texto)
    )
      return ruta.fallback();
    corte.hechas++;
    await ruta.fetch();
    await ruta.abort("connectionreset");
  });
  return corte;
}

const enBase = (tabla: string, id: string, que: string) =>
  psql(`select ${que} from public.${tabla} where id = '${id}'`);
const precioEnBase = (e: Escena) => enBase("contrato_claves", e.fila, "precio_unitario");
const versionDe = (tabla: string, id: string) => Number(enBase(tabla, id, "version"));

test("encendida: quien guarda después ve el choque y elige", async ({ browser }) => {
  const e = await sembrar(true);
  const ana = await entrar(browser, e.ana);
  const beto = await entrar(browser, e.beto);
  await abrirGrupo(ana);
  await abrirGrupo(beto);

  await ponerPrecio(ana, "100");
  await expect(ana.getByText(/^Precio de .* guardado$/)).toHaveCount(1);
  await ponerPrecio(beto, "250");
  await expect(contenido(beto)).toBeVisible();
  await expect(tarjeta(beto).locator("[data-choque-renglon=ahora]")).toContainText("$100.00");
  await expect(tarjeta(beto).locator("[data-choque-renglon=tuyo]")).toContainText("$250.00");
  await noDiceGuardado(beto);
  expect(precioEnBase(e)).toBe("100.00");

  await test.step("la X no guarda y lo dice; volver a guardar vuelve a chocar", async () => {
    await tarjeta(beto).getByRole("button", { name: "Cerrar", exact: true }).click();
    await expect(contenido(beto)).toHaveCount(0);
    await expect(beto.getByText("Precio sin guardar")).toBeVisible();
    await repetirPrecio(beto);
    await expect(contenido(beto)).toBeVisible();
    expect(precioEnBase(e)).toBe("100.00");
  });
  await test.step("«Poner $250.00» guarda lo suyo", async () => {
    await tarjeta(beto).getByRole("button", { name: "Poner $250.00" }).click();
    await expect(contenido(beto)).toHaveCount(0);
    await expect.poll(() => precioEnBase(e)).toBe("250.00");
  });
  await test.step("«Dejar $250.00» se queda con lo de la otra persona", async () => {
    await ponerPrecio(ana, "300");
    await expect(tarjeta(ana).locator("[data-choque-renglon=ahora]")).toContainText("Quintal");
    await tarjeta(ana).getByRole("button", { name: "Dejar $250.00" }).click();
    await expect(contenido(ana)).toHaveCount(0);
    await expect(precio(ana)).toHaveValue("250.00");
    expect(precioEnBase(e)).toBe("250.00");
  });
});

for (const encendida of [true, false]) {
  const como = encendida ? "encendida" : "apagada";

  test(`${como}: se perdió la respuesta y nadie cambió nada; repetir termina bien y no guarda dos veces`, async ({
    browser,
  }) => {
    const e = await sembrar(encendida);
    const ana = await entrar(browser, e.ana);
    await abrirGrupo(ana);
    const corte = await cortarRespuesta(ana, e.fila);
    await ponerPrecio(ana, "100");
    await expect(ana.getByText(SIN_RESPUESTA)).toBeVisible();
    expect(corte.hechas).toBe(1);
    await noDiceGuardado(ana);
    const version = versionDe("contrato_claves", e.fila);
    await repetirPrecio(ana);
    await expect(ana.getByText(/^Precio de .* guardado$/)).toHaveCount(1);
    await expect(precio(ana)).toHaveValue("100.00");
    expect([precioEnBase(e), versionDe("contrato_claves", e.fila)]).toEqual(["100.00", version]);
  });

  test(`${como}: se perdió la respuesta, otra persona cambió el precio y se repite; no dice que guardó`, async ({
    browser,
  }) => {
    const e = await sembrar(encendida);
    const ana = await entrar(browser, e.ana);
    const beto = await entrar(browser, e.beto);
    await abrirGrupo(ana);
    await cortarRespuesta(ana, e.fila);
    await ponerPrecio(ana, "100");
    await expect(ana.getByText(SIN_RESPUESTA)).toBeVisible();
    expect(precioEnBase(e)).toBe("100.00");
    await abrirGrupo(beto);
    await expect(precio(beto)).toHaveValue("100.00");
    await ponerPrecio(beto, "250");
    await expect.poll(() => precioEnBase(e)).toBe("250.00");

    await repetirPrecio(ana);
    if (encendida) {
      await expect(contenido(ana)).toBeVisible();
      await expect(tarjeta(ana).locator("[data-choque-renglon=ahora]")).toContainText("$250.00");
      await expect(tarjeta(ana).locator("[data-choque-renglon=ahora]")).toContainText("Quintal");
      await noDiceGuardado(ana);
      expect(precioEnBase(e)).toBe("250.00");
      await tarjeta(ana).getByRole("button", { name: "Poner $100.00" }).click();
      await expect(contenido(ana)).toHaveCount(0);
      await expect.poll(() => precioEnBase(e)).toBe("100.00");
      return;
    }
    await expect(ana.getByText(YA_CAMBIO)).toBeVisible();
    await expect(contenido(ana)).toHaveCount(0);
    await expect(precio(ana)).toHaveValue("250.00");
    await noDiceGuardado(ana);
    expect(precioEnBase(e)).toBe("250.00");
    // Ya vio el que hay: ponerlo otra vez es otro guardado y sí queda.
    await ponerPrecio(ana, "100");
    await expect(ana.getByText(/^Precio de .* guardado$/)).toHaveCount(1);
    expect(precioEnBase(e)).toBe("100.00");
  });
}

test("apagada: empresa, contrato, extensión, persona y mover, repetidos después de otra persona, no dicen que se guardaron", async ({
  browser,
}) => {
  const e = await sembrar(false);
  const ana = await entrar(browser, e.ana);
  const rechazado = async () => {
    await expect(ana.getByText(YA_CAMBIO)).toBeVisible();
    await expect(contenido(ana)).toHaveCount(0);
    await noDiceGuardado(ana);
  };
  const bien = async (r: PromiseLike<{ error: unknown }>) => expect((await r).error).toBeNull();

  await test.step("empresa: se ve el teléfono de la otra persona", async () => {
    await cortarRespuesta(ana, "999 333");
    await ana.getByLabel("Teléfono").fill("999 333");
    await ana.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(ana.getByText(SIN_RESPUESTA)).toBeVisible();
    await bien(
      e.clienteBeto.schema("app").rpc("fn_guardar_empresa_proveedora", {
        p_id: e.empresa,
        p_nombre: "Ortopédica Ficticia",
        p_telefono: "999 444",
        p_version: versionDe("empresas_proveedoras", e.empresa),
        p_contacto: null,
        p_correo: null,
      } as never),
    );
    await ana.getByRole("button", { name: "Guardar", exact: true }).click();
    await rechazado();
    await expect(ana.getByLabel("Teléfono")).toHaveValue("999 444");
    expect(enBase("empresas_proveedoras", e.empresa, "telefono")).toBe("999 444");
    // Con lo de ahora a la vista, guardar otra vez sí guarda.
    await ana.getByLabel("Teléfono").fill("999 333");
    await ana.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(ana.getByText("Datos del proveedor guardados.")).toBeVisible();
    expect(enBase("empresas_proveedoras", e.empresa, "telefono")).toBe("999 333");
  });

  await test.step("contrato: la hoja sigue abierta con la partida de la otra persona", async () => {
    await ana.reload();
    const editar = ana.getByRole("button", { name: /^Editar datos del contrato/ });
    await esperarHidratacion(editar);
    await editar.click();
    const hoja = ana.getByRole("dialog", { name: "Datos del contrato" });
    await cortarRespuesta(ana, "Partida de Ana");
    await hoja.getByLabel("Partida (opcional)").fill("Partida de Ana");
    await hoja.getByRole("button", { name: "Guardar" }).click();
    await expect(hoja.getByText(SIN_RESPUESTA)).toBeVisible();
    expect(enBase("contratos_material", e.contrato, "partida")).toBe("Partida de Ana");
    const [numero, anio, desde, hasta] = enBase(
      "contratos_material",
      e.contrato,
      "concat_ws('|', numero, anio, vigente_desde, vigente_hasta)",
    ).split("|");
    await bien(
      e.clienteBeto.schema("app").rpc("fn_guardar_contrato_material", {
        p_id: e.contrato,
        p_numero: numero,
        p_anio: Number(anio),
        p_desde: desde,
        p_hasta: hasta,
        p_partida: "Partida de Beto",
        p_monto_minimo: null,
        p_monto_maximo: null,
        p_version: versionDe("contratos_material", e.contrato),
      } as never),
    );
    await hoja.getByRole("button", { name: "Guardar" }).click();
    await rechazado();
    await expect(hoja.getByLabel("Partida (opcional)")).toHaveValue("Partida de Beto");
    expect(enBase("contratos_material", e.contrato, "partida")).toBe("Partida de Beto");
    await hoja.getByRole("button", { name: "Cancelar" }).click();
  });

  await test.step("extensión: el dinero no se suma dos veces ni se vuelve a anotar sola", async () => {
    psql(`update public.contratos_material set vigente_hasta = current_date - 2, vigente_desde = current_date - 200 where id = '${e.contrato}';
          select app.recalcular_vigencias_contrato('${e.contrato}')`);
    await ana.reload();
    const abrir = ana.getByRole("button", { name: "Anotar extensión" });
    await esperarHidratacion(abrir);
    await abrir.click();
    const hoja = ana.getByRole("dialog", { name: "Anotar extensión" });
    await cortarRespuesta(ana, "Oficio ficticio");
    await hoja.getByLabel("Dinero autorizado (sin IVA)").fill("400000");
    await hoja.getByLabel("Nota").fill("Oficio ficticio");
    await hoja.getByRole("button", { name: "Anotar", exact: true }).click();
    await expect(hoja.getByText(SIN_RESPUESTA)).toBeVisible();
    const suma = () =>
      psql(
        `select coalesce(sum(monto), 0)::int from public.contrato_extensiones where contrato_id = '${e.contrato}' and activo`,
      );
    expect(suma()).toBe("400000");
    const [id, version] = psql(
      `select id, version from public.contrato_extensiones where contrato_id = '${e.contrato}' and activo`,
    ).split("|");
    await bien(
      e.clienteBeto
        .schema("app")
        .rpc("fn_anular_extension_contrato", { p_id: id, p_version: Number(version) }),
    );
    await hoja.getByRole("button", { name: "Anotar", exact: true }).click();
    await expect(hoja.getByText(/Otra persona quitó esta extensión/)).toBeVisible();
    expect(suma()).toBe("0");
    // A sabiendas, sí: una sola.
    await hoja.getByRole("button", { name: "Anotar", exact: true }).click();
    await expect(hoja).toHaveCount(0);
    expect(suma()).toBe("400000");
  });

  await test.step("persona: no dice que ya ve las cirugías", async () => {
    await ana.reload();
    const ligar = ana.getByRole("button", { name: "Ligar una persona" });
    await esperarHidratacion(ligar);
    await cortarRespuesta(ana, e.persona);
    await ligar.click();
    await ana.getByRole("button", { name: /Persona Ficticia/ }).click();
    await expect(ana.getByText(SIN_RESPUESTA)).toBeVisible();
    const ligada = () =>
      psql(
        `select coalesce(referencia_externa::text, 'ninguna') from public.proveedores_miembros where personal_id = '${e.persona}'`,
      );
    expect(ligada()).toBe(e.empresa);
    await bien(
      e.clienteBeto.schema("app").rpc("fn_ligar_proveedor_material", {
        p_persona: e.persona,
        p_empresa: null,
      } as never),
    );
    await ligar.click();
    await ana.getByRole("button", { name: /Persona Ficticia/ }).click();
    await rechazado();
    expect(ligada()).toBe("ninguna");
    // Pedirlo otra vez es otro cambio.
    await ligar.click();
    await ana.getByRole("button", { name: /Persona Ficticia/ }).click();
    await expect(ana.getByText(/^Listo: Persona Ficticia/)).toBeVisible();
    expect(ligada()).toBe(e.empresa);
  });

  await test.step("mover: la clave se queda donde la puso la otra persona", async () => {
    await ana.reload();
    await esperarHidratacion(ana.getByRole("button", { name: /Grupo uno/ }));
    await abrirGrupo(ana);
    const [uno, dos] = ["Grupo uno", "Grupo dos"].map((n) =>
      psql(
        `select id from public.contrato_grupos where contrato_id = '${e.contrato}' and nombre = '${n}'`,
      ),
    );
    const mover = async () => {
      await ana.getByRole("button", { name: /^Opciones de/ }).click();
      await ana.getByRole("button", { name: "Mover a otro grupo" }).click();
      await ana.getByRole("dialog").getByRole("button", { name: "Grupo dos" }).click();
    };
    await cortarRespuesta(ana, dos);
    await mover();
    await expect(ana.getByText(SIN_RESPUESTA)).toBeVisible();
    expect(enBase("contrato_claves", e.fila, "grupo_id")).toBe(dos);
    await bien(
      e.clienteBeto.schema("app").rpc("fn_mover_clave_contrato", {
        p_fila: e.fila,
        p_grupo: uno,
        p_version: versionDe("contratos_material", e.contrato),
      }),
    );
    await mover();
    await rechazado();
    expect(enBase("contrato_claves", e.fila, "grupo_id")).toBe(uno);
  });
});

test("en teléfono, el aviso se ve sin bajar aunque la lista sea más larga que la pantalla", async ({
  browser,
}) => {
  const e = await sembrar(false);
  const claves = psql(
    `select string_agg(clave, ',') from (select clave from public.claves_material_nacional
      where clave <> '060.725.1642' and excluida_en is null order by clave limit 14) x`,
  ).split(",");
  const bien = async (r: PromiseLike<{ error: unknown }>) => expect((await r).error).toBeNull();
  const grupos = (p_grupos: { nombre: string; claves: string[]; pasar: boolean }[]) =>
    bien(
      e.clienteBeto.schema("app").rpc("fn_agregar_grupos_contrato", {
        p_contrato: e.contrato,
        p_grupos,
        p_version: versionDe("contratos_material", e.contrato),
      } as never),
    );
  await grupos([
    { nombre: "Grupo largo", claves, pasar: false },
    ...["tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"].map((n) => ({
      nombre: `Grupo ${n}`,
      claves: [],
      pasar: false,
    })),
  ]);
  const ana = await entrar(browser, e.ana);
  await ana.setViewportSize({ width: 390, height: 844 });
  await ana.reload();
  const empresa = ana.getByRole("button", { name: /Ortopédica Ficticia/ });

  /** Sin ficha entrando ni hoja abierta: si una tapa lo tocado, Playwright desplaza la lista para alcanzarlo. */
  const quieta = async () => {
    await expect(ana.locator("dialog[open]")).toHaveCount(0);
    await expect(ana.locator("[data-moviendo]")).toHaveCount(0);
  };
  /** Hace el cambio y mira que el aviso se vea entero, sin que lo tocado cambie de lugar. */
  const seVe = async (tocado: Locator, texto: string, hacer: () => Promise<void>) => {
    await quieta();
    const antes = (await tocado.boundingBox())?.y;
    await hacer();
    const aviso = ana.getByRole("alert").filter({ hasText: texto });
    await expect(aviso).toBeInViewport({ ratio: 1 });
    await quieta();
    expect((await tocado.boundingBox())?.y).toBe(antes);
  };
  const boton = (nombre: string) => ana.getByRole("button", { name: nombre, exact: true }).last();

  await test.step("quitar una clave del grupo: sin conexión y «Alguien cambió…»", async () => {
    await esperarHidratacion(empresa);
    await empresa.click();
    await ana.getByRole("button", { name: /^Grupo largo/ }).click();
    const opciones = ana.getByRole("button", { name: /^Opciones de/ }).first();
    await expect(opciones).toBeInViewport();
    const quitar = async () => {
      await opciones.click();
      await boton("Quitar del contrato").click();
      await boton("Quitar").click();
    };
    const id = psql(
      `select id from public.contrato_grupos where contrato_id = '${e.contrato}' and nombre = 'Grupo largo'`,
    );
    await cortarRespuesta(ana, id);
    await seVe(opciones, SIN_RESPUESTA, quitar);
    // Repetirlo contesta lo mismo; Beto lo repone antes para que choque.
    const fila = psql(
      `select id from public.contrato_claves where grupo_id = '${id}' and (pasa_en is not null or not activo)`,
    );
    await bien(
      e.clienteBeto.schema("app").rpc("fn_reponer_clave_contrato", {
        p_fila: fila,
        p_version: versionDe("contratos_material", e.contrato),
      } as never),
    );
    await seVe(opciones, YA_CAMBIO, quitar);
  });

  await test.step("quitar una extensión, con los grupos debajo", async () => {
    psql(`update public.contratos_material set vigente_hasta = current_date - 2, vigente_desde = current_date - 200 where id = '${e.contrato}';
          select app.recalcular_vigencias_contrato('${e.contrato}')`);
    await bien(
      e.clienteBeto.schema("app").rpc("fn_anotar_extension_contrato", {
        p_contrato: e.contrato,
        p_desde: psql("select current_date - 1"),
        p_monto: 1000,
        p_nota: "Oficio ficticio",
      } as never),
    );
    const id = psql(
      `select id from public.contrato_extensiones where contrato_id = '${e.contrato}'`,
    );
    await ana.reload();
    await esperarHidratacion(empresa);
    await empresa.click();
    const quitar = ana.getByRole("button", { name: /^Quitar la extensión/ });
    await expect(quitar).toBeInViewport();
    await cortarRespuesta(ana, id);
    await seVe(quitar, SIN_RESPUESTA, async () => {
      await quitar.click();
      await boton("Quitar").click();
    });
  });
});
