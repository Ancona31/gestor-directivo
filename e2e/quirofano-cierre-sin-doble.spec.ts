import { chipDe } from "./apoyo/mi-servicio";
import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { esAccion, perderLaSiguienteRespuesta } from "./apoyo/red";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import {
  crearEnlacePersona,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Cierre sin trabajo doble (QW; el jefe, 16-dic: «¿qué sentido tiene cerrarlo desde el QR o el
 * tablero y que todavía en piso la tengan que cerrar?»):
 *  1. «Cerrar a mano» desde el tablero: «¿Se operó?» ya viene en Sí; con «¿Cómo sale?» el paciente
 *     sale de «Programado» y Piso no pide nada más (ni «Marcar salida del operado» ni cerrar).
 *  2. La que pasó sin cierre: su pendiente prioritario en Piso se cumple solo al cerrarla.
 *  3. Cerrada antes de que el cierre preguntara «¿Cómo sale?» (la paciente del jefe): el tablero lo
 *     dice en su detalle («Falta decir cómo sale») y lleva a la pantalla que pide solo eso; al
 *     guardarlo, Piso deja de pedir la salida. Sin encimarse a 390 y 1280, claro y oscuro.
 *  4. Dos personas dicen cómo sale a la vez: queda lo primero y a la otra se le dice qué quedó, de
 *     quién y cuándo (o «listo», si dijo lo mismo). A 1280 y 390.
 * Datos ficticios; las horas se siembran relativas a «ahora».
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
const fecha = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`fecha inválida: ${v}`);
  return v;
};

interface Escenario {
  j: Jefatura;
  servicioId: string;
  unidadId: string;
  salaId: string;
  s: Parameters<typeof pacienteEn>[0];
}

/** Jefe con su servicio, el quirófano estrenado y su sala fija (como quirofano-cierre). */
async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  const salaId = uuid(
    psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                    fija_servicio_hospital_id, ofrece_huecos)
          select '${unidadId}', '${servicioId}', 'Sala 1', '{matutino,vespertino,nocturno}', true, h.id, false
            from public.servicios_hospital h
           where h.unidad_id = '${unidadId}' and h.servicio_argus_id = '${servicioId}' and h.quitado_en is null
          returning id`),
  );
  // Sala fija → sala propia (chips de un solo servicio), como la conversión de 1200.
  psql(`select app.ms_convertir_fijas('${unidadId}')`);
  const medicos = await Promise.all(
    j.medicos.map(async (nombre) => ({ id: await idDe(servicioId, nombre), nombre })),
  );
  const s = {
    servicioId,
    unidadId,
    residente: j.residente,
    medicos,
    sufijo: randomUUID().slice(0, 6),
  };
  return { j, servicioId, unidadId, salaId, s };
}

async function pacienteListo(e: Escenario, nombre: string, cama: string): Promise<string> {
  const { estanciaId } = await pacienteEn(e.s, {
    nombre,
    cama,
    protocolo: true,
    ingresoHaceHoras: 30,
  });
  await completarProtocolo(e.s, estanciaId);
  return uuid(estanciaId);
}

/**
 * Lo programa como app.fn_programar (sala, inicio = expresión SQL, 2 h). Entre el nocturno (acaba a
 * las 07:00) y el matutino (abre a las 07:30) no hay turno, y la vista Día acomoda por turno: si la
 * hora relativa cae a las 07:00 (correr de 10:00 a 10:59 con «hace 3 horas»), empieza una hora antes.
 */
function programar(e: Escenario, estanciaId: string, inicio: string) {
  const cirugia = uuid(
    psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                       diagnostico_texto, procedimiento_planeado_texto, cirujano_id, modalidad)
          select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'programada', 'Fractura de prueba',
                 'Osteosíntesis de prueba', e.medico_tratante_id, 'hospitalizacion'
            from public.estancias e where e.id = '${uuid(estanciaId)}'
          returning id`),
  );
  const dia = fecha(
    psql(`with h as (select date_trunc('hour', ${inicio}) as t),
               i as (select case when x.turno is null then h.t - interval '1 hour' else h.t end as t
                       from h, app.quirofano_ubicar('${e.unidadId}', h.t) x),
               u as (select x.* from i, app.quirofano_ubicar('${e.unidadId}', i.t) x),
               p as (insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id,
                                                                  sala_id, fecha, turno, inicio, fin, cirugia_id, estado)
                     select '${e.unidadId}', '${e.servicioId}', s.fija_servicio_hospital_id, s.id, u.fecha, u.turno,
                            i.t, i.t + interval '2 hours', '${cirugia}', 'programada'
                       from public.salas s, i, u where s.id = '${e.salaId}'
                     returning id, fecha)
          update public.cirugias c set programacion_actual_id = p.id from p
           where c.id = '${cirugia}' returning p.fecha`),
  );
  psql(`select app.preparar_cirugia_interna('${cirugia}', '${dia}')`);
  return { cirugia, fecha: dia };
}

/** Como la dejó el cierre de antes de 0964: realizada, sin salida del operado; en Piso, «Programado». */
function cerradaAntes(e: Escenario, cirugia: string) {
  psql(`with j as (select p.id from public.personal p
                     where p.servicio_id = '${e.servicioId}' and p.tipo = 'jefe' limit 1)
        update public.cirugias c
           set estado = 'realizada', cerrada_en = now() - interval '2 hours', cerrada_via = 'mano',
               cerrada_por = (select id from j),
               fue_la_planeada = true, complicaciones = false, sangrado_ml = 80, herida = 'limpia',
               entrada_quirofano = now() - interval '5 hours', salida_quirofano = now() - interval '3 hours',
               mayor_medico = true, mayor_marcada_por = (select id from j), mayor_marcada_en = now() - interval '2 hours'
         where c.id = '${cirugia}'`);
}

const estadoEstancia = (id: string) =>
  psql(`select estado from public.estancias where id = '${uuid(id)}'`);
/** Lo que Piso le sigue pidiendo de esta cirugía: el pendiente de cierre abierto y la salida. */
const pisoPide = (estancia: string, cirugia: string) =>
  psql(`select (select count(*) from public.pendientes where estancia_id = '${uuid(estancia)}'
                   and estado = 'abierto' and regla_clave = 'cierre_${uuid(cirugia).replace(/-/g, "")}')
               || '|' || (select count(*) from public.salidas_operado where cirugia_id = '${cirugia}')`);

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

/** La ficha de Piso del paciente con la sesión del residente (solo se lee). */
async function fichaDePiso(browser: Browser, e: Escenario, estancia: string) {
  const contexto = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await contexto.newPage();
  await page.goto(`/e/${await crearEnlacePersona(e.servicioId, e.j.residente)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto(`/censo?paciente=${estancia}`);
  await expect(page.getByRole("heading", { name: /^Pendientes ·/ }).first()).toBeVisible();
  return { page, cerrar: () => contexto.close() };
}

const pregunta = (page: Page, id: string) => page.locator(`[data-pregunta="${id}"]`);

function contador() {
  let n = 0;
  return {
    async toca(l: Locator) {
      await l.click();
      n++;
    },
    get n() {
      return n;
    },
  };
}

/** El detalle de la cirugía en el tablero (vista Día de su fecha). */
async function detalleEnTablero(page: Page, dia: string, paciente: string) {
  await page.goto(`/quirofano?vista=dia&fecha=${dia}`);
  await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
  await chipDe(page, paciente).click();
}

test.describe("cierre sin trabajo doble (1280)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("«Cerrar a mano» con «¿Cómo sale?»: en Piso ya no está «Programado» ni pide nada", async ({
    page,
    browser,
  }) => {
    const e = await sembrar();
    const nombre = `Paciente Prueba Sin Doble ${e.s.sufijo}`;
    const estancia = await pacienteListo(e, nombre, "311");
    const { cirugia, fecha: dia } = programar(e, estancia, "now() - interval '3 hours'");
    expect(estadoEstancia(estancia)).toBe("programado");

    await entrarJefe(page, e.j);
    await detalleEnTablero(page, dia, nombre);
    await page.locator("[data-ms-cierre]").click();
    await expect(page).toHaveURL(new RegExp(`/quirofano/cierre/${cirugia}$`));
    // «¿Se operó?» ya viene en Sí (su día llegó); la herida, nunca.
    await expect(
      pregunta(page, "realizada").getByRole("button", { name: "Sí", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(pregunta(page, "herida").locator('button[aria-pressed="true"]')).toHaveCount(0);
    const t = contador();
    await t.toca(pregunta(page, "planeada").getByRole("button", { name: "Sí, esa", exact: true }));
    await t.toca(pregunta(page, "complicaciones").getByRole("button", { name: "No", exact: true }));
    await t.toca(pregunta(page, "sangrado").getByRole("button", { name: "50 ml" }));
    await t.toca(pregunta(page, "herida").getByRole("button", { name: "Limpia", exact: true }));
    await t.toca(pregunta(page, "sale").getByRole("button", { name: /^Alta/ }));
    await t.toca(page.getByRole("button", { name: "Guardar" }));
    await expect(page.getByRole("heading", { name: "Cirugía cerrada" })).toBeVisible();
    expect(t.n).toBe(6);

    // Base: fuera de «Programado», con su salida y sin pendiente de cierre.
    expect(estadoEstancia(estancia)).toBe("listo_para_alta");
    expect(pisoPide(estancia, cirugia)).toBe("0|1");
    // Piso (solo se lee): no pide la salida del operado ni cerrar la cirugía.
    const piso = await fichaDePiso(browser, e, estancia);
    await expect(piso.page.getByRole("link", { name: /Marcar salida del operado/ })).toHaveCount(0);
    await expect(piso.page.getByText(/Cerrar la cirugía del/)).toHaveCount(0);
    await expect(piso.page.getByRole("link", { name: /^Egresar/ }).first()).toBeVisible();
    await piso.cerrar();
  });

  test("la que pasó sin cierre: su pendiente prioritario se cumple solo al cerrarla", async ({
    page,
    browser,
  }) => {
    const e = await sembrar();
    const nombre = `Paciente Prueba Olvidada Doble ${e.s.sufijo}`;
    const estancia = await pacienteListo(e, nombre, "312");
    const { cirugia } = programar(e, estancia, "now() - interval '2 days'");
    psql(`select app.quirofano_pendientes_sin_cierre_todos()`);
    expect(pisoPide(estancia, cirugia)).toBe("1|0");

    await entrarJefe(page, e.j);
    await page.goto(`/quirofano/cierre/${cirugia}`);
    await pregunta(page, "planeada").getByRole("button", { name: "Sí, esa", exact: true }).click();
    await pregunta(page, "complicaciones").getByRole("button", { name: "No", exact: true }).click();
    await pregunta(page, "sangrado").getByRole("button", { name: "100 ml" }).click();
    await pregunta(page, "herida").getByRole("button", { name: "Limpia", exact: true }).click();
    await pregunta(page, "sale")
      .getByRole("button", { name: /^Prealta/ })
      .click();
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("heading", { name: "Cirugía cerrada" })).toBeVisible();
    expect(pisoPide(estancia, cirugia)).toBe("0|1");
    expect(estadoEstancia(estancia)).toBe("prealta");
    const piso = await fichaDePiso(browser, e, estancia);
    await expect(piso.page.getByText(/Cerrar la cirugía del/)).toHaveCount(0);
    await expect(piso.page.getByRole("link", { name: /Marcar salida del operado/ })).toHaveCount(0);
    await piso.cerrar();
  });

  test("cerrada sin «¿Cómo sale?» (antes de 0964): el tablero lo dice y se resuelve en Quirófano", async ({
    page,
    browser,
  }) => {
    const e = await sembrar();
    const nombre = `Paciente Prueba Cerrada Antes ${e.s.sufijo}`;
    const estancia = await pacienteListo(e, nombre, "313");
    const { cirugia, fecha: dia } = programar(e, estancia, "now() - interval '5 hours'");
    cerradaAntes(e, cirugia);
    expect(estadoEstancia(estancia)).toBe("programado");
    expect(pisoPide(estancia, cirugia)).toBe("0|0");
    // Así la ve Piso hoy: le sigue pidiendo la salida del operado (el trabajo doble).
    const antes = await fichaDePiso(browser, e, estancia);
    await expect(
      antes.page.getByRole("link", { name: /Marcar salida del operado/ }).first(),
    ).toBeVisible();
    await antes.cerrar();

    // El tablero: en su detalle, «Falta decir cómo sale», que lleva ahí.
    await entrarJefe(page, e.j);
    await detalleEnTablero(page, dia, nombre);
    const aviso = page.locator("[data-ms-aviso='como-sale']");
    await expect(aviso).toContainText("Falta decir cómo sale");
    for (const tema of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: tema });
      await page.waitForTimeout(200);
      expect(await colisiones(page), `ficha · 1280 · ${tema}`).toEqual([]);
    }
    await page.emulateMedia({ colorScheme: "light" });
    await aviso.getByRole("link", { name: "Decirlo" }).click();
    await expect(page).toHaveURL(new RegExp(`/quirofano/cierre/${cirugia}$`));

    // Solo «¿Cómo sale?»: nada del cierre se vuelve a llenar.
    const registrado = page.locator("[data-cierre-registrado='realizada']");
    await expect(registrado.locator("[data-como-sale]")).toBeVisible();
    await expect(pregunta(page, "realizada")).toHaveCount(0);
    await expect(pregunta(page, "herida")).toHaveCount(0);
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(pregunta(page, "sale").getByRole("alert")).toHaveText("Falta decir cómo sale.");
    await pregunta(page, "sale")
      .getByRole("button", { name: /^En evolución/ })
      .click();
    await pregunta(page, "razon")
      .getByRole("button", { name: "Por petición del médico de base" })
      .click();
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(pregunta(page, "razon").getByRole("alert")).toHaveText(
      "Escribe la razón del médico de base.",
    );
    await page.getByLabel("Razón del médico de base").fill("Vigilar el colgajo");
    for (const ancho of [1280, 390])
      for (const tema of ["light", "dark"] as const) {
        await page.setViewportSize({ width: ancho, height: 900 });
        await page.emulateMedia({ colorScheme: tema });
        await page.waitForTimeout(150);
        expect(
          await colisiones(page, "[data-cierre-registrado]"),
          `cómo sale · ${ancho} · ${tema}`,
        ).toEqual([]);
      }
    await page.emulateMedia({ colorScheme: "light" });
    // Se pierde la respuesta: sí quedó, y la pantalla no dice que no.
    const perdida = await perderLaSiguienteRespuesta(page, cirugia);
    await page.getByRole("button", { name: "Guardar" }).click();
    await perdida.ocurrio;
    expect(estadoEstancia(estancia)).toBe("en_evolucion");
    await expect(
      registrado.getByRole("alert").filter({ hasText: "No sabemos si se guardó" }),
    ).toBeVisible();
    await page.reload();
    await expect(registrado.getByText("Cómo sale")).toBeVisible();
    await expect(registrado.locator("[data-como-sale]")).toHaveCount(0);
    await expect(registrado).toContainText("Por petición del médico de base: Vigilar el colgajo");

    expect(
      psql(
        `select salida || '|' || motivo from public.salidas_operado where cirugia_id = '${cirugia}'`,
      ),
    ).toBe("en_evolucion|Por petición del médico de base: Vigilar el colgajo");
    expect(estadoEstancia(estancia)).toBe("en_evolucion");
    // Piso ya no la pide y el tablero ya no lo dice.
    const despues = await fichaDePiso(browser, e, estancia);
    await expect(despues.page.getByRole("link", { name: /Marcar salida del operado/ })).toHaveCount(
      0,
    );
    await despues.cerrar();
    await page.setViewportSize({ width: 1280, height: 900 });
    await detalleEnTablero(page, dia, nombre);
    await expect(page.locator("[data-ms-cierre]")).toHaveCount(0);
    await expect(page.locator("[data-falta-como-sale]")).toHaveCount(0);
  });
});

for (const ancho of [1280, 390])
  test.describe(`dos personas dicen cómo sale (${ancho})`, () => {
    test.use({ viewport: { width: ancho, height: 900 } });

    /** El residente guarda y, con su envío en camino, el jefe guarda antes. */
    async function aLaVez(page: Page, browser: Browser, delJefe: RegExp, delResidente: RegExp) {
      const e = await sembrar();
      const estancia = await pacienteListo(e, `Paciente Prueba Dos ${e.s.sufijo}`, "314");
      const { cirugia } = programar(e, estancia, "now() - interval '5 hours'");
      cerradaAntes(e, cirugia);
      const ruta = `/quirofano/cierre/${cirugia}`;
      const contexto = await browser.newContext({
        viewport: { width: ancho, height: 900 },
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      const jefe = await contexto.newPage();
      await entrarJefe(jefe, e.j);
      await jefe.goto(ruta);
      await page.goto(`/e/${await crearEnlacePersona(e.servicioId, e.j.residente)}`);
      await expect(page).toHaveURL(/\/hoy$/);
      await page.goto(ruta);
      await pregunta(jefe, "sale").getByRole("button", { name: delJefe }).click();
      await pregunta(page, "sale").getByRole("button", { name: delResidente }).click();

      let detenida = false;
      await page.route("**/*", async (r) => {
        if (detenida || !esAccion(r.request()) || !r.request().postData()?.includes(cirugia))
          return r.fallback();
        detenida = true;
        await jefe.getByRole("button", { name: "Guardar" }).click();
        // Exacto: «¿Cómo sale?», la pregunta, está desde antes de guardar.
        await expect(jefe.getByText("Cómo sale", { exact: true })).toBeVisible();
        await r.fallback();
      });
      // Los mismos toques de siempre: la respuesta y Guardar.
      await page.getByRole("button", { name: "Guardar" }).click();
      const registrado = page.locator("[data-cierre-registrado='realizada']");
      await expect(registrado.getByText("Cómo sale", { exact: true })).toBeVisible();
      expect(detenida).toBe(true);
      const quedo = psql(
        `select string_agg(salida || '|' || (creado_por = (select id from public.personal
                  where servicio_id = '${e.servicioId}' and tipo = 'jefe' limit 1)), ',')
           from public.salidas_operado where cirugia_id = '${cirugia}'`,
      );
      return { e, estancia, registrado, quedo, cerrar: () => contexto.close() };
    }

    test("otra cosa: queda lo del jefe y al residente se le dice", async ({ page, browser }) => {
      const x = await aLaVez(page, browser, /^Alta/, /^Prealta/);
      expect(x.quedo).toBe("alta|true");
      expect(estadoEstancia(x.estancia)).toBe("listo_para_alta");
      const aviso = x.registrado.getByRole("alert");
      await expect(aviso).toContainText("Ya estaba dicho: Alta");
      await expect(aviso).toContainText(
        new RegExp(`Lo dijo ${x.e.j.jefe} · \\d{2}:\\d{2}, hace un momento`),
      );
      await expect(aviso).toContainText("Lo tuyo no se guardó: Prealta");
      // La pantalla ya se puso al día y el aviso sigue ahí; ya no hay nada que guardar.
      await expect(x.registrado.locator("[data-como-sale]")).toHaveCount(0);
      for (const tema of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: tema });
        await page.waitForTimeout(200);
        expect(await colisiones(page, "[data-cierre-registrado]"), `${ancho} · ${tema}`).toEqual(
          [],
        );
        if (process.env.COMO_SALE_CAPTURAS)
          await page.screenshot({
            path: `${process.env.COMO_SALE_CAPTURAS}/otra-${ancho}-${tema}.png`,
          });
      }
      await page.reload();
      await expect(x.registrado.getByText("Cómo sale", { exact: true })).toBeVisible();
      await expect(aviso).toHaveCount(0);
      await x.cerrar();
    });

    test("lo mismo: una sola y los dos, listo", async ({ page, browser }) => {
      const x = await aLaVez(page, browser, /^Prealta/, /^Prealta/);
      expect(x.quedo).toBe("prealta|true");
      await expect(x.registrado.getByRole("alert")).toHaveCount(0);
      await x.cerrar();
    });
  });
