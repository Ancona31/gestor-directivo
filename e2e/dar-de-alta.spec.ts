import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  clienteDePruebas,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// «Dar de alta» al paciente al corriente (0530; Ángel, 4 dic:
// docs/especificacion/origen/dar-de-alta-al-corriente.md). En evolución y sin nada vivo, el botón
// está a la vista en la tarjeta del pase y en la ficha; «¿Para cuándo?» · Hoy → listo para alta;
// otro día → prealta de ese día; se cambia el día o se difiere (vuelve a en evolución); si se
// agrega un pendiente, el botón desaparece y «Ya puede irse» dice que todavía tiene pendientes.
// No depende de la hora del día. Con CAPTURAS_T4=1 deja capturas a 390 y 1280. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_T4 === "1";
const RAIZ = resolve("docs/capturas/t4-dar-de-alta");

interface Escenario {
  j: Jefatura;
  estanciaId: string;
  paciente: string;
}

/** Fractura de C6 estable, sin protocolo, en evolución y sin nada abierto: al corriente. */
async function escenario(nombre: string): Promise<Escenario> {
  const s = Math.random().toString(16).slice(2, 6);
  const paciente = `${nombre} ${s}`;
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: paciente,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1968OR",
    p_diagnostico_cie10: "S12.2",
    p_diagnostico_texto: "Fractura de C6 estable, manejo con collarín",
    p_cama: `C-${s.slice(0, 3)}`,
    p_ingreso_en: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    p_requiere_protocolo: false,
    p_comorbilidades: ["hipertension"],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  // Todo lo del ingreso, hecho.
  psql(`update public.pendientes set estado = 'resuelto', cerrado_en = now(), cierre_decision = 'hecho'
         where estancia_id = '${estanciaId}' and estado = 'abierto'`);
  const e = { j, estanciaId, paciente };
  expect(estado(e)).toBe("en_evolucion");
  expect(
    psql(`select app.al_corriente(e) from public.estancias e where id = '${estanciaId}'`),
  ).toBe("t");
  return e;
}

async function contexto(browser: Browser, telefono = false): Promise<BrowserContext> {
  return browser.newContext({
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 860 },
    hasTouch: telefono,
    isMobile: telefono,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function entrar(ctx: BrowserContext, j: Jefatura, nombre = j.residente): Promise<Page> {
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

async function ficha(page: Page, e: Escenario): Promise<Locator> {
  await page.goto(`/censo?paciente=${e.estanciaId}`);
  const f = page
    .getByRole("complementary", { name: e.paciente })
    .or(page.getByRole("region", { name: e.paciente, exact: true }));
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

const estado = (e: Escenario) =>
  psql(`select estado from public.estancias where id = '${e.estanciaId}'`);
/** Días del alta iniciada vigente contados desde hoy en el calendario de la unidad. */
const diasDelAlta = (e: Escenario) =>
  psql(`select a.fecha - (now() at time zone app.zona_horaria_servicio(a.servicio_id))::date
          from public.altas_iniciadas a
         where a.estancia_id = '${e.estanciaId}' and a.cancelada_en is null and a.terminada_en is null`);

test("390 pase: al corriente → «Dar de alta» → «Hoy» (2 toques): listo para alta; en la ficha se difiere y vuelve", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Alta");
  const ctx = await contexto(browser, true);
  const page = await entrar(ctx, e.j);
  const errores: string[] = [];
  page.on("pageerror", (x) => errores.push(x.message));
  await page.goto(`/hoy/pase?paciente=${e.estanciaId}&filtro=todos`);
  const pase = page.locator("[data-pase-telefono]");
  await expect(pase).toBeVisible({ timeout: 20_000 });
  const boton = pase.locator("[data-dar-de-alta]");
  await esperarHidratacion(boton);
  // En la zona de acciones, junto a «＋ Pendiente» y «Visto», no dentro de «＋ Pendiente».
  await expect(pase.locator("[data-agregar-pase]")).toBeVisible();
  await foto(page, "390-1-pase-al-corriente");
  await boton.tap();
  const hoja = page.getByRole("dialog", { name: "¿Para cuándo?" });
  await expect(hoja).toBeVisible();
  await expect(hoja.locator("[data-para-cuando]")).toHaveText([
    /^Hoy/,
    /^Mañana/,
    /^En 2 días/,
    /^En 3 días/,
    /^Otra fecha/,
  ]);
  await foto(page, "390-2-para-cuando");
  await hoja.locator('[data-para-cuando="0"]').tap();
  await expect(hoja).toBeHidden({ timeout: 20_000 });
  await expect(page.getByText("Alta iniciada")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => estado(e), { timeout: 15_000 }).toBe("listo_para_alta");
  expect(diasDelAlta(e)).toBe("0");
  // Sin pendientes de egreso: solo cambió el estado.
  expect(
    psql(
      `select count(*) from public.pendientes where estancia_id = '${e.estanciaId}' and estado = 'abierto'`,
    ),
  ).toBe("0");
  await expect(boton).toHaveCount(0, { timeout: 15_000 });
  await foto(page, "390-3-alta-iniciada");

  // En la ficha: el alta iniciada, con «Diferir alta» por si se complica (t5: antes «Cancelar alta»).
  const f = await ficha(page, e);
  const tarjeta = f.locator("[data-alta-iniciada]");
  await expect(tarjeta).toContainText("Alta para hoy");
  await expect(f.locator("[data-dar-de-alta]")).toHaveCount(0);
  await foto(page, "390-4-ficha-alta-iniciada");
  const diferir = tarjeta.locator("[data-diferir-alta]");
  await esperarHidratacion(diferir);
  await diferir.tap();
  await page.getByRole("dialog", { name: "¿Está grave?" }).locator('[data-grave="no"]').tap();
  await expect.poll(() => estado(e), { timeout: 15_000 }).toBe("en_evolucion");
  expect(diasDelAlta(e)).toBe("");
  await expect(f.locator("[data-dar-de-alta]")).toBeVisible({ timeout: 15_000 });
  expect(errores).toEqual([]);
  await ctx.close();
});

test("pase a 390×560, 320×568 y 844×390: «Dar de alta» en la zona de acciones, sin encimarse", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Medidas");
  for (const [ancho, alto] of [
    [390, 560],
    [320, 568],
    [844, 390],
  ] as const) {
    const ctx = await browser.newContext({
      viewport: { width: ancho, height: alto },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      serviceWorkers: "block",
      hasTouch: true,
    });
    const page = await entrar(ctx, e.j);
    await page.goto(`/hoy/pase?paciente=${e.estanciaId}&filtro=todos`);
    const boton = page.locator("[data-dar-de-alta]:visible");
    await esperarHidratacion(boton);
    await boton.scrollIntoViewIfNeeded();
    const cajas = await Promise.all(
      ["[data-dar-de-alta]:visible", "[data-agregar-pase]:visible", "[data-visto]:visible"].map(
        async (s) => (await page.locator(s).boundingBox())!,
      ),
    );
    const [a, ...otros] = cajas;
    for (const b of otros) {
      const encima =
        a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      expect(encima, `${ancho}×${alto}: «Dar de alta» se encima`).toBe(false);
    }
    // Completo a lo ancho (no se sale de la pantalla).
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.x + a.width).toBeLessThanOrEqual(ancho + 0.5);
    await foto(page, `${ancho}x${alto}-pase`);
    await ctx.close();
  }
});

/** Una «radiografía» ficticia dibujada en la página (nunca una imagen real), en JPEG. */
async function dibujoFicticio(page: Page, n: number): Promise<Buffer> {
  const b64 = await page.evaluate((n) => {
    const c = document.createElement("canvas");
    c.width = 300;
    c.height = 400;
    const g = c.getContext("2d")!;
    g.fillStyle = "#0a0b0d";
    g.fillRect(0, 0, 300, 400);
    g.fillStyle = "rgba(200,206,214,.85)";
    g.fillRect(120, 0, 45 + n * 5, 190);
    g.fillStyle = "#fff";
    g.font = "bold 24px sans-serif";
    g.fillText(`Ficticia ${n}`, 20, 380);
    return c.toDataURL("image/jpeg", 0.8).split(",")[1];
  }, n);
  return Buffer.from(b64, "base64");
}

/** Sube una Rx al paciente como lo hace la app (reserva, Storage y confirmación con su hash). */
async function subirRx(e: Escenario, quien: string, jpeg: Buffer) {
  const d = await dispositivoDe(e.j.servicioId, quien);
  const { data, error } = await d.schema("app").rpc("fn_reservar_adjunto", {
    p_estancia: e.estanciaId,
    p_mime: "image/jpeg",
    p_bytes: jpeg.length,
    p_tipo: "estudio",
    p_modalidad: "rx",
  } as never);
  if (error) throw new Error(`reserva: ${error.message}`);
  const r = data as unknown as { archivo_id: string; bucket: string; ruta: string };
  const bd = clienteDePruebas();
  const subida = await bd.storage
    .from(r.bucket)
    .upload(r.ruta, jpeg, { contentType: "image/jpeg", upsert: true });
  if (subida.error) throw new Error(`subida: ${subida.error.message}`);
  const confirmar = await bd
    .from("archivos")
    .update({
      subido_en: new Date().toISOString(),
      sha256: `\\x${createHash("sha256").update(jpeg).digest("hex")}`,
    } as never)
    .eq("id", r.archivo_id)
    .select("id");
  if (confirmar.error) throw new Error(`confirmar: ${confirmar.error.message}`);
}

test("pase del teléfono: la zona de acciones y la tarjeta no se remontan al hidratar, al llegar la evidencia, con avisos en vivo ni al cambiar el alto", async ({
  browser,
}) => {
  // o1: el pase del teléfono se pintaba en su lugar al hidratar y en seguida se mudaba al body
  // con un portal; React lo desmontaba y lo volvía a montar entero, y «Dar de alta» (ya hidratado)
  // se desprendía del documento. Aquí se guarda el PRIMER nodo del botón y de la tarjeta que pone
  // el HTML del servidor (el que React hidrata) y se comprueba que el que se ve sigue siendo ese
  // tras hidratar, al llegar la evidencia, con avisos en vivo y al cambiar el alto.
  const e = await escenario("Paciente Prueba Remonte");
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 560 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
    hasTouch: true,
  });
  await ctx.addInitScript(() => {
    const w = window as unknown as { __primeros: Record<string, Element> };
    w.__primeros = {};
    const QUE: Record<string, string> = {
      boton: "[data-pase-telefono] [data-dar-de-alta]",
      tarjeta: "[data-pase-telefono] [data-tarjeta-pase][data-actual]",
    };
    new MutationObserver(() => {
      for (const [k, s] of Object.entries(QUE)) {
        if (w.__primeros[k]) continue;
        const el = document.querySelector(s);
        if (el) w.__primeros[k] = el;
      }
    }).observe(document, { childList: true, subtree: true });
  });
  const page = await entrar(ctx, e.j);
  // El canal en vivo del pase quedó suscrito (la respuesta «ok» de Realtime a su tema): los
  // avisos de abajo se mandan cuando la pantalla ya escucha.
  const suscrito = new Promise<void>((listo) =>
    page.on("websocket", (ws) =>
      ws.on("framereceived", ({ payload }) => {
        const t = String(payload);
        if (t.includes("phx_reply") && t.includes("en-vivo:") && t.includes('"status":"ok"'))
          listo();
      }),
    ),
  );
  await page.goto(`/hoy/pase?paciente=${e.estanciaId}&filtro=todos`);
  const pase = page.locator("[data-pase-telefono]");
  const boton = pase.locator("[data-dar-de-alta]");
  const tarjeta = pase.locator("[data-tarjeta-pase][data-actual]");
  await esperarHidratacion(boton);
  await suscrito;
  const mismos = async (cuando: string) => {
    for (const [nombre, l, clave] of [
      ["«Dar de alta»", boton, "boton"],
      ["la tarjeta", tarjeta, "tarjeta"],
    ] as const)
      expect(
        await l.evaluate(
          (el, k) =>
            el.isConnected &&
            el === (window as unknown as { __primeros: Record<string, Element> }).__primeros[k],
          clave,
        ),
        `${cuando}: ${nombre} es el mismo nodo que pintó el servidor`,
      ).toBe(true);
  };
  await mismos("al hidratar");

  // Llega la evidencia: otra persona sube una Rx (aviso en vivo de `archivos`) y la tira aparece.
  await subirRx(e, e.j.medicos[0], await dibujoFicticio(page, 1));
  await expect(tarjeta.locator("[data-evidencia-mini]")).toHaveCount(1, { timeout: 20_000 });
  await mismos("con la evidencia");
  await subirRx(e, e.j.medicos[0], await dibujoFicticio(page, 2));
  await expect(tarjeta.locator("[data-evidencia-mini]")).toHaveCount(2, { timeout: 20_000 });
  await mismos("con otra foto en vivo");

  // Un aviso en vivo de otra cosa del paciente (su nombre): la pantalla se pone al día sola.
  psql(`update public.pacientes set nombre_completo = nombre_completo || ' Corregido'
         where id = (select paciente_id from public.estancias where id = '${e.estanciaId}')`);
  await expect(tarjeta).toContainText(`${e.paciente} Corregido`, { timeout: 20_000 });
  await mismos("tras el aviso en vivo");

  // Cambia el alto (cupo de renglones) y se acuesta el teléfono (los filtros suben a la barra).
  for (const [ancho, alto] of [
    [390, 844],
    [844, 390],
    [320, 568],
  ] as const) {
    await page.setViewportSize({ width: ancho, height: alto });
    await expect(boton).toBeInViewport();
    await mismos(`a ${ancho}×${alto}`);
  }

  // Lo que el portal cuidaba: aunque algo pida transformar la escena (el menú y las alertas la
  // retraen con `scale`; el empuje de la ficha y las hojas que retraen, con `transform` en línea),
  // el pase sigue a pantalla completa, sin encogerse ni moverse: la escena que lo contiene no se
  // transforma mientras se ve (globals.css). Y una hoja encima no lo toca.
  await page.setViewportSize({ width: 390, height: 560 });
  const geometriaDelPase = () =>
    pase.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const transformados: string[] = [];
      for (let a = el.parentElement; a; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.transform !== "none" || cs.scale !== "none")
          transformados.push(`${a.tagName}.${String(a.className).slice(0, 40)}`);
      }
      return { caja: [r.x, r.y, r.width, r.height].map(Math.round), transformados };
    });
  const quieto = { caja: [0, 0, 390, 560], transformados: [] };
  await page.evaluate(() => document.documentElement.setAttribute("data-menu-abierto", ""));
  expect(await geometriaDelPase(), "con el menú abierto").toEqual(quieto);
  await page.evaluate(() => {
    document.documentElement.removeAttribute("data-menu-abierto");
    document.querySelector<HTMLElement>("[data-escena]")!.style.transform =
      "translate3d(-109px, 10px, 0) scale(0.94)";
  });
  expect(await geometriaDelPase(), "con la escena empujada o retraída").toEqual(quieto);
  await page.evaluate(() => {
    document.querySelector<HTMLElement>("[data-escena]")!.style.transform = "";
  });
  await boton.tap();
  const hoja = page.getByRole("dialog", { name: "¿Para cuándo?" });
  await expect(hoja).toBeVisible();
  expect(await geometriaDelPase(), "con una hoja encima").toEqual(quieto);
  await page.keyboard.press("Escape");
  await expect(hoja).toBeHidden();
  await mismos("tras abrir y cerrar una hoja");
  await ctx.close();
});

test("1280 ficha: «En 2 días» → prealta de ese día; «Cambiar día» a otra fecha; «Deshacer» la cancela", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Prealta");
  const ctx = await contexto(browser);
  // Cualquiera: aquí, un médico de base.
  const page = await entrar(ctx, e.j, e.j.medicos[0]);
  const f = await ficha(page, e);
  const boton = f.locator("[data-dar-de-alta]");
  await esperarHidratacion(boton);
  await foto(page, "1280-1-ficha-al-corriente");
  await boton.click();
  const hoja = page.getByRole("dialog", { name: "¿Para cuándo?" });
  await hoja.locator('[data-para-cuando="2"]').click();
  await expect(hoja).toBeHidden({ timeout: 20_000 });
  await expect.poll(() => estado(e), { timeout: 15_000 }).toBe("prealta");
  expect(diasDelAlta(e)).toBe("2");
  // La prealta vence ese día al empezar la guardia (07:00 de la unidad): entra entre sus altas.
  expect(
    psql(`select to_char(prealta_hasta at time zone app.zona_horaria_servicio(servicio_id), 'HH24:MI')
            from public.estancias where id = '${e.estanciaId}'`),
  ).toBe("07:00");
  const tarjeta = f.locator("[data-alta-iniciada]");
  await expect(tarjeta).toContainText("Alta en 2 días");
  await foto(page, "1280-2-prealta-en-2-dias");

  // Cambiar el día: «Otra fecha», cinco días adelante.
  await tarjeta.locator("[data-cambiar-dia-alta]").click();
  const cambio = page.getByRole("dialog", { name: "¿Para cuándo?" });
  await cambio.locator('[data-para-cuando="otra"]').click();
  const dia = psql(
    `select to_char((now() at time zone app.zona_horaria_servicio(servicio_id))::date + 5, 'YYYY-MM-DD')
       from public.estancias where id = '${e.estanciaId}'`,
  );
  await cambio.locator("[data-fecha-alta]").fill(dia);
  await foto(page, "1280-3-otra-fecha");
  await cambio.locator("[data-guardar-fecha-alta]").click();
  await expect(cambio).toBeHidden({ timeout: 20_000 });
  await expect.poll(() => diasDelAlta(e), { timeout: 15_000 }).toBe("5");
  expect(estado(e)).toBe("prealta");

  // Deshacer el cambio: regresa a «en 2 días».
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(() => diasDelAlta(e), { timeout: 15_000 }).toBe("2");

  // Diferir el alta (no grave): vuelve a en evolución y el botón regresa.
  await tarjeta.locator("[data-diferir-alta]").click();
  await page.getByRole("dialog", { name: "¿Está grave?" }).locator('[data-grave="no"]').click();
  await expect.poll(() => estado(e), { timeout: 15_000 }).toBe("en_evolucion");
  await expect(boton).toBeVisible({ timeout: 15_000 });
  await ctx.close();
});

test("1280: si se agrega un pendiente, el botón desaparece; «Ya puede irse» dice que todavía tiene pendientes", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Pendiente");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j);
  const f = await ficha(page, e);
  const boton = f.locator("[data-dar-de-alta]");
  await esperarHidratacion(boton);
  const agregar = f.getByRole("button", { name: "Agregar pendiente", exact: true });
  await agregar.click();
  const modal = page.getByRole("dialog", { name: "Agregar pendiente" });
  await agregarPendiente(modal, { texto: "Rx de control de cadera", tipo: "imagen" });
  await expect(modal).toBeHidden();
  await expect(boton).toHaveCount(0, { timeout: 15_000 });
  await foto(page, "1280-4-con-pendiente-sin-boton");

  // La base dice lo mismo: no se puede iniciar el alta con algo vivo.
  expect(
    psql(`select app.alta_bloqueos(e)::text from public.estancias e where id = '${e.estanciaId}'`),
  ).toBe('[{"n": 1, "clave": "pendientes"}]');

  // Otro camino al alta: «Actualizar hoy» → «Ya puede irse» avisa y los muestra; no guarda.
  await page.goto(`/censo/${e.estanciaId}/actualizar`);
  const irse = page.getByRole("button", { name: /^Ya puede irse/ });
  await esperarHidratacion(irse);
  await expect(irse).toContainText("Este paciente todavía tiene pendientes");
  await irse.click();
  await expect(page.getByText("Este paciente todavía tiene pendientes").first()).toBeVisible();
  await expect(page.getByText(/Rx de control de cadera/).first()).toBeVisible();
  await foto(page, "1280-5-ya-puede-irse-con-pendientes");
  await page.getByRole("button", { name: /^Ver sus pendientes/ }).click();
  await expect(page).toHaveURL(new RegExp(`/censo\\?paciente=${e.estanciaId}`), {
    timeout: 20_000,
  });
  expect(estado(e)).toBe("en_evolucion");
  await ctx.close();
});
