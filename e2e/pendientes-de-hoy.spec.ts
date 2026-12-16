import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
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
 * Pendientes (u3 + p3; 0575, 0976; docs/especificacion/origen/pendientes-de-hoy.md): UNA lista para
 * todos los roles (p3: sin «Quedó de ayer» aparte; cada renglón dice qué guardia lo dejó). Nació
 * como la hoja de lo que salió hoy. Un toque desde Resumen de piso y desde el final del pase;
 * agrupado por cama, lo hecho palomeado y lo cancelado distinto; marcar hecho con la acción de
 * siempre; el médico de base y el jefe la ven en `/pendientes`; vacía, «No hay pendientes»; y la
 * hoja en PDF. Nada depende de la hora: lo de «ayer» se corre 24 h atrás (siempre es el día de guardia
 * anterior). Datos ficticios. Con CAPTURAS_U3=1 deja las capturas en docs/capturas/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1280, height: 860 };
const CAPTURAS = resolve("docs/capturas/u3-pendientes-de-hoy");

const nss = () => `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};

interface Piso {
  j: Jefatura;
  sufijo: string;
  estancias: Record<string, string>;
}

/** Servicio nuevo con pacientes en las camas dadas; lo que el ingreso deja solo, cancelado. */
async function piso(camas: string[]): Promise<Piso> {
  const sufijo = Math.random().toString(16).slice(2, 8);
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const estancias: Record<string, string> = {};
  const nombres = ["Ana Pérez Ruiz", "Bruno Díaz Mena", "Carla Soto Vega", "Darío Luna Cano"];
  for (const [i, cama] of camas.entries()) {
    const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `${nombres[i % nombres.length]} ${sufijo}`,
      p_via_ingreso: "urgencias",
      p_nss: nss(),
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
    estancias[cama] = (data as { estancia_id: string }).estancia_id;
  }
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(),
               cierre_decision = 'no_aplica'
         where servicio_id = '${uuid(j.servicioId)}' and estado = 'abierto'`);
  return { j, sufijo, estancias };
}

async function pedir(p: Piso, cama: string, descripcion: string): Promise<string> {
  const d = await dispositivoDe(p.j.servicioId, p.j.residente);
  const { data, error } = await d.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: p.estancias[cama],
    p_tipo: "otro",
    p_descripcion: descripcion,
  } as never);
  if (error) throw new Error(`pendiente: ${error.message}`);
  return uuid((data as { id: string }).id);
}

/** Lo pedido 24 h antes: siempre cae en el día de guardia anterior (07:00 a 07:00). */
function delDiaAnterior(id: string) {
  psql(`set session_replication_role = replica;
        update public.pendientes set creado_en = creado_en - interval '24 hours',
               nacio_en = nacio_en - interval '24 hours',
               proceso_desde = proceso_desde - interval '24 hours'
         where id = '${uuid(id)}';`);
}

async function entrar(browser: Browser, p: Piso, nombre: string, viewport = TELEFONO) {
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
  await page.goto(`/e/${await crearEnlacePersona(p.j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await sinAviso(page);
  return page;
}

async function entrarJefe(browser: Browser, p: Piso, viewport = ESCRITORIO) {
  const ctx = await browser.newContext({
    viewport,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(p.j.correo);
  await page.getByLabel("Contraseña").fill(p.j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return page;
}

async function sinAviso(page: Page) {
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) {
    await enterado.click();
    await expect(enterado).toBeHidden();
  }
}

async function tocar(l: Locator) {
  await expect(l).toBeVisible();
  await l.click();
}

async function foto(page: Page, nombre: string) {
  if (!process.env.CAPTURAS_U3) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.jpg`, type: "jpeg", quality: 80 });
}

const renglon = (page: Page, texto: string) =>
  page.locator("[data-pedido-hoy]").filter({ hasText: texto });

test("residente: desde Resumen, la lista por cama, hecho palomeado, cancelado aparte y lo de ayer con su guardia", async ({
  browser,
}) => {
  const p = await piso(["301", "302", "303"]);
  await pedir(p, "301", "Hablar con la familia");
  await pedir(p, "302", "Retirar sonda");
  const cancelado = await pedir(p, "303", "Curación de herida");
  const ayer = await pedir(p, "302", "Solicitar placa de control");
  delDiaAnterior(ayer);
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(),
               cierre_decision = 'no_aplica', cierre_nota = 'Ya no se necesita'
         where id = '${cancelado}'`);

  const page = await entrar(browser, p, p.j.residente);
  await foto(page, "390-0-resumen");
  // Un toque desde Resumen de piso.
  await tocar(page.locator("[data-acceso-pendientes-de-hoy]:visible"));
  await expect(page).toHaveURL(/\/pendientes$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Pendientes", exact: true })).toBeVisible();

  // p3: una sola lista; lo de ayer va con lo demás y dice qué guardia lo dejó.
  const hoy = page.locator('[data-seccion-hoy="lista"]');
  await expect(hoy.locator("[data-pedido-hoy]")).toHaveCount(4);
  await expect(renglon(page, "Solicitar placa de control")).toContainText(/Guardia/);
  await expect(renglon(page, "Curación de herida")).toHaveAttribute("data-situacion", "no_aplica");
  await expect(renglon(page, "Hablar con la familia")).toContainText("Pidió");
  // El renglón lleva a la ficha del paciente.
  await expect(
    hoy.locator(`[data-grupo-hoy="${p.estancias["301"]}"] [data-abrir-ficha]`),
  ).toHaveAttribute("href", new RegExp(`/censo\\?paciente=${p.estancias["301"]}`));
  await foto(page, "390-1-lista");

  // Hecho con la acción de siempre del renglón (la del censo).
  const fila = renglon(page, "Hablar con la familia");
  await tocar(fila.locator("[data-accion-hoy]"));
  // «Otro» se cierra diciendo cómo (la hoja de siempre del piso).
  const hoja = page.locator("[data-hoja-otro]");
  await hoja.locator("input").fill("Se habló con la hija");
  await tocar(page.locator("[data-cerrar-otro]"));
  await expect(fila).toHaveAttribute("data-situacion", "hecho");
  await expect
    .poll(
      () =>
        psql(
          `select estado from public.pendientes where servicio_id = '${uuid(p.j.servicioId)}'
              and descripcion = 'Hablar con la familia' order by creado_en desc limit 1`,
        ),
      { timeout: 20_000 },
    )
    .toBe("resuelto");
  await page.reload();
  await expect(renglon(page, "Hablar con la familia")).toHaveAttribute("data-situacion", "hecho");
  await expect(renglon(page, "Hablar con la familia").locator("[data-cierre-hoy]")).toContainText(
    "Hecho",
  );
  // Lo que falta va arriba: la 302 (abierta) antes que la 301 (hecha) y la 303 (cancelada).
  await expect(hoy.locator("[data-grupo-hoy]").first()).toHaveAttribute(
    "data-grupo-hoy",
    p.estancias["302"],
  );
  await foto(page, "390-2-hecho");

  // La hoja impresa: un PDF del servicio de la sesión.
  const pdf = await page.request.get("/api/pendientes-de-hoy/impreso");
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  if (process.env.CAPTURAS_U3) {
    mkdirSync(CAPTURAS, { recursive: true });
    writeFileSync(`${CAPTURAS}/hoja.pdf`, await pdf.body());
  }
  await tocar(page.locator("[data-imprimir-hoy]"));
  await expect(page.locator("[data-vista-previa]")).toBeVisible();
  await expect(page.locator("[data-imprimir-modal]")).toBeEnabled({ timeout: 20_000 });
  await expect(page.locator("[data-vista-previa]")).not.toHaveAttribute("aria-busy", "true");
  await foto(page, "390-3-imprimir");
  await page.context().close();
});

test("un toque desde el final del pase de visita", async ({ browser }) => {
  const p = await piso(["301"]);
  await pedir(p, "301", "Revisar herida");
  const page = await entrar(browser, p, p.j.residente);
  await page.goto("/hoy/pase");
  await tocar(page.getByRole("button", { name: "Paciente siguiente" }));
  const fin = page.locator("[data-fin-pase]:visible");
  await expect(fin).toBeVisible();
  await foto(page, "390-4-fin-del-pase");
  await tocar(fin.locator("[data-pendientes-de-hoy]"));
  await expect(page).toHaveURL(/\/pendientes$/, { timeout: 20_000 });
  await expect(renglon(page, "Revisar herida")).toBeVisible();
  await page.context().close();
});

test("médico de base y jefe ven la misma lista en /pendientes; vacía dice «No hay pendientes»", async ({
  browser,
}) => {
  const vacio = await piso([]);
  const base0 = await entrar(browser, vacio, vacio.j.medicos[0], ESCRITORIO);
  await base0.goto("/pendientes");
  await expect(base0.locator("[data-hoy-vacio]")).toContainText("No hay pendientes");
  await expect(base0.locator("[data-ir-al-pase]")).toHaveAttribute("href", "/hoy/pase");
  await base0.context().close();

  const p = await piso(["301", "302"]);
  await pedir(p, "301", "Valorar retiro de férula");
  await pedir(p, "302", "Hablar con trabajo social");
  // La 301 es del primer médico de base; la 302, de otro.
  for (const [cama, medico] of [
    ["301", p.j.medicos[0]],
    ["302", p.j.medicos[1]],
  ] as const) {
    psql(`set session_replication_role = replica;
          update public.estancias e set medico_tratante_id = m.id
            from public.personal m
           where e.id = '${uuid(p.estancias[cama])}' and m.servicio_id = e.servicio_id
             and m.nombre_completo = '${medico.replace(/'/g, "''")}';`);
  }
  const base = await entrar(browser, p, p.j.medicos[0], ESCRITORIO);
  await base.goto("/pendientes");
  await expect(base.getByRole("heading", { name: "Pendientes", exact: true })).toBeVisible();
  // El médico de base con pacientes propios abre en «Míos»; el resto, a un toque («Todos»).
  await expect(base.locator("[data-pedido-hoy]")).toHaveCount(1);
  await base
    .locator("label")
    .filter({ hasText: /^Todos/ })
    .click();
  await expect(base.locator("[data-pedido-hoy]")).toHaveCount(2);
  await expect(base.locator("[data-volver-modo]")).toHaveCount(0);
  await foto(base, "1280-1-medico-base");
  await base.context().close();

  const jefe = await entrarJefe(browser, p);
  await jefe.goto("/hoy");
  await expect(jefe.locator("[data-acceso-pendientes-de-hoy]:visible")).toBeVisible();
  await foto(jefe, "1280-0-resumen");
  await jefe.goto("/pendientes");
  await expect(jefe.locator("[data-pedido-hoy]")).toHaveCount(2);
  await foto(jefe, "1280-2-jefe");
  await tocar(jefe.locator("[data-imprimir-hoy]"));
  await expect(jefe.locator("[data-imprimir-modal]")).toBeEnabled({ timeout: 20_000 });
  await expect(jefe.locator("[data-vista-previa]")).not.toHaveAttribute("aria-busy", "true");
  await foto(jefe, "1280-3-imprimir");
  await jefe.context().close();
});
