import { expect, test, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { esAccion } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import { dispositivoDe, haySupabase, idDe, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * Marcar como visto se guarda, pero no cambia lo que se ve en los demás módulos: al volver a ellos sigue
 * saliendo de inmediato lo último, y no el esqueleto. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const T = { timeout: 30_000 };
/** Mucho menos de lo que tarda el servidor más cercano, con margen para un equipo cargado. */
const EN_EL_ACTO = { timeout: 1_500 };

async function sembrar() {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Visto ${s.sufijo}`;
  const p = await pacienteEn(s, { nombre, cama: "301", ingresoHaceHoras: 72 });
  const otro = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
  const pedir = async (texto: string, para: string | null) => {
    const { error } = await otro.schema("app").rpc("fn_pedir_pendiente", {
      p_estancia: p.estanciaId,
      p_tipo: "otro",
      p_descripcion: texto,
      ...(para ? { p_para: await idDe(s.servicioId, para) } : {}),
    } as never);
    if (error) throw new Error(`pedir: ${error.message}`);
  };
  return { s, nombre, estanciaId: p.estanciaId, pedir };
}

const modulo = (page: Page, href: string) =>
  page.locator(`nav a[href="${href}"]`).locator("visible=true").first();
const quieta = async (page: Page) => {
  await expect(page.locator("main [data-esqueleto]:visible")).toHaveCount(0, T);
  await page.waitForLoadState("networkidle");
};
async function ir(page: Page, href: string) {
  await modulo(page, href).click();
  await expect.poll(() => new URL(page.url()).pathname, T).toBe(href);
  await quieta(page);
}
/** La lectura de esa pantalla no llega: lo que se vea salió de la memoria de la pestaña. */
const detener = (page: Page, href: string) =>
  page.route("**/*", async (ruta) => {
    const r = ruta.request();
    const h = r.headers();
    if (new URL(r.url()).pathname === href && h["rsc"] && !h["next-router-prefetch"]) return;
    await ruta.fallback();
  });
/** La acción que marca como visto: contestó, y lo guardó. */
const marcado = (page: Page, con: RegExp) =>
  page.waitForResponse((r) => esAccion(r.request()) && con.test(r.request().postData() ?? ""), T);

test("abrir la ficha con un pendiente nuevo no borra lo último de los demás módulos", async ({
  page,
}) => {
  const d = await sembrar();
  await d.pedir(`Avisar al familiar ${d.s.sufijo}`, null);
  await entrarComoResidente(page, d.s);
  await page.goto("/hoy");
  await esperarHidratacion(modulo(page, "/censo"));
  await expect(page.getByRole("heading", { level: 1, name: "Resumen de piso" })).toBeVisible(T);
  await quieta(page);
  await ir(page, "/censo");
  const visto = marcado(page, new RegExp(`^\\["${d.estanciaId}"\\]$`));
  await page.locator("tr[data-clave]", { hasText: d.nombre }).getByText(d.nombre).first().click();
  const ficha = tarjetaPaciente(page, d.nombre);
  await expect(ficha).toBeVisible(T);
  await (await visto).finished();
  await page.keyboard.press("Escape");
  await expect(ficha).toHaveCount(0);
  await detener(page, "/hoy");
  await modulo(page, "/hoy").click();
  await expect(page.getByRole("heading", { level: 1, name: "Resumen de piso" })).toBeVisible(
    EN_EL_ACTO,
  );
  await expect(page.locator("main [data-esqueleto]:visible")).toHaveCount(0);
  await expect(page.locator("[data-actualizando]")).toBeVisible();
});

test("el aviso de lo que le asignaron al residente no borra lo último de los demás módulos", async ({
  page,
}) => {
  const d = await sembrar();
  await entrarComoResidente(page, d.s);
  await page.goto("/censo");
  await esperarHidratacion(modulo(page, "/hoy"));
  await quieta(page);
  await ir(page, "/hoy");
  // Se lo asignan ahora: el aviso sale solo y queda visto.
  const visto = page.waitForResponse(
    (r) => esAccion(r.request()) && /^\[\["[0-9a-f-]{36}"\]\]$/.test(r.request().postData() ?? ""),
    { timeout: 45_000 },
  );
  await d.pedir(`Pedir placa ${d.s.sufijo}`, d.s.residente);
  await (await visto).finished();
  await quieta(page);
  await detener(page, "/censo");
  await modulo(page, "/censo").click();
  await expect(page.locator("tr[data-clave]", { hasText: d.nombre })).toBeVisible(EN_EL_ACTO);
  await expect(page.locator("main [data-esqueleto]:visible")).toHaveCount(0);
  await expect(page.locator("[data-actualizando]")).toBeVisible();
});
