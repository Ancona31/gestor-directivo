import { randomUUID } from "node:crypto";
import { SEGUNDO_TOQUE_MS } from "../src/componentes/ui/segundo-toque";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { impresiones, simularCompartir, simularImpresora, sinDialogo } from "./apoyo/impresion";
import { fotoDeHoja, usarRecorte } from "./apoyo/recorte";
import { conLaListaDeAntes, sinEnVivo } from "./apoyo/red";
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
 * «No se imprimió» (Ángel, 26 dic; opción A): el navegador no dice si la impresión se canceló, así que
 * la hoja se da por impresa y se puede regresar: en el aviso, en la tarjeta del pendiente y en lo que
 * se imprimió junto. Siempre sale la misma hoja con su folio. Y cerrar mientras se prepara cancela.
 * Datos ficticios; nada depende de la hora del día.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};
/** «vigente 1», «regresada 1, vigente 1»…, en orden. */
const solicitudes = (id: string) =>
  psql(`select coalesce(string_agg(case when deshecha_en is null then 'vigente' else 'regresada' end
                 || ' ' || coalesce(folio::text, '-'), ', ' order by creado_en), 'ninguna')
          from public.pendiente_solicitudes where pendiente_id = '${uuid(id)}'`);
const hojasDe = (id: string) =>
  psql(`select count(*) from public.formatos_emitidos where pendiente_id = '${uuid(id)}'`);

interface Escenario {
  j: Jefatura;
  estancias: Record<string, string>;
  crear: (cama: string, tipo: string, datos?: Datos) => Promise<string>;
}

type Datos = {
  servicio?: string;
  ambito?: string;
  paquetes?: number;
  escrito?: boolean;
  estudios?: string[];
  exige_foto?: boolean;
};
async function escenario(camas: string[]): Promise<Escenario> {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const estancias: Record<string, string> = {};
  for (const cama of camas) {
    const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `Paciente Prueba Sin Salir ${cama}`,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1960OR",
      p_diagnostico_cie10: "S52.5",
      p_diagnostico_texto: "Fractura de radio distal izquierdo",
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
  const crear = async (cama: string, tipo: string, datos?: Datos) => {
    const r = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estancias[cama],
      p_tipo: tipo,
      // La interconsulta lleva siempre su texto.
      ...(datos ? { p_descripcion: datos.servicio, p_datos: datos } : {}),
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
    return (r.data as { id: string }).id;
  };
  return { j, estancias, crear };
}

async function contexto(browser: Browser, guiones: (() => void)[] = []): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  for (const g of [simularImpresora, ...guiones]) await ctx.addInitScript(g);
  return ctx;
}

async function entrar(ctx: BrowserContext, servicioId: string, nombre: string): Promise<Page> {
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(`/e/${await crearEnlacePersona(servicioId, nombre)}`);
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

const renglon = (page: Page, id: string) => page.locator(`[data-vigente="${id}"]:visible`).first();
const circulo = (page: Page, id: string) => renglon(page, id).locator("[data-circulo]");
const aviso = (page: Page) =>
  page.getByRole("status").filter({ has: page.locator("[data-acciones]") });
const cuantasImpresiones = async (page: Page) => (await impresiones(page)).llamadas;
const hojaDe = (page: Page) => page.getByRole("dialog", { name: /Imprimir solicitud ·/ });

/** Imprime el pendiente desde su círculo, en Pendientes. */
async function imprimirUno(page: Page, id: string) {
  await esperarHidratacion(circulo(page, id));
  const antes = await cuantasImpresiones(page);
  await circulo(page, id).click();
  const boton = hojaDe(page).locator("[data-imprimir-formato]");
  await expect(boton).toBeEnabled({ timeout: 45_000 });
  await boton.click();
  await expect.poll(() => cuantasImpresiones(page), { timeout: 45_000 }).toBe(antes + 1);
  await expect(hojaDe(page)).toBeHidden({ timeout: 20_000 });
  await expect(aviso(page)).toContainText("Solicitud impresa");
}

test("una: «No se imprimió» la regresa y vuelve a abrir la impresión con la misma hoja y folio", async ({
  browser,
}) => {
  const e = await escenario(["401"]);
  const id = await e.crear("401", "actualizar_labs");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  await imprimirUno(page, id);
  expect(solicitudes(id)).toBe("vigente 1");
  await expect(aviso(page).getByRole("button", { name: "Abrir el documento" })).toHaveCount(0);
  await capturar(page, "aviso");

  await aviso(page).getByRole("button", { name: "No se imprimió" }).click();
  await expect.poll(() => cuantasImpresiones(page), { timeout: 45_000 }).toBe(2);
  await expect.poll(() => solicitudes(id)).toBe("regresada 1, vigente 1");
  expect(hojasDe(id)).toBe("1");
  // Desde la segunda vez, también el documento: Safari de Mac puede enseñar la impresión en blanco.
  await expect(aviso(page).getByRole("button", { name: "Abrir el documento" })).toBeVisible();

  // Si ahora el navegador no abre la impresión, queda en «Falta pedir» y lo dice. La impresora de la prueba contesta
  // al instante: en el mismo lugar y antes de 0.8 s, sería el segundo de un doble toque y no cuenta.
  await page.waitForTimeout(SEGUNDO_TOQUE_MS + 100);
  await sinDialogo(page, true);
  await aviso(page).getByRole("button", { name: "No se imprimió" }).click();
  await expect(aviso(page)).toContainText("Regresó a «Falta pedir»", { timeout: 45_000 });
  expect(solicitudes(id)).toBe("regresada 1, regresada 1");
  await expect(renglon(page, id)).toContainText("la hoja ya tiene");
  await ctx.close();
});

test("una: «Dejar pendiente» solo la regresa, y después sale con su mismo folio", async ({
  browser,
}) => {
  const e = await escenario(["402"]);
  const id = await e.crear("402", "actualizar_labs");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  await imprimirUno(page, id);
  await aviso(page).getByRole("button", { name: "Dejar pendiente" }).click();
  await expect.poll(() => solicitudes(id)).toBe("regresada 1");
  await expect(page.getByText("Quedó pendiente")).toBeVisible();
  expect(await cuantasImpresiones(page)).toBe(1);
  await expect(renglon(page, id)).toContainText("la hoja ya tiene");

  await circulo(page, id).click();
  await expect(hojaDe(page).locator("[data-cambiar-lo-pedido]")).toBeVisible({ timeout: 45_000 });
  const boton = hojaDe(page).locator("[data-imprimir-formato]");
  await expect(boton).toBeEnabled({ timeout: 45_000 });
  await boton.click();
  await expect.poll(() => solicitudes(id), { timeout: 45_000 }).toBe("regresada 1, vigente 1");
  expect(hojasDe(id)).toBe("1");
  await ctx.close();
});

test("el aviso: un doble toque cuenta una vez, y ya de vuelta se va solo aunque la pantalla cambie", async ({
  browser,
}) => {
  const e = await escenario(["416"]);
  const id = await e.crear("416", "actualizar_labs");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  await imprimirUno(page, id);
  await page.evaluate(() => {
    const w = window as unknown as { llegaron: number };
    w.llegaron = 0;
    document.addEventListener("click", () => (w.llegaron += 1), true);
  });
  await aviso(page).getByRole("button", { name: "Dejar pendiente" }).dblclick();
  await expect.poll(() => solicitudes(id)).toBe("regresada 1");
  // El segundo no le llegó a nada de lo que está atrás.
  expect(await page.evaluate(() => (window as unknown as { llegaron: number }).llegaron)).toBe(1);
  // Hasta que la pantalla lo enseñe de vuelta: antes, el círculo todavía pregunta si salió la hoja.
  await expect(renglon(page, id)).toContainText("la hoja ya tiene");

  // Entrar en el navegador dejó sin sesión al equipo con el que se sembró: lo nuevo lo pide otra persona.
  const otra = await dispositivoDe(e.j.servicioId);
  await imprimirUno(page, id);
  // La hoja ya cerrada no deja nada «cargando»: eso detenía la puesta al día.
  await expect(page.locator('button[aria-busy="true"]')).toHaveCount(0);
  await page.mouse.move(5, 5);
  await page.mouse.move(9, 9);
  // Llega algo nuevo y la lista se vuelve a dibujar; nadie toca nada más.
  const nuevo = await otra.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: e.estancias["416"],
    p_tipo: "ecg",
  } as never);
  if (nuevo.error) throw new Error(`pendiente: ${nuevo.error.message}`);
  const otro = (nuevo.data as { id: string }).id;
  await expect(aviso(page)).toBeHidden({ timeout: 15_000 });
  await expect(renglon(page, otro)).toBeVisible({ timeout: 30_000 });
  await ctx.close();
});

test("el círculo pregunta los primeros 10 minutos; a los 11 recaba, y la pregunta queda en la tarjeta", async ({
  browser,
}) => {
  const e = await escenario(["403"]);
  const id = await e.crear("403", "actualizar_labs");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  await imprimirUno(page, id);
  await page.reload();
  await expect(renglon(page, id).locator("[data-no-salio]")).toBeVisible({ timeout: 20_000 });
  await esperarHidratacion(circulo(page, id));
  await circulo(page, id).click();
  const panel = renglon(page, id).locator("[data-panel-pendiente]");
  await expect(panel).toContainText("Ya lo recabé");
  await expect(panel.locator("[data-no-se-imprimio]")).toBeVisible();

  psql(`set session_replication_role = replica;
        update public.pendiente_solicitudes
           set desde = desde - interval '11 minutes', creado_en = creado_en - interval '11 minutes'
         where pendiente_id = '${uuid(id)}'`);
  await page.reload();
  await esperarHidratacion(circulo(page, id));
  await expect(renglon(page, id).locator("[data-no-salio]")).toHaveCount(0);
  await renglon(page, id).locator("[data-abrir-pendiente]").click();
  await expect(panel.locator("[data-pregunta-no-salio]")).toBeVisible();
  await panel.locator("[data-dejar-pendiente]").click();
  await expect.poll(() => solicitudes(id)).toBe("regresada 1");
  await ctx.close();
});

test("recién deshecho, con la lista de antes: «No se imprimió» regresa la solicitud del que quedó abierto", async ({
  browser,
}) => {
  const e = await escenario(["417"]);
  const id = await e.crear("417", "ecg");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await sinEnVivo(page);
  await page.goto("/pendientes");
  await imprimirUno(page, id);
  await aviso(page).press("Escape");
  await expect(renglon(page, id).locator("[data-no-salio]")).toBeVisible({ timeout: 20_000 });
  const soltar = await conLaListaDeAntes(page);
  await circulo(page, id).click();
  await renglon(page, id).getByRole("button", { name: "Ya lo recabé" }).click();
  await page.getByRole("button", { name: "Ya está, sin foto" }).click();
  // Ya contestó que la recabó: no se le vuelve a preguntar si salió la hoja.
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Se deshizo" })).toBeVisible();
  const nuevo = psql(`select id from public.pendientes where anterior_id = '${uuid(id)}'`);
  expect(solicitudes(nuevo)).toBe("vigente 1");

  // En la pantalla sigue el renglón con el id de antes: sale la misma hoja y se marca el que quedó abierto.
  await renglon(page, id)
    .locator("[data-no-salio]")
    .getByRole("button", { name: "No se imprimió" })
    .click();
  await expect.poll(() => cuantasImpresiones(page), { timeout: 45_000 }).toBe(2);
  await expect.poll(() => solicitudes(nuevo)).toBe("regresada 1, vigente 1");
  expect(solicitudes(id)).toBe("vigente 1");
  soltar();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(renglon(page, nuevo)).toBeVisible({ timeout: 60_000 });
  await ctx.close();
});

test("laboratorio con foto, recién impreso: contesta una vez si salió la hoja, y tras la foto sigue la captura", async ({
  browser,
}) => {
  const e = await escenario(["418"]);
  const id = await e.crear("418", "lab_especial", {
    servicio: "Hb de control",
    escrito: true,
    estudios: ["hb"],
    exige_foto: true,
  });
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  await imprimirUno(page, id);
  await aviso(page).press("Escape");
  await expect(renglon(page, id).locator("[data-no-salio]")).toBeVisible({ timeout: 20_000 });
  await circulo(page, id).click();
  await renglon(page, id).getByRole("button", { name: "Ya lo recabé" }).click();
  const primero = page.locator("[data-hoja-primero-foto]");
  await expect(primero).toBeVisible();
  const elegir = page.waitForEvent("filechooser");
  await primero.locator("[data-foto-reporte]").click();
  await (
    await elegir
  ).setFiles({ name: "f.jpg", mimeType: "image/jpeg", buffer: await fotoDeHoja(page) });
  await usarRecorte(page);
  await expect(primero).toHaveCount(0, { timeout: 20_000 });
  await expect(
    page.getByRole("dialog", { name: "Capturar laboratorios" }).getByLabel("Hemoglobina"),
  ).toBeVisible();
  await ctx.close();
});

test("donadores recién impresos: primero si salió la hoja y luego cuántos llegaron; a los 11 minutos, directo", async ({
  browser,
}) => {
  const e = await escenario(["415"]);
  const id = await e.crear("415", "donadores", { paquetes: 2 });
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  await imprimirUno(page, id);
  await aviso(page).press("Escape");
  const cuantos = page.getByRole("dialog", { name: "¿Cuántos paquetes llegaron?" });
  await expect(renglon(page, id).locator("[data-no-salio]")).toBeVisible({ timeout: 20_000 });
  await circulo(page, id).click();
  await expect(cuantos).toBeHidden();
  await renglon(page, id).getByRole("button", { name: "Ya lo recabé" }).click();
  await expect(cuantos).toBeVisible();
  await cuantos.getByRole("button", { name: "Cancelar" }).click();

  psql(`set session_replication_role = replica;
        update public.pendiente_solicitudes
           set desde = desde - interval '11 minutes', creado_en = creado_en - interval '11 minutes'
         where pendiente_id = '${uuid(id)}'`);
  await page.reload();
  await esperarHidratacion(circulo(page, id));
  await circulo(page, id).click();
  await cuantos.locator("[data-dejar-pendiente]").click();
  await expect(cuantos).toBeHidden();
  await expect.poll(() => solicitudes(id)).toBe("regresada 1");
  await ctx.close();
});

test("si otra persona ya lo movió, no se toca ni se imprime nada, y dice quién", async ({
  browser,
}) => {
  const e = await escenario(["404"]);
  const id = await e.crear("404", "actualizar_labs");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  await imprimirUno(page, id);
  // El médico de base anotó que no se pudo, desde su equipo.
  psql(`insert into public.pendiente_aplazamientos
          (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id, clase, motivo, creado_en)
        select p.unidad_id, p.servicio_id, p.id, p.estancia_id,
               (select id from public.personal
                 where servicio_id = p.servicio_id and nombre_completo = '${e.j.medicos[0].replace(/'/g, "''")}'),
               'no_se_pudo', 'sin_material', now()
          from public.pendientes p where p.id = '${uuid(id)}'`);
  await aviso(page).getByRole("button", { name: "No se imprimió" }).click();
  await expect(page.getByText("No se cambió nada")).toBeVisible();
  await expect(page.getByText(/ya anotó por qué no se pudo/)).toBeVisible();
  expect(solicitudes(id)).toBe("vigente 1");
  expect(await cuantasImpresiones(page)).toBe(1);
  await ctx.close();
});

test("todas: ninguna, o solo las elegidas, con sus mismos folios", async ({ browser }) => {
  const e = await escenario(["405", "406", "407"]);
  const ids: string[] = [];
  for (const cama of ["405", "406", "407"]) ids.push(await e.crear(cama, "actualizar_labs"));
  const vigentes = () => ids.map((x) => solicitudes(x).split(", ").at(-1)!.split(" ")[0]);
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  const abrir = page.locator('[data-documento="solicitudes"]');
  await esperarHidratacion(abrir);
  await abrir.click();
  await page.locator("[data-imprimir-todas-boton]").click();
  await expect(aviso(page)).toContainText("3 solicitudes impresas", { timeout: 60_000 });
  expect((await impresiones(page)).hojas).toEqual([3]);

  await aviso(page).getByRole("button", { name: "Ninguna se imprimió" }).click();
  await expect.poll(() => cuantasImpresiones(page), { timeout: 45_000 }).toBe(2);
  await expect(aviso(page)).toContainText("3 solicitudes impresas", { timeout: 20_000 });
  expect((await impresiones(page)).hojas).toEqual([3, 3]);
  expect(ids.map(hojasDe)).toEqual(["1", "1", "1"]);

  // Con el aviso ya cerrado: la franja, una sola elegida.
  await aviso(page).press("Escape");
  await page.locator("[data-elegir-cuales]:visible").click();
  const elegir = page.getByRole("dialog", { name: "¿Cuáles no se imprimieron?" });
  await elegir.getByRole("checkbox", { name: /406/ }).click();
  await elegir.locator("[data-imprimir-elegidas]").click();
  await expect
    .poll(async () => (await impresiones(page)).hojas, { timeout: 45_000 })
    .toEqual([3, 3, 1]);
  await expect.poll(() => solicitudes(ids[1]).split(", ").length).toBe(3);
  expect(solicitudes(ids[0]).split(", ")).toHaveLength(2);
  await expect.poll(vigentes).toEqual(["vigente", "vigente", "vigente"]);
  expect(ids.map(hojasDe)).toEqual(["1", "1", "1"]);
  await ctx.close();
});

/** Alguien corrige el diagnóstico en la ficha: la hoja con folio ya no dice lo de hoy. */
const corregirDiagnostico = (estancia: string) =>
  psql(`set session_replication_role = replica;
        update public.estancias set diagnostico_texto = 'Fractura de cúbito y radio izquierdos'
         where id = '${uuid(estancia)}'`);
const haceOnceMinutos = (id: string) =>
  psql(`set session_replication_role = replica;
        update public.pendiente_solicitudes
           set desde = desde - interval '11 minutes', creado_en = creado_en - interval '11 minutes'
         where pendiente_id = '${uuid(id)}'`);
/** Con CAPTURAS=<carpeta>: la misma pantalla en computadora y en teléfono. */
async function capturar(page: Page, nombre: string) {
  if (!process.env.CAPTURAS) return;
  for (const width of [1280, 390]) {
    const height = width === 390 ? 844 : 860;
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${process.env.CAPTURAS}/${nombre}-${width}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 860 });
}
const INTERCONSULTA = { servicio: "Neumología", ambito: "dentro" };

test("todas: la que ya no dice lo de hoy queda aparte; «Usar los datos de hoy» hace otra y la de antes deja de valer", async ({
  browser,
}) => {
  const e = await escenario(["417", "418", "419"]);
  const ids: string[] = [];
  for (const cama of ["417", "418", "419"])
    ids.push(await e.crear(cama, "interconsulta", INTERCONSULTA));
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  const abrir = page.locator('[data-documento="solicitudes"]');
  const hoja = page.getByRole("dialog", { name: "Imprimir solicitudes" });
  const todas = hoja.locator("[data-imprimir-todas-boton]");
  await esperarHidratacion(abrir);
  await abrir.click();
  await todas.click();
  await expect(aviso(page)).toContainText("3 solicitudes impresas", { timeout: 60_000 });
  await aviso(page).getByRole("button", { name: "Dejar pendientes" }).click();
  await expect.poll(() => ids.map(solicitudes).join()).not.toContain("vigente");
  const folio = (id: string) => solicitudes(id).split(" ").at(-1)!;
  const antes = ids.map(folio);

  corregirDiagnostico(e.estancias["418"]);
  await page.reload();
  await esperarHidratacion(abrir);
  await abrir.click();
  await todas.click();
  const aparte = hoja.locator("[data-falta-revisar]");
  await expect(aparte).toContainText(/Falta revisar 1: cama 418, Interconsulta/, {
    timeout: 60_000,
  });
  // Las que no cambiaron salieron con su mismo folio y sin un toque de más.
  expect((await impresiones(page)).hojas).toEqual([2]);
  await expect.poll(() => solicitudes(ids[0])).toBe(`regresada ${antes[0]}, vigente ${antes[0]}`);
  expect(solicitudes(ids[2])).toBe(`regresada ${antes[2]}, vigente ${antes[2]}`);
  expect(solicitudes(ids[1])).toBe(`regresada ${antes[1]}`);

  // Con el aviso todavía puesto: al abrirse la otra hoja se quita, y no tapa lo que hay que leer.
  await expect(aviso(page)).toBeVisible();
  await aparte.getByRole("button", { name: /^Revisar/ }).click();
  const una = hojaDe(page);
  await expect(una).toBeVisible();
  await expect(aviso(page)).toBeHidden();
  await expect(una.locator("[data-hoja-cambio]")).toHaveAttribute(
    "data-hoja-cambio",
    "diagnostico",
    { timeout: 45_000 },
  );
  await expect(una.locator("[data-usar-los-de-hoy]")).toBeEnabled({ timeout: 45_000 });
  await seVeEntero(una.locator("[data-hoja-cambio]"));
  await capturar(page, "revisar");
  await una.locator("[data-usar-los-de-hoy]").click();
  await expect(una).toBeHidden({ timeout: 45_000 });
  await expect.poll(() => solicitudes(ids[1])).toMatch(/^regresada \d+, vigente \d+$/);
  expect(folio(ids[1])).not.toBe(antes[1]);
  expect(ids.map(hojasDe)).toEqual(["1", "2", "1"]);

  // En «Formatos» la de antes ya no se reimprime.
  await page.goto(`/censo?paciente=${e.estancias["418"]}`);
  const f = page.getByRole("dialog", { name: /Paciente Prueba Sin Salir/ });
  const todo = f.getByRole("button", { name: "Abrir todo" });
  await esperarHidratacion(todo);
  await todo.click();
  await f.getByRole("button", { name: /^Formatos/ }).click();
  const formatos = page.getByRole("dialog", { name: "Formatos" });
  await expect(formatos.getByText(/Ya no vale: salió otra con el folio/)).toBeVisible();
  await expect(formatos.getByText("Reimprimir")).toHaveCount(1);
  await ctx.close();
});

/** Nada le queda encima: en el centro y cerca de sus cuatro esquinas, lo que se toca es él. */
const seVeEntero = (l: Locator) =>
  expect
    .poll(() =>
      l.evaluate((el) => {
        const c = el.getBoundingClientRect();
        const puntos = [
          [0.5, 0.5],
          [0.1, 0.2],
          [0.9, 0.2],
          [0.1, 0.8],
          [0.9, 0.8],
        ];
        return puntos.filter(([x, y]) => {
          const toca = document.elementFromPoint(c.left + c.width * x, c.top + c.height * y);
          return !toca || !el.contains(toca);
        }).length;
      }),
    )
    .toBe(0);

for (const [donde, width, height] of [
  ["teléfono", 390, 844],
  ["iPad", 820, 1180],
  ["computadora", 1280, 860],
] as const)
  test(`${donde}: el aviso no tapa «Falta revisar» ni la hoja que se revisa, y nada se mueve al irse`, async ({
    browser,
  }) => {
    const camas = ["425", "426", "427"];
    const e = await escenario(camas);
    const ids: string[] = [];
    for (const cama of camas) ids.push(await e.crear(cama, "interconsulta", INTERCONSULTA));
    const ctx = await contexto(browser, [simularCompartir]);
    const page = await entrar(ctx, e.j.servicioId, e.j.residente);
    await page.goto("/pendientes");
    const hoja = page.getByRole("dialog", { name: "Imprimir solicitudes" });
    const todas = hoja.locator("[data-imprimir-todas-boton]");
    const abrir = page.locator('[data-documento="solicitudes"]');
    await esperarHidratacion(abrir);
    await abrir.click();
    await todas.click();
    await aviso(page).getByRole("button", { name: "Dejar pendientes" }).click({ timeout: 60_000 });
    await expect.poll(() => ids.map(solicitudes).join()).not.toContain("vigente");
    corregirDiagnostico(e.estancias["426"]);

    await page.setViewportSize({ width, height });
    await page.reload();
    const menu = page.getByRole("button", { name: "Imprimir y compartir" });
    await expect(abrir.or(menu).first()).toBeVisible();
    if (await menu.isVisible()) {
      await esperarHidratacion(menu);
      await menu.click();
      await page.getByRole("menuitem", { name: "Imprimir solicitudes" }).click();
    } else {
      await esperarHidratacion(abrir);
      await abrir.click();
    }
    await todas.click();
    const aparte = hoja.locator("[data-falta-revisar]");
    const revisar = aparte.getByRole("button", { name: /^Revisar/ });
    await expect(aparte).toBeVisible({ timeout: 60_000 });
    await expect(aviso(page)).toContainText("2 solicitudes impresas");
    await page.waitForTimeout(700);
    if (process.env.CAPTURAS)
      await page.screenshot({ path: `${process.env.CAPTURAS}/falta-revisar-${width}.png` });
    await seVeEntero(aparte);
    await seVeEntero(revisar);
    await seVeEntero(hoja.getByRole("button", { name: "Cerrar", exact: true }));
    await seVeEntero(aviso(page).getByRole("button", { name: "Ninguna se imprimió" }));

    // Se va solo, y lo que está bajo el dedo sigue donde estaba.
    const antes = await revisar.boundingBox();
    await page.mouse.move(5, 5);
    await expect(aviso(page)).toBeHidden({ timeout: 15_000 });
    expect(await revisar.boundingBox()).toEqual(antes);

    await revisar.click();
    const una = hojaDe(page);
    await expect(una.locator("[data-usar-los-de-hoy]")).toBeEnabled({ timeout: 45_000 });
    await seVeEntero(una.locator("[data-hoja-cambio]"));
    await una.getByRole("button", { name: "Cerrar", exact: true }).first().click();
    await expect(una).toBeHidden();
    // Ya sin aviso, «Ninguna se imprimió» sigue a la mano.
    await expect(page.locator("[data-ninguna-se-imprimio]:visible").first()).toBeVisible();
    await ctx.close();
  });

test("desde la tarjeta, pasados 10 minutos: igual, sale directo; distinta, se revisa y «Imprimir así» conserva el folio", async ({
  browser,
}) => {
  const e = await escenario(["420", "421"]);
  const igual = await e.crear("420", "interconsulta", INTERCONSULTA);
  const distinta = await e.crear("421", "interconsulta", INTERCONSULTA);
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  for (const id of [igual, distinta]) {
    await imprimirUno(page, id);
    await aviso(page).press("Escape");
    haceOnceMinutos(id);
  }
  corregirDiagnostico(e.estancias["421"]);
  await page.reload();
  const noSalio = async (id: string) => {
    await esperarHidratacion(circulo(page, id));
    await renglon(page, id).locator("[data-abrir-pendiente]").click();
    await renglon(page, id).locator("[data-panel-pendiente] [data-no-se-imprimio]").click();
  };
  const van = await cuantasImpresiones(page);
  await noSalio(igual);
  await expect.poll(() => cuantasImpresiones(page), { timeout: 45_000 }).toBe(van + 1);
  await expect.poll(() => solicitudes(igual)).toMatch(/^regresada (\d+), vigente \1$/);
  await aviso(page).press("Escape");

  await noSalio(distinta);
  const una = hojaDe(page);
  await expect(una.locator("[data-hoja-cambio]")).toBeVisible({ timeout: 45_000 });
  expect(await cuantasImpresiones(page)).toBe(van + 1);
  const asi = una.getByRole("button", { name: "Imprimir así" });
  await expect(asi).toBeEnabled({ timeout: 45_000 });
  await asi.click();
  await expect
    .poll(() => solicitudes(distinta), { timeout: 45_000 })
    .toMatch(/^regresada (\d+), vigente \1$/);
  expect([igual, distinta].map(hojasDe)).toEqual(["1", "1"]);
  await ctx.close();
});

test("editada a mano: antes de usar los datos de hoy se dice qué no se conserva", async ({
  browser,
}) => {
  const e = await escenario(["422"]);
  const id = await e.crear("422", "interconsulta", INTERCONSULTA);
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  await esperarHidratacion(circulo(page, id));
  await circulo(page, id).click();
  const una = hojaDe(page);
  await una
    .getByLabel("Motivo de la solicitud y datos clínicos")
    .fill("Valorar función pulmonar. Escrito a mano para la prueba.");
  const imprimir = una.locator("[data-imprimir-formato]");
  await expect(imprimir).toBeEnabled({ timeout: 45_000 });
  await imprimir.click();
  await expect(aviso(page)).toContainText("Solicitud impresa", { timeout: 45_000 });
  await aviso(page).press("Escape");
  haceOnceMinutos(id);
  await page.reload();
  await esperarHidratacion(circulo(page, id));
  await renglon(page, id).locator("[data-abrir-pendiente]").click();
  await renglon(page, id).locator("[data-panel-pendiente] [data-no-se-imprimio]").click();
  await expect(una.locator("[data-a-mano]")).toHaveText(
    "no conserva lo que se puso a mano: el motivo",
    { timeout: 45_000 },
  );
  await expect(una.locator("[data-usar-los-de-hoy]")).toBeEnabled({ timeout: 45_000 });
  await capturar(page, "a-mano");
  await ctx.close();
});

test("«Ya las entregué sin imprimir», y «Deshacer» las regresa", async ({ browser }) => {
  const e = await escenario(["408", "409"]);
  const ids = [await e.crear("408", "actualizar_labs"), await e.crear("409", "actualizar_labs")];
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  const abrir = page.locator('[data-documento="solicitudes"]');
  await esperarHidratacion(abrir);
  await abrir.click();
  await page.locator("[data-entregadas-sin-imprimir]").click();
  await expect(page.getByText("2 entregadas sin imprimir")).toBeVisible();
  expect(ids.map(solicitudes)).toEqual(["vigente -", "vigente -"]);
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect.poll(() => ids.map(solicitudes)).toEqual(["regresada -", "regresada -"]);
  expect(await cuantasImpresiones(page)).toBe(0);
  await ctx.close();
});

/** Abre un formato desde «Formatos» de la ficha. */
async function abrirFormato(page: Page, estanciaId: string, formato: RegExp) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  const f = page.getByRole("dialog", { name: /Paciente Prueba Sin Salir/ });
  const todo = f.getByRole("button", { name: "Abrir todo" });
  await esperarHidratacion(todo);
  await todo.click();
  await f.getByRole("button", { name: /^Formatos/ }).click();
  await page
    .getByRole("dialog", { name: "Formatos" })
    .getByRole("button", { name: formato })
    .click();
  const hoja = page.getByRole("dialog", { name: /^Imprimir · / });
  await expect(hoja.locator("[data-captura-formato]")).toBeVisible({ timeout: 45_000 });
  return hoja;
}

test("«Formatos»: con un pendiente de ese estudio, imprimir lo avanza", async ({ browser }) => {
  const e = await escenario(["410"]);
  const id = await e.crear("410", "ecg");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  const hoja = await abrirFormato(page, e.estancias["410"], /^4-30-200/);
  await expect(hoja.locator("[data-que-avanza]")).toHaveAttribute("data-que-avanza", "uno", {
    timeout: 20_000,
  });
  const boton = hoja.locator("[data-imprimir-formato]");
  await expect(boton).toBeEnabled({ timeout: 45_000 });
  await boton.click();
  await expect.poll(() => solicitudes(id), { timeout: 45_000 }).toBe("vigente 1");
  await expect(aviso(page).getByRole("button", { name: "No se imprimió" })).toBeVisible();
  await ctx.close();
});

test("«Formatos»: con varios pregunta de cuál; sin ninguno, imprime y no avanza nada", async ({
  browser,
}) => {
  const e = await escenario(["411", "412"]);
  // Dos de laboratorio en el mismo paciente: la hoja puede ser de cualquiera.
  const uno = await e.crear("411", "actualizar_labs");
  const dos = psql(`insert into public.pendientes
                      (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen)
                    select unidad_id, servicio_id, id, 'labs_prequirurgicos', 'Laboratorios', 'manual'
                      from public.estancias where id = '${uuid(e.estancias["411"])}' returning id`);
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  let hoja = await abrirFormato(page, e.estancias["411"], /^Laboratorio y rayos X/);
  const bh = hoja.getByRole("button", { name: "Biometría hemática" });
  if ((await bh.getAttribute("aria-pressed")) !== "true") await bh.click();
  await page.waitForTimeout(700);
  await expect(hoja.locator("[data-que-avanza]")).toHaveAttribute("data-que-avanza", "pregunta", {
    timeout: 20_000,
  });
  await expect(hoja.locator("[data-imprimir-formato]")).toBeEnabled({ timeout: 45_000 });
  await hoja.locator("[data-imprimir-formato]").click();
  const cual = page.getByRole("dialog", { name: "¿De cuál pendiente es?" });
  await expect(cual).toBeVisible();
  // Preguntar no registra nada.
  expect([hojasDe(uno), hojasDe(dos)]).toEqual(["0", "0"]);
  await cual
    .getByRole("button", { name: /ctualizar laboratorios/ })
    .first()
    .click();
  await expect.poll(() => solicitudes(uno), { timeout: 45_000 }).toBe("vigente 1");
  expect(solicitudes(dos)).toBe("ninguna");

  hoja = await abrirFormato(page, e.estancias["412"], /^4-30-200/);
  await hoja.locator('[data-renglon="para"] > button').click();
  await hoja.getByRole("radio", { name: "Cardiología", exact: true }).click();
  await page.waitForTimeout(700);
  await expect(hoja.locator("[data-imprimir-formato]")).toBeEnabled({ timeout: 45_000 });
  await hoja.locator("[data-imprimir-formato]").click();
  await expect(page.getByText("Solicitud impresa", { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await expect(page.getByRole("button", { name: "No se imprimió" })).toHaveCount(0);
  await ctx.close();
});

test("el vale de material se corrige desde Pendientes, sin reabrir el pendiente", async ({
  browser,
}) => {
  const e = await escenario(["414"]);
  const id = await e.crear("414", "material_osteosintesis");
  const estancia = uuid(e.estancias["414"]);
  const d = await dispositivoDe(e.j.servicioId, e.j.residente);
  const pedido = await d.schema("app").rpc("fn_pedir_material", {
    p_cirugia: null,
    p_estancia: estancia,
    p_opciones: [{ renglones: [{ tipo: "pieza", clave: "060.725.1642" }] }],
    p_clave: randomUUID(),
  } as never);
  if (pedido.error) throw new Error(`material: ${pedido.error.message}`);
  const marcado = await d.schema("app").rpc("fn_marcar_vale_impreso", {
    p_cirugia: null,
    p_estancia: estancia,
    p_clave: randomUUID(),
  } as never);
  if (marcado.error) throw new Error(`vale: ${marcado.error.message}`);
  const vale = () =>
    psql(`select jsonb_array_length(x.impresiones) || ' ' || p.estado
            from public.pendientes p, public.solicitud_material_pedidos x
            join public.solicitudes_material m on m.id = x.solicitud_id
           where p.id = '${uuid(id)}' and m.estancia_id = '${estancia}' and x.anulado_en is null`);
  expect(vale()).toBe("1 resuelto");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  const hechos = page.getByRole("button", { name: /1 hecho/ }).first();
  await esperarHidratacion(hechos);
  if (!(await page.locator("[data-vale-no-salio]:visible").count())) await hechos.click();
  const botones = page.locator("[data-vale-no-salio]:visible").first();
  await expect(botones.getByRole("button", { name: /Ya la entregué/ })).toHaveCount(0);
  // Vuelve a abrir la impresión: queda una sola, la nueva.
  await botones.locator("[data-no-se-imprimio]").click();
  await expect.poll(() => cuantasImpresiones(page), { timeout: 45_000 }).toBe(1);
  await expect.poll(vale).toBe("1 resuelto");
  await page.mouse.move(300, 400);
  await page.mouse.move(420, 420);
  // Y desde el renglón, ya con la nueva, se deja sin imprimir.
  await botones.locator("[data-dejar-pendiente]").click();
  await expect.poll(vale).toBe("0 resuelto");
  await ctx.close();
});

/** Las hojas para el papel (300 ppp) tardan 4 s; las de la vista previa, lo de siempre. */
function papelLento() {
  const original = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (...args) {
    window.setTimeout(() => original.apply(this, args), this.width > 2_400 ? 4_000 : 0);
  };
}

test("cerrar la hoja de imprimir mientras se prepara: no abre el diálogo; abierta otra vez, sí", async ({
  browser,
}) => {
  const e = await escenario(["413"]);
  await e.crear("413", "actualizar_labs");
  const ctx = await contexto(browser, [papelLento]);
  const page = await entrar(ctx, e.j.servicioId, e.j.residente);
  await page.goto("/pendientes");
  const abrir = page.locator('[data-documento="censo"]');
  await esperarHidratacion(abrir);
  const hoja = page.getByRole("dialog", { name: "Imprimir censo" });
  const boton = hoja.locator("[data-imprimir-censo]");
  await abrir.click();
  await expect(boton).toBeEnabled({ timeout: 45_000 });
  await boton.click();
  await page.keyboard.press("Escape");
  await expect(hoja).toBeHidden();
  await page.waitForTimeout(8_000);
  expect(await cuantasImpresiones(page)).toBe(0);
  await abrir.click();
  await expect(boton).toBeEnabled({ timeout: 45_000 });
  await boton.click();
  await expect.poll(() => cuantasImpresiones(page), { timeout: 45_000 }).toBe(1);
  await ctx.close();
});
