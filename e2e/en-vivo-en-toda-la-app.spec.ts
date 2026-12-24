import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { abrirSeccion } from "./apoyo/secciones";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * l1 · «En vivo» en toda la app del piso (Ángel, 6 dic: «la función de en tiempo real… la íbamos a
 * aplicar para toda la app»). Dos navegadores a la vez: en uno, una residente agrega un pendiente
 * desde la ficha del censo (o toma su tanda en modo pendientes); en el otro, la pantalla abierta
 * (censo, ficha, modo pendientes, Pendientes de hoy, Resumen de piso) lo enseña sola en menos de
 * 5 s, sin recargar. Y no estorba: con la hoja abierta y algo escrito, la pantalla no se mueve;
 * al cerrarla, se pone al día. Nada depende de la hora del día. Datos ficticios.
 * Con CAPTURAS_L1=1 deja capturas en docs/capturas/l1-en-vivo-en-toda-la-app/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_L1 === "1";
const RAIZ_CAPTURAS = resolve("docs/capturas/l1-en-vivo-en-toda-la-app");

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ_CAPTURAS, { recursive: true });
  await page.screenshot({ path: `${RAIZ_CAPTURAS}/${nombre}.png` });
}

/** Lo que pidió Ángel en u4: «se actualiza en 1–2 s»; la prueba da hasta 5 s. */
const EN_VIVO = { timeout: 5_000 };
const ESCRITORIO = { width: 1440, height: 900 };
const TELEFONO = { width: 390, height: 844 };

interface Escenario {
  j: Jefatura;
  otra: string;
  sufijo: string;
  pacientes: { estanciaId: string; nombre: string }[];
}

/** Servicio nuevo, dos residentes y dos pacientes (301 y 302), con un «otro» en la 301. */
async function escenario(): Promise<Escenario> {
  const sufijo = Math.random().toString(16).slice(2, 6);
  const otra = `Andrea Prueba Chan ${sufijo}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: otra, grado: "R3", guardia: "B" }],
  });
  const d = await dispositivoDe(j.servicioId, j.residente);
  const pacientes: Escenario["pacientes"] = [];
  for (const [nombre, cama] of [
    ["Manuel Prueba Dzul", "301"],
    ["Rosa Prueba Canul", "302"],
  ] as const) {
    const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `${nombre} ${sufijo}`,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1980OR",
      p_diagnostico_cie10: "S82.6",
      p_diagnostico_texto: "Fractura de tobillo, Weber B",
      p_lado: "izquierdo",
      p_cama: cama,
      p_requiere_protocolo: false,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
    } as never);
    if (error) throw new Error(`ingreso: ${error.message}`);
    pacientes.push({
      estanciaId: (data as { estancia_id: string }).estancia_id,
      nombre: `${nombre} ${sufijo}`,
    });
  }
  const r = await d.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: pacientes[0].estanciaId,
    p_tipo: "otro",
    p_descripcion: "Hablar con el familiar",
  } as never);
  if (r.error) throw new Error(`pendiente: ${r.error.message}`);
  return { j, otra, sufijo, pacientes };
}

async function contexto(
  browser: Browser,
  viewport: { width: number; height: number } = ESCRITORIO,
): Promise<BrowserContext> {
  const telefono = viewport.width < 600;
  return browser.newContext({
    viewport,
    hasTouch: telefono,
    isMobile: telefono,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function entrarPersona(
  browser: Browser,
  j: Jefatura,
  nombre: string,
  viewport = ESCRITORIO,
): Promise<Page> {
  const page = await (await contexto(browser, viewport)).newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  }
  await page.waitForLoadState("load");
  return page;
}

async function entrarJefe(browser: Browser, j: Jefatura): Promise<Page> {
  const page = await (await contexto(browser)).newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return page;
}

/** El aviso del marco («Enterado») no tapa la pantalla. */
async function sinAviso(page: Page) {
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) {
    await enterado.click();
    await expect(enterado).toBeHidden();
  }
}

/** Marca la página: si se recargara, la marca se perdería. */
async function marcar(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __sinRecargar?: boolean }).__sinRecargar = true;
  });
}
const sinRecargar = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sinRecargar?: boolean }).__sinRecargar === true);

const tablaCenso = (page: Page) =>
  page.getByRole("region", { name: "Pacientes del censo (datos de prueba)" });

/** Abre la ficha (inspector) desde la tabla del censo de escritorio. */
async function abrirFicha(page: Page, nombre: string): Promise<Locator> {
  if (!/\/censo(\?|$)/.test(page.url())) await page.goto("/censo");
  await sinAviso(page);
  const ficha = page.getByRole("dialog", { name: nombre, exact: true });
  // La tarjeta es modal: si ya está abierta la de este paciente, es esa; si es la de otro, se
  // cierra antes de tocar su fila (con la ficha lateral de antes bastaba tocar la otra fila).
  const abierta = page.locator("dialog[data-tarjeta-paciente][open]:not([data-cerrando])");
  if (await ficha.isVisible()) return ficha;
  if (await abierta.count()) {
    await page.keyboard.press("Escape");
    await expect(abierta).toHaveCount(0);
  }
  const celda = tablaCenso(page)
    .locator("tr[data-clave]", { hasText: nombre })
    .locator('td[data-columna="edad"]');
  await esperarHidratacion(celda);
  await celda.click();
  await expect(ficha).toBeVisible();
  return ficha;
}

/** «Agregar pendiente» desde la ficha del censo, en el navegador de quien cambia. */
async function agregarDesdeLaFicha(page: Page, nombre: string, texto: string) {
  const ficha = await abrirFicha(page, nombre);
  await ficha.getByRole("button", { name: "Agregar pendiente", exact: true }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar pendiente" });
  await dialogo.getByRole("textbox", { name: "Pendiente" }).fill(texto);
  await dialogo.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(dialogo).toBeHidden({ timeout: 15_000 });
}

/** «Marcar grave» con un motivo sugerido, desde la ficha (en el navegador de quien cambia). */
async function marcarGrave(page: Page, nombre: string) {
  const ficha = await abrirFicha(page, nombre);
  const mas = ficha.getByRole("button", { name: "Abrir todo" });
  if ((await mas.getAttribute("aria-expanded")) !== "true") await mas.click();
  await ficha.getByRole("link", { name: /^Marcar grave/ }).click();
  const tarjeta = page.getByRole("dialog", { name: /^Marcar grave/ });
  await tarjeta.getByRole("button", { name: /^Derrame pleural/ }).click();
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText("Marcado grave");
}

/** El pendiente ya quedó en la base (para medir solo lo que tarda en llegar al otro). */
async function enLaBase(e: Escenario, texto: string) {
  await expect
    .poll(
      () =>
        psql(
          `select count(*) from public.pendientes
            where servicio_id = '${e.j.servicioId}' and descripcion = '${texto.replace(/'/g, "''")}'`,
        ),
      { timeout: 15_000 },
    )
    .toBe("1");
}

/**
 * Un respiro para que la ficha termine sus lecturas aparte (el websocket del en vivo nunca deja la
 * red «quieta», así que no sirve esperar a networkidle).
 */
async function reposoDeLaFicha(ficha: Locator) {
  await expect(ficha).toBeVisible();
  await ficha.page().waitForTimeout(2_500);
}

function sinErrores(page: Page): string[] {
  const errores: string[] = [];
  page.on("pageerror", (x) => errores.push(x.message));
  return errores;
}

test("censo: lo que otra residente agrega desde su navegador aparece solo en la tabla del jefe y en la lista del teléfono", async ({
  browser,
}) => {
  const e = await escenario();
  const [, b] = e.pacientes;
  const jefe = await entrarJefe(browser, e.j);
  const errores = sinErrores(jefe);
  await jefe.goto("/censo");
  await sinAviso(jefe);
  await expect(tablaCenso(jefe)).toContainText(b.nombre);
  await esperarHidratacion(tablaCenso(jefe).locator("tr[data-clave]").first());
  // Lo que el jefe escribió en el buscador no se pierde (el buscador no detiene el en vivo).
  const buscar = jefe.getByRole("searchbox").first();
  const conBuscador = await buscar.isVisible().catch(() => false);
  if (conBuscador) await buscar.fill("Prueba");
  await marcar(jefe);
  // Y un residente con el censo abierto en el teléfono (lista).
  const tel = await entrarPersona(browser, e.j, e.j.residente, TELEFONO);
  const erroresTel = sinErrores(tel);
  await tel.goto("/censo");
  await sinAviso(tel);
  const fila = tel.getByRole("button", { name: new RegExp(`^${b.nombre}, `) });
  await esperarHidratacion(fila);
  const filaAntes = await fila.getAttribute("aria-label");
  await marcar(tel);

  const otra = await entrarPersona(browser, e.j, e.otra);
  await agregarDesdeLaFicha(otra, b.nombre, "Revisar la férula del pie");
  await enLaBase(e, "Revisar la férula del pie");

  await expect(tablaCenso(jefe)).toContainText("Revisar la férula del pie", EN_VIVO);
  expect(await sinRecargar(jefe)).toBe(true);
  if (conBuscador) await expect(buscar).toHaveValue("Prueba");
  await expect(jefe.locator("[data-sin-conexion-en-vivo]")).toHaveCount(0);
  // En el teléfono, el renglón de la 302 cuenta su pendiente nuevo.
  await expect(fila).not.toHaveAttribute("aria-label", filaAntes ?? "", EN_VIVO);
  await expect(fila).toHaveAttribute("aria-label", /pendiente/);
  await foto(tel, "390-censo-llego-lo-de-la-companera");
  await foto(jefe, "1440-censo-llego-lo-de-la-companera");
  expect(await sinRecargar(tel)).toBe(true);
  expect(errores).toEqual([]);
  expect(erroresTel).toEqual([]);
});

test("ficha: lo de su paciente aparece en la ficha abierta, sin cerrarla ni recargar", async ({
  browser,
}) => {
  const e = await escenario();
  const [a, b] = e.pacientes;
  const res = await entrarPersona(browser, e.j, e.j.residente);
  const errores = sinErrores(res);
  const ficha = await abrirFicha(res, b.nombre);
  await marcar(res);

  // Lo de otro paciente (la 301): la tabla de atrás se pone al día; la ficha sigue en la 302.
  const otra = await entrarPersona(browser, e.j, e.otra);
  await agregarDesdeLaFicha(otra, a.nombre, "Hablar con trabajo social");
  await enLaBase(e, "Hablar con trabajo social");
  await expect(tablaCenso(res)).toContainText("Hablar con trabajo social", EN_VIVO);
  await expect(ficha).not.toContainText("Hablar con trabajo social");

  // Lo de SU paciente (la 302): aparece en la ficha abierta, sin cerrarla ni recargar.
  await agregarDesdeLaFicha(otra, b.nombre, "Revisar el drenaje");
  await enLaBase(e, "Revisar el drenaje");
  await expect(ficha).toContainText("Revisar el drenaje", EN_VIVO);
  await expect(ficha).toBeVisible();
  expect(await sinRecargar(res)).toBe(true);
  expect(errores).toEqual([]);
});

test("ficha: las lecturas aparte solo se repiten para el paciente que cambió", async ({
  browser,
}) => {
  const e = await escenario();
  const [a, b] = e.pacientes;
  const res = await entrarPersona(browser, e.j, e.j.residente);
  const ficha = await abrirFicha(res, b.nombre);
  await reposoDeLaFicha(ficha);
  // Desde aquí, cada lectura de la ficha que pida la pestaña (historial, fotos, estudios, labs…).
  const pedidas: (string | null)[] = [];
  res.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname === "/api/censo/ficha") pedidas.push(u.searchParams.get("partes"));
  });
  const otra = await entrarPersona(browser, e.j, e.otra);
  // Cambio de OTRO paciente: el censo de atrás lo enseña; la ficha de la 302 no se vuelve a leer.
  await agregarDesdeLaFicha(otra, a.nombre, "Revisar la glucosa capilar");
  await expect(tablaCenso(res)).toContainText("Revisar la glucosa capilar", EN_VIVO);
  await reposoDeLaFicha(ficha);
  expect(pedidas, "un cambio de otro paciente no vuelve a leer esta ficha").toEqual([]);
  // Cambio de SU paciente que no toca sus pendientes (lo marcan grave): la ficha lo enseña y
  // vuelve a pedir sus lecturas aparte, que el cambio del otro paciente no pidió.
  await marcarGrave(otra, b.nombre);
  await expect(ficha.getByText("Grave · Derrame pleural")).toBeVisible(EN_VIVO);
  await reposoDeLaFicha(ficha);
  expect(pedidas.length, "el cambio de su paciente la vuelve a leer").toBeGreaterThan(0);
  for (const parte of ["historial", "fotos", "laboratorios", "adjuntos"])
    expect(pedidas.join(",")).toContain(parte);
});

test("modo pendientes: lo que toma la compañera en su navegador sale de mi propuesta solo", async ({
  browser,
}) => {
  const e = await escenario();
  const [a, b] = e.pacientes;
  const d = await dispositivoDe(e.j.servicioId, e.j.residente);
  // Piso limpio: solo dos ambulancias (una tanda) y una curación.
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
         where servicio_id = '${e.j.servicioId}' and estado = 'abierto'`);
  for (const [estancia, tipo] of [
    [a.estanciaId, "solicitar_ambulancia"],
    [b.estanciaId, "solicitar_ambulancia"],
    [b.estanciaId, "curacion"],
  ]) {
    const r = await d
      .schema("app")
      .rpc("fn_crear_pendiente", { p_estancia: estancia, p_tipo: tipo } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
  }
  const uno = await entrarPersona(browser, e.j, e.j.residente);
  const dos = await entrarPersona(browser, e.j, e.otra);
  const errores = sinErrores(dos);
  await uno.goto("/pendientes?vista=modo");
  await dos.goto("/pendientes?vista=modo");
  const e1 = uno.locator("[data-modo-escritorio]");
  const e2 = dos.locator("[data-modo-escritorio]");
  await expect(e1.locator("[data-caja=mio] [data-propuesta]")).toContainText(
    "Solicitar ambulancias (2)",
  );
  await expect(e2.locator("[data-caja=mio] [data-propuesta]")).toContainText(
    "Solicitar ambulancias (2)",
  );
  await marcar(dos);
  const empezar = e1.locator("[data-caja=mio] [data-empezar]");
  await esperarHidratacion(empezar);
  await empezar.click();
  await expect(e1.locator("[data-caja=mio]")).toContainText("Lo mío, en curso", {
    timeout: 20_000,
  });
  // Antes llegaba con el sondeo de 8 s; ahora, con la señal: la tanda ya no se le propone.
  await expect(e2.locator("[data-caja=mio] [data-propuesta]")).not.toContainText(
    "Solicitar ambulancias",
    EN_VIVO,
  );
  expect(await sinRecargar(dos)).toBe(true);
  expect(errores).toEqual([]);
});

test("Pendientes: lo que pide otra residente aparece solo en la lista del jefe", async ({
  browser,
}) => {
  const e = await escenario();
  const [a] = e.pacientes;
  const jefe = await entrarJefe(browser, e.j);
  const errores = sinErrores(jefe);
  await jefe.goto("/pendientes");
  await sinAviso(jefe);
  await expect(jefe.getByRole("heading", { name: "Pendientes", exact: true })).toBeVisible();
  const todo = jefe.locator('[data-filtro="todos"]');
  if (await todo.isVisible().catch(() => false)) await todo.click();
  const pedidos = jefe.locator("[data-pedido-hoy]");
  await expect(pedidos.filter({ hasText: "Hablar con el familiar" })).toHaveCount(1);
  await marcar(jefe);

  const otra = await entrarPersona(browser, e.j, e.otra);
  await agregarDesdeLaFicha(otra, a.nombre, "Platicar con la familia");
  await enLaBase(e, "Platicar con la familia");
  await expect(pedidos.filter({ hasText: "Platicar con la familia" })).toHaveCount(1, EN_VIVO);
  expect(await sinRecargar(jefe)).toBe(true);
  expect(errores).toEqual([]);
});

test("Resumen de piso: la cuenta de pendientes sube sola, con el bloque a la vista", async ({
  browser,
}) => {
  const e = await escenario();
  const [, b] = e.pacientes;
  const res = await entrarPersona(browser, e.j, e.j.residente);
  const errores = sinErrores(res);
  await res.goto("/hoy");
  await sinAviso(res);
  await abrirSeccion(res, "pendientes");
  await expect(res.getByRole("button", { name: /^Otros: 1\b/ })).toBeVisible();
  await marcar(res);

  const otra = await entrarPersona(browser, e.j, e.otra);
  await agregarDesdeLaFicha(otra, b.nombre, "Revisar el vendaje");
  await enLaBase(e, "Revisar el vendaje");
  await expect(res.getByRole("button", { name: /^Otros: 2\b/ })).toBeVisible(EN_VIVO);
  // Tablero (16 dic): nada se pliega; el bloque sigue a la vista y en su lugar, sin reacomodarse.
  const bloque = res.locator('[data-seccion="pendientes"]');
  await expect(bloque).toBeVisible();
  await expect(bloque.getByRole("button", { name: /^Otros: 2\b/ })).toBeVisible();
  expect(await sinRecargar(res)).toBe(true);
  expect(errores).toEqual([]);
});

test("no estorba: con la hoja abierta y algo escrito, la ficha no se mueve; al cerrarla, se pone al día", async ({
  browser,
}) => {
  const e = await escenario();
  const [, b] = e.pacientes;
  const res = await entrarPersona(browser, e.j, e.j.residente);
  const errores = sinErrores(res);
  const ficha = await abrirFicha(res, b.nombre);
  await marcar(res);

  // La residente empieza a escribir un pendiente.
  await ficha.getByRole("button", { name: "Agregar pendiente", exact: true }).click();
  const hoja = res.getByRole("dialog", { name: "Agregar pendiente" });
  const campo = hoja.getByRole("textbox", { name: "Pendiente" });
  await campo.pressSequentially("Borrador que estoy escribiendo");

  // Mientras, la compañera agrega uno al mismo paciente desde su navegador.
  const otra = await entrarPersona(browser, e.j, e.otra);
  await agregarDesdeLaFicha(otra, b.nombre, "Lo que agregó la compañera");
  await enLaBase(e, "Lo que agregó la compañera");
  // El aviso ya llegó (se junta en 0.4–1.5 s): se le da el doble de margen y la ficha sigue igual.
  await res.waitForTimeout(3_000);
  await expect(ficha).not.toContainText("Lo que agregó la compañera");
  await expect(hoja).toBeVisible();
  await expect(campo).toHaveValue("Borrador que estoy escribiendo");
  await expect(campo).toBeFocused();
  await foto(res, "1440-no-estorba-hoja-abierta");

  // Cierra la hoja: la ficha se pone al día sola, sin recargar.
  await hoja.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(hoja).toBeHidden();
  await expect(ficha).toContainText("Lo que agregó la compañera", EN_VIVO);
  await foto(res, "1440-no-estorba-al-cerrar-se-pone-al-dia");
  await expect(ficha).toBeVisible();
  expect(await sinRecargar(res)).toBe(true);
  expect(errores).toEqual([]);
});

test("sin canal: el aviso flota sin empujar nada y el censo se pone al día con la huella (también lo de 0690)", async ({
  browser,
}) => {
  const e = await escenario();
  const [, b] = e.pacientes;
  const ctx = await contexto(browser);
  // El canal nunca conecta (como una red que corta los websockets).
  await ctx.routeWebSocket(/\/realtime\/v1\//, (ws) => ws.close());
  const page = await ctx.newPage();
  const errores = sinErrores(page);
  await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.goto("/censo");
  await sinAviso(page);
  await expect(tablaCenso(page)).toContainText(b.nombre);
  const aviso = page.locator("[data-sin-conexion-en-vivo]");
  await expect(aviso).toBeVisible({ timeout: 15_000 });
  // Flota: no ocupa lugar en la página (su caja es fija).
  expect(await aviso.evaluate((el) => getComputedStyle(el.closest(".fixed") ?? el).position)).toBe(
    "fixed",
  );
  await foto(page, "1440-sin-conexion-en-vivo-censo");
  await marcar(page);

  // Un cambio que solo toca a «pacientes» (0690; la huella de 0590 no lo veía): llega por el sondeo.
  psql(`update public.pacientes set nombre_completo = nombre_completo || ' Corregido'
         where id = (select paciente_id from public.estancias where id = '${b.estanciaId}')`);
  await expect(tablaCenso(page)).toContainText(`${b.nombre} Corregido`, { timeout: 20_000 });
  expect(await sinRecargar(page)).toBe(true);
  expect(errores).toEqual([]);
});

// ── q2 · Lo que cambia antes de que el canal quede suscrito ────────────────────
// Antes, lo que otra persona cambiaba entre que el servidor pintaba la pantalla y que el canal
// quedaba suscrito no llegaba nunca (hasta otro cambio o recargar). Aquí se RETIENE la suscripción
// del navegador que mira (lo de su tema `en-vivo:`, empezando por el `phx_join`, no sale hacia
// Realtime) mientras la otra persona hace el cambio; con el cambio ya en la base, se suelta y la
// pantalla debe enseñarlo sola, sin recargar y sin ningún otro cambio. No depende de tiempos: la
// retención dura lo que tarde el cambio y el orden lo fijan esperas por condición.

/** Retiene la suscripción en vivo del contexto hasta `soltar()`. */
async function retenerSuscripcion(ctx: BrowserContext) {
  let retener = true;
  const retenidos: (() => void)[] = [];
  let uniones = 0;
  const esperando: { n: number; listo: () => void }[] = [];
  await ctx.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
    const servidor = ws.connectToServer();
    ws.onMessage((m) => {
      // Todo lo del tema en vivo (unirse, el token del tema) espera; lo demás (latidos) sigue.
      if (retener && typeof m === "string" && m.includes("en-vivo:")) {
        retenidos.push(() => {
          try {
            servidor.send(m);
          } catch {
            // El socket de una página que ya se fue: nada que mandar.
          }
        });
        if (m.includes("phx_join")) {
          uniones++;
          for (const x of esperando.splice(0)) if (uniones >= x.n) x.listo();
        }
        return;
      }
      servidor.send(m);
    });
    servidor.onMessage((m) => ws.send(m));
  });
  return {
    /** Promesa de la SIGUIENTE petición de unirse al tema (pídela antes de abrir la pantalla). */
    siguienteUnion(): Promise<void> {
      const n = uniones + 1;
      return new Promise((listo) => esperando.push({ n, listo }));
    },
    soltar() {
      retener = false;
      for (const enviar of retenidos.splice(0)) enviar();
    },
  };
}

/** La otra persona deja listo «Agregar pendiente» en la ficha, para que el cambio sea un toque. */
async function prepararPendiente(page: Page, nombre: string, texto: string) {
  const ficha = await abrirFicha(page, nombre);
  await ficha.getByRole("button", { name: "Agregar pendiente", exact: true }).click();
  const dialogo = page.getByRole("dialog", { name: "Agregar pendiente" });
  await dialogo.getByRole("textbox", { name: "Pendiente" }).fill(texto);
  return async () => {
    await dialogo.getByRole("button", { name: "Agregar", exact: true }).click();
    await expect(dialogo).toBeHidden({ timeout: 15_000 });
  };
}

for (const pantalla of ["censo", "ficha", "pase"] as const) {
  test(`${pantalla}: lo que otra persona cambia antes de quedar suscrito aparece al suscribirse, sin recargar`, async ({
    browser,
  }) => {
    const e = await escenario();
    const [, b] = e.pacientes;
    const texto = `Cambio antes de suscribir ${pantalla}`;
    // La otra persona, lista para agregar el pendiente con un toque.
    const otra = await entrarPersona(browser, e.j, e.otra);
    const agregar = await prepararPendiente(otra, b.nombre, texto);

    // Quien mira entra con la suscripción retenida y se pinta la pantalla (con su huella).
    const ctx = await contexto(browser);
    const retenida = await retenerSuscripcion(ctx);
    const page = await ctx.newPage();
    const errores = sinErrores(page);
    await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.j.residente)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
    const union = retenida.siguienteUnion();
    let dondeSeVe: Locator;
    if (pantalla === "pase") {
      await page.goto(`/hoy/pase?paciente=${b.estanciaId}&filtro=todos`);
      dondeSeVe = page.locator(`[data-tarjeta-pase="${b.estanciaId}"]:visible`).first();
      await esperarHidratacion(dondeSeVe);
    } else if (pantalla === "ficha") {
      dondeSeVe = await abrirFicha(page, b.nombre);
    } else {
      await page.goto("/censo");
      await sinAviso(page);
      dondeSeVe = tablaCenso(page);
      await esperarHidratacion(dondeSeVe.locator("tr[data-clave]").first());
    }
    await expect(dondeSeVe).toContainText(b.nombre);
    await expect(dondeSeVe).not.toContainText(texto);
    await marcar(page);
    // La pantalla ya pidió unirse al tema en vivo y está retenida: aún no oye nada.
    await union;

    // El cambio, con la suscripción retenida: su aviso no le llega a quien mira.
    await agregar();
    await enLaBase(e, texto);

    // Se suelta: al quedar suscrita, la pantalla compara la huella con que se pintó con la de
    // ahora y se pone al día sola, una vez. Sin recargar y sin ningún otro cambio.
    retenida.soltar();
    await expect(dondeSeVe).toContainText(texto, EN_VIVO);
    expect(await sinRecargar(page)).toBe(true);
    expect(errores).toEqual([]);
    await ctx.close();
  });
}
