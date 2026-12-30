import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page, type Route } from "@playwright/test";
import { abrirHospital, elegirNombre, escribirPin, sembrarHospital } from "./apoyo/entrada";
import {
  clienteAnonimo,
  clienteDePruebas,
  darPin,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { quitarSesion } from "./apoyo/sesion";

/**
 * Sin red, o con la respuesta perdida de regreso (sí guardó y no se supo):
 *  - la pantalla se queda en pie, dice «No sabemos si…» y conserva lo escrito;
 *  - reintentar lo mismo no guarda dos veces: la clave del envío es la misma.
 * La mesa (requisitos, apartar), el anexo del acta y las pantallas de la colegiada. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
const fecha = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`fecha inválida: ${v}`);
  return v;
};

/** La pantalla de error de la app: si sale, se perdió todo lo que se veía. */
const caida = (page: Page) => page.getByText(/couldn.t load|Application error|Algo salió mal/i);

/**
 * Rompe las acciones de servidor del navegador. «sin red»: no salen. «perdida»: llegan al servidor y
 * ninguna respuesta vuelve. Lo del fondo (sondeo, lecturas) falla igual, así que la mesa no se pone al
 * día sola a media prueba. `reponer` deja pasar todo otra vez.
 */
async function romper(page: Page, modo: "sin red" | "perdida") {
  const manejar = async (ruta: Route) => {
    const p = ruta.request();
    if (p.method() !== "POST" || !p.headers()["next-action"]) return ruta.fallback();
    if (modo === "perdida") await ruta.fetch();
    return ruta.abort("connectionreset");
  };
  await page.route("**/*", manejar);
  return { reponer: () => page.unroute("**/*", manejar) };
}

interface Escenario {
  j: Jefatura;
  u: string;
  anfitrion: string;
  lunes: string;
  uro: string;
}

async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const anfitrion = uuid(j.servicioId);
  const u = uuid(psql(`select unidad_id from public.servicios where id = '${anfitrion}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${u}', '${anfitrion}');
        select app.quirofano_sembrar('${u}', '${anfitrion}');`);
  const uro = uuid(
    psql(`select id from public.servicios_hospital where unidad_id = '${u}' and abreviatura = 'URO'
           and quitado_en is null`),
  );
  const jefe = clienteAnonimo();
  const { error: e1 } = await jefe.auth.signInWithPassword({
    email: j.correo,
    password: j.contrasena,
  });
  expect(e1).toBeNull();
  const { error } = await jefe.schema("app").rpc("fn_guardar_sala", {
    p_sala: null as unknown as string,
    p_datos: { nombre: "Sala 2", turnos: ["matutino", "vespertino"] } as never,
    p_version: null as unknown as number,
  });
  expect(error).toBeNull();
  const lunes = fecha(psql(`select app.lunes_de(app.hoy_de_la_unidad('${u}')) + 7`));
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${u}', '${anfitrion}', j.id, '${lunes}'::date, daterange('${lunes}'::date, '${lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${u}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, dia_junta) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en;`);
  return { j, u, anfitrion, lunes, uro };
}

/** Una cirugía de Urología lista para apartar. */
function pendiente(e: Escenario): string {
  const id = uuid(
    psql(`insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por,
            paciente_nombre, nss, agregado, edad, diagnostico_cie10, diagnostico_texto, procedimiento_cie9,
            procedimiento_texto, cirujano_nombre, duracion_min)
          select '${e.u}', '${e.anfitrion}', '${e.uro}', id, 'Luis Chan May', '9812345678', '1M1980OR', 44,
                 'N20.0', 'Diagnóstico ficticio de prueba', '55.04', 'Nefrolitotomía percutánea',
                 'Dr. Cirujano de Prueba', 90
            from public.personal where servicio_id = '${e.anfitrion}' and tipo = 'jefe' order by creado_en limit 1
          returning id`),
  );
  psql(`insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, vpo, vpa, labs)
        values ('${e.u}', '${e.anfitrion}', 'pendiente', '${id}', '${e.uro}', true, true, true)`);
  return id;
}

/** Persona de la colegiada (médico de Urología) con su PIN. */
function medico(e: Pick<Escenario, "u" | "anfitrion">, nombre: string) {
  const id = uuid(
    psql(`with p as (
            insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
            values ('${e.u}', '${e.anfitrion}', 'colegiada_medico', '${nombre}')
            returning id, unidad_id, servicio_id, tipo)
          insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
          select id, unidad_id, servicio_id, tipo, 'Urología' from p returning personal_id`),
  );
  darPin(id, PIN_DE_PRUEBA);
  return id;
}

async function entrarConPin(browser: Browser, anfitrion: string, nombre: string, ancho = 1440) {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  await ctx.addInitScript(() => {
    if (location.origin !== "null") sessionStorage.setItem("colegiada:mesa-abierta", "1");
  });
  const page = await ctx.newPage();
  // Sin canal en vivo: la mesa no se pone al día sola mientras se prueba la respuesta perdida.
  await page.routeWebSocket(/realtime/, () => {});
  await abrirHospital(page, sembrarHospital(anfitrion));
  await elegirNombre(page, nombre, nombre.split(" ").slice(-2).join(" "));
  await escribirPin(page, PIN_DE_PRUEBA);
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/colegiada$/);
  return { ctx, page };
}

async function entrarConCuenta(page: Page, correo: string, contrasena: string, url: RegExp) {
  await quitarSesion(page);
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill(contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(url, { timeout: 20_000 });
}

test.describe("la mesa", () => {
  test("donadores: sin red o con la respuesta perdida la ficha se queda y lo dice", async ({
    browser,
  }) => {
    const e = await sembrar();
    medico(e, "Dra. Rosa Pech Uc");
    const ref = pendiente(e);
    const { ctx, page } = await entrarConPin(browser, e.anfitrion, "Dra. Rosa Pech Uc");
    const donadores = () =>
      psql(`select donadores from public.mesa_cirugia_datos where ref_id = '${ref}'`);
    await page.goto(`/colegiada/tablero?semana=${e.lunes}`);
    await page.getByRole("button", { name: "Urología: 1 en cola" }).click();
    await page.getByRole("button", { name: "Detalle y requisitos" }).first().click();
    const req = page.locator("[data-mesa-hoja='detalle'] [data-requisitos]");
    const uno = req.getByRole("radio", { name: "1 donador" });
    await expect(uno).toBeVisible();

    const sinRed = await romper(page, "sin red");
    await uno.click();
    await expect(req.getByRole("alert")).toContainText(
      "No sabemos si se guardó; revísalo antes de repetir",
    );
    await expect(uno).toHaveAttribute("aria-checked", "false");
    await expect(caida(page)).toHaveCount(0);
    expect(donadores()).toBe("0");
    await sinRed.reponer();

    const perdida = await romper(page, "perdida");
    await uno.click();
    await expect(req.getByRole("alert")).toContainText("No sabemos si se guardó");
    await expect(caida(page)).toHaveCount(0);
    expect(donadores()).toBe("1");
    await perdida.reponer();

    // Repetir lo mismo deja lo mismo, y el aviso se va.
    await uno.click();
    await expect(uno).toHaveAttribute("aria-checked", "true");
    await expect(req.getByRole("alert")).toHaveCount(0);
    expect(donadores()).toBe("1");
    await ctx.close();
  });

  for (const ancho of [1440, 390])
    test(`apartar a ${ancho}: respuesta perdida y reintento, un solo lugar`, async ({
      browser,
    }) => {
      const e = await sembrar();
      medico(e, "Dra. Rosa Pech Uc");
      const ref = pendiente(e);
      const { ctx, page } = await entrarConPin(browser, e.anfitrion, "Dra. Rosa Pech Uc", ancho);
      const cuantas = () =>
        psql(`select count(*) from public.programaciones_quirofano where unidad_id = '${e.u}'`);
      await page.goto(`/colegiada/tablero?semana=${e.lunes}&vista=dia&dia=${e.lunes}`);
      const elegir =
        ancho > 700
          ? page.locator(`[data-ref='${ref}'] button.mesa-eli-t`)
          : page.locator(`[data-item-cola='${ref}']`);
      if (ancho > 700)
        await page.locator('button[data-libre][aria-label^="Sala 2, "]').first().click();
      else await page.locator(`[data-qt-celda$="|${e.lunes}|matutino"] [data-tipo="mas"]`).click();
      await expect(elegir).toBeVisible();

      const perdida = await romper(page, "perdida");
      await elegir.click();
      await expect(page.getByText("No sabemos si se guardó").first()).toBeVisible();
      expect(cuantas()).toBe("1");
      // La hoja sigue abierta con lo elegido; reintentar es el mismo toque.
      await expect(elegir).toBeEnabled();
      await perdida.reponer();
      await elegir.click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.getByText("ya tiene lugar")).toHaveCount(0);
      expect(cuantas()).toBe("1");
      await expect(caida(page)).toHaveCount(0);
      await ctx.close();
    });
});

test("anexo del acta: respuesta perdida y reintento, un solo anexo", async ({ page }) => {
  const e = await sembrar();
  // Una colegiada cerrada con un cambio posterior: una suspensión anotada después.
  const jefe = clienteAnonimo();
  await jefe.auth.signInWithPassword({ email: e.j.correo, password: e.j.contrasena });
  const { error } = await jefe.schema("app").rpc("fn_mesa_apartar", {
    p_ref_tipo: "pendiente",
    p_ref_id: pendiente(e),
    p_sala: uuid(psql(`select id from public.salas where unidad_id = '${e.u}' limit 1`)),
    p_fecha: e.lunes,
    p_turno: "matutino",
    p_espacio: 1,
    p_clave: randomUUID(),
  });
  expect(error).toBeNull();
  psql(`update public.colegiada_ciclos set junta_en = now() - interval '5 minutes', limite_en = now() + interval '3 hours'
         where unidad_id = '${e.u}' and semana = '${e.lunes}'`);
  const [ciclo, version] = psql(
    `select id || '|' || version from public.colegiada_ciclos where unidad_id = '${e.u}' and semana = '${e.lunes}'`,
  ).split("|");
  const { error: eCierre } = await jefe
    .schema("app")
    .rpc("fn_cerrar_colegiada", { p_ciclo: uuid(ciclo), p_version: Number(version) } as never);
  expect(eCierre).toBeNull();
  psql(`insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, lote, tipo, motivo, por, en)
        select p.unidad_id, p.servicio_id, p.id, gen_random_uuid(), 'movida', 'Cambio ficticio de prueba', p.programada_por, clock_timestamp()
          from public.programaciones_quirofano p where p.unidad_id = '${e.u}'`);

  await entrarConCuenta(page, e.j.correo, e.j.contrasena, /\/jefatura$/);
  await page.goto("/quirofano/configuracion/colegiada");
  const boton = page.getByRole("button", { name: "Generar anexo" });
  await expect(boton).toBeVisible();
  const anexos = () =>
    psql(
      `select count(*) from public.colegiada_actas where unidad_id = '${e.u}' and tipo = 'anexo'`,
    );
  const perdida = await romper(page, "perdida");
  await boton.click();
  await expect(page.getByText("No sabemos si se guardó")).toBeVisible();
  expect(anexos()).toBe("1");
  await perdida.reponer();
  await boton.click();
  await expect(page.getByText(/Anexo núm\. .*-A1 listo para imprimir/)).toBeVisible();
  await expect(boton).toHaveCount(0);
  expect(anexos()).toBe("1");
});

test.describe("la colegiada", () => {
  test("el jefe: estrenar, personas y moderadores sin red no tumban la pantalla", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    const anfitrion = uuid(j.servicioId);
    const u = uuid(psql(`select unidad_id from public.servicios where id = '${anfitrion}'`));
    await entrarConCuenta(page, j.correo, j.contrasena, /\/jefatura$/);
    const seQueda = async (texto: string) => {
      await expect(page.getByText(texto)).toBeVisible();
      await expect(caida(page)).toHaveCount(0);
    };

    await page.goto("/colegiada");
    const estrenar = page.getByRole("button", { name: "Estrenar la colegiada" });
    await expect(estrenar).toBeVisible();
    let red = await romper(page, "sin red");
    await estrenar.click();
    await seQueda("No sabemos si se estrenó; revísalo antes de repetir");
    await red.reponer();
    await estrenar.click();
    await expect(page.getByText("Aún no hay nadie en la colegiada")).toBeVisible();

    medico({ u, anfitrion }, "Dr. Víctor Boceto Uc");
    await page.reload();
    const accion = async (etiqueta: string) => {
      await page.getByRole("button", { name: "Acciones para Dr. Víctor Boceto Uc" }).click();
      await page.getByRole("menuitem", { name: etiqueta }).click();
    };
    await expect(page.getByText("Dr. Víctor Boceto Uc")).toBeVisible();
    red = await romper(page, "sin red");
    await accion("Cerrar sus equipos");
    await seQueda("No sabemos si se cerraron sus equipos");
    await accion("Quitar la espera del PIN");
    await seQueda("No sabemos si se quitó la espera");
    await accion("Dar de baja");
    await page.getByRole("alertdialog").getByRole("button", { name: "Dar de baja" }).click();
    await seQueda("No sabemos si se dio de baja");
    // «Cambiar datos» conserva lo escrito y, con red, se guarda.
    await accion("Cambiar datos");
    const datos = page.getByRole("dialog", { name: "Cambiar datos" });
    await datos.getByLabel("Servicio de origen").fill("Anestesiología E2E");
    await datos.getByRole("button", { name: "Guardar" }).click();
    await expect(datos.getByRole("alert")).toContainText("No sabemos si se guardó");
    await expect(datos.getByLabel("Servicio de origen")).toHaveValue("Anestesiología E2E");
    await red.reponer();
    await datos.getByRole("button", { name: "Guardar" }).click();
    await expect(datos).toHaveCount(0);

    // Un moderador que no usa la app: el nombre escrito se conserva.
    await page.getByRole("button", { name: "Nombrar", exact: true }).click();
    await page.getByRole("button", { name: "No usa la app" }).click();
    const nombre = page.getByLabel("Nombre completo");
    await nombre.fill("Dra. Moderadora Prueba");
    red = await romper(page, "sin red");
    await page.getByRole("button", { name: "Dar de alta y crear enlace" }).click();
    await seQueda("No sabemos si se dio de alta");
    await expect(nombre).toHaveValue("Dra. Moderadora Prueba");
    await red.reponer();
    await page.getByRole("button", { name: "Dar de alta y crear enlace" }).click();
    await expect(page.locator("[data-enlace]")).toBeVisible();
    await page.getByRole("button", { name: "Listo" }).click();

    red = await romper(page, "sin red");
    const deElla = page.getByRole("button", { name: "Acciones para Dra. Moderadora Prueba" });
    await deElla.click();
    await page.getByRole("menuitem", { name: "Enlace para su cuenta" }).click();
    await seQueda("No sabemos si se creó el enlace");
    await deElla.click();
    await page.getByRole("menuitem", { name: "Quitar moderador" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Quitar" }).click();
    await seQueda("No sabemos si dejó de moderar");
    await red.reponer();
  });

  test("la persona: sus avisos, sus equipos y bloquear sin red no tumban la pantalla", async ({
    browser,
  }) => {
    const e = await sembrar();
    const id = medico(e, "Dra. Rosa Pech Uc");
    const { ctx, page } = await entrarConPin(browser, e.anfitrion, "Dra. Rosa Pech Uc");
    // Un equipo más y su aviso.
    psql(`insert into public.notificaciones (unidad_id, servicio_id, destinatario_id, clave_dedupe, tipo, titulo, cuerpo)
          select unidad_id, servicio_id, id, 'prueba:' || id, 'codigo_pin_dado', 'Te dieron un código', 'Aviso ficticio'
            from public.personal where id = '${id}'`);
    await page.goto("/colegiada/mi-acceso");
    await expect(page.getByRole("button", { name: "Bloquear ahora" })).toBeVisible();
    const red = await romper(page, "sin red");
    const seQueda = async (texto: string) => {
      await expect(page.getByText(texto)).toBeVisible();
      await expect(caida(page)).toHaveCount(0);
    };
    await page.getByRole("button", { name: "Fui yo" }).click();
    await seQueda("No sabemos si se guardó");
    await page.getByRole("button", { name: "Cerrar mis accesos" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Cerrar todo" }).click();
    await seQueda("No sabemos si se cerraron tus accesos");
    await page.getByRole("button", { name: "Bloquear ahora" }).click();
    await seQueda("No sabemos si se bloqueó");
    await red.reponer();
    await page.getByRole("button", { name: "Bloquear ahora" }).click();
    await expect(page).toHaveURL(/\/desbloquear/);
    await ctx.close();
  });

  test("el moderador sin jefatura: «Salir» sin red lo dice; con red, sale", async ({ page }) => {
    const e = await sembrar();
    const id = uuid(await idDe(e.anfitrion, e.j.medicos[0]!));
    const correo = `moderador-${randomUUID().slice(0, 8)}@ejemplo.test`;
    const contrasena = `Prueba-${randomUUID().slice(0, 12)}`;
    const { data, error } = await clienteDePruebas().auth.admin.createUser({
      email: correo,
      password: contrasena,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`cuenta del moderador: ${error?.message}`);
    psql(`update public.personal set auth_user_id = '${uuid(data.user.id)}' where id = '${id}';
          insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
          values ('${e.u}', '${e.anfitrion}', '${id}', '${e.anfitrion}')`);
    await entrarConCuenta(page, correo, contrasena, /\/colegiada$/);
    const salir = page.getByRole("button", { name: "Salir", exact: true });
    await expect(salir).toBeVisible();
    const red = await romper(page, "sin red");
    await salir.click();
    await expect(page.getByText("No sabemos si se cerró tu sesión")).toBeVisible();
    await expect(caida(page)).toHaveCount(0);
    await red.reponer();
    await salir.click();
    await expect(page).toHaveURL(/\/entrar/);
  });
});
