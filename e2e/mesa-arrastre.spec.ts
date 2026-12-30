import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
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
import { quitarSesion } from "./apoyo/sesion";

/**
 * Arrastrar una cirugía en la mesa de la colegiada (escritorio y plegable): las mismas reglas y
 * permisos que tomarla y tocar un «+».
 *  1. Moderador con ratón: a otra sala, turno y día; lo ocupado y lo pasado de tiempo lo dicen; Esc
 *     cancela; un clic corto abre la ficha; el borde desplaza el calendario.
 *  2. Moderador en Día: mantenerla sobre otro día lo abre y se suelta ahí.
 *  3. Jefe con el dedo (plegable): solo lo suyo; con la junta cerrada queda por autorizar.
 *  4. Un turno sin minutos no ofrece «+»; la vista Mes abre como moderador y como jefe.
 * Datos ficticios; todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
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
  return { j, unidadId, anfitrion, lunes, salas, sh, jefePersonal };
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
  const { data, error } = await jefe.schema("app").rpc("fn_mesa_apartar", {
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
  return uuid(String((data as { programacion_id: string }).programacion_id));
}

async function entrarJefe(page: Page, j: Jefatura) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

/** Un médico de la colegiada de ese servicio del hospital, con su PIN. */
function medico(e: Escenario, servicio: string, nombre: string) {
  const id = uuid(
    psql(`with p as (
            insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
            values ('${e.unidadId}', '${e.anfitrion}', 'colegiada_medico', '${sql(nombre)}')
            returning id, unidad_id, servicio_id, tipo)
          insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
          select id, unidad_id, servicio_id, tipo, '${sql(servicio)}' from p returning personal_id`),
  );
  darPin(id, PIN_DE_PRUEBA);
  return id;
}

async function entrarConPin(
  browser: Browser,
  e: Escenario,
  nombre: string,
  ancho: number,
  tactil: boolean,
) {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: 900 },
    hasTouch: tactil,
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

const chip = (page: Page, id: string) => page.locator(`[data-chip][data-programacion="${id}"]`);
const lugar = (page: Page, sala: string, dia: string, turno: string, espacio: number) =>
  page.locator(`[data-ms-soltar="espacio|${sala}|${dia}|${turno}|${espacio}"]`);
const copia = (page: Page) => page.locator("[data-ms-fantasma]");
const arrastrando = (page: Page) => page.locator("body[data-ms-arrastrando]");
const dondeEsta = (id: string) =>
  psql(`select sala_id || '|' || fecha || '|' || turno || '|' || espacio
          from public.programaciones_quirofano where id = '${uuid(id)}'`);
const diaMas = (e: Escenario, n: number) => fecha(psql(`select '${e.lunes}'::date + ${n}`));

async function capturar(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}
/** Claro y oscuro. */
async function capturarTemas(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  for (const t of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme: t });
    await capturar(page, `${nombre}-${t}`);
  }
}

async function centro(l: Locator) {
  // La pantalla llega por partes y oculta: ya tiene sus atributos, pero sin medidas hasta que se ve.
  await expect(l).toBeVisible();
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 24) };
}
async function levantar(page: Page, desde: Locator) {
  await desde.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const a = await centro(desde);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 10, a.y + 4, { steps: 3 });
  await expect(arrastrando(page)).toHaveCount(1);
}
async function sobre(page: Page, hasta: Locator) {
  const b = await centro(hasta);
  await page.mouse.move(b.x, b.y, { steps: 10 });
}

/**
 * La mesa ya responde: su HTML llega del servidor con las cirugías y sus marcas de arrastre, pero el
 * gesto lo escucha un efecto de la pantalla. `data-modo-panel` sale hasta que la mesa se midió y se
 * volvió a pintar, y React corre los efectos del primer pintado antes de ese segundo.
 */
const mesaLista = (page: Page) =>
  expect(page.locator("[data-mesa][data-modo-panel]")).toBeVisible({ timeout: 20_000 });
async function abrirMesa(page: Page, ruta: string) {
  await page.goto(ruta);
  await mesaLista(page);
}

async function abrirComoModerador(page: Page, e: Escenario, consulta: string) {
  await page.setViewportSize({ width: 1366, height: 1000 });
  await entrarJefe(page, e.j);
  await abrirMesa(page, `/quirofano/colegiada?${consulta}`);
  await expect(page.locator("[data-mesa-rejilla]")).toBeVisible();
}

test("moderador con ratón: mueve, dice por qué no, Esc cancela y el borde desplaza", async ({
  page,
}) => {
  const e = await sembrar();
  const [s1, s2, s3] = e.salas;
  const uro = await apartar(e, pendiente(e, "URO", 120, 0), s2, 0, "matutino", 1);
  const cg = await apartar(e, pendiente(e, "CG", 90, 1), s2, 0, "vespertino", 1);
  await apartar(e, pendiente(e, "GyO", 240, 2), s3, 0, "matutino", 1);
  await abrirComoModerador(page, e, `semana=${e.lunes}`);
  const antes = dondeEsta(uro);

  // Un clic corto sigue abriendo la ficha, y ahí sigue «Mover» (teclado).
  await chip(page, uro).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Mover" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Los lugares válidos se resaltan; los demás dicen por qué.
  await levantar(page, chip(page, uro));
  await expect(page.locator("button[data-libre][data-cabe='si']").first()).toBeVisible();
  await sobre(page, lugar(page, s2, e.lunes, "vespertino", 1));
  await expect(copia(page)).toContainText("Ese espacio ya está ocupado");
  await sobre(page, lugar(page, s3, e.lunes, "matutino", 2));
  await expect(copia(page)).toContainText(/Terminaría a las .* quedaría con aviso/);
  await capturarTemas(page, "arrastre-forzar");
  await sobre(page, lugar(page, s2, e.lunes, "matutino", 2));
  await expect(copia(page)).toContainText(/Cabe · \d\d:\d\d–\d\d:\d9/);
  await capturar(page, "arrastre-moderador");
  // Esc cancela; soltar después no abre la ficha ni mueve nada.
  await page.keyboard.press("Escape");
  await expect(arrastrando(page)).toHaveCount(0);
  await sobre(page, chip(page, uro));
  await page.mouse.up();
  await page.waitForTimeout(300);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(dondeEsta(uro)).toBe(antes);

  // Soltar donde no se puede: dice el motivo y no mueve.
  await levantar(page, chip(page, uro));
  await sobre(page, lugar(page, s2, e.lunes, "vespertino", 1));
  await page.mouse.up();
  await expect(
    page.locator("b, p, span").getByText("Ese espacio ya está ocupado").first(),
  ).toBeVisible();
  expect(dondeEsta(uro)).toBe(antes);

  // Otra sala y otro turno.
  await levantar(page, chip(page, uro));
  await sobre(page, lugar(page, s3, e.lunes, "vespertino", 1));
  await page.mouse.up();
  await expect.poll(() => dondeEsta(uro)).toBe(`${s3}|${e.lunes}|vespertino|1`);
  await expect(lugar(page, s3, e.lunes, "vespertino", 1).locator("[data-chip]")).toHaveAttribute(
    "data-programacion",
    uro,
  );

  // Cerca del borde el calendario se desplaza y la cirugía llega a un día que no se veía.
  const jueves = diaMas(e, 3);
  const lienzo = page.locator("[data-mesa-lienzo]");
  await levantar(page, chip(page, cg));
  const caja = (await lienzo.boundingBox())!;
  const x0 = await lienzo.evaluate((el) => el.scrollLeft);
  await page.mouse.move(caja.x + caja.width - 8, caja.y + 160, { steps: 8 });
  await expect
    .poll(() => lienzo.evaluate((el) => el.scrollLeft), { timeout: 10_000 })
    .toBeGreaterThan(x0 + 500);
  await page.mouse.move(caja.x + caja.width / 2, caja.y + 160, { steps: 4 });
  const destino = lugar(page, s2, jueves, "matutino", 1);
  for (let i = 0; i < 40; i++) {
    const b = (await destino.boundingBox())!;
    if (b.x + b.width / 2 < caja.x + caja.width - 80 && b.x > caja.x + 180) break;
    const der = b.x + b.width / 2 >= caja.x + caja.width - 80;
    await page.mouse.move(der ? caja.x + caja.width - 8 : caja.x + 120, caja.y + 160);
    await page.waitForTimeout(80);
    await page.mouse.move(caja.x + caja.width / 2, caja.y + 160);
  }
  await sobre(page, destino);
  await page.mouse.up();
  await expect.poll(() => dondeEsta(cg)).toBe(`${s2}|${jueves}|matutino|1`);
  // La página nunca se sale a lo ancho.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  void s1;
});

test("moderador en Día: mantenerla sobre otro día lo abre y se suelta ahí", async ({ page }) => {
  const e = await sembrar();
  const [, s2, s3] = e.salas;
  const uro = await apartar(e, pendiente(e, "URO", 120, 0), s2, 0, "matutino", 1);
  await apartar(e, pendiente(e, "GyO", 90, 2), s3, 0, "matutino", 2);
  await abrirComoModerador(page, e, `vista=dia&dia=${e.lunes}`);
  const martes = diaMas(e, 1);
  await levantar(page, chip(page, uro));
  await sobre(page, page.locator(`[data-ms-soltar="espacio|dia|${martes}|-|0"]`));
  await expect(copia(page)).toContainText("Mantenla aquí para abrir el");
  await expect(lugar(page, s3, martes, "matutino", 2)).toBeVisible();
  await sobre(page, lugar(page, s3, martes, "matutino", 2));
  await expect(copia(page)).toContainText("Cabe");
  await page.mouse.up();
  await expect.poll(() => dondeEsta(uro)).toBe(`${s3}|${martes}|matutino|2`);
});

test("jefe con el dedo: solo lo suyo, cambia de día, y con la junta cerrada queda por autorizar", async ({
  browser,
}) => {
  const e = await sembrar();
  const [, s2, s3] = e.salas;
  medico(e, "Urología", "Dra. Rosa Pech Uc");
  const uro = await apartar(e, pendiente(e, "URO", 120, 0), s2, 0, "matutino", 1);
  const cg = await apartar(e, pendiente(e, "CG", 60, 1), s2, 0, "matutino", 2);
  const { ctx, page } = await entrarConPin(browser, e, "Dra. Rosa Pech Uc", 820, true);
  await abrirMesa(page, `/colegiada/tablero?vista=dia&dia=${e.lunes}`);
  await expect(chip(page, uro)).toBeVisible();
  await capturarTemas(page, "dia-820-jefe");
  // Lo de otro servicio no se agarra.
  await expect(chip(page, uro)).toHaveAttribute("data-ms-arrastrable", /^chip:/);
  await expect(chip(page, cg)).not.toHaveAttribute("data-ms-arrastrable");

  const cdp = await ctx.newCDPSession(page);
  const tocar = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  const mover = async (
    a: { x: number; y: number },
    b: { x: number; y: number },
  ): Promise<{ x: number; y: number }> => {
    for (let i = 1; i <= 10; i++) {
      await tocar("touchMove", a.x + ((b.x - a.x) * i) / 10, a.y + ((b.y - a.y) * i) / 10);
      await page.waitForTimeout(16);
    }
    return b;
  };
  // Dedo mantenido: se agarra, se lleva al martes y se suelta en la Sala 3.
  const martes = diaMas(e, 1);
  let p = await centro(chip(page, uro));
  await tocar("touchStart", p.x, p.y);
  await expect(arrastrando(page)).toHaveCount(1);
  p = await mover(p, await centro(page.locator(`[data-ms-soltar="espacio|dia|${martes}|-|0"]`)));
  await expect(lugar(page, s3, martes, "matutino", 1)).toBeVisible();
  p = await mover(p, await centro(lugar(page, s3, martes, "matutino", 1)));
  await expect(arrastrando(page)).toHaveCount(1);
  await expect(copia(page)).toContainText("Cabe");
  await capturar(page, "arrastre-dedo-jefe");
  await tocar("touchEnd");
  await expect.poll(() => dondeEsta(uro)).toBe(`${s3}|${martes}|matutino|1`);
  await expect(chip(page, uro)).toBeVisible();
  // Un toque corto abre la ficha.
  p = await centro(chip(page, uro));
  await page.waitForTimeout(500);
  await page.touchscreen.tap(p.x, p.y);
  await expect(page.getByRole("dialog")).toBeVisible();

  // Con la junta abierta el jefe no agarra nada.
  psql(`update public.colegiada_ciclos set junta_en = now() - interval '5 minutes',
               limite_en = now() + interval '3 hours'
         where unidad_id = '${e.unidadId}' and rango @> '${e.lunes}'::date`);
  await abrirMesa(page, `/colegiada/tablero?semana=${e.lunes}`);
  await expect(chip(page, uro)).toBeVisible();
  await expect(chip(page, uro)).not.toHaveAttribute("data-ms-arrastrable");
  await capturarTemas(page, "semana-820-jefe");

  // Junta cerrada: lo mueve, queda por autorizar y su lugar anterior se guarda.
  const cliente = await clienteJefe(e.j);
  const { error } = await cliente.schema("app").rpc("fn_cerrar_colegiada", {
    p_ciclo: uuid(
      psql(`select id from public.colegiada_ciclos where unidad_id = '${e.unidadId}'
              and rango @> '${e.lunes}'::date and cerrada_en is null`),
    ),
  } as never);
  expect(error).toBeNull();
  await abrirMesa(page, `/colegiada/tablero?vista=dia&dia=${martes}`);
  await expect(chip(page, uro)).toHaveAttribute("data-ms-arrastrable", /^chip:/);
  p = await centro(chip(page, uro));
  await tocar("touchStart", p.x, p.y);
  await expect(arrastrando(page)).toHaveCount(1);
  await mover(p, await centro(lugar(page, s2, martes, "matutino", 1)));
  await expect(copia(page)).toContainText("quedará por autorizar");
  await tocar("touchEnd");
  await expect(chip(page, uro)).toHaveAttribute("data-estado", "por_autorizar");
  await expect(chip(page, uro)).not.toHaveAttribute("data-ms-arrastrable");
  await expect(lugar(page, s3, martes, "matutino", 1).locator("[data-bloqueo]")).toBeVisible();
  await capturar(page, "por-autorizar-jefe");
  await ctx.close();

  // El moderador, con la junta cerrada, mueve la de otro servicio y entra directo.
  const mctx = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const mod = await mctx.newPage();
  await abrirComoModerador(mod, e, `vista=dia&dia=${e.lunes}`);
  await levantar(mod, chip(mod, cg));
  await sobre(mod, lugar(mod, s3, e.lunes, "vespertino", 2));
  await expect(copia(mod)).toContainText("Cabe");
  await expect(copia(mod)).not.toContainText("por autorizar");
  await mod.mouse.up();
  await expect.poll(() => dondeEsta(cg)).toBe(`${s3}|${e.lunes}|vespertino|2`);
  expect(
    psql(
      `select coalesce(autorizacion, '') from public.programaciones_quirofano where id = '${cg}'`,
    ),
  ).not.toBe("por_autorizar");
  await mctx.close();
});

test("los avisos no mueven el calendario: llegan con la mesa y, a medio arrastre, esperan", async ({
  page,
}) => {
  const e = await sembrar();
  const [, s2, s3] = e.salas;
  const uro = await apartar(e, pendiente(e, "URO", 120, 0), s2, 0, "matutino", 1);
  const cg = await apartar(e, pendiente(e, "CG", 60, 1), s2, 0, "vespertino", 1);
  const gyo = await apartar(e, pendiente(e, "GyO", 60, 2), s3, 0, "vespertino", 1);
  /** Un servicio pide un cambio después del cierre: aviso al moderador. */
  const pedir = (titulo: string, programacion: string) => {
    const solicitud = uuid(
      psql(`insert into public.colegiada_solicitudes_cambio (unidad_id, servicio_id, ciclo_id, tipo, programacion_id,
              servicio_hospital_id, solicitada_por, mesa)
            select p.unidad_id, '${e.anfitrion}', c.id, 'liberar', p.id, p.servicio_hospital_id, '${e.jefePersonal}', true
              from public.programaciones_quirofano p
              join public.colegiada_ciclos c on c.unidad_id = p.unidad_id and c.rango @> p.fecha
             where p.id = '${programacion}' returning id`),
    );
    psql(`insert into public.notificaciones (unidad_id, servicio_id, tipo, severidad, titulo, cuerpo, recurso_tipo,
            recurso_id, clave_dedupe)
          values ('${e.unidadId}', '${e.anfitrion}', 'mesa_por_autorizar', 'atencion', '${titulo}',
            'Está en «Por autorizar» de la mesa de la colegiada.', 'colegiada_solicitud', '${solicitud}',
            'prueba:${solicitud}')`);
  };
  pedir("Primera petición", cg);
  // Lo que la pantalla lea del segundo aviso se retiene hasta que la prueba lo suelta.
  let llego!: () => void;
  let soltar!: () => void;
  const enCamino = new Promise<void>((r) => (llego = r));
  const suelto = new Promise<void>((r) => (soltar = r));
  // Y las lecturas de la pantalla al abrir no contestan: el primero solo puede venir con la mesa.
  let abierta = false;
  await page.setViewportSize({ width: 1366, height: 1000 });
  await entrarJefe(page, e.j);
  await page.route("**/quirofano/colegiada?*", async (ruta) => {
    if (ruta.request().method() !== "POST") return ruta.continue();
    if (!abierta) return ruta.abort();
    const r = await ruta.fetch();
    if ((await r.text()).includes("Segunda petición")) {
      llego();
      await suelto;
    }
    await ruta.fulfill({ response: r });
  });
  await abrirMesa(page, `/quirofano/colegiada?vista=dia&dia=${e.lunes}`);
  const avisos = page.locator("[data-aviso-mesa]");
  await expect(avisos).toHaveCount(1);
  await expect(avisos).toContainText("Primera petición");

  // El segundo llega con la cirugía ya levantada: nada se mueve debajo del puntero.
  abierta = true;
  pedir("Segunda petición", gyo);
  await enCamino;
  await levantar(page, chip(page, uro));
  await sobre(page, lugar(page, s3, e.lunes, "matutino", 1));
  await expect(copia(page)).toContainText("Cabe");
  const antes = await centro(lugar(page, s3, e.lunes, "matutino", 1));
  soltar();
  await page.waitForTimeout(600);
  await expect(avisos).toHaveCount(1);
  expect(await centro(lugar(page, s3, e.lunes, "matutino", 1))).toEqual(antes);
  await page.mouse.up();
  await expect.poll(() => dondeEsta(uro)).toBe(`${s3}|${e.lunes}|matutino|1`);
  // Al soltarla, ya sale.
  await expect(avisos).toHaveCount(2);
  // Puede quedar una lectura en camino: que cerrar la página no la cuente como falla.
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("sin minutos no hay «+»; la vista Mes abre como moderador y como jefe", async ({
  page,
  browser,
}) => {
  const e = await sembrar();
  const [, s2, s3] = e.salas;
  medico(e, "Urología", "Dra. Rosa Pech Uc");
  // El matutino entre semana aprovecha 330 min: una sola que los usa todos (sin marcar completo).
  const largo = await apartar(e, pendiente(e, "URO", 330, 0), s2, 0, "matutino", 1);
  await apartar(e, pendiente(e, "CG", 60, 1), s3, 0, "matutino", 1);
  await abrirComoModerador(page, e, `vista=dia&dia=${e.lunes}`);
  await expect(chip(page, largo)).toBeVisible();
  await expect(
    page.locator(`[data-ms-soltar^="espacio|${s2}|${e.lunes}|matutino|"] [data-libre]`),
  ).toHaveCount(0);
  await expect(
    page.locator(`[data-ms-soltar^="espacio|${s3}|${e.lunes}|matutino|"] [data-libre]`).first(),
  ).toBeVisible();
  await capturarTemas(page, "dia-turno-lleno");
  for (const [w, h] of [
    [1920, 1080],
    [1366, 768],
    [820, 1100],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
    await capturarTemas(page, `semana-${w}-moderador`);
    await page.getByRole("group", { name: "Vista" }).getByRole("button", { name: "Mes" }).click();
    await expect(page.locator(".mesa-mdia").first()).toBeVisible({ timeout: 15_000 });
    await capturar(page, `mes-${w}`);
    await page.locator("button.mesa-mdia:not([data-pasado])").last().click();
    await expect(page.locator(".mesa-rej[data-grande]")).toBeVisible({ timeout: 15_000 });
    await page.goto(`/quirofano/colegiada?vista=dia&dia=${e.lunes}`);
    await expect(chip(page, largo)).toBeVisible();
    await capturarTemas(page, `dia-${w}`);
  }
  const jefe = await entrarConPin(browser, e, "Dra. Rosa Pech Uc", 1366, false);
  await jefe.page.goto(`/colegiada/tablero?semana=${e.lunes}`);
  await jefe.page
    .getByRole("group", { name: "Vista" })
    .getByRole("button", { name: "Mes" })
    .click();
  await expect(jefe.page.locator("button.mesa-mdia").first()).toBeVisible({ timeout: 15_000 });
  await jefe.ctx.close();
});
