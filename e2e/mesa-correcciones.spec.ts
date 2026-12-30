import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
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
import { quitarSesion } from "./apoyo/sesion";

/**
 * Correcciones de Ángel a la mesa de la colegiada (19-dic), contra el Supabase local con datos
 * ficticios (cada prueba siembra su hospital; todo es de la semana que viene):
 *  2. Turno completo: el «+» de un turno vacío lista la cola con el interruptor prendido; la opción
 *     está también junto al tiempo de sala (detalle de la cola y aviso al tomarla) y en la ficha de
 *     una ya colocada (convertir y regresar a un espacio).
 *  3. El engrane de la mesa lleva a Configuración › Quirófano › Colegiada (y de ahí, un renglón a
 *     › Salas y horario, S5).
 *  4. Una sola regla: los chips de la sala. Una sala fija de Ortopedia con «Todos» la usa cualquiera;
 *     al cambiar los chips cambia de inmediato quién aparta.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(300_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.MESA_CAPTURAS ?? "";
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
  /** Sala 1 fija de Ortopedia; Sala 2, Sala 3 y la de nombre largo, colegiadas. */
  salas: string[];
  sh: (abreviatura: string) => string;
  jefePersonal: string;
  /** Siglas del servicio del jefe (el anfitrión; Sala 1 es fija suya). */
  abOrt: string;
}

async function clienteJefe(j: Jefatura) {
  const cliente = clienteAnonimo();
  const { error } = await cliente.auth.signInWithPassword({
    email: j.correo,
    password: j.contrasena,
  });
  if (error) throw new Error(`entrar como jefe: ${error.message}`);
  return cliente;
}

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
  const ort = uuid(
    psql(`select id from public.servicios_hospital where unidad_id = '${unidadId}'
           and servicio_argus_id = '${anfitrion}'`),
  );
  const jefe = await clienteJefe(j);
  const salas: string[] = [];
  for (const [nombre, extra] of [
    ["Sala 1", { fija: ort, turnos: ["matutino", "vespertino"] }],
    ["Sala 2", { turnos: ["matutino", "vespertino", "nocturno"] }],
    ["Sala 3", { turnos: ["matutino", "vespertino"] }],
    ["Quirófano de Cirugía Pediátrica Neonatal", { turnos: ["matutino"] }],
  ] as const) {
    const { data, error } = await jefe.schema("app").rpc("fn_guardar_sala", {
      p_sala: null as unknown as string,
      p_datos: { nombre, ...extra, turnos: [...extra.turnos] } as never,
      p_version: null as unknown as number,
    });
    expect(error).toBeNull();
    salas.push(uuid(String(data)));
  }
  const hoy = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}')`));
  const lunes = fecha(psql(`select app.lunes_de('${hoy}'::date) + 7`));
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${unidadId}', '${anfitrion}', j.id, '${lunes}'::date, daterange('${lunes}'::date, '${lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, dia_junta) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en;`);
  const jefePersonal = uuid(
    psql(
      `select id from public.personal where servicio_id = '${anfitrion}' and tipo = 'jefe' order by creado_en limit 1`,
    ),
  );
  const abOrt = psql(`select abreviatura from public.servicios_hospital where id = '${ort}'`);
  return { j, unidadId, anfitrion, lunes, salas, sh, jefePersonal, abOrt };
}

const NOMBRES = [
  "María de los Ángeles Concepción Hernández Villanueva",
  "José Guadalupe Chuc Canché",
  "Ana Sofía Pech Tzuc",
  "Luis Chan May",
  "Rosa May Kú",
  "Bartolomé Eustaquio Hernández",
];
const OPERACIONES = [
  "Nefrolitotomía percutánea derecha con fragmentación por láser y catéter doble J",
  "Colecistectomía laparoscópica",
  "Histerectomía total abdominal con salpingooforectomía bilateral",
  "Facoemulsificación con lente intraocular",
];
/** Una cirugía pendiente de la colegiada de un servicio, con protocolo completo (o no). */
function pendiente(
  e: Escenario,
  abreviatura: string,
  duracion: number,
  n: number,
  {
    listo = true,
    edad = 30 + (n % 50),
    operacion = OPERACIONES[n % OPERACIONES.length],
  }: { listo?: boolean; edad?: number; operacion?: string } = {},
): string {
  const sh = e.sh(abreviatura);
  const id = uuid(
    psql(`insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por,
            paciente_nombre, nss, agregado, edad, diagnostico_cie10, diagnostico_texto, procedimiento_cie9,
            procedimiento_texto, cirujano_nombre, duracion_min)
          values ('${e.unidadId}', '${e.anfitrion}', '${sh}', '${e.jefePersonal}',
            '${sql(`${NOMBRES[n % NOMBRES.length]} ${n}`)}', '${nssFicticio()}', '1F1980OR', ${edad},
            'N20.0', 'Diagnóstico ficticio de prueba', '55.04', '${sql(operacion)}',
            'Dr. Cirujano de Prueba', ${duracion})
          returning id`),
  );
  psql(`insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, vpo, vpa, labs)
        values ('${e.unidadId}', '${e.anfitrion}', 'pendiente', '${id}', '${sh}', ${listo}, ${listo}, ${listo})`);
  return id;
}

async function apartar(
  e: Escenario,
  id: string,
  sala: string,
  dia: number,
  turno: "matutino" | "vespertino" | "nocturno",
  espacio: number,
  { completo = false, forzar = false } = {},
) {
  const jefe = await clienteJefe(e.j);
  const { error } = await jefe.schema("app").rpc("fn_mesa_apartar", {
    p_ref_tipo: "pendiente",
    p_ref_id: id,
    p_sala: sala,
    p_fecha: fecha(psql(`select '${e.lunes}'::date + ${dia}`)),
    p_turno: turno,
    p_espacio: espacio,
    p_completo: completo,
    p_forzar: forzar,
    p_clave: randomUUID(),
  });
  if (error) throw new Error(`apartar: ${error.message}`);
}

async function entrarJefe(page: Page, j: Jefatura) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

const masEn = (page: Page, sala: string) =>
  page.locator(`button[data-libre]:not([data-extra])[aria-label^="${sala}, "]`);

/** Espera a que nada se esté moviendo (entradas de hojas, resortes). */
async function quieto(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running" || a.effect === null),
  );
  await page.waitForTimeout(120);
}

/** Pantallas con un indicador que late (el ciclo en vivo): solo se espera a que entre. */
async function reposo(page: Page) {
  await page.waitForLoadState("domcontentloaded");
  await page.waitForTimeout(500);
}

async function capturar(page: Page, nombre: string, quietud = true) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  if (quietud) await quieto(page);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

async function moderadorEnLaMesa(page: Page, e: Escenario, dia = 1) {
  await entrarJefe(page, e.j);
  const d = fecha(psql(`select '${e.lunes}'::date + ${dia}`));
  await page.goto(`/quirofano/colegiada?semana=${e.lunes}&vista=dia&dia=${d}`);
  await expect(page.locator("[data-mesa-rejilla]")).toBeVisible({ timeout: 30_000 });
}

/** Deja una sala con sus chips en «solo estos» (lo mismo que guarda la configuración). */
function soloEstos(e: Escenario, sala: string, servicios: string[]) {
  psql(`update public.salas set admite = 'lista' where id = '${sala}';
        update public.sala_servicios_permitidos set anulado_en = now()
         where sala_id = '${sala}' and anulado_en is null;
        insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
        select '${e.unidadId}', '${e.anfitrion}', '${sala}', x
          from unnest(array[${servicios.map((x) => `'${uuid(x)}'::uuid`).join(",")}]) x;`);
}

const cajon = (page: Page) => page.locator("[data-mesa-cajon]");

/** Abre el panel de las colas (a 1440 va plegado en una tira) con el servicio elegido en turno. */
async function abrirCola(page: Page, servicio: string) {
  const chip = page.locator(`.mesa-tira-c[aria-label^="${servicio}:"]`);
  if (await chip.count()) await chip.click();
  else await page.locator("[data-mesa-abrir-cola]").first().click();
  await expect(page.locator("[data-mesa-cajon][data-abierto]")).toBeVisible();
}

test.describe("mesa · correcciones de Ángel", () => {
  test("turno completo desde el «+»: se listan las cirugías; si no hay, dice por qué", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const e = await sembrar();
    pendiente(e, "URO", 210, 1);
    pendiente(e, "CG", 90, 2);
    pendiente(e, e.abOrt, 120, 3);
    // La Sala 2 solo la usan Ginecología y Oftalmología (sin nada en cola). Con un solo servicio
    // sería su sala propia y ya no se reparte en la mesa.
    soloEstos(e, e.salas[1], [e.sh("GyO"), e.sh("OFT")]);
    await moderadorEnLaMesa(page, e);
    // Sala 1 es fija de Ortopedia con los chips en «Todos»: la cola de cualquier servicio.
    await masEn(page, "Sala 1").first().click();
    const hoja = page.getByRole("dialog");
    await expect(hoja.getByRole("button", { name: /^Urología: 1 en cola/ })).toBeVisible();
    await expect(hoja.getByRole("button", { name: /^Cirugía general: 1 en cola/ })).toBeVisible();
    await hoja.getByRole("switch", { name: /Turno completo/ }).check();
    await expect(hoja.getByText(/turno completo$/)).toBeVisible();
    await expect(hoja.locator("li.mesa-eli").first()).toBeVisible();
    await hoja.getByRole("button", { name: /^Urología: 1 en cola/ }).click();
    await expect(hoja.locator("li.mesa-eli")).toHaveCount(1);
    await expect(hoja.locator("li.mesa-eli[data-tono='ok']")).toHaveCount(1);
    await quieto(page);
    expect(await colisiones(page)).toEqual([]);
    await capturar(page, "turno-completo-1-hoja-del-mas");
    await page.keyboard.press("Escape");
    // Sala 2: nadie de la cola puede ir; la hoja lo dice (no un «no hay» mudo).
    await masEn(page, "Sala 2").first().click();
    await expect(page.getByRole("dialog").locator("[data-cola-vacia]")).toContainText(
      /Esta sala no la usa .* solo .*GyO/,
    );
    await page.keyboard.press("Escape");
  });

  test("turno completo junto al tiempo de sala: detalle de la cola, aviso al tomar y ficha", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const e = await sembrar();
    const larga = pendiente(e, "URO", 210, 1);
    pendiente(e, "URO", 60, 2);
    // Un turno ocupado: ahí no se ofrece el turno completo.
    await apartar(e, pendiente(e, "CG", 60, 3), e.salas[1], 1, "matutino", 1);
    // Dos en un turno de la sala pediátrica: ahí ninguna se convierte.
    await apartar(e, pendiente(e, "CG", 60, 4), e.salas[3], 1, "matutino", 1);
    await apartar(e, pendiente(e, "CG", 60, 5), e.salas[3], 1, "matutino", 2);
    await moderadorEnLaMesa(page, e);
    // 1) El detalle de la cola: tiempo de sala con «− / +» y «Turno completo» a su lado.
    await abrirCola(page, "Urología");
    await cajon(page).getByRole("button", { name: "Detalle y requisitos" }).first().click();
    const det = page.getByRole("dialog");
    const ts = det.locator("[data-tiempo-sala]");
    await expect(ts.getByRole("button", { name: "Agregar 15 minutos" })).toBeVisible();
    await ts.getByRole("button", { name: "Agregar 15 minutos" }).click();
    await expect(ts).toContainText("3 h 45");
    await ts.getByRole("switch", { name: /Turno completo/ }).click();
    await expect(ts.getByRole("switch", { name: /Turno completo/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await quieto(page);
    expect(await colisiones(page)).toEqual([]);
    await capturar(page, "turno-completo-2-detalle-de-la-cola");
    await det.getByRole("button", { name: "Colocar en un turno vacío" }).click();
    // 2) El aviso de arriba al tomarla: el mismo control, prendido.
    const banda = page.locator("[data-mesa-banda='tomada']");
    await expect(banda.getByRole("switch", { name: /Turno completo/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(banda).toContainText("solo turnos vacíos");
    // El turno con una cirugía no se resalta y dice por qué; uno vacío sí.
    await expect(masEn(page, "Sala 2").first()).toHaveAttribute("data-cabe", "no");
    await expect(masEn(page, "Sala 2").first()).toHaveAttribute(
      "aria-label",
      /Turno completo: solo con el turno vacío/,
    );
    await capturar(page, "turno-completo-3-aviso-al-tomar");
    await masEn(page, "Sala 3").first().click();
    const chip = page.locator('[data-chip][aria-label^="Sala 3"][aria-label*="turno completo"]');
    await expect(chip).toHaveCount(1);
    expect(
      psql(`select x.turno_completo::text || ':' || x.duracion_min
              from public.programaciones_quirofano x
              join public.colegiada_pendientes p on p.programacion_id = x.id
             where p.id = '${larga}' and x.liberada_en is null`),
    ).toBe("true:225");
    // 3) La ficha de la ya colocada: regresa a un espacio y vuelve a turno completo.
    await chip.click();
    const ficha = page.getByRole("dialog");
    const enFicha = ficha.getByRole("switch", { name: /Turno completo/ });
    await expect(enFicha).toHaveAttribute("aria-checked", "true");
    await capturar(page, "turno-completo-4-ficha");
    await enFicha.click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(chip).toHaveCount(0);
    await page.locator('[data-chip][aria-label^="Sala 3"]').first().click();
    await page
      .getByRole("dialog")
      .getByRole("switch", { name: /Turno completo/ })
      .click();
    await expect(chip).toHaveCount(1);
    // Una que comparte turno: su ficha no ofrece convertirla y dice por qué.
    await page
      .locator('[data-chip][aria-label^="Quirófano de Cirugía Pediátrica"]')
      .first()
      .click();
    await expect(
      page.getByRole("dialog").getByRole("switch", { name: /Solo con el turno vacío/ }),
    ).toBeVisible();
  });

  test("el engrane lleva a Configuración › Colegiada; los chips mandan en la mesa", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const e = await sembrar();
    pendiente(e, "CG", 90, 1);
    await moderadorEnLaMesa(page, e);
    // Sala 1 es fija de Ortopedia, pero sus chips dicen «Todos»: Cirugía general aparta ahí.
    await expect(page.getByText(/^solo /)).toHaveCount(0);
    await masEn(page, "Sala 1").first().click();
    await expect(
      page.getByRole("dialog").getByRole("heading", { name: /Cirugía general/ }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    const engrane = page.locator("[data-mesa-configuracion]");
    await expect(engrane).toHaveAttribute("aria-label", "Configuración de la colegiada");
    await engrane.click();
    await expect(page).toHaveURL(/\/configuracion\/quirofano\/colegiada$/);
    await expect(page.getByRole("heading", { level: 1, name: "Colegiada" })).toBeVisible();
    // Las salas viven en «Salas y horario» (S5): Colegiada lleva ahí con un renglón.
    await page.locator("[data-ir-salas-y-horario]").click();
    await expect(page).toHaveURL(/\/configuracion\/quirofano\/salas$/);
    const sala1 = page.locator('[data-sala="Sala 1"]');
    await expect(sala1.getByRole("button", { name: "Todos" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // Solo Ortopedia: Sala 1 pasa a ser sala propia de Ortopedia (S4). En la mesa dice «propia de
    // …», ya no tiene «+» y a su dueño (el jefe que mira) lo lleva a «Mi servicio».
    await sala1.getByRole("button", { name: new RegExp(`^${e.abOrt} `) }).click();
    await expect(sala1.locator("[data-etiqueta-sala]")).toContainText(`Sala propia de ${e.abOrt}`);
    await page.goBack();
    await page.goBack();
    await expect(page.locator("[data-mesa-rejilla]")).toBeVisible();
    await page.reload();
    await expect(page.getByText(`propia de ${e.abOrt}`).first()).toBeVisible();
    await expect(masEn(page, "Sala 1")).toHaveCount(0);
    await expect(
      page.locator('a[data-mi-servicio][aria-label^="Sala 1, "]').first(),
    ).toHaveAttribute("href", /^\/quirofano\?vista=dia&fecha=/);
  });

  test("migas: desde cada pantalla de la colegiada se vuelve a Inicio en pocos toques", async ({
    page,
    browser,
  }) => {
    test.setTimeout(420_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const e = await sembrar();
    await entrarJefe(page, e.j);
    const pantallas: [string, RegExp, string][] = [
      ["/colegiada", /:\d+\/colegiada$/, "Colegiada"],
      ["/colegiada/personas", /\/colegiada\/personas$/, "Personas de la colegiada"],
      ["/colegiada/actas", /\/colegiada\/actas$/, "Actas y enlace"],
      // Con jefatura, la configuración vive en Configuración › Quirófano › Colegiada.
      ["/colegiada/configuracion", /\/configuracion\/quirofano\/colegiada$/, "Colegiada"],
      ["/colegiada/tablero", /\/quirofano\/colegiada$/, ""],
      ["/configuracion/quirofano/mesa", /\/configuracion\/quirofano\/colegiada$/, "Colegiada"],
    ];
    // Escritorio: cada una dentro de la app; «Inicio» a un toque.
    for (const [ruta, final, titulo] of pantallas) {
      await page.goto(ruta);
      await expect(page).toHaveURL(final);
      if (titulo) await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Bloque" })).toBeVisible();
      await reposo(page);
      expect(await colisiones(page), `${ruta}: encimados`).toEqual([]);
      await capturar(page, `migas-1440${ruta.replaceAll("/", "-")}`, false);
      await page.getByRole("link", { name: "Inicio", exact: true }).click();
      await expect(page).toHaveURL(/\/jefatura$/);
    }
    // «‹ Colegiada» y «‹ Mesa»: de una sub-pantalla a la mesa, y atrás del navegador sin bucles.
    await page.goto("/colegiada/personas");
    await page.locator('header a[href="/colegiada"]').click();
    await expect(page).toHaveURL(/:\d+\/colegiada$/);
    await page.getByRole("link", { name: "Mesa", exact: true }).click();
    await expect(page).toHaveURL(/\/quirofano\/colegiada$/);
    await page.goBack();
    await expect(page).toHaveURL(/:\d+\/colegiada$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/colegiada\/personas$/);

    // Teléfono: «‹ Colegiada», la píldora del bloque e Inicio (tres toques).
    const tel = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const pt = await tel.newPage();
    await entrarJefe(pt, e.j);
    for (const ruta of ["/colegiada/personas", "/colegiada/actas"]) {
      await pt.goto(ruta);
      await reposo(pt);
      expect(await colisiones(pt), `${ruta} (teléfono): encimados`).toEqual([]);
      await capturar(pt, `migas-390${ruta.replaceAll("/", "-")}`, false);
      await pt.locator('header a[href="/colegiada"]').click();
      await expect(pt).toHaveURL(/:\d+\/colegiada$/);
      await capturar(pt, "migas-390-colegiada", false);
      await pt.getByRole("button", { name: /^Bloque: .*Cambiar de bloque/ }).click();
      await pt.getByRole("menuitem", { name: /Inicio/ }).click();
      await expect(pt).toHaveURL(/\/jefatura$/);
    }
    await tel.close();
  });

  test("migas del moderador sin jefatura: cada sub-pantalla vuelve a su colegiada", async ({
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
    for (const ancho of [1440, 390]) {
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
      for (const [ruta, titulo] of [
        ["/colegiada/personas", "Personas de la colegiada"],
        ["/colegiada/actas", "Actas y enlace"],
        ["/colegiada/configuracion", "Configuración de la colegiada"],
      ] as const) {
        await pm.goto(ruta);
        await expect(pm.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
        await reposo(pm);
        expect(await colisiones(pm), `${ruta} @${ancho}: encimados`).toEqual([]);
        await capturar(pm, `migas-moderador-${ancho}${ruta.replaceAll("/", "-")}`, false);
        await pm.locator('header a[href="/colegiada"]').click();
        await expect(pm).toHaveURL(/:\d+\/colegiada$/);
      }
      // La mesa: «‹» de vuelta a su colegiada; el engrane, a su configuración.
      await pm.locator("[data-entrada-mesa]").click();
      await expect(pm).toHaveURL(/\/colegiada\/tablero/);
      if (ancho > 700) {
        await expect(pm.locator("[data-mesa-configuracion]")).toHaveAttribute(
          "href",
          "/colegiada/configuracion",
        );
        await pm.getByRole("link", { name: "Volver a la colegiada" }).click();
        await expect(pm).toHaveURL(/:\d+\/colegiada$/);
      }
      await ctx.close();
    }
  });

  test("Configuración › Quirófano › Colegiada y › Salas y horario en 1440 y 390, claro y oscuro", async ({
    browser,
  }) => {
    test.setTimeout(420_000);
    const e = await sembrar();
    const ctx = await browser.newContext({
      deviceScaleFactor: CAPTURAS ? 2 : 1,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    await entrarJefe(page, e.j);
    for (const [ancho, alto] of [
      [1440, 900],
      [390, 844],
    ] as const) {
      for (const esquema of ["light", "dark"] as const) {
        await page.setViewportSize({ width: ancho, height: alto });
        await page.emulateMedia({ colorScheme: esquema });
        // Colegiada: solo lo de la junta; el horario, las reglas y las salas ya no se repiten (S5):
        // un renglón lleva a «Salas y horario».
        await page.goto("/configuracion/quirofano/colegiada");
        await expect(page.getByRole("heading", { level: 1, name: "Colegiada" })).toBeVisible();
        await expect(page.getByRole("heading", { name: "Servicios de apoyo" })).toBeVisible();
        await expect(page.getByRole("heading", { name: "Horario del hospital" })).toHaveCount(0);
        await expect(page.locator("[data-sala]")).toHaveCount(0);
        const ir = page.locator("[data-ir-salas-y-horario]");
        await expect(ir).toHaveAttribute("href", "/configuracion/quirofano/salas");
        await reposo(page);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
          "sin desplazamiento de lado",
        ).toBeLessThanOrEqual(0);
        expect(await colisiones(page), `colegiada ${ancho} ${esquema}`).toEqual([]);
        expect(await recortes(page, "[data-configuracion-colegiada]"), "recortes").toEqual([]);
        await capturar(page, `config-${ancho}-${esquema}-arriba`, false);
        // Salas y horario: la Sala 1 (antes fija de Ortopedia, con «Todos») es de la colegiada.
        await ir.click();
        await expect(page).toHaveURL(/\/configuracion\/quirofano\/salas$/);
        await expect(page.getByRole("heading", { name: "Horario del hospital" })).toBeVisible();
        const sala1 = page.locator('[data-sala="Sala 1"]');
        await expect(sala1.locator("[data-etiqueta-sala]")).toContainText("Sala de la colegiada");
        await expect(page.getByText("De quién es en «Mi servicio»")).toHaveCount(0);
        await reposo(page);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
          "sin desplazamiento de lado (salas)",
        ).toBeLessThanOrEqual(0);
        expect(await colisiones(page), `salas y horario ${ancho} ${esquema}`).toEqual([]);
        expect(await recortes(page, "[data-salas-y-horario]"), "recortes (salas)").toEqual([]);
        await page.locator("#salas").scrollIntoViewIfNeeded();
        await capturar(page, `config-${ancho}-${esquema}-salas`, false);
      }
    }
    await ctx.close();
  });
});
