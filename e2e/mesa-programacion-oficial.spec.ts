import { writeFileSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { textoDePdf } from "./apoyo/impresion";
import { conRelojDeLaOficial } from "./apoyo/reloj-oficial";
import {
  clienteDePruebas,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Programación oficial (1244–1247; maqueta aprobada por Ángel el 22-dic): antes de las 14:00 solo
 * borrador; a las 14:00 el aviso en la mesa; lo que falta se señala y se completa; el anestesiólogo
 * por turno; «Liberar» de un toque, sin abrir el papel ni compartir; la versión 2 con lo cambiado marcado y la 1 idéntica;
 * y el viernes con lunes festivo, cuatro días juntos. Sin encimados ni desplazamiento lateral a 390,
 * plegable y 1366, claro y oscuro. Datos ficticios.
 *
 * El reloj: la base pregunta la hora solo por `app.oficial_ahora(unidad)`; aquí se sustituye en la
 * base LOCAL por una que lee la hora puesta para la unidad de la prueba (las demás, la real).
 *
 * CAPTURAS_OFICIAL=<carpeta> guarda pantallas y PDF.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
const CAPTURAS = process.env.CAPTURAS_OFICIAL;

test.beforeAll(() => conRelojDeLaOficial());
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const UUID = /^[0-9a-f-]{36}$/;
const id = (v: string) => {
  if (!UUID.test(v)) throw new Error(`id: ${v}`);
  return v;
};

/** SQL con la sesión de alguien (PIN: sesión de dispositivo; cuenta: su usuario). Última línea. */
function como(sub: string, sql: string): string {
  const salida = psql(`begin;
    set local role authenticated;
    select set_config('request.jwt.claim.sub', '${id(sub)}', true),
           set_config('request.jwt.claims', '{"sub": "${sub}", "session_id": "${randomUUID()}"}', true);
    ${sql};
    commit;`);
  return salida.split("\n").filter(Boolean).at(-1) ?? "";
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

interface Escena {
  u: string;
  lunes: string;
  zona: string;
  q1: string;
  q2: string;
}
const dia = (e: Escena, n: number) => psql(`select '${e.lunes}'::date + ${n}`);
/** Son las `hora` del día n (lunes = 0) en la unidad. */
const son = (e: Escena, n: number, hora: string) =>
  psql(`insert into pruebas.reloj values ('${e.u}', (('${e.lunes}'::date + ${n}) + time '${hora}') at time zone '${e.zona}')
        on conflict (unidad) do update set ahora = excluded.ahora`);

/**
 * Quirófano estrenado, una sala, y dos cirugías de Urología ya confirmadas el martes de la semana
 * siguiente y una el sábado. Sin festivos de fábrica en esas semanas (corre cualquier día del año).
 */
async function escena(page: Page, j: Jefatura): Promise<Escena> {
  await page.goto("/quirofano/configuracion");
  await expect(page).toHaveURL(/\/servicios\?primera=1$/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page).toHaveURL(/\/servicios$/);
  const u = id(psql(`select unidad_id from public.servicios where id = '${id(j.servicioId)}'`));
  const jefeAuth = id(
    psql(
      `select auth_user_id from public.personal where servicio_id = '${j.servicioId}' and tipo = 'jefe'`,
    ),
  );
  // Ningún ciclo de la tarea: el de la prueba se arma a mano (la junta, fuera de hoy).
  psql(`select pg_advisory_xact_lock(hashtextextended('colegiada_ciclos:${u}', 0));
        update public.colegiada_juntas
           set dia_semana = (extract(isodow from app.hoy_de_la_unidad('${u}'))::int % 5) + 1,
               apertura = 'dia', apertura_hora = '08:00',
               apertura_dia = (extract(isodow from app.hoy_de_la_unidad('${u}'))::int % 5) + 1
         where unidad_id = '${u}' and quitada_en is null;
        delete from public.colegiada_ciclos where unidad_id = '${u}' and abierta_por is null and cerrada_en is null`);
  const lunes = psql(`select app.lunes_de(app.hoy_de_la_unidad('${u}')) + 7`);
  como(
    jefeAuth,
    `select app.fn_guardar_sala(null, '{"nombre": "Sala 1", "turnos": ["matutino", "vespertino", "nocturno"]}', null)`,
  );
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${u}', j.servicio_id, j.id, '${lunes}'::date, daterange('${lunes}'::date, '${lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '2 hours', now() + interval '4 hours'
          from public.colegiada_juntas j where j.unidad_id = '${u}' and j.quitada_en is null`);
  // El jefe de Urología: médico de la colegiada con su sesión de dispositivo (nombre y PIN).
  const uro = randomUUID();
  const persona = id(
    psql(`with p as (insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
                     select unidad_id, id, 'colegiada_medico', 'Dra. Urología Prueba ${randomBytes(2).toString("hex")}'
                       from public.servicios where id = '${j.servicioId}' returning id, unidad_id, servicio_id, tipo)
          insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
          select id, unidad_id, servicio_id, tipo, 'Urología' from p returning personal_id`),
  );
  psql(`insert into auth.users (id, is_anonymous) values ('${uro}', true);
        insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo,
                                                 compartida, origen, recordado)
        values ('${uro}', '${j.servicioId}', '${u}', 'colegiada', '${persona}', true, false, 'pin', true)`);
  const anotar = (paciente: string, min: number, procedencia: string) =>
    id(
      como(
        uro,
        `select (app.fn_anotar_pendiente(jsonb_build_object('paciente', '${paciente}', 'nss', '9800001175',
           'agregado', '1F1980OR', 'diagnostico_cie10', 'N20.0', 'diagnostico', 'Litiasis renal ficticia',
           'procedimiento_cie9', '55.04', 'procedimiento', 'Nefrolitotomía ficticia', 'cirujano', 'Dr. Prueba Ficticio',
           'duracion_min', ${min}, 'procedencia', '${procedencia}')) ->> 'id')`,
      ),
    );
  const sala = id(
    psql(`select id from public.salas where unidad_id = '${u}' and quitada_en is null`),
  );
  const apartar = (p: string, n: number, espacio: number) => {
    como(
      uro,
      `select app.fn_mesa_requisitos('pendiente', '${p}', '{"vpo": true, "vpa": true, "labs": true}')`,
    );
    return id(
      como(
        uro,
        `select app.fn_mesa_apartar('pendiente', '${p}', '${sala}', '${lunes}'::date + ${n}, 'matutino', ${espacio}::smallint) ->> 'programacion_id'`,
      ),
    );
  };
  const q1 = apartar(anotar("Guadalupe Concepción Prueba de la Fuente", 60, "Cama 218"), 1, 1);
  const q2 = apartar(anotar("Paciente Prueba Dos", 120, ""), 1, 2);
  apartar(anotar("Paciente Prueba Sábado", 90, "Externo"), 5, 1);
  psql(`update public.programaciones_quirofano set estado = 'programada' where unidad_id = '${u}';
        insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
          select '${u}', '${id(j.servicioId)}', f.fecha, f.nombre, 'quitado'
            from app.festivos_de_unidad('${u}', '${lunes}'::date - 7, '${lunes}'::date + 14) f`);
  return { u, lunes, zona: psql(`select app.zona_horaria_unidad('${u}')`), q1, q2 };
}

const ANCHOS = [
  ["390", 390, 844],
  ["plegable", 720, 860],
  ["1366", 1366, 768],
] as const;

/** Sin encimados ni desplazamiento lateral, en los tres tamaños, claro y oscuro (y su captura). */
async function sinEncimados(page: Page, nombre: string) {
  const antes = page.viewportSize()!;
  for (const [donde, width, height] of ANCHOS) {
    await page.setViewportSize({ width, height });
    for (const esquema of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: esquema });
      await page.waitForTimeout(350);
      if (CAPTURAS) {
        const hoja = await page.locator("dialog[open]").count();
        await page.screenshot({
          path: `${CAPTURAS}/${nombre}-${donde}-${esquema}.png`,
          fullPage: hoja === 0,
        });
      }
      expect(await colisiones(page), `${nombre} · ${donde} · ${esquema}`).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        `${nombre} · ${donde} · ${esquema}: sin desplazamiento lateral`,
      ).toBe(true);
    }
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize(antes);
}

async function pdfDe(page: Page, consulta: string, nombre?: string) {
  const r = await page.request.get(`/api/quirofano/pdf?tipo=programacion_oficial&${consulta}`);
  expect(r.status()).toBe(200);
  expect(r.headers()["cache-control"]).toContain("no-store");
  const pdf = Buffer.from(await r.body());
  if (CAPTURAS && nombre) writeFileSync(`${CAPTURAS}/${nombre}.pdf`, pdf);
  return textoDePdf(pdf);
}
const versiones = (e: Escena) =>
  psql(`select coalesce(string_agg(fecha - '${e.lunes}'::date || ':' || version, ' ' order by fecha, version), '')
          from public.mesa_liberaciones where unidad_id = '${e.u}'`);
const cerrarHoja = async (page: Page) => {
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
};

/** Publicar solo publica: ni el papel ni la hoja para compartir se abren. */
const soloPublico = async (page: Page, dice: string) => {
  await expect(page.getByText(dice, { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("dialog[open]")).toHaveCount(0);
};

test.describe("programación oficial (1366)", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("borrador → aviso de las 14:00 → liberar → cambio → versión 2", async ({ page }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    const e = await escena(page, j);
    const martes = dia(e, 1);
    const po = page.locator("[data-programacion-oficial]");

    // 13:00: solo borrador, con lo que falta señalado.
    son(e, 0, "13:00");
    await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
    await expect(page.locator("[data-boton-oficial]").first()).toBeVisible();
    await expect(page.locator("[data-franja-oficial]")).toHaveAttribute(
      "data-franja-oficial",
      "espera",
    );
    await page.locator("[data-boton-oficial]").first().click();
    await expect(po).toHaveAttribute("data-programacion-oficial", martes);
    await expect(po).toContainText("Se libera hoy a las 14:00");
    await expect(po.locator("[data-liberar]")).toHaveCount(0);
    await expect(po.locator("[data-imprimir='borrador']").first()).toBeVisible();
    await expect(po.locator("[data-falta='cama']")).toHaveText("1 sin cama");
    await expect(po.locator("[data-hojas-oficial]")).toBeVisible({ timeout: 30_000 });
    await sinEncimados(page, "1-borrador");
    expect(await pdfDe(page, `dias=${martes}`, "borrador")).toContain("BORRADOR");
    const temprano = psql(`select app.oficial_ahora('${e.u}') < now() + interval '60 days'`);
    expect(temprano).toBe("t");

    // 14:00: el aviso en la mesa lleva a la pantalla.
    son(e, 0, "14:00");
    await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
    const franja = page.locator("[data-franja-oficial='lista']");
    await expect(franja).toContainText("Falta liberar la de mañana");
    await expect(franja).toContainText("1 sin cama");
    await sinEncimados(page, "2-aviso");
    await franja.getByRole("button").click();
    await page.locator("[data-hoja-liberar] [data-ver-oficial]").click();
    await expect(po.locator("[data-liberar]:visible")).toBeVisible();

    // Lo que falta se completa ahí mismo; el anestesiólogo, para todo el turno, con nombre escrito.
    await po.locator("[data-falta='cama']").click();
    const ficha = page.locator("[data-ficha-oficial]");
    await expect(ficha).toContainText("Nefrolitotomía ficticia");
    await sinEncimados(page, "3-ficha");
    await ficha.getByRole("button", { name: "Externo" }).click();
    await expect(ficha.locator("[data-poner-procedencia]")).toHaveCount(0);
    await expect(ficha).toContainText("Externo");
    await cerrarHoja(page);
    await expect(po).toContainText("Completa");
    await po.locator("[data-anestesiologo-turno]").first().click();
    await page.getByLabel("Buscar o escribir un nombre").fill("Dra. Paula Ficticia Mora");
    await sinEncimados(page, "4-anestesiologo");
    await page.locator("[data-poner-nuevo]").click();
    await expect(po.locator("[data-anestesiologo-turno]").first()).toContainText(
      "Dra. Paula Ficticia Mora",
    );

    // Un toque: liberada y guardada. El papel, con su botón.
    await po.locator("[data-liberar]:visible").click();
    await soloPublico(page, "Programación liberada");
    await po.locator("[data-imprimir='liberada']:visible").click();
    const papel = page.locator("[data-papel-oficial]");
    await expect(papel).toHaveAttribute("data-papel-oficial", martes);
    await expect(papel.locator("[data-hojas-previa]")).toBeVisible({ timeout: 30_000 });
    expect(versiones(e)).toBe("1:1");
    await cerrarHoja(page);
    await expect(po.locator("[data-version-oficial='1']")).toBeVisible();
    await expect(po.locator("[data-imprimir='liberada']:visible")).toBeVisible();
    await sinEncimados(page, "5-liberada");
    const v1 = await pdfDe(page, `dias=${martes}&version=1`, "version-1");
    for (const x of [
      "Versión 1",
      "Cama 218",
      "Externo",
      "Dra. Paula Ficticia",
      "55.04",
      "Hoja 1 de 1",
    ])
      expect(v1).toContain(x);

    // Cambia la cama: no es un cambio ni pide versión, y sale en la siguiente impresión.
    psql(`update public.colegiada_pendientes set procedencia = 'Cama 305' where programacion_id = '${e.q1}';
          update public.cirugias_otros_servicios o set procedencia = 'Cama 305'
            from public.programaciones_quirofano p where p.id = '${e.q1}' and o.id = p.cirugia_otro_id`);
    await page.reload();
    await expect(po).toContainText("Cama 305");
    await expect(po.locator("[data-ver-cambios]")).toHaveCount(0);
    await expect(po.locator("[data-imprimir='liberada']:visible")).toBeVisible();
    const v1ConCama = await pdfDe(page, `dias=${martes}&version=1`);
    expect(v1ConCama).toContain("Cama 305");

    // Cambian el cirujano y el diagnóstico: se detecta contra la copia, y la 1 no se altera.
    psql(`update public.cirugias_otros_servicios o
             set cirujano_nombre = 'Dra. Nueva Ficticia', diagnostico_texto = 'Litiasis coraliforme ficticia'
            from public.programaciones_quirofano p where p.id = '${e.q1}' and o.id = p.cirugia_otro_id`);
    son(e, 0, "17:30");
    await page.reload();
    await expect(po.locator("[data-ver-cambios]")).toHaveText("Versión 1 · 1 cambio sin publicar");
    await sinEncimados(page, "6-con-cambio");
    // Los tres, cada uno por su lado; y antes de publicar se ve qué cambió.
    await expect(po.locator("[data-imprimir='liberada']:visible")).toBeVisible();
    await expect(po.locator("[data-abrir-compartir]:visible")).toBeVisible();
    await po.locator("[data-sacar-version]:visible").click();
    await expect(page.locator("[data-lista-cambios]")).toContainText(
      "Antes: cirujano Dr. Prueba Ficticio; diagnóstico Litiasis renal ficticia",
    );
    await sinEncimados(page, "7-cambios");
    await page.getByRole("dialog").getByRole("button", { name: "Publicar versión 2" }).click();
    await soloPublico(page, "Versión 2 publicada");
    expect(versiones(e)).toBe("1:1 1:2");
    const v2 = await pdfDe(page, `dias=${martes}`, "version-2");
    for (const x of ["Versión 2", "CAMBIÓ", "Dra. Nueva Ficticia", "1 cambio contra la versión 1"])
      expect(v2).toContain(x);
    expect(await pdfDe(page, `dias=${martes}&version=1`)).toBe(v1ConCama);
    await po.locator("[data-version-oficial='2']").click();
    await expect(page.getByRole("dialog")).toContainText("Versión 1");
    await sinEncimados(page, "8-versiones");
    await cerrarHoja(page);
  });
});

test.describe("viernes con lunes festivo (390)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("sábado a martes, de un toque; la semana dice qué es borrador", async ({ page }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    const e = await escena(page, j);
    psql(`insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
          values ('${e.u}', '${j.servicioId}', '${dia(e, 7)}', 'Festivo de prueba', 'agregado')
          on conflict (unidad_id, fecha) where anulado_en is null
          do update set cambio = 'agregado', nombre = 'Festivo de prueba'`);
    son(e, 4, "14:02");
    await page.goto("/quirofano/colegiada/oficial");
    const po = page.locator("[data-programacion-oficial]");
    await expect(po).toHaveAttribute("data-programacion-oficial", dia(e, 5));
    await expect(po.locator("[data-jornada]")).toContainText("se libera junta");
    await expect(po.locator("[data-jornada]")).toContainText("es festivo");
    await expect(po.locator("[data-paquete]")).toHaveCount(4);
    await sinEncimados(page, "9-viernes-festivo");
    await po.locator("[data-liberar]:visible").click();
    await soloPublico(page, "Programación liberada");
    expect(versiones(e)).toBe("5:1 6:1 7:1 8:1");
    const t = await pdfDe(page, `dias=${[5, 6, 7, 8].map((n) => dia(e, n)).join(",")}`, "jornada");
    for (const x of ["Jornada acumulada", "Día festivo", "Sin cirugías programadas", "Hoja 4 de 4"])
      expect(t).toContain(x);
    await po.locator("[data-abrir-compartir]:visible").click();
    // Los cuatro días en la misma dirección de siempre; quien la abre los elige, cada uno con su versión.
    const hoja = page.getByRole("dialog", { name: "Compartir la programación" });
    await expect(hoja).toBeVisible();
    await expect(hoja).toContainText("Cada día deja de verse cuando termina");
    const publica = await page.context().newPage();
    await publica.goto(
      new URL((await page.locator("[data-ver-publica]").getAttribute("href"))!).pathname,
    );
    await expect(publica.locator("[data-fecha]")).toHaveCount(4);
    for (const n of [5, 6, 7, 8]) {
      await publica.locator(`[data-fecha='${dia(e, n)}']`).click();
      await expect(publica.locator(`[data-dia-publico='${dia(e, n)}']`)).toContainText("Versión 1");
    }
    await sinEncimados(publica, "12-enlace-jornada");
    await publica.close();
    await cerrarHoja(page);

    // Imprimir: jornada o semana; lo que no se liberó avisa que sale como borrador.
    await po.locator("[data-imprimir='liberada']:visible").click();
    await page.locator("[data-alcance='semana']").click();
    await expect(page.locator("[data-salen-borrador]")).toContainText("Salen como borrador");
    await expect(page.locator("[data-papel-oficial] [data-hojas-previa='7']")).toBeVisible({
      timeout: 30_000,
    });
    await sinEncimados(page, "10-imprimir-semana");
  });
});

test("el moderador sin jefatura llega desde su mesa, libera y vuelve a ella", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  await entrarJefe(page, j);
  const e = await escena(page, j);
  son(e, 0, "14:05");
  // Médico de base con cuenta, nombrado moderador (no es jefe).
  const correo = `moderador-${randomUUID().slice(0, 8)}@ejemplo.test`;
  const contrasena = `Prueba-${randomUUID().slice(0, 12)}`;
  const { data, error } = await clienteDePruebas().auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`cuenta del moderador: ${error?.message}`);
  const medico = id(
    psql(`select id from public.personal
           where servicio_id = '${id(j.servicioId)}' and nombre_completo = '${j.medicos[0]}'`),
  );
  psql(`update public.personal set auth_user_id = '${id(data.user.id)}' where id = '${medico}';
        insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
        values ('${e.u}', '${j.servicioId}', '${medico}', '${j.servicioId}')`);
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const pm = await ctx.newPage();
  await pm.goto("/entrar");
  await pm.getByLabel("Correo").fill(correo);
  await pm.getByLabel("Contraseña").fill(contrasena);
  await pm.getByRole("button", { name: "Entrar" }).click();
  await expect(pm).toHaveURL(/\/colegiada$/);
  // Desde la franja de su mesa…
  await pm.goto(`/colegiada/tablero?semana=${e.lunes}`);
  await pm.locator("[data-franja-oficial='lista']").getByRole("button").click();
  await pm.locator("[data-hoja-liberar] [data-ver-oficial]").click();
  await expect(pm).toHaveURL(/\/colegiada\/tablero\/oficial\?dia=/);
  const po = pm.locator("[data-programacion-oficial]");
  await expect(po).toHaveAttribute("data-programacion-oficial", dia(e, 1));
  await sinEncimados(pm, "11-sin-jefatura");
  await po.locator("[data-liberar]:visible").click();
  await soloPublico(pm, "Programación liberada");
  expect(versiones(e)).toBe("1:1");
  // …y directo por su dirección; «Mesa» vuelve a la suya.
  await pm.goto("/colegiada/tablero/oficial");
  await expect(po.locator("[data-version-oficial='1']")).toBeVisible();
  await po.getByRole("link", { name: "Mesa" }).click();
  await expect(pm).toHaveURL(/\/colegiada\/tablero$/);
  await ctx.close();
});
