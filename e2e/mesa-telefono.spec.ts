import { expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { recortes } from "./apoyo/recortes";
import { abrirHospital, elegirNombre, escribirPin, sembrarHospital } from "./apoyo/entrada";
import {
  ampliarDispositivos,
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
 * Mesa de la colegiada en el teléfono (P2; maqueta aprobada, pantallas «Jefe · teléfono» y
 * «Servicio de apoyo»), a 390 × 844, claro y oscuro:
 *  1. El médico de Urología (nombre y PIN): «Lo mío» con su contador y su cola (protocolo); en
 *     «Espacios» (Día) toca «+» → su cola → aparta en un paso; la cirugía sin protocolo sale
 *     deshabilitada con «Falta: …»; «Buscar espacio» resalta los «+» y aparta con un toque; Semana
 *     desplaza por dentro; Mes abre el día; ficha con «Liberar el lugar».
 *  2. «Me piden»: Cirugía general pide su lugar; «No aceptar» con un toque.
 *  3. Banco de sangre (asistente): solo sus compromisos de la semana con la cirugía y su lugar; la
 *     mesa en lectura, sin «+».
 * En cada pantalla: nada recortado ni encimado y la página nunca se desplaza de lado (medido ya
 * quietas las animaciones). Datos ficticios; nada depende de la hora: todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.describe.configure({ mode: "serial" });

const CAPTURAS = process.env.CAPTURAS_MESA_TELEFONO ?? "";

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
const fecha = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`fecha inválida: ${v}`);
  return v;
};
const sql = (v: string) => v.replace(/'/g, "''");
const nssFicticio = () => `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

interface Escenario {
  j: Jefatura;
  unidadId: string;
  anfitrion: string;
  lunes: string;
  cicloId: string;
  uro: string;
  cg: string;
  bs: string;
  ceye: string;
  salaColegiada: string;
  medicoUro: string;
  asistenteBs: string;
  /** Pendientes de Urología: lista, sin protocolo, pediátrica lista. */
  pendientes: { lista: string; sinProtocolo: string; pediatrica: string };
}

let e: Escenario;

async function clienteJefe(j: Jefatura) {
  const cliente = clienteAnonimo();
  const { error } = await cliente.auth.signInWithPassword({
    email: j.correo,
    password: j.contrasena,
  });
  if (error) throw new Error(`entrar como jefe: ${error.message}`);
  return cliente;
}

function persona(
  unidadId: string,
  anfitrion: string,
  tipo: "colegiada_medico" | "colegiada_asistente",
  nombre: string,
  servicio: string,
): string {
  const id = uuid(
    psql(`with p as (
            insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
            values ('${unidadId}', '${anfitrion}', '${tipo}', '${sql(nombre)}')
            returning id, unidad_id, servicio_id, tipo)
          insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
          select id, unidad_id, servicio_id, tipo, '${sql(servicio)}' from p returning personal_id`),
  );
  darPin(id, PIN_DE_PRUEBA);
  return id;
}

function pendiente(
  x: { unidadId: string; anfitrion: string; uro: string; medico: string },
  nombre: string,
  edad: number,
  texto: string,
  protocolo: boolean,
): string {
  const id = uuid(
    psql(`insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por,
            paciente_nombre, nss, agregado, edad, diagnostico_cie10, diagnostico_texto, procedimiento_cie9,
            procedimiento_texto, cirujano_nombre, duracion_min, requiere_material, creado_en)
          values ('${x.unidadId}', '${x.anfitrion}', '${x.uro}', '${x.medico}', '${sql(nombre)}', '${nssFicticio()}',
            '1F1970OR', ${edad}, 'N20.0', 'Litiasis renal derecha', '55.04', '${sql(texto)}',
            'Dr. Cirujano de Prueba', 90, false, now() - interval '3 days')
          returning id`),
  );
  if (protocolo)
    psql(`insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id,
            vpo, vpa, labs, donadores)
          values ('${x.unidadId}', '${x.anfitrion}', 'pendiente', '${id}', '${x.uro}', true, true, true, 1)`);
  return id;
}

async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const anfitrion = uuid(j.servicioId);
  // Varios equipos por persona (cada prueba entra desde un navegador nuevo).
  ampliarDispositivos(anfitrion);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${anfitrion}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${anfitrion}');
        select app.quirofano_sembrar('${unidadId}', '${anfitrion}');`);
  const sh = (abreviatura: string) =>
    uuid(
      psql(`select id from public.servicios_hospital where unidad_id = '${unidadId}'
             and abreviatura = '${abreviatura}' and quitado_en is null`),
    );
  const ort = uuid(
    psql(`select id from public.servicios_hospital where unidad_id = '${unidadId}'
           and servicio_argus_id = '${anfitrion}'`),
  );
  const uro = sh("URO");
  const cg = sh("CG");
  const bs = sh("BS");
  const ceye = sh("CEYE");
  const jefe = await clienteJefe(j);
  const salas: string[] = [];
  for (const [nombre, extra] of [
    ["Sala 1", { fija: ort }],
    ["Sala 2", {}],
    ["Sala 3", {}],
  ] as const) {
    const { data, error } = await jefe.schema("app").rpc("fn_guardar_sala", {
      p_sala: null as unknown as string,
      p_datos: { nombre, turnos: ["matutino", "vespertino"], ...extra },
      p_version: null as unknown as number,
    });
    expect(error).toBeNull();
    salas.push(uuid(String(data)));
  }
  const hoy = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}')`));
  const lunes = fecha(psql(`select app.lunes_de('${hoy}'::date) + 7`));
  const cicloId = uuid(
    psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
          select '${unidadId}', '${anfitrion}', j.id, '${lunes}'::date, daterange('${lunes}'::date, '${lunes}'::date + 7),
                 now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
            from public.colegiada_juntas j where j.unidad_id = '${unidadId}' and j.quitada_en is null
          on conflict (unidad_id, junta_id, semana) do update
            set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en
          returning id`),
  );
  const sufijo = anfitrion.slice(0, 4);
  const medicoUro = persona(
    unidadId,
    anfitrion,
    "colegiada_medico",
    `Dra. Urología ${sufijo}`,
    "Urología",
  );
  const asistenteBs = persona(
    unidadId,
    anfitrion,
    "colegiada_asistente",
    `Lic. Banco ${sufijo}`,
    "Banco de sangre",
  );
  const x = { unidadId, anfitrion, uro, medico: medicoUro };
  const pendientes = {
    lista: pendiente(
      x,
      "Martina Hernández Villanueva",
      56,
      "Nefrolitotomía percutánea derecha",
      true,
    ),
    sinProtocolo: pendiente(x, "José Chuc Canché", 61, "Prostatectomía radical abierta", false),
    pediatrica: pendiente(x, "Luisa Pech Uc", 9, "Pieloplastia izquierda", true),
  };
  return {
    j,
    unidadId,
    anfitrion,
    lunes,
    cicloId,
    uro,
    cg,
    bs,
    ceye,
    salaColegiada: salas[1],
    medicoUro,
    asistenteBs,
    pendientes,
  };
}

async function entrarConPin(browser: Browser, nombre: string, oscuro = false) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: oscuro ? "dark" : "light",
    hasTouch: true,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await abrirHospital(page, sembrarHospital(e.anfitrion));
  await elegirNombre(page, nombre, nombre.split(" ").slice(-2).join(" "));
  await escribirPin(page, PIN_DE_PRUEBA);
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/colegiada$/);
  return { ctx, page };
}

/** Espera a que no se anime nada (hojas, controles, notificaciones) antes de medir. */
async function quieta(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length),
    )
    .toBe(0);
  await page.waitForTimeout(120);
}

async function sinChoques(page: Page, nombre: string, selector?: string) {
  await quieta(page);
  expect(await colisiones(page, selector), nombre).toEqual([]);
  expect(
    await recortes(page, selector ?? "[data-mesa], [data-mesa-telefono]"),
    `${nombre}: texto recortado`,
  ).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    `${nombre}: la página no se desplaza de lado`,
  ).toBe(true);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

/** Los objetivos táctiles visibles de la mesa miden al menos 44 px de alto. */
async function tactiles(page: Page) {
  const chicos = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".mt-celda, .mt-pestana, .mt-dia, .mt-ib")]
      .filter((el) => el.offsetParent && el.getBoundingClientRect().height > 0)
      .filter((el) => el.getBoundingClientRect().height < 43.5)
      .map((el) => el.getAttribute("aria-label") ?? el.className),
  );
  expect(chicos).toEqual([]);
}

/**
 * Elige un segmento (radio nativo, visualmente oculto) sin depender de lo que tenga encima (la
 * notificación de arriba al acabar de apartar).
 */
async function elegir(zona: ReturnType<Page["locator"]>, nombre: string) {
  const radio = zona.getByRole("radio", { name: nombre });
  await radio.evaluate((x: HTMLInputElement) => x.click());
  await expect(radio).toBeChecked();
}

const mesa = (page: Page) => page.locator("[data-mesa-telefono]");
const pestana = (page: Page, nombre: RegExp) => mesa(page).getByRole("tab", { name: nombre });

test.beforeAll(async () => {
  e = await sembrar();
});

for (const oscuro of [false, true]) {
  test(`jefe en teléfono (${oscuro ? "oscuro" : "claro"}): lo mío, apartar en un paso, buscar espacio, semana y mes`, async ({
    browser,
  }) => {
    const { ctx, page } = await entrarConPin(
      browser,
      `Dra. Urología ${e.anfitrion.slice(0, 4)}`,
      oscuro,
    );
    const tema = oscuro ? "oscuro" : "claro";
    // La entrada desde su pantalla de la colegiada.
    await expect(page.locator("[data-entrada-mesa]")).toBeVisible();
    await page.goto(`/colegiada/tablero?semana=${e.lunes}`);
    await expect(mesa(page)).toBeVisible();
    await expect(page.locator("[data-momento]")).toContainText("Carga");

    // Lo mío: contador y cola con su protocolo.
    await expect(pestana(page, /^Lo mío/)).toHaveAttribute("aria-selected", "true");
    const cola = page.locator("[data-cola]");
    if (!oscuro) {
      await expect(page.locator('[data-cuenta="espacios"]')).toHaveText("0");
      await expect(cola).toHaveCount(3);
      await expect(page.locator(`[data-cola="${e.pendientes.sinProtocolo}"]`)).toContainText(
        "Falta:",
      );
    }
    await sinChoques(page, `mio-${tema}`);
    await tactiles(page);

    // Espacios · Día (por defecto): el lunes de la semana de la junta.
    await pestana(page, /^Espacios/).click();
    await expect(page.locator('[data-espacios="dia"]')).toBeVisible();
    await expect(page.locator(`.mt-dia[data-dia="${e.lunes}"]`)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await sinChoques(page, `espacios-dia-${tema}`);
    await tactiles(page);

    if (!oscuro) {
      // «+» → su cola en un paso: la sin protocolo, deshabilitada; la lista, cabe y se aparta.
      const sala2 = page.locator('[data-sala="Sala 2"]');
      await sala2.locator('[data-turno="matutino"] [data-tipo="mas"]').first().click();
      const hoja = page.locator("[data-hoja-cola]");
      await expect(hoja).toBeVisible();
      await expect(hoja.locator(`[data-item-cola="${e.pendientes.sinProtocolo}"]`)).toBeDisabled();
      await expect(hoja.locator(`[data-item-cola="${e.pendientes.lista}"]`)).toContainText(
        "Cabe · 08:00–09:29",
      );
      await sinChoques(page, `hoja-cola-${tema}`);
      await hoja.locator(`[data-item-cola="${e.pendientes.lista}"]`).click();
      await expect(hoja).toBeHidden();
      await expect(sala2.locator('[data-turno="matutino"] [data-tipo="chip"]')).toHaveCount(1);
      await expect
        .poll(() =>
          psql(`select count(*) from public.programaciones_quirofano p
                  join public.colegiada_pendientes c on c.programacion_id = p.id
                 where c.id = '${e.pendientes.lista}' and p.liberada_en is null and p.espacio = 1`),
        )
        .toBe("1");

      // «Buscar espacio» desde Lo mío: los «+» donde cabe se resaltan y se aparta con un toque.
      await pestana(page, /^Lo mío/).click();
      await expect(page.locator('[data-cuenta="espacios"]')).toHaveText("1");
      await page
        .locator(`[data-cola="${e.pendientes.pediatrica}"]`)
        .getByRole("button", { name: "Buscar espacio" })
        .click();
      await expect(page.locator("[data-tomada]")).toBeVisible();
      const resaltado = page
        .locator('[data-sala="Sala 3"] [data-tipo="mas"][data-resaltado]')
        .first();
      await sinChoques(page, `buscar-espacio-${tema}`);
      await resaltado.click();
      await expect(page.locator("[data-tomada]")).toBeHidden();
      await expect(
        page.locator('[data-sala="Sala 3"] [data-tipo="chip"][data-pediatrico]'),
      ).toHaveCount(1);

      // Ficha: lo suyo se puede liberar.
      await page.locator('[data-sala="Sala 3"] [data-tipo="chip"]').first().click();
      const ficha = page.locator("[data-ficha]");
      await expect(ficha).toBeVisible();
      await expect(ficha.getByRole("button", { name: "Liberar el lugar" })).toBeVisible();
      await sinChoques(page, `ficha-${tema}`);
      await ficha.getByRole("button", { name: "Liberar el lugar" }).click();
      await page.getByRole("button", { name: "Liberar", exact: true }).click();
      await expect(page.locator('[data-sala="Sala 3"] [data-tipo="chip"]')).toHaveCount(0);
    }

    // Semana: desplaza por dentro (columna de sala fija); la página no.
    await elegir(mesa(page), "Semana");
    const rejilla = page.locator("[data-semana-rejilla]");
    await expect(rejilla).toBeVisible();
    expect(await rejilla.evaluate((x) => x.scrollWidth > x.clientWidth)).toBe(true);
    await sinChoques(page, `espacios-semana-${tema}`);
    await rejilla.evaluate((x) => x.scrollBy({ left: 400 }));
    const sala = rejilla.locator(".mt-rej-sala").first();
    expect(await sala.evaluate((x) => x.getBoundingClientRect().left)).toBeLessThan(2);

    // Mes: tocar un día abre el Día.
    await elegir(mesa(page), "Mes");
    await expect(page.locator(".mt-mes-dia").first()).toBeVisible();
    await sinChoques(page, `espacios-mes-${tema}`);
    await page.locator(`.mt-mes-dia[data-fecha="${e.lunes}"]`).click();
    await expect(page.locator('[data-espacios="dia"]')).toBeVisible();
    await ctx.close();
  });
}

test("me piden: aceptar o no con un toque", async ({ browser }) => {
  const prog = uuid(
    psql(
      `select programacion_id from public.colegiada_pendientes where id = '${e.pendientes.lista}'`,
    ),
  );
  const cgPendiente = uuid(
    psql(`insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por,
            paciente_nombre, nss, agregado, edad, diagnostico_cie10, diagnostico_texto, procedimiento_cie9,
            procedimiento_texto, cirujano_nombre, duracion_min, requiere_material)
          values ('${e.unidadId}', '${e.anfitrion}', '${e.cg}', '${e.medicoUro}', 'Rosa Canul Poot', '${nssFicticio()}',
            '1F1970OR', 47, 'K80.2', 'Colelitiasis', '51.23', 'Colecistectomía laparoscópica',
            'Dr. General de Prueba', 60, false)
          returning id`),
  );
  const peticion = uuid(
    psql(`insert into public.mesa_peticiones (unidad_id, servicio_id, ciclo_id, programacion_id, pide_servicio_hospital_id,
            ref_tipo, ref_id, duracion_min, destino, pedida_por)
          values ('${e.unidadId}', '${e.anfitrion}', '${e.cicloId}', '${prog}', '${e.cg}', 'pendiente', '${cgPendiente}',
            60, '{"texto": "Sala 3 · lun · TM"}'::jsonb, '${e.medicoUro}')
          returning id`),
  );
  const { ctx, page } = await entrarConPin(browser, `Dra. Urología ${e.anfitrion.slice(0, 4)}`);
  await page.goto(`/colegiada/tablero?semana=${e.lunes}`);
  await expect(pestana(page, /^Me piden: 1/)).toBeVisible();
  await pestana(page, /^Me piden/).click();
  const tarjeta = page.locator(`[data-peticion="${peticion}"]`);
  await expect(tarjeta).toContainText("pide tu lugar");
  await expect(tarjeta).toContainText("Sala 3 · lun · TM");
  await sinChoques(page, "me-piden-claro");
  await tarjeta.getByRole("button", { name: "No aceptar" }).click();
  await expect(tarjeta).toBeHidden();
  await expect
    .poll(() => psql(`select estado from public.mesa_peticiones where id = '${peticion}'`))
    .toBe("rechazada");
  await ctx.close();
});

for (const oscuro of [false, true]) {
  test(`servicio de apoyo (${oscuro ? "oscuro" : "claro"}): solo sus compromisos y la mesa sin «+»`, async ({
    browser,
  }) => {
    const prog = uuid(
      psql(
        `select programacion_id from public.colegiada_pendientes where id = '${e.pendientes.lista}'`,
      ),
    );
    if (!oscuro)
      psql(`insert into public.colegiada_compromisos (unidad_id, servicio_id, ciclo_id, responsable_servicio_hospital_id,
              texto, para_fecha, programacion_id, anotado_por)
            values ('${e.unidadId}', '${e.anfitrion}', '${e.cicloId}', '${e.bs}', 'Sangre disponible: 2 paquetes O+',
                    '${e.lunes}', '${prog}', '${e.medicoUro}'),
                   ('${e.unidadId}', '${e.anfitrion}', '${e.cicloId}', '${e.ceye}', 'Material listo',
                    '${e.lunes}', '${prog}', '${e.medicoUro}')`);
    const { ctx, page } = await entrarConPin(
      browser,
      `Lic. Banco ${e.anfitrion.slice(0, 4)}`,
      oscuro,
    );
    const lista = page.locator("[data-lista-compromisos]");
    await expect(lista).toBeVisible();
    await expect(lista.locator("[data-compromiso]")).toHaveCount(1);
    await expect(lista).toContainText("Sangre disponible");
    await expect(lista).not.toContainText("Material listo");
    await expect(lista.locator("[data-lugar]")).toContainText("Sala 2");
    await sinChoques(
      page,
      `apoyo-compromisos-${oscuro ? "oscuro" : "claro"}`,
      "[data-mis-compromisos]",
    );
    await elegir(page.locator("[data-mis-compromisos]"), "Ver la mesa");
    const lectura = page.locator("[data-mesa-lectura]");
    await expect(lectura.locator('[data-tipo="chip"]').first()).toBeVisible();
    await expect(lectura.locator('[data-tipo="mas"]')).toHaveCount(0);
    await sinChoques(page, `apoyo-mesa-${oscuro ? "oscuro" : "claro"}`, "[data-mis-compromisos]");
    await ctx.close();
  });
}
