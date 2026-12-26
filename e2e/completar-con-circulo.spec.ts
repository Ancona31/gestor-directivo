import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { fotoDeHoja, usarRecorte } from "./apoyo/recorte";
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

// Completar pendientes, «Opción A con círculo» (maqueta aprobada por Ángel, 26-dic-2026; 1411): el círculo hace lo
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

async function piso(pedidos: Record<string, Pedido>): Promise<Piso> {
  const j = await sembrarJefatura();
  const d = (await dispositivoDe(j.servicioId, j.residente)).schema("app");
  const { data, error } = await d.rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: `Paciente Prueba Círculo ${randomUUID().slice(0, 6)}`,
    p_via_ingreso: "urgencias",
    p_nss: `96${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
    p_agregado: "1M1960OR",
    p_diagnostico_cie10: "S52.5",
    p_diagnostico_texto: "Fractura de prueba",
    p_lado: "izquierdo",
    p_cama: "301",
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_requiere_protocolo: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estancia = (data as { estancia_id: string }).estancia_id;
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
         where servicio_id = '${j.servicioId}' and estado = 'abierto'`);
  const ids: Record<string, string> = {};
  for (const [clave, p] of Object.entries(pedidos)) {
    const r = await d.rpc("fn_crear_pendiente", {
      p_estancia: estancia,
      p_tipo: p.tipo,
      p_descripcion: p.texto ?? null,
      ...(p.datos ? { p_datos: p.datos } : {}),
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
    ids[clave] = (r.data as { id: string }).id;
    if (p.pedido) {
      const s = await d.rpc("fn_pendiente_solicitar", { p_pendiente: ids[clave] } as never);
      if (s.error) throw new Error(`solicitar: ${s.error.message}`);
    }
  }
  return { j, estancia, ids };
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

  // «Foto» guarda sin completar, y también se deshace.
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

  await tomar(page, () => panel.locator("[data-foto]").click());
  await expect(panel.locator('[data-fotos-pendiente="2"]')).toBeVisible({ timeout: 30_000 });
  await deshacer(page).click();
  await expect(panel.locator('[data-fotos-pendiente="1"]')).toBeVisible({ timeout: 20_000 });
  expect(psql(`${fotosVivas()} '${p.estancia}'`)).toBe("1");

  // Una a la vez; volver a tocarla la cierra.
  await abrir(renglon(page, "Avisar al familiar"));
  await expect(page.locator("[data-panel-pendiente]")).toHaveCount(1);
  await expect(panel).toHaveCount(0);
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
  await hoja.getByRole("radio", { name: /R2/ }).first().click();
  await hoja.locator("[data-asignar]").click();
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

  const b = (await dispositivoDe(p.j.servicioId, p.j.medicos[1])).schema("app");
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
  await hoja.getByRole("radio", { name: /R2/ }).first().click();
  await hoja.locator("[data-asignar]").click();
  await expect(a.getByRole("status").filter({ hasText: "Ya lo tenía" })).toBeVisible();
  await expect(deshacer(a)).toHaveCount(0);
  expect(loTiene(p.ids.tres)).toBe(residente);
  await a.context().close();
});
