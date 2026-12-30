import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  abrirCola,
  abrirSemana,
  arrastrarRaton,
  capturar,
  clave,
  clienteJefe,
  entrarJefe,
  NOMBRES,
  quieto,
  recargar,
  sembrarMiServicio,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { recortes } from "./apoyo/recortes";
import {
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  publicarAlLiberar,
} from "./apoyo/supabase";
import { cajaVisible } from "./apoyo/caja-visible";

/**
 * Lo que el tablero anterior ya decía y vuelve a «Mi servicio» (datos ficticios): la cola muestra por
 * qué se suspendió, el orden a mano se guarda para todos, «cambió después de publicar» va en la cirugía,
 * y «sin código» se actualiza solo en el teléfono. Y la junta abierta cabe en un renglón.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });
test.describe.configure({ mode: "serial" });

let e: Escenario;
test.beforeAll(async () => {
  e = await sembrarMiServicio();
  psql(`insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, programacion_id, tipo, grupo,
          causa, que_falta, registrada_por, via)
        select p.unidad_id, p.servicio_id, p.cirugia_id, p.id, 'suspendida', app.causa_grupo(c.k), c.k,
               'Placa ficticia', '${e.jefePersonal}', 'mano'
          from public.programaciones_quirofano p, (select (app.causas_de('suspendida'))[1] k) c
         where p.cirugia_id = '${e.cx.suspendida}'`);
});

async function abrir(browser: Browser, ancho: number, alto: number) {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: alto },
    hasTouch: ancho < 1000,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await entrarJefe(page, e.j);
  return { ctx, page };
}

/** La junta de esa semana: abierta (empezó hace una hora) o por iniciar (mañana). */
const junta = (abierta: boolean) =>
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${e.unidadId}', '${e.servicioId}', j.id, '${e.lunes}'::date, daterange('${e.lunes}'::date, '${e.lunes}'::date + 7),
               now() - interval '2 hours', now() + interval '${abierta ? "-1 hour" : "1 day"}',
               now() + interval '${abierta ? "3 hours" : "1 day 3 hours"}'
          from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, dia_junta) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en`);

const guardado = () =>
  psql(`select coalesce(string_agg(cirugia_id::text, ',' order by posicion), '') from public.cola_orden
         where servicio_id = '${e.servicioId}' and cola = 'externa' and anulado_en is null`);
const enPantalla = (page: Page) =>
  page
    .locator("[data-ms-cola-item]:visible")
    .evaluateAll((l) => l.map((x) => x.getAttribute("data-ms-cola-item")));
const sinRecortes = async (page: Page, donde: string) => {
  await quieto(page);
  expect(await recortes(page, "[data-ms]"), `${donde}: recortes`).toEqual([]);
  expect(await colisiones(page), `${donde}: encimados`).toEqual([]);
};

test("Escritorio: causa de la suspensión y orden a mano que se queda; volver al sugerido", async ({
  browser,
}) => {
  const { ctx, page } = await abrir(browser, 1440, 900);
  await abrirSemana(page, e);
  await abrirCola(page, "suspendidas");
  await expect(page.locator("[data-ms-suspension]")).toContainText(
    /Suspendida .+ · .+ · Falta: Placa ficticia/,
  );
  await capturar(page, "cola-suspendida");
  await abrirCola(page, "externa");
  const antes = await enPantalla(page);
  await page.locator("[data-ms-acomodar-boton]").click();
  // La última, arriba de la primera.
  const fila = (id: string | null) => page.locator(`[data-ms-cola-item='${id}']`);
  const ultima = antes[antes.length - 1];
  const g = await arrastrarRaton(page, fila(ultima), () => fila(antes[0]));
  const b = await cajaVisible(fila(antes[0]));
  await page.mouse.move(b.x + b.width / 2, b.y + 5, { steps: 4 });
  await expect(fila(antes[0])).toHaveAttribute("data-ms-lado", "antes");
  await capturar(page, "cola-acomodar");
  await g.soltar();
  const esperado = [ultima, ...antes.slice(0, -1)];
  await expect.poll(guardado).toBe(esperado.join(","));
  await expect.poll(() => enPantalla(page)).toEqual(esperado);
  await expect(page.locator("[data-ms-orden='sugerido']")).toHaveText("A mano");
  await abrirSemana(page, e);
  await abrirCola(page, "externa");
  expect(await enPantalla(page)).toEqual(esperado);
  await quieto(page);
  expect(await recortes(page, "[data-ms]")).toEqual([]);
  await page.locator("[data-ms-volver-sugerido]").click();
  await expect.poll(guardado).toBe("");
  await expect.poll(() => enPantalla(page)).toEqual(antes);
  await ctx.close();
});

test("Teléfono: se acomoda con el dedo, y «sin código» y «cambió tras publicar» llegan solos", async ({
  browser,
}) => {
  const { ctx, page } = await abrir(browser, 390, 844);
  const lun = e.dia(0);
  const jefe = await clienteJefe(e.j);
  publicarAlLiberar(e.j.servicioId, lun);
  await page.goto(`/quirofano?vista=dia&fecha=${lun}`);
  const ana = page.locator(`[data-ms-chip='${e.prog.ana}']`);
  await expect(ana).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-cambio-chip]")).toHaveCount(0);

  await page.locator("[data-boton-por-programar]").click();
  await page.locator("[data-ms-pestana='suspendidas']").click();
  await expect(page.locator("[data-ms-cola-item]")).toContainText("Falta: Placa ficticia");
  await capturar(page, "390-cola-suspendida");
  await page.locator("[data-ms-pestana='externa']").click();
  await quieto(page);
  const antes = await enPantalla(page);
  const cdp = await ctx.newCDPSession(page);
  const caja = async (id: string | null) =>
    await cajaVisible(page.locator(`[data-ms-cola-item='${id}']`));
  await page.locator(`[data-ms-cola-item='${antes[1]}']`).scrollIntoViewIfNeeded();
  await quieto(page);
  const a = await caja(antes[0]);
  const b = await caja(antes[1]);
  // El asa acomoda sin entrar a otro modo.
  const asa = await cajaVisible(page.locator(`[data-ms-asa='cola:${antes[0]}']`));
  const x = asa.x + asa.width / 2;
  const tocar = (type: "touchStart" | "touchMove" | "touchEnd", y = 0) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  await tocar("touchStart", a.y + a.height - 12);
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
  for (let i = 1; i <= 8; i++)
    await tocar(
      "touchMove",
      a.y + a.height - 12 + ((b.y + b.height * 0.7 - a.y - a.height + 12) * i) / 8,
    );
  await expect(page.locator(`[data-ms-soltar='cola|externa|${antes[1]}']`)).toHaveAttribute(
    "data-ms-lado",
    "despues",
  );
  await capturar(page, "390-cola-acomodar");
  await tocar("touchEnd");
  const esperado = [antes[1], antes[0], ...antes.slice(2)];
  await expect.poll(guardado).toBe(esperado.join(","));
  await expect.poll(() => enPantalla(page)).toEqual(esperado);
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);

  // Otra persona programa al de Piso (con su código) y cambia el tiempo de Ana, ya publicada.
  await expect(page.locator("[data-ms-pendientes]")).toHaveAttribute("data-ms-pendientes", "0");
  const dx = psql(`select cie10 from public.cat_diagnosticos order by cie10 limit 1`);
  const { error: ePiso } = await jefe.schema("app").rpc("fn_ms_programar", {
    p_ref_tipo: "estancia",
    p_ref_id: e.piso,
    p_sala: e.sala1,
    p_fecha: e.dia(2),
    p_turno: "matutino",
    p_espacio: 1,
    p_duracion_min: 60,
    p_codigos: {
      procedimiento_cie9: "81.54",
      procedimiento_texto: "Rodilla der.",
      diagnostico_cie10: dx,
      diagnostico_texto: "Dolor ficticio",
    },
    p_clave: randomUUID(),
  } as never);
  expect(ePiso).toBeNull();
  // Una de antes de pedir el código al programar.
  psql(`update public.cirugias set diagnostico_cie10 = null where estancia_id = '${e.piso}'`);
  const { error: eDur } = await jefe.schema("app").rpc("fn_ms_duracion", {
    p_programacion: e.prog.ana,
    p_version: null,
    p_duracion_min: 180,
  } as never);
  expect(eDur).toBeNull();
  await expect(ana.locator("[data-cambio-chip]")).toBeVisible({ timeout: 45_000 });
  await expect(ana).toHaveAttribute("aria-label", /Cambió después de publicar/);
  await expect(page.locator("[data-ms-pendientes]")).toHaveAttribute("data-ms-pendientes", "1");
  await page.locator("[data-ms-pendientes]").click();
  await expect(page.locator("[data-sin-codigo]")).toContainText("Teodoro Balam Ek");
  await quieto(page);
  await capturar(page, "390-pendientes");
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await sinRecortes(page, "390 cambió");
  await capturar(page, "390-cambio");
  await ctx.close();
});

test("Escritorio: la marca en la cirugía con su burbuja; junta abierta en un renglón", async ({
  browser,
}) => {
  junta(true);
  const jefe = await clienteJefe(e.j);
  expect(
    (await jefe.schema("app").rpc("fn_ms_ofrecer", { p_sala: e.sala2, p_ofrecer: true } as never))
      .error,
  ).toBeNull();
  const { ctx, page } = await abrir(browser, 1440, 900);
  for (const vista of ["semana", "dia"] as const) {
    await page.goto(`/quirofano?vista=${vista}&fecha=${e.lunes}`);
    const ana = page.locator(`[data-ms-chip='${e.prog.ana}']`);
    await expect(ana.locator("[data-cambio-chip]")).toBeVisible({ timeout: 30_000 });
    await expect(ana).toHaveAttribute("data-mesa-pista", /Cambió después de publicar/);
    await sinRecortes(page, vista);
    await capturar(page, `1440-${vista}-cambio`);
  }
  await ctx.close();
});

for (const [ancho, alto, quien, dia] of [
  [390, 844, "pedro", 1],
  [820, 1100, "karla", 2],
] as const)
  test(`A ${ancho}: prestar, verlo en la mesa y recuperar; con la junta abierta, programar, mover con el dedo y ficha`, async ({
    browser,
  }) => {
    const { ctx, page } = await abrir(browser, ancho, alto);
    junta(false);
    const f = e.dia(dia);
    const vivo = () =>
      psql(`select fecha || '|' || turno || '|' || espacio from public.programaciones_quirofano
             where cirugia_id = '${e.cx[quien]}' and liberada_en is null`);
    await page.goto(`/quirofano?vista=dia&fecha=${f}`);
    const libre = (turno: string, n: number) =>
      page.locator(`[data-ms-libre='${clave(e.sala1, f, turno, n)}']`);
    const [t1, n1, t2, n2] =
      dia === 1
        ? (["matutino", 1, "vespertino", 1] as const)
        : (["matutino", 2, "vespertino", 2] as const);
    // Con el turno vacío, el «+» junta los dos: un botón por espacio.
    const prestar = dia === 1 ? "Prestar espacio 1" : "Prestar este espacio";
    await libre(t1, n1).click({ timeout: 30_000 });
    await page.getByRole("dialog").getByRole("button", { name: prestar }).click();
    const prestado = page.locator("[data-ms-prestado][data-estado='libre']");
    await expect(prestado).toBeVisible();
    await page.goto(`/quirofano/colegiada?semana=${e.lunes}&vista=dia&dia=${f}`);
    const mesa = page.locator(".mt, .mesa").first();
    await expect(mesa).toContainText("Sala 1", { timeout: 30_000 });
    await quieto(page);
    expect(await recortes(page, ".mt, .mesa")).toEqual([]);
    await capturar(page, `${ancho}-mesa-prestado`);
    await page.goto(`/quirofano?vista=dia&fecha=${f}`);
    await prestado.click({ timeout: 30_000 });
    await page.getByRole("dialog").getByRole("button", { name: "Recuperar" }).click();
    await expect(page.locator("[data-ms-prestado]")).toHaveCount(0);

    junta(true);
    await recargar(page, libre(t1, n1));
    await libre(t1, n1).click();
    const elegir = page.getByRole("dialog", { name: "¿A quién pones?" });
    await elegir.locator("[data-ms-pestana='externa']").click();
    await elegir.locator(`[data-ms-cola-item="${e.cx[quien]}"]`).click();
    await expect.poll(vivo).toBe(`${f}|${t1}|${n1}`);
    const suyo = page.locator("[data-ms-chip]", { hasText: NOMBRES[quien][0] });
    await expect(suyo).toBeVisible();
    // Ya confirmada: mientras dice «Guardando» no se levanta.
    await expect(page.locator("[data-ms-guardando]")).toHaveCount(0, { timeout: 15_000 });
    await quieto(page);
    // Con el dedo, a la tarde.
    const cdp = await ctx.newCDPSession(page);
    const a = await cajaVisible(suyo);
    const x0 = a.x + a.width / 2;
    const y0 = a.y + a.height / 2;
    const tocar = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      });
    await tocar("touchStart", x0, y0);
    await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
    const destino = page.locator(`[data-ms-soltar='espacio|${clave(e.sala1, f, t2, n2)}']`);
    const b = await cajaVisible(destino);
    for (let i = 1; i <= 10; i++)
      await tocar(
        "touchMove",
        x0 + ((b.x + b.width / 2 - x0) * i) / 10,
        y0 + ((b.y + b.height / 2 - y0) * i) / 10,
      );
    await expect(destino).toHaveAttribute("data-ms-encima", "ok");
    await tocar("touchEnd");
    await expect.poll(vivo).toBe(`${f}|${t2}|${n2}`);
    // El aviso no lo tapa nada: se puede tocar.
    await page.getByRole("button", { name: "Deshacer", exact: true }).click({ trial: true });
    await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(0);
    // Con la junta abierta no se presta (lo dice); lo propio sigue normal.
    await libre(t1, n1).click();
    await expect(page.getByRole("dialog").getByRole("button", { name: prestar })).toBeDisabled();
    await expect(page.getByRole("dialog")).toContainText("se presta después de la junta");
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    // «Movida · Deshacer» pasa unos segundos sobre la barra de arriba: se mide cuando ya se fue.
    await expect(page.getByRole("button", { name: "Deshacer", exact: true })).toHaveCount(0, {
      timeout: 15_000,
    });
    await sinRecortes(page, `${ancho} junta`);
    await capturar(page, `${ancho}-junta`);
    await suyo.click();
    await expect(page.getByRole("dialog").locator("[data-ms-datos]")).toContainText("Cirujano");
    await capturar(page, `${ancho}-junta-ficha`);
    await ctx.close();
  });
