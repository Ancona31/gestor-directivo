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
 * por cama; «Visto ›» deja el registro y avanza; el renglón completa (residente, jefe y médico de
 * base: p16 y 1000); el jefe y el médico de base asignan desde el detalle del pendiente; «＋ Pendiente» con el diálogo de la ficha; ida y vuelta al censo con la pastilla;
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

/**
 * La página de atrás no se desplaza (regla dura de la propuesta, §2.4). La tarjeta sí puede
 * desplazarse por dentro (p16: pestañas fijas arriba y la sección completa debajo).
 */
async function sinDesplazar(page: Page) {
  const r = await page.evaluate(() => {
    const t = document.querySelector<HTMLElement>("[data-tarjeta-pase][data-actual]");
    return {
      pagina:
        document.scrollingElement!.scrollHeight <= window.innerHeight + 1 ||
        getComputedStyle(document.documentElement).overflowY === "hidden",
      tarjeta: t ? getComputedStyle(t).overflowY === "auto" : false,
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
  // n2: ya no hay «y N más · abrir ficha»: todos los pendientes viven en un recuadro que se desplaza.
  await expect(t).not.toContainText("abrir ficha");
  await expect(t.locator("[data-mas-pendientes]")).toHaveCount(0);
  // (aquí el recuadro llena el alto libre de la tarjeta y le caben todos: no difumina).
  await expect(t.locator("[data-caja-pendientes]")).toBeVisible();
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

  // El renglón: el residente completa (el círculo de la curación: un toque).
  await tocar(page, t.getByRole("button", { name: /^Marcar hecho: Curación/ }), true);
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
  // En el pase el tipo siempre se elige: hasta entonces «Agregar» sigue apagado.
  await expect(dialogo.getByRole("button", { name: "Agregar", exact: true })).toBeDisabled();
  await tocar(page, dialogo.locator('[data-categoria="simple"]'), true);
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

test("390 médico de base: abre en «Mis pacientes», completa, asigna desde el detalle y no ve «Sigue igual»", async ({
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
  // Completa desde el pase como el jefe y el residente (1000): sin «Asignar» en el renglón.
  await expect(t.locator('[data-renglon-accion="asignar"]')).toHaveCount(0);
  await expect(t.locator('[data-renglon-accion="resolver"]').first()).toBeVisible();
  await expect(t.locator("[data-sigue-igual]")).toHaveCount(0);
  await sinDesplazar(page);
  await foto(page, "390-7-medico-de-base");
  // «Asignar» queda en el detalle del pendiente.
  await tocar(page, t.getByRole("button", { name: "Ver detalle: Hablar con el familiar" }), true);
  await tocar(page, page.locator("[data-detalle-pendiente-pase] [data-asignar-detalle]"), true);
  await expect(page.locator("[data-hoja-asignar]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-hoja-asignar]")).toBeHidden();
  // Un toque pasa a todo el piso.
  await tocar(page, pase.locator("label").filter({ hasText: "Todo el piso" }), true);
  await expect(pase.locator("[data-cuenta-pase]")).toContainText("1 de 4");
  await tocar(page, pase.locator("[data-visto]"), true);
  await expect.poll(() => vistosDe(a.estanciaId)).toBe("1");
  await ctx.close();
});

test("1280 jefe: riel y tarjeta grande con el teclado, completa en el pase, asigna desde el detalle, deshacer el visto y la línea del jefe", async ({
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
  // El jefe completa desde el pase (p16): sin «Asignar» en el renglón; «Asignar a…» va en el
  // detalle del pendiente.
  await expect(t.locator('[data-renglon-accion="asignar"]')).toHaveCount(0);
  await expect(t.getByRole("button", { name: /^Imprimir: / })).toHaveCount(3);
  await foto(page, "1280-1-mesa-jefe");
  await t.getByRole("button", { name: "Ver detalle: Hablar con el familiar" }).click();
  const detalle = page.locator("[data-detalle-pendiente-pase]");
  await expect(detalle).toBeVisible();
  await detalle.locator("[data-asignar-detalle]").click();
  await expect(page.locator("[data-hoja-asignar]")).toBeVisible();
  await foto(page, "1280-2-asignar-desde-el-detalle");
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
  // El riel marca la cama vista.
  await expect(
    page.locator(`[data-cama-lista="${b.estanciaId}"] [data-marca-visto="mio"]`),
  ).toBeVisible();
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
  // «Continuar en la X» queda a la vista, fuera de los bloques del tablero.
  await expect(page.locator("[data-continuar-pase]")).toBeVisible();
  await expect(page.locator("[data-seccion] [data-continuar-pase]")).toHaveCount(0);
  // Tablero (16 dic): la celda «Pase» de «Cómo va la guardia», a la vista, con sus cifras.
  await abrirSeccion(page, "guardia");
  const pase = page.locator("[data-pase-guardia]:visible");
  await expect(pase.getByRole("link", { name: "Pase de hoy: 1 de 4 vistos" })).toBeVisible();
  await expect(pase).toContainText("faltan 3");
  await foto(page, "1280-4-linea-del-jefe");

  // Y vuelve a entrar al pase por la barra lateral (sin recargar): empieza de nuevo, limpio.
  await page.locator('a[href="/hoy/pase"]:visible').first().click();
  await expect(page).toHaveURL(/\/hoy\/pase/, { timeout: 20_000 });
  await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", a.estanciaId);
  await expect(
    page.locator(`[data-cama-lista="${b.estanciaId}"] [data-marca-visto="mio"]`),
  ).toBeVisible();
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

// ── t1 · Pantallas bajas: nada se encima ni se corta (iPhone de Ángel, 4 dic) ───────────────
const CAPTURAS_T1 = process.env.CAPTURAS_T1 === "1";
const RAIZ_T1 = resolve("docs/capturas/t1-pase-colisiones");

/** Un paciente cargado como el de la foto: diagnóstico largo, «Le falta» de 4 y 5 pendientes. */
async function escenarioCargado() {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const s = Math.random().toString(16).slice(2, 6);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: `Andrea Prueba Pech ${s}`,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1F1980OR",
    p_diagnostico_cie10: "S52.5",
    p_diagnostico_texto: "Fractura de radio distal derecha conminuta",
    p_lado: "derecho",
    p_cama: "305",
    p_requiere_protocolo: true,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_tratamiento_requerido: "Reducción abierta y fijación con placa volar",
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  for (const [tipo, texto] of [
    ["labs_prequirurgicos", null],
    ["ecg", null],
    ["rx_torax", null],
    ["otro", "Hablar con el familiar sobre el material"],
    ["curacion", null],
  ] as const) {
    const r = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: tipo,
      ...(texto ? { p_descripcion: texto } : {}),
    } as never);
    // Los del protocolo pueden existir ya (los crea el ingreso con protocolo): no se duplican.
    if (r.error && !/ya |duplic|abierto/i.test(r.error.message))
      throw new Error(`pendiente ${tipo}: ${r.error.message}`);
  }
  return { j, estanciaId };
}

interface Caja {
  top: number;
  bottom: number;
  left: number;
  right: number;
}
const seCruzan = (a: Caja, b: Caja) =>
  a.left < b.right - 0.5 &&
  b.left < a.right - 0.5 &&
  a.top < b.bottom - 0.5 &&
  b.top < a.bottom - 0.5;

for (const [ancho, alto] of [
  [390, 560],
  [320, 568],
  [390, 844],
  // Acostado (Ángel, 4 dic: «con el teléfono horizontal se enciman»).
  [844, 390],
  [667, 375],
  [568, 320],
] as const) {
  test(`${ancho}×${alto}: la tarjeta del pase no encima ni corta nada; se desplaza por dentro`, async ({
    browser,
  }) => {
    const { j, estanciaId } = await escenarioCargado();
    const ctx = await browser.newContext({
      viewport: { width: ancho, height: alto },
      hasTouch: true,
      isMobile: true,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      serviceWorkers: "block",
    });
    const page = await entrarPersona(ctx, j, j.residente);
    await page.goto(`/hoy/pase?paciente=${estanciaId}&filtro=todos`);
    const pase = page.locator("[data-pase-telefono]");
    const t = tarjetaActual(page);
    await expect(t).toHaveAttribute("data-tarjeta-pase", estanciaId, { timeout: 20_000 });
    await esperarHidratacion(pase.locator("[data-visto]"));
    await expect(t.locator("[data-franja-titulo]")).toBeVisible();

    const medida = await t.evaluate((art) => {
      const caja = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
      };
      const bloques = [...art.children].filter((x) => x.getBoundingClientRect().height > 0);
      const diagnostico = [...art.querySelectorAll("p")].find((x) =>
        /Fractura de radio/.test(x.textContent ?? ""),
      );
      const falta = art.querySelector<HTMLElement>("[data-franja-titulo]")!;
      const renglones = (el: Element) =>
        el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight);
      return {
        bloques: bloques.map(caja),
        pendientes: caja(art.querySelector("[data-bloque-pendientes]")!),
        pestanas: caja(art.querySelector("[data-pestanas-pase]")!),
        // Ningún bloque quedó más bajo que su contenido (salvo los recortes a propósito).
        encogidos: bloques
          .filter((b) => b.scrollHeight > b.getBoundingClientRect().height + 1)
          .filter((b) => !/line-clamp|truncate/.test(b.className))
          .map((b) => b.outerHTML.slice(0, 80)),
        anchoDesborda: art.scrollWidth > art.clientWidth + 1,
        // La línea del diagnóstico entera: su alto es un número entero de renglones.
        diagnostico: diagnostico ? renglones(diagnostico) : null,
        falta: {
          renglones: renglones(falta),
          texto: falta.textContent ?? "",
          // «… y N más» a la vista, entero, dentro de la franja.
          masVisible: (() => {
            const m = falta.querySelector("[data-franja-mas]");
            if (!m) return false;
            const [a, b] = [m.getBoundingClientRect(), falta.getBoundingClientRect()];
            return a.width > 0 && a.right <= b.right + 0.5 && a.bottom <= b.bottom + 0.5;
          })(),
        },
        // La página de atrás no se desplaza: cabe, o queda bloqueada mientras el pase está encima.
        pagina:
          document.scrollingElement!.scrollHeight <= window.innerHeight + 1 ||
          getComputedStyle(document.documentElement).overflowY === "hidden",
      };
    });
    expect(medida.pagina, "la página no se desplaza").toBe(true);
    expect(medida.anchoDesborda, "nada se sale a lo ancho").toBe(false);
    expect(medida.encogidos, "ningún bloque encogido").toEqual([]);
    expect(seCruzan(medida.pendientes, medida.pestanas), "Pestañas y «Pendientes»").toBe(false);
    for (let i = 1; i < medida.bloques.length; i++)
      expect(medida.bloques[i].top, `bloque ${i} después del ${i - 1}`).toBeGreaterThanOrEqual(
        medida.bloques[i - 1].bottom - 0.5,
      );
    expect(medida.diagnostico, "diagnóstico a la vista").not.toBeNull();
    expect(Math.abs(medida.diagnostico! - Math.round(medida.diagnostico!))).toBeLessThan(0.1);
    // «Le falta» compacto: dos renglones como mucho y «… y N más».
    expect(medida.falta.renglones).toBeLessThanOrEqual(2.1);
    expect(medida.falta.texto).toMatch(/y \d+ más/);
    expect(medida.falta.masVisible, "«… y N más» a la vista").toBe(true);

    // «＋ Pendiente» y «Visto» siempre a la vista abajo; barra, filtros y tira arriba; nada
    // flotante encima de ellos.
    const controles = [
      pase.locator("[data-visto]"),
      pase.locator("[data-agregar-pase]"),
      pase.getByRole("button", { name: "Salir" }),
      pase.getByRole("link", { name: "Censo" }),
      pase.getByRole("button", { name: "Paciente anterior" }),
      pase.getByRole("button", { name: "Paciente siguiente" }),
      pase.getByRole("group", { name: "Ir a un paciente" }).getByRole("button").first(),
      pase.getByRole("radiogroup", { name: "Qué pacientes" }).locator("label").last(),
    ];
    for (const l of controles) {
      const nombre = await l.evaluate((el) => el.outerHTML.slice(0, 60));
      const r = (await l.boundingBox())!;
      expect(r, nombre).not.toBeNull();
      expect(r.y, nombre).toBeGreaterThanOrEqual(0);
      expect(r.x, nombre).toBeGreaterThanOrEqual(0);
      expect(r.y + r.height, nombre).toBeLessThanOrEqual(alto + 0.5);
      expect(r.x + r.width, nombre).toBeLessThanOrEqual(ancho + 0.5);
      // Tocable: el centro es suyo (nada encima) y Playwright lo puede tocar.
      const propio = await l.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return !!x && (x === el || el.contains(x));
      });
      expect(propio, nombre).toBe(true);
      if (await l.isEnabled()) await l.click({ trial: true, timeout: 5_000 });
    }
    // La tarjeta queda entre la tira (el paginador) y los botones de abajo: no tapa ni la tapan.
    const [rt0, rSig, rVisto] = [
      (await t.boundingBox())!,
      (await pase.getByRole("button", { name: "Paciente siguiente" }).boundingBox())!,
      (await pase.locator("[data-visto]").boundingBox())!,
    ];
    expect(rt0.y, "la tarjeta empieza bajo el paginador").toBeGreaterThanOrEqual(
      rSig.y + rSig.height - 0.5,
    );
    expect(rt0.y + rt0.height, "y termina sobre «Visto»").toBeLessThanOrEqual(rVisto.y + 0.5);
    expect(rt0.height, "la tarjeta conserva alto útil").toBeGreaterThanOrEqual(120);

    // Si no cabe, la tarjeta se desplaza por dentro (con la rueda o el dedo): al fondo, el renglón
    // de agregar queda entero dentro de la tarjeta y las pestañas siguen arriba (p16).
    const sobra = await t.evaluate((art) => art.scrollHeight - art.clientHeight);
    if (sobra > 1) {
      await page.mouse.move(rt0.x + rt0.width / 2, rt0.y + rt0.height / 2);
      await page.mouse.wheel(0, 400);
      await expect.poll(() => t.evaluate((art) => art.scrollTop)).toBeGreaterThan(0);
    }
    await t.evaluate((art) => art.scrollTo({ top: art.scrollHeight, behavior: "instant" }));
    for (const l of [t.locator("[data-agregar-en-linea]"), t.locator("[data-pestanas-pase]")]) {
      if ((await l.count()) === 0) continue;
      const [rm, rt] = [(await l.boundingBox())!, (await t.boundingBox())!];
      expect(rm.y).toBeGreaterThanOrEqual(rt.y - 0.5);
      expect(rm.y + rm.height).toBeLessThanOrEqual(rt.y + rt.height + 0.5);
    }
    if (alto >= 800) await sinDesplazar(page);

    if (CAPTURAS_T1) {
      mkdirSync(RAIZ_T1, { recursive: true });
      await t.evaluate((art) => art.scrollTo({ top: 0, behavior: "instant" }));
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${RAIZ_T1}/pase-${ancho}x${alto}.png` });
      if (alto < 800) {
        await t.evaluate((art) => art.scrollTo({ top: art.scrollHeight, behavior: "instant" }));
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${RAIZ_T1}/pase-${ancho}x${alto}-abajo.png` });
      }
    }
    await ctx.close();
  });
}
