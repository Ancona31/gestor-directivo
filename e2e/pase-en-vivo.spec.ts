import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { oirAvisos } from "./apoyo/avisos-del-canal";
import { nssFicticio } from "./apoyo/censo";
import { esAccion, rutaAparte } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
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
 * u4 · Pase de visita en vivo (docs/estado/reportes/u4-tiempo-real-pase.md; Ángel, 4 dic): dos
 * aparatos a la vez, jefe en la computadora y residente en el teléfono. Lo que uno agrega o cierra
 * le aparece al otro en menos de 5 s, sin recargar y sin cambiarlo de paciente; con una hoja
 * abierta, la hoja sigue abierta. Cerrar lo que otra persona ya cerró da un aviso con su nombre
 * (no un error rojo). Nada depende de la hora: solo de que llegue el aviso. Datos ficticios.
 * Con CAPTURAS_U4=1 deja capturas en docs/capturas/u4-tiempo-real-pase/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_U4 === "1";
const RAIZ = resolve("docs/capturas/u4-tiempo-real-pase");
/** Lo que pidió Ángel: «se actualiza en 1–2 s»; la prueba da hasta 5 s. */
const EN_VIVO = { timeout: 5_000 };

interface Escenario {
  j: Jefatura;
  otro: string;
  pacientes: { estanciaId: string; nombre: string }[];
  curacion: string;
  familiar: string;
  ingresar: (
    nombre: string,
    cama: string,
    desde: Awaited<ReturnType<typeof dispositivoDe>>,
  ) => Promise<{ estanciaId: string }>;
}

async function escenario(): Promise<Escenario> {
  const s = Math.random().toString(16).slice(2, 6);
  const otro = `Andrea Prueba Chan ${s}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: otro, grado: "R4", guardia: "B" }],
  });
  const d = await dispositivoDe(j.servicioId, j.residente);
  const ingresar = async (nombre: string, cama: string, desde = d) => {
    const { data, error } = await desde.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `${nombre} ${s}`,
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
      p_tratamiento_requerido: "Reducción abierta y fijación con placa",
    } as never);
    if (error) throw new Error(`ingreso: ${error.message}`);
    return { estanciaId: (data as { estancia_id: string }).estancia_id, nombre: `${nombre} ${s}` };
  };
  const crear = async (estancia: string, tipo: string, texto?: string) => {
    const r = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estancia,
      p_tipo: tipo,
      ...(texto ? { p_descripcion: texto } : {}),
    } as never);
    if (r.error) throw new Error(`pendiente ${tipo}: ${r.error.message}`);
    return (r.data as { id: string }).id;
  };
  const a = await ingresar("Manuel Prueba Dzul", "301");
  const b = await ingresar("Rosa Prueba Canul", "302");
  const c = await ingresar("Jorge Prueba Uc", "303");
  const curacion = await crear(b.estanciaId, "curacion");
  const familiar = await crear(b.estanciaId, "otro", "Hablar con el familiar");
  await crear(c.estanciaId, "ecg");
  return { j, otro, pacientes: [a, b, c], curacion, familiar, ingresar };
}

async function contexto(browser: Browser, telefono: boolean): Promise<BrowserContext> {
  return browser.newContext({
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 860 },
    hasTouch: telefono,
    isMobile: telefono,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function entrarPersona(ctx: BrowserContext, j: Jefatura, nombre: string): Promise<Page> {
  const page = await ctx.newPage();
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

async function entrarJefe(ctx: BrowserContext, j: Jefatura): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return page;
}

/** Abre el pase en ese paciente y marca la página: si se recargara, la marca se perdería. */
async function abrirPase(page: Page, estanciaId: string) {
  await page.goto(`/hoy/pase?paciente=${estanciaId}`);
  await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", estanciaId, {
    timeout: 20_000,
  });
  await esperarHidratacion(page.locator("[data-visto]:visible"));
  await page.evaluate(() => {
    (window as unknown as { __sinRecargar?: boolean }).__sinRecargar = true;
  });
}

const sinRecargar = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sinRecargar?: boolean }).__sinRecargar === true);

async function tocar(l: Locator, telefono: boolean) {
  await esperarHidratacion(l);
  if (telefono) await l.tap();
  else await l.click();
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

const tarjetaActual = (page: Page) => page.locator("[data-tarjeta-pase][data-actual]:visible");
const renglon = (page: Page, texto: string) =>
  tarjetaActual(page).locator(`[data-renglon-accion][aria-label$=": ${texto}"]`);

/** De cada cama del riel, sus registros nuevos desde el último pase. */
const nuevosDelRiel = (page: Page) =>
  page
    .locator("[data-cama-lista]")
    .evaluateAll(
      (camas) =>
        Object.fromEntries(
          camas.map((c) => [
            c.getAttribute("data-cama-lista"),
            Number(
              c.querySelector("[data-nuevos-desde-pase]")?.getAttribute("data-nuevos-desde-pase") ??
                0,
            ),
          ]),
        ) as Record<string, number>,
    );

test("jefe y residente a la vez: lo que uno agrega o cierra le llega al otro solo, sin moverlo de paciente", async ({
  browser,
}) => {
  const e = await escenario();
  const [a, b] = e.pacientes;
  // Otro paciente ya tiene algo nuevo desde el último pase.
  const otro = (await dispositivoDe(e.j.servicioId, e.otro)).schema("app");
  const suyo = await otro.rpc("fn_crear_pendiente", {
    p_estancia: a.estanciaId,
    p_tipo: "otro",
    p_descripcion: "Lo de otra cama",
  } as never);
  const { error } = await otro.rpc("fn_resolver_pendiente", {
    p_pendiente: (suyo.data as unknown as { id: string }).id,
  } as never);
  expect(error).toBeNull();
  const ctxJ = await contexto(browser, false);
  const ctxR = await contexto(browser, true);
  const jefe = await entrarJefe(ctxJ, e.j);
  const res = await entrarPersona(ctxR, e.j, e.j.residente);
  const errores: string[] = [];
  jefe.on("pageerror", (x) => errores.push(x.message));
  res.on("pageerror", (x) => errores.push(x.message));
  await abrirPase(jefe, b.estanciaId);
  await abrirPase(res, b.estanciaId);
  await expect(renglon(res, "Curación")).toHaveCount(1);

  // El jefe agrega un pendiente desde su pase (P, texto libre, tipo, «Agregar»).
  await jefe.locator("body").press("p");
  const dialogo = jefe.getByRole("dialog", { name: "Agregar pendiente" });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole("textbox", { name: "Pendiente" }).fill("Revisar herida con el jefe");
  // En el pase el tipo siempre se elige.
  await dialogo.getByRole("radio", { name: "Pendiente simple" }).click();
  await dialogo.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(dialogo).toBeHidden({ timeout: 15_000 });

  // Al residente le aparece solo, resaltado un instante, en el mismo paciente y sin recargar.
  await expect(tarjetaActual(res)).toContainText("Revisar herida con el jefe", EN_VIVO);
  await expect(tarjetaActual(res).locator("[data-en-vivo]")).not.toHaveCount(0, EN_VIVO);
  await foto(res, "390-1-llego-lo-del-jefe");
  await expect(tarjetaActual(res)).toHaveAttribute("data-tarjeta-pase", b.estanciaId);
  expect(await sinRecargar(res)).toBe(true);

  // El residente cierra la curación: al jefe se le quita sola.
  await expect(renglon(jefe, "Curación")).toHaveCount(1);
  const antes = await nuevosDelRiel(jefe);
  expect(antes[a.estanciaId]).toBeGreaterThan(0);
  // Lo que se acaba de mover no recibe toques: nadie toca otro tan pronto a propósito.
  await res.waitForTimeout(700);
  await tocar(renglon(res, "Curación"), true);
  await expect(renglon(res, "Curación")).toHaveCount(0, { timeout: 10_000 });
  await expect(renglon(jefe, "Curación")).toHaveCount(0, EN_VIVO);
  // En el riel, su cama suma uno a «registros nuevos desde el último pase»; las demás siguen igual.
  await expect
    .poll(() => nuevosDelRiel(jefe), EN_VIVO)
    .toEqual({ ...antes, [b.estanciaId]: antes[b.estanciaId] + 1 });
  await expect(tarjetaActual(jefe)).toHaveAttribute("data-tarjeta-pase", b.estanciaId);
  await expect(
    jefe.locator(`[data-cama-lista="${b.estanciaId}"][aria-current="true"]`),
  ).toBeVisible();
  await foto(jefe, "1280-1-se-quito-lo-que-cerro-el-residente");
  expect(await sinRecargar(jefe)).toBe(true);

  // Con el canal arriba no hay aviso de «Sin conexión en vivo».
  await expect(res.locator("[data-sin-conexion-en-vivo]")).toHaveCount(0);
  await expect(jefe.locator("[data-sin-conexion-en-vivo]")).toHaveCount(0);
  expect(errores).toEqual([]);
  await ctxJ.close();
  await ctxR.close();
});

test("cerrar lo que otra persona ya cerró: el toque tardío no cierra dos veces y el aviso dice quién", async ({
  browser,
}) => {
  const e = await escenario();
  const [, b] = e.pacientes;
  const ctxR = await contexto(browser, true);
  // Sin canal en vivo (el sondeo de respaldo tarda unos segundos): el renglón sigue a la vista
  // cuando otra persona ya lo cerró, como en una red lenta.
  await ctxR.routeWebSocket(/\/realtime\/v1\//, (ws) => ws.close());
  const res = await entrarPersona(ctxR, e.j, e.j.residente);
  const errores: string[] = [];
  res.on("pageerror", (x) => errores.push(x.message));
  await abrirPase(res, b.estanciaId);
  await esperarHidratacion(renglon(res, "Hablar con el familiar"));

  // Otra residente lo cierra desde su teléfono…
  const otra = await dispositivoDe(e.j.servicioId, e.otro);
  const r = await otra
    .schema("app")
    .rpc("fn_resolver_pendiente", { p_pendiente: e.familiar } as never);
  expect(r.error).toBeNull();

  // …y el residente lo toca: es un pendiente simple, un toque (p9), sin «¿Quedó hecho?». La base lo
  // rechaza con quién y cuándo, y queda el aviso amable.
  await tocar(renglon(res, "Hablar con el familiar"), true);
  await expect(res.getByRole("dialog", { name: "¿Quedó hecho?" })).toHaveCount(0);
  const aviso = res.getByText(/^Ya lo cerró R4 .+ · hace /);
  await expect(aviso).toBeVisible({ timeout: 5_000 });
  await foto(res, "390-2-ya-lo-cerro-otra-persona");
  // Un solo cierre, el de ella.
  expect(
    psql(
      `select p.estado || ' ' || (p.cerrado_por = per.id)::text || ' ' || coalesce(p.cierre_nota, '-')
         from public.pendientes p, public.personal per
        where p.id = '${e.familiar}' and per.servicio_id = '${e.j.servicioId}' and per.nombre_completo = '${e.otro}'`,
    ),
  ).toMatch(/^\S+ true -$/);
  expect(await sinRecargar(res)).toBe(true);
  expect(errores).toEqual([]);
  await ctxR.close();
});

test("sin canal en vivo: lo dice discreto y se pone al día con el sondeo de respaldo", async ({
  browser,
}) => {
  const e = await escenario();
  const [, , c] = e.pacientes;
  const ctx = await contexto(browser, false);
  // El canal nunca conecta (como una red que corta los websockets).
  await ctx.routeWebSocket(/\/realtime\/v1\//, (ws) => ws.close());
  const page = await entrarPersona(ctx, e.j, e.j.residente);
  const errores: string[] = [];
  page.on("pageerror", (x) => errores.push(x.message));
  await abrirPase(page, c.estanciaId);
  await expect(page.locator("[data-sin-conexion-en-vivo]")).toBeVisible({ timeout: 15_000 });
  await foto(page, "1280-2-sin-conexion-en-vivo");

  // Otra residente agrega un pendiente: llega por el sondeo, sin recargar ni cambiar de paciente.
  const otra = await dispositivoDe(e.j.servicioId, e.otro);
  const r = await otra.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: c.estanciaId,
    p_tipo: "otro",
    p_descripcion: "Pedir valoración por Medicina Interna",
  } as never);
  expect(r.error).toBeNull();
  await expect(tarjetaActual(page)).toContainText("Pedir valoración por Medicina Interna", {
    timeout: 20_000,
  });
  await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", c.estanciaId);
  expect(await sinRecargar(page)).toBe(true);
  expect(errores).toEqual([]);
  await ctx.close();
});

/**
 * Cuenta cuántas veces la pestaña vuelve a leer la pantalla (`router.refresh`), aparte de la lectura
 * que ya trae la acción que guarda. Con el registro de cambios lee solo al paciente: también cuenta.
 */
function contar(page: Page) {
  const n = { relecturas: 0 };
  page.on("request", (r) => {
    const h = r.headers();
    if (rutaAparte("pasePorPaciente").test(r.url())) n.relecturas += 1;
    if (r.method() === "GET" && h["rsc"] && !h["next-router-prefetch"] && !h["purpose"])
      if (new URL(r.url()).pathname === "/hoy/pase") n.relecturas += 1;
  });
  return n;
}

/** El jefe agrega un pendiente desde su pase. */
async function agregarEnElPase(page: Page, texto: string) {
  await page.locator("body").press("p");
  const dialogo = page.getByRole("dialog", { name: "Agregar pendiente" });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole("textbox", { name: "Pendiente" }).fill(texto);
  // En el pase el tipo siempre se elige.
  await dialogo.getByRole("radio", { name: "Pendiente simple" }).click();
  await dialogo.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(dialogo).toBeHidden({ timeout: 15_000 });
}

test("quien guarda lee la pantalla una sola vez: su propio aviso no la vuelve a leer", async ({
  browser,
}) => {
  const e = await escenario();
  const [, b] = e.pacientes;
  const ctxJ = await contexto(browser, false);
  const ctxR = await contexto(browser, true);
  const jefe = await entrarJefe(ctxJ, e.j);
  const res = await entrarPersona(ctxR, e.j, e.j.residente);
  const idDe = (nombre: string) =>
    psql(
      `select id from public.personal where servicio_id = '${e.j.servicioId}' and nombre_completo = '${nombre}'`,
    );
  const nJefe = contar(jefe);
  const nRes = contar(res);
  const avisosJefe = oirAvisos(jefe);
  const avisosRes = oirAvisos(res);
  /** El aviso de lo que guardó esa persona, de ese paciente, en el tema del servicio. */
  const suyo = (nombre: string) =>
    expect.objectContaining({
      tema: expect.stringMatching(`^(en-vivo|cambios:servicio):${e.j.servicioId}$`),
      por: idDe(nombre),
      estancia: b.estanciaId,
    });
  await abrirPase(jefe, b.estanciaId);
  await abrirPase(res, b.estanciaId);
  // La comparación de la entrada termina antes de empezar a contar.
  await jefe.waitForTimeout(3_000);
  nJefe.relecturas = nRes.relecturas = avisosJefe.length = 0;

  // El jefe guarda: le llega su propio aviso y aun así no relee; el residente, con una lectura.
  await agregarEnElPase(jefe, "Revisar herida con el jefe");
  await expect(tarjetaActual(jefe)).toContainText("Revisar herida con el jefe", EN_VIVO);
  await expect(tarjetaActual(res)).toContainText("Revisar herida con el jefe", EN_VIVO);
  await expect(() => expect(avisosJefe).toContainEqual(suyo(e.j.jefe))).toPass(EN_VIVO);
  await jefe.waitForTimeout(3_000);
  expect(nJefe.relecturas).toBe(0);
  expect(nRes.relecturas).toBeGreaterThan(0);

  // Y al revés.
  nRes.relecturas = avisosRes.length = 0;
  await tocar(renglon(res, "Curación"), true);
  await expect(renglon(res, "Curación")).toHaveCount(0, { timeout: 10_000 });
  await expect(renglon(jefe, "Curación")).toHaveCount(0, EN_VIVO);
  await expect(() => expect(avisosRes).toContainEqual(suyo(e.j.residente))).toPass(EN_VIVO);
  await res.waitForTimeout(3_000);
  expect(nRes.relecturas).toBe(0);
  await ctxJ.close();
  await ctxR.close();
});

test("la misma persona en dos equipos: lo que guarda en uno le aparece en el otro", async ({
  browser,
}) => {
  const e = await escenario();
  const [, b] = e.pacientes;
  const ctx1 = await contexto(browser, false);
  const ctx2 = await contexto(browser, false);
  const uno = await entrarJefe(ctx1, e.j);
  const dos = await entrarJefe(ctx2, e.j);
  await abrirPase(uno, b.estanciaId);
  await abrirPase(dos, b.estanciaId);
  await agregarEnElPase(uno, "Pedir placa de control");
  await expect(tarjetaActual(dos)).toContainText("Pedir placa de control", EN_VIVO);
  // Y de vuelta: el segundo guarda, el primero (recién usado) también se entera.
  await agregarEnElPase(dos, "Avisar a trabajo social");
  await expect(tarjetaActual(uno)).toContainText("Avisar a trabajo social", EN_VIVO);
  expect(await sinRecargar(uno)).toBe(true);
  expect(await sinRecargar(dos)).toBe(true);
  await ctx1.close();
  await ctx2.close();
});

test("dos guardados seguidos con lo de otra persona en medio: llegan en el orden en que se tocaron", async ({
  browser,
}) => {
  const e = await escenario();
  const [, b] = e.pacientes;
  const ctx = await contexto(browser, false);
  const page = await entrarPersona(ctx, e.j, e.j.residente);
  const avisos = oirAvisos(page);
  // Con la dirección completa el pase no la cambia al abrir: el en vivo relee yendo a la misma.
  await page.goto(`/hoy/pase?paciente=${b.estanciaId}&filtro=todos`);
  await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", b.estanciaId);
  await esperarHidratacion(page.locator("[data-visto]:visible"));
  await page.waitForTimeout(3_000); // el canal ya escucha

  // El primer guardado tarda 4 s en llegar a la base.
  let salio = () => {};
  const primero = new Promise<void>((r) => (salio = r));
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (esAccion(r) && r.postData()?.includes(e.curacion)) {
      salio();
      await new Promise((ok) => setTimeout(ok, 4_000));
    }
    await ruta.fallback();
  });
  await tocar(renglon(page, "Curación"), false);
  await primero;
  const otro = await dispositivoDe(e.j.servicioId, e.otro);
  const { error } = await otro.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: b.estanciaId,
    p_tipo: "otro",
    p_descripcion: "Lo de otra persona",
  } as never);
  expect(error).toBeNull();
  await expect.poll(() => avisos.length, EN_VIVO).toBeGreaterThan(0);
  await page.waitForTimeout(1_000); // la ráfaga ya se aplicó
  await tocar(renglon(page, "Hablar con el familiar"), false);
  const enLaBase = () =>
    psql(`select string_agg(id::text, ',' order by cerrado_en) from public.pendientes
           where id in ('${e.curacion}', '${e.familiar}') and cerrado_en is not null`);
  await expect.poll(enLaBase, { timeout: 20_000 }).toContain(",");
  expect(enLaBase()).toBe(`${e.curacion},${e.familiar}`);
  // Y lo de la otra persona llega en cuanto se guarda lo propio.
  await expect(tarjetaActual(page)).toContainText("Lo de otra persona", { timeout: 15_000 });
  await ctx.close();
});

// El teléfono y una ventana baja (con teclado) usan la galería. Antes, al pasar de paciente con un
// botón o una tecla, el pase regresaba un instante al de antes y volvía.
for (const [nombre, ancho, alto, conDedo] of [
  ["teléfono", 390, 844, true],
  ["ventana de 420 de alto", 1280, 420, false],
] as const)
  test(`${nombre}: al pasar de paciente no regresa al de antes, y lo de otra persona llega a su tarjeta`, async ({
    browser,
  }) => {
    const e = await escenario();
    const [a, b, c] = e.pacientes.map((p) => p.estanciaId);
    const ctx = await browser.newContext({
      viewport: { width: ancho, height: alto },
      hasTouch: conDedo,
      isMobile: conDedo,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      serviceWorkers: "block",
    });
    const page = await entrarPersona(ctx, e.j, e.j.residente);
    await abrirPase(page, a);
    // Cada paciente que el pase da por actual, en orden.
    await page.evaluate(() => {
      const w = window as unknown as { __pasos: string[] };
      w.__pasos = [];
      const anotar = () => {
        const id = document
          .querySelector("[data-carril-pase] [data-actual]")
          ?.getAttribute("data-tarjeta-pase");
        if (id && w.__pasos.at(-1) !== id) w.__pasos.push(id);
      };
      anotar();
      new MutationObserver(anotar).observe(document.querySelector("[data-carril-pase]")!, {
        subtree: true,
        attributeFilter: ["data-actual"],
      });
    });
    const pasos = () => page.evaluate(() => (window as unknown as { __pasos: string[] }).__pasos);
    /** El carril ya se acomodó (y se detuvo) en ese paciente. */
    const quieto = (id: string) =>
      expect
        .poll(() =>
          page.locator(`[data-carril-pase] [data-tarjeta-pase="${id}"]`).evaluate(async (t) => {
            const carril = t.closest("[data-carril-pase]")!;
            const x = carril.scrollLeft;
            await new Promise((ok) => setTimeout(ok, 120));
            const caja = carril.getBoundingClientRect();
            const r = t.getBoundingClientRect();
            const lejos = Math.abs(r.left + r.width / 2 - caja.left - caja.width / 2);
            return carril.scrollLeft === x && lejos < 5;
          }),
        )
        .toBe(true);

    if (conDedo) await page.getByRole("button", { name: "Paciente siguiente" }).tap();
    else await page.locator("body").press("ArrowRight");
    await quieto(b);
    await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", b);
    expect(await pasos()).toEqual([a, b]);

    // Dos toques seguidos avanzan dos.
    await page.getByRole("button", { name: "Paciente anterior" }).click();
    await quieto(a);
    await page.getByRole("button", { name: "Paciente siguiente" }).evaluate(async (boton) => {
      (boton as HTMLButtonElement).click();
      await new Promise((ok) => setTimeout(ok, 90));
      (boton as HTMLButtonElement).click();
    });
    await quieto(c);
    expect(await pasos()).toEqual([a, b, a, b, c]);
    await page.getByRole("button", { name: "Paciente anterior" }).click();
    await quieto(b);

    // Con la hoja abierta y texto a medias, lo que cambia otra persona llega a la tarjeta a la vista.
    await page.locator("[data-agregar-pase]:visible").click();
    const hoja = page.getByRole("dialog", { name: "Agregar pendiente" });
    const campo = hoja.getByRole("textbox", { name: "Pendiente" });
    await campo.fill("Texto a medias");
    await campo.press("Home");
    const estado = () =>
      page.evaluate(() => {
        const x = document.activeElement as HTMLInputElement;
        const carril = document.querySelector("[data-carril-pase]")!.scrollLeft;
        return { texto: x.value, cursor: x.selectionStart, carril, y: window.scrollY };
      });
    const antes = await estado();
    expect(antes.texto).toBe("Texto a medias");
    const otro = await dispositivoDe(e.j.servicioId, e.otro);
    for (const texto of ["Avisar al familiar", "Otra cosa"]) {
      const { error } = await otro.schema("app").rpc("fn_crear_pendiente", {
        p_estancia: b,
        p_tipo: "otro",
        p_descripcion: texto,
      } as never);
      expect(error).toBeNull();
      await expect(tarjetaActual(page)).toContainText(texto, EN_VIVO);
    }
    await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", b);
    expect(await estado()).toEqual(antes);
    expect(await sinRecargar(page)).toBe(true);
    await ctx.close();
  });

for (const [nombre, telefono] of [
  ["teléfono", true],
  ["computadora", false],
] as const)
  test(`${nombre}: un doble toque en «Visto» no marca al paciente que apenas entra`, async ({
    browser,
  }) => {
    const e = await escenario();
    const [a, b, c] = e.pacientes.map((p) => p.estanciaId);
    const ctx = await contexto(browser, telefono);
    const page = await entrarPersona(ctx, e.j, e.j.residente);
    await abrirPase(page, a);
    const actual = (id: string) =>
      expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", id);
    const boton = page.locator("[data-visto]:visible");
    // Ya arrancó: quedó una sola vista, la de este tamaño. Antes, un toque no cuenta.
    await expect(page.locator("[data-visto]")).toHaveCount(1);
    const vistos = () =>
      psql(
        `select coalesce(string_agg(estancia_id::text, ',' order by visto_en), '')
           from public.pase_vistos where estancia_id in ('${a}', '${b}', '${c}')`,
      );

    await boton.evaluate(async (x) => {
      (x as HTMLButtonElement).click();
      await new Promise((ok) => requestAnimationFrame(ok));
      (x as HTMLButtonElement).click();
    });
    await actual(b);
    // Ya a la vista, el siguiente toque sí cuenta: pasar rápido no se estorba.
    await page.waitForTimeout(450);
    await actual(b);
    await expect(boton).toHaveText("Visto ›");
    await boton.click();
    await actual(c);
    await expect.poll(vistos).toBe([a, b].join(","));

    if (!telefono) {
      // Dejar apretada la V tampoco recorre la lista.
      await page.waitForTimeout(450);
      await page.locator("body").press("ArrowLeft");
      await page.locator("body").press("ArrowLeft");
      await actual(a);
      await page.waitForTimeout(450);
      await page.keyboard.down("v");
      await page.waitForTimeout(450);
      await page.keyboard.down("v");
      await actual(b);
      await page.keyboard.up("v");
    }
    await expect(page).toHaveURL(new RegExp(`paciente=${telefono ? c : b}`));
    // Pasar rápido mientras se guarda no recarga la página.
    expect(await sinRecargar(page)).toBe(true);
    await ctx.close();
  });

test("teléfono: girarlo o tocar mientras el carril se mueve nunca deja a la vista a uno y como actual a otro", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const e = await escenario();
  const [a, b, c] = e.pacientes.map((p) => p.estanciaId);
  const ctx = await contexto(browser, true);
  const page = await entrarPersona(ctx, e.j, e.j.residente);
  const dedo = await ctx.newCDPSession(page);
  const derecho = page.viewportSize()!;
  const nombre = (id: string | null | undefined) => ["a", "b", "c"][[a, b, c].indexOf(id ?? "")];
  /** Con el carril ya quieto: a quién se ve, y a quién da por actual el pase y su dirección. */
  const quieto = async () => {
    const r = await page.evaluate(async () => {
      const carril = document.querySelector("[data-carril-pase]")!;
      for (let iguales = 0, x = carril.scrollLeft; iguales < 6;) {
        await new Promise((ok) => setTimeout(ok, 120));
        iguales = carril.scrollLeft === x ? iguales + 1 : 0;
        x = carril.scrollLeft;
      }
      const marco = carril.getBoundingClientRect();
      const centro = marco.left + marco.width / 2;
      const seVe = [...carril.querySelectorAll("[data-tarjeta-pase]")].find((t) => {
        const r = t.getBoundingClientRect();
        return r.left < centro && r.right > centro;
      });
      return [
        seVe?.getAttribute("data-tarjeta-pase"),
        carril.querySelector("[data-actual]")?.getAttribute("data-tarjeta-pase"),
        new URL(window.location.href).searchParams.get("paciente"),
      ];
    });
    return r.map(nombre).join("");
  };
  const mal: string[] = [];
  const anotar = (caso: string, r: string) => {
    if (!/^(.)\1\1$/.test(r)) mal.push(`${caso}: ${r}`);
  };

  // Tocar la flecha y girar el teléfono: sigue en el paciente al que iba.
  for (const espera of [0, 30, 80, 0, 30, 80]) {
    await page.setViewportSize(derecho);
    await abrirPase(page, a);
    await page
      .getByRole("button", { name: "Paciente siguiente" })
      .evaluate((x) => (x as HTMLButtonElement).click());
    if (espera) await page.waitForTimeout(espera);
    await page.setViewportSize({ width: derecho.height, height: derecho.width });
    const r = await quieto();
    if (r !== "bbb") mal.push(`giro a los ${espera} ms: ${r}`);
  }

  // Deslizar y tocar enseguida, con el impulso todavía vivo.
  await page.setViewportSize(derecho);
  for (const boton of ["flecha", "visto"])
    for (const espera of [0, 40, 100]) {
      await abrirPase(page, a);
      const lugar = (await (
        boton === "visto"
          ? page.locator("[data-visto]:visible")
          : page.getByRole("button", { name: "Paciente siguiente" })
      ).boundingBox())!;
      const toque = [{ x: lugar.x + lugar.width / 2, y: lugar.y + lugar.height / 2 }];
      const tocar = async (type: "touchStart" | "touchMove" | "touchEnd", puntos = toque) =>
        dedo.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: type === "touchEnd" ? [] : puntos,
        });
      await tocar("touchStart", [{ x: 340, y: 420 }]);
      for (let n = 1; n <= 8; n++) {
        await tocar("touchMove", [{ x: 340 - (250 * n) / 8, y: 420 }]);
        await page.waitForTimeout(16);
      }
      await tocar("touchEnd");
      if (espera) await page.waitForTimeout(espera);
      await tocar("touchStart");
      await tocar("touchEnd");
      const r = await quieto();
      anotar(`deslizar y ${boton} a los ${espera} ms`, r);
    }
  expect(mal).toEqual([]);
  await ctx.close();
});

test("teléfono: si otra persona ingresa a alguien mientras la tarjeta se desliza, no regresa", async ({
  browser,
}) => {
  const e = await escenario();
  const [a, b, c] = e.pacientes.map((p) => p.estanciaId);
  const ctx = await contexto(browser, true);
  const page = await entrarPersona(ctx, e.j, e.j.residente);
  await abrirPase(page, a);
  await page.evaluate(() => {
    const w = window as unknown as { __pasos: string[] };
    w.__pasos = [];
    const carril = document.querySelector("[data-carril-pase]")!;
    const anotar = () => {
      const id = carril.querySelector("[data-actual]")?.getAttribute("data-tarjeta-pase");
      if (id && w.__pasos.at(-1) !== id) w.__pasos.push(id);
    };
    anotar();
    new MutationObserver(anotar).observe(carril, {
      subtree: true,
      childList: true,
      attributeFilter: ["data-actual"],
    });
  });
  // De ida y vuelta sin parar, mientras entran tres pacientes a camas de antes, de en medio y de después.
  const esperado = [a];
  const otro = await dispositivoDe(e.j.servicioId, e.otro);
  const siguiente = page.getByRole("button", { name: "Paciente siguiente" });
  const anterior = page.getByRole("button", { name: "Paciente anterior" });
  // Un toque de ida y uno de vuelta, también de un ingreso al otro: nunca se llega a «Fin», que no tiene tarjeta.
  let toques = 0;
  for (const [n, cama] of ["299", "3015", "305"].entries()) {
    let entro = false;
    const ingreso = e.ingresar(`Lucía Prueba ${"ABC"[n]}`, cama, otro).then((p) => p.estanciaId);
    const vio = ingreso.then(async (id) => {
      await expect(page.locator(`[data-carril-pase] [data-tarjeta-pase="${id}"]`)).toHaveCount(
        1,
        EN_VIVO,
      );
      entro = true;
    });
    for (const tope = toques + 40; !entro && toques < tope; toques++) {
      const antes = await tarjetaActual(page).getAttribute("data-tarjeta-pase");
      await (toques % 2 ? anterior : siguiente).evaluate((x) => (x as HTMLButtonElement).click());
      await expect(tarjetaActual(page)).not.toHaveAttribute("data-tarjeta-pase", antes!);
      esperado.push((await tarjetaActual(page).getAttribute("data-tarjeta-pase"))!);
      await page.waitForTimeout(230);
    }
    await vio;
  }
  await page.waitForTimeout(1_000);
  expect(await page.evaluate(() => (window as unknown as { __pasos: string[] }).__pasos)).toEqual(
    esperado,
  );
  expect([b, c]).toContain(esperado[1]);
  // Tras cada lectura, la dirección sigue siendo la del paciente a la vista.
  expect(new URL(page.url()).searchParams.get("paciente")).toBe(esperado.at(-1));
  expect(await sinRecargar(page)).toBe(true);
  await ctx.close();
});

test("teléfono: el toque que cae justo cuando otra persona ingresa a alguien no se pierde", async ({
  browser,
}) => {
  const e = await escenario();
  const [a, b, c] = e.pacientes.map((p) => p.estanciaId);
  const ctx = await contexto(browser, true);
  const page = await entrarPersona(ctx, e.j, e.j.residente);
  await abrirPase(page, a);
  const otro = await dispositivoDe(e.j.servicioId, e.otro);
  let destino = b;
  // Entra en una cama de antes; el toque va en cuanto su tarjeta está en la página, o un poco después.
  for (const [cama, espera] of [
    ["299", 0],
    ["298", 12],
  ] as const) {
    await page.evaluate((ms) => {
      const carril = document.querySelector("[data-carril-pase]")!;
      const habia = carril.querySelectorAll("[data-tarjeta-pase]").length;
      const tocar = () =>
        document
          .querySelector<HTMLButtonElement>('button[aria-label="Paciente siguiente"]')!
          .click();
      const observador = new MutationObserver(() => {
        if (carril.querySelectorAll("[data-tarjeta-pase]").length === habia) return;
        observador.disconnect();
        if (ms) setTimeout(tocar, ms);
        else tocar();
      });
      observador.observe(carril, { childList: true, subtree: true });
    }, espera);
    const { estanciaId } = await e.ingresar(`Lucía Prueba ${cama}`, cama, otro);
    await expect(
      page.locator(`[data-carril-pase] [data-tarjeta-pase="${estanciaId}"]`),
    ).toHaveCount(1, EN_VIVO);
    await page.waitForTimeout(1_200); // ya se detuvo
    await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", destino);
    destino = c;
  }
  expect(await sinRecargar(page)).toBe(true);
  await ctx.close();
});
