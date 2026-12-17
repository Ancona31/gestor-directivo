import { devices, expect, test, type Page } from "@playwright/test";
import { abrirSeccion } from "./apoyo/secciones";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import {
  enLaEntrega,
  instanteDelRelevo,
  relojALas,
  relojEnVentanaEntrega,
  ventanaEntregaBD,
} from "./apoyo/entrega";
import { pacienteEn } from "./apoyo/salidas";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Ronda de correcciones de Piso del 2 dic (Ángel probó la entrega en la app instalada), contra el
 * Supabase local y con datos ficticios:
 *  - punto 3: el acceso a la entrega solo se ve de las 05:00 a las 07:00 siguientes (0592: pasada
 *    la hora de corte sigue, como entrega tardía; reloj del navegador inyectado: nada depende de
 *    la hora real);
 *  - punto 4: en «Preparar para mañana» la casilla ya no se desmarca y vuelve a aparecer;
 *  - puntos 26 a 30: chips de la tarjeta, concentrado de pendientes, «Pendientes: N» en la
 *    revisión final y la franja «Guardia A → Guardia A» que se despliega.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const siguiente = (page: Page) =>
  actual(page).getByRole("button", { name: "Siguiente" }).first().click();

function uuid(v: string) {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error("id inválido");
  return v;
}

/** La hora de corte del servicio (de fábrica 09:00; las demás pruebas usan todo el relevo). */
function corteALas(servicioId: string, hhmm: string) {
  psql(`update public.configuracion_servicio
           set banderas = jsonb_set(coalesce(banderas, '{}'::jsonb), '{censo,entrega_hora_corte}', '"${hhmm}"')
         where servicio_id = '${uuid(servicioId)}'`);
}

test.describe("punto 3: el acceso a la entrega de las 05:00 a las 07:00 siguientes", () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  for (const [hora, visible] of [
    ["04:59", false],
    ["05:00", true],
    ["07:30", true],
    ["08:59", true],
    // Pasada la hora de corte la guardia todavía la entrega, como tardía (Ángel, 5 dic; 0592).
    ["09:00", true],
    ["13:00", true],
    ["23:30", true],
  ] as const) {
    test(`a las ${hora} ${visible ? "se ve" : "no se ve"} (corte 09:00): Hoy, barra lateral y ⌘4`, async ({
      page,
    }) => {
      const s = await sembrarCensoIngreso();
      corteALas(s.servicioId, "09:00");
      await relojALas(page, s.servicioId, hora);
      await entrarComoResidente(page, s);
      await page.goto("/hoy");
      await expect(page.getByRole("heading", { level: 1, name: "Resumen de piso" })).toBeVisible();
      const lateral = page.getByRole("navigation", { name: "Secciones" });
      // La barra lateral ya leyó su ventana (Hoy en el piso siempre está).
      await expect(
        lateral.getByRole("link", { name: "Resumen de piso", exact: true }),
      ).toBeVisible();
      await page.waitForLoadState("networkidle");
      const boton = page.locator("[data-acceso-entrega]");
      const enLateral = lateral.getByRole("link", { name: "Entrega de guardia", exact: true });
      if (visible) {
        await expect(boton).toBeVisible();
        await expect(enLateral).toBeVisible();
        await page.keyboard.press("Control+4");
        await expect(page).toHaveURL(/\/hoy\/entrega$/);
      } else {
        await expect(boton).toHaveCount(0);
        await expect(enLateral).toHaveCount(0);
        await page.keyboard.press("Control+4");
        await page.waitForTimeout(600);
        await expect(page).toHaveURL(/\/hoy$/);
        // La línea que informa cómo va la entrega sigue (no es un acceso).
        await expect(page.locator("[data-entrega-estado]").first()).toBeVisible();
      }
    });
  }

  test("con la pantalla abierta, el botón aparece a las 05:00, sigue pasado el corte y se va a las 07:00 siguientes", async ({
    page,
  }) => {
    const s = await sembrarCensoIngreso();
    corteALas(s.servicioId, "09:00");
    const cinco = instanteDelRelevo(s.servicioId, "05:00");
    await page.clock.setFixedTime(new Date(cinco - 8_000)); // 04:59:52
    await entrarComoResidente(page, s);
    await page.goto("/hoy");
    const boton = page.locator("[data-acceso-entrega]");
    await page.waitForLoadState("networkidle");
    await expect(boton).toHaveCount(0);
    // Pasan las 05:00: la pantalla se pinta sola en el cambio (temporizador al borde).
    await page.clock.setFixedTime(new Date(cinco + 1_000));
    await expect(boton).toBeVisible({ timeout: 20_000 });
    // Pasada la hora de corte sigue (entrega tardía) y a las 07:00 siguientes se va: ya le toca
    // a la guardia siguiente.
    const corte = instanteDelRelevo(s.servicioId, "09:00");
    await page.clock.setFixedTime(new Date(corte + 60_000));
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(boton).toBeVisible();
    const { fin } = ventanaEntregaBD(s.servicioId);
    expect(fin - instanteDelRelevo(s.servicioId, "07:00")).toBe(24 * 3600_000);
    await page.clock.setFixedTime(new Date(fin - 6_000));
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(boton).toBeVisible();
    await page.clock.setFixedTime(new Date(fin + 1_000));
    await expect(boton).toHaveCount(0, { timeout: 20_000 });
  });

  test("teléfono: «Más» solo la ofrece dentro de la ventana", async ({ browser }) => {
    const s = await sembrarCensoIngreso();
    corteALas(s.servicioId, "09:00");
    for (const [hora, visible] of [
      ["06:00", true],
      ["04:00", false],
    ] as const) {
      const ctx = await browser.newContext({
        ...devices["iPhone 15"],
        viewport: { width: 390, height: 844 },
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      const page = await ctx.newPage();
      await relojALas(page, s.servicioId, hora);
      await entrarComoResidente(page, s);
      await page.goto("/mas");
      await expect(page.getByRole("link", { name: /Mi acceso|Tema/ }).first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expect(page.getByRole("link", { name: "Entrega de guardia" })).toHaveCount(
        visible ? 1 : 0,
      );
      await ctx.close();
    }
  });
});

test.describe("punto 4: Preparar para mañana", () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  /** Una cirugía programada para mañana (lo que lista «Preparar para mañana»). */
  async function operaManana(s: ServicioCenso) {
    const { estanciaId } = await pacienteEn(s, {
      nombre: `Paciente Prueba Mañana ${s.sufijo}`,
      cama: "240",
    });
    const e = uuid(estanciaId);
    return psql(`
      with e as (select id, paciente_id, unidad_id, servicio_id from public.estancias where id = '${e}'),
           c as (insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen,
                                              estado, diagnostico_cie10, procedimiento_planeado_texto)
                 select unidad_id, servicio_id, paciente_id, id, 'piso', 'programada', 'S52.5',
                        'Osteosíntesis de radio distal'
                   from e returning id, unidad_id, servicio_id),
           z as (select coalesce(app.zona_horaria_servicio(c.servicio_id), 'UTC') as z from c)
      insert into public.cirugia_preparacion (unidad_id, servicio_id, cirugia_id, estancia_id, fecha_cirugia)
      select c.unidad_id, c.servicio_id, c.id, '${e}',
             (((now() at time zone z.z) - interval '7 hours')::date) + 1
        from c, z
      returning cirugia_id`);
  }

  test("al marcar una casilla se queda marcada: no se desmarca ni vuelve a aparecer", async ({
    page,
  }) => {
    const s = await sembrarCensoIngreso();
    const cirugia = uuid(await operaManana(s));
    await entrarComoResidente(page, s);
    await page.goto("/hoy");
    // La página termina de cargar (y de pedir lo suyo) antes de abrir la sección plegada.
    await page.waitForLoadState("networkidle");
    await abrirSeccion(page, "manana");
    const seccion = page.locator('[data-seccion="manana"]');
    const ayuno = seccion.getByRole("checkbox", { name: "Ayuno" });
    await expect(ayuno).not.toBeChecked();
    await page.waitForLoadState("networkidle");
    // Se anota lo que se PINTA en cada cuadro desde el toque hasta que la base y la pantalla se
    // ponen al día (la acción, su refresh() y la lectura nueva).
    await ayuno.evaluate((input: HTMLInputElement) => {
      const w = window as unknown as { __cuadros: boolean[] };
      w.__cuadros = [];
      const mirar = () => {
        const vivo =
          (document.querySelector(`#${CSS.escape(input.id)}`) as HTMLInputElement | null) ?? input;
        w.__cuadros.push(vivo.checked);
        if (w.__cuadros.length < 400) requestAnimationFrame(mirar);
      };
      requestAnimationFrame(mirar);
    });
    await ayuno.click();
    await expect
      .poll(() =>
        psql(
          // p3 (0974): la casilla palomea el pendiente «Indicar ayuno» de la cirugía.
          `select exists (select from public.pendientes where estado = 'resuelto'
                             and datos #>> '{preparacion,cirugia_id}' = '${cirugia}'
                             and datos #>> '{preparacion,tarea}' = 'ayuno')`,
        ),
      )
      .toBe("t");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500);
    const cuadros = await page.evaluate(
      () => (window as unknown as { __cuadros: boolean[] }).__cuadros,
    );
    const desde = cuadros.indexOf(true);
    expect(desde).toBeGreaterThanOrEqual(0);
    // Desde que se marcó, nunca se ve vacía.
    expect(cuadros.slice(desde).every(Boolean)).toBe(true);
    await expect(ayuno).toBeChecked();
    // Y al recargar sigue marcada (lo dice la base).
    // (Tablero: tras recargar se vuelve a elegir la pestaña «Mañana».)
    await page.reload();
    await page.waitForLoadState("networkidle");
    await abrirSeccion(page, "manana");
    await expect(
      page.locator('[data-seccion="manana"]').getByRole("checkbox", { name: "Ayuno" }),
    ).toBeChecked();
  });
});

test.describe("puntos 26 a 30: la entrega", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("tarjeta con chips, concentrado de pendientes, «Pendientes: N» y la franja que se despliega", async ({
    page,
  }) => {
    const s = await sembrarCensoIngreso();
    await pacienteEn(s, {
      nombre: `Paciente Prueba Chips ${s.sufijo}`,
      cama: "305",
      pendientes: ["rx_control", "curacion"],
      ingresoEn: enLaEntrega(s.servicioId, 20),
    });
    await pacienteEn(s, {
      nombre: `Paciente Prueba Curación ${s.sufijo}`,
      cama: "312",
      pendientes: ["curacion"],
      ingresoEn: enLaEntrega(s.servicioId, 10),
    });
    await relojEnVentanaEntrega(page, s.servicioId);
    await entrarComoResidente(page, s);
    await page.goto("/hoy/entrega");
    // Sin portada (2 dic): la entrega abre en el primer paciente, con su sección en un separador.
    await expect(actual(page).locator("[data-separador-seccion='ingresos']")).toContainText(
      "Ingresos de la guardia · 2",
    );

    // Punto 26: chips de estado (como el censo), días y pendientes.
    const tarjeta = actual(page).locator("[data-tarjeta-entrega]");
    await expect(tarjeta).toContainText(`Paciente Prueba Chips ${s.sufijo}`);
    const chips = tarjeta.locator("[data-chips-paciente]");
    await expect(chips.locator("[data-chip='estado']")).toHaveText("En evolución");
    await expect(chips.locator("[data-chip='dias']")).toHaveText(/^\d+ días?$/);
    await expect(chips.locator("[data-chip='pendientes']")).toHaveText(/^\d+ pendientes?$/);

    // Hasta el concentrado (punto 28): por tipo, con conteo, cama y nombre.
    for (let i = 0; i < 30; i++) {
      if (/^Pendientes · \d+$/.test((await pregunta(page).textContent()) ?? "")) break;
      await siguiente(page);
    }
    await expect(pregunta(page)).toHaveText(/^Pendientes · \d+$/);
    const total = Number(((await pregunta(page).textContent()) ?? "").replace(/\D/g, ""));
    const curaciones = actual(page).locator("[data-grupo-pendiente='curaciones']");
    await expect(curaciones.locator("[data-conteo]")).toHaveText("2");
    await expect(curaciones.locator("[data-renglon-pendiente]")).toHaveCount(2);
    await expect(curaciones.locator("[data-renglon-pendiente]").first()).toContainText("305");
    await expect(curaciones.locator("[data-renglon-pendiente]").nth(1)).toContainText("312");
    await expect(
      actual(page).locator("[data-grupo-pendiente='rayos_x'] [data-renglon-pendiente]"),
    ).toContainText([`Paciente Prueba Chips ${s.sufijo}`]);

    // Revisión final (punto 29): «Pendientes: N» en lo que se entrega.
    await siguiente(page);
    await expect(pregunta(page)).toHaveText("Guardia A entrega a Guardia A");
    await expect(actual(page).locator("[data-resumen-pendientes]")).toContainText(
      `${total} pendientes`,
    );

    // Punto 30: sin tablas; la franja nace plegada y se despliega al tocarla.
    const franja = actual(page).locator("[data-franja-guardias]");
    await expect(actual(page).locator("table")).toHaveCount(0);
    await expect(franja).toHaveAttribute("data-franja-guardias", "plegada");
    await expect(franja.locator("[data-circulo]")).toHaveCount(2);
    const boton = franja.getByRole("button", { name: /Guardia A entrega a Guardia A/ });
    await expect(boton).toHaveAttribute("aria-expanded", "false");
    await expect(franja.getByText(s.residente).first()).not.toBeVisible();
    await boton.click();
    await expect(boton).toHaveAttribute("aria-expanded", "true");
    await expect(franja.locator("[data-equipo='entrega']").getByText(s.residente)).toBeVisible();
    await boton.click();
    await expect(boton).toHaveAttribute("aria-expanded", "false");
    await expect(franja.getByText(s.residente).first()).not.toBeVisible();
  });
});
