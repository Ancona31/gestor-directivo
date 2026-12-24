import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esAccion } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  crearEnlacePiso,
  darPin,
  dispositivoDe,
  envejecerSesion,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
  sesionesDe,
  type Jefatura,
} from "./apoyo/supabase";
import { tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * «Que la aplicación se sienta instantánea»: ninguna pantalla se arma ni se relee dos veces.
 *  1. Desbloquear arma la pantalla una vez, y en la computadora compartida nadie ve lo de antes.
 *  2. Volver a la pestaña solo relee si algo cambió (o si no se pudo saber).
 *  3. Ver un pendiente nuevo quita su marca sin releer el censo; si no se guardó, la marca vuelve.
 * Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 120_000 });
test.use({ viewport: { width: 1440, height: 900 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Cuántas veces el navegador pidió la pantalla al servidor (sin contar precargas). */
function contarLecturas(page: Page, ruta: string) {
  const n = { lecturas: 0 };
  page.on("request", (r) => {
    const h = r.headers();
    if (r.method() === "GET" && h["rsc"] && !h["next-router-prefetch"] && !h["purpose"])
      if (new URL(r.url()).pathname === ruta) n.lecturas += 1;
  });
  return n;
}

async function ingresar(j: Jefatura, cama: string) {
  const nombre = `Manuel Prueba ${randomUUID().slice(0, 4)}`;
  const d = await dispositivoDe(j.servicioId, j.medicos[0]);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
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
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  /** Otra persona (el médico de base) agrega un pendiente a mano: nace «nuevo». */
  const agregar = async (texto: string) => {
    const r = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: "otro",
      p_descripcion: texto,
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
  };
  return { nombre, estanciaId, agregar };
}

async function entrar(page: Page, j: Jefatura) {
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}

// ── 1. Desbloquear ─────────────────────────────────────────────────────────────

async function desbloquearEnElPiso(page: Page, nombre: string, pin: string) {
  const campo = page.getByLabel("Escribe tu nombre");
  await esperarHidratacion(campo);
  const persona = page.getByRole("button", { name: new RegExp(nombre) });
  await expect(async () => {
    await campo.fill(nombre);
    await expect(persona).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 20_000 });
  await persona.click();
  await page.getByLabel("Tu PIN").fill(pin);
  await expect(page).toHaveURL(/\/hoy$/, { timeout: 20_000 });
}

test("teléfono propio: con el PIN regresa a la pantalla de antes, armada una sola vez", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  const p = await ingresar(j, "301");
  await entrar(page, j);
  const sesiones = await sesionesDe(j.servicioId);
  const mia = sesiones.filter((s) => !s.revocada_en).at(-1)!;
  envejecerSesion(mia.id, 16);
  await page.goto("/censo");
  await expect(page).toHaveURL(/\/desbloquear/);
  const n = contarLecturas(page, "/censo");
  const pin = page.getByLabel("Tu PIN");
  await esperarHidratacion(pin);
  await pin.fill(PIN_DE_PRUEBA);
  await expect(page).toHaveURL(/\/censo$/, { timeout: 20_000 });
  await expect(page.locator("tr[data-clave]", { hasText: p.nombre })).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForTimeout(1_500);
  expect(n.lecturas).toBe(1);
});

test("computadora compartida: quien sigue nunca ve nada de la anterior, ni con «atrás»", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  const uno = j.residente;
  const dos = j.medicos[1];
  darPin(await idDe(j.servicioId, uno), "135792");
  darPin(await idDe(j.servicioId, dos), "246813");
  await page.goto(`/e/${await crearEnlacePiso(j.servicioId)}`);
  await expect(page).toHaveURL(/\/desbloquear/);
  const n = contarLecturas(page, "/hoy");
  await desbloquearEnElPiso(page, uno, "135792");
  await expect(page.getByText(uno).locator("visible=true").first()).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForTimeout(1_500);
  expect(n.lecturas).toBe(1);

  // Navega dentro de la app y la sesión se bloquea sin recargar: sus pantallas siguen en memoria.
  const censo = page.getByRole("link", { name: "Censo", exact: true }).locator("visible=true");
  await esperarHidratacion(censo);
  await censo.first().click();
  await expect(page).toHaveURL(/\/censo$/);
  await expect(page.getByText(uno).locator("visible=true").first()).toBeVisible();
  const piso = (await sesionesDe(j.servicioId)).filter((s) => !s.revocada_en).at(-1)!;
  envejecerSesion(piso.id, 16);
  const hoy = page.getByRole("link", { name: "Resumen de piso" }).locator("visible=true");
  await hoy.first().click();
  await expect(page).toHaveURL(/\/desbloquear/, { timeout: 20_000 });

  await desbloquearEnElPiso(page, dos, "246813");
  await expect(page.getByText(dos).locator("visible=true").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText(uno).locator("visible=true")).toHaveCount(0);
  // Regresar a lo que abrió la persona anterior: lo suyo no aparece ni un instante.
  await page.evaluate((nombre) => {
    const w = window as unknown as { __vioAlAnterior: boolean };
    w.__vioAlAnterior = false;
    const mirar = () => {
      if (document.body.innerText.includes(nombre)) w.__vioAlAnterior = true;
      requestAnimationFrame(mirar);
    };
    mirar();
  }, uno);
  await page.goBack();
  await expect(page.getByText(dos).locator("visible=true").first()).toBeVisible({
    timeout: 20_000,
  });
  expect(
    await page.evaluate(() => (window as unknown as { __vioAlAnterior?: boolean }).__vioAlAnterior),
  ).toBe(false);
});

// ── 2. Volver a la pestaña ─────────────────────────────────────────────────────

/** Vuelve a la pestaña como si hubieran pasado `segundos`. */
async function volver(page: Page, segundos: number) {
  await page.evaluate((s) => {
    const w = window as unknown as { __reloj?: () => number };
    w.__reloj ??= Date.now.bind(Date);
    const antes = Date.now();
    const base = w.__reloj();
    Date.now = () => antes + s * 1000 + (w.__reloj!() - base);
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  }, segundos);
}

test("volver a la pestaña: sin cambios no relee; con cambios, sí; muy viejo o sin poder comparar, también", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  const p = await ingresar(j, "301");
  let conectado = false;
  page.on("websocket", (ws) =>
    ws.on("framereceived", ({ payload }) => {
      if (/phx_reply/.test(payload.toString()) && /"ok"/.test(payload.toString())) conectado = true;
    }),
  );
  await entrar(page, j);
  await page.goto("/censo");
  const fila = page.locator("tr[data-clave]", { hasText: p.nombre });
  await expect(fila).toBeVisible({ timeout: 20_000 });
  await esperarHidratacion(fila);
  await expect(() => expect(conectado).toBe(true)).toPass({ timeout: 20_000 });
  await page.waitForTimeout(3_000);
  const n = contarLecturas(page, "/censo");

  await volver(page, 25);
  await page.waitForTimeout(3_000);
  expect(n.lecturas).toBe(0);

  await p.agregar("Avisar al familiar");
  await volver(page, 25);
  await expect(fila).toContainText("Avisar al familiar", { timeout: 10_000 });
  await page.waitForTimeout(2_000);

  // Más de 5 minutos: hay cosas que cambian solas con el reloj.
  n.lecturas = 0;
  await volver(page, 6 * 60);
  await expect(() => expect(n.lecturas).toBeGreaterThan(0)).toPass({ timeout: 10_000 });
  await page.waitForTimeout(2_000);

  // La comparación (una acción sin argumentos) no llega: se relee como siempre.
  n.lecturas = 0;
  await page.route("**/censo", (ruta) =>
    esAccion(ruta.request()) && ruta.request().postData() === "[]"
      ? ruta.abort("connectionreset")
      : ruta.fallback(),
  );
  await volver(page, 25);
  await expect(() => expect(n.lecturas).toBeGreaterThan(0)).toPass({ timeout: 10_000 });
});

// ── 3. Ver un pendiente nuevo ──────────────────────────────────────────────────

test("ver un pendiente nuevo: la marca se quita sin releer el censo; si no se guardó, vuelve", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  const p = await ingresar(j, "301");
  await p.agregar("Avisar al familiar");
  await entrar(page, j);
  await page.goto("/censo");
  const fila = page.locator("tr[data-clave]", { hasText: p.nombre });
  const pendiente = fila.locator("[data-pendientes] li", { hasText: "Avisar al familiar" });
  await expect(pendiente).toContainText("(nuevo)", { timeout: 20_000 });
  const celda = fila.locator('td[data-columna="edad"]');
  await esperarHidratacion(celda);
  const ficha = tarjetaPaciente(page, p.nombre);
  const vistos = () =>
    psql(`select count(*) from public.pendientes_vistos v join public.pendientes x on x.id = v.pendiente_id
           where x.estancia_id = '${p.estanciaId}'`);

  // Sin señal para lo de este paciente: no se guardó, la marca se queda.
  await page.route("**/censo", (ruta) =>
    esAccion(ruta.request()) && ruta.request().postData() === JSON.stringify([p.estanciaId])
      ? ruta.abort("connectionreset")
      : ruta.fallback(),
  );
  await celda.click();
  await expect(ficha).toBeVisible();
  await page.waitForTimeout(1_500);
  await page.keyboard.press("Escape");
  await expect(ficha).toBeHidden();
  await expect(pendiente).toContainText("(nuevo)");
  expect(vistos()).toBe("0");
  await page.unroute("**/censo");

  // Con señal: se guarda y la marca se quita, sin pedir otra vez la pantalla.
  await page.waitForTimeout(1_500);
  const n = contarLecturas(page, "/censo");
  let refrescaron = 0;
  page.on("response", (r) => {
    if (esAccion(r.request()) && r.headers()["x-action-revalidated"]) refrescaron += 1;
  });
  await celda.click();
  await expect(ficha).toBeVisible();
  // La ficha sigue diciendo qué era nuevo al abrirla.
  await expect(ficha.getByText("Nuevo", { exact: true }).first()).toBeVisible();
  await expect(() => expect(vistos()).toBe("1")).toPass({ timeout: 10_000 });
  await page.keyboard.press("Escape");
  await expect(ficha).toBeHidden();
  await expect(pendiente).toBeVisible();
  await expect(pendiente).not.toContainText("(nuevo)");
  await page.waitForTimeout(1_500);
  expect(n.lecturas).toBe(0);
  expect(refrescaron).toBe(0);
});
