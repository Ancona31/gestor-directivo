import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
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

/**
 * Pendientes (u3 + p3; 0575, 0976; docs/especificacion/origen/pendientes-de-hoy.md): UNA lista para
 * todos los roles (p3: sin «Quedó de ayer» aparte; cada renglón dice qué guardia lo dejó). Nació
 * como la hoja de lo que salió hoy. Un toque desde Resumen de piso y desde el final del pase;
 * por cama (en el celular, tarjetas que se deslizan), lo hecho y lo cancelado plegados al pie;
 * marcar hecho con el círculo (la acción de siempre); el médico de base y el jefe la ven en `/pendientes`; vacía, «No hay pendientes»; y la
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
    await esperarHidratacion(enterado);
    await enterado.click();
    await expect(enterado).toBeHidden();
  }
}

async function tocar(l: Locator) {
  await expect(l).toBeVisible();
  await l.click();
}

/**
 * Elige un filtro (Todos, Míos, Prioritarios): vive en el estado del cliente. Un clic que llega
 * antes de que React hidrate el botón se pierde (el botón toma el foco, pero el filtro no cambia),
 * así que se espera la hidratación y se confirma con `aria-pressed`; si aun así no tomó, se repite.
 */
async function elegirFiltro(page: Page, valor: "todos" | "mios" | "prioritarios") {
  const boton = page.locator(`[data-filtro="${valor}"]`);
  await esperarHidratacion(boton);
  await expect(async () => {
    if ((await boton.getAttribute("aria-pressed")) !== "true") await boton.click();
    await expect(boton).toHaveAttribute("aria-pressed", "true", { timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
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

  // p3: una sola lista; lo de ayer va con lo demás y dice qué guardia lo dejó. En el celular, una
  // tarjeta por cama (carrusel); lo hecho y lo que ya no aplica, plegado al pie de su tarjeta.
  await expect(page.locator("[data-avance]")).toContainText("Avance de la guardia");
  await expect(page.locator("[data-pedido-hoy]")).toHaveCount(3);
  await expect(renglon(page, "Solicitar placa de control")).toContainText(/Guardia/);
  await expect(renglon(page, "Hablar con la familia")).toContainText("Pidió");
  const tarjeta = (cama: string) =>
    page.locator(`[data-tarjeta-cama][data-grupo-hoy="${p.estancias[cama]}"]`);
  // Plegar y desplegar es estado del cliente: antes de hidratar, el toque se pierde.
  await esperarHidratacion(tarjeta("303").locator("[data-plegados]"));
  await tocar(tarjeta("303").locator("[data-plegados]"));
  await page.waitForTimeout(350); // lo recién abierto espera 0.3 s
  await expect(renglon(page, "Curación de herida")).toHaveAttribute("data-situacion", "no_aplica");
  // La tarjeta lleva a la ficha del paciente.
  await expect(tarjeta("301").locator("[data-abrir-ficha]")).toHaveAttribute(
    "href",
    new RegExp(`/censo\\?paciente=${p.estancias["301"]}`),
  );
  await foto(page, "390-1-lista");

  // Hecho con el círculo del renglón: el pendiente simple es un toque (p9), sin hoja.
  await tocar(renglon(page, "Hablar con la familia").locator("[data-completar]"));
  await expect(page.locator("[data-hoja-otro]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Deshacer" })).toBeVisible();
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
  // La 301 quedó completa: lo hecho, plegado en «1 hecho».
  await expect(tarjeta("301").locator("[data-todo-hecho]")).toContainText("Todo hecho");
  await esperarHidratacion(tarjeta("301").locator("[data-plegados]"));
  await tocar(tarjeta("301").locator("[data-plegados]"));
  await page.waitForTimeout(350); // lo recién abierto espera 0.3 s
  await expect(renglon(page, "Hablar con la familia")).toHaveAttribute("data-situacion", "hecho");
  await expect(renglon(page, "Hablar con la familia").locator("[data-cierre-hoy]")).toContainText(
    "Hecho",
  );
  // La evidencia no se pierde (p9): la tarjeta de lo hecho agrega la nota después del cierre.
  await tocar(renglon(page, "Hablar con la familia").locator("[data-abrir-pendiente]"));
  await page.waitForTimeout(350); // lo recién abierto espera 0.3 s
  await tocar(renglon(page, "Hablar con la familia").locator('[data-evidencia="hecho"]'));
  await tocar(
    page
      .getByRole("dialog", { name: "Agregar evidencia" })
      .getByRole("button", { name: "Agregar nota" }),
  );
  const nota = page.locator("[data-hoja-nota-evidencia]");
  await nota.locator("input").fill("Se habló con la hija");
  await tocar(page.locator("[data-guardar-nota]"));
  await expect
    .poll(
      () =>
        psql(
          `select g.texto from public.pendiente_resultados_agregados g
             join public.pendientes p on p.id = g.pendiente_id
            where p.servicio_id = '${uuid(p.j.servicioId)}' and p.descripcion = 'Hablar con la familia'`,
        ),
      { timeout: 20_000 },
    )
    .toBe("Se habló con la hija");
  // Por cama, en orden de cama.
  await expect(page.locator("[data-tarjeta-cama]").first()).toHaveAttribute(
    "data-grupo-hoy",
    p.estancias["301"],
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
  // En el celular, dentro del botón de impresora: «Compartir PDF» → «Imprimir» (los pendientes).
  await tocar(page.getByRole("button", { name: "Imprimir y compartir" }));
  await tocar(page.getByRole("menuitem", { name: "Compartir PDF" }));
  await tocar(page.locator("[data-imprimir-hoy]"));
  await expect(page.locator("[data-vista-previa]")).toBeVisible();
  await expect(page.locator("[data-imprimir-modal]")).toBeEnabled({ timeout: 20_000 });
  await expect(page.locator("[data-vista-previa]")).not.toHaveAttribute("aria-busy", "true");
  await foto(page, "390-3-imprimir");
  await page.context().close();
});

test("celular: se desliza a la siguiente cama y se completa con un toque", async ({ browser }) => {
  const p = await piso(["301", "302"]);
  await pedir(p, "301", "Revisar férula");
  const d = await dispositivoDe(p.j.servicioId, p.j.residente);
  const { error } = await d.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: p.estancias["302"],
    p_tipo: "curacion",
    p_descripcion: null,
  } as never);
  if (error) throw new Error(`pendiente: ${error.message}`);
  const page = await entrar(browser, p, p.j.residente);
  await page.goto("/pendientes");
  await expect(page.locator("[data-donde]")).toContainText("1 de 2");
  await esperarHidratacion(page.locator("[data-cama-siguiente]"));
  await tocar(page.locator("[data-cama-siguiente]"));
  await expect(page.locator("[data-donde]")).toContainText("302");
  const curacion = page
    .locator(`[data-grupo-hoy="${p.estancias["302"]}"] [data-pedido-hoy]`)
    .filter({ hasText: "Curación" });
  await expect(curacion).toBeInViewport();
  await tocar(curacion.locator("[data-completar]"));
  await expect(page.getByRole("button", { name: "Deshacer" })).toBeVisible();
  await expect(page.locator("[data-avance]")).toContainText("1 de 2");
  await expect
    .poll(
      () =>
        psql(
          `select estado from public.pendientes where estancia_id = '${uuid(p.estancias["302"])}'
              and tipo = 'curacion' order by creado_en desc limit 1`,
        ),
      { timeout: 20_000 },
    )
    .toBe("resuelto");
  await page.context().close();
});

test("un toque desde el final del pase de visita", async ({ browser }) => {
  const p = await piso(["301"]);
  await pedir(p, "301", "Revisar herida");
  const page = await entrar(browser, p, p.j.residente);
  await page.goto("/hoy/pase");
  await esperarHidratacion(page.getByRole("button", { name: "Paciente siguiente" }));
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
  await expect(base.locator('[data-filtro="mios"]')).toHaveAttribute("aria-pressed", "true");
  await expect(base.locator("[data-pedido-hoy]")).toHaveCount(1);
  await elegirFiltro(base, "todos");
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
  // En escritorio, los tres botones a la vista: «Compartir PDF» → «Imprimir» (los pendientes).
  await esperarHidratacion(jefe.locator('[data-documento="compartir"]'));
  await tocar(jefe.locator('[data-documento="compartir"]'));
  await tocar(jefe.locator("[data-imprimir-hoy]"));
  await expect(jefe.locator("[data-imprimir-modal]")).toBeEnabled({ timeout: 20_000 });
  await expect(jefe.locator("[data-vista-previa]")).not.toHaveAttribute("aria-busy", "true");
  await foto(jefe, "1280-3-imprimir");
  await jefe.context().close();
});

test("celular: al pasar de cama no regresa a la de antes, y dos toques seguidos avanzan dos", async ({
  browser,
}) => {
  const p = await piso(["301", "302", "303"]);
  for (const cama of ["301", "302", "303"]) await pedir(p, cama, "Revisar férula");
  const page = await entrar(browser, p, p.j.residente);
  await page.goto("/pendientes");
  const donde = page.locator("[data-donde]");
  await expect(donde).toContainText("1 de 3");
  const siguiente = page.locator("[data-cama-siguiente]");
  await esperarHidratacion(siguiente);
  const pasos = await siguiente.evaluate(async (boton) => {
    const lugar = document.querySelector("[data-donde]")!;
    const leer = () => /(\d) de 3/.exec(lugar.textContent ?? "")?.[1];
    const pasos = [leer()];
    const ojo = new MutationObserver(() => {
      if (pasos.at(-1) !== leer()) pasos.push(leer());
    });
    ojo.observe(lugar, { subtree: true, childList: true, characterData: true });
    (boton as HTMLButtonElement).click();
    await new Promise((ok) => setTimeout(ok, 90));
    (boton as HTMLButtonElement).click();
    await new Promise((ok) => setTimeout(ok, 1500));
    ojo.disconnect();
    return pasos;
  });
  expect(pasos).toEqual(["1", "2", "3"]);
  await expect(page.locator(`[data-grupo-hoy="${p.estancias["303"]}"]`)).toBeInViewport();

  // Girarlo en el camino: la cama que dice es la que se ve.
  const tamano = page.viewportSize()!;
  await page
    .getByRole("button", { name: "Cama anterior" })
    .evaluate((x) => (x as HTMLButtonElement).click());
  await page.setViewportSize({ width: tamano.width + 120, height: tamano.height });
  await expect(donde).toContainText("2 de 3");
  await page.waitForTimeout(800);
  await expect(donde).toContainText("2 de 3");
  await expect(page.locator(`[data-grupo-hoy="${p.estancias["302"]}"]`)).toBeInViewport({
    ratio: 0.7,
  });
  await page.context().close();
});
