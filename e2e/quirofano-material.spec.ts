import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  cerrarGuardado,
  elegirSistema,
  proveedorDe,
  sembrarContratoDhs,
  solicitudAbierta,
  tengoTodo,
} from "./apoyo/material";
import {
  abrirCola,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { quitarSesion } from "./apoyo/sesion";
import {
  ampliarDispositivos,
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";

/**
 * Material de osteosíntesis conectado en Quirófano (etapa C): el camino completo de una cirugía. Se
 * pide desde su ficha en Mi servicio, el proveedor confirma, otro turno del mismo día la deja
 * confirmada, otro día la regresa a «Solicitado» y se reconfirma; al cerrar se anotan las longitudes, lo
 * que falta queda pendiente y no detiene; se anula el cierre y lo anotado vuelve puesto. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ viewport: { width: 1440, height: 900 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.CAPTURAS_MATERIAL;
const MEDIDAS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 360, height: 740 },
];

/** Que terminen las entradas de hojas y tarjetas (hay animaciones que no acaban: no se esperan). */
const asentar = (p: Page) => p.waitForTimeout(700);

/** Repite una vista en cada medida, clara y oscura: nada encimado ni cortado. */
async function enCadaMedida(
  browser: Browser,
  page: Page,
  nombre: string,
  abrir: (p: Page, telefono: boolean) => Promise<void>,
  /** Mira solo ese bloque (con la página desplazada, el encabezado que se encoge no cuenta). */
  bloque?: string,
) {
  const cookies = await page.context().cookies();
  for (const viewport of MEDIDAS)
    for (const colorScheme of ["light", "dark"] as const) {
      const contexto = await browser.newContext({
        viewport,
        colorScheme,
        hasTouch: viewport.width < 700,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      await contexto.addCookies(cookies);
      const p = await contexto.newPage();
      await abrir(p, viewport.width < 700);
      await asentar(p);
      const donde = `${nombre} ${viewport.width}×${viewport.height} ${colorScheme}`;
      if (CAPTURAS) {
        mkdirSync(CAPTURAS, { recursive: true });
        await p.screenshot({ path: `${CAPTURAS}/${donde.replaceAll(" ", "-")}.png` });
      }
      expect(await colisiones(p, bloque), donde).toEqual([]);
      await contexto.close();
    }
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  await asentar(page);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

/** Una cirugía de cadera real: con su código los sistemas de cadera salen primero. */
function deCadera(cirugia: string) {
  psql(`update public.cirugias set procedimiento_planeado_cie9 = '79.35',
               procedimiento_planeado_texto = 'RAFI de cadera derecha',
               diagnostico_cie10 = 'S72.1', diagnostico_texto = 'Fractura intertrocantérica derecha'
         where id = '${cirugia}'`);
}
const estadoDe = (cirugia: string) =>
  psql(`select coalesce(string_agg(estado::text, ','), '-') from public.solicitudes_material
         where cirugia_id = '${cirugia}' and anulada_en is null`);

async function abrirFicha(page: Page, e: Escenario, cual: string, fecha: string) {
  await page.goto(`/quirofano?vista=dia&fecha=${fecha}`);
  await page.locator(`[data-ms-chip="${e.prog[cual]}"]`).first().click({ timeout: 30_000 });
  await expect(page.locator(`[data-ms-ficha="${e.prog[cual]}"]`)).toBeVisible();
  await expect(page.locator("[data-tarjeta-material]")).toBeVisible();
}
const tarjeta = (page: Page, estado: string) => page.locator(`[data-tarjeta-material="${estado}"]`);
const pregunta = (page: Page, id: string) => page.locator(`[data-pregunta="${id}"]`);

/** Lo que el cierre pide de una de consulta externa que ya terminó. */
async function contestarCierre(page: Page, medico: string) {
  await pregunta(page, "planeada").getByRole("button", { name: "Sí, esa", exact: true }).click();
  await pregunta(page, "complicaciones").getByRole("button", { name: "No", exact: true }).click();
  await pregunta(page, "sangrado").getByRole("button", { name: "100 ml" }).click();
  const operó = pregunta(page, "cirujano").getByRole("button", { name: medico });
  if (await operó.isVisible()) await operó.click();
  await pregunta(page, "herida").getByRole("button", { name: "Limpia", exact: true }).click();
  await pregunta(page, "destino").getByRole("button", { name: /casa/ }).click();
}

test("de pedir a volver a cerrar: proveedor, cambio de día, longitudes, anular", async ({
  page,
  browser,
}) => {
  const e = await sembrarMiServicio();
  ampliarDispositivos(e.servicioId);
  const jefe = await clienteJefe(e.j);
  const proveedor = await proveedorDe(e, await sembrarContratoDhs(e, jefe));
  const cx = e.cx.ana;
  deCadera(cx);
  await entrarJefe(page, e.j);

  // 1. Se pide desde la ficha: el sistema entra completo y, ya guardado, se ofrece imprimir.
  await abrirFicha(page, e, "ana", e.dia(0));
  await page.getByRole("button", { name: "Elegir material" }).click();
  await expect(page.locator('[data-sistema="DHS"]').first()).toBeVisible();
  await foto(page, "01-panel-1440");
  await elegirSistema(page, "DHS", "Guardar material");
  const guardado = page.getByRole("dialog", { name: "Material guardado" });
  await expect(guardado).toBeVisible({ timeout: 20_000 });
  await foto(page, "01b-guardado-1440");
  // Imprimir es opcional y no cierra lo guardado.
  await guardado.getByRole("button", { name: "Imprimir solicitud" }).click();
  await expect(solicitudAbierta(page)).toBeVisible({ timeout: 20_000 });
  await solicitudAbierta(page).getByRole("button", { name: "Cerrar" }).click();
  await cerrarGuardado(page);
  await expect(tarjeta(page, "solicitado")).toContainText("Ortopédica Ejemplo del Norte");
  // El clavillo no viene en ningún contrato: aquí no se dice (solo en la gestión) y no detiene.
  await expect(tarjeta(page, "solicitado")).not.toContainText(/sin contrato/i);
  expect(estadoDe(cx)).toBe("solicitado");
  await page.keyboard.press("Escape");
  const chip = page.locator(`[data-ms-chip="${e.prog.ana}"]`).first();
  await expect(chip).toHaveAttribute("aria-label", /Material: Solicitado/);

  // 2. El proveedor confirma lo suyo: confirmada aunque una pieza no tenga contrato.
  expect(await tengoTodo(proveedor)).toBe(1);
  await expect.poll(() => estadoDe(cx)).toBe("confirmado");
  await enCadaMedida(browser, page, "02-ficha-confirmado", async (p, telefono) => {
    await abrirFicha(p, e, "ana", e.dia(0));
    await expect(tarjeta(p, "confirmado")).toBeVisible();
    if (telefono) await tarjeta(p, "confirmado").scrollIntoViewIfNeeded();
  });
  await enCadaMedida(browser, page, "03-semana", async (p) => {
    await p.goto(`/quirofano?vista=semana&fecha=${e.dia(0)}`);
    await expect(p.locator(`[data-ms-chip="${e.prog.ana}"]`).first()).toBeVisible({
      timeout: 30_000,
    });
  });

  // 3. Otro turno del mismo día: sigue confirmado. Otro día: el proveedor confirma otra vez.
  const mover = async (dia: string, turno: string) => {
    const { error } = await jefe.schema("app").rpc("fn_ms_mover", {
      p_programacion: e.prog.ana,
      p_version: null,
      p_sala: e.sala1,
      p_fecha: dia,
      p_turno: turno,
      p_espacio: 1,
      p_completo: false,
      p_festivo_ok: false,
    } as never);
    expect(error).toBeNull();
    e.prog.ana = psql(`select id from public.programaciones_quirofano
                        where cirugia_id = '${cx}' and liberada_en is null`);
  };
  await mover(e.dia(0), "vespertino");
  expect(estadoDe(cx)).toBe("confirmado");
  await abrirFicha(page, e, "ana", e.dia(0));
  await expect(tarjeta(page, "confirmado")).toContainText("sigue confirmado");
  await mover(e.dia(1), "vespertino");
  expect(estadoDe(cx)).toBe("solicitado");
  await abrirFicha(page, e, "ana", e.dia(1));
  await expect(tarjeta(page, "solicitado")).toContainText("Cambió de día");
  await foto(page, "04-cambio-de-dia-1440");
  expect(await tengoTodo(proveedor)).toBe(1);
  await expect.poll(() => estadoDe(cx)).toBe("confirmado");

  // 4. Llega su día y termina: se cierra con longitudes; falta una y no detiene.
  psql(`update public.programaciones_quirofano
           set inicio = now() - interval '3 hours', fin = now() - interval '1 hour',
               fecha = app.hoy_de_la_unidad('${e.unidadId}'),
               sala_id = '${e.sala2}'
         where id = '${e.prog.ana}'`);
  await quitarSesion(page);
  await page.goto(`/e/${await crearEnlacePersona(e.servicioId, e.j.medicos[0])}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto(`/quirofano/cierre/${cx}`);
  const usado = page.locator("[data-material-usado]");
  const pieza = (clave: string) => usado.locator(`[data-clave="${clave}"]`).first();
  const anotar = async (clave: string, medidas: string) => {
    await pieza(clave).locator("input").fill(medidas);
    await pieza(clave).locator("input").press("Enter");
  };
  await expect(usado.getByRole("button", { name: /^DHS/ })).toBeVisible({ timeout: 20_000 });
  if (!(await pieza("060.725.6609").isVisible()))
    await usado.getByRole("button", { name: /^DHS/ }).click();
  await contestarCierre(page, e.j.medicos[0]);
  await anotar("060.725.6609", "4");
  await anotar("060.899.1808", "36 36 40");
  await pieza("060.899.1428").getByRole("checkbox").click();
  await expect(page.locator(".cz-g small")).toContainText("Se puede guardar");
  const abrirMaterial = async (p: Page) => {
    await p.goto(`/quirofano/cierre/${cx}`);
    await p.locator("[data-material-usado]").first().waitFor({ timeout: 20_000 });
    await p.locator('[data-pregunta="material"]').scrollIntoViewIfNeeded();
  };
  const enElCierre = '[data-pregunta="material"]';
  await enCadaMedida(browser, page, "05-cierre", abrirMaterial, enElCierre);
  await page.locator(".cz-guardar").click();
  const caja = page.locator(`[data-material-usado-de="${cx}"]`);
  await expect(caja).toContainText("Falta material usado", { timeout: 20_000 });
  await expect(caja).toContainText("36 mm ×2, 40 mm ×1");
  expect(psql(`select estado from public.cirugias where id = '${cx}'`)).toBe("realizada");
  const abrirCerrada = async (p: Page) => {
    await p.goto(`/quirofano/cierre/${cx}`);
    const c = p.locator(`[data-material-usado-de="${cx}"]`);
    await expect(c).toBeVisible({ timeout: 20_000 });
    await c.scrollIntoViewIfNeeded();
  };
  const laCaja = `[data-material-usado-de="${cx}"]`;
  await enCadaMedida(browser, page, "06-cerrada", abrirCerrada, laCaja);

  // 5. El pendiente está en Mi servicio, también para el médico; ahí se completa.
  await page.goto("/quirofano");
  await page.locator("[data-boton-falta-usado]").click({ timeout: 30_000 });
  const lista = page.locator("[data-falta-usado]");
  await expect(lista).toContainText("Longitud de Tornillo deslizante");
  await foto(page, "07-pendiente-1440");
  await lista.getByRole("button", { name: "Completarlo" }).click();
  const hoja = page.getByRole("dialog", { name: "Material usado" }).last();
  const campo = hoja.locator('[data-clave="060.899.1428"] input');
  await campo.fill("85");
  await campo.press("Enter");
  await hoja.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("Ya no falta ninguno.")).toBeVisible();

  // 6. El jefe anula el cierre: nada se borra, no queda pendiente y vuelve puesto al cerrar otra vez.
  await entrarJefe(page, e.j);
  await page.goto(`/quirofano/cierre/${cx}`);
  await page.locator("[data-anular-cierre]").click({ timeout: 20_000 });
  await page.getByRole("group", { name: "Motivo" }).getByRole("button").first().click();
  await page.locator("[data-confirmar-anular]").click();
  await expect(page.locator("[data-cierre]")).toBeVisible({ timeout: 20_000 });
  await expect(pieza("060.899.1428")).toContainText("85 mm");
  await expect(pieza("060.725.6609")).toContainText("4 orif.");
  await contestarCierre(page, e.j.medicos[0]);
  await anotar("060.899.0818", "38");
  await page.locator(".cz-guardar").click();
  await expect(caja).toContainText("38 mm ×1", { timeout: 20_000 });
  await expect(caja).toContainText("85 mm ×1");
  await expect(caja).not.toHaveAttribute("data-falta");
});

for (const [caso, abierta, dos] of [
  ["se pide otro material antes de abrirlo", false, false],
  ["se pide otro material con el cierre abierto", true, false],
  ["se piden dos opciones con el cierre abierto", true, true],
] as const)
  test(`anulado el cierre, ${caso}: al cerrar no se pierde lo anotado`, async ({ page }) => {
    const [placa, tornillo] = ["060.725.6609", "060.899.1808"];
    const e = await sembrarMiServicio();
    const cx = e.cx.ana;
    const jefe = await clienteJefe(e.j);
    const pedir = async (opciones: string[][], version: number | null) => {
      const { error } = await jefe.schema("app").rpc("fn_pedir_material", {
        p_cirugia: cx,
        p_estancia: null,
        p_opciones: opciones.map((claves) => ({
          sistema_id: null,
          renglones: claves.map((clave) => ({ tipo: "pieza", clave, cantidad: 1 })),
        })),
        p_observaciones: null,
        p_version: version,
      } as never);
      expect(error).toBeNull();
    };
    await pedir([[placa, tornillo]], null);
    psql(`update public.programaciones_quirofano
             set inicio = now() - interval '3 hours', fin = now() - interval '1 hour',
                 fecha = app.hoy_de_la_unidad('${e.unidadId}'),
                 sala_id = '${e.sala2}'
           where id = '${e.prog.ana}'`);
    await entrarJefe(page, e.j);
    const abrir = async () => {
      await page.goto(`/quirofano/cierre/${cx}`);
      await expect(page.locator("[data-material-usado]")).toBeVisible({ timeout: 20_000 });
      await contestarCierre(page, e.j.medicos[0]);
    };
    const anotar = async (clave: string, medidas: string) => {
      const campo = page.locator(`[data-material-usado] [data-clave="${clave}"] input`);
      await campo.fill(medidas);
      await campo.press("Enter");
    };
    const caja = page.locator(`[data-material-usado-de="${cx}"]`);
    await abrir();
    await anotar(placa, "4");
    await anotar(tornillo, "36 36");
    await page.locator(".cz-guardar").click();
    await expect(caja).toContainText("36 mm ×2", { timeout: 20_000 });
    await page.goto(`/quirofano/cierre/${cx}`);
    await page.locator("[data-anular-cierre]").click({ timeout: 20_000 });
    await page.getByRole("group", { name: "Motivo" }).getByRole("button").first().click();
    await page.locator("[data-confirmar-anular]").click();
    await expect(page.locator("[data-cierre]")).toBeVisible({ timeout: 20_000 });

    if (abierta) {
      await abrir();
      await anotar(tornillo, "44");
    }
    await pedir(
      dos ? [[tornillo], [placa]] : [[tornillo]],
      Number(
        psql(`select version from public.solicitudes_material
               where cirugia_id = '${cx}' and anulada_en is null`),
      ),
    );
    if (!abierta) {
      await abrir();
      await anotar(tornillo, "44");
    }
    await page.locator(".cz-guardar").click();
    if (abierta) {
      const falta = page.getByRole("alert").filter({ hasText: "Falta guardar el material usado" });
      await expect(falta).toContainText(
        dos ? "Cambiar para elegir la opción" : "El pedido cambió: ahora es",
        { timeout: 20_000 },
      );
      await falta.getByRole("button", { name: "Reintentar" }).click();
      await expect(falta).toHaveCount(0, { timeout: 20_000 });
    }
    await expect(caja).toContainText("36 mm ×2, 44 mm ×1", { timeout: 20_000 });
    await expect(caja).toContainText("4 orif. ×1");
    if (dos) {
      // No se adivina: queda sin opción hasta que alguien la elija, y elegirla no quita lo anotado.
      const sinOpcion = () =>
        psql(`select opcion_id is null from public.material_usado where cirugia_id = '${cx}'`);
      expect(sinOpcion()).toBe("t");
      // Al guardar, la pantalla pasa sola a la página del cierre.
      await expect(page.locator("[data-anular-cierre]")).toBeVisible({ timeout: 20_000 });
      await caja.getByRole("button", { name: "Cambiar" }).click();
      const hoja = page.getByRole("dialog");
      const opciones = hoja.getByRole("group", { name: "¿Cuál se usó?" }).getByRole("button");
      await expect(opciones).toHaveCount(3);
      for (const o of await opciones.all())
        await expect(o).toHaveAttribute("aria-pressed", "false");
      await opciones.first().click();
      await hoja.getByRole("button", { name: "Guardar" }).click();
      await expect(hoja).toHaveCount(0, { timeout: 20_000 });
      expect(sinOpcion()).toBe("f");
      await expect(caja).toContainText("36 mm ×2, 44 mm ×1");
      await expect(caja).toContainText("4 orif. ×1");
    }
    expect(
      psql(`select o.anulada_en is null from public.material_usado u
              join public.solicitud_material_opciones o on o.id = u.opcion_id
             where u.cirugia_id = '${cx}'`),
    ).toBe("t");
  });

test("la cola: pedir en un toque, y el médico solo ve", async ({ page, browser }) => {
  const e = await sembrarMiServicio();
  ampliarDispositivos(e.servicioId);
  const cx = e.cx.maria;
  deCadera(cx);
  psql(`update public.cirugias set requiere_material = true where id = '${cx}'`);
  await entrarJefe(page, e.j);
  const fila = (p: Page) =>
    p
      .locator(".ms-qi-caja, .mst-it")
      .filter({ has: p.locator(`[data-ms-cola-item="${cx}"]`) })
      .first();
  const abrir = async (p: Page, telefono: boolean) => {
    await p.goto("/quirofano");
    if (telefono) {
      await p
        .getByRole("button", { name: /Por programar/ })
        .first()
        .click({ timeout: 30_000 });
      await p.getByRole("tab", { name: /Externa/ }).click();
    } else {
      await expect(p.locator("[data-ms='tablero']")).toBeVisible({ timeout: 30_000 });
      await abrirCola(p, "externa");
    }
    await fila(p).scrollIntoViewIfNeeded();
    // Sin la burbuja del botón que se acaba de tocar.
    if (!telefono) await p.mouse.move(700, 20);
  };
  await enCadaMedida(browser, page, "10-cola", abrir);
  await abrir(page, false);
  await expect(fila(page)).toContainText("Falta elegir el material");
  await fila(page).getByRole("button", { name: "Elegir material" }).click();
  await elegirSistema(page, "DHS", "Guardar material");
  // «Material guardado» sigue abierto aunque el renglón ya cambió de estado.
  await cerrarGuardado(page);
  await expect(fila(page)).toContainText("Solicitado");
  await expect(fila(page)).not.toContainText("Falta elegir el material");
  expect(estadoDe(cx)).toBe("solicitado");

  // El médico de base: ve el pedido y su vale, sin cambiarlo.
  await quitarSesion(page);
  await page.goto(`/e/${await crearEnlacePersona(e.servicioId, e.j.medicos[1])}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await abrir(page, false);
  await fila(page).getByRole("button", { name: "Ver material" }).click();
  await expect(tarjeta(page, "solicitado")).toBeVisible();
  await expect(page.getByRole("button", { name: "Imprimir solicitud" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cambiar el pedido" })).toHaveCount(0);
  await expect(page.getByText("Sin proveedor")).toHaveCount(0);
});

test("la mesa lee el material propio de su pedido", async ({ page, browser }) => {
  const e = await sembrarMiServicio();
  ampliarDispositivos(e.servicioId);
  const jefe = await clienteJefe(e.j);
  const cx = e.cx.rosa;
  deCadera(cx);
  const sistema = psql(`select id from public.sistemas_material
                         where servicio_id = '${e.servicioId}' and nombre = 'DHS'`);
  const { error } = await jefe.schema("app").rpc("fn_pedir_material", {
    p_cirugia: cx,
    p_estancia: null,
    p_opciones: [
      { sistema_id: sistema, renglones: [{ tipo: "pieza", clave: "060.725.6609", cantidad: 1 }] },
    ],
  } as never);
  expect(error).toBeNull();
  await entrarJefe(page, e.j);
  const abrir = async (p: Page) => {
    await p.goto(`/quirofano/colegiada?vista=dia&dia=${e.dia(1)}`);
    const chip = p.getByRole("button", { name: /RAFI de cadera derecha/ }).first();
    await expect(chip).toBeVisible({ timeout: 30_000 });
    const renglon = p.locator('[data-requisito="material"]');
    // Un toque antes de que la pantalla despierte no abre la ficha.
    await expect(async () => {
      await chip.click({ timeout: 2000 });
      await expect(renglon).toContainText("Solicitado");
    }).toPass({ timeout: 30_000 });
    await renglon.scrollIntoViewIfNeeded();
  };
  await enCadaMedida(browser, page, "20-mesa", abrir);
  await abrir(page);
  await page.getByRole("button", { name: "Ver pedido" }).click();
  await expect(page.getByRole("dialog", { name: "Material pedido" })).toContainText(
    "Placa DHS 135°",
  );
});

test("la mesa: la jefatura pide ahí el material que falta, en computadora y en teléfono", async ({
  page,
  browser,
}) => {
  const e = await sembrarMiServicio();
  ampliarDispositivos(e.servicioId);
  deCadera(e.cx.rosa);
  await entrarJefe(page, e.j);
  const abrir = async (p: Page) => {
    await p.goto(`/quirofano/colegiada?vista=dia&dia=${e.dia(1)}`);
    const chip = p.getByRole("button", { name: /RAFI de cadera derecha/ }).first();
    await expect(chip).toBeVisible({ timeout: 30_000 });
    const renglon = p.locator('[data-requisito="material"]');
    await expect(async () => {
      await chip.click({ timeout: 2000 });
      await expect(renglon.getByRole("button", { name: "Elegir material" })).toBeVisible();
    }).toPass({ timeout: 30_000 });
    await renglon.scrollIntoViewIfNeeded();
  };
  await enCadaMedida(browser, page, "21-mesa-sin-material", abrir);
  const cookies = await page.context().cookies();
  const telefono = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  await telefono.addCookies(cookies);
  const p = await telefono.newPage();
  await abrir(p);
  await p
    .locator('[data-requisito="material"]')
    .getByRole("button", { name: "Elegir material" })
    .click();
  await elegirSistema(p, "DHS", "Guardar material");
  await cerrarGuardado(p);
  await expect(p.locator('[data-requisito="material"]')).toContainText("Solicitado");
  await expect(p.getByRole("button", { name: "Ver pedido" })).toBeVisible();
  expect(estadoDe(e.cx.rosa)).toBe("solicitado");
  await telefono.close();
});

test("la solicitud de consulta externa arma el pedido con el panel", async ({ page, browser }) => {
  const e = await sembrarMiServicio();
  ampliarDispositivos(e.servicioId);
  await page.goto(`/e/${await crearEnlacePersona(e.servicioId, e.j.medicos[0])}`);
  await expect(page).toHaveURL(/\/hoy$/);
  const panel = (p: Page) =>
    p.locator("dialog[open]").filter({ has: p.locator("[data-panel-material]") });
  const requiere = async (p: Page, telefono: boolean) => {
    await p.goto("/quirofano/solicitar");
    const grupo = p.getByRole("radiogroup", { name: "¿Requiere material de osteosíntesis?" });
    await expect(async () => {
      if (telefono) await p.locator('[data-paso="1"]').click({ timeout: 2000 });
      await grupo.locator("label").filter({ hasText: /^Sí$/ }).click({ timeout: 2000 });
      await expect(panel(p)).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 30_000 });
  };
  const armar = async (p: Page, telefono: boolean) => {
    await requiere(p, telefono);
    await elegirSistema(p, "DHS", "Listo");
    const elegido = p.locator('[data-campo="material"]');
    await expect(elegido).toContainText("DHS");
    await elegido.scrollIntoViewIfNeeded();
  };
  await enCadaMedida(browser, page, "30-solicitud", armar, '[data-campo="material"]');
  // Si cierra el panel sin elegir, queda «Sí» y a la vista lo que falta.
  await enCadaMedida(
    browser,
    page,
    "31-solicitud-sin-elegir",
    async (p, telefono) => {
      await requiere(p, telefono);
      await panel(p).getByRole("button", { name: "Cerrar" }).click();
      await expect(p.locator("[data-falta-material]")).toBeVisible();
    },
    '[data-campo="material"]',
  );
});

test("la urgencia arma el pedido con el panel; si el pedido falla, no se duplica", async ({
  page,
  browser,
}) => {
  const e = await sembrarMiServicio();
  ampliarDispositivos(e.servicioId);
  await page.goto(`/e/${await crearEnlacePersona(e.servicioId, e.j.residente)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  const nombre = `Paciente Prueba Urgencia Material ${Date.now() % 100000}`;
  const cie = async (p: Page, catalogo: "CIE-10" | "CIE-9", texto: string, codigo: string) => {
    await p.getByRole("combobox", { name: new RegExp(`código ${catalogo}`) }).fill(texto);
    await p.getByRole("option").filter({ hasText: codigo }).first().click();
    const complemento = p
      .locator(`[data-buscador-cie="${catalogo === "CIE-10" ? "cie10" : "cie9"}"]`)
      .getByLabel("Complemento");
    if (!(await complemento.inputValue()).trim()) await complemento.fill(`${texto} de prueba`);
  };
  const armar = async (p: Page, telefono: boolean) => {
    await p.goto("/quirofano/urgencia");
    const paciente = p.locator('[data-campo="nombre"]');
    await expect(async () => {
      if (telefono) await p.locator("[data-paciente-nuevo]").click({ timeout: 2000 });
      else
        await p
          .getByRole("radiogroup", { name: "Paciente" })
          .locator("label")
          .filter({ hasText: /^Nuevo$/ })
          .click({ timeout: 2000 });
      await expect(paciente).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 30_000 });
    await paciente.fill(nombre);
    await p.locator("[data-pedir-material]").click();
    await elegirSistema(p, "DHS", "Listo");
    const caja = p.locator('[data-campo="material"]');
    await expect(caja).toContainText("DHS");
    await caja.scrollIntoViewIfNeeded();
  };
  await enCadaMedida(browser, page, "40-urgencia", armar, '[data-campo="material"]');

  await armar(page, false);
  await cie(page, "CIE-10", "fractura tibia", "S82");
  await cie(page, "CIE-9", "fijador externo", "78.1");
  await page.getByRole("button", { name: "Fractura expuesta" }).click();
  await page.locator('[data-campo="cirujano"]').selectOption({ label: e.j.medicos[0] });
  // Se corta la conexión justo al pedir el material: la segunda acción que manda «Guardar».
  let acciones = 0;
  await page.route("**/quirofano/urgencia", (ruta) => {
    if (ruta.request().method() !== "POST" || ++acciones !== 2) return ruta.continue();
    return ruta.abort();
  });
  await page.locator("[data-guardar-urgencia]").click();
  const hecha = page.locator("[data-urgencia-registrada]");
  await expect(hecha).toContainText("Falta completar el material", { timeout: 20_000 });
  const pedidos = () =>
    psql(`select count(distinct c.id) || '|' || count(o.id) from public.cirugias c
            join public.pacientes p on p.id = c.paciente_id
            left join public.solicitudes_material m on m.cirugia_id = c.id and m.anulada_en is null
            left join public.solicitud_material_opciones o on o.solicitud_id = m.id
           where p.nombre_completo = '${nombre}'`);
  expect(pedidos()).toBe("1|0");
  await page.locator("[data-reintentar-material]").click();
  // Nada se abre solo: queda el botón, junto al paquete.
  await expect(hecha.locator("[data-imprimir-solicitud]")).toContainText("Imprimir solicitud");
  await expect(solicitudAbierta(page)).toHaveCount(0);
  expect(pedidos()).toBe("1|1");
  await expect(hecha.locator("[data-imprimir-paquete]")).toBeVisible();
  await expect(hecha.locator("[data-imprimir-solicitud]")).toContainText("DHS");

  // En la lista de la guardia: su estado, y quien no es jefatura lo ve sin cambiarlo.
  await page.locator("[data-listo]").click();
  await page.locator("[data-boton-urgencias]").filter({ visible: true }).first().click();
  const renglon = page.locator("[data-urgencia]").filter({ hasText: nombre });
  await expect(renglon).toContainText("Solicitado");
  await renglon.getByRole("button", { name: "Ver material" }).click();
  await expect(tarjeta(page, "solicitado")).toContainText("no se pide confirmación");
  await expect(page.getByRole("button", { name: "Imprimir solicitud" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cambiar el pedido" })).toHaveCount(0);
});
