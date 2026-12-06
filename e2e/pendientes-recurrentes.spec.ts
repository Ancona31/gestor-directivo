import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { esperarHidratacion } from "./apoyo/reposo";
import { fotoDeHoja, usarRecorte } from "./apoyo/recorte";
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
 * Pendientes recurrentes (x1; 0599; docs/especificacion/origen/pendientes-recurrentes.md). Ángel,
 * 5 dic: «curación de la herida con fotos diarias […] si no se completa en el intervalo, se marca
 * que no se realizó el pasado y se renueva el nuevo periodo».
 *  - El residente pide «Curación» con «Se repite» (diario) y «Pide foto»; la hace con su foto.
 *  - «Al día siguiente» (la base a un instante dado, con la función de pruebas que la app no puede
 *    llamar): nace la vuelta nueva, como un pendiente más.
 *  - Pasa otro día sin hacerla: queda «no realizada» y la ficha y la tarjeta del pase lo dicen,
 *    discreto, con el conteo; el jefe la ve en su tablero con la cama.
 * Datos ficticios. Con CAPTURAS_X1=1 deja capturas a 390 y 1280 en docs/capturas/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 240_000 });

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1280, height: 860 };
const CAPTURAS = process.env.CAPTURAS_X1 === "1";
const RAIZ = resolve("docs/capturas/x1-pendientes-recurrentes");

const nss = () => `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error("id inválido");
  return v;
};

interface Escenario {
  j: Jefatura;
  estanciaId: string;
  paciente: string;
  cama: string;
}

async function escenario(): Promise<Escenario> {
  const sufijo = Math.random().toString(16).slice(2, 8);
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const paciente = `Paciente Prueba Serie ${sufijo}`;
  const cama = `4${sufijo.slice(0, 2)}`;
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: paciente,
    p_via_ingreso: "urgencias",
    p_nss: nss(),
    p_agregado: "1M1960OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: cama,
  });
  if (error) throw new Error(`ingreso: ${error.message}`);
  return { j, estanciaId: (data as { estancia_id: string }).estancia_id, paciente, cama };
}

async function entrar(browser: Browser, e: Escenario, viewport = ESCRITORIO) {
  const telefono = viewport.width < 600;
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: telefono ? 2 : 1,
    hasTouch: telefono,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  return page;
}

async function ficha(page: Page, e: Escenario) {
  await page.goto(`/censo?paciente=${e.estanciaId}`);
  await page.waitForLoadState("load");
  const f = page
    .getByRole("complementary", { name: e.paciente })
    .or(page.getByRole("region", { name: e.paciente, exact: true }));
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

/** La serie del paciente y su última vuelta (como postgres: lo que la app no expone). */
function serieDe(e: Escenario): { id: string; vueltas: number; hasta: string } {
  const fila = psql(`
    select s.id || '|' || count(v.*) || '|' || to_char(max(v.periodo_hasta) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      from public.pendiente_series s join public.pendiente_serie_vueltas v on v.serie_id = s.id
     where s.estancia_id = '${uuid(e.estanciaId)}' group by s.id`);
  const [id, vueltas, hasta] = fila.split("|");
  return { id, vueltas: Number(vueltas), hasta };
}

/** «Pasa el tiempo»: la base pone al día las series del servicio a ese instante (solo pruebas). */
function alDia(e: Escenario, instante: string) {
  psql(`select app.series_al_dia_en('${uuid(e.j.servicioId)}', '${instante}'::timestamptz)`);
}

test("el residente pide «Curación» diaria con foto, la hace con su foto; al día siguiente nace la nueva; la omitida se marca en la ficha y el pase y el jefe la ve en su tablero", async ({
  browser,
}) => {
  const e = await escenario();
  const page = await entrar(browser, e);

  // ── Pedirla: «Agregar pendiente» → «Se repite» (diario) → «Pide foto» → Curación ─────
  let f = await ficha(page, e);
  const agregar = f.getByRole("button", { name: "Agregar pendiente" });
  await esperarHidratacion(agregar);
  await agregar.click();
  const dialogo = page.getByRole("dialog", { name: "Agregar pendiente" });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole("switch", { name: "Se repite" }).check();
  // Lista de ajustes (z1): cada renglón con su valor a la derecha; «Cada cuánto» se abre en el sitio.
  await expect(dialogo.locator('[data-renglon="cada"] [data-valor]')).toHaveText("Diario");
  await expect(dialogo.locator('[data-renglon="hasta"] [data-valor]')).toHaveText("Hasta el alta");
  await dialogo.locator('[data-renglon="cada"] > button').click();
  await expect(dialogo.locator('[data-frecuencia="diario"]')).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await dialogo.locator('[data-frecuencia="diario"]').click();
  await dialogo.getByRole("switch", { name: "Foto en cada vuelta" }).check();
  await expect(dialogo.locator("[data-pide-foto-serie]")).toBeChecked();
  await foto(page, "1280-1-se-repite");
  await agregarPendiente(dialogo, { texto: "Curación", tipo: "curacion" });
  await expect(dialogo).toBeHidden({ timeout: 20_000 });

  // La vuelta es un pendiente normal con su marca.
  const marca = f.locator('[data-se-repite-marca="diario"]');
  await expect(marca).toContainText("se repite · diario · con foto", { timeout: 20_000 });
  const s1 = serieDe(e);
  expect(s1.vueltas).toBe(1);

  // ── Hacerla: pide la foto antes de «Hecho» ───────────────────────────────────
  const renglon = f.getByRole("button", { name: /Curación/ }).first();
  await renglon.click();
  const hoja = page.getByRole("dialog", { name: "¿Quedó hecho?" });
  await expect(hoja).toBeVisible();
  await expect(hoja.locator("[data-cerrar-otro]")).toBeDisabled();
  await expect(hoja.locator("[data-pide-foto]")).toBeVisible();
  const imagen = await fotoDeHoja(page);
  const elegir = page.waitForEvent("filechooser");
  await hoja.locator("[data-foto-evidencia]").click();
  await (await elegir).setFiles({ name: "curacion.jpg", mimeType: "image/jpeg", buffer: imagen });
  await usarRecorte(page, { completa: true });
  // La foto es un renglón que dice su estado (m3): «Foto de hoy · Guardada».
  await expect(hoja.locator("[data-foto-evidencia]")).toHaveAttribute("data-foto-guardada", "", {
    timeout: 30_000,
  });
  await expect(hoja.locator("[data-foto-evidencia]")).toContainText("Guardada");
  await hoja.locator("[data-cerrar-otro]").click();
  await expect(hoja).toBeHidden({ timeout: 20_000 });
  await expect
    .poll(() =>
      psql(
        `select resultado from public.pendiente_serie_vueltas where serie_id = '${s1.id}' and numero = 1`,
      ),
    )
    .toBe("hecha");

  // ── Al día siguiente: nace la vuelta 2 (nunca antes de que empiece su periodo) ────────
  alDia(e, new Date(Date.parse(s1.hasta) - 60_000).toISOString());
  expect(serieDe(e).vueltas).toBe(1);
  alDia(e, new Date(Date.parse(s1.hasta) + 5 * 60_000).toISOString());
  expect(serieDe(e).vueltas).toBe(2);
  f = await ficha(page, e);
  const seccion = f.locator(`[data-serie="${s1.id}"]`);
  await expect(seccion.locator('[data-vuelta="1"]')).toHaveAttribute("data-resultado", "hecha", {
    timeout: 20_000,
  });
  await expect(seccion.locator('[data-vuelta="2"]')).toHaveAttribute("data-resultado", "vigente");
  await expect(
    seccion.locator('[data-vuelta="1"]').getByRole("button", { name: /Ver la foto/ }),
  ).toBeVisible();
  await seccion.scrollIntoViewIfNeeded();
  await foto(page, "1280-2-ficha-tira");

  // ── Pasa otro día sin hacerla: no realizada, sin aviso; la marca y el conteo ─────────
  alDia(e, new Date(Date.parse(s1.hasta) + 86_400_000 + 5 * 60_000).toISOString());
  expect(serieDe(e).vueltas).toBe(3);
  f = await ficha(page, e);
  const secc = f.locator(`[data-serie="${s1.id}"]`);
  await expect(secc.locator('[data-vuelta="2"]')).toHaveAttribute(
    "data-resultado",
    "no_realizada",
    {
      timeout: 20_000,
    },
  );
  await expect(secc.locator("[data-omisiones]")).toHaveText("no se hizo ayer · 1 omisión");
  await secc.scrollIntoViewIfNeeded();
  await foto(page, "1280-3-ficha-omision");

  // El pase: la marca discreta en la tarjeta del paciente.
  await page.goto(`/hoy/pase?paciente=${e.estanciaId}`);
  await expect(page.locator("[data-marca-omisiones]:visible").first()).toContainText(
    "Curación · no se hizo ayer · 1 omisión",
    { timeout: 20_000 },
  );
  await foto(page, "1280-4-pase");

  // ── El jefe: en su tablero, cuántas y en qué cama ───────────────────────────
  const ctxJefe = await browser.newContext({
    viewport: ESCRITORIO,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const jefe = await ctxJefe.newPage();
  await jefe.goto("/entrar");
  await jefe.getByLabel("Correo").fill(e.j.correo);
  await jefe.getByLabel("Contraseña").fill(e.j.contrasena);
  await jefe.getByRole("button", { name: "Entrar" }).click();
  await expect(jefe).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  const tablero = jefe.locator("[data-series-jefe]");
  await expect(tablero).toContainText("Se repiten · 1", { timeout: 20_000 });
  await expect(tablero.locator(`[data-serie-omitida="${e.cama}"]`)).toContainText("Curación");
  await foto(jefe, "1280-5-tablero-jefe");
  await ctxJefe.close();

  // ── Teléfono (390): la ficha con la tira y la tarjeta del pase ────────────────────
  if (CAPTURAS) {
    const tel = await entrar(browser, e, TELEFONO);
    const ft = await ficha(tel, e);
    await ft.locator(`[data-serie="${s1.id}"]`).scrollIntoViewIfNeeded();
    await foto(tel, "390-1-ficha-tira");
    await tel.goto(`/hoy/pase?paciente=${e.estanciaId}`);
    await expect(tel.locator("[data-marca-omisiones]:visible").first()).toBeVisible({
      timeout: 20_000,
    });
    await foto(tel, "390-2-pase");
    const ft2 = await ficha(tel, e);
    const agregarTel = ft2.getByRole("button", { name: "Agregar pendiente" });
    await esperarHidratacion(agregarTel);
    await agregarTel.click();
    const d2 = tel.getByRole("dialog", { name: "Agregar pendiente" });
    await d2.getByRole("switch", { name: "Se repite" }).check();
    await foto(tel, "390-3-se-repite");
    await tel.context().close();
  }

  // ── Terminar pregunta antes, en el sitio (Ángel, 6 dic); «Cancelar» no toca nada ──────────
  const estadoSerie = () =>
    psql(`select estado from public.pendiente_series where id = '${uuid(s1.id)}'`);
  f = await ficha(page, e);
  const opciones = f.locator(`[data-serie="${s1.id}"] [data-opciones-serie]`);
  await esperarHidratacion(opciones);
  await opciones.click();
  const ajustes = page.getByRole("dialog", { name: "Curación" });
  await ajustes.locator("[data-terminar-serie]").click();
  await expect(ajustes.locator("[data-confirmar-terminar]")).toContainText(
    "¿Terminar «Curación»? Ya no nacen más vueltas",
  );
  await ajustes.locator("[data-terminar-serie-no]").click();
  await expect(ajustes.locator("[data-confirmar-terminar]")).toHaveCount(0);
  expect(estadoSerie()).toBe("activa");
  await ajustes.locator("[data-terminar-serie]").click();
  await ajustes.locator("[data-terminar-serie-si]").click();
  await expect.poll(estadoSerie, { timeout: 20_000 }).toBe("terminada");
  await page.context().close();
});
