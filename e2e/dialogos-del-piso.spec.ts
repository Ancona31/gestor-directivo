import { mkdirSync } from "node:fs";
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
import { esperarHidratacion, recibeToques } from "./apoyo/reposo";
import {
  clienteAnonimo,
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
import { abrirBloque } from "./apoyo/tarjeta";

/**
 * Los diálogos chicos del piso, ordenados (m3; docs/especificacion/dialogos-del-piso.md):
 *  - el defecto de «Agregar pendiente prioritario»: lo escrito antes de que llegue la lista de
 *    residentes ya no se borra;
 *  - el defecto de «¿Quedó hecho?»: «No fue posible: …» sigue marcada al escribir el porqué;
 *  - «Asignar» del jefe: «Prioritario» es un interruptor; encendido, «Marcar prioritario» marca
 *    para quien diga «Para», con su nota (lo que antes hacía la segunda hoja).
 * Con CAPTURAS_M3=1 (y CAPTURAS_M3_DIR) deja las capturas de los 9 diálogos en iPad y 375 px, claro
 * y oscuro. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 300_000 });

const CAPTURAS = process.env.CAPTURAS_M3 === "1";
const DIR = process.env.CAPTURAS_M3_DIR ?? "test-results/m3-capturas";

interface Escenario {
  j: Jefatura;
  dos: string;
  estanciaId: string;
  paciente: string;
  crear: (tipo: string, texto?: string) => Promise<string>;
}

async function escenario(nombre: string): Promise<Escenario> {
  const s = Math.random().toString(16).slice(2, 6);
  const dos = `Residente Dos ${s}`;
  const paciente = `${nombre} ${s}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: dos, grado: "R1", guardia: "A" }],
  });
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: paciente,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S72.1",
    p_diagnostico_texto: "Fractura transtrocantérica de fémur",
    p_lado: "derecho",
    p_cama: `D-${s.slice(0, 3)}`,
    p_requiere_protocolo: false,
    p_comorbilidades: ["hipertension"],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  const crear = async (tipo: string, texto?: string) => {
    const r = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: tipo,
      ...(texto ? { p_descripcion: texto } : {}),
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
    return (r.data as { id: string }).id;
  };
  return { j, dos, estanciaId, paciente, crear };
}

async function contexto(
  browser: Browser,
  viewport = { width: 1280, height: 860 },
  colorScheme: "light" | "dark" = "light",
): Promise<BrowserContext> {
  return browser.newContext({
    viewport,
    colorScheme,
    deviceScaleFactor: viewport.width < 500 ? 2 : 1,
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

async function ficha(page: Page, e: Escenario): Promise<Locator> {
  await page.goto(`/censo?paciente=${e.estanciaId}`);
  const f = page.getByRole("dialog", { name: e.paciente, exact: true });
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

const renglon = (f: Locator, id: string) => f.locator(`[id="pendiente-${id}"] > button`);

/** Retrasa las acciones del servidor (POST con «Next-Action») mientras `activo()` sea cierto. */
async function retrasarAcciones(page: Page, ms: number, activo: () => boolean) {
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (activo() && r.method() === "POST" && r.headers()["next-action"])
      await new Promise((h) => setTimeout(h, ms));
    await ruta.continue();
  });
}

test("«Agregar pendiente prioritario»: lo escrito antes de que lleguen los residentes no se borra", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Dialogos Prioritario");
  const ctx = await contexto(browser);
  const page = await entrarJefe(ctx, e.j);
  const f = await ficha(page, e);
  const abrir = f.getByRole("button", { name: "Agregar pendiente prioritario" }).first();
  await esperarHidratacion(abrir);
  // La lista de residentes tarda: se escribe antes de que llegue. Solo se retrasa lo que pide la
  // hoja al abrirse (las acciones del servidor van en fila: lo de la ficha termina antes).
  await page.waitForLoadState("networkidle");
  let lento = true;
  await retrasarAcciones(page, 2_500, () => lento);
  await abrir.click();
  const hoja = page.getByRole("dialog", { name: "Agregar pendiente prioritario" });
  await expect(hoja).toBeVisible();
  const campo = hoja.getByLabel("Pendiente", { exact: true });
  await campo.fill("Interconsulta a Cardiología");
  await expect(hoja.locator('[data-renglon="para"]')).toHaveCount(0);
  // Llega la lista (aparece «Para») y lo escrito sigue ahí.
  await expect(hoja.locator('[data-renglon="para"]')).toBeVisible({ timeout: 30_000 });
  lento = false;
  await page.waitForTimeout(500);
  await expect(campo).toHaveValue("Interconsulta a Cardiología");
  // La nota es el último renglón del grupo (m3).
  await expect(hoja.locator("[data-opciones-pendiente] [data-renglon-campo]")).toHaveCount(1);
  // n1: el mismo camino que «Agregar pendiente»: «Tipo» con su lista, sin rápidos.
  await expect(hoja.locator("[data-rapido]")).toHaveCount(0);
  await expect(hoja.locator('[data-renglon="tipo"]')).toBeVisible();
  await ctx.close();
});

test("«¿Quedó hecho?»: «No fue posible: …» sigue marcada al escribir el porqué", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Dialogos Hecho");
  const id = await e.crear("otro", "Hablar con el familiar");
  const ctx = await contexto(browser);
  const page = await entrarPersona(ctx, e.j, e.j.residente);
  // El pendiente simple se completa con un toque (p9); la hoja se abre al dejar evidencia (la
  // tarjeta abierta en Pendientes).
  await page.goto("/pendientes");
  const tarjeta = page.locator(`[data-vigente="${id}"]`);
  await esperarHidratacion(tarjeta.locator("[data-abrir-pendiente]"));
  await tarjeta.locator("[data-abrir-pendiente]").click();
  await tarjeta.locator('[data-evidencia="hoja"]').click();
  const hoja = page.getByRole("dialog", { name: "¿Quedó hecho?" });
  const frase = hoja.getByRole("button", { name: "No fue posible: …" });
  await frase.click();
  await expect(frase).toHaveAttribute("aria-pressed", "true");
  const nota = hoja.getByLabel("Nota del resultado (opcional)");
  await expect(nota).toBeFocused();
  await nota.pressSequentially("está en tomografía");
  await expect(nota).toHaveValue("No fue posible: está en tomografía");
  await expect(frase).toHaveAttribute("aria-pressed", "true");
  // Tocarla otra vez no borra lo escrito.
  await frase.click();
  await expect(nota).toHaveValue("No fue posible: está en tomografía");
  await hoja.locator("[data-cerrar-otro]").click();
  await expect(hoja).toBeHidden();
  await expect
    .poll(() =>
      psql(`select estado || ' · ' || cierre_nota from public.pendientes where id = '${id}'`),
    )
    .toBe("resuelto · No fue posible: está en tomografía");
  await ctx.close();
});

test("«Asignar» del jefe: el interruptor «Prioritario» marca para quien diga «Para», con nota", async ({
  browser,
}) => {
  const e = await escenario("Paciente Prueba Dialogos Asignar");
  const id = await e.crear("rx_torax");
  const ctx = await contexto(browser);
  const page = await entrarJefe(ctx, e.j);
  const f = await ficha(page, e);
  const r = renglon(f, id);
  await esperarHidratacion(r);
  await f.locator(`[data-asignar-pendiente="${id}"]`).click();
  const hoja = page.getByRole("dialog", { name: /Tele de tórax/ });
  await expect(hoja.locator("[data-hoja-asignar]")).toBeVisible();
  // «Para» abre solo: elegir sigue siendo de un toque.
  await hoja.getByRole("radio", { name: /R1 Dos/ }).click();
  await expect(hoja.locator('[data-renglon="para"] [data-valor]')).toContainText("R1 Dos");
  const interruptor = hoja.getByRole("switch", { name: /^Prioritario/ });
  await expect(interruptor).not.toBeChecked();
  await interruptor.check();
  await hoja.getByLabel("Nota (opcional)").fill("antes del pase");
  const boton = hoja.locator("[data-asignar]");
  await expect(boton).toHaveText("Marcar prioritario");
  await boton.click();
  await expect(hoja).toBeHidden();
  await expect(page.getByText(/Tienes 1 prioritario abierto/)).toBeVisible();
  const dosId = await idDe(e.j.servicioId, e.dos);
  await expect
    .poll(() =>
      psql(
        `select coalesce(nota, '-') from public.pendiente_prioridades where pendiente_id = '${id}'`,
      ),
    )
    .toBe("antes del pase");
  await expect
    .poll(() =>
      psql(`select asignada_a from public.pendiente_asignaciones
             where pendiente_id = '${id}' and retirada_en is null`),
    )
    .toBe(dosId);
  await ctx.close();
});

// ── Capturas de los 9 diálogos ──────────────────────────────────────────────────
const VISTAS = [
  { nombre: "ipad", viewport: { width: 820, height: 1180 } },
  { nombre: "375", viewport: { width: 375, height: 812 } },
] as const;

test.describe("capturas m3", () => {
  test.skip(!CAPTURAS, "solo con CAPTURAS_M3=1");

  for (const vista of VISTAS)
    for (const tema of ["light", "dark"] as const)
      test(`diálogos del piso · ${vista.nombre} · ${tema}`, async ({ browser }) => {
        mkdirSync(DIR, { recursive: true });
        const e = await escenario("Paciente Prueba Dialogos");
        const d = await dispositivoDe(e.j.servicioId, e.j.residente);
        const otro = await e.crear("otro", "Hablar con el familiar");
        const tele = await e.crear("rx_torax");
        const transfundir = await e.crear("transfundir");
        const vpo = await e.crear("vpo");
        for (const x of [transfundir, vpo]) {
          const s = await d.schema("app").rpc("fn_pendiente_solicitar", { p_pendiente: x });
          if (s.error) throw new Error(`solicitar: ${s.error.message}`);
        }
        const serie = await d.schema("app").rpc("fn_serie_crear", {
          p_estancia: e.estanciaId,
          p_tipo: "curacion",
          p_frecuencia: "diario",
        } as never);
        if (serie.error) throw new Error(`serie: ${serie.error.message}`);
        for (const [n, v, u] of [
          ["NT-proBNP", "1450", "pg/mL"],
          ["Procalcitonina", "0.3", "ng/mL"],
          ["Troponina I", "0.02", "ng/mL"],
          ["Dímero D", "850", "ng/mL"],
        ]) {
          const l = await d.schema("app").rpc("fn_agregar_laboratorio", {
            p_estancia: e.estanciaId,
            p_nombre: n,
            p_valor: v,
            p_unidad: u,
            p_tomado_en: new Date(Date.now() - 3_600_000).toISOString(),
          } as never);
          if (l.error) throw new Error(`laboratorio: ${l.error.message}`);
        }
        const foto = async (page: Page, n: string) => {
          await page.waitForTimeout(700);
          await page.screenshot({ path: `${DIR}/${vista.nombre}-${tema}-${n}.png` });
        };
        const salir = async (page: Page) => {
          await page.keyboard.press("Escape");
          await page.waitForTimeout(400);
        };
        const sinDesborde = async (page: Page) => {
          const ancho = await page.evaluate(() => document.documentElement.scrollWidth);
          expect(ancho).toBeLessThanOrEqual(vista.viewport.width);
          const dialogo = page.getByRole("dialog").last();
          const anchos = await dialogo.evaluate((el) => [el.scrollWidth, el.clientWidth]);
          expect(anchos[0]).toBeLessThanOrEqual(anchos[1] + 1);
        };

        // Jefe: marcar como prioritario y asignar.
        const cj = await contexto(browser, vista.viewport, tema);
        const pj = await entrarJefe(cj, e.j);
        let f = await ficha(pj, e);
        const bandera = f.locator(`[data-marcar-prioritario="${otro}"]`).first();
        await esperarHidratacion(bandera);
        await bandera.click();
        const marcar = pj.getByRole("dialog", { name: "Marcar como prioritario" });
        await expect(marcar.locator('[data-renglon="para"]')).toBeVisible({ timeout: 20_000 });
        await marcar.getByLabel("Nota (opcional)").fill("antes del pase");
        await sinDesborde(pj);
        await foto(pj, "06-marcar-prioritario");
        await marcar.locator('[data-renglon="para"] > button').click();
        await foto(pj, "06-marcar-prioritario-para");
        await salir(pj);
        f = await ficha(pj, e);
        await renglon(f, tele).click();
        const asignar = pj.getByRole("dialog", { name: /Tele de tórax/ });
        await expect(asignar.locator('[data-renglon="para"]')).toBeVisible({ timeout: 20_000 });
        await sinDesborde(pj);
        await foto(pj, "07-asignar");
        await asignar.getByRole("radio", { name: /R1 Dos/ }).click();
        await asignar.getByRole("switch", { name: /^Prioritario/ }).check();
        await asignar.getByLabel("Nota (opcional)").fill("antes del pase");
        await sinDesborde(pj);
        await foto(pj, "07-asignar-prioritario");
        await salir(pj);
        await cj.close();

        // Residente: ¿Quedó hecho?, cierres, serie, laboratorio.
        const cr = await contexto(browser, vista.viewport, tema);
        const pr = await entrarPersona(cr, e.j, e.j.residente);
        // «¿Quedó hecho?» se abre al dejar evidencia (p9): la tarjeta abierta en Pendientes.
        await pr.goto("/pendientes");
        const tarjeta = pr.locator(`[data-vigente="${otro}"]`);
        await esperarHidratacion(tarjeta.locator("[data-abrir-pendiente]"));
        await tarjeta.locator("[data-abrir-pendiente]").click();
        await tarjeta.locator('[data-evidencia="hoja"]').click();
        const hecho = pr.getByRole("dialog", { name: "¿Quedó hecho?" });
        await hecho.getByRole("button", { name: "No fue posible: …" }).click();
        await hecho.getByLabel("Nota del resultado (opcional)").pressSequentially("en tomografía");
        await sinDesborde(pr);
        await foto(pr, "08-quedo-hecho");
        await salir(pr);
        f = await ficha(pr, e);
        await esperarHidratacion(renglon(f, transfundir));
        await renglon(f, transfundir).click();
        const cierreT = pr
          .getByRole("dialog")
          .filter({ has: pr.locator("[data-hoja-cierre]") })
          .last();
        await cierreT.getByRole("button", { name: "2", exact: true }).click();
        await sinDesborde(pr);
        await foto(pr, "09-cierre-transfusion");
        await salir(pr);
        await renglon(f, vpo).click();
        const cierreV = pr
          .getByRole("dialog")
          .filter({ has: pr.locator("[data-hoja-cierre]") })
          .last();
        await cierreV.getByRole("button", { name: "Apto con recomendaciones" }).click();
        await cierreV
          .locator("[data-recomendaciones-texto]")
          .fill("Control de TA antes de pasar a sala");
        await sinDesborde(pr);
        await foto(pr, "10-cierre-valoracion");
        await salir(pr);
        const opciones = f.locator("[data-opciones-serie]").first();
        await opciones.scrollIntoViewIfNeeded();
        await opciones.click();
        await expect(pr.locator("[data-cambiar-serie]")).toBeVisible();
        await sinDesborde(pr);
        await foto(pr, "11-cambiar-serie");
        await salir(pr);
        // Corregir laboratorio: pestaña de estudios y un lab agregado a mano (Escape pudo cerrar
        // la ficha en el teléfono: se vuelve a abrir).
        f = await ficha(pr, e);
        await abrirBloque(f, "laboratorios");
        await f
          .getByRole("region", { name: "Laboratorios" })
          .getByRole("button", { name: /^Troponina I/ })
          .click();
        const corregir = pr.getByRole("dialog", { name: "Corregir laboratorio" });
        await corregir.getByRole("textbox", { name: "Laboratorio" }).fill("");
        await expect(corregir.locator("[data-sugerencias-lab]")).toBeVisible();
        await sinDesborde(pr);
        await foto(pr, "17-corregir-laboratorio");
        await salir(pr);

        // Modo pendientes: «No ahora» (antes del prioritario, que va antes que todo).
        await pr.goto("/pendientes");
        const empezar = pr.locator("[data-empezar]:visible").first();
        await expect(empezar).toBeVisible({ timeout: 20_000 });
        await esperarHidratacion(empezar);
        await empezar.click();
        const noAhora = pr.locator("[data-no-ahora]:visible").first();
        await expect(noAhora).toBeVisible({ timeout: 20_000 });
        await recibeToques(pr);
        await noAhora.click();
        const hoja = pr.locator("[data-hoja-no-ahora]");
        await hoja.getByRole("radio", { name: "Otro", exact: true }).click();
        await hoja.getByLabel("¿Qué pasó?").fill("lo están bañando");
        await foto(pr, "13-no-ahora");
        await salir(pr);

        // No se pudo (prioritario): marcado para el residente, «Voy yo» → «No se pudo».
        const c = clienteAnonimo();
        await c.auth.signInWithPassword({ email: e.j.correo, password: e.j.contrasena });
        const m = await c.schema("app").rpc("fn_prioridad_marcar", {
          p_pendiente: tele,
          p_para: await idDe(e.j.servicioId, e.j.residente),
        });
        if (m.error) throw new Error(`marcar: ${m.error.message}`);
        await pr.goto("/hoy");
        const enterado = pr.getByRole("button", { name: "Enterado" });
        await expect(enterado).toBeVisible({ timeout: 20_000 });
        await esperarHidratacion(enterado);
        await enterado.click();
        const franja = pr.locator("[data-franja-prioritarios]");
        await franja.getByRole("button", { name: "Voy yo" }).click();
        await expect(franja.getByRole("button", { name: "Hecho" })).toBeEnabled();
        await recibeToques(pr);
        await franja.getByRole("button", { name: "No se pudo" }).click();
        const noSePudo = pr.getByRole("dialog", { name: "No se pudo" });
        await noSePudo.getByRole("radio", { name: "Falta material o insumo" }).click();
        await sinDesborde(pr);
        await foto(pr, "12-no-se-pudo");
        await cr.close();
      });
});
