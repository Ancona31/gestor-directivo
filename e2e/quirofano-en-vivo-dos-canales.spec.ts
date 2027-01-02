import { expect, test, type Page } from "@playwright/test";
import { rutaAparte } from "./apoyo/red";
import {
  adelantarTareasDelMinuto,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { haySupabase, ipDePrueba, POR_CAMBIOS, motivoSinSupabase } from "./apoyo/supabase";

/**
 * Quirófano oye dos canales: el de Piso (el marco) y el suyo. Un mismo cambio los mueve a los dos y cada
 * uno relee por su lado. Si la dirección se cambió sin pasar por la página, Next puede no reconocer lo
 * que llega y, con dos `router.refresh()` a la vez, recarga el documento entero: se pierde la hoja
 * abierta y lo escrito. Aquí: ni se recarga ni se pierde un cambio. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ viewport: { width: 1440, height: 900 }, actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const RUTA = /\/quirofano(\?|$)/;
const T = { timeout: 20_000 };
const direccion = (page: Page) => new URL(page.url()).searchParams;

/**
 * La página tarda como en un teléfono (las lecturas que salen juntas se encuentran). Devuelve los
 * documentos enteros que se pidan desde aquí: no debe haber ninguno.
 */
async function lecturasLentas(page: Page): Promise<string[]> {
  const documentos: string[] = [];
  page.on("request", (r) => {
    if (r.isNavigationRequest()) documentos.push(r.url());
  });
  await page.route(/\/quirofano|miServicioDeUnos/, async (ruta) => {
    if (!ruta.request().headers()["next-router-prefetch"])
      await new Promise((r) => setTimeout(r, 600));
    await ruta.continue();
  });
  // Los dos canales ya oyen antes de que otro cambie nada.
  await page.waitForTimeout(2_500);
  return documentos;
}

/** Otra persona programa al de Piso: lo avisan el canal de Piso y el de Quirófano. */
async function otroProgramaAlDePiso(esc: Escenario, fecha: string) {
  const jefe = await clienteJefe(esc.j);
  const { error } = await jefe.schema("app").rpc("fn_ms_programar", {
    p_ref_tipo: "estancia",
    p_ref_id: esc.piso,
    p_sala: esc.sala1,
    p_fecha: fecha,
    p_turno: "matutino",
    p_espacio: 1,
    p_duracion_min: 60,
    p_codigos: {
      procedimiento_cie9: "79.35",
      procedimiento_texto: "RAFI de prueba",
      diagnostico_cie10: "S72.3",
      diagnostico_texto: "Fractura de prueba",
    },
  } as never);
  expect(error).toBeNull();
}

test("Mi servicio: un cambio que avisan los dos canales no recarga la página, y el que llega en medio no se pierde", async ({
  page,
}) => {
  const esc = await sembrarMiServicio();
  adelantarTareasDelMinuto(esc);
  await entrarJefe(page, esc.j);
  // `?programar=` se quita de la dirección sin pasar por la página: es cuando Next puede no reconocer
  // lo que relee. Se suelta al paciente tomado para que sea buen momento de releer.
  await page.goto(`/quirofano?vista=semana&fecha=${esc.lunes}&programar=${esc.cx.maria}`);
  await expect(page.locator("[data-ms-banda='tomada']")).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => direccion(page).has("programar")).toBe(false);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-ms-banda='tomada']")).toHaveCount(0);
  const documentos = await lecturasLentas(page);
  const turno = (sala: string, n: number) =>
    page.locator(`[data-ms-turno='${sala}|${esc.dia(n)}|matutino'] [data-ms-chip]`);
  const relee = page.waitForRequest(
    (r) =>
      // Con el registro de cambios, Quirófano lee solo a quien cambió; el marco no relee.
      POR_CAMBIOS
        ? rutaAparte("miServicioDeUnos").test(r.url())
        : RUTA.test(r.url()) && r.method() === "GET" && !r.headers()["next-router-prefetch"],
    T,
  );
  await otroProgramaAlDePiso(esc, esc.dia(3));
  // Mientras se relee, alguien mueve otra.
  await relee;
  const jefe = await clienteJefe(esc.j);
  const { error } = await jefe.schema("app").rpc("fn_ms_mover", {
    p_programacion: esc.prog.rosa,
    p_version: null,
    p_sala: esc.sala2,
    p_fecha: esc.dia(2),
    p_turno: "matutino",
    p_espacio: 1,
  } as never);
  expect(error).toBeNull();
  // Antes de los 10 s en que un refresco sin aterrizar se da por perdido.
  await expect(turno(esc.sala2, 2)).toContainText("Rosa", { timeout: 9_000 });
  await expect(turno(esc.sala1, 3)).toHaveCount(1);
  await page.waitForLoadState("networkidle");
  expect(documentos).toEqual([]);
});

test("la mesa: un cambio que avisan los dos canales tampoco recarga la página", async ({
  page,
}) => {
  const esc = await sembrarMiServicio();
  adelantarTareasDelMinuto(esc);
  await entrarJefe(page, esc.j);
  await page.goto(`/quirofano/colegiada?semana=${esc.lunes}`);
  await expect(page.locator("[data-mesa-lienzo][data-vista='semana']")).toBeVisible(T);
  const vistas = page.getByRole("group", { name: "Vista" });
  await vistas.getByRole("button", { name: "Día" }).click();
  await expect.poll(() => direccion(page).get("vista")).toBe("dia");
  const lienzo = page.locator("[data-mesa-lienzo]:visible");
  await lienzo.getByText(/^Mié/).first().click();
  await expect(lienzo).toContainText("Miércoles");
  const documentos = await lecturasLentas(page);
  await expect(lienzo).not.toContainText("RAFI de prueba");
  await otroProgramaAlDePiso(esc, esc.dia(2));
  // Cada canal relee a su modo; si uno ya trajo el cambio, el otro no lo repite. Cuenta que se vea.
  await expect(lienzo).toContainText("RAFI de prueba", T);
  await page.waitForTimeout(3_000);
  await page.waitForLoadState("networkidle");
  expect(documentos).toEqual([]);
  await expect(page.locator("[data-mesa-lienzo][data-vista='dia']")).toBeVisible();
});
