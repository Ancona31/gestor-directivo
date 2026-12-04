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
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { abrirSeccion } from "./apoyo/secciones";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * p2 · Pase de visita (docs/estado/reportes/p2-pase-de-visita.md): una tarjeta por paciente, cama
 * por cama; «Visto ›» deja el registro y avanza; el renglón completa (residente) o asigna (médico
 * de base, jefe); «＋ Pendiente» con el diálogo de la ficha; ida y vuelta al censo con la pastilla;
 * «Continuar en la …» en Resumen de piso; computadora con teclado. Navega dentro de la app sin
 * recargar y vuelve a entrar al pase. Datos ficticios; nada depende de la hora.
 * Con CAPTURAS_P2=1 deja capturas en docs/capturas/p2-pase-de-visita/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_P2 === "1";
const RAIZ = resolve("docs/capturas/p2-pase-de-visita");

interface Escenario {
  j: Jefatura;
  base: string;
  /** En orden de cama; el último espera cama. */
  pacientes: { estanciaId: string; nombre: string; cama: string | null }[];
  curacion: string;
}

async function escenario(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const base = j.medicos[0];
  const baseId = await idDe(j.servicioId, base);
  const d = await dispositivoDe(j.servicioId, j.residente);
  const s = Math.random().toString(16).slice(2, 6);
  const ingresar = async (
    nombre: string,
    cama: string | null,
    o: { tratante?: string; protocolo?: boolean } = {},
  ) => {
    const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `${nombre} ${s}`,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1980OR",
      p_diagnostico_cie10: "S82.6",
      p_diagnostico_texto: "Fractura de tobillo, Weber B",
      p_lado: "izquierdo",
      ...(cama ? { p_cama: cama } : {}),
      p_requiere_protocolo: o.protocolo ?? false,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_tratamiento_requerido: "Reducción abierta y fijación con placa",
      ...(o.tratante ? { p_medico_tratante_id: o.tratante } : {}),
    } as never);
    if (error) throw new Error(`ingreso: ${error.message}`);
    return {
      estanciaId: (data as { estancia_id: string }).estancia_id,
      nombre: `${nombre} ${s}`,
      cama,
    };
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
  const a = await ingresar("Manuel Prueba Dzul", "301", { tratante: baseId });
  const b = await ingresar("Rosa Prueba Canul", "302");
  const c = await ingresar("Jorge Prueba Uc", "303");
  const u = await ingresar("Saúl Prueba Ek", null);
  // a: la tarjeta más cargada; en evolución sin actualizar hoy: un renglón y «y 3 más».
  await crear(a.estanciaId, "labs_prequirurgicos");
  await crear(a.estanciaId, "otro", "Hablar con el familiar");
  await crear(a.estanciaId, "ecg");
  await crear(a.estanciaId, "rx_torax");
  // b: un pendiente que se completa con un toque.
  const curacion = await crear(b.estanciaId, "curacion");
  // c: laboratorios con valores fuera de corte (Hb y glucosa en rojo).
  const l = await d.schema("app").rpc("fn_capturar_laboratorios", {
    p_estancia: c.estanciaId,
    p_hb: 9.4,
    p_plaquetas: 236000,
    p_glucosa: 212,
    p_tp_seg: 12.5,
    p_tomado_en: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    p_clave_idempotencia: randomUUID(),
  } as never);
  if (l.error) throw new Error(`labs: ${l.error.message}`);
  return { j, base, pacientes: [a, b, c, u], curacion };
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
    await page.getByLabel("PIN nuevo").fill("3141");
    await page.getByLabel("Escríbelo otra vez").fill("3141");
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

async function tocar(page: Page, l: Locator, telefono: boolean) {
  await esperarHidratacion(l);
  if (telefono) await l.tap();
  else await l.click();
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

const vistosDe = (estancia: string) =>
  psql(
    `select count(*) from public.pase_vistos where estancia_id = '${estancia}' and anulado_en is null`,
  );

const tarjetaActual = (page: Page) => page.locator("[data-tarjeta-pase][data-actual]:visible");

/** Ni la página ni la tarjeta se desplazan (regla dura de la propuesta, §2.4). */
async function sinDesplazar(page: Page) {
  const r = await page.evaluate(() => {
    const t = document.querySelector<HTMLElement>("[data-tarjeta-pase][data-actual]");
    return {
      pagina: document.scrollingElement!.scrollHeight <= window.innerHeight + 1,
      tarjeta: t ? t.scrollHeight <= t.clientHeight + 1 : false,
    };
  });
  expect(r).toEqual({ pagina: true, tarjeta: true });
}

test("390 residente: tarjeta sin desplazar, completa, «Visto ›», censo y de vuelta, continuar", async ({
  browser,
}) => {
  const e = await escenario();
  const [a, b, c] = e.pacientes;
  const ctx = await contexto(browser, true);
  const page = await entrarPersona(ctx, e.j, e.j.residente);
  const errores: string[] = [];
  page.on("pageerror", (x) => errores.push(x.message));

  // Desde Resumen de piso, sin recargar.
  await tocar(page, page.locator("[data-acceso-pase]:visible"), true);
  await expect(page).toHaveURL(/\/hoy\/pase/, { timeout: 20_000 });
  const pase = page.locator("[data-pase-telefono]");
  await expect(pase).toBeVisible();
  let t = tarjetaActual(page);
  await expect(t).toHaveAttribute("data-tarjeta-pase", a.estanciaId);
  await expect(pase.locator("[data-cuenta-pase]")).toContainText("1 de 4");
  await expect(t).toContainText("y 1 más");
  await expect(t.getByRole("button", { name: /^Imprimir: / })).toHaveCount(3);
  await expect(t.locator("[data-sigue-igual]")).toBeVisible();
  await sinDesplazar(page);
  await foto(page, "390-1-tarjeta-residente");

  // «Visto ›»: registro y pasa a la 302.
  await tocar(page, pase.locator("[data-visto]"), true);
  await expect.poll(() => vistosDe(a.estanciaId)).toBe("1");
  t = tarjetaActual(page);
  await expect(t).toHaveAttribute("data-tarjeta-pase", b.estanciaId, { timeout: 10_000 });
  await expect(pase.locator("[data-cuenta-pase]")).toContainText("2 de 4 · faltan 3 de ver");

  // El renglón: el residente completa («Hecho» de la curación: un toque).
  await tocar(page, t.getByRole("button", { name: /^Hecho: Curación/ }), true);
  await expect
    .poll(() => psql(`select estado from public.pendientes where id = '${e.curacion}'`))
    .not.toBe("abierto");
  await expect(t).toContainText("Sin pendientes abiertos");
  expect(
    psql(`select (persona_id = (select id from public.personal where nombre_completo = '${e.j.residente}' and servicio_id = '${e.j.servicioId}'))::text || ' ' || pendientes_abiertos || ' ' || aparato
            from public.pase_vistos where estancia_id = '${a.estanciaId}'`),
  ).toBe("true 4 telefono");

  // Deslizar con el dedo (el carril se acomoda solo en la 303).
  const carril = pase.locator("[data-carril-pase]");
  await carril.evaluate((el) => el.scrollBy({ left: el.clientWidth, behavior: "instant" }));
  await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", c.estanciaId, {
    timeout: 10_000,
  });
  await expect(tarjetaActual(page).locator('[data-lab="hb"][data-fuera]')).toBeVisible();
  await foto(page, "390-2-labs-y-tira");

  // «＋ Pendiente»: el diálogo de la ficha; texto libre (dictado con el teclado del teléfono).
  await tocar(page, pase.locator("[data-agregar-pase]"), true);
  const dialogo = page.getByRole("dialog", { name: "Agregar pendiente" });
  await expect(dialogo).toBeVisible();
  await foto(page, "390-3-agregar-pendiente");
  await dialogo.getByRole("textbox", { name: "Pendiente" }).fill("Interconsulta a Hematología");
  await tocar(page, dialogo.getByRole("button", { name: "Agregar", exact: true }), true);
  await expect(dialogo).toBeHidden({ timeout: 15_000 });
  await expect
    .poll(() =>
      psql(
        `select count(*) from public.pendientes where estancia_id = '${c.estanciaId}' and descripcion = 'Interconsulta a Hematología'`,
      ),
    )
    .toBe("1");

  // Al censo y de vuelta con la pastilla, al mismo paciente.
  await tocar(page, pase.getByRole("link", { name: "Censo" }), true);
  await expect(page).toHaveURL(/\/censo\?paciente=/, { timeout: 20_000 });
  const pastilla = page.locator("[data-pastilla-pase]");
  await expect(pastilla).toContainText("303");
  await foto(page, "390-4-pastilla-volver");
  await tocar(page, pastilla.getByRole("link", { name: "Volver" }), true);
  await expect(page).toHaveURL(/\/hoy\/pase\?paciente=/, { timeout: 20_000 });
  await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", c.estanciaId, {
    timeout: 10_000,
  });

  // Fuera del pase y de vuelta desde Resumen: «Continuar en la 302» (el primero sin ver después
  // del último visto), navegando dentro de la app.
  await tocar(page, page.getByRole("button", { name: "Salir" }), true);
  await expect(page).toHaveURL(/\/hoy$/, { timeout: 20_000 });
  const continuar = page.locator("[data-continuar-pase]:visible");
  await expect(continuar).toContainText("Vas en la 302 · 1 de 4");
  await foto(page, "390-5-continuar-en-resumen");
  await tocar(page, continuar.getByRole("link", { name: "Continuar en la 302" }), true);
  await expect(page).toHaveURL(/\/hoy\/pase\?paciente=/, { timeout: 20_000 });
  await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", b.estanciaId, {
    timeout: 10_000,
  });
  // La primera tarjeta ya dice «Visto hoy»; el punto de la tira, verde.
  await expect(page.locator('[data-punto="visto"]')).toHaveCount(1);

  // Al final: «Faltan … de ver» con sus camas.
  await tocar(page, page.getByRole("button", { name: "Paciente siguiente" }), true);
  await tocar(page, page.getByRole("button", { name: "Paciente siguiente" }), true);
  await tocar(page, page.getByRole("button", { name: "Paciente siguiente" }), true);
  await expect(page.locator("[data-fin-pase]:visible")).toContainText("Faltan 3 de ver");
  await foto(page, "390-6-fin");
  expect(errores).toEqual([]);
  await ctx.close();
});

test("390 médico de base: abre en «Mis pacientes», asigna y no ve «Sigue igual»", async ({
  browser,
}) => {
  const e = await escenario();
  const [a] = e.pacientes;
  const ctx = await contexto(browser, true);
  const page = await entrarPersona(ctx, e.j, e.base);
  await tocar(page, page.locator("[data-acceso-pase]:visible"), true);
  await expect(page).toHaveURL(/\/hoy\/pase/, { timeout: 20_000 });
  const pase = page.locator("[data-pase-telefono]");
  await expect(pase.getByRole("radio", { name: "Mis pacientes" })).toBeChecked();
  const baseId = await idDe(e.j.servicioId, e.base);
  const suyos = psql(
    `select count(*) from public.estancias where medico_tratante_id = '${baseId}' and egreso_en is null`,
  );
  await expect(pase.locator("[data-cuenta-pase]")).toContainText(`1 de ${suyos}`);
  const t = tarjetaActual(page);
  await expect(t).toHaveAttribute("data-tarjeta-pase", a.estanciaId);
  await expect(t.locator('[data-renglon-accion="asignar"]').first()).toHaveText("Asignar");
  await expect(t.locator('[data-renglon-accion="resolver"]')).toHaveCount(0);
  await expect(t.locator("[data-sigue-igual]")).toHaveCount(0);
  await sinDesplazar(page);
  await foto(page, "390-7-medico-de-base");
  await tocar(page, t.locator('[data-renglon-accion="asignar"]').first(), true);
  await expect(page.locator("[data-hoja-asignar]")).toBeVisible();
  await page.keyboard.press("Escape");
  // Un toque pasa a todo el piso.
  await tocar(page, pase.locator("label").filter({ hasText: "Todo el piso" }), true);
  await expect(pase.locator("[data-cuenta-pase]")).toContainText("1 de 4");
  await tocar(page, pase.locator("[data-visto]"), true);
  await expect.poll(() => vistosDe(a.estanciaId)).toBe("1");
  await ctx.close();
});

test("1280 jefe: lista y tarjeta grande con el teclado, asignar, deshacer el visto y la línea del jefe", async ({
  browser,
}) => {
  const e = await escenario();
  const [a, b] = e.pacientes;
  const ctx = await contexto(browser, false);
  const page = await entrarJefe(ctx, e.j);
  const errores: string[] = [];
  page.on("pageerror", (x) => errores.push(x.message));
  // Al Resumen y al pase por la barra lateral, sin recargar.
  const resumen = page.locator('a[href="/hoy"]:visible').first();
  await esperarHidratacion(resumen);
  await resumen.click();
  await expect(page).toHaveURL(/\/hoy$/, { timeout: 20_000 });
  const lateral = page.locator('a[href="/hoy/pase"]:visible').first();
  await esperarHidratacion(lateral);
  await lateral.click();
  await expect(page).toHaveURL(/\/hoy\/pase/, { timeout: 20_000 });
  let t = tarjetaActual(page);
  await expect(t).toHaveAttribute("data-tarjeta-pase", a.estanciaId, { timeout: 20_000 });
  await expect(page.locator("[data-cama-lista]")).toHaveCount(4);
  // El jefe asigna: «Asignar» en cada renglón; Enter abre el primero.
  await expect(t.locator('[data-renglon-accion="asignar"]').first()).toHaveText("Asignar");
  await foto(page, "1280-1-mesa-jefe");
  await page.locator("body").press("Enter");
  await expect(page.locator("[data-hoja-asignar]")).toBeVisible();
  await foto(page, "1280-2-asignar-desde-el-pase");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-hoja-asignar]")).toBeHidden();

  // V: visto y pasa a la 302; ↑ regresa y «Deshacer» lo anula.
  await page.locator("body").press("v");
  await expect.poll(() => vistosDe(a.estanciaId)).toBe("1");
  t = tarjetaActual(page);
  await expect(t).toHaveAttribute("data-tarjeta-pase", b.estanciaId);
  expect(psql(`select aparato from public.pase_vistos where estancia_id = '${a.estanciaId}'`)).toBe(
    "computadora",
  );
  await page.locator("body").press("ArrowUp");
  t = tarjetaActual(page);
  await expect(t).toHaveAttribute("data-tarjeta-pase", a.estanciaId);
  await expect(t.locator("[data-visto-mio]")).toBeVisible();
  await t.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(() => vistosDe(a.estanciaId)).toBe("0");
  await page.locator("body").press("ArrowDown");
  await page.locator("body").press("v");
  await expect.poll(() => vistosDe(b.estanciaId)).toBe("1");
  // La lista marca la cama vista.
  await expect(page.locator(`[data-cama-lista="${b.estanciaId}"]`)).toContainText("visto");
  await foto(page, "1280-3-visto-y-siguiente");

  // P: «＋ Pendiente» con el diálogo de la ficha (residente y prioritario del jefe).
  await page.locator("body").press("p");
  const dialogo = page.getByRole("dialog", { name: "Agregar pendiente" });
  await expect(dialogo.locator("[data-opciones-jefe]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialogo).toBeHidden();

  // Esc sale a Resumen de piso: la línea del jefe en «Cómo va la guardia».
  await page.locator("body").press("Escape");
  await expect(page).toHaveURL(/\/hoy$/, { timeout: 20_000 });
  // «Continuar en la X» queda a la vista, fuera de las secciones plegadas (S1).
  await expect(page.locator("[data-continuar-pase]")).toBeVisible();
  await expect(page.locator("[data-seccion] [data-continuar-pase]")).toHaveCount(0);
  // Plegada, la línea de «Cómo va la guardia» ya dice las mismas cifras que hay adentro.
  await expect(page.locator('[data-seccion="guardia"] [data-linea]')).toHaveAttribute(
    "title",
    /pase 1 de 4 vistos/,
  );
  await abrirSeccion(page, "guardia");
  await expect(page.locator("[data-pase-guardia]:visible")).toContainText(
    "Pase de hoy: 1 de 4 vistos",
  );
  await foto(page, "1280-4-linea-del-jefe");

  // Y vuelve a entrar al pase por la barra lateral (sin recargar): empieza de nuevo, limpio.
  await page.locator('a[href="/hoy/pase"]:visible').first().click();
  await expect(page).toHaveURL(/\/hoy\/pase/, { timeout: 20_000 });
  await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", a.estanciaId);
  await expect(page.locator(`[data-cama-lista="${b.estanciaId}"]`)).toContainText("visto");
  expect(errores).toEqual([]);
  await ctx.close();
});

test("la ficha del censo ofrece el pase desde esa cama", async ({ browser }) => {
  const e = await escenario();
  const [, b] = e.pacientes;
  const ctx = await contexto(browser, false);
  const page = await entrarPersona(ctx, e.j, e.j.residente);
  await page.goto(`/censo?paciente=${b.estanciaId}`);
  const enlace = page.locator("[data-pase-desde-ficha]:visible");
  await esperarHidratacion(enlace);
  await enlace.click();
  await expect(page).toHaveURL(new RegExp(`/hoy/pase\\?paciente=${b.estanciaId}`), {
    timeout: 20_000,
  });
  await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", b.estanciaId);
  // Registro de la ficha: «Visto en pase de visita».
  await page.locator("body").press("v");
  await expect.poll(() => vistosDe(b.estanciaId)).toBe("1");
  await ctx.close();
});
