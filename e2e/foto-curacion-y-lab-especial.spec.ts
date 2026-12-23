import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { elegirCamara, fotoDeHoja, usarRecorte } from "./apoyo/recorte";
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
 * u1 · Curación suelta con foto opcional y laboratorio especial que pide su resultado (0650; Ángel,
 * 6 dic: «sí [puede llevar foto] pero no debe de ser obligatorio» y «Sí, laboratorio especial debe
 * pedir resultado»). Un paciente ficticio:
 *   - una curación se cierra con un toque, sin hoja de por medio (igual que antes);
 *   - otra se cierra con un toque y se le toma la foto desde «Foto» de la barra «Sigue»: miniatura
 *     en «Otros pendientes completados» y foto grande en el detalle;
 *   - dos laboratorios especiales abiertos: «Guardar resultado» no se activa sin texto ni foto; uno
 *     se cierra con el texto («Ferritina 480 ng/mL»), el otro con solo la foto del reporte; el texto
 *     sale en su renglón, en «Desde el último pase» y en «Pendientes de hoy».
 * Capturas a 390 px y escritorio, claro y oscuro, en docs/estado/reportes/u1-capturas/. Nada depende
 * de la hora del día.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 240_000 });

const RAIZ = resolve("docs/estado/reportes/u1-capturas");
type Dispositivo = Awaited<ReturnType<typeof dispositivoDe>>;
const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error("id inválido");
  return v;
};

function sinError<T>(r: { data: T; error: { message: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.message}`);
  return r.data;
}

async function crear(
  d: Dispositivo,
  estanciaId: string,
  tipo: string,
  descripcion?: string,
  escrito = false,
) {
  const p = sinError(
    await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: tipo,
      ...(descripcion ? { p_descripcion: descripcion } : {}),
      // Escrito (0565/0604): con su texto, y varios del mismo tipo a la vez (0605).
      ...(escrito ? { p_datos: { escrito: true } } : {}),
    } as never),
    `pendiente ${tipo}`,
  ) as unknown as { id: string };
  return p.id;
}

/** Laboratorio especial en su segundo tiempo («Recabar resultado»), como al entregar la solicitud. */
async function especial(d: Dispositivo, estanciaId: string, descripcion: string) {
  const id = await crear(d, estanciaId, "lab_especial", descripcion);
  sinError(
    await d
      .schema("app")
      .rpc("fn_pendiente_solicitar", { p_pendiente: id, p_clave: randomUUID() } as never),
    "solicitar especial",
  );
  return id;
}

interface Escena {
  j: Jefatura;
  d: Dispositivo;
  estanciaId: string;
  paciente: string;
}

async function escena(): Promise<Escena> {
  const paciente = `Paciente Prueba Cierre ${Math.random().toString(16).slice(2, 6)}`;
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const ingreso = sinError(
    await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: paciente,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1980OR",
      p_diagnostico_cie10: "S72.1",
      p_diagnostico_texto: "Fractura de prueba",
      p_lado: "izquierdo",
      p_cama: "U1-1",
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_requiere_protocolo: false,
    } as never),
    "ingreso",
  ) as unknown as { estancia_id: string };
  return { j, d, estanciaId: ingreso.estancia_id, paciente };
}

async function entrar(
  browser: Browser,
  j: Jefatura,
  opciones: { ancho: number; alto: number; oscuro?: boolean },
) {
  const telefono = opciones.ancho < 600;
  const ctx = await browser.newContext({
    viewport: { width: opciones.ancho, height: opciones.alto },
    deviceScaleFactor: 2,
    isMobile: telefono,
    hasTouch: telefono,
    colorScheme: opciones.oscuro ? "dark" : "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/hoy$/);
  }
  return page;
}

async function ficha(page: Page, e: Escena) {
  await page.goto(`/censo?paciente=${e.estanciaId}`);
  await page.waitForLoadState("load");
  const f = page.getByRole("dialog", { name: e.paciente, exact: true });
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

async function captura(page: Page, nombre: string) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

/** El renglón abierto de la ficha (lo que se toca para completarlo). */
const renglon = (f: Locator, texto: RegExp) => f.getByRole("button", { name: texto }).first();

const estado = (id: string) =>
  psql(
    `select estado || '|' || coalesce(cierre_nota, '') from public.pendientes where id = '${uuid(id)}'`,
  );
const fotos = (id: string) =>
  psql(
    `select count(*) from public.adjuntos j join public.archivos a on a.id = j.archivo_id
      where j.pendiente_id = '${uuid(id)}' and a.subido_en is not null and a.anulado_en is null`,
  );

/** Toma la foto: el selector de archivo que abre la cámara, y «Usar así» en el recorte. */
async function tomarFoto(page: Page, boton: Locator, nombre: string, menu = true) {
  const imagen = await fotoDeHoja(page);
  const elegir = page.waitForEvent("filechooser");
  await boton.click();
  // «Agregar evidencia» (p9): cámara o galería; la hoja del reporte abre la cámara directo.
  if (menu) await elegirCamara(page);
  await (await elegir).setFiles({ name: nombre, mimeType: "image/jpeg", buffer: imagen });
  await usarRecorte(page, { completa: true });
}

test("la curación suelta se cierra con un toque, con o sin foto, y la foto sale en el completado", async ({
  browser,
}) => {
  const e = await escena();
  // Las dos antes de entrar: al entrar el residente, la sesión de la semilla deja de valer.
  const sin = await crear(e.d, e.estanciaId, "curacion", "Curación de la herida", true);
  const con = await crear(e.d, e.estanciaId, "curacion", "Curación del pie", true);
  const page = await entrar(browser, e.j, { ancho: 1280, alto: 900 });
  let f = await ficha(page, e);

  // Sin foto: un toque y listo, sin hoja de por medio.
  await renglon(f, /Curación de la herida/).click();
  await expect.poll(() => estado(sin), { timeout: 15_000 }).toMatch(/^resuelto/);
  // Ninguna hoja abierta (la tarjeta del paciente sí).
  await expect(page.locator("dialog[open]:not([data-tarjeta-paciente])")).toHaveCount(0);
  // La barra «Sigue» ofrece «Foto» (opcional): no se toca.
  await expect(page.getByRole("button", { name: "Tomar foto: Curación" })).toBeVisible();
  expect(fotos(sin)).toBe("0");

  // Con foto: el mismo toque y luego «Foto».
  f = await ficha(page, e);
  await renglon(f, /Curación del pie/).click();
  await expect.poll(() => estado(con), { timeout: 15_000 }).toMatch(/^resuelto/);
  await tomarFoto(page, page.getByRole("button", { name: "Tomar foto: Curación" }), "curacion.jpg");
  await expect.poll(() => fotos(con), { timeout: 30_000 }).toBe("1");

  // En «Otros pendientes completados»: la de foto con miniatura; la otra, sin.
  f = await ficha(page, e);
  await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
  const lista = page.getByRole("dialog", { name: "Otros pendientes completados" });
  // (Cada una sale dos veces: en «Desde el último pase» y en su día; el renglón dice «Curación».)
  const curaciones = lista.getByRole("button", { name: /^Ver: .*Curación/ });
  await expect(curaciones).toHaveCount(4);
  const conFoto = curaciones.filter({ has: page.locator("[data-miniatura]") });
  await expect(conFoto.last().locator("[data-miniatura='lista']")).toBeVisible({
    timeout: 20_000,
  });
  await expect(conFoto).toHaveCount(2);
  await expect(curaciones.filter({ hasNot: page.locator("[data-miniatura]") })).toHaveCount(2);
  // Detalle: la foto en grande.
  await conFoto.last().click();
  const detalle = page.getByRole("dialog").filter({ hasText: "Lo pidió" }).last();
  await expect(detalle.locator("[data-foto-grande='lista']")).toBeVisible({ timeout: 20_000 });
  await page.context().close();
});

test("el laboratorio especial pide su resultado: texto o foto del reporte, y sale en los completados", async ({
  browser,
}) => {
  const e = await escena();
  const ferritina = await especial(e.d, e.estanciaId, "Ferritina sérica");
  const procalcitonina = await especial(e.d, e.estanciaId, "Procalcitonina");
  const page = await entrar(browser, e.j, { ancho: 1280, alto: 900 });
  let f = await ficha(page, e);

  // Con texto.
  await renglon(f, /Ferritina sérica/).click();
  let hoja = page
    .locator("dialog[open]:not([data-tarjeta-paciente])")
    .filter({ has: page.locator("[data-hoja-especial]") });
  await expect(hoja).toBeVisible();
  await expect(hoja.locator("[data-cerrar-especial]")).toBeDisabled();
  await expect(hoja.locator("[data-falta-resultado]")).toBeVisible();
  await hoja.getByLabel("Resultado").fill("Ferritina 480 ng/mL");
  await expect(hoja.locator("[data-cerrar-especial]")).toBeEnabled();
  await hoja.locator("[data-cerrar-especial]").click();
  await expect(hoja).toBeHidden({ timeout: 20_000 });
  await expect
    .poll(() => estado(ferritina), { timeout: 15_000 })
    .toBe("resuelto|Ferritina 480 ng/mL");
  // La otra sigue abierta, sin nada.
  expect(estado(procalcitonina)).toBe("abierto|");

  // Con solo la foto del reporte.
  f = await ficha(page, e);
  await renglon(f, /Procalcitonina/).click();
  hoja = page
    .locator("dialog[open]:not([data-tarjeta-paciente])")
    .filter({ has: page.locator("[data-hoja-especial]") });
  await expect(hoja.locator("[data-cerrar-especial]")).toBeDisabled();
  await tomarFoto(page, hoja.locator("[data-foto-reporte]"), "reporte.jpg", false);
  await expect(hoja.locator("[data-foto-reporte]")).toHaveAttribute("data-foto-guardada", "", {
    timeout: 30_000,
  });
  await hoja.locator("[data-cerrar-especial]").click();
  await expect(hoja).toBeHidden({ timeout: 20_000 });
  await expect.poll(() => estado(procalcitonina), { timeout: 15_000 }).toBe("resuelto|");
  expect(fotos(procalcitonina)).toBe("1");
  expect(fotos(ferritina)).toBe("0");

  // En los completados: el texto en su renglón y en «Desde el último pase»; la foto, miniatura.
  f = await ficha(page, e);
  await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
  const lista = page.getByRole("dialog", { name: "Otros pendientes completados" });
  await expect(lista.locator("[data-desde-el-pase]")).toContainText("Ferritina 480 ng/mL");
  const conTexto = lista.getByRole("button", { name: /^Ver: .*Ferritina sérica/ }).last();
  await expect(conTexto).toContainText("Ferritina 480 ng/mL");
  await expect(conTexto.locator("[data-sin-resultado]")).toHaveCount(0);
  const conFoto = lista.getByRole("button", { name: /^Ver: .*Procalcitonina/ }).last();
  await expect(conFoto.locator("[data-miniatura='lista']")).toBeVisible({ timeout: 20_000 });
  await conFoto.click();
  const detalle = page.getByRole("dialog").filter({ hasText: "Lo pidió" }).last();
  await expect(detalle.locator("[data-foto-grande='lista']")).toBeVisible({ timeout: 20_000 });
  await page.context().close();

  // «Pendientes de hoy»: lo hecho con su resultado.
  const hoy = await entrar(browser, e.j, { ancho: 1280, alto: 900 });
  await hoy.goto("/pendientes?vista=hoy");
  // Lo hecho va plegado al pie de su tarjeta («N hechos»).
  await expect(hoy.locator("[data-plegados]").first()).toBeVisible({ timeout: 20_000 });
  for (const b of await hoy.locator("[data-plegados]").all()) await b.click();
  const pedido = hoy.locator("[data-pedido-hoy]").filter({ hasText: "Ferritina sérica" });
  await expect(pedido).toContainText("Ferritina 480 ng/mL", { timeout: 20_000 });
  await hoy.context().close();
});

for (const { nombre, ancho, alto } of [
  { nombre: "telefono-390", ancho: 390, alto: 844 },
  { nombre: "escritorio", ancho: 1280, alto: 900 },
]) {
  for (const oscuro of [false, true]) {
    test(`capturas · ${nombre} · ${oscuro ? "oscuro" : "claro"}`, async ({ browser }) => {
      const e = await escena();
      await especial(e.d, e.estanciaId, "Ferritina sérica");
      const curacion = await crear(e.d, e.estanciaId, "curacion");
      const page = await entrar(browser, e.j, { ancho, alto, oscuro });
      const sufijo = `${nombre}-${oscuro ? "oscuro" : "claro"}`;
      let f = await ficha(page, e);

      // La hoja del laboratorio especial: vacía (botón apagado) y con el resultado escrito.
      await renglon(f, /Ferritina sérica/).click();
      const hoja = page
        .locator("dialog[open]:not([data-tarjeta-paciente])")
        .filter({ has: page.locator("[data-hoja-especial]") });
      await expect(hoja.locator("[data-cerrar-especial]")).toBeDisabled();
      await captura(page, `01-especial-vacia-${sufijo}`);
      await hoja.getByLabel("Resultado").fill("Ferritina 480 ng/mL");
      await hoja.getByLabel("Resultado").blur();
      await captura(page, `02-especial-con-resultado-${sufijo}`);
      await hoja.locator("[data-cerrar-especial]").click();
      await expect(hoja).toBeHidden({ timeout: 20_000 });

      // La curación con un toque: la barra ofrece «Foto»; se toma.
      f = await ficha(page, e);
      await renglon(f, /Curación/).click();
      const fotoBoton = page.getByRole("button", { name: "Tomar foto: Curación" });
      await expect(fotoBoton).toBeVisible();
      await captura(page, `03-curacion-foto-opcional-${sufijo}`);
      await tomarFoto(page, fotoBoton, "curacion.jpg");
      await expect.poll(() => fotos(curacion), { timeout: 30_000 }).toBe("1");

      // Los completados: el texto y la miniatura.
      f = await ficha(page, e);
      await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
      const lista = page.getByRole("dialog", { name: "Otros pendientes completados" });
      await expect(lista.locator("[data-miniatura='lista']").first()).toBeVisible({
        timeout: 20_000,
      });
      await expect(lista).toContainText("Ferritina 480 ng/mL");
      await captura(page, `04-completados-${sufijo}`);
      await page.context().close();
    });
  }
}
