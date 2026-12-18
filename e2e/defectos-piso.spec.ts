import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { abrirSeccion } from "./apoyo/secciones";
import {
  materialSiLoPide,
  entrarComoResidente,
  estanciaDe,
  nssFicticio,
  sembrarCensoIngreso,
  type ServicioCenso,
  estudioDeImagen,
} from "./apoyo/censo";
import {
  cierreAbiertoEnBD,
  enLaEntrega,
  relojEnVentanaEntrega,
  ventanaEntregaBD,
} from "./apoyo/entrega";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Defectos D1–D13 de la mesa de Piso (docs/propuestas/mesa/02-piso.md, «Defectos encontrados»),
 * contra el Supabase LOCAL y con datos ficticios. Teléfono 390 px salvo D6 (1280 px).
 *   D1  las preguntas del ingreso se contestan con la hoja del ingreso y entonces se cierran;
 *   D3  «Preguntas pendientes del ingreso» sin «pendientes» repetido; D12 cuenta pacientes;
 *   D4  sin «Pregunta N de M» y la barra que no retrocede al avanzar; D8 ayuda del NSS una vez;
 *   D9  «Completar protocolo» / ingreso no vuelven a pedir la fecha; D10 «Quedaron…» y salidas;
 *   D5  el nombre de la ficha no queda debajo de «‹ Censo»; D6 pestañas rápidas enteras;
 *   D7  la hora de corte a la vista y el aviso si pasa (reloj del navegador fijado);
 *   D13 «Tiene: Rx» y «Le falta: radiografía de la lesión» ya no se contradicen;
 *   y la franja de guardias con los círculos separados.
 * Capturas «después» en docs/capturas/d0-defectos-piso/ solo con CAPTURAS_D0=1.
 * Nada depende de la hora real: el reloj del navegador se fija donde importa.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_D0 === "1";
const RAIZ = resolve("docs/capturas/d0-defectos-piso");

const embudo = (page: Page) => page.getByRole("dialog").first();
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();

async function telefono(browser: Browser) {
  const ctx = await browser.newContext({
    ...devices["iPhone 15"],
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  return { ctx, page: await ctx.newPage() };
}

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

function uuid(v: string) {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error("id inválido");
  return v;
}

/** Ingreso por la API (como el embudo) con preguntas que quedaron para después. */
async function ingresoConPreguntas(
  s: ServicioCenso,
  nombre: string,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const d = await dispositivoDe(s.servicioId, s.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1960OR",
    p_diagnostico_cie10: "S52.5",
    p_diagnostico_texto: "Fractura de radio distal izquierdo",
    p_lado: "izquierdo",
    p_sin_contestar: ["cronicas", "alergias", "anticoagulante"],
    ...extra,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  return uuid((data as { estancia_id: string }).estancia_id);
}

const pendienteAbierto = (estanciaId: string, tipo: string) =>
  psql(`select count(*) from public.pendientes
         where estancia_id = '${uuid(estanciaId)}' and tipo = '${tipo}' and estado = 'abierto'`);

async function ficha(page: Page, estanciaId: string, nombre: string) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
  const f = page.getByRole("region", { name: nombre, exact: true });
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

test.describe("D1: las preguntas del ingreso se contestan", () => {
  test("desde la ficha: abre la hoja del ingreso; sin respuesta no se cierra; con respuesta, sí", async ({
    browser,
  }) => {
    const s = await sembrarCensoIngreso();
    const nombre = `Paciente Prueba Alergias ${s.sufijo}`;
    const e = await ingresoConPreguntas(s, nombre);
    const { ctx, page } = await telefono(browser);
    await entrarComoResidente(page, s);
    const f = await ficha(page, e, nombre);
    await expect(f.getByText("Alergias sin preguntar")).toBeVisible();
    await expect(f.getByText("anticoagulante sin preguntar")).toBeVisible();

    // Un toque abre la misma hoja de opciones del ingreso.
    await f.getByRole("button", { name: "Contestar: Preguntar alergias" }).click();
    const hoja = page.locator("[data-hoja-pregunta='alergias']");
    await expect(hoja).toBeVisible();
    await expect(page.getByRole("heading", { name: "¿Tiene alergias?" })).toBeVisible();
    for (const o of ["Sin alergias conocidas", "Penicilina", "Sulfas", "AINE", "Látex", "Otra"])
      await expect(hoja.getByRole("button", { name: o })).toBeVisible();
    await captura(page, "390-D1-hoja-alergias");
    // Cerrar sin contestar: el pendiente sigue.
    await page.getByRole("button", { name: "Cerrar" }).last().click();
    await expect(hoja).toHaveCount(0);
    expect(pendienteAbierto(e, "preguntar_alergias")).toBe("1");
    await expect(f.getByRole("button", { name: "Contestar: Preguntar alergias" })).toBeVisible();

    // «Sin alergias conocidas»: un toque guarda y cierra.
    await f.getByRole("button", { name: "Contestar: Preguntar alergias" }).click();
    await page
      .locator("[data-hoja-pregunta='alergias']")
      .getByRole("button", { name: "Sin alergias conocidas" })
      .click();
    await expect(page.getByText(/^Sin alergias conocidas · Paciente/)).toBeVisible();
    await expect(f.getByRole("button", { name: "Contestar: Preguntar alergias" })).toHaveCount(0);
    await f.getByText("Sin alergias conocidas").first().scrollIntoViewIfNeeded();
    if (CAPTURAS) await page.waitForTimeout(3_500); // que se vaya el aviso de arriba
    await expect(f.getByText("Sin alergias conocidas").first()).toBeVisible();
    await expect
      .poll(() =>
        psql(`select p.sin_alergias_conocidas || '|' || cardinality(p.alergias)
                from public.pacientes p join public.estancias e on e.paciente_id = p.id
               where e.id = '${e}'`),
      )
      .toBe("true|0");
    expect(
      psql(`select cierre_nota from public.pendientes
             where estancia_id = '${e}' and tipo = 'preguntar_alergias'`),
    ).toBe("Sin alergias conocidas");
    await captura(page, "390-D1-ficha-contestada");

    // Anticoagulante: un toque en el que toma.
    await f.getByRole("button", { name: "Contestar: Preguntar si toma anticoagulante" }).click();
    await page
      .locator("[data-hoja-pregunta='anticoagulante']")
      .getByRole("button", { name: "Apixabán" })
      .click();
    await expect
      .poll(() =>
        psql(`select anticoagulante || '|' || coalesce(anticoagulante_detalle, '')
                from public.estancias where id = '${e}'`),
      )
      .toBe("true|Apixabán");
    expect(pendienteAbierto(e, "preguntar_anticoagulante")).toBe("0");

    // Crónicas: marcar varias y «Guardar»; nacen VPO y VPA como en el ingreso.
    await f.getByRole("button", { name: "Contestar: Preguntar enfermedades crónicas" }).click();
    const cronicas = page.locator("[data-hoja-pregunta='cronicas']");
    await cronicas.getByRole("button", { name: "Diabetes" }).click();
    await cronicas.getByRole("button", { name: "Hipertensión" }).click();
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect
      .poll(() =>
        psql(`select array_to_string(comorbilidades, ',') from public.estancias where id = '${e}'`),
      )
      .toBe("diabetes,hipertension");
    expect(pendienteAbierto(e, "preguntar_cronicas")).toBe("0");
    await ctx.close();
  });

  test("cerrada sin respuesta (antes del arreglo): la ficha sigue «sin preguntar» y se contesta", async ({
    browser,
  }) => {
    const s = await sembrarCensoIngreso();
    const nombre = `Paciente Prueba Sin Respuesta ${s.sufijo}`;
    const e = await ingresoConPreguntas(s, nombre);
    // Como quedaron los cerrados con un toque antes de D1 (no se tocan por migración). Desde 0970
    // la base ya no deja palomearla: se siembra cerrada directo.
    const id = psql(
      `select id from public.pendientes where estancia_id = '${e}' and tipo = 'preguntar_alergias'`,
    );
    psql(`update public.pendientes set estado = 'resuelto', cerrado_en = now(), cierre_decision = 'hecho'
           where id = '${uuid(id)}'`);
    const { ctx, page } = await telefono(browser);
    await entrarComoResidente(page, s);
    const f = await ficha(page, e, nombre);
    await expect(f.getByRole("button", { name: "Contestar: Preguntar alergias" })).toHaveCount(0);
    const linea = f.locator("[data-contestar-alergias]");
    await expect(linea).toHaveText("Alergias sin preguntar");
    await linea.click();
    const hoja = page.locator("[data-hoja-pregunta='alergias']");
    await hoja.getByRole("button", { name: "Penicilina" }).click();
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(hoja).toHaveCount(0);
    await expect
      .poll(() =>
        psql(`select array_to_string(p.alergias, ',') from public.pacientes p
                join public.estancias e on e.paciente_id = p.id where e.id = '${e}'`),
      )
      .toBe("Penicilina");
    await expect(f.locator("[data-contestar-alergias]")).toHaveCount(0);
    await ctx.close();
  });

  test("desde Hoy (D3, D12): la palomita de la lista abre la misma hoja", async ({ browser }) => {
    const s = await sembrarCensoIngreso();
    const nombre = `Paciente Prueba Hoy ${s.sufijo}`;
    const e = await ingresoConPreguntas(s, nombre);
    const { ctx, page } = await telefono(browser);
    await entrarComoResidente(page, s);
    await page.goto("/hoy");
    await abrirSeccion(page, "pendientes");
    await page.getByRole("button", { name: /^Preguntas pendientes del ingreso: \d+/ }).click();
    const lista = page.getByRole("dialog");
    // D3: sin «pendientes» dos veces. D12: tres preguntas de un solo paciente.
    await expect(lista.getByRole("heading", { level: 2 })).toHaveText(
      "Preguntas pendientes del ingreso",
    );
    await expect(lista.getByText(/^3 pendientes de 1 paciente · toca un nombre/)).toBeVisible();
    await captura(page, "390-D3-D12-lista-preguntas");
    await lista
      .getByRole("button", { name: `Contestar: Preguntar si toma anticoagulante de ${nombre}` })
      .click();
    await page
      .locator("[data-hoja-pregunta='anticoagulante']")
      .getByRole("button", { name: "No toma" })
      .click();
    await expect.poll(() => pendienteAbierto(e, "preguntar_anticoagulante")).toBe("0");
    await ctx.close();
  });
});

test.describe("ingreso (D4, D8, D9, D10)", () => {
  test("sin «N de M», barra que no retrocede, NSS con una ayuda, fecha una vez y salidas a la vista", async ({
    browser,
  }) => {
    const s = await sembrarCensoIngreso();
    const { ctx, page } = await telefono(browser);
    await entrarComoResidente(page, s);
    const nss = nssFicticio();
    const nombre = `Paciente Prueba Contador ${s.sufijo}`;
    await page.goto("/censo/ingresar?via=urgencias");
    await page.waitForLoadState("load");
    const barra = embudo(page).locator("[data-barra-avance]");
    const fracciones: number[] = [];
    const medir = async () => {
      await page.waitForTimeout(700); // el resorte de la barra llega
      const t = await barra.evaluate((el) => getComputedStyle(el).transform);
      const m = /matrix\(([-\d.e]+)/.exec(t);
      fracciones.push(m ? Number(m[1]) : 0);
      // D4: ni «Pregunta N de M» ni «Faltan K».
      await expect(embudo(page).getByText(/Pregunta \d+ de \d+|^Faltan \d+/)).toHaveCount(0);
    };
    // D8: la ayuda del NSS una sola vez.
    await expect(pregunta(page)).toHaveText("Número de seguridad social");
    await expect(actual(page).getByText(/verificador/)).toHaveCount(1);
    await embudo(page).getByLabel("NSS").fill(nss);
    await opcion(page, "Continuar").click();
    await embudo(page).getByLabel("Agregado").fill("1M1960OR");
    await opcion(page, "Continuar").click();
    await page.getByLabel("Nombre completo").fill(nombre);
    await opcion(page, "Continuar").click();
    await medir();
    await opcion(page, /Fractura de la epífisis inferior del radio/).click();
    await embudo(page)
      .getByLabel("Complemento diagnóstico")
      .fill("Fractura de radio distal izquierdo");
    await opcion(page, "Continuar").click();
    await estudioDeImagen(page, "sin_estudio");
    await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
    await medir();
    await captura(page, "390-D4-ingreso-sin-contador");
    await opcion(page, /^Espera cama en urgencias/).click();
    await opcion(page, /^Acaba de llegar/).click();
    await medir();
    await opcion(page, /No, ninguna/).click();
    await medir();
    await opcion(page, /Sin alergias conocidas/).click();
    await opcion(page, /No toma/).click();
    await medir();
    await opcion(page, /^Sí, se va a operar/).click();
    await expect(pregunta(page)).toHaveText("¿Requiere material de osteosíntesis?");
    await opcion(page, /^No requiere material/).click();
    await expect(pregunta(page)).toHaveText("¿Ya tiene laboratorios?");
    await medir();
    await actual(page).getByRole("radio", { name: "Ayer", exact: true }).click();
    // D9: la fecha ya se eligió; no se vuelve a preguntar.
    await expect(pregunta(page)).toHaveText("Resultados de laboratorio");
    await expect(actual(page).getByRole("radio", { name: "Ayer", exact: true })).toHaveCount(0);
    await expect(actual(page).getByText(/^Tomados el /)).toBeVisible();
    await medir();
    await actual(page).locator('input[data-bateria-campo="hb"]').fill("12.4");
    await opcion(page, "Siguiente").click();
    await expect(pregunta(page)).toHaveText("¿Qué estudios ya tiene?");
    await medir();
    for (let i = 1; i < fracciones.length; i++)
      expect(
        fracciones[i],
        `la barra no retrocede (${fracciones.join(", ")})`,
      ).toBeGreaterThanOrEqual(fracciones[i - 1] - 0.001);

    await embudo(page)
      .getByRole("button", { name: /Ir al resumen/ })
      .click();
    await materialSiLoPide(page);
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await opcion(page, "Ingresar al censo").click();
    // D10: ya existen («Quedaron»), y las tres salidas a la vista a 390 px.
    await expect(page.locator("[data-prueba='resultado-ingreso']")).toHaveText(
      "Ingresado al censo",
      {
        timeout: 20_000,
      },
    );
    await expect(page.getByText(/^Quedaron \d+ pendientes$/)).toBeVisible();
    await expect(page.locator("h4:visible", { hasText: /^Se crearán/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Ir al censo" })).toBeInViewport();
    // Una sola salida principal (e3): «Completar protocolo · faltan N».
    await expect(page.getByRole("link", { name: /^Completar protocolo · falta/ })).toBeInViewport();
    await captura(page, "390-D10-aterrizaje");
    expect((await estanciaDe(nss, s.unidadId))?.estancias?.length).toBe(1);
    await ctx.close();
  });
});

test.describe("ficha y censo (D5, D6, D11)", () => {
  test("D5: con nombre largo, el título compacto no queda debajo de «‹ Censo»", async ({
    browser,
  }) => {
    const s = await sembrarCensoIngreso();
    const nombre = `Jonathan Alberto Canché Poot Prueba ${s.sufijo}`;
    const e = await ingresoConPreguntas(s, nombre);
    const { ctx, page } = await telefono(browser);
    await entrarComoResidente(page, s);
    const f = await ficha(page, e, nombre);
    // La ficha entra empujada desde la derecha (resorte de 0.4 s, más bajo carga). Mientras llega,
    // la rueda en (0, 0) no cae en la ficha sino en la lista de atrás, la ficha no se desplaza y el
    // título compacto nunca aparece: se espera a que la ficha esté en su lugar y se desplaza con el
    // puntero encima de ella. («Agregar pendiente» ya está arriba, e3: no sirve para desplazar.)
    await expect.poll(async () => Math.round((await f.boundingBox())?.x ?? -1)).toBe(0);
    await page.mouse.move(195, 500);
    await page.mouse.wheel(0, 900);
    const volver = page.getByRole("button", { name: "Censo", exact: true });
    const titulo = page.locator(`p[id]`, { hasText: nombre }).last();
    await expect(titulo).toHaveCSS("opacity", "1", { timeout: 5_000 });
    const a = (await volver.boundingBox())!;
    const b = (await titulo.boundingBox())!;
    expect(b.x, "el título empieza después de «‹ Censo»").toBeGreaterThanOrEqual(a.x + a.width);
    await captura(page, "390-D5-ficha-titulo");
    await ctx.close();
  });

  test("D6 y D11 (1280 px): con «Médico» puesto, las pestañas rápidas no se recortan y se dice qué no se guarda", async ({
    browser,
  }) => {
    const s = await sembrarCensoIngreso();
    // Dos pacientes, cada uno con su médico por rol: filtrar por uno deja ver 1 de 2.
    await ingresoConPreguntas(s, `Paciente Prueba Filtro ${s.sufijo}`);
    await ingresoConPreguntas(s, `Paciente Prueba Filtro Dos ${s.sufijo}`);
    // Nombres largos, como los de la demo (ficticios): el que empujaba la barra a 1280 px.
    psql(`update public.personal set nombre_completo = case nombre_completo
            when 'Dr. Prueba Uno ${s.sufijo}' then 'Dr. Ernesto Baeza Novelo Prueba'
            when 'Dr. Prueba Dos ${s.sufijo}' then 'Dra. Lucía Cámara Peniche Prueba' end
           where servicio_id = '${uuid(s.servicioId)}' and nombre_completo in
             ('Dr. Prueba Uno ${s.sufijo}', 'Dr. Prueba Dos ${s.sufijo}')`);
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 860 },
      colorScheme: "light",
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      serviceWorkers: "block",
    });
    const page = await ctx.newPage();
    await entrarComoResidente(page, s);
    await page.goto("/censo");
    await page.waitForLoadState("networkidle");
    // «Mi vista» (la pestaña es un radio dentro de su etiqueta).
    await page
      .locator("label:visible")
      .filter({ hasText: /^Mi vista$/ })
      .click();
    await page.getByRole("button", { name: "Filtrar por médico tratante" }).click();
    // El primer médico de la lista (después de «Todos los médicos»).
    await page.getByRole("menuitem").nth(1).click();
    const segmentos = page
      .getByRole("radiogroup", { name: "Filtrar pacientes" })
      .locator("span.truncate");
    await expect(segmentos.first()).toBeVisible();
    const recortados = await segmentos.evaluateAll((els) =>
      els.filter((el) => el.scrollWidth > el.clientWidth + 0.5).map((el) => el.textContent),
    );
    expect(recortados, "pestañas rápidas recortadas").toEqual([]);
    // D11: los filtros de la barra no se guardan (por diseño); el aviso lo dice.
    await expect(page.locator("[data-aviso-filtro]:visible")).toContainText(
      "los de la barra no se guardan",
    );
    await captura(page, "1280-D6-censo-filtro-medico");
    await ctx.close();
  });
});

test.describe("entrega (D7, D13, franja)", () => {
  test("D7: la hora de corte a la vista al entrar y, en cuanto pasa, el aviso de tardía (reloj fijado)", async ({
    browser,
  }) => {
    const s = await sembrarCensoIngreso();
    // En la guardia que se entrega (0331), a cualquier hora en que corra la prueba.
    await ingresoConPreguntas(s, `Paciente Prueba Corte ${s.sufijo}`, {
      p_ingreso_en: enLaEntrega(s.servicioId),
    });
    // La base dice si ya abrió (0330, 05:00): de noche manda ella y no hay corte que contar.
    test.skip(!cierreAbiertoEnBD(s.servicioId), "La base está fuera del horario de la entrega");
    const v = ventanaEntregaBD(s.servicioId);
    const { ctx, page } = await telefono(browser);
    // La base va con la hora real: si ya pasó la hora de corte, la entrega ya es tardía desde que
    // se abre (lo dice la base) y solo se prueba esa parte.
    const aTiempo = v.ahora < v.limite - 60_000;
    if (aTiempo) {
      await page.clock.setFixedTime(new Date(v.limite - 40 * 60_000));
      await entrarComoResidente(page, s);
      await page.goto("/hoy/entrega");
      // Sin portada (2 dic): la hora de corte, a la vista desde la tarjeta del primer paciente.
      await expect(actual(page).locator("[data-tarjeta-entrega]")).toBeVisible();
      const corte = embudo(page).getByText(/^Corte \d{2}:\d{2} · quedan 40 min$/);
      await expect(corte).toBeVisible();
      await expect(page.locator("[data-aviso-corte]")).toHaveCount(0);
      await captura(page, "390-D7-entrega-con-corte");
      // Pasa la hora de corte con la pantalla abierta: se avisa ahí mismo que va tardía, pero
      // todavía se entrega (Ángel, 5 dic; 0592): hasta las 07:00 siguientes.
      await page.clock.setFixedTime(new Date(v.limite + 1_000));
    } else {
      await entrarComoResidente(page, s);
      await page.goto("/hoy/entrega");
      await expect(actual(page).locator("[data-tarjeta-entrega]")).toBeVisible();
    }
    await expect(page.locator('[data-aviso-corte="tarde"]')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("[data-aviso-corte]")).toContainText("Ya pasó la hora de corte");
    await expect(page.locator("[data-aviso-corte]")).toContainText("queda como tardía");
    await expect(embudo(page).getByText(/^Corte \d{2}:\d{2} · ya pasó: tardía$/)).toBeVisible();
    await captura(page, "390-D7-entrega-corte-pasado");
    // Al final el botón sigue, y la revisión dice que es tardía.
    for (let i = 0; i < 20; i++) {
      if (await embudo(page).getByRole("button", { name: "Siguiente" }).count()) {
        await actual(page).getByRole("button", { name: "Siguiente" }).first().click();
      } else break;
    }
    await expect(
      actual(page).getByText(/^Entrega tardía: la hora de corte era las \d{2}:\d{2}/),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Entregar guardia" })).toHaveCount(1);
    await ctx.close();
  });

  test("D13 y franja: la Rx del ingreso sin marcar no se dice dos veces; círculos separados", async ({
    browser,
  }) => {
    const s = await sembrarCensoIngreso();
    const nombre = `Paciente Prueba Rx ${s.sufijo}`;
    // Trae radiografía anotada al ingreso pero su renglón del protocolo sigue abierto (datos de
    // antes del punto 21, o un «Deshacer»).
    await ingresoConPreguntas(s, nombre, {
      p_estudios_imagen: ["radiografia"],
      p_requiere_protocolo: true,
      p_ingreso_en: enLaEntrega(s.servicioId),
    });
    // Más residentes en la guardia que entrega, para ver los círculos juntos.
    const g = uuid(
      psql(
        `select id from public.guardias where servicio_id = '${uuid(s.servicioId)}' and nombre = 'A'`,
      ),
    );
    const u = uuid(s.unidadId);
    const sv = uuid(s.servicioId);
    const sql = ["Valeria Chi Puc", "Ricardo May Couoh", "Karla Kú Mena"].map((n) => {
      const id = randomUUID();
      return `insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
                values ('${id}', '${u}', '${sv}', 'residente', '${n} ${s.sufijo}');
              insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
                values ('${id}', '${u}', '${sv}', 'R1');
              insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
                values ('${u}', '${sv}', '${id}', '${g}', app.dia_de_guardia(now()) - 30);`;
    });
    psql(`begin; ${sql.join("\n")} commit;`);
    const { ctx, page } = await telefono(browser);
    await relojEnVentanaEntrega(page, s.servicioId);
    await entrarComoResidente(page, s);
    await page.goto("/hoy/entrega");
    // Sin portada (2 dic): la entrega abre en la tarjeta del primer paciente.
    const tarjeta = actual(page).locator("[data-tarjeta-entrega]");
    await expect(tarjeta).toContainText(nombre);
    await expect(tarjeta).not.toContainText("Tiene: Rx");
    await expect(tarjeta).toContainText("marcar la radiografía de la lesión (la trae del ingreso)");
    // D2: la clave CIE-10 con sus mayúsculas.
    await expect(tarjeta).toContainText("con S52.5 - ");
    await captura(page, "390-D13-tarjeta-entrega");
    for (let i = 0; i < 20; i++) {
      if (await embudo(page).getByRole("button", { name: "Siguiente" }).count())
        await actual(page).getByRole("button", { name: "Siguiente" }).first().click();
      else break;
    }
    const franja = actual(page).locator("[data-franja-guardias]");
    await expect(franja).toBeVisible();
    const circulos = franja.locator("[data-franja-equipo='entrega'] [data-circulo]");
    await expect(circulos).toHaveCount(4);
    // Separados: no se enciman (antes 4 px) y cada uno lleva su anillo del color del fondo.
    await captura(page, "390-franja-guardias");
    await page.waitForTimeout(800); // la tarjeta termina de entrar
    const cajas: { x: number; width: number }[] = [];
    for (const c of await circulos.all()) cajas.push((await c.boundingBox())!);
    for (let i = 1; i < cajas.length; i++)
      expect(cajas[i - 1].x + cajas[i - 1].width - cajas[i].x).toBeLessThanOrEqual(0.5);
    await expect(circulos.first()).toHaveCSS("box-shadow", /rgb/);
    await ctx.close();
  });
});
