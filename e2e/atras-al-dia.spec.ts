import { expect, test, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { entrarJefe } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import {
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * «Atrás» a una pantalla sin en vivo (los embudos del censo, Configuración): Next la enseña tal como
 * se dejó. Lo que cambió otra persona mientras tanto se ve ahí también, sin perder lo elegido.
 * Contra el Supabase local y con datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ viewport: { width: 1280, height: 800 }, actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const T = { timeout: 15_000 };
const actualizando = (page: Page) => page.locator("[data-actualizando]");

/** Como un toque a un enlace: dentro de la app, sin volver a cargarla. */
async function ir(page: Page, href: string) {
  await page.evaluate((h) => {
    const w = window as unknown as { next: { router: { push: (h: string) => void } } };
    w.next.router.push(h);
  }, href);
  await expect(page).toHaveURL((u) => u.pathname === href, T);
}

async function sembrar() {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Atras ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, {
    nombre,
    cama: "301",
    ingresoHaceHoras: 72,
    pendientes: ["curacion"],
  });
  const otro = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
  /** Desde otro equipo, otra persona. */
  const enOtroEquipo = async (fn: string, datos: object) => {
    const { error } = await otro.schema("app").rpc(fn as never, datos as never);
    expect(error).toBeNull();
  };
  /** Le cambia la cama y le agrega un pendiente: el segundo cambio se ve en Resumen. */
  const cambiarCama = async (cama: string) => {
    await enOtroEquipo("fn_cambiar_cama", { p_estancia: estanciaId, p_cama: cama });
    await enOtroEquipo("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: "otro",
      p_descripcion: "Avisar al familiar",
    });
  };
  return { s, nombre, estanciaId, cambiarCama, enOtroEquipo };
}

/** Resumen ya lo dice: el en vivo releyó esa pantalla. */
const pendientesAbiertos = (page: Page, n: number) =>
  page.getByRole("button", { name: `Pendientes abiertos: ${n}` }).locator("visible=true");

for (const embudo of ["egreso", "grave", "cama"])
  for (const en of ["/hoy", "/mas"])
    test(`«atrás» a ${embudo} desde ${en}: se ve la cama que cambió otra persona`, async ({
      page,
    }) => {
      const d = await sembrar();
      await entrarComoResidente(page, d.s);
      await page.goto(`/censo/${d.estanciaId}/${embudo}`);
      const pantalla = page.locator("main").locator("visible=true").first();
      await expect(pantalla).toContainText("301");
      await esperarHidratacion(pantalla.getByRole("button").first());
      await ir(page, en);
      await page.waitForTimeout(3_000); // el canal de Resumen ya escucha
      await d.cambiarCama("377");
      if (en === "/hoy") await expect(pendientesAbiertos(page, 2)).toBeVisible(T);
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`/${embudo}$`));
      await expect(pantalla).toContainText("377", T);
      await expect(pantalla).not.toContainText("301");
      await expect(actualizando(page)).toHaveCount(0, T);
    });

test("«atrás» al egreso de quien ya egresó otra persona: lo dice, no vuelve a preguntar", async ({
  page,
}) => {
  const d = await sembrar();
  await entrarComoResidente(page, d.s);
  await page.goto(`/censo/${d.estanciaId}/egreso`);
  const pregunta = page.getByText("¿Cómo egresa?").locator("visible=true");
  await expect(pregunta.first()).toBeVisible();
  await ir(page, "/hoy");
  await page.waitForTimeout(3_000);
  await d.enOtroEquipo("fn_egresar_censo", {
    p_estancia: d.estanciaId,
    p_tipo: "defuncion",
    p_pendientes: "uno_por_uno",
    p_decisiones: [
      {
        pendiente_id: psql(
          `select id from public.pendientes where estancia_id = '${d.estanciaId}'`,
        ),
        decision: "no_aplica",
      },
    ],
  });
  await expect(pendientesAbiertos(page, 0)).toBeVisible(T);
  await page.goBack();
  await expect(page.getByText("No está en el censo").locator("visible=true")).toBeVisible(T);
  await expect(pregunta).toHaveCount(0);
});

test("«atrás» sin red: la pantalla sigue, dice «Actualizando» y se pone al día al volver la red", async ({
  page,
  context,
}) => {
  const d = await sembrar();
  await entrarComoResidente(page, d.s);
  await page.goto(`/censo/${d.estanciaId}/grave`);
  const pantalla = page.locator("main").locator("visible=true").first();
  await esperarHidratacion(pantalla.getByRole("button").first());
  await ir(page, "/mas");
  await d.cambiarCama("377");
  await context.setOffline(true);
  await page.goBack();
  await expect(pantalla).toContainText("301");
  await expect(actualizando(page)).toBeVisible();
  await page.waitForTimeout(4_000);
  await expect(pantalla).toContainText("301");
  await expect(actualizando(page)).toBeVisible();
  await context.setOffline(false);
  await expect(pantalla).toContainText("377", T);
  await expect(actualizando(page)).toHaveCount(0, T);
});

async function enMedicosDeBase(page: Page) {
  const j = await sembrarJefatura();
  const nombre = `Medico Prueba Atras ${Math.random().toString(16).slice(2, 8)}`;
  const id = await idDe(j.servicioId, j.medicos[1]);
  await entrarJefe(page, j);
  await page.goto("/configuracion/personas/medicos");
  const renglon = page.locator(`[data-persona='${id}']`).locator("visible=true").first();
  await expect(renglon).toContainText(j.medicos[1]);
  /** Otra persona le corrige el nombre. */
  const cambiarNombre = () =>
    psql(`update public.personal set nombre_completo = '${nombre}' where id = '${id}'`);
  return { renglon, nombre, cambiarNombre };
}

test("«atrás» a Médicos de base: se ve el nombre que cambió otra persona", async ({ page }) => {
  const { renglon, nombre, cambiarNombre } = await enMedicosDeBase(page);
  await ir(page, "/hoy");
  await expect(page.getByRole("heading", { level: 1, name: "Resumen de piso" })).toBeVisible();
  await page.waitForTimeout(3_000);
  cambiarNombre();
  await page.goBack();
  await expect(renglon).toContainText(nombre, T);
  await expect(actualizando(page)).toHaveCount(0, T);
});

test("«atrás» con algo escrito y la lectura lenta: se sigue escribiendo y no se pierde nada", async ({
  page,
}) => {
  const { renglon, nombre, cambiarNombre } = await enMedicosDeBase(page);
  const campo = page.getByRole("searchbox").locator("visible=true").first();
  await esperarHidratacion(campo);
  await campo.fill("prueba");
  // Elegir a alguien cambia la dirección sin navegar.
  await renglon.click();
  await expect(page).toHaveURL(/[?]persona=/);
  const direccion = page.url();
  await ir(page, "/mas");
  cambiarNombre();
  await page.route("**/*", async (ruta) => {
    const h = ruta.request().headers();
    if (h["rsc"] && !h["next-router-prefetch"]) await new Promise((ok) => setTimeout(ok, 3_000));
    await ruta.fallback();
  });
  await page.goBack();
  await expect(campo).toHaveValue("prueba");
  await expect(actualizando(page)).toBeVisible();
  await campo.focus();
  await campo.press("Home");
  await campo.press("Delete");
  await campo.press("ArrowRight");
  await expect(renglon).toContainText(nombre, T);
  await expect(campo).toHaveValue("rueba");
  await expect(campo).toBeFocused();
  expect(await campo.evaluate((x: HTMLInputElement) => x.selectionStart)).toBe(1);
  await expect(renglon).toHaveAttribute("aria-current", "true");
  expect(page.url()).toBe(direccion);
  await expect(actualizando(page)).toHaveCount(0, T);
});

test("«atrás» y enseguida otro módulo: el toque no espera a la relectura", async ({ page }) => {
  const d = await sembrar();
  await entrarComoResidente(page, d.s);
  await page.goto("/mas");
  const censo = page.locator('nav a[href="/censo"]').locator("visible=true").first();
  await esperarHidratacion(censo);
  await censo.click();
  const fila = page.locator("tr[data-clave]", { hasText: d.nombre });
  await expect(fila).toBeVisible();
  await page.waitForTimeout(3_000);
  const relectura = page.waitForRequest((r) => {
    const h = r.headers();
    return !!h["rsc"] && !h["next-router-prefetch"] && new URL(r.url()).pathname === "/mas";
  });
  await page.route("**/*", async (ruta) => {
    const h = ruta.request().headers();
    if (h["rsc"] && !h["next-router-prefetch"]) await new Promise((ok) => setTimeout(ok, 6_000));
    await ruta.fallback();
  });
  await page.goBack();
  await expect(page).toHaveURL(/\/mas$/);
  await relectura;
  await censo.click();
  await expect(fila).toBeVisible({ timeout: 2_000 });
  await expect(page).toHaveURL(/\/censo$/);
});
