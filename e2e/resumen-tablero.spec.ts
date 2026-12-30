import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { relojALas } from "./apoyo/entrega";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import {
  abrirSeccion,
  nadaUrgenteEscondido,
  tituloDeSeccion,
  type SeccionResumen,
} from "./apoyo/secciones";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Resumen de piso como tablero (propuesta A, aprobada por el jefe el 16 dic), contra el Supabase
 * local y con datos ficticios: nada se pliega (cómo va la guardia arriba, las cifras clave y los
 * bloques a la vista), Quirófano en pestañas con su punto rojo, el bloque se marca en rojo cuando
 * hay algo urgente, lo que ve cada rol (el médico de base, «es tu paciente») y la guardia de hoy
 * como una letra que despliega los nombres. Capturas en docs/capturas/resumen-tablero/ solo con
 * CAPTURAS_TABLERO=1.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 120_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.CAPTURAS_TABLERO === "1";
const RAIZ = resolve("docs/capturas/resumen-tablero");

const A_LA_VISTA: SeccionResumen[] = ["piso", "atencion", "salidas", "pendientes", "guardia"];

const seccion = (page: Page, clave: SeccionResumen) => page.locator(`[data-seccion="${clave}"]`);

/**
 * Todo a la vista: los bloques sin plegar y una sola pestaña de Quirófano elegida. «Pendientes del
 * piso» sale solo si hay alguno abierto (pedido 136).
 */
async function todoALaVista(page: Page, { conPendientes = true } = {}) {
  for (const c of A_LA_VISTA)
    if (c !== "pendientes" || conPendientes) await expect(seccion(page, c)).toBeVisible();
  await expect(seccion(page, "pendientes")).toHaveCount(conPendientes ? 1 : 0);
  await expect(page.locator("[data-seccion][aria-expanded]")).toHaveCount(0);
  await expect(page.locator('[role="tab"][aria-selected="true"]')).toHaveCount(1);
  await expect(page.locator('[role="tabpanel"]:visible')).toHaveCount(1);
  // «Cómo va la guardia» va antes que los bloques de abajo.
  const guardia = await seccion(page, "guardia").boundingBox();
  const atencion = await seccion(page, "atencion").boundingBox();
  expect(guardia!.y).toBeLessThan(atencion!.y);
  await expect(page.locator("[data-volver-de-fabrica]")).toHaveCount(0);
}

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png`, fullPage: true });
}

/**
 * Un servicio con un grave (rojo en «Requiere atención») a cargo del primer médico de base, y otro
 * paciente estable con un pendiente abierto.
 */
async function conUnGrave(): Promise<{ s: ServicioCenso; nombre: string }> {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Grave ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "301", ingresoHaceHoras: 30 });
  const estable = await pacienteEn(s, {
    nombre: `Paciente Prueba Estable ${s.sufijo}`,
    cama: "302",
  });
  const c = await dispositivoDe(s.servicioId, s.residente);
  const pedido = await c.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: estable.estanciaId,
    p_tipo: "otro",
    p_descripcion: "Pendiente de prueba",
    p_datos: {},
    p_clave: randomUUID(),
  } as never);
  if (pedido.error) throw new Error(`pendiente: ${pedido.error.message}`);
  const { error } = await c.schema("app").rpc("fn_marcar_grave", {
    p_estancia: estanciaId,
    p_grave: true,
    p_motivo: "Sangrado activo",
  } as never);
  if (error) throw new Error(`grave: ${error.message}`);
  for (const id of [estanciaId, s.medicos[0].id])
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("id inválido");
  psql(
    `update public.estancias set medico_tratante_id = '${s.medicos[0].id}' where id = '${estanciaId}'`,
  );
  return { s, nombre };
}

for (const ancho of [390, 1280]) {
  test.describe(`a ${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: ancho === 390 ? 844 : 900 } });

    test("todo a la vista por rol: residente, médico de base y jefe", async ({ page, browser }) => {
      const { s, nombre } = await conUnGrave();
      await relojALas(page, s.servicioId, "11:00");

      // Residente.
      await entrarComoResidente(page, s);
      await page.goto("/hoy");
      await esperarHidratacion(tituloDeSeccion(page, "atencion"));
      // La entrada a «Pendientes» va arriba, fuera de los bloques.
      await expect(page.locator("[data-entrada-pendientes]")).toBeVisible();
      await todoALaVista(page);
      await expect(seccion(page, "atencion")).toContainText(nombre);
      await captura(page, `${ancho}-residente`);
      // Lo de un médico de base no se le agrega al residente.
      await expect(page.locator("[data-tus-pacientes]")).toHaveCount(0);

      // Médico de base (el tratante del grave): la misma pantalla, con «es tu paciente».
      const base = await browser.newContext({
        viewport: { width: ancho, height: 844 },
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      const pb = await base.newPage();
      await relojALas(pb, s.servicioId, "11:00");
      await pb.goto(`/e/${await crearEnlacePersona(s.servicioId, s.medicos[0].nombre)}`);
      await pb.goto("/hoy");
      await esperarHidratacion(tituloDeSeccion(pb, "atencion"));
      await todoALaVista(pb);
      await expect(seccion(pb, "atencion").locator("[data-tus-pacientes]")).toHaveText(
        "1 es tu paciente",
      );
      await expect(pb.getByRole("region", { name: "Requiere atención" })).toContainText(nombre);
      await base.close();
    });

    test("rojo cuando hay algo urgente, y la cuenta dice lo mismo que el contenido", async ({
      page,
    }) => {
      const { s, nombre } = await conUnGrave();
      await relojALas(page, s.servicioId, "11:00");
      await entrarComoResidente(page, s);
      await page.goto("/hoy");
      const atencion = seccion(page, "atencion");
      await expect(atencion).toHaveAttribute("data-rojo", "si");
      // §5.4: todo lo rojo de adentro tiene su título (o su pestaña) en rojo, y al revés.
      await nadaUrgenteEscondido(page);
      // La cuenta del bloque = renglones del contenido.
      const cuenta = Number(await atencion.locator("[data-cuenta]").textContent());
      const region = page.getByRole("region", { name: "Requiere atención" });
      await expect(region.locator('[data-atencion="graves"]')).toContainText(nombre);
      // Un renglón por cosa (cada quien que falta en la guardia es su propio renglón).
      await expect(region.locator("[data-atencion]")).toHaveCount(cuenta);
      // «Pendientes del piso» nunca se pone en rojo por antigüedad; las vacías, en gris.
      await expect(seccion(page, "pendientes")).toBeVisible();
      await expect(seccion(page, "pendientes")).not.toHaveAttribute("data-rojo", "si");
      await expect(seccion(page, "listos")).toHaveAttribute("data-vacia", "si");
      await abrirSeccion(page, "listos");
      await expect(seccion(page, "listos")).toContainText("Nadie espera fecha");
      await captura(page, `${ancho}-rojo-atencion`);
    });

    test("Quirófano en pestañas: una a la vez, con teclado, y las cifras llevan a la suya", async ({
      page,
    }) => {
      const { s } = await conUnGrave();
      await relojALas(page, s.servicioId, "11:00");
      await entrarComoResidente(page, s);
      await page.goto("/hoy");
      const manana = tituloDeSeccion(page, "manana");
      await esperarHidratacion(manana);
      await manana.click();
      await expect(seccion(page, "manana")).toBeVisible();
      await expect(seccion(page, "listos")).toBeHidden();
      // Flechas del teclado: a la siguiente pestaña.
      await page.keyboard.press("ArrowRight");
      await expect(tituloDeSeccion(page, "programados")).toHaveAttribute("aria-selected", "true");
      await expect(seccion(page, "programados")).toBeVisible();
      await expect(seccion(page, "manana")).toBeHidden();
      // La cifra del mosaico de Programados lleva a su pestaña (de un toque, aunque sea 0).
      await tituloDeSeccion(page, "listos").click();
      await expect(seccion(page, "programados")).toBeHidden();
      await page
        .locator("[data-programados]")
        .getByRole("button", { name: /^Programados con fecha: \d+$/ })
        .click();
      await expect(tituloDeSeccion(page, "programados")).toHaveAttribute("aria-selected", "true");
      await expect(seccion(page, "programados")).toBeVisible();
    });

    test("la guardia de hoy es una letra que despliega quién la cubre", async ({ page }) => {
      const { s } = await conUnGrave();
      await relojALas(page, s.servicioId, "11:00");
      await entrarComoResidente(page, s);
      await page.goto("/hoy");
      const chip = page.locator("[data-chip-guardia]");
      await esperarHidratacion(chip);
      await expect(page.locator("[data-guardia-hoy]")).toHaveCount(0);
      await chip.click();
      await expect(chip).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator("[data-guardia-hoy]")).toBeVisible();
      await chip.click();
      await expect(page.locator("[data-guardia-hoy]")).toHaveCount(0);
    });
  });
}

test.describe("jefe", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("el jefe ve el mismo tablero, todo a la vista", async ({ page }) => {
    const j = await sembrarJefatura();
    await relojALas(page, j.servicioId, "11:00");
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill(j.correo);
    await page.getByLabel("Contraseña").fill(j.contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/jefatura$/);
    await page.goto("/hoy");
    await esperarHidratacion(tituloDeSeccion(page, "atencion"));
    // Hospital sin pacientes: sin pendientes, su bloque no sale y lo demás sí.
    await todoALaVista(page, { conPendientes: false });
    await expect(page.getByRole("region", { name: /Cómo va la guardia/ })).toBeVisible();
    await captura(page, "1280-jefe");
  });
});
