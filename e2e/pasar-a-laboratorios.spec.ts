import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { textoDePdf } from "./apoyo/impresion";
import { pacienteEn } from "./apoyo/salidas";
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
import { abrirBloque } from "./apoyo/tarjeta";

/**
 * Pedido 98, segunda parte (Ángel, 26 dic: «Sí, propuesta 3»): lo que ya se había cerrado como texto se ve donde se
 * buscan los laboratorios, dice que no cuenta para los avisos y lo pasa una persona, eligiendo el día. Al pasarlo
 * detiene igual que uno nuevo. Datos ficticios. Con CAPTURAS_98=<carpeta> guarda además las capturas.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 300_000 });

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1280, height: 900 };
const CARPETA = process.env.CAPTURAS_98;
if (CARPETA) mkdirSync(CARPETA, { recursive: true });

const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error(`id inválido: ${x}`);
  return x;
};
const estado = (e: string) => psql(`select estado from public.estancias where id = '${uuid(e)}'`);
const corregir = (e: string) =>
  psql(`select count(*) from public.pendientes where estancia_id = '${uuid(e)}'
         and estado = 'abierto' and descripcion like 'Corregir%'`);

/** Lo que se hace «por fuera», en otro celular: entrar en el navegador cierra la sesión de antes. */
const OTRO = { nombre: "Residente Dos Prueba", grado: "R1", guardia: "A" };

interface Caso {
  j: Jefatura;
  estanciaId: string;
  nombre: string;
  rpc: (nombre: string, args: Record<string, unknown>) => Promise<unknown>;
}

/** Protocolo completo y normal de ayer; solo le falta la VPO, ya pedida. */
async function sembrar(nombre: string): Promise<Caso> {
  const j = await sembrarJefatura({ otrosResidentes: [OTRO] });
  const rpc = async (n: string, args: Record<string, unknown>) => {
    const r = await d.schema("app").rpc(n as never, args as never);
    if (r.error) throw new Error(`${n}: ${r.error.message}`);
    return r.data as unknown;
  };
  const p = await pacienteEn(j as never, {
    nombre,
    quien: OTRO.nombre,
    cie10: "S72.0",
    cama: "201",
    protocolo: true,
    ingresoHaceHoras: 30,
  });
  const e = uuid(p.estanciaId);
  const d = await dispositivoDe(j.servicioId, OTRO.nombre);
  await rpc("fn_capturar_laboratorios", {
    p_estancia: e,
    p_hb: 13,
    p_tp_seg: 12,
    p_plaquetas: 250000,
    p_glucosa: 100,
    p_tomado_en: new Date(Date.now() - 26 * 3_600_000).toISOString(),
    p_contexto: "prequirurgico",
    p_clave_idempotencia: randomUUID(),
  });
  for (const id of psql(
    `select coalesce(string_agg(id::text, ','), '') from public.pendientes where estancia_id = '${e}'
      and estado = 'abierto' and tipo::text in ('ecg', 'rx_torax', 'rx_lesion')`,
  )
    .split(",")
    .filter(Boolean))
    await rpc("fn_resolver_pendiente", { p_pendiente: id, p_nota: "Ya está" });
  await rpc("fn_capturar_valoracion", {
    p_estancia: e,
    p_tipo: "vpa",
    p_resultado: "apto",
    p_clave_idempotencia: randomUUID(),
  });
  await rpc("fn_pendiente_solicitar", { p_pendiente: abierto(e, "vpo") });
  return { j, estanciaId: e, nombre, rpc };
}

const abierto = (e: string, tipo: string) =>
  psql(`select coalesce((select id::text from public.pendientes where estancia_id = '${uuid(e)}'
         and tipo = '${tipo}' and estado = 'abierto' order by creado_en desc limit 1), '')`);

async function entrar(
  browser: Browser,
  c: Caso,
  viewport: { width: number; height: number },
  persona: string,
): Promise<Page> {
  const telefono = viewport.width < 900;
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: CARPETA ? 2 : 1,
    hasTouch: telefono,
    isMobile: telefono,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(`/e/${await crearEnlacePersona(c.j.servicioId, persona)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 30_000 });
  await page.waitForLoadState("load");
  return page;
}

async function foto(page: Page, nombre: string) {
  if (!CARPETA) return;
  const ancho = page.viewportSize()?.width;
  for (const tema of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: tema });
    await page.waitForTimeout(500);
    await page.screenshot({
      path: `${CARPETA}/${ancho}-${nombre}-${tema === "light" ? "claro" : "oscuro"}.png`,
    });
  }
  await page.emulateMedia({ colorScheme: "light" });
}

async function ficha(page: Page, c: Caso): Promise<Locator> {
  await page.goto(`/censo?paciente=${c.estanciaId}`);
  await page.waitForLoadState("load");
  const f = page.getByRole("dialog", { name: c.nombre, exact: true });
  await expect(f).toBeVisible({ timeout: 30_000 });
  return f;
}

/** La VPO apta: con todo normal, el paciente llega a «Listo para programar». */
async function vpoApta(c: Caso) {
  await c.rpc("fn_capturar_valoracion", {
    p_estancia: c.estanciaId,
    p_tipo: "vpo",
    p_resultado: "apto",
    p_clave_idempotencia: randomUUID(),
  });
}

/** Un «Laboratorio» cerrado como se cerraba antes: solo con su texto. La app ya no deja hacerlo. */
async function cerradoComoTexto(c: Caso, pedido: string, nota: string): Promise<string> {
  const r = (await c.rpc("fn_crear_pendiente", {
    p_estancia: c.estanciaId,
    p_tipo: "lab_especial",
    p_descripcion: pedido,
    p_datos: { escrito: true },
  })) as { id: string };
  const id = uuid(r.id);
  psql(`begin;
    set local session_replication_role = replica;
    update public.pendientes set estado = 'resuelto', cierre_decision = 'hecho', cierre_nota = '${nota}',
           cerrado_en = now(), cerrado_por = creado_por where id = '${id}';
    commit;`);
  return id;
}

const hojaDePasar = (page: Page) => page.getByRole("dialog", { name: "Pasar a laboratorios" });
const renglon = (donde: Locator | Page, pendiente: string) =>
  donde.locator(`[data-lab-en-texto="${pendiente}"]`).filter({ visible: true }).first();

for (const tam of [TELEFONO, ESCRITORIO]) {
  test.describe(`a ${tam.width}`, () => {
    test("una glucosa de 260 cerrada como texto se ve, se pasa en tres toques y detiene", async ({
      browser,
    }) => {
      const c = await sembrar("Paciente Prueba Texto Viejo");
      const id = await cerradoComoTexto(c, "Glucosa", "Glucosa 260 mg/dL");
      await vpoApta(c);
      // Como texto no detiene: por eso hay que decirlo.
      expect(estado(c.estanciaId)).toBe("listo_para_programar");

      const page = await entrar(browser, c, tam, c.j.residente);
      const labs = await abrirBloque(await ficha(page, c), "laboratorios");
      await expect(labs).toContainText("Anotados como texto");
      await expect(labs).toContainText("No cuentan para los avisos hasta pasarlos a laboratorios.");
      await expect(renglon(labs, id)).toContainText("Glucosa 260 mg/dL");
      await renglon(labs, id).scrollIntoViewIfNeeded();
      await foto(page, "ficha-antes");

      // Sin día no se guarda.
      await renglon(labs, id)
        .getByRole("button", { name: /^Pasar a laboratorios/ })
        .click();
      const hoja = hojaDePasar(page);
      await expect(hoja.locator('[data-renglon="glucosa"] input')).toHaveValue("260");
      await expect(hoja.getByRole("radio", { checked: true })).toHaveCount(0);
      await hoja.getByRole("button", { name: "Guardar", exact: true }).click();
      await expect(hoja.getByRole("alert")).toHaveText("Elige el día en que se tomó la muestra");
      await foto(page, "pasar-uno");
      await hoja.locator("[data-dia-toma]").first().click();
      await hoja.getByRole("button", { name: "Guardar", exact: true }).click();
      await expect(hoja).toBeHidden({ timeout: 30_000 });

      await expect.poll(() => corregir(c.estanciaId)).toBe("1");
      expect(estado(c.estanciaId)).not.toBe("listo_para_programar");
      await expect(renglon(labs, id)).toHaveCount(0);
      await expect(labs).toContainText(/(?<!\d)260(?!\d)/);
      await foto(page, "ficha-despues");

      // «Deshacer» regresa exactamente eso.
      await page
        .getByRole("button", { name: /Deshacer/ })
        .filter({ visible: true })
        .first()
        .click();
      await expect.poll(() => corregir(c.estanciaId)).toBe("0");
      await expect.poll(() => estado(c.estanciaId)).toBe("listo_para_programar");
      await expect(renglon(page, id)).toContainText("Glucosa 260 mg/dL");
      await page.context().close();
    });

    test("varios estudios: se confirma cada uno y lo demás se queda como texto", async ({
      browser,
    }) => {
      const c = await sembrar("Paciente Prueba Varios Textos");
      const id = await cerradoComoTexto(
        c,
        "Labs de control",
        "Glucosa 260 mg/dL, Hb 8.5, proBNP 1450 pg/mL",
      );
      const page = await entrar(browser, c, tam, c.j.residente);
      await page.goto(`/hoy/pase?paciente=${c.estanciaId}&filtro=todos`);
      const tarjeta = page.getByRole("article", { name: new RegExp(c.nombre) }).first();
      await expect(tarjeta).toBeVisible({ timeout: 30_000 });
      if (tam.width < 900) await tarjeta.getByRole("tab", { name: "Resultados" }).click();
      await expect(renglon(tarjeta, id)).toBeVisible({ timeout: 20_000 });
      await renglon(tarjeta, id).scrollIntoViewIfNeeded();
      await foto(page, "pase-antes");
      await renglon(tarjeta, id)
        .getByRole("button", { name: /^Pasar a laboratorios/ })
        .click();
      const hoja = hojaDePasar(page);
      await hoja.locator("[data-dia-toma]").first().click();
      await hoja.getByRole("button", { name: "Guardar", exact: true }).click();
      await expect(hoja.getByRole("alert")).toHaveText("Confirma al menos un resultado");
      await hoja.getByRole("button", { name: "Confirmar Glucosa 260 mg/dL" }).click();
      await hoja.getByRole("button", { name: "Confirmar proBNP 1450 pg/mL" }).click();
      await foto(page, "pasar-varios");
      await hoja.getByRole("button", { name: "Guardar", exact: true }).click();
      await expect(hoja).toBeHidden({ timeout: 30_000 });
      // Queda solo lo que no se confirmó.
      const queda = renglon(tarjeta, id);
      await expect(queda).toContainText("Hb 8.5", { timeout: 20_000 });
      await expect(queda).not.toContainText("260");
      await expect(queda).not.toContainText("proBNP");
      await expect(tarjeta).toContainText(/1,?450/);
      expect(corregir(c.estanciaId)).toBe("1");
      await foto(page, "pase-despues");
      await page.context().close();
    });
  });
}

test("en el histórico y su PDF solo se ve; al egresado ya no se le pasa", async ({ browser }) => {
  const c = await sembrar("Paciente Prueba Texto Egresado");
  const id = await cerradoComoTexto(c, "Troponina", "Troponina 0.8 ng/mL");
  const page = await entrar(browser, c, ESCRITORIO, c.j.residente);
  const f = await ficha(page, c);
  await abrirBloque(f, "laboratorios");
  await f.getByRole("button", { name: /^Histórico de laboratorios/ }).click();
  const historico = page.getByRole("dialog", { name: "Histórico de laboratorios" });
  await expect(renglon(historico, id)).toContainText("Troponina 0.8 ng/mL");
  await expect(historico.getByRole("button", { name: /^Pasar a laboratorios/ })).toHaveCount(0);
  await renglon(historico, id).scrollIntoViewIfNeeded();
  await foto(page, "historico");
  const pdf = await page.request.get(
    `/api/laboratorios/historico/impreso?estancia=${c.estanciaId}`,
  );
  expect(pdf.status()).toBe(200);
  expect(await textoDePdf(await pdf.body())).toMatch(/Anotados como texto/);

  await c.rpc("fn_egresar_censo", {
    p_estancia: c.estanciaId,
    p_pendientes: "no_aplican",
    p_tipo: "alta",
    p_medio: "propios_medios",
  });
  await expect(
    c.rpc("fn_pasar_a_laboratorios", {
      p_pendiente: id,
      p_tomado_en: new Date().toISOString(),
      p_clave_idempotencia: randomUUID(),
      p_fijos: {},
      p_otros: [{ nombre: "Troponina", valor: "0.8", unidad: "ng/mL", de: "Troponina 0.8 ng/mL" }],
    }),
  ).rejects.toThrow(/ya egresó del censo/);
  expect(
    psql(`select count(*) from public.laboratorios_del_texto where pendiente_id = '${id}'`),
  ).toBe("0");
  await page.context().close();
});
