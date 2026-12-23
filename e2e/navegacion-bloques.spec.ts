import { devices, expect, test, type Page } from "@playwright/test";
import {
  crearEnlacePersona,
  haySupabase,
  horaLocalDelServicio,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { relojEnVentanaEntrega } from "./apoyo/entrega";

// Navegación por bloques (maqueta navegacion-bloques.html) contra el Supabase local, con datos
// ficticios: aterrizaje del jefe en el tablero, bloques y destinos, engrane de Configuración,
// médico sin selector ni Configuración, y teléfonos del jefe y del médico.
test.skip(!haySupabase, motivoSinSupabase);

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

test.describe("escritorio", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("el jefe aterriza en el tablero del servicio, con estado vacío digno", async ({ page }) => {
    const j = await sembrarJefatura();
    // Nada que resolver: la guardia que se debe (0592: de 07:00 a 07:00, a cualquier hora) ya la
    // entregó su residente, a tiempo; si no, sale en «Pide tu decisión» (0581) y, entregada
    // tarde o por el jefe, cuenta en «Entregas no hechas» (0222, 0592).
    horaLocalDelServicio(j.servicioId, 3);
    psql(`insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde,
                                               entrega_por, pacientes, entregada_en, relevo, tarde)
          select s.unidad_id, s.id, gen_random_uuid(), app.inicio_guardia_del_relevo(s.id, d.dia),
                 p.id, 0, now(), d.dia, false
            from public.servicios s
            cross join lateral (select app.relevo_que_se_debe(s.id, now()) as dia) d
            join public.personal p on p.servicio_id = s.id and p.nombre_completo = '${j.residente}'
           where s.id = '${j.servicioId}'`);
    await entrarJefe(page, j);
    await expect(
      page.getByRole("heading", { level: 1, name: "Tablero del servicio" }),
    ).toBeVisible();
    // Tablero del servicio (17 dic): «Pide tu decisión», el calendario, Piso, Administrativo e
    // Indicadores.
    await expect(page.getByRole("region", { name: "Pide tu decisión" })).toContainText(
      "Nada espera tu decisión.",
    );
    await expect(page.getByRole("region", { name: "Calendario del servicio" })).toBeVisible();
    const piso = page.getByRole("region", { name: "Piso", exact: true });
    await expect(piso).toBeVisible();
    await expect(piso.locator("[data-cifra='graves']")).toContainText("Ninguno");
    await expect(page.getByRole("region", { name: "Administrativo" })).toBeVisible();
    // Lo que aún no existe: punteado, «En construcción», sin una sola cifra.
    const indicadores = page.getByRole("region", { name: "Indicadores: en construcción" });
    await expect(indicadores).toContainText("En construcción");
    await expect(indicadores).not.toContainText(/\d/);
    // Sin listas de pacientes ni pendientes en el tablero.
    await expect(page.getByRole("region", { name: "Pendientes del piso" })).toHaveCount(0);
    // Una sola puerta por bloque: Piso lleva a Resumen de piso.
    await piso.getByRole("link", { name: "Resumen de piso" }).click();
    await expect(page).toHaveURL(/\/hoy$/);
  });

  test("bloques y destinos: Hoy, Censo e Ingresar a un clic desde Inicio y atajos", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    // La Entrega de guardia solo se ve de las 05:00 a las 07:00 siguientes (2 dic, punto 3; 0592).
    await relojEnVentanaEntrega(page, j.servicioId);
    await entrarJefe(page, j);
    const lateral = page.getByRole("navigation", { name: "Secciones" });
    const bloques = page.getByRole("navigation", { name: "Bloque" });
    // Piso y Quirófano (0850); los que aún no existen se ven atenuados, con «pronto», y no son
    // enlaces (decisión 29).
    await expect(bloques.getByRole("link")).toHaveText(["Piso", "Quirófano"]);
    await expect(bloques.locator("[data-bloque-pronto]")).toHaveText([
      "Administrativopronto",
      "Indicadorespronto",
    ]);
    await expect(lateral.locator("[data-bloque-pronto]")).toHaveCount(2);
    // Inicio lleva directo a los destinos de cada bloque.
    for (const n of ["Resumen de piso", "Censo", "Ingresar", "Entrega de guardia", "Mi servicio"]) {
      await expect(lateral.getByRole("link", { name: n, exact: true })).toBeVisible();
    }
    await lateral.getByRole("link", { name: "Censo", exact: true }).click();
    await expect(page).toHaveURL(/\/censo$/);
    await expect(bloques.getByRole("link", { name: "Piso" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await expect(lateral.getByRole("link", { name: "Censo", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // La barra lateral del bloque muestra solo sus destinos (Configuración va aparte, al fondo).
    await expect(lateral.getByRole("link", { name: "Médicos de base" })).toHaveCount(0);

    await page.getByRole("link", { name: "Inicio" }).click();
    await expect(page).toHaveURL(/\/jefatura$/);
    // Quirófano: su bloque, con su destino elegido y la pantalla en llano (aún sin tablero).
    await bloques.getByRole("link", { name: "Quirófano" }).click();
    await expect(page).toHaveURL(/\/quirofano$/);
    await expect(bloques.getByRole("link", { name: "Quirófano" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await expect(lateral.getByRole("link", { name: "Mi servicio" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
    await bloques.getByRole("link", { name: "Piso" }).click();
    await expect(page).toHaveURL(/\/hoy$/);

    // Atajos: Ctrl 2 → Censo, Ctrl 1 → Hoy, Ctrl , → Configuración. El escuchador vive en la
    // barra lateral desde antes del primer pintado y no se quita al navegar: un solo toque
    // basta en cuanto la ruta cambió (antes se perdía si llegaba antes del efecto).
    const atajo = async (tecla: string, ruta: RegExp) => {
      await page.keyboard.press(tecla);
      await expect(page).toHaveURL(ruta);
    };
    await atajo("Control+2", /\/censo$/);
    await atajo("Control+1", /\/hoy$/);
    await expect(page.locator("[data-engrane]:visible")).toHaveCount(1); // el marco del jefe ya cargó
    await atajo("Control+Comma", /\/configuracion$/);
  });

  test("engrane → Configuración → volver al bloque", async ({ page }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await page.goto("/censo");
    const lateral = page.getByRole("navigation", { name: "Secciones" });
    await lateral.getByRole("link", { name: /^Configuración/ }).click();
    await expect(page).toHaveURL(/\/configuracion$/);
    await expect(page.getByRole("heading", { level: 1, name: "Configuración" })).toBeVisible();
    // Las siete partes (propuesta configuracion-organizacion), en la barra lateral.
    for (const n of [
      "Personas y acceso",
      "Hospital e identidad",
      "Piso",
      "Quirófano",
      "Material",
      "Avisos",
      "Mi cuenta",
    ]) {
      await expect(lateral.getByRole("link", { name: new RegExp(`^${n}`) })).toBeVisible();
    }
    await lateral.getByRole("link", { name: /^Personas y acceso/ }).click();
    await expect(page).toHaveURL(/\/configuracion\/personas$/);
    // Entrega 2A: Personas y acceso en pestañas (Solicitudes es la de entrada).
    await page
      .getByRole("navigation", { name: "Tipos de persona" })
      .getByRole("link", { name: /^Médicos de base/ })
      .click();
    await expect(page).toHaveURL(/\/configuracion\/personas\/medicos$/);
    await expect(lateral.getByRole("link", { name: /^Personas y acceso/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // La pantalla de antes sigue en su ruta y marca su parte.
    await page.goto("/jefatura/plantilla");
    await expect(lateral.getByRole("link", { name: /^Personas y acceso/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // Hoy en el piso sigue a un clic con el selector de bloque.
    await expect(page.getByRole("navigation", { name: "Bloque" })).toBeVisible();
    // Tras una carga completa, «Volver a» sale primero con el destino de fábrica y toma el
    // recordado al hidratar: se espera a que apunte al censo antes de tocarlo.
    const volver = lateral.getByRole("link", { name: "Volver a Piso" });
    await expect(volver).toHaveAttribute("href", /\/censo$/);
    await volver.click();
    await expect(page).toHaveURL(/\/censo$/);

    // Accesos: la pantalla nueva, con el camino a Dispositivos (lo que antes vivía ahí).
    await page.goto("/jefatura/accesos");
    await expect(page.getByRole("heading", { level: 1, name: "Accesos" })).toBeVisible();
    // Dispositivos es la pestaña Equipos de Personas y acceso (la ruta de antes lleva ahí).
    await page.getByRole("link", { name: /Dispositivos con acceso/ }).click();
    await expect(page).toHaveURL(/\/configuracion\/personas\/equipos$/);
    await expect(page.getByRole("heading", { level: 1, name: "Personas y acceso" })).toBeVisible();
  });

  test("médico: solo Piso, sin selector, sin Inicio ni Configuración", async ({ page }) => {
    const j = await sembrarJefatura();
    // La Entrega de guardia solo se ve de las 05:00 a las 07:00 siguientes (2 dic, punto 3; 0592).
    await relojEnVentanaEntrega(page, j.servicioId);
    await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
    await expect(page).toHaveURL(/\/hoy$/);
    const lateral = page.getByRole("navigation", { name: "Secciones" });
    for (const n of ["Resumen de piso", "Censo", "Ingresar", "Entrega de guardia"]) {
      await expect(lateral.getByRole("link", { name: n, exact: true })).toBeVisible();
    }
    await expect(page.getByRole("navigation", { name: "Bloque" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Inicio" })).toHaveCount(0);
    await expect(page.locator("[data-engrane]")).toHaveCount(0);
    // Las rutas de la jefatura no le responden: van a la entrada del jefe.
    for (const ruta of ["/jefatura", "/jefatura/accesos", "/configuracion/piso"]) {
      await page.goto(ruta);
      await expect(page).toHaveURL(/\/entrar/);
      await expect(page.getByRole("heading", { name: "Configuración" })).toHaveCount(0);
    }
    // Su Configuración es solo «Mi cuenta», directo, sin lista de partes (también la ruta de antes).
    for (const ruta of ["/configuracion", "/jefatura/configuracion"]) {
      await page.goto(ruta);
      await expect(page).toHaveURL(/\/configuracion$/);
      await expect(page.getByRole("heading", { level: 1, name: "Mi cuenta" })).toBeVisible();
      await expect(page.getByRole("link", { name: /Personas y acceso/ })).toHaveCount(0);
    }
  });
});

test.describe("teléfono", () => {
  const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 15"];
  test.use({
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
    viewport: { width: 390, height: 844 },
  });

  test("jefe: píldora de bloque con Inicio, Piso, Quirófano y Configuración; pestañas por bloque", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await expect(
      page.getByRole("heading", { level: 1, name: "Tablero del servicio" }),
    ).toBeVisible();
    // En Inicio no hay pestañas.
    await expect(page.getByRole("navigation", { name: "Secciones" })).toHaveCount(0);
    const pildora = page.getByRole("button", { name: /Bloque: Inicio/ });
    await pildora.click();
    const menu = page.getByRole("menu", { name: "Cambiar de bloque" });
    // Los bloques que aún no existen, atenuados con «pronto» y sin navegar (decisión 29).
    await expect(menu.getByRole("menuitem")).toHaveText([
      "Inicio",
      "Piso",
      "Quirófano",
      "Administrativopronto",
      "Indicadorespronto",
      "Configuración",
    ]);
    await expect(menu.getByRole("menuitem", { name: /Indicadores/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await menu.getByRole("menuitem", { name: /Indicadores/ }).dispatchEvent("click");
    await expect(page).toHaveURL(/\/jefatura$/);
    await expect(menu).toBeVisible();
    // Quirófano: sus pestañas.
    await menu.getByRole("menuitem", { name: "Quirófano" }).click();
    await expect(page).toHaveURL(/\/quirofano$/);
    await expect(page.getByRole("navigation", { name: "Secciones" }).getByRole("link")).toHaveText([
      "Mi servicio",
      "Colegiada",
      "Solicitudes",
      "Más",
    ]);
    // «Ajustes de quirófano» está dentro de «Más» del bloque.
    await page
      .getByRole("navigation", { name: "Secciones" })
      .getByRole("link", { name: "Más" })
      .click();
    await expect(page).toHaveURL(/\/quirofano\/mas$/);
    await expect(page.getByRole("link", { name: "Ajustes de quirófano" })).toBeVisible();
    await page.getByRole("button", { name: /Bloque: Quirófano/ }).click();
    await menu.getByRole("menuitem", { name: "Piso" }).click();
    await expect(page).toHaveURL(/\/hoy$/);
    const pestanas = page.getByRole("navigation", { name: "Secciones" });
    await expect(pestanas.getByRole("link")).toHaveText(["Resumen", "Censo", "Ingresar", "Más"]);
    await page.getByRole("button", { name: /Bloque: Piso/ }).click();
    await page.getByRole("menuitem", { name: "Configuración" }).click();
    await expect(page).toHaveURL(/\/configuracion$/);
    await expect(page.getByRole("navigation", { name: "Secciones" })).toHaveCount(0);
  });

  test("médico: Hoy · Censo · Ingresar · Más, sin píldora de bloque", async ({ page }) => {
    const j = await sembrarJefatura();
    // La Entrega de guardia solo se ve de las 05:00 a las 07:00 siguientes (2 dic, punto 3; 0592).
    await relojEnVentanaEntrega(page, j.servicioId);
    await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
    await expect(page).toHaveURL(/\/hoy$/);
    await expect(page.locator("[data-pildora-bloque]")).toHaveCount(0);
    const pestanas = page.getByRole("navigation", { name: "Secciones" });
    await expect(pestanas.getByRole("link")).toHaveText(["Resumen", "Censo", "Ingresar", "Más"]);
    await pestanas.getByRole("link", { name: "Más" }).click();
    await expect(page).toHaveURL(/\/mas$/);
    await expect(page.getByRole("link", { name: "Entrega de guardia" })).toBeVisible();
    // «Mi acceso» y «Tema» se reúnen en «Mi cuenta» (entrega 2A).
    await expect(page.getByRole("link", { name: /Mi cuenta/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Cerrar sesión/ })).toBeVisible();
    await expect(page.getByText("Configuración")).toHaveCount(0);
  });
});
