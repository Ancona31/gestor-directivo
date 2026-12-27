import { expect, test, type Page } from "@playwright/test";
import { entrarJefe, sembrarMiServicio } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * En la mesa y en la programación oficial se ve lo que dice la dirección, también al volver con «atrás»
 * después de cambiar de día o de vista sin pasar por el servidor. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ viewport: { width: 1440, height: 900 }, actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const T = { timeout: 30_000 };
const direccion = (page: Page) => new URL(page.url()).searchParams;

async function entrar(page: Page) {
  const e = await sembrarMiServicio();
  psql(`insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
        values ('${e.unidadId}', '${e.servicioId}', '${e.jefePersonal}', '${e.servicioId}')
        on conflict do nothing`);
  await entrarJefe(page, e.j);
  return e;
}

/** Más pantallas de las que el navegador de la app guarda montadas, y de regreso con «atrás». */
async function irLejosYVolver(page: Page) {
  const rutas = ["/mas", "/censo", "/jefatura", "/quirofano", "/configuracion", "/mas"];
  for (const ruta of rutas) {
    await page.evaluate(
      (r) =>
        (window as unknown as { next: { router: { push(r: string): void } } }).next.router.push(r),
      ruta,
    );
    await expect(page).toHaveURL((u) => u.pathname === ruta, T);
    await page.waitForLoadState("networkidle");
  }
  for (const ruta of ["/configuracion", "/quirofano", "/jefatura", "/censo", "/mas"]) {
    await page.goBack();
    await expect(page).toHaveURL((u) => u.pathname === ruta, T);
  }
  await page.goBack();
}

test("la programación oficial: al volver, el día es el de la dirección", async ({ page }) => {
  const e = await entrar(page);
  const abierta = page.locator("[data-programacion-oficial]:visible");
  await page.goto(`/quirofano/colegiada/oficial?dia=${e.dia(2)}`);
  const otro = page.locator(`[data-dia='${e.dia(1)}']`).first();
  await esperarHidratacion(otro);
  await expect(abierta).toHaveAttribute("data-programacion-oficial", e.dia(2), T);
  await otro.click();
  await expect(abierta).toHaveAttribute("data-programacion-oficial", e.dia(1));
  await expect.poll(() => direccion(page).get("dia")).toBe(e.dia(1));
  await irLejosYVolver(page);
  await expect(abierta).toHaveAttribute("data-programacion-oficial", e.dia(1), T);
  // Y así se queda cuando llega la lectura.
  await page.waitForTimeout(2_000);
  await expect(abierta).toHaveAttribute("data-programacion-oficial", e.dia(1));
  expect(direccion(page).get("dia")).toBe(e.dia(1));
});

for (const [boton, vista] of [
  ["Día", "dia"],
  ["Todos", "todos"],
] as const)
  test(`la mesa en ${boton}: al volver del mes y de otras pantallas sigue en ${boton}`, async ({
    page,
  }) => {
    const e = await entrar(page);
    const vistas = page.getByRole("group", { name: "Vista" });
    const opcion = (nombre: string) => vistas.getByRole("button", { name: nombre, exact: true });
    const lienzo = page.locator("[data-mesa-lienzo]:visible");
    const seVe = async (v: string) => {
      await expect(lienzo).toHaveAttribute("data-vista", v, T);
      // Al volver, la barra pasa unos milisegundos por la que leyó el servidor.
      await expect.poll(() => direccion(page).get("vista"), T).toBe(v);
    };
    await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
    await esperarHidratacion(opcion(boton));
    await expect(lienzo).toHaveAttribute("data-vista", "semana", T);
    await opcion(boton).click();
    await seVe(vista);
    await opcion("Mes").click();
    await expect.poll(() => direccion(page).get("vista"), T).toBe("mes");
    await expect(page.getByText("Cargando el mes…")).toHaveCount(0, T);

    await page.goBack();
    await seVe(vista);
    await page.waitForTimeout(2_000);
    await seVe(vista);
    // «Adelante» regresa al mes, y otra vez «atrás».
    await page.goForward();
    await seVe("mes");
    await page.goBack();
    await seVe(vista);

    await irLejosYVolver(page);
    await seVe(vista);
    await page.waitForTimeout(2_000);
    await seVe(vista);
  });
