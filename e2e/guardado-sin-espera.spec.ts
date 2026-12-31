import { expect, test, type Page } from "@playwright/test";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { entrarJefe } from "./apoyo/mi-servicio-bloques";
import { esAccion, esLecturaAparte } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import {
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";
import { tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * Un guardado no espera a lo que la pantalla lee sola, ni más de 8 s a lo que se lee por un toque
 * (`lib/navegacion/fila.ts`). Los guardados siguen de uno en uno, en su orden y una sola vez, y a
 * ninguno se le corta la espera. Con red lenta o que no contesta; datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ viewport: { width: 390, height: 844 }, actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Lo que tarda un guardado de siempre, con holgura para el CI. */
const PRONTO = { timeout: 6_000 };
const seCorto = (page: Page) => page.getByText("No se pudo completar");

/** Las lecturas que la pantalla hace sola: no contestan nunca, o tarda cada una `ms`. */
async function detenerLecturas(page: Page, ms: number | null) {
  const red = { detenidas: 0 };
  await page.route("**/api/lecturas/**", async (ruta) => {
    red.detenidas += 1;
    if (ms === null) return;
    await new Promise((ok) => setTimeout(ok, ms));
    await ruta.fallback().catch(() => {});
  });
  return red;
}

async function sembrar(page: Page) {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Fila ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "301", ingresoHaceHoras: 72 });
  await entrarComoResidente(page, s);
  /** Los pendientes que escribió la prueba, en el orden en que quedaron. */
  const guardados = () =>
    psql(`select coalesce(string_agg(descripcion, ' > ' order by creado_en), '')
            from public.pendientes where estancia_id = '${estanciaId}' and descripcion like 'Fila %'`);
  const agregar = async (texto: string) => {
    const boton = tarjetaPaciente(page, nombre).getByRole("button", {
      name: "Agregar pendiente",
      exact: true,
    });
    await esperarHidratacion(boton);
    await boton.click();
    await agregarPendiente(page.getByRole("dialog", { name: "Agregar pendiente" }), { texto });
  };
  return { abrir: () => page.goto(`/censo?paciente=${estanciaId}`), guardados, agregar };
}

for (const [red, ms] of [
  ["no contestan", null],
  ["tardan 5 s", 5_000],
] as const)
  test(`si las lecturas de la pantalla ${red}, el pendiente se guarda igual de pronto`, async ({
    page,
  }) => {
    const d = await sembrar(page);
    const lecturas = await detenerLecturas(page, ms);
    await d.abrir();
    await expect.poll(() => lecturas.detenidas, { timeout: 20_000 }).toBeGreaterThan(0);
    await d.agregar("Fila uno");
    await expect.poll(d.guardados, PRONTO).toBe("Fila uno");
    await d.agregar("Fila dos");
    await expect.poll(d.guardados, PRONTO).toBe("Fila uno > Fila dos");
    // Pasado el tope de las lecturas: nada se repite y el guardado bueno no trae un aviso de falla.
    await page.waitForTimeout(9_000);
    expect(d.guardados()).toBe("Fila uno > Fila dos");
    await expect(seCorto(page)).toHaveCount(0);
  });

test("si no contesta lo que se lee al abrir la hoja, el guardado sale a los 8 s, y sin aviso de falla", async ({
  page,
}) => {
  const d = await sembrar(page);
  await d.abrir();
  // La primera acción al abrir la hoja es su lectura; el guardado, la que trae el texto.
  let detenida = 0;
  await page.route("**/*", (ruta) => {
    const r = ruta.request();
    if (!detenida && esAccion(r) && !r.postData()?.includes("Fila uno")) {
      detenida = Date.now();
      return;
    }
    return ruta.fallback();
  });
  await d.agregar("Fila uno");
  await expect.poll(d.guardados, { timeout: 14_000 }).toBe("Fila uno");
  expect(detenida, "la hoja leyó al abrir").toBeGreaterThan(0);
  await page.waitForTimeout(2_000);
  expect(d.guardados()).toBe("Fila uno");
  await expect(seCorto(page)).toHaveCount(0);
});

test("un guardado que tarda más que ese tope no se corta: queda una vez, y el siguiente después", async ({
  page,
}) => {
  const d = await sembrar(page);
  await d.abrir();
  let salio = 0;
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (esAccion(r) && r.postData()?.includes("Fila uno")) {
      salio += 1;
      await new Promise((ok) => setTimeout(ok, 12_000));
    }
    await ruta.fallback().catch(() => {});
  });
  await d.agregar("Fila uno");
  await expect.poll(() => salio, { timeout: 10_000 }).toBe(1);
  await d.agregar("Fila dos");
  await expect.poll(d.guardados, { timeout: 25_000 }).toBe("Fila uno > Fila dos");
  await page.waitForTimeout(2_000);
  expect(d.guardados()).toBe("Fila uno > Fila dos");
  expect(salio).toBe(1);
  await expect(seCorto(page)).toHaveCount(0);
});

test.describe("con el jefe, en computadora", () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test("Jefatura y Administrativo: se guarda aunque lo que se lee solo no conteste", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await detenerLecturas(page, null);

    await page.goto("/jefatura/turnos");
    const encender = page.getByRole("switch", { name: "Dar turnos" });
    await esperarHidratacion(encender);
    await encender.check();
    await expect(page.getByText("Turnos encendidos. Revisa días, horario y cupo.")).toBeVisible(
      PRONTO,
    );

    await page.goto("/administrativo?vista=mes");
    const agregar = page.getByRole("button", { name: "Agregar", exact: true });
    await esperarHidratacion(agregar);
    await agregar.click();
    const hoja = page.getByRole("dialog").filter({ has: page.locator("[data-captura]") });
    await hoja.getByRole("button", { name: j.medicos[0] }).click();
    await hoja.getByRole("button", { name: "Permiso", exact: true }).click();
    await hoja.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByText("Ausencia guardada")).toBeVisible(PRONTO);
    expect(
      psql(`select count(*) from public.ausentismos
             where servicio_id = '${j.servicioId}' and anulado_en is null`),
    ).toBe("1");
    await expect(seCorto(page)).toHaveCount(0);
  });
});

/** Las pantallas que se ponen al día solas. Lo que leen al abrir y al volver no va en la fila. */
const QUIETAS = [
  "/censo",
  "/hoy",
  "/hoy/pase",
  "/pendientes",
  "/jefatura",
  "/administrativo",
  "/quirofano",
  "/configuracion",
];
test("abiertas y al volver a ellas, ninguna pantalla ocupa la fila de los guardados", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  await entrarJefe(page, j);
  const enFila: string[] = [];
  let aparte = 0;
  page.on("request", (r) => {
    if (esAccion(r)) enFila.push(`${new URL(r.url()).pathname} ${r.postData()?.slice(0, 80)}`);
    if (esLecturaAparte(r)) aparte += 1;
  });
  for (const ruta of QUIETAS) {
    await page.goto(ruta);
    await page.waitForTimeout(3_000);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForTimeout(1_500);
  }
  expect(enFila).toEqual([]);
  expect(aparte).toBeGreaterThan(QUIETAS.length);
});
