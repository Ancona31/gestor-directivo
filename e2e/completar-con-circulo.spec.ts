import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { fotoDeHoja, usarRecorte } from "./apoyo/recorte";
import { esperarHidratacion, recibeToques, seAlcanzaALeer } from "./apoyo/reposo";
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

// Completar pendientes, «Opción A con círculo» (maqueta aprobada por Ángel, 26-dic-2026; 1386): el círculo hace lo
// que sigue en un toque, igual para el residente, el jefe y el médico de base; tocar la tarjeta la abre ahí mismo con
// sus fotos y Completar · Foto · Asignar; todo con «Deshacer», que no toca lo de otra persona. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1280, height: 860 };
const CAPTURAS = process.env.CAPTURAS_CIRCULO;

interface Piso {
  j: Jefatura;
  estancia: string;
  ids: Record<string, string>;
}
type Pedido = { tipo: string; texto?: string; datos?: Record<string, unknown>; pedido?: boolean };

const enApp = async (servicioId: string, nombre: string) =>
  (await dispositivoDe(servicioId, nombre)).schema("app");
type Dispositivo = Awaited<ReturnType<typeof enApp>>;
async function ingresar(d: Dispositivo, cama: string) {
  const { data, error } = await d.rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: `Paciente Prueba Círculo ${randomUUID().slice(0, 6)}`,
    p_via_ingreso: "urgencias",
    p_nss: `96${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
    p_agregado: "1M1960OR",
    p_diagnostico_cie10: "S52.5",
    p_diagnostico_texto: "Fractura de prueba",
    p_lado: "izquierdo",
    p_cama: cama,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_requiere_protocolo: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estancia = (data as { estancia_id: string }).estancia_id;
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
         where estancia_id = '${estancia}' and estado = 'abierto'`);
  return estancia;
}
async function pedir(d: Dispositivo, estancia: string, p: Pedido) {
  const r = await d.rpc("fn_crear_pendiente", {
    p_estancia: estancia,
    p_tipo: p.tipo,
    p_descripcion: p.texto ?? null,
    ...(p.datos ? { p_datos: p.datos } : {}),
  } as never);
  if (r.error) throw new Error(`pendiente: ${r.error.message}`);
  const { id } = r.data as { id: string };
  if (p.pedido) {
    const s = await d.rpc("fn_pendiente_solicitar", { p_pendiente: id } as never);
    if (s.error) throw new Error(`solicitar: ${s.error.message}`);
  }
  return id;
}

async function piso(pedidos: Record<string, Pedido>): Promise<Piso> {
  const j = await sembrarJefatura();
  const d = await enApp(j.servicioId, j.residente);
  const estancia = await ingresar(d, "301");
  const ids: Record<string, string> = {};
  for (const [clave, p] of Object.entries(pedidos)) ids[clave] = await pedir(d, estancia, p);
  return { j, estancia, ids };
}
/** El mismo pendiente en `cuantas` camas, en orden: «Por tipo» los pone uno debajo del otro. */
async function pisoPorTipo(cuantas: number, texto: string) {
  const p = await piso({});
  const d = await enApp(p.j.servicioId, p.j.residente);
  const ids: string[] = [];
  for (let i = 0; i < cuantas; i++)
    ids.push(await pedir(d, await ingresar(d, String(310 + i)), { tipo: "otro", texto }));
  return { p, ids };
}

async function contexto(browser: Browser, viewport = TELEFONO, reducido = false) {
  const telefono = viewport.width < 600;
  const ctx = await browser.newContext({
    viewport,
    hasTouch: telefono,
    reducedMotion: reducido ? "reduce" : "no-preference",
    colorScheme: process.env.CAPTURAS_OSCURO ? "dark" : "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  return page;
}

async function aPendientes(page: Page) {
  await page.goto("/pendientes");
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) await enterado.click();
  const todos = page.locator('[data-filtro="todos"]');
  await esperarHidratacion(todos);
  await todos.click();
  await expect(todos).toHaveAttribute("aria-pressed", "true");
  return page;
}

async function comoPersona(
  browser: Browser,
  p: Piso,
  nombre: string,
  viewport = TELEFONO,
  reducido = false,
) {
  const page = await contexto(browser, viewport, reducido);
  await page.goto(`/e/${await crearEnlacePersona(p.j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  return aPendientes(page);
}

async function comoJefe(browser: Browser, p: Piso, viewport = ESCRITORIO) {
  const page = await contexto(browser, viewport);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(p.j.correo);
  await page.getByLabel("Contraseña").fill(p.j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return aPendientes(page);
}

const renglon = (page: Page, texto: string) =>
  page.locator("[data-pedido-hoy]").filter({ hasText: texto });
const porTipo = async (page: Page) => {
  // El control encima su texto al botón: se toca donde está.
  await page.getByRole("radio", { name: "Por tipo" }).check({ force: true });
  await expect(page.locator('[data-lista-por-tipo], [data-tablero="tipo"]')).toBeVisible();
};
const circulo = (r: Locator) => r.locator("[data-circulo]");
const abrir = (r: Locator) => r.locator("[data-abrir-pendiente]").click();
const deshacer = (page: Page) => page.getByRole("button", { name: "Deshacer", exact: true });
/** La cadena del pendiente, de la primera fila a la última: «resuelto,abierto». */
const cadena = (id: string) =>
  psql(`with recursive c as (select id, estado, 1 as n from public.pendientes where id = '${id}'
          union all select x.id, x.estado, c.n + 1 from public.pendientes x join c on x.anterior_id = c.id)
        select string_agg(estado::text, ',' order by n) from c`);
const fotosVivas = () =>
  `select count(*) from public.adjuntos j join public.archivos a on a.id = j.archivo_id
    where a.subido_en is not null and a.anulado_en is null and j.estancia_id = `;
async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}
async function tomar(page: Page, toque: () => Promise<void>) {
  const elegir = page.waitForEvent("filechooser");
  await toque();
  await (
    await elegir
  ).setFiles({ name: "f.jpg", mimeType: "image/jpeg", buffer: await fotoDeHoja(page) });
  await usarRecorte(page);
}

test("residente: el círculo completa con un toque; «Deshacer» lo regresa en una fila nueva", async ({
  browser,
}) => {
  const p = await piso({
    simple: { tipo: "otro", texto: "Avisar al familiar" },
    foto: { tipo: "otro", texto: "Cambiar férula", datos: { escrito: true, exige_foto: true } },
    pedir: { tipo: "ecg" },
    dato: { tipo: "actualizar_labs", pedido: true },
  });
  const page = await comoPersona(browser, p, p.j.residente);
  await captura(page, "1-lista");

  const simple = renglon(page, "Avisar al familiar");
  await expect(circulo(simple)).toHaveAccessibleName("Completar: Avisar al familiar");
  await circulo(simple).click();
  await expect.poll(() => cadena(p.ids.simple)).toBe("resuelto");
  await deshacer(page).click();
  await expect.poll(() => cadena(p.ids.simple)).toBe("resuelto,abierto");
  await expect(renglon(page, "Avisar al familiar")).toHaveAttribute("data-situacion", "pendiente");
  // Lo que se acaba de mover no recibe toques (DE_PASO_MS, 600): nadie toca otro tan pronto a propósito.
  await page.waitForTimeout(600);

  // Pide foto: la cámara en ese toque; al guardarla queda hecho.
  const ferula = renglon(page, "Cambiar férula");
  await expect(ferula).toContainText("Pide foto");
  await tomar(page, () => circulo(ferula).click());
  await expect.poll(() => cadena(p.ids.foto), { timeout: 30_000 }).toBe("resuelto");
  await expect(page.getByRole("status").filter({ hasText: "Hecho con foto" })).toBeVisible();
  await captura(page, "2-hecho-con-foto");
  // Deshecho, la foto sigue ahí: el círculo ya no pide otra.
  await deshacer(page).click();
  await expect.poll(() => cadena(p.ids.foto)).toBe("resuelto,abierto");
  await expect(ferula.locator('[data-cuantas-fotos="1"]')).toBeVisible();
  await expect(ferula).toHaveAttribute("data-situacion", "pendiente");
  // Lo que se acaba de mover no recibe toques: nadie toca otro tan pronto a propósito.
  await page.waitForTimeout(700);
  await circulo(ferula).click();
  await expect.poll(() => cadena(p.ids.foto)).toBe("resuelto,resuelto");

  // Una solicitud: a Imprimir.
  const ecg = renglon(page, "lectrocardiograma");
  await expect(circulo(ecg)).toHaveAccessibleName(/^Imprimir: /);
  await circulo(ecg).click();
  const imprimir = page.getByRole("dialog", { name: /Imprimir solicitud/ });
  await expect(imprimir).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Escape");
  await expect(imprimir).toBeHidden();

  // Un resultado: a Capturar. «Deshacer» quita los números y lo regresa.
  const labs = renglon(page, "Recabar laboratorios");
  await expect(circulo(labs)).toHaveAccessibleName(/^Capturar: /);
  await circulo(labs).click();
  const captar = page.getByRole("dialog", { name: "Capturar laboratorios" });
  await captar.getByRole("radio", { name: "Hoy", exact: true }).click();
  await captar.getByLabel("Hemoglobina").fill("12.5");
  await captar.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect.poll(() => cadena(p.ids.dato)).toBe("resuelto");
  await deshacer(page).click();
  await expect.poll(() => cadena(p.ids.dato)).toBe("resuelto,abierto");
  expect(
    psql(
      `select count(*) from public.laboratorios where estancia_id = '${p.estancia}' and anulado_en is null`,
    ),
  ).toBe("0");
  await page.context().close();
});

test("la tarjeta se abre ahí mismo: sus fotos y Completar · Foto; una a la vez, a 320 px y sin movimiento", async ({
  browser,
}) => {
  const p = await piso({
    simple: { tipo: "otro", texto: "Curación de la herida de la pierna" },
    otro: { tipo: "otro", texto: "Avisar al familiar" },
  });
  const page = await comoPersona(browser, p, p.j.residente, { width: 320, height: 640 }, true);
  const r = renglon(page, "Curación de la herida");
  await abrir(r);
  const abierta = r.locator("[data-abrir-pendiente]");
  await expect(abierta).toHaveAttribute("aria-expanded", "true");
  const panel = r.locator("[data-panel-pendiente]");
  await expect(panel).toHaveId((await abierta.getAttribute("aria-controls"))!);
  await expect(panel.getByRole("button", { name: "Completar: Curación" })).toBeVisible();
  // Asignar es del jefe y del médico de base (0401).
  await expect(panel.locator("[data-asignar]")).toHaveCount(0);

  // «Foto» guarda sin completar, y también se deshace. Ahí estaba «Avisar al familiar».
  await seAlcanzaALeer(page);
  await tomar(page, () => panel.locator("[data-foto]").click());
  await expect(page.getByRole("status").filter({ hasText: "Foto guardada" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(panel.locator('[data-fotos-pendiente="1"]')).toBeVisible({ timeout: 20_000 });
  expect(cadena(p.ids.simple)).toBe("abierto");
  await captura(page, "3-tarjeta-320");
  // A 320 px nada se sale y todo se toca con el dedo.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  for (const b of await r.locator("button:not([data-abrir-pendiente])").all()) {
    const c = (await b.boundingBox())!;
    const nombre = String(await b.getAttribute("aria-label"));
    expect(c.x + c.width, nombre).toBeLessThanOrEqual(320);
    expect(Math.min(c.width, c.height), nombre).toBeGreaterThanOrEqual(44);
  }
  await panel.getByRole("button", { name: /^Ver foto 1/ }).click();
  await expect(page.locator("[data-foto-visor]")).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-foto-visor]")).toHaveCount(0);

  // La tira de la primera foto empujó «Foto» a donde estaba «Avisar al familiar»: por 0.6 s ahí no cuenta
  // (`DE_PASO_MS`).
  await recibeToques(page);
  await tomar(page, () => panel.locator("[data-foto]").click());
  await expect(panel.locator('[data-fotos-pendiente="2"]')).toBeVisible({ timeout: 30_000 });
  await deshacer(page).click();
  await expect(panel.locator('[data-fotos-pendiente="1"]')).toBeVisible({ timeout: 20_000 });
  expect(psql(`${fotosVivas()} '${p.estancia}'`)).toBe("1");

  // Una a la vez; volver a tocarla la cierra.
  await abrir(renglon(page, "Avisar al familiar"));
  await expect(page.locator("[data-panel-pendiente]")).toHaveCount(1);
  await expect(panel).toHaveCount(0);
  // Al plegarse la primera, subió a donde estaba ella.
  // Además, al deshacer la foto se fue su tira y también la recorrió: eso espera 0.6 s.
  await recibeToques(page);
  await abrir(renglon(page, "Avisar al familiar"));
  await expect(page.locator("[data-panel-pendiente]")).toHaveCount(0);
  await page.context().close();
});

test("jefe y médico de base: el círculo completa, no pregunta a quién asignar; Asignar está en la tarjeta y se deshace", async ({
  browser,
}) => {
  const p = await piso({
    uno: { tipo: "otro", texto: "Avisar al familiar" },
    dos: { tipo: "otro", texto: "Retirar sonda" },
    tres: { tipo: "otro", texto: "Hablar con trabajo social" },
  });
  const jefe = await comoJefe(browser, p);
  await circulo(renglon(jefe, "Avisar al familiar")).click();
  await expect(jefe.locator("[data-hoja-asignar]")).toHaveCount(0);
  await expect.poll(() => cadena(p.ids.uno)).toBe("resuelto");

  // Con el teclado: baja, abre con Intro y completa con Espacio.
  await jefe.keyboard.press("ArrowDown");
  const activo = jefe.locator("[data-pedido-hoy][data-activo]");
  await expect(activo).toHaveCount(1);
  await jefe.keyboard.press("Enter");
  await expect(activo.locator("[data-panel-pendiente]")).toBeVisible();
  await captura(jefe, "4-jefe-escritorio");
  // A 1280 px la columna es angosta: «Asignar» no toca la orilla de la tarjeta.
  const orilla = await activo.evaluate(
    (li) =>
      li.getBoundingClientRect().right -
      li.querySelector("[data-asignar]")!.getBoundingClientRect().right,
  );
  expect(orilla).toBeGreaterThanOrEqual(8);
  const id = (await activo.getAttribute("data-vigente"))!;
  await jefe.keyboard.press("Space");
  await expect.poll(() => cadena(id)).toBe("resuelto");
  await jefe.context().close();

  const base = await comoPersona(browser, p, p.j.medicos[0]);
  const queda = id === p.ids.dos ? "tres" : "dos";
  const r = renglon(base, queda === "dos" ? "Retirar sonda" : "Hablar con trabajo social");
  await abrir(r);
  await captura(base, "5-base-tarjeta");
  await r.locator("[data-asignar]").click();
  const hoja = base.getByRole("dialog").filter({ has: base.locator("[data-hoja-asignar]") });
  // Elegir a quién ya lo asigna.
  await hoja.getByRole("button", { name: /R2/ }).first().click();
  const asignados = () =>
    psql(`select count(*) from public.pendiente_asignaciones
           where pendiente_id = '${p.ids[queda]}' and retirada_en is null`);
  await expect.poll(asignados).toBe("1");
  await deshacer(base).click();
  await expect.poll(asignados).toBe("0");
  await circulo(r).click();
  await expect.poll(() => cadena(p.ids[queda])).toBe("resuelto");
  await base.context().close();
});

test("dos equipos completan lo mismo a la vez: queda una vez y al otro se le dice quién", async ({
  browser,
}) => {
  const p = await piso({ uno: { tipo: "otro", texto: "Avisar al familiar" } });
  const [a, b] = [
    await comoPersona(browser, p, p.j.residente),
    await comoPersona(browser, p, p.j.medicos[0]),
  ];
  await Promise.all([a, b].map((x) => circulo(renglon(x, "Avisar al familiar")).click()));
  await expect.poll(() => cadena(p.ids.uno)).toBe("resuelto");
  const avisos = () =>
    Promise.all(
      [a, b].map((x) =>
        x
          .getByRole("status")
          .filter({ hasText: /Ya lo cerró/ })
          .isVisible(),
      ),
    );
  await expect.poll(async () => (await avisos()).filter(Boolean).length).toBe(1);
  // Solo quien lo completó tiene «Deshacer».
  const quien = (await avisos())[0] ? b : a;
  const otro = quien === a ? b : a;
  await expect(deshacer(otro)).toHaveCount(0);
  await deshacer(quien).click();
  await expect.poll(() => cadena(p.ids.uno)).toBe("resuelto,abierto");
  // El otro lo ve abierto de nuevo, sin recargar.
  await expect(renglon(otro, "Avisar al familiar")).toHaveAttribute("data-situacion", "pendiente", {
    timeout: 25_000,
  });
  await a.context().close();
  await b.context().close();
});

test("con la lista vieja: «Deshacer» deja lo que puso la otra persona, y no se ofrece si ya lo había completado", async ({
  browser,
}) => {
  const p = await piso({
    uno: { tipo: "otro", texto: "Avisar al familiar" },
    dos: { tipo: "otro", texto: "Retirar sonda" },
    tres: { tipo: "otro", texto: "Hablar con trabajo social" },
  });
  const persona = (nombre: string) =>
    psql(`select id from public.personal where servicio_id = '${p.j.servicioId}'
           and nombre_completo = '${nombre.replace(/'/g, "''")}'`);
  const residente = persona(p.j.residente);
  const loTiene = (id: string) =>
    psql(`with recursive c as (select id, 1 as n from public.pendientes where id = '${id}'
            union all select x.id, c.n + 1 from public.pendientes x join c on x.anterior_id = c.id)
          select coalesce((select a.asignada_a::text from public.pendiente_asignaciones a
             where a.retirada_en is null and a.pendiente_id = (select id from c order by n desc limit 1)), 'nadie')`);

  const b = await enApp(p.j.servicioId, p.j.medicos[1]);
  const haceB = async (nombre: string, args: object) => {
    const { error } = await b.rpc(nombre as never, args as never);
    if (error) throw new Error(`${nombre}: ${error.message}`);
  };
  /** A con su lista como estaba al abrirla: ni en vivo ni lecturas nuevas. */
  const listaDeA = async () => {
    const a = await contexto(browser);
    await a.routeWebSocket(/realtime/, () => {});
    await a.goto(`/e/${await crearEnlacePersona(p.j.servicioId, p.j.medicos[0])}`);
    await expect(a).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
    await aPendientes(a);
    await a.route(
      (u) => u.searchParams.has("_rsc"),
      () => {},
    );
    return a;
  };

  // B lo asigna después de que A abrió la lista: A completa y deshace, y sigue asignado.
  let a = await listaDeA();
  await haceB("fn_asignar_pendiente", { p_pendiente: p.ids.uno, p_para: residente });
  await expect(renglon(a, "Avisar al familiar")).not.toContainText("Asignado a");
  await circulo(renglon(a, "Avisar al familiar")).click();
  await expect.poll(() => cadena(p.ids.uno)).toBe("resuelto");
  await deshacer(a).click();
  await expect.poll(() => cadena(p.ids.uno)).toBe("resuelto,abierto");
  expect(loTiene(p.ids.uno)).toBe(residente);
  await a.context().close();

  // B ya lo había completado: se dice quién y no hay «Deshacer».
  a = await listaDeA();
  await haceB("fn_resolver_pendiente", { p_pendiente: p.ids.dos });
  await expect(renglon(a, "Retirar sonda")).toHaveAttribute("data-situacion", "pendiente");
  await circulo(renglon(a, "Retirar sonda")).click();
  await expect(a.getByRole("status").filter({ hasText: /Ya lo cerró/ })).toBeVisible();
  await expect(deshacer(a)).toHaveCount(0);
  expect(cadena(p.ids.dos)).toBe("resuelto");
  await a.context().close();

  // B ya lo había asignado a la misma persona: tampoco hay nada que deshacer.
  a = await listaDeA();
  await haceB("fn_asignar_pendiente", { p_pendiente: p.ids.tres, p_para: residente });
  const r = renglon(a, "Hablar con trabajo social");
  await abrir(r);
  await r.locator("[data-asignar]").click();
  const hoja = a.getByRole("dialog").filter({ has: a.locator("[data-hoja-asignar]") });
  // Elegir a quién ya lo asigna.
  await hoja.getByRole("button", { name: /R2/ }).first().click();
  await expect(a.getByRole("status").filter({ hasText: "Ya lo tenía" })).toBeVisible();
  await expect(deshacer(a)).toHaveCount(0);
  expect(loTiene(p.ids.tres)).toBe(residente);
  await a.context().close();
});

// ── Un segundo toque en el mismo punto nunca completa al siguiente (26-dic, revisión) ──────────────────────────
const ESPERAS = [150, 300, 400, 700, 1000];
for (const { donde, viewport } of [
  { donde: "teléfono", viewport: TELEFONO },
  { donde: "escritorio", viewport: ESCRITORIO },
])
  for (const reducido of [false, true])
    test(`${donde}${reducido ? ", con movimiento reducido" : ""}: el segundo toque en el mismo punto no completa al paciente siguiente`, async ({
      browser,
    }) => {
      const { p, ids } = await pisoPorTipo(ESPERAS.length + 2, "Avisar al familiar");
      const page = await comoPersona(browser, p, p.j.residente, viewport, reducido);
      await porTipo(page);
      const filas = renglon(page, "Avisar al familiar");
      const tocar = (x: number, y: number) =>
        viewport === TELEFONO ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
      const hechos = () => ids.filter((id) => cadena(id) === "resuelto").length;
      for (const [i, ms] of ESPERAS.entries()) {
        // Asentada: solo quedan los que faltan, y ya reciben toques (0.6 s: en ese punto estaba otro).
        await expect(filas).toHaveCount(ids.length - i);
        await page.waitForTimeout(700);
        await circulo(filas.first()).scrollIntoViewIfNeeded();
        const c = (await circulo(filas.first()).boundingBox())!;
        const [x, y] = [c.x + c.width / 2, c.y + c.height / 2];
        await tocar(x, y);
        await page.waitForTimeout(ms);
        await tocar(x, y);
        await page.waitForTimeout(400);
        await expect.poll(hechos, { message: `a ${ms} ms` }).toBe(i + 1);
        expect(cadena(ids[i]), `a ${ms} ms`).toBe("resuelto");
      }
      // Ni justo cuando la lista se asienta.
      await expect(filas).toHaveCount(ids.length - ESPERAS.length);
      await page.waitForTimeout(700);
      const c = (await circulo(filas.first()).boundingBox())!;
      const [x, y] = [c.x + c.width / 2, c.y + c.height / 2];
      const antes = await filas.count();
      await tocar(x, y);
      await page.waitForFunction(
        (n) => document.querySelectorAll("[data-pedido-hoy]").length < n,
        antes,
        { polling: "raf" },
      );
      await tocar(x, y);
      await page.waitForTimeout(600);
      expect(hechos()).toBe(ESPERAS.length + 1);
      await page.context().close();
    });

// En el pase, el siguiente es otro pendiente del mismo paciente (26-dic).
async function aSuPase(page: Page) {
  await page.goto("/hoy/pase");
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) await enterado.click();
  const filas = page.locator("[data-tarjeta-pase][data-actual]:visible [data-renglon-pase]");
  await esperarHidratacion(circulo(filas.first()));
  return filas;
}
for (const { donde, viewport } of [
  { donde: "teléfono", viewport: TELEFONO },
  { donde: "escritorio", viewport: ESCRITORIO },
])
  for (const reducido of [false, true])
    test(`pase, ${donde}${reducido ? ", con movimiento reducido" : ""}: el segundo toque en el mismo punto no completa otro del mismo paciente`, async ({
      browser,
    }) => {
      const p = await piso({});
      const d = await enApp(p.j.servicioId, p.j.residente);
      const ids: string[] = [];
      for (let i = 0; i < 6; i++)
        ids.push(await pedir(d, p.estancia, { tipo: "otro", texto: `Avisar al familiar ${i}` }));
      // Lo más reciente va primero.
      ids.reverse();
      const page = await comoPersona(browser, p, p.j.residente, viewport, reducido);
      const filas = await aSuPase(page);
      const tocar = (x: number, y: number) =>
        viewport === TELEFONO ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
      const centro = async () => {
        const c = (await circulo(filas.first()).boundingBox())!;
        return [c.x + c.width / 2, c.y + c.height / 2] as const;
      };
      const alturas = () =>
        filas.evaluateAll((rs) => rs.map((r) => Math.round(r.getBoundingClientRect().top)).join());
      const estados = () => ids.map(cadena).join();
      for (const [i, ms] of [150, 300, 700].entries()) {
        await expect(filas).toHaveCount(ids.length - i);
        await page.waitForTimeout(700);
        const antes = await alturas();
        const [x, y] = await centro();
        await tocar(x, y);
        await page.waitForTimeout(ms);
        await tocar(x, y);
        // Se ve hecho donde estaba, y nada se movió. Va antes de ir a la base: el renglón se queda 1.6 s.
        expect(await alturas(), `a ${ms} ms`).toBe(antes);
        await expect(filas.first()).toHaveAttribute("data-quieto", "");
        await expect.poll(() => cadena(ids[i])).toBe("resuelto");
        expect(
          estados()
            .split(",")
            .filter((e) => e === "resuelto").length,
        ).toBe(i + 1);
      }
      // Ni justo cuando la lista se asienta.
      await expect(filas).toHaveCount(3);
      await page.waitForTimeout(700);
      const [x, y] = await centro();
      await tocar(x, y);
      await page.waitForFunction(
        () =>
          [
            ...document.querySelectorAll("[data-tarjeta-pase][data-actual] [data-renglon-pase]"),
          ].filter((r) => r.getClientRects().length).length < 3,
        undefined,
        { polling: "raf" },
      );
      await tocar(x, y);
      await page.waitForTimeout(600);
      expect(estados()).toBe("resuelto,resuelto,resuelto,resuelto,abierto,abierto");
      // Dos seguidos en puntos distintos sí; «Deshacer» regresa el último a su lugar.
      await tocar(...(await centro()));
      const c = (await circulo(filas.nth(1)).boundingBox())!;
      await tocar(c.x + c.width / 2, c.y + c.height / 2);
      await expect.poll(() => cadena(ids[5])).toBe("resuelto");
      expect(cadena(ids[4])).toBe("resuelto");
      await expect(page.getByText("Sin pendientes abiertos").locator("visible=true")).toBeVisible();
      await deshacer(page).last().click();
      await expect.poll(() => cadena(ids[5])).toBe("resuelto,abierto");
      await expect(filas).toHaveCount(1);
      await expect(filas.first()).not.toHaveAttribute("data-quieto", "");
      await expect(filas.first()).toContainText("Avisar al familiar 0");
      await page.context().close();
    });

test("pase: lo que otra persona cierra también espera en su lugar, sin decir «Hecho»", async ({
  browser,
}) => {
  const p = await piso({
    uno: { tipo: "otro", texto: "Avisar al familiar" },
    dos: { tipo: "otro", texto: "Hablar con trabajo social" },
  });
  const page = await comoPersona(browser, p, p.j.residente);
  const filas = await aSuPase(page);
  await expect(filas).toHaveCount(2);
  const d = await enApp(p.j.servicioId, p.j.medicos[0]);
  const r = await d.rpc("fn_resolver_pendiente", { p_pendiente: p.ids.dos } as never);
  expect(r.error).toBeNull();
  // Lo de otra persona llega al completar algo propio.
  await circulo(filas.nth(1)).tap();
  const suyo = filas.filter({ hasText: "Hablar con trabajo social" });
  await expect(suyo).toHaveAttribute("data-quieto", "");
  await expect(suyo).toContainText("Ya no está abierto");
  await expect(filas).toHaveCount(0);
  await page.context().close();
});

test("desde la tarjeta abierta: un segundo toque en «Completar» tampoco completa otro", async ({
  browser,
}) => {
  const { p, ids } = await pisoPorTipo(4, "Avisar al familiar");
  const page = await comoPersona(browser, p, p.j.residente);
  await porTipo(page);
  await abrir(renglon(page, "Avisar al familiar").first());
  const boton = page.locator('[data-panel-pendiente] [data-paso="completar"]');
  await expect(boton).toBeVisible();
  await page.waitForTimeout(500);
  const c = (await boton.boundingBox())!;
  for (const ms of [0, 150, 250, 300, 300]) {
    await page.waitForTimeout(ms);
    await page.touchscreen.tap(c.x + c.width / 2, c.y + c.height / 2);
  }
  await expect.poll(() => cadena(ids[0])).toBe("resuelto");
  await expect(renglon(page, "Avisar al familiar")).toHaveCount(3);
  expect(ids.map(cadena).join()).toBe("resuelto,abierto,abierto,abierto");
  await page.context().close();
});

test("varios seguidos en puntos distintos: ninguno se frena, y cada uno trae su «Deshacer»", async ({
  browser,
}) => {
  const { p, ids } = await pisoPorTipo(5, "Avisar al familiar");
  const page = await comoPersona(browser, p, p.j.residente);
  await porTipo(page);
  const filas = renglon(page, "Avisar al familiar");
  await expect(filas).toHaveCount(5);
  const puntos = await Promise.all([0, 1, 2, 3].map((i) => circulo(filas.nth(i)).boundingBox()));
  // Dónde están los renglones en cada cuadro que se pinta, sin repetir: a la base se le pregunta desde afuera y, con
  // la máquina cargada, la lista ya se asentó cuando contesta.
  await page.evaluate(() => {
    const vistas: string[] = [];
    const mirar = () => {
      const renglones = [...document.querySelectorAll("[data-pedido-hoy]")];
      const alturas = renglones.map((r) => Math.round(r.getBoundingClientRect().top)).join();
      if (alturas !== vistas.at(-1)) vistas.push(alturas);
      requestAnimationFrame(mirar);
    };
    mirar();
    Object.assign(window, { vistas });
  });
  // Lo que ya está en la página se apunta hasta el siguiente cuadro: se pregunta después de que pasó.
  const vistas = () =>
    page.evaluate(async () => {
      for (let n = 0; n < 2; n++) await new Promise((r) => requestAnimationFrame(r));
      return (window as unknown as { vistas: string[] }).vistas.slice();
    });
  const [antes] = await vistas();
  expect(antes.split(",")).toHaveLength(5);
  const inicio = Date.now();
  for (const c of puntos) {
    await page.touchscreen.tap(c!.x + c!.width / 2, c!.y + c!.height / 2);
    await page.waitForTimeout(120);
  }
  expect(Date.now() - inicio).toBeLessThan(1_500);
  await expect
    .poll(() => ids.map(cadena).join())
    .toBe("resuelto,resuelto,resuelto,resuelto,abierto");
  // La lista se asienta de una vez. Hasta ese momento nada se movió, tampoco al llegar lo que contestó la base.
  await expect(filas).toHaveCount(1);
  expect(await vistas()).toEqual([antes, antes.split(",")[0]]);
  // En «4 hechos», cada uno el suyo. La lista se acaba de asentar (0.6 s): en ese punto estaba otro.
  await page.waitForTimeout(350);
  await page.locator("[data-plegados]").click();
  await seAlcanzaALeer(page);
  const suyos = page.locator("[data-cerrados] [data-deshacer-hecho]");
  await expect(suyos).toHaveCount(4);
  await captura(page, "6-varios-hechos");
  const segundo = page.locator(`[data-vigente="${ids[1]}"]`);
  await segundo.locator("[data-deshacer-hecho]").click();
  await expect.poll(() => cadena(ids[1])).toBe("resuelto,abierto");
  await expect(suyos).toHaveCount(3);
  // Lo que se acaba de mover no recibe toques: nadie toca otro tan pronto a propósito.
  await page.waitForTimeout(700);
  const primero = page.locator(`[data-vigente="${ids[0]}"]`);
  await primero.locator("[data-deshacer-hecho]").click();
  await expect.poll(() => cadena(ids[0])).toBe("resuelto,abierto");
  expect([ids[2], ids[3]].map(cadena)).toEqual(["resuelto", "resuelto"]);
  await expect(suyos).toHaveCount(2);
  await page.context().close();

  // Otra persona los ve hechos, sin «Deshacer».
  const otra = await comoPersona(browser, p, p.j.medicos[0]);
  await porTipo(otra);
  await otra.locator("[data-plegados]").click();
  await expect(otra.locator("[data-cerrados] [data-pedido-hoy]")).toHaveCount(2);
  await expect(otra.locator("[data-deshacer-hecho]")).toHaveCount(0);
  await otra.context().close();
});

test("«Deshacer» de la lista en una captura quita sus números; si otra persona la terminó, se dice quién", async ({
  browser,
}) => {
  const p = await piso({ labs: { tipo: "actualizar_labs", pedido: true } });
  const d = await dispositivoDe(p.j.servicioId, p.j.residente);
  const captura2 = async (dispositivo: typeof d, pendiente: string, fijos: object) => {
    const { error } = await dispositivo.schema("app").rpc("fn_capturar_bateria", {
      p_estancia: p.estancia,
      p_tomado_en: new Date().toISOString(),
      p_clave_idempotencia: randomUUID(),
      p_fijos: fijos,
      p_pendiente: pendiente,
    } as never);
    if (error) throw new Error(error.message);
  };
  await captura2(d, p.ids.labs, { hb: 12 });
  const deHoy = await pedir(d.schema("app"), p.estancia, {
    tipo: "lab_especial",
    texto: "Hb y TSH",
    datos: { escrito: true, estudios: ["hb", "tsh"] },
    pedido: true,
  });
  const vivos = () =>
    psql(
      `select count(*) from public.laboratorios where estancia_id = '${p.estancia}' and anulado_en is null`,
    );
  const page = await comoPersona(browser, p, p.j.residente);
  await page.locator("[data-plegados]").click();
  await page.locator("[data-deshacer-hecho]").click();
  await expect.poll(() => cadena(p.ids.labs)).toBe("resuelto,abierto");
  expect(vivos()).toBe("0");
  await expect(renglon(page, "Hb y TSH")).toHaveAttribute("data-situacion", "pendiente");
  // Lo que se acaba de mover no recibe toques: nadie toca otro tan pronto a propósito.
  await page.waitForTimeout(700);

  // Ana captura la Hb en pantalla; Beto termina con la TSH: el «Deshacer» de Ana lo dice.
  await circulo(renglon(page, "Hb y TSH")).click();
  const captar = page.getByRole("dialog", { name: "Capturar laboratorios" });
  await captar.getByRole("radio", { name: "Hoy", exact: true }).click();
  await captar.getByLabel("Hemoglobina").fill("12.5");
  await captar.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(deshacer(page)).toBeVisible();
  await captura2(await dispositivoDe(p.j.servicioId, p.j.medicos[0]), deHoy, { tsh: 2 });
  await deshacer(page).click();
  await expect(page.getByRole("status").filter({ hasText: /ya terminó «Hb y TSH»/ })).toBeVisible();
  expect(cadena(deHoy)).toBe("resuelto");
  expect(vivos()).toBe("2");
  await page.context().close();
});

test("si otra persona ya anuló los números, «Deshacer» no dice «Se deshizo»: dice quién y nada cambia", async ({
  browser,
}) => {
  const p = await piso({ labs: { tipo: "actualizar_labs", pedido: true } });
  const page = await comoPersona(browser, p, p.j.residente);
  await circulo(page.locator(`[data-vigente="${p.ids.labs}"]`)).click();
  const captar = page.getByRole("dialog", { name: "Capturar laboratorios" });
  await captar.getByRole("radio", { name: "Hoy", exact: true }).click();
  await captar.getByLabel("Hemoglobina").fill("12.5");
  await captar.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(deshacer(page)).toBeVisible();
  const otra = await dispositivoDe(p.j.servicioId, p.j.medicos[0]);
  const { error } = await otra.schema("app").rpc("fn_anular_laboratorio", {
    p_laboratorio: psql(`select id from public.laboratorios where estancia_id = '${p.estancia}'`),
    p_motivo: "De prueba",
  } as never);
  expect(error).toBeNull();
  await deshacer(page).click();
  await expect(page.getByRole("status").filter({ hasText: /ya anuló esos números/ })).toBeVisible();
  await expect(page.getByText("Se deshizo", { exact: true })).toHaveCount(0);
  expect(cadena(p.ids.labs)).toBe("resuelto");
  await page.context().close();
});

test("recabar la firma: el círculo la completa directo, con «Agregar comentario» en el aviso", async ({
  browser,
}) => {
  const p = await piso({
    firma: { tipo: "consentimiento", pedido: true },
  });
  const page = await comoPersona(browser, p, p.j.residente);
  const firma = renglon(page, "Recabar firma del consentimiento");
  await expect(circulo(firma)).toHaveAccessibleName(/^Completar: /);
  await circulo(firma).click();
  await expect.poll(() => cadena(p.ids.firma)).toBe("resuelto");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await deshacer(page).click();
  await expect.poll(() => cadena(p.ids.firma)).toBe("resuelto,abierto");
  // Deshecho, sigue por recabar: no pide imprimir otra vez.
  await expect(firma).toHaveCount(1);
  await expect(firma).toHaveAttribute("data-situacion", "pendiente");
  // Lo que se acaba de mover no recibe toques: nadie toca otro tan pronto a propósito.
  await page.waitForTimeout(700);
  // La nota, opcional, en la tarjeta abierta.
  await abrir(firma);
  await firma.locator('[data-evidencia="recabar"]').click();
  await expect(page.locator("[data-hoja-cierre]")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(cadena(p.ids.firma)).toBe("resuelto,abierto");
  // Completada otra vez, el aviso deja comentar: empieza vacío y se agrega a lo ya hecho.
  await circulo(page.locator("[data-pedido-hoy]").filter({ hasText: "Recabar firma" })).click();
  await expect.poll(() => cadena(p.ids.firma)).toBe("resuelto,resuelto");
  await page.getByRole("button", { name: /^Agregar comentario: Recabar firma/ }).click();
  const hoja = page.getByRole("dialog", { name: "Agregar comentario" });
  await expect(hoja.getByLabel("Comentario")).toHaveValue("");
  await hoja.getByLabel("Comentario").fill("Firmó su hija");
  await hoja.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(hoja).toBeHidden();
  // Lo hecho queda plegado en «1 hecho».
  await page.locator("[data-plegados]").click();
  await expect(renglon(page, "consentimiento").first()).toContainText("Firmó su hija");
  await page.context().close();
});

test("teclado en el teléfono: al completar, el foco pasa al que sigue; también si otra persona cierra la tarjeta abierta", async ({
  browser,
}) => {
  const p = await piso({
    uno: { tipo: "otro", texto: "Avisar al familiar" },
    dos: { tipo: "otro", texto: "Retirar sonda" },
    tres: { tipo: "otro", texto: "Hablar con trabajo social" },
  });
  const page = await comoPersona(browser, p, p.j.residente);
  const dondeEsta = () =>
    page.evaluate(
      () =>
        document.activeElement?.closest("[data-vigente]")?.getAttribute("data-vigente") ??
        document.activeElement?.tagName,
    );
  // Con el teclado, desde la pastilla del filtro hasta el primer círculo.
  await page.locator('[data-filtro="prioritarios"]').focus();
  for (let i = 0; i < 20 && (await dondeEsta()) !== p.ids.uno; i++)
    await page.keyboard.press("Tab");
  await expect(circulo(renglon(page, "Avisar al familiar"))).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => cadena(p.ids.uno)).toBe("resuelto");
  expect(await dondeEsta()).toBe(p.ids.uno);
  await expect(renglon(page, "Avisar al familiar")).toHaveCount(0);
  await expect(circulo(renglon(page, "Retirar sonda"))).toBeFocused();

  // La tarjeta abierta, con el foco en «Completar»; otra persona lo completa. Acaba de subir: 0.6 s.
  await page.waitForTimeout(700);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  const completar = page.locator('[data-panel-pendiente] [data-paso="completar"]');
  for (let i = 0; i < 6 && !(await completar.evaluate((b) => b === document.activeElement)); i++)
    await page.keyboard.press("Tab");
  await expect(completar).toBeFocused();
  const b = await enApp(p.j.servicioId, p.j.medicos[0]);
  const { error } = await b.rpc("fn_resolver_pendiente", { p_pendiente: p.ids.dos } as never);
  expect(error).toBeNull();
  await expect(renglon(page, "Retirar sonda")).toHaveCount(0, { timeout: 25_000 });
  await expect(circulo(renglon(page, "Hablar con trabajo social"))).toBeFocused();
  await page.context().close();
});

test("deslizar empezando en el círculo no completa, y cerrar Imprimir sin imprimir no cuenta como pedido", async ({
  browser,
}) => {
  const p = await piso({
    ecg: { tipo: "ecg" },
    ...Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [
        `n${i}`,
        { tipo: "otro", texto: `Pendiente de prueba ${i + 1}` },
      ]),
    ),
  });
  const page = await comoPersona(browser, p, p.j.residente);
  const r = renglon(page, "Pendiente de prueba 4");
  const c = (await circulo(r).boundingBox())!;
  const [x, y] = [c.x + c.width / 2, c.y + c.height / 2];
  const cdp = await page.context().newCDPSession(page);
  // Un dedo de verdad: baja en el círculo, sube 160 px y se levanta.
  const dedo = (type: "touchStart" | "touchMove" | "touchEnd", dy = 0) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y: y - dy }],
    });
  await dedo("touchStart");
  for (let dy = 10; dy <= 160; dy += 10) {
    await dedo("touchMove", dy);
    await page.waitForTimeout(16);
  }
  await dedo("touchEnd");
  await expect
    .poll(async () => (await circulo(r).boundingBox())!.y, { message: "se desplazó" })
    .toBeLessThan(c.y - 30);
  await page.waitForTimeout(600);
  expect(
    psql(`select count(*) from public.pendientes where estancia_id = '${p.estancia}'
           and estado = 'resuelto'`),
  ).toBe("0");

  const ecg = renglon(page, "lectrocardiograma");
  await circulo(ecg).click();
  const imprimir = page.getByRole("dialog", { name: /Imprimir solicitud/ });
  await expect(imprimir).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Escape");
  await expect(imprimir).toBeHidden();
  await expect(circulo(ecg)).toHaveAccessibleName(/^Imprimir: /);
  await expect(deshacer(page)).toHaveCount(0);
  expect(
    psql(`select count(*) from public.pendiente_solicitudes where pendiente_id = '${p.ids.ecg}'`),
  ).toBe("0");
  await page.context().close();
});
