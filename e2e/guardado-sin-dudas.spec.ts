import { expect, test, type Page } from "@playwright/test";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import {
  clienteDePruebas,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
} from "./apoyo/supabase";
import { abrirBloque, tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * Se pierde la RESPUESTA de algo que se guardaba (la petición sí llegó y la base sí guardó): la ficha
 * sigue en pie, dice que no se sabe, lo escrito sigue ahí y reintentar no duplica. Contra el Supabase
 * local y con datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Deja pasar la siguiente acción que cumpla `es`, espera a que termine en el servidor y corta su respuesta. */
async function cortarRespuesta(page: Page, es: (cuerpo: string) => boolean) {
  const corte = { hechas: 0 };
  await page.route("**/censo**", async (ruta) => {
    const p = ruta.request();
    if (corte.hechas || p.method() !== "POST" || !p.headers()["next-action"])
      return ruta.fallback();
    if (!es(p.postData() ?? "")) return ruta.fallback();
    corte.hechas++;
    await ruta.fetch();
    await ruta.abort("connectionreset");
  });
  return corte;
}

const aviso = (page: Page) => page.locator("[data-sin-respuesta]");

async function sembrarPaciente() {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Respuesta ${s.sufijo}`;
  const p = await pacienteEn(s, { nombre, cama: "301", ingresoHaceHoras: 72 });
  return { s, nombre, estanciaId: p.estanciaId };
}

test("al agregar un pendiente: no se cae, no afirma nada, conserva lo escrito y reintentar no duplica", async ({
  page,
}) => {
  const { s, nombre, estanciaId } = await sembrarPaciente();
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${estanciaId}`);
  const ficha = tarjetaPaciente(page, nombre);
  const agregar = ficha.getByRole("button", { name: "Agregar pendiente", exact: true });
  await esperarHidratacion(agregar);
  await agregar.click();
  const hoja = page.getByRole("dialog", { name: "Agregar pendiente" });
  const texto = `Curación de prueba ${s.sufijo}`;
  const corte = await cortarRespuesta(page, (c) => c.includes(texto));
  await agregarPendiente(hoja, { texto });

  await expect(aviso(page)).toContainText("No sabemos si se guardó");
  expect(corte.hechas).toBe(1);
  await expect(hoja).toBeVisible();
  await expect(hoja.getByLabel("Pendiente", { exact: true })).toHaveValue(texto);
  await expect(page.locator("[data-ficha-error]")).toHaveCount(0);
  await expect(page.getByText("Pendiente agregado")).toHaveCount(0);

  const bd = clienteDePruebas();
  const guardados = async () => {
    const { data, error } = await bd
      .from("pendientes")
      .select("id")
      .eq("estancia_id", estanciaId)
      .eq("descripcion", texto);
    if (error) throw new Error(error.message);
    return data.length;
  };
  // La base sí lo había guardado.
  await expect(async () => expect(await guardados()).toBe(1)).toPass();

  await aviso(page).getByRole("button", { name: "Reintentar" }).click();
  await expect(hoja).toBeHidden();
  await expect(aviso(page)).toHaveCount(0);
  await expect(page.getByText("Pendiente agregado").first()).toBeVisible();
  await expect(async () => expect(await guardados()).toBe(1)).toPass();
});

test("al quitar grave: la ficha sigue en pie, dice que no se sabe y reintentar lo confirma una vez", async ({
  page,
}) => {
  const { s, nombre, estanciaId } = await sembrarPaciente();
  const c = await dispositivoDe(s.servicioId, s.residente);
  const { error } = await c.schema("app").rpc("fn_marcar_grave", {
    p_estancia: estanciaId,
    p_grave: true,
    p_motivo: "Sangrado activo",
  } as never);
  if (error) throw new Error(`grave: ${error.message}`);
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${estanciaId}`);
  const ficha = tarjetaPaciente(page, nombre);
  const acciones = await abrirBloque(ficha, "acciones");
  const quitar = acciones.getByRole("button", { name: /Quitar grave/ });
  await esperarHidratacion(quitar);
  const corte = await cortarRespuesta(page, (x) => x.includes(estanciaId) && x.includes("false"));
  await quitar.click();

  await expect(aviso(page)).toContainText("No sabemos si se guardó");
  expect(corte.hechas).toBe(1);
  await expect(ficha).toBeVisible();
  await expect(page.locator("[data-ficha-error]")).toHaveCount(0);
  await expect(page.getByText("Ya no está grave")).toHaveCount(0);

  const bd = clienteDePruebas();
  const estancia = async () => {
    const { data, error: e } = await bd
      .from("estancias")
      .select("grave, version")
      .eq("id", estanciaId)
      .single();
    if (e) throw new Error(e.message);
    return data;
  };
  await expect(async () => expect((await estancia()).grave).toBe(false)).toPass();
  const { version } = await estancia();

  await aviso(page).getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByText("Ya no está grave").first()).toBeVisible();
  await expect(aviso(page)).toHaveCount(0);
  // Repetirlo no volvió a escribir en la base.
  expect(await estancia()).toEqual({ grave: false, version });
});

for (const viewport of [
  { width: 320, height: 700 },
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
])
  test(`el aviso no tapa los botones de la hoja, las pestañas ni los títulos, ${viewport.width} px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const { s, nombre, estanciaId } = await sembrarPaciente();
    await entrarComoResidente(page, s);
    await page.goto(`/censo?paciente=${estanciaId}`);
    const ficha = tarjetaPaciente(page, nombre);
    const agregar = ficha.getByRole("button", { name: "Agregar pendiente", exact: true });
    await esperarHidratacion(agregar);
    await agregar.click();
    const hoja = page.getByRole("dialog", { name: "Agregar pendiente" });
    const texto = `Curación de prueba ${s.sufijo}`;
    await cortarRespuesta(page, (c) => c.includes(texto));
    await agregarPendiente(hoja, { texto });
    // En una hoja va arriba: sus botones están abajo.
    await expect(aviso(page)).toHaveAttribute("data-lugar", "arriba");
    await expect(aviso(page)).toContainText(nombre);
    for (const b of await hoja
      .getByRole("button")
      .filter({ hasText: /^Agregar$/ })
      .all())
      await b.click({ trial: true });

    // En la página, abajo, sobre las pestañas; también al cambiar de pantalla sin recargar.
    await page.keyboard.press("Escape");
    await expect(hoja).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(ficha).toHaveCount(0);
    const nav = page.locator("nav").filter({ visible: true }).first();
    for (const donde of ["Resumen", "Censo"]) {
      const enlace = nav.getByRole("link", { name: new RegExp(`^${donde}`) }).first();
      await enlace.click();
      await expect(page).toHaveURL(donde === "Censo" ? /\/censo/ : /\/hoy/);
      await expect(aviso(page)).toHaveAttribute("data-lugar", "abajo");
      await expect(aviso(page)).toBeInViewport({ ratio: 1 });
      const titulo = page.getByRole("heading", { level: 1 }).filter({ visible: true }).first();
      const a = (await aviso(page).boundingBox())!;
      const t = (await titulo.boundingBox())!;
      expect(a.y).toBeGreaterThan(t.y + t.height);
      for (const l of await nav.getByRole("link").filter({ visible: true }).all())
        await l.click({ trial: true });
    }
    await aviso(page).getByRole("button", { name: "Cerrar" }).click();
    await expect(aviso(page)).toHaveCount(0);
  });
