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
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Secciones plegadas del Resumen de piso (S1, §5.3 de
 * docs/propuestas/pase-de-visita-modo-pendientes-y-secciones.md), contra el Supabase local y con
 * datos ficticios: cómo viene de fábrica para cada rol, lo abierto se recuerda en el aparato (y
 * «Volver a como viene de fábrica»), la sección se pone en rojo cuando hay algo urgente, y el
 * estado sobrevive a ir a otra pantalla de la app y volver sin recargar. Capturas en
 * docs/capturas/s1-secciones-plegadas/ solo con CAPTURAS_S1=1.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 120_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.CAPTURAS_S1 === "1";
const RAIZ = resolve("docs/capturas/s1-secciones-plegadas");

const PLEGADAS: SeccionResumen[] = [
  "atencion",
  "listos",
  "les-falta",
  "manana",
  "programados",
  "salidas",
  "pendientes",
  "guardia",
];

const seccion = (page: Page, clave: SeccionResumen) => page.locator(`[data-seccion="${clave}"]`);

/** De fábrica: solo «El piso ahora» abierta; todas las demás plegadas con su cuenta y su línea. */
async function comoDeFabrica(page: Page) {
  await expect(seccion(page, "piso")).toHaveAttribute("data-abierta", "si");
  await expect(tituloDeSeccion(page, "piso")).toHaveAttribute("aria-expanded", "true");
  for (const c of PLEGADAS) {
    await expect(seccion(page, c)).toHaveAttribute("data-abierta", "no");
    await expect(tituloDeSeccion(page, c)).toHaveAttribute("aria-expanded", "false");
    // Plegada: el contenido no se ve ni se alcanza; la línea de resumen sí.
    await expect(page.locator(`#cuerpo-${c}`)).toBeHidden();
    await expect(seccion(page, c).locator("[data-linea]")).not.toBeEmpty();
  }
  await expect(page.locator("[data-volver-de-fabrica]")).toBeDisabled();
}

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png`, fullPage: true });
}

/** Un servicio con un grave (rojo en «Requiere atención») a cargo del primer médico de base. */
async function conUnGrave(): Promise<{ s: ServicioCenso; nombre: string }> {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Grave ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "301", ingresoHaceHoras: 30 });
  await pacienteEn(s, { nombre: `Paciente Prueba Estable ${s.sufijo}`, cama: "302" });
  const c = await dispositivoDe(s.servicioId, s.residente);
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

    test("de fábrica por rol: residente, médico de base y jefe", async ({ page, browser }) => {
      const { s, nombre } = await conUnGrave();
      await relojALas(page, s.servicioId, "11:00");

      // Residente.
      await entrarComoResidente(page, s);
      await page.goto("/hoy");
      await esperarHidratacion(tituloDeSeccion(page, "atencion"));
      // La tarjeta «Ahora» sigue arriba, fuera de las secciones.
      await expect(page.locator("[data-ahora]")).toBeVisible();
      await comoDeFabrica(page);
      await captura(page, `${ancho}-residente-de-fabrica`);
      // Lo de un médico de base no se le agrega al residente.
      await expect(seccion(page, "atencion").locator("[data-linea]")).not.toContainText(
        /\btus? pacientes?\b/,
      );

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
      await comoDeFabrica(pb);
      await expect(seccion(pb, "atencion").locator("[data-linea]")).toContainText(
        "1 es tu paciente",
      );
      await abrirSeccion(pb, "atencion");
      await expect(pb.getByRole("region", { name: "Requiere atención" })).toContainText(nombre);
      await base.close();
    });

    test("rojo cuando hay algo urgente, y la línea dice lo mismo que el contenido", async ({
      page,
    }) => {
      const { s, nombre } = await conUnGrave();
      await relojALas(page, s.servicioId, "11:00");
      await entrarComoResidente(page, s);
      await page.goto("/hoy");
      const atencion = seccion(page, "atencion");
      await expect(atencion).toHaveAttribute("data-rojo", "si");
      await expect(atencion.locator("[data-linea]")).toHaveText(/^1 grave/);
      // §5.4: todo lo rojo de adentro tiene su título en rojo, y al revés.
      await nadaUrgenteEscondido(page);
      // La cuenta de la sección = renglones del contenido.
      const cuenta = Number(await atencion.locator("[data-cuenta]").textContent());
      await abrirSeccion(page, "atencion");
      const region = page.getByRole("region", { name: "Requiere atención" });
      await expect(region).toContainText(nombre);
      await expect(region.locator('[data-atencion="graves"]')).toContainText(nombre);
      // Un renglón por cosa (cada quien que falta en la guardia es su propio renglón).
      await expect(region.locator("[data-atencion]")).toHaveCount(cuenta);
      // «Pendientes del piso» nunca se pone en rojo por antigüedad; las vacías, en gris.
      await expect(seccion(page, "pendientes")).not.toHaveAttribute("data-rojo", "si");
      await expect(seccion(page, "listos")).toHaveAttribute("data-vacia", "si");
      await expect(seccion(page, "listos").locator("[data-linea]")).toHaveText(
        "Nadie espera fecha",
      );
      await captura(page, `${ancho}-rojo-atencion-abierta`);
    });

    test("recuerda lo abierto (por persona, en el aparato) y vuelve a como viene de fábrica", async ({
      page,
    }) => {
      const { s } = await conUnGrave();
      await relojALas(page, s.servicioId, "11:00");
      await entrarComoResidente(page, s);
      await page.goto("/hoy");
      // Teclado: el título es un botón; Enter abre y cierra.
      const titulo = tituloDeSeccion(page, "pendientes");
      await esperarHidratacion(titulo);
      await titulo.focus();
      await page.keyboard.press("Enter");
      await expect(titulo).toHaveAttribute("aria-expanded", "true");
      await expect(page.getByRole("region", { name: "Pendientes del piso" })).toBeVisible();
      // Cerrar la que viene abierta también se recuerda.
      await tituloDeSeccion(page, "piso").click();
      await expect(seccion(page, "piso")).toHaveAttribute("data-abierta", "no");
      await expect(page.locator("[data-volver-de-fabrica]")).toBeEnabled();

      await page.reload();
      await expect(seccion(page, "pendientes")).toHaveAttribute("data-abierta", "si");
      await expect(seccion(page, "piso")).toHaveAttribute("data-abierta", "no");
      await expect(seccion(page, "atencion")).toHaveAttribute("data-abierta", "no");

      // Es de esta persona: otra persona en el mismo aparato la ve de fábrica.
      await page.goto(`/e/${await crearEnlacePersona(s.servicioId, s.medicos[1].nombre)}`);
      await page.goto("/hoy");
      await esperarHidratacion(tituloDeSeccion(page, "piso"));
      await comoDeFabrica(page);

      // De vuelta el residente: lo suyo sigue; «Volver a como viene de fábrica» lo deshace.
      await entrarComoResidente(page, s);
      await page.goto("/hoy");
      await expect(seccion(page, "pendientes")).toHaveAttribute("data-abierta", "si");
      const volver = page.locator("[data-volver-de-fabrica]");
      await esperarHidratacion(volver);
      await volver.click();
      await comoDeFabrica(page);
      await page.reload();
      await comoDeFabrica(page);
      const residenteId = await idDe(s.servicioId, s.residente);
      expect(
        await page.evaluate(
          (k) => window.localStorage.getItem(k),
          `gd:hoy-secciones:personal:${residenteId}`,
        ),
      ).toBeNull();
    });

    test("ir a otra pantalla de la app y volver sin recargar conserva lo abierto", async ({
      page,
    }) => {
      const { s } = await conUnGrave();
      await relojALas(page, s.servicioId, "11:00");
      await entrarComoResidente(page, s);
      await page.goto("/hoy");
      await abrirSeccion(page, "atencion", "salidas");
      // Marca en la ventana: si la página se recargara, desaparecería.
      await page.evaluate(
        () => ((window as unknown as { sinRecargar: boolean }).sinRecargar = true),
      );
      await page.getByRole("link", { name: "Censo", exact: true }).first().click();
      await expect(page).toHaveURL(/\/censo/);
      await page
        .getByRole("link", { name: ancho === 390 ? "Resumen" : "Resumen de piso", exact: true })
        .first()
        .click();
      await expect(page).toHaveURL(/\/hoy$/);
      expect(
        await page.evaluate(() => (window as unknown as { sinRecargar?: boolean }).sinRecargar),
      ).toBe(true);
      await expect(seccion(page, "atencion")).toHaveAttribute("data-abierta", "si");
      await expect(seccion(page, "salidas")).toHaveAttribute("data-abierta", "si");
      await expect(seccion(page, "pendientes")).toHaveAttribute("data-abierta", "no");
      await expect(page.getByRole("region", { name: "Requiere atención" })).toBeVisible();
    });
  });
}

test.describe("jefe", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("de fábrica: el jefe ve las mismas secciones, plegadas igual", async ({ page }) => {
    const j = await sembrarJefatura();
    await relojALas(page, j.servicioId, "11:00");
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill(j.correo);
    await page.getByLabel("Contraseña").fill(j.contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/jefatura$/);
    await page.goto("/hoy");
    await esperarHidratacion(tituloDeSeccion(page, "piso"));
    await comoDeFabrica(page);
    await abrirSeccion(page, "guardia");
    await expect(page.getByRole("region", { name: "Cómo va la guardia" })).toBeVisible();
    await captura(page, "1280-jefe-de-fabrica");
  });
});
