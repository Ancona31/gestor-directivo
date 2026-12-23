import { randomBytes, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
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
 * Mesa de la colegiada · P4: después del cierre lo que un jefe mueve o libera queda «por
 * autorizar» (el lugar de antes, bloqueado), el moderador lo ve en sus avisos y en la bandeja,
 * autoriza o no (con motivo de un toque) y quien lo pidió recibe la respuesta; el cierre de la junta
 * (paso 5) congela el acta; la programación oficial registra cada impresión («sin cambios» es la
 * misma); el acta y la oficial solo las imprime un moderador (403 a los demás). Sin encimados ni
 * desplazamiento lateral a 1440 y 390, claro y oscuro. Datos ficticios (pacientes con iniciales).
 *
 * El jefe de Urología (médico de la colegiada con nombre y PIN) actúa por la base con su sesión
 * (como en las pruebas SQL): lo que se mira aquí es la pantalla del moderador, la mesa
 * (/quirofano/colegiada): paso 5 del orden del día, avisos bajo la barra, la bandeja del panel
 * derecho y, con la junta cerrada, el acta y la oficial arriba de las colas.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(300_000);

const CAPTURAS = process.env.MESA_P4_CAPTURAS;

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
  jefeAuth: string;
  uro: string;
  q1: string;
  q2: string;
}

/**
 * Quirófano estrenado, una sala con los tres turnos, el ciclo de la semana siguiente en la carga,
 * el jefe de Urología con dos cirugías apartadas (y una que queda fuera) y la junta empezada.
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
  const anotar = (paciente: string, min: number) =>
    id(
      como(
        uro,
        `select (app.fn_anotar_pendiente(jsonb_build_object('paciente', '${paciente}', 'nss', '9800001175',
           'agregado', '1F1980OR', 'diagnostico_cie10', 'N20.0', 'diagnostico', 'Litiasis renal ficticia',
           'procedimiento_cie9', '55.04', 'procedimiento', 'Nefrolitotomía ficticia', 'cirujano', 'Dr. Prueba Ficticio',
           'duracion_min', ${min})) ->> 'id')`,
      ),
    );
  const sala = id(
    psql(`select id from public.salas where unidad_id = '${u}' and quitada_en is null`),
  );
  const apartar = (p: string, espacio: number) => {
    como(
      uro,
      `select app.fn_mesa_requisitos('pendiente', '${p}', '{"vpo": true, "vpa": true, "labs": true}')`,
    );
    return id(
      como(
        uro,
        `select app.fn_mesa_apartar('pendiente', '${p}', '${sala}', '${lunes}'::date, 'matutino', ${espacio}::smallint) ->> 'programacion_id'`,
      ),
    );
  };
  const q1 = apartar(anotar("Paciente Prueba Uno", 60), 1);
  const q2 = apartar(anotar("Paciente Prueba Dos", 120), 2);
  anotar("Paciente Prueba Tres", 90);
  // Empieza la junta; el jefe de Urología llega a la mesa (presente «En la app»).
  psql(`update public.colegiada_ciclos set junta_en = now() - interval '1 minute'
         where unidad_id = '${u}' and cerrada_en is null`);
  como(
    uro,
    `select app.fn_mesa_llegue((select id from public.colegiada_ciclos where unidad_id = '${u}' and cerrada_en is null))`,
  );
  return { u, lunes, jefeAuth, uro, q1, q2 };
}

async function sinEncimados(page: Page, nombre: string) {
  for (const esquema of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: esquema });
    expect(await colisiones(page), `${nombre} · ${esquema}`).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `${nombre} · ${esquema}: sin desplazamiento lateral`,
    ).toBe(true);
    if (CAPTURAS) {
      // Con una hoja abierta, la ventana (la hoja va fija); sin hoja, la página entera.
      const hoja = await page.locator("dialog[open]").count();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${CAPTURAS}/${nombre}-${esquema}.png`, fullPage: hoja === 0 });
    }
  }
  await page.emulateMedia({ colorScheme: "light" });
}

test.describe("escritorio 1440", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("cierre con acta, extemporáneo por autorizar, avisos, oficial y permisos de impresión", async ({
    page,
    browser,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    const e = await escena(page, j);
    const pantalla = `/quirofano/colegiada?semana=${e.lunes}`;

    // ── Paso 5: resumen y cierre ──
    await page.goto(pantalla);
    await page.locator('.mesa-pasos button[aria-label^="Paso 5:"]').click();
    const paso = page.locator("[data-paso-cierre]");
    await expect(paso.getByRole("heading", { name: "Cierre y acta" })).toBeVisible();
    const resumen = paso.locator("[data-resumen-cierre]");
    await expect(resumen).toContainText("2Con espacio");
    await expect(resumen).toContainText("1Quedan fuera");
    await sinEncimados(page, "1440-cierre");
    await paso.getByRole("button", { name: "Ver acta y cerrar" }).click();
    const hojaActa = page.getByRole("dialog", { name: "Cerrar la junta" });
    await expect(hojaActa.locator("[data-vista-acta]")).toContainText("(en la app)");
    await expect(hojaActa.locator("[data-vista-acta]")).toContainText("Nefrolitotomía ficticia");
    await expect(hojaActa.locator("[data-vista-acta]")).not.toContainText("Paciente Prueba Uno");
    await sinEncimados(page, "1440-acta-antes");
    await hojaActa.getByRole("button", { name: "Cerrar y generar el acta" }).click();
    const actaLista = page.getByRole("dialog", { name: "Acta de la junta" });
    await expect(actaLista.getByRole("button", { name: "Imprimir acta" })).toBeVisible();
    expect(
      psql(
        `select count(*) from public.colegiada_actas where unidad_id = '${e.u}' and contenido ? 'mesa'`,
      ),
    ).toBe("1");
    await sinEncimados(page, "1440-acta-cerrada");
    await actaLista.getByText("Cerrar", { exact: true }).click();
    await expect(paso.getByRole("heading", { name: "Junta cerrada" })).toBeVisible();

    // El PDF del acta, con la sesión del moderador.
    const actaId = id(
      psql(`select id from public.colegiada_actas where unidad_id = '${e.u}' and tipo = 'acta'`),
    );
    const pdfActa = await page.request.get(`/api/quirofano/pdf?tipo=acta&acta=${actaId}`);
    expect(pdfActa.status()).toBe(200);
    expect(pdfActa.headers()["content-type"]).toBe("application/pdf");
    if (CAPTURAS) writeFileSync(`${CAPTURAS}/acta-app.pdf`, await pdfActa.body());

    // ── Extemporáneo: el jefe de Urología mueve una y pide liberar otra ──
    const otroDia = psql(`select '${e.lunes}'::date + 1`);
    const sala = id(
      psql(`select id from public.salas where unidad_id = '${e.u}' and quitada_en is null`),
    );
    como(
      e.uro,
      `select app.fn_mesa_mover('${e.q1}', null, '${sala}', '${otroDia}'::date, 'matutino', 1::smallint)`,
    );
    como(e.uro, `select app.fn_mesa_liberar('${e.q2}')`);
    expect(
      psql(
        `select count(*) from public.mesa_bloqueos where unidad_id = '${e.u}' and liberado_en is null`,
      ),
    ).toBe("1");

    await page.goto(pantalla);
    const avisos = page.locator("[data-avisos-mesa]");
    await page.getByRole("button", { name: "Abrir pendientes" }).click();
    await expect(avisos).toContainText("URO pide mover una cirugía después del cierre");
    await expect(avisos).toContainText("URO pide liberar un lugar después del cierre");
    const bandeja = page.locator("[data-bandeja-por-autorizar]");
    const mover = bandeja.locator("[data-solicitud='mover']");
    const liberar = bandeja.locator("[data-solicitud='liberar']");
    await expect(mover).toContainText("Mover");
    await expect(mover).toContainText("Sala 1");
    await expect(mover).toContainText("Lo pidió Dra. Urología Prueba");
    await expect(liberar).toContainText("Liberar");
    await expect(mover).not.toContainText("Paciente Prueba");
    await sinEncimados(page, "1440-bandeja");

    // Autorizar el movimiento: el bloqueo se libera y queda confirmado en el nuevo lugar.
    await mover.getByRole("button", { name: "Autorizar", exact: true }).click();
    await expect(bandeja.locator("[data-solicitud='mover']")).toHaveCount(0);
    expect(
      psql(
        `select autorizacion || ' ' || fecha from public.programaciones_quirofano where id = '${e.q1}'`,
      ),
    ).toBe(`autorizada ${otroDia}`);
    expect(
      psql(
        `select count(*) from public.mesa_bloqueos where unidad_id = '${e.u}' and liberado_en is null`,
      ),
    ).toBe("0");
    // No autorizar la liberación, con motivo de un toque: sigue en su lugar.
    await liberar.getByRole("button", { name: "No autorizar" }).click();
    await liberar.getByRole("button", { name: "Falta material" }).click();
    await expect(bandeja).toContainText("Nada por autorizar.");
    expect(
      psql(`select liberada_en is null from public.programaciones_quirofano where id = '${e.q2}'`),
    ).toBe("t");
    // Quien lo pidió recibe las dos respuestas dentro de la app.
    const respuestas = como(e.uro, `select jsonb_array_length(app.mesa_avisos())`);
    expect(respuestas).toBe("2");
    await page.reload();
    await expect(page.locator("[data-avisos-mesa]")).toHaveCount(0);
    // Con la junta cerrada, el acta y la oficial van arriba del panel (plegado a 1440: se abre).
    await page.locator("[data-mesa-abrir-cola]").click();
    await expect(page.locator("[data-paso='cerrada'] [data-paso-cierre]")).toBeVisible();

    // ── Programación oficial ──
    const tarjeta = page.locator("[data-tarjeta-oficial]");
    await expect(tarjeta).toContainText("Sin imprimir");
    await tarjeta.click();
    const hojaOficial = page.getByRole("dialog", { name: "Programación oficial" });
    await expect(hojaOficial.locator("[data-fila-oficial]")).toHaveCount(2);
    await expect(hojaOficial).toContainText("55.04");
    await expect(hojaOficial).toContainText("Nefrolitotomía ficticia");
    await sinEncimados(page, "1440-oficial");
    const pdf1 = await page.request.get(
      `/api/quirofano/pdf?tipo=programacion_oficial&semana=${e.lunes}`,
    );
    expect(pdf1.status()).toBe(200);
    if (CAPTURAS) writeFileSync(`${CAPTURAS}/oficial-app.pdf`, await pdf1.body());
    const pdf2 = await page.request.get(
      `/api/quirofano/pdf?tipo=programacion_oficial&semana=${e.lunes}`,
    );
    expect(pdf2.status()).toBe(200);
    expect(psql(`select count(*) from public.mesa_impresiones where unidad_id = '${e.u}'`)).toBe(
      "1",
    );
    await hojaOficial.getByText("Cerrar", { exact: true }).click();
    await page.reload();
    await expect(page.locator("[data-tarjeta-oficial]")).toContainText(
      "sin cambios desde entonces",
    );

    // ── Quien no modera no imprime ni el acta ni la oficial (lo dice el servidor) ──
    const otro = await jefeDeOtroServicio(e.u);
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
    const p2 = await ctx.newPage();
    await p2.goto("/entrar");
    await p2.getByLabel("Correo").fill(otro.correo);
    await p2.getByLabel("Contraseña").fill(otro.contrasena);
    await p2.getByRole("button", { name: "Entrar" }).click();
    await expect(p2).toHaveURL(/\/jefatura$/);
    expect((await p2.request.get(`/api/quirofano/pdf?tipo=acta&acta=${actaId}`)).status()).toBe(
      403,
    );
    expect(
      (
        await p2.request.get(`/api/quirofano/pdf?tipo=programacion_oficial&semana=${e.lunes}`)
      ).status(),
    ).toBe(403);
    expect(psql(`select count(*) from public.mesa_impresiones where unidad_id = '${e.u}'`)).toBe(
      "1",
    );
    await ctx.close();
  });
});

test.describe("teléfono 390", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("bandeja y oficial sin encimados ni desplazamiento lateral", async ({ page }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    const e = await escena(page, j);
    // Cierra la base (como el moderador) y el jefe de Urología pide mover y liberar.
    como(
      e.jefeAuth,
      `select app.fn_cerrar_colegiada((select id from public.colegiada_ciclos where unidad_id = '${e.u}' and cerrada_en is null))`,
    );
    const sala = id(
      psql(`select id from public.salas where unidad_id = '${e.u}' and quitada_en is null`),
    );
    como(
      e.uro,
      `select app.fn_mesa_mover('${e.q1}', null, '${sala}', '${e.lunes}'::date + 2, 'vespertino', 1::smallint)`,
    );
    como(e.uro, `select app.fn_mesa_liberar('${e.q2}')`);
    // En el teléfono, el moderador sin jefatura usa la misma mesa (/colegiada/tablero) con la
    // bandeja en «Autorizar», la oficial en «Más opciones» y el acta en el momento de la junta.
    await page.goto(`/colegiada/tablero?semana=${e.lunes}`);
    await page.locator("[data-abrir-pendientes]").click();
    await expect(page.locator("[data-bandeja-por-autorizar] [data-solicitud]")).toHaveCount(2);
    await sinEncimados(page, "390-bandeja");
    const cerrarHoja = (nombre: string) =>
      page
        .getByRole("dialog", { name: nombre })
        .getByRole("button", { name: "Cerrar", exact: true })
        .first()
        .click();
    await cerrarHoja("Por autorizar");
    await page.locator("[data-mas]").click();
    await page.locator("[data-tarjeta-oficial]").click();
    const hojaOficial = page.getByRole("dialog", { name: "Programación oficial" });
    // El movimiento por autorizar sale en su lugar anterior; el «liberar» por autorizar sigue.
    await expect(hojaOficial.locator("[data-fila-oficial]")).toHaveCount(2);
    await sinEncimados(page, "390-oficial");
    await hojaOficial.getByText("Cerrar", { exact: true }).click();
    await cerrarHoja("Más opciones");
    await page.locator("[data-momento]").click();
    await page.locator("[data-ver-acta]").click();
    await expect(page.getByRole("dialog", { name: "Acta de la junta" })).toBeVisible();
    await sinEncimados(page, "390-acta");
  });
});

/** Jefe con cuenta de otro servicio de Argus de la misma unidad (no modera). */
async function jefeDeOtroServicio(u: string) {
  const correo = `cg-${randomBytes(4).toString("hex")}@ejemplo.test`;
  const contrasena = `Prueba-${randomBytes(6).toString("hex")}`;
  const { data, error } = await clienteDePruebas().auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`cuenta: ${error?.message}`);
  const servicio = randomUUID();
  psql(`insert into public.servicios (id, unidad_id, nombre, clave) values ('${servicio}', '${id(u)}', 'Cirugía general E2E', 'cirugia-general');
        insert into public.configuracion_servicio (servicio_id, unidad_id, banderas) values ('${servicio}', '${u}', '{}');
        insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
        values ('${u}', '${servicio}', 'jefe', 'Jefa Cirugía E2E', '${id(data.user.id)}')`);
  return { correo, contrasena };
}
