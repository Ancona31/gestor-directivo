import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { recortes } from "./apoyo/recortes";
import {
  clienteAnonimo,
  clienteDePruebas,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * S5 · Configuración › Quirófano › Salas y horario: UNA sola configuración de salas para «Mi
 * servicio» y la mesa (miservicio-decisiones §2, §3 y §11), contra el Supabase local con datos
 * ficticios. Cada prueba siembra su hospital; nada depende de la hora (las fechas son de dentro de
 * un mes).
 *  - Chips de UN solo servicio → la etiqueta dice «Sala propia de TyO» y aparece «Ofrecer…»; pasar a
 *    propia una sala con cirugías futuras de otro servicio no procede (lo dice).
 *  - Cerrar por fecha (hoja con fecha, turno y motivo), la lista de cierres y quitarlo con «Deshacer».
 *  - Un solo horario (el del hospital) y las reglas con el tiempo de sala; la preparación va incluida.
 *  - Las direcciones de antes llevan aquí; Colegiada ya no repite horario ni salas.
 *  - El moderador sin jefatura llega a la misma pieza por /colegiada/configuracion.
 * Con CAPTURAS_S5=<carpeta>: capturas 1440 y 390, claro y oscuro.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const RUTA = "/configuracion/quirofano/salas";
const CAPTURAS = process.env.CAPTURAS_S5 ?? "";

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
  unidadId: string;
  anfitrion: string;
  /** Sala 1 y Sala 2, de todos (de la colegiada). */
  salas: string[];
  sh: (abreviatura: string) => string;
  /** Un día hábil de dentro de un mes (no festivo). */
  dia: string;
}

/** Jefe del anfitrión (moderador de fábrica), quirófano estrenado y dos salas de todos. */
async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const anfitrion = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${anfitrion}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${anfitrion}');
        select app.quirofano_sembrar('${unidadId}', '${anfitrion}');`);
  const sh = (abreviatura: string) =>
    uuid(
      psql(`select id from public.servicios_hospital where unidad_id = '${unidadId}'
             and abreviatura = '${abreviatura}' and quitado_en is null`),
    );
  const jefe = clienteAnonimo();
  const { error: ee } = await jefe.auth.signInWithPassword({
    email: j.correo,
    password: j.contrasena,
  });
  if (ee) throw new Error(`entrar como jefe: ${ee.message}`);
  const salas: string[] = [];
  for (const nombre of ["Sala 1", "Sala 2"]) {
    const { data, error } = await jefe.schema("app").rpc("fn_guardar_sala", {
      p_sala: null as unknown as string,
      p_datos: { nombre } as never,
      p_version: null as unknown as number,
    });
    expect(error).toBeNull();
    salas.push(uuid(String(data)));
  }
  const dia = fecha(
    psql(`select x::date from generate_series(app.hoy_de_la_unidad('${unidadId}') + 30,
                                             app.hoy_de_la_unidad('${unidadId}') + 40, interval '1 day') x
           where extract(isodow from x) between 1 and 5
             and not exists (select from app.festivos_de_unidad('${unidadId}', x::date, x::date))
           order by x limit 1`),
  );
  return { j, unidadId, anfitrion, salas, sh, dia };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

async function abrir(page: Page) {
  await page.goto(RUTA);
  await expect(page.getByRole("heading", { name: "Horario del hospital" })).toBeVisible({
    timeout: 30_000,
  });
}

const sala = (page: Page, nombre: string) => page.locator(`article[data-sala="${nombre}"]`);
const aviso = (page: Page) => page.getByRole("status").filter({ hasText: /\S/ }).last();
/** En el teléfono cada sala es un renglón que se abre al tocarlo (maqueta de celular, 23-dic). */
async function abrirSala(page: Page, nombre: string) {
  const renglon = sala(page, nombre).locator("[data-abrir-sala]");
  if (await renglon.isVisible()) await renglon.click();
}
const chip = (page: Page, nombre: string, siglas: string) =>
  sala(page, nombre).getByRole("button", { name: new RegExp(`^${siglas} \\(`) });

async function sinDesplazamientoLateral(page: Page) {
  const r = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(r, "sin desplazamiento de lado").toBeLessThanOrEqual(0);
}

/** Una cirugía programada de otro servicio (CG) en una sala, en una fecha futura. */
function cirugiaAjena(e: Escenario, salaId: string, dia: string): string {
  const nss = `98${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  return uuid(
    psql(`with pa as (
            insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
            values ('${e.unidadId}', '${e.anfitrion}', '${nss}', '1M1990OR', 'Paciente Ficticio Ajeno')
            returning id),
          cx as (
            insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado)
            select '${e.unidadId}', '${e.anfitrion}', pa.id, 'externa', 'programada' from pa
            returning id)
          insert into public.programaciones_quirofano
            (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin, cirugia_id, estado)
          select '${e.unidadId}', '${e.anfitrion}', '${e.sh("CG")}', '${salaId}', '${dia}'::date, 'matutino',
                 ('${dia}'::date + time '08:00') at time zone app.zona_horaria_unidad('${e.unidadId}'),
                 ('${dia}'::date + time '09:00') at time zone app.zona_horaria_unidad('${e.unidadId}'),
                 cx.id, 'programada'
            from cx
          returning id`),
  );
}

test.describe("escritorio 1280", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("chips de un solo servicio: sala propia, ofrecer, y no pasa a propia con cirugías de otro", async ({
    page,
  }) => {
    const e = await sembrar();
    await entrarJefe(page, e.j);
    await abrir(page);
    const s1 = sala(page, "Sala 1");
    await expect(s1.locator("[data-etiqueta-sala]")).toContainText("Sala de la colegiada");
    await expect(s1.getByRole("switch", { name: /Ofrecer sus espacios libres/ })).toHaveCount(0);
    // Solo TyO: sala propia de TyO, en llano, con lo que eso significa.
    await chip(page, "Sala 1", "TyO").click();
    const etiqueta = s1.locator("[data-etiqueta-sala]");
    await expect(etiqueta).toContainText("Sala propia de TyO");
    await expect(etiqueta).toContainText("Se programa directo en «Mi servicio» de TyO");
    await expect(etiqueta).toContainText("En la mesa sale ocupada, en lectura.");
    await expect(
      s1.getByText("Para prestar un espacio o un turno, tócalo en «Mi servicio»."),
    ).toBeVisible();
    expect(psql(`select app.sala_propia_de('${e.unidadId}', '${e.salas[0]}')`)).toBe(e.sh("TyO"));
    // «Ofrecer los espacios libres en la mesa» (solo sala propia).
    const ofrecer = s1.getByRole("switch", { name: /Ofrecer sus espacios libres/ });
    await expect(ofrecer).not.toBeChecked();
    // Controlado: queda encendido cuando la base lo guardó.
    await ofrecer.click({ force: true });
    await expect(ofrecer).toBeChecked();
    await expect
      .poll(() => psql(`select ofrece_libres from public.salas where id = '${e.salas[0]}'`))
      .toBe("t");
    // Con un segundo servicio vuelve a ser de la colegiada (y avisa con «Deshacer»).
    await chip(page, "Sala 1", "CG").click();
    await expect(etiqueta).toContainText("Sala de la colegiada");
    await expect(aviso(page)).toContainText("ahora es de la colegiada");
    await aviso(page).getByRole("button", { name: "Deshacer" }).click();
    await expect(etiqueta).toContainText("Sala propia de TyO");

    // Sala 2 tiene una cirugía futura de Cirugía general: pasarla a propia de TyO no procede.
    const prog = cirugiaAjena(e, e.salas[1], e.dia);
    try {
      await chip(page, "Sala 2", "TyO").click();
      await expect(aviso(page)).toContainText("No se puede cambiar");
      await expect(aviso(page)).toContainText("cirugía(s) de otros servicios");
      await expect(sala(page, "Sala 2").locator("[data-etiqueta-sala]")).toContainText(
        "Sala de la colegiada",
      );
      await expect(sala(page, "Sala 2").getByRole("button", { name: "Todos" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    } finally {
      psql(`update public.programaciones_quirofano
               set liberada_en = now(), liberada_motivo = 'desprogramada' where id = '${prog}'`);
    }
  });

  test("cerrar por fecha: hoja, lista de cierres, quitar con «Deshacer» y negado con cirugías", async ({
    page,
  }) => {
    const e = await sembrar();
    await entrarJefe(page, e.j);
    await abrir(page);
    const s1 = sala(page, "Sala 1");
    await expect(s1.getByText("Abre todos los días marcados.")).toBeVisible();
    await s1.getByRole("button", { name: "Cerrar un día" }).click();
    const hoja = page.getByRole("dialog", { name: "Cerrar por fecha" });
    await hoja.getByLabel("Fecha").fill(e.dia);
    await hoja.getByLabel("Turno").selectOption("vespertino");
    await hoja.getByLabel("Motivo").fill("Mantenimiento de la máquina de anestesia");
    await hoja.getByRole("button", { name: "Cerrar ese turno" }).click();
    await expect(hoja).toBeHidden();
    const cierre = s1.locator(`[data-cierre="${e.dia}"]`);
    await expect(cierre).toContainText("Cerrada");
    await expect(cierre).toContainText("Vespertino");
    await expect(cierre).toContainText("Mantenimiento de la máquina de anestesia");
    expect(
      psql(`select turno || ':' || motivo from public.sala_excepciones
             where sala_id = '${e.salas[0]}' and asignacion = 'cerrada' and anulada_en is null`),
    ).toBe("vespertino:Mantenimiento de la máquina de anestesia");
    // Quitarlo: vuelve a abrir; «Deshacer» lo cierra otra vez.
    await cierre.getByRole("button", { name: /^Quitar el cierre/ }).click();
    await expect(cierre).toHaveCount(0);
    await aviso(page).getByRole("button", { name: "Deshacer" }).click();
    await expect(cierre).toContainText("Vespertino");

    // Con una cirugía ese día no se cierra: lo dice en la hoja.
    const prog = cirugiaAjena(e, e.salas[1], e.dia);
    try {
      await sala(page, "Sala 2").getByRole("button", { name: "Cerrar un día" }).click();
      await hoja.getByLabel("Fecha").fill(e.dia);
      await hoja.getByRole("button", { name: "Cerrar ese día" }).click();
      await expect(hoja.getByRole("alert")).toContainText("muévelas o libéralas antes");
      await hoja.getByRole("button", { name: "Cancelar" }).click();
      await expect(sala(page, "Sala 2").locator("[data-cierre]")).toHaveCount(0);
    } finally {
      psql(`update public.programaciones_quirofano
               set liberada_en = now(), liberada_motivo = 'desprogramada' where id = '${prog}'`);
    }
  });

  test("un solo horario y las reglas con el tiempo de sala; la preparación va incluida", async ({
    page,
  }) => {
    const e = await sembrar();
    await entrarJefe(page, e.j);
    await abrir(page);
    // Lo aprovechable de cada turno, a la vista.
    const horario = page.locator("[data-horario-hospital]");
    await expect(horario).toContainText("5 h 30 aprovechables");
    // Primera cirugía del matutino entre semana: 08:00 → 08:30. Es el horario de «Mi servicio» y de
    // la mesa (uno solo).
    await horario
      .getByRole("combobox", { name: "Matutino: primera cirugía", exact: true })
      .selectOption("08:30");
    await page.getByRole("button", { name: "Guardar horario" }).click();
    await expect(aviso(page)).toContainText("Horario del hospital guardado");
    expect(
      psql(
        `select p from app.mesa_horario('${e.unidadId}', '${e.salas[0]}', '${e.dia}'::date, 'matutino')`,
      ),
    ).toBe("510");
    await expect(horario).toContainText("5 h aprovechables");
    // Los días y turnos de cada sala dicen sus horas.
    await expect(sala(page, "Sala 1")).toContainText("08:30–13:30");
    // Reglas: el tiempo de sala de fábrica (2 h) sube de 15 en 15.
    const reglas = page.locator("[data-reglas]");
    await expect(reglas).toContainText("2 h");
    await reglas
      .getByRole("button", { name: "Aumentar Tiempo de sala si la cirugía no lo trae" })
      .click();
    await expect
      .poll(() =>
        psql(
          `select tiempo_sala_min from public.quirofano_unidad where unidad_id = '${e.unidadId}'`,
        ),
      )
      .toBe("135");
    await expect(page.locator("[data-preparacion]")).toContainText("Incluida");
    await expect(page.getByText("Preparación de sala", { exact: true })).toHaveCount(0);
  });

  test("las direcciones de antes llevan aquí y Colegiada ya no repite horario ni salas", async ({
    page,
  }) => {
    const e = await sembrar();
    await entrarJefe(page, e.j);
    for (const vieja of [
      "/quirofano/configuracion",
      "/quirofano/configuracion/salas",
      "/quirofano/configuracion/turnos",
      "/configuracion/quirofano/turnos",
    ]) {
      await page.goto(vieja);
      await expect(page, vieja).toHaveURL(/\/configuracion\/quirofano\/salas$/);
    }
    await expect(page.getByRole("heading", { level: 1, name: "Salas y horario" })).toBeVisible();
    await page.goto("/configuracion/quirofano/mesa");
    await expect(page).toHaveURL(/\/configuracion\/quirofano\/colegiada$/);
    await expect(page.getByRole("heading", { name: "Servicios de apoyo" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Horario del hospital" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Reglas" })).toHaveCount(0);
    await page.locator("[data-ir-salas-y-horario]").click();
    await expect(page).toHaveURL(/\/configuracion\/quirofano\/salas$/);
    await expect(sala(page, "Sala 2")).toBeVisible();
  });
});

test("el moderador sin jefatura configura las salas por /colegiada/configuracion", async ({
  browser,
}) => {
  const e = await sembrar();
  const medicoId = uuid(await idDe(e.anfitrion, e.j.medicos[0]!));
  const correo = `moderador-${randomUUID().slice(0, 8)}@ejemplo.test`;
  const contrasena = `Prueba-${randomUUID().slice(0, 12)}`;
  const { data: u, error: eu } = await clienteDePruebas().auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
  });
  if (eu || !u.user) throw new Error(`cuenta del moderador: ${eu?.message}`);
  psql(`update public.personal set auth_user_id = '${uuid(u.user.id)}' where id = '${medicoId}';
        insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
        values ('${e.unidadId}', '${e.anfitrion}', '${medicoId}', '${e.anfitrion}')`);
  for (const ancho of [1280, 390]) {
    const ctx = await browser.newContext({
      viewport: { width: ancho, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const pm = await ctx.newPage();
    await pm.goto("/entrar");
    await pm.getByLabel("Correo").fill(correo);
    await pm.getByLabel("Contraseña").fill(contrasena);
    await pm.getByRole("button", { name: "Entrar" }).click();
    await expect(pm).toHaveURL(/:\d+\/colegiada$/);
    // No entra a /configuracion (aislamiento); su entrada es la de la colegiada.
    await pm.goto("/colegiada/configuracion");
    await expect(
      pm.getByRole("heading", { level: 1, name: "Configuración de la colegiada" }),
    ).toBeVisible();
    await expect(pm.getByRole("heading", { name: "Horario del hospital" })).toBeVisible();
    await expect(pm.getByRole("heading", { name: "Servicios de apoyo" })).toBeVisible();
    // Agregar o quitar salas es de la jefatura del anfitrión.
    await expect(pm.getByRole("button", { name: "Agregar sala" })).toHaveCount(0);
    await expect(sala(pm, "Sala 1").getByRole("button", { name: "Quitar la sala" })).toHaveCount(0);
    await sinDesplazamientoLateral(pm);
    expect(await colisiones(pm), `moderador ${ancho}: encimados`).toEqual([]);
    if (ancho === 1280) {
      // Lo demás sí: los chips (sala propia de GyO) y regresar a «Todos».
      await chip(pm, "Sala 2", "GyO").click();
      await expect(sala(pm, "Sala 2").locator("[data-etiqueta-sala]")).toContainText(
        "Sala propia de GyO",
      );
      await sala(pm, "Sala 2").getByRole("button", { name: "Todos" }).click();
      await expect(sala(pm, "Sala 2").locator("[data-etiqueta-sala]")).toContainText(
        "Sala de la colegiada",
      );
    }
    await ctx.close();
  }
});

// ── Sin encimados ni recortes; capturas (CAPTURAS_S5) ─────────────────────────────────────────

async function contexto(browser: Browser, ancho: number, oscuro: boolean) {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: ancho < 600 ? 844 : 900 },
    colorScheme: oscuro ? "dark" : "light",
    deviceScaleFactor: CAPTURAS ? 2 : 1,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    ...(ancho < 600 ? { isMobile: true, hasTouch: true } : {}),
  });
  return ctx.newPage();
}

test("1440 y 390, claro y oscuro: sin desplazamiento de lado, encimados ni recortes", async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const e = await sembrar();
  // Sala 1 propia de TyO que ofrece sus libres, con dos cierres; Sala 2 de tres servicios.
  psql(`update public.salas set admite = 'lista', ofrece_libres = true where id = '${e.salas[0]}';
        insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
        values ('${e.unidadId}', '${e.anfitrion}', '${e.salas[0]}', '${e.sh("TyO")}');
        update public.salas set admite = 'lista' where id = '${e.salas[1]}';
        insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
        select '${e.unidadId}', '${e.anfitrion}', '${e.salas[1]}', h.id from public.servicios_hospital h
         where h.unidad_id = '${e.unidadId}' and h.abreviatura in ('CG', 'URO', 'GyO');
        insert into public.sala_excepciones (unidad_id, servicio_id, sala_id, fecha, turno, asignacion, motivo)
        values ('${e.unidadId}', '${e.anfitrion}', '${e.salas[0]}', '${e.dia}', 'vespertino', 'cerrada',
                'Mantenimiento de la máquina de anestesia'),
               ('${e.unidadId}', '${e.anfitrion}', '${e.salas[0]}', '${e.dia}'::date + 3, null, 'cerrada', 'Fumigación');`);
  if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });
  for (const ancho of [1440, 390])
    for (const oscuro of [false, true]) {
      const tema = oscuro ? "oscuro" : "claro";
      const page = await contexto(browser, ancho, oscuro);
      await entrarJefe(page, e.j);
      await abrir(page);
      await expect(sala(page, "Sala 1").locator("[data-cierre]")).toHaveCount(2);
      await abrirSala(page, "Sala 1");
      await page.waitForTimeout(500);
      await sinDesplazamientoLateral(page);
      expect(await colisiones(page), `${ancho} ${tema}: encimados`).toEqual([]);
      expect(await recortes(page, "[data-salas-y-horario]"), `${ancho} ${tema}: recortes`).toEqual(
        [],
      );
      if (CAPTURAS) {
        await page.screenshot({
          path: `${CAPTURAS}/salas-y-horario-${ancho}-${tema}.png`,
          fullPage: true,
        });
        await page.locator("#salas").scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${CAPTURAS}/salas-${ancho}-${tema}.png` });
      }
      await sala(page, "Sala 1").getByRole("button", { name: "Cerrar un día" }).click();
      await expect(page.getByRole("dialog", { name: "Cerrar por fecha" })).toBeVisible();
      await page.waitForTimeout(600);
      expect(await colisiones(page), `${ancho} ${tema}: hoja cerrar`).toEqual([]);
      if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/hoja-cerrar-${ancho}-${tema}.png` });
      await page.keyboard.press("Escape");
      await page.goto("/configuracion/quirofano/colegiada");
      await expect(page.getByRole("heading", { name: "Servicios de apoyo" })).toBeVisible();
      await page.waitForTimeout(400);
      await sinDesplazamientoLateral(page);
      expect(await colisiones(page), `${ancho} ${tema}: colegiada`).toEqual([]);
      if (CAPTURAS)
        await page.screenshot({
          path: `${CAPTURAS}/colegiada-${ancho}-${tema}.png`,
          fullPage: true,
        });
      await page.context().close();
    }
});
