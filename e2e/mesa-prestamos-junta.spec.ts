import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { abrirHospital, elegirNombre, escribirPin, sembrarHospital } from "./apoyo/entrada";
import {
  clienteAnonimo,
  darPin,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * S4 · «Mi servicio» por bloques: préstamos, la sala propia en la mesa y la junta abierta, contra el
 * Supabase local con datos ficticios (cada prueba siembra su hospital; todo es de la semana que
 * viene). El tablero nuevo de «Mi servicio» lo arman S1/S3: aquí las piezas de préstamo se montan en
 * la ruta de muestra `/muestra/prestamos?vivo=1` sobre la semana REAL de la sesión.
 *  1. Ortopedia (dueña de la Sala 1, propia) presta un espacio → «Prestado · libre en la mesa»;
 *     «Deshacer» lo recupera y se vuelve a prestar.
 *  2. En la mesa, Urología (médico con PIN, fuera de los chips de la Sala 1) ve lo prestado como «+»
 *     («Prestado por …»), lo no prestado con candado, y lo toma.
 *  3. En «Mi servicio» de Ortopedia dice «Prestado a URO», con la cirugía ajena en lectura y sin
 *     «Recuperar».
 *  4. Junta abierta: el jefe de Urología ve lo suyo congelado con el motivo; el moderador sí lo
 *     mueve. La sala propia del moderador lleva a «Mi servicio».
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(420_000);

const CAPTURAS = process.env.MS_CAPTURAS ?? "";
const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
const fecha = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`fecha inválida: ${v}`);
  return v;
};
const sql = (v: string) => v.replace(/'/g, "''");
const nssFicticio = () => `98${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

interface Escenario {
  j: Jefatura;
  unidadId: string;
  anfitrion: string;
  lunes: string;
  dia: string;
  /** Sala 1: propia de Ortopedia (chips de uno). Sala 2: de la colegiada. */
  salas: string[];
  ort: string;
  abOrt: string;
  uro: string;
  jefePersonal: string;
}

async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const anfitrion = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${anfitrion}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${anfitrion}');
        select app.quirofano_sembrar('${unidadId}', '${anfitrion}');`);
  const ort = uuid(
    psql(`select id from public.servicios_hospital where unidad_id = '${unidadId}'
           and servicio_argus_id = '${anfitrion}'`),
  );
  const uro = uuid(
    psql(`select id from public.servicios_hospital where unidad_id = '${unidadId}'
           and abreviatura = 'URO' and quitado_en is null`),
  );
  const cliente = clienteAnonimo();
  const { error: ee } = await cliente.auth.signInWithPassword({
    email: j.correo,
    password: j.contrasena,
  });
  if (ee) throw new Error(`entrar como jefe: ${ee.message}`);
  const salas: string[] = [];
  for (const nombre of ["Sala 1", "Sala 2"]) {
    const { data, error } = await cliente.schema("app").rpc("fn_guardar_sala", {
      p_sala: null as unknown as string,
      p_datos: { nombre, turnos: ["matutino", "vespertino"] } as never,
      p_version: null as unknown as number,
    });
    expect(error).toBeNull();
    salas.push(uuid(String(data)));
  }
  // Sala 1: sus chips solo admiten a Ortopedia → sala propia de Ortopedia.
  psql(`update public.salas set admite = 'lista' where id = '${salas[0]}';
        insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
        values ('${unidadId}', '${anfitrion}', '${salas[0]}', '${ort}');`);
  const hoy = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}')`));
  const lunes = fecha(psql(`select app.lunes_de('${hoy}'::date) + 7`));
  const dia = fecha(psql(`select '${lunes}'::date + 1`));
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${unidadId}', '${anfitrion}', j.id, '${lunes}'::date, daterange('${lunes}'::date, '${lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, semana) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en;`);
  const jefePersonal = uuid(
    psql(
      `select id from public.personal where servicio_id = '${anfitrion}' and tipo = 'jefe' order by creado_en limit 1`,
    ),
  );
  const abOrt = psql(`select abreviatura from public.servicios_hospital where id = '${ort}'`);
  return { j, unidadId, anfitrion, lunes, dia, salas, ort, abOrt, uro, jefePersonal };
}

/** Una cirugía pendiente de Urología con protocolo completo (ficticia). */
function pendienteUro(e: Escenario, n: number): string {
  const id = uuid(
    psql(`insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por,
            paciente_nombre, nss, agregado, edad, diagnostico_cie10, diagnostico_texto, procedimiento_cie9,
            procedimiento_texto, cirujano_nombre, duracion_min)
          values ('${e.unidadId}', '${e.anfitrion}', '${e.uro}', '${e.jefePersonal}',
            '${sql(`Paciente Ficticio Uno ${n}`)}', '${nssFicticio()}', '1F1980OR', 51,
            'N20.0', 'Diagnóstico ficticio de prueba', '55.04', 'Nefrolitotomía ficticia',
            'Dr. Cirujano de Prueba', 90)
          returning id`),
  );
  psql(`insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, vpo, vpa, labs)
        values ('${e.unidadId}', '${e.anfitrion}', 'pendiente', '${id}', '${e.uro}', true, true, true)`);
  return id;
}

/** Un médico de la colegiada de Urología, con su PIN. */
function medicoUro(e: Escenario, nombre: string) {
  const id = uuid(
    psql(`with p as (
            insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
            values ('${e.unidadId}', '${e.anfitrion}', 'colegiada_medico', '${sql(nombre)}')
            returning id, unidad_id, servicio_id, tipo)
          insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
          select id, unidad_id, servicio_id, tipo, 'Urología' from p returning personal_id`),
  );
  darPin(id, PIN_DE_PRUEBA);
}

async function contexto(browser: Browser, ancho = 1440, alto = 900, esquema?: "light" | "dark") {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: alto },
    deviceScaleFactor: CAPTURAS ? 2 : 1,
    colorScheme: esquema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return { ctx, page: await ctx.newPage() };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

async function entrarUro(page: Page, e: Escenario, nombre: string) {
  await abrirHospital(page, sembrarHospital(e.anfitrion));
  await elegirNombre(page, nombre, nombre.split(" ").slice(-2).join(" "));
  await escribirPin(page, PIN_DE_PRUEBA);
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/colegiada$/);
}

async function quieto(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running" || a.effect === null),
  );
  await page.waitForTimeout(150);
}

async function sinScrollLateral(page: Page, donde: string) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    ),
    `${donde}: la página se sale a lo ancho`,
  ).toBe(true);
}

async function capturar(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await quieto(page);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

const muestra = (e: Escenario) => `/muestra/prestamos?vivo=1&lunes=${e.lunes}`;
const prestamoVivo = (e: Escenario) =>
  psql(`select coalesce(string_agg(espacio || ':' || (tomado_en is not null)::text, ','), '')
          from public.mesa_prestamos
         where sala_id = '${e.salas[0]}' and fecha = '${e.dia}' and turno = 'matutino'
           and recuperado_en is null`);

test.describe("mesa · préstamos, sala propia y junta abierta (S4)", () => {
  test("prestar → libre en la mesa → Urología lo toma → «Prestado a URO»; junta congelada", async ({
    browser,
  }) => {
    const e = await sembrar();
    medicoUro(e, "Dra. Rebeca Ficticia Ek");
    pendienteUro(e, 1);

    // 1) Ortopedia presta el espacio desde sus piezas de «Mi servicio».
    const orto = await contexto(browser);
    await entrarJefe(orto.page, e.j);
    await orto.page.goto(muestra(e));
    const libre = orto.page.locator(`[data-ms-libre="${e.salas[0]}|${e.dia}|matutino|2"]`);
    await expect(libre).toBeVisible({ timeout: 30_000 });
    await libre.click();
    const hoja = orto.page.getByRole("dialog");
    await expect(hoja.locator("[data-ms-prestar]")).toBeVisible();
    await expect(hoja.getByRole("button", { name: "Prestar el turno completo" })).toBeVisible();
    await quieto(orto.page);
    expect(await colisiones(orto.page)).toEqual([]);
    await capturar(orto.page, "1-hoja-prestar");
    await hoja.getByRole("button", { name: "Prestar este espacio" }).click();
    await expect(hoja).toHaveCount(0);
    const celda = orto.page.locator("[data-ms-prestado][data-estado='libre']");
    await expect(celda).toContainText("Libre en la mesa");
    expect(prestamoVivo(e)).toBe("2:false");
    // «Deshacer» lo recupera; se vuelve a prestar.
    await orto.page.getByRole("button", { name: "Deshacer" }).click();
    await expect(celda).toHaveCount(0);
    await expect.poll(() => prestamoVivo(e)).toBe("");
    await libre.click();
    await orto.page
      .getByRole("dialog")
      .getByRole("button", { name: "Prestar este espacio" })
      .click();
    await expect(celda).toHaveCount(1);
    await celda.click();
    const ficha = orto.page.getByRole("dialog");
    await expect(ficha.locator("[data-ms-ficha-prestado][data-estado='libre']")).toContainText(
      "el primero que lo aparte se lo queda",
    );
    await expect(ficha.getByRole("button", { name: "Recuperar" })).toBeEnabled();
    await capturar(orto.page, "2-ficha-prestado");
    await ficha.locator(".ms-fp-pie").getByRole("button", { name: "Cerrar" }).click();
    await sinScrollLateral(orto.page, "muestra 1440");

    // 2) En la mesa, Urología ve lo prestado como «+» y lo no prestado con candado; lo toma.
    const uro = await contexto(browser);
    await entrarUro(uro.page, e, "Dra. Rebeca Ficticia Ek");
    await uro.page.goto(`/colegiada/tablero?semana=${e.lunes}&vista=dia&dia=${e.dia}`);
    await expect(uro.page.locator("[data-mesa-rejilla]")).toBeVisible({ timeout: 30_000 });
    const prestado = uro.page.locator(`button[data-libre][data-prestado][aria-label^="Sala 1, "]`);
    await expect(prestado).toHaveCount(1);
    await expect(prestado).toHaveAttribute("aria-label", new RegExp(`Prestado por ${e.abOrt}`));
    const candado = uro.page.locator(`[data-libre][data-propia][aria-label^="Sala 1, "]`);
    await expect(candado.first()).toHaveAttribute(
      "aria-label",
      new RegExp(`Sala propia de ${e.abOrt}`),
    );
    await quieto(uro.page);
    expect(await colisiones(uro.page)).toEqual([]);
    await sinScrollLateral(uro.page, "mesa 1440");
    await capturar(uro.page, "3-mesa-prestado-jefe");
    await prestado.click();
    const cola = uro.page.getByRole("dialog");
    await expect(cola.locator("[data-hoja-prestado]")).toContainText(`Prestado por ${e.abOrt}`);
    await cola.locator("li[data-tono='ok'] button.mesa-eli-t").first().click();
    const chip = uro.page.locator('[data-chip][data-servicio="URO"][data-prestado]');
    await expect(chip).toHaveCount(1);
    await expect.poll(() => prestamoVivo(e)).toBe("2:true");
    // La ficha dice cuándo y quién la apartó.
    await chip.click();
    await expect(uro.page.locator("[data-ficha-colocada]")).toContainText("por");
    await expect(uro.page.locator("[data-ficha-prestado]")).toContainText(e.abOrt);
    await capturar(uro.page, "4-mesa-ficha-tomado");
    await uro.page.keyboard.press("Escape");

    // 3) En «Mi servicio» de Ortopedia: «Prestado a URO», en lectura, sin «Recuperar».
    await orto.page.reload();
    const tomado = orto.page.locator("[data-ms-prestado][data-estado='tomado']");
    await expect(tomado).toContainText("Prestado a URO");
    await tomado.click();
    const fichaT = orto.page.getByRole("dialog");
    await expect(fichaT).toContainText("Ya no se puede recuperar");
    await expect(fichaT.getByRole("button", { name: "Recuperar" })).toHaveCount(0);
    await capturar(orto.page, "5-ficha-prestado-tomado");
    await orto.page.keyboard.press("Escape");

    // 4) Junta abierta: Urología, congelada con el motivo; el moderador sí mueve.
    psql(`update public.colegiada_ciclos set carga_desde = now() - interval '3 hours',
            junta_en = now() - interval '1 hour', limite_en = now() + interval '3 hours'
           where unidad_id = '${e.unidadId}' and semana = '${e.lunes}'`);
    await uro.page.reload();
    await expect(chip).toHaveCount(1, { timeout: 30_000 });
    await chip.click();
    const fichaU = uro.page.getByRole("dialog");
    await expect(fichaU).toContainText(
      "Junta abierta: solo los moderadores programan o mueven aquí",
    );
    await expect(fichaU.getByRole("button", { name: "Mover" })).toHaveCount(0);
    await expect(fichaU.getByRole("button", { name: "Liberar espacio" })).toHaveCount(0);
    await uro.page.keyboard.press("Escape");
    const congelado = uro.page.locator(`[data-libre][data-tenue][aria-label^="Sala 2, "]`).first();
    await expect(congelado).toHaveAttribute(
      "aria-label",
      /Junta abierta: solo los moderadores programan o mueven aquí/,
    );
    await capturar(uro.page, "6-junta-mesa-jefe");
    // El moderador (jefe de Ortopedia): su sala propia lleva a «Mi servicio»; lo de Urología sí lo mueve.
    await orto.page.goto(`/quirofano/colegiada?semana=${e.lunes}&vista=dia&dia=${e.dia}`);
    await expect(orto.page.locator("[data-mesa-rejilla]")).toBeVisible({ timeout: 30_000 });
    await expect(
      orto.page.locator(`a[data-mi-servicio][aria-label^="Sala 1, "]`).first(),
    ).toHaveAttribute("href", `/quirofano?vista=dia&fecha=${e.dia}`);
    await orto.page.locator('[data-chip][data-servicio="URO"]').click();
    await expect(
      orto.page.getByRole("dialog").getByRole("button", { name: "Mover" }),
    ).toBeVisible();
    await capturar(orto.page, "7-junta-mesa-moderador");
    await orto.ctx.close();
    await uro.ctx.close();
  });

  test("piezas de préstamo en la muestra: 1440 y 390, claro y oscuro, sin desborde", async ({
    browser,
  }) => {
    for (const [ancho, alto] of [
      [1440, 900],
      [390, 844],
    ] as const)
      for (const esquema of ["light", "dark"] as const) {
        const { ctx, page } = await contexto(browser, ancho, alto, esquema);
        await page.goto("/muestra/prestamos");
        await expect(page.locator("[data-ms-prestado]")).toHaveCount(2);
        await expect(page.locator("[data-ms-ofrecido='candado']")).toBeVisible();
        await page.locator("label", { hasText: "Junta abierta" }).click();
        await expect(page.locator("[data-ms-junta]")).toBeVisible();
        await expect(page.locator("[data-ms-ofrecido='moderador']")).toBeVisible();
        await quieto(page);
        expect(await colisiones(page), `${ancho} ${esquema}`).toEqual([]);
        await sinScrollLateral(page, `muestra ${ancho} ${esquema}`);
        await capturar(page, `muestra-${ancho}-${esquema}`);
        // La ficha: en la junta no se recupera (dice por qué).
        await page.locator("[data-ms-prestado][data-estado='libre']").click();
        await expect(
          page.getByRole("dialog").getByRole("button", { name: "Recuperar" }),
        ).toBeDisabled();
        await expect(page.getByRole("dialog")).toContainText("Junta abierta");
        await capturar(page, `muestra-ficha-${ancho}-${esquema}`);
        await page.keyboard.press("Escape");
        await page.locator("label", { hasText: "Semana" }).click();
        await page.locator("[data-ms-libre]").first().click();
        await expect(page.getByRole("dialog").locator("[data-ms-prestar]")).toBeVisible();
        await quieto(page);
        expect(await colisiones(page), `hoja ${ancho} ${esquema}`).toEqual([]);
        await capturar(page, `muestra-hoja-${ancho}-${esquema}`);
        await ctx.close();
      }
  });
});
