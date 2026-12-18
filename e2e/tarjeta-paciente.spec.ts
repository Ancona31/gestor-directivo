import { expect, test, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { esperarHidratacion, esperarTarjetaVisible } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { abrirBloque, tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * La tarjeta flotante del paciente (Ángel, 18 dic; reemplaza a la barra lateral): se abre desde el
 * censo y el pase, carga sola la placa (o el hueco para subirla), pasa al siguiente paciente con
 * la flecha y con el teclado en el orden de la pantalla de donde se abrió, pliega sus bloques
 * (y lo recuerda en el aparato) y se cierra con Escape. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const abierta = (page: Page) =>
  page.locator("dialog[data-tarjeta-paciente][open]:not([data-cerrando])");

/** Los ids de la lista de la tarjeta (en su orden) y cuál es el actual. */
async function listaDeLaTarjeta(page: Page) {
  return abierta(page).evaluate((d) => {
    const filas = [
      ...d.querySelectorAll<HTMLElement>("nav[data-riel-tarjeta] [data-fila-tarjeta]"),
    ];
    return {
      ids: filas.map((f) => f.getAttribute("data-fila-tarjeta")!),
      actual: filas.findIndex((f) => f.getAttribute("aria-current") === "true"),
    };
  });
}

async function escenario() {
  const s = await sembrarCensoIngreso();
  const uno = `Paciente Prueba Tarjeta Uno ${s.sufijo}`;
  const dos = `Paciente Prueba Tarjeta Dos ${s.sufijo}`;
  const tres = `Paciente Prueba Tarjeta Tres ${s.sufijo}`;
  const a = await pacienteEn(s, { nombre: uno, cama: "201", pendientes: ["curacion"] });
  const b = await pacienteEn(s, { nombre: dos, cama: "202", pendientes: ["curacion"] });
  await pacienteEn(s, { nombre: tres, cama: "203", pendientes: ["curacion"] });
  return { s, uno, dos, a, b };
}

for (const [vista, viewport] of [
  ["computadora", { width: 1440, height: 900 }],
  ["teléfono", { width: 390, height: 844 }],
] as const)
  test.describe(vista, () => {
    test.use({ viewport });

    test(`censo: abrir la tarjeta, pasar con la flecha, plegar un bloque y cerrar (${vista})`, async ({
      page,
    }) => {
      const e = await escenario();
      await entrarComoResidente(page, e.s);
      await page.goto("/censo");
      if (vista === "computadora") {
        const celda = page
          .locator("tr[data-clave]", { hasText: e.uno })
          .locator('td[data-columna="edad"]');
        await esperarHidratacion(celda);
        await celda.click();
      } else {
        const boton = page.getByRole("button", { name: new RegExp(e.uno) });
        await esperarHidratacion(boton);
        await boton.click();
      }
      const f = tarjetaPaciente(page, e.uno);
      await expect(f).toBeVisible({ timeout: 20_000 });
      await esperarTarjetaVisible(page);
      await expect(f).toHaveAttribute("aria-modal", "true");

      // La placa de la lesión: sin foto, el hueco para subirla (no un botón para «cargar»).
      await expect(f.locator("[data-placa], [data-hueco-placa]").first()).toBeVisible();
      // En el censo se ofrece el pase desde este paciente.
      await expect(f.locator("[data-pase-desde-ficha]")).toHaveCount(1);

      // Siguiente paciente con la flecha, en el orden del censo.
      const lista = await listaDeLaTarjeta(page);
      expect(lista.ids.length).toBeGreaterThanOrEqual(3);
      const destino =
        lista.actual < lista.ids.length - 1
          ? { boton: "[data-tarjeta-siguiente]", id: lista.ids[lista.actual + 1] }
          : { boton: "[data-tarjeta-anterior]", id: lista.ids[lista.actual - 1] };
      const siguiente = abierta(page).locator(destino.boton);
      await esperarHidratacion(siguiente);
      await siguiente.click();
      await expect(abierta(page)).toHaveAttribute("data-tarjeta-paciente", destino.id);
      await expect(abierta(page).locator("[data-posicion-tarjeta]")).toContainText(
        `de ${lista.ids.length}`,
      );

      // Con el teclado se regresa (en la computadora).
      if (vista === "computadora") {
        const tecla = destino.boton === "[data-tarjeta-siguiente]" ? "ArrowLeft" : "ArrowRight";
        await page.keyboard.press(tecla);
        await expect(abierta(page)).toHaveAttribute("data-tarjeta-paciente", e.a.estanciaId);
      }

      // Plegar «Pendientes»: dice cuántos quedan y se recuerda en este aparato.
      const t = abierta(page);
      const pendientes = await abrirBloque(t, "pendientes");
      const titulo = pendientes.locator("h3 button");
      await esperarHidratacion(titulo);
      await titulo.click();
      await expect(pendientes).toHaveAttribute("data-abierta", "no");
      await expect(t.locator('[data-resumen-seccion="pendientes"]')).toHaveText(/sin resolver/);
      await page.goto(`/censo?paciente=${e.b.estanciaId}`);
      const otra = tarjetaPaciente(page, e.dos);
      await expect(otra).toBeVisible({ timeout: 20_000 });
      await expect(otra.locator('[data-seccion-ficha="pendientes"]')).toHaveAttribute(
        "data-abierta",
        "no",
      );
      // «Abrir todo» abre todos los bloques.
      const abrirTodo = otra.locator("[data-abrir-todo]");
      await esperarHidratacion(abrirTodo);
      await abrirTodo.click();
      await expect(otra.locator('[data-seccion-ficha][data-abierta="no"]')).toHaveCount(0);

      // Escape cierra.
      await otra.locator("[data-abrir-todo]").focus();
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[data-tarjeta-paciente][open]")).toHaveCount(0);
    });
  });

test("pase de visita: la tarjeta pasa de paciente con el pase y no ofrece «pase desde aquí»", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  const e = await escenario();
  await entrarComoResidente(page, e.s);
  await page.goto(`/hoy/pase?paciente=${e.a.estanciaId}&filtro=todos`);
  const actual = page.locator("[data-actual][data-tarjeta-pase]").filter({ visible: true });
  await expect(actual).toHaveAttribute("data-tarjeta-pase", e.a.estanciaId, { timeout: 20_000 });
  const ficha = actual.getByRole("button", { name: "Ficha", exact: true });
  await esperarHidratacion(ficha);
  await ficha.click();
  const f = tarjetaPaciente(page, e.uno);
  await expect(f).toBeVisible({ timeout: 20_000 });
  await esperarTarjetaVisible(page);
  await expect(f.locator("[data-pase-desde-ficha]")).toHaveCount(0);

  const lista = await listaDeLaTarjeta(page);
  const destino =
    lista.actual < lista.ids.length - 1
      ? { tecla: "ArrowRight", id: lista.ids[lista.actual + 1] }
      : { tecla: "ArrowLeft", id: lista.ids[lista.actual - 1] };
  await page.keyboard.press(destino.tecla);
  await expect(abierta(page)).toHaveAttribute("data-tarjeta-paciente", destino.id);
  // Al cerrarla, el pase quedó en ese paciente.
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[data-tarjeta-paciente][open]")).toHaveCount(0);
  await expect(actual).toHaveAttribute("data-tarjeta-pase", destino.id);
});
