import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { recortes } from "./apoyo/recortes";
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
 * P1 · La mesa de la colegiada (mesa-decisiones.md; maqueta aprobada v10): el moderador en
 * proyección y el jefe en PC.
 *  1. Semana, Día, Mes y Todos sin desborde ni encimados a 1280 y 1920, claro y oscuro; la página
 *     nunca se desplaza de lado (la mesa se desplaza por dentro).
 *  2. El jefe aparta tocando un «+» (un paso), el que llega primero gana, lo que no cabe sale
 *     bloqueado, turno completo, y el espacio extra aparece cuando sobra más del umbral.
 *  3. El moderador se pasa del turno con aviso; propone espacios en la junta y el jefe acepta.
 *  4. «Pedir este lugar»: otro jefe lo pide y el dueño acepta.
 *  5. Integración (P6): una sola entrada por rol (médico con PIN desde su inicio, moderador sin
 *     jefatura desde /colegiada); el jefe palomea requisitos y donación en la mesa. Sustituye a la
 *     prueba del tablero colegiado por horas (lo de «Mi servicio» está en
 *     quirofano-codigo-al-programar y quirofano-mi-servicio-recorrer).
 * Datos ficticios. Nada depende de la hora: todo es de la semana que viene.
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

/** La junta ya empezó (fase «en sesión»). */
function abrirJunta(e: Escenario) {
  psql(`update public.colegiada_ciclos set junta_en = now() - interval '5 minutes',
               limite_en = now() + interval '3 hours'
         where unidad_id = '${e.unidadId}' and rango @> '${e.lunes}'::date`);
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
/** Complemento largo para la cola: se ve completo, sin «…» ni renglones limitados. */
const OPERACION_LARGA =
  "Nefrolitotomía percutánea izquierda en decúbito prono con fragmentación por láser de holmio, colocación de catéter doble J y nefrostomía de protección temporal";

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

/** Varias cirugías de varios servicios en la semana, como llegan a la junta. */
async function sembrarSemana(e: Escenario) {
  const [, s2, s3, s4] = e.salas;
  let n = 0;
  const lugares: [
    string,
    string,
    number,
    "matutino" | "vespertino" | "nocturno",
    number,
    number,
  ][] = [
    ["CG", s2, 0, "matutino", 1, 120],
    ["CG", s2, 0, "matutino", 2, 90],
    ["URO", s2, 1, "matutino", 1, 150],
    ["URO", s2, 1, "matutino", 2, 120],
    ["GyO", s3, 0, "matutino", 1, 120],
    ["GyO", s3, 0, "matutino", 2, 120],
    ["NCX", s4, 0, "matutino", 1, 150],
    ["OFT", s2, 4, "matutino", 1, 30],
    ["OFT", s2, 4, "matutino", 2, 30],
    ["CG", s2, 2, "vespertino", 1, 120],
    ["CG", s2, 2, "vespertino", 2, 120],
    ["URO", s3, 3, "vespertino", 1, 90],
    ["GyO", s3, 3, "vespertino", 2, 120],
  ];
  for (const [ab, sala, dia, turno, espacio, dur] of lugares)
    await apartar(e, pendiente(e, ab, dur, n++), sala, dia, turno, espacio);
  // Extra: dos cortas dejan más de 3 h libres en el turno.
  await apartar(e, pendiente(e, "OFT", 30, n++), s2, 4, "matutino", 3);
  // Turno completo y una forzada (aviso naranja).
  await apartar(e, pendiente(e, "NCX", 300, n++), s4, 2, "matutino", 1, { completo: true });
  await apartar(e, pendiente(e, "CG", 240, n++), s3, 2, "matutino", 1);
  await apartar(e, pendiente(e, "CG", 180, n++, { edad: 9 }), s3, 2, "matutino", 2, {
    forzar: true,
  });
  // En la cola de cada servicio.
  for (const ab of ["URO", "URO", "CG", "GyO", "NCX", "OFT", "ORL"])
    pendiente(e, ab, 90 + (n % 4) * 30, n++, { operacion: OPERACION_LARGA });
  pendiente(e, "URO", 120, n++, { listo: false });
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

async function entrarConPin(browser: Browser, e: Escenario, nombre: string, ancho = 1440) {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: 900 },
    deviceScaleFactor: CAPTURAS ? 2 : 1,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  // En el teléfono el médico entra directo a la mesa (e2e/mesa-telefono); aquí se empieza en su inicio.
  await ctx.addInitScript(() => {
    if (location.origin !== "null") sessionStorage.setItem("colegiada:mesa-abierta", "1");
  });
  const page = await ctx.newPage();
  await abrirHospital(page, sembrarHospital(e.anfitrion));
  await elegirNombre(page, nombre, nombre.split(" ").slice(-2).join(" "));
  await escribirPin(page, PIN_DE_PRUEBA);
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/colegiada$/);
  return { ctx, page };
}

const lienzo = (page: Page) => page.locator("[data-mesa-lienzo]");

/** Espera a que nada se esté moviendo (entradas de hojas, resortes). */
async function quieto(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running" || a.effect === null),
  );
  await page.waitForTimeout(120);
}

/** Recorre la mesa por dentro y busca recortes y encimados; la página nunca se sale a lo ancho. */
async function sinDesborde(page: Page, donde: string) {
  await quieto(page);
  const pasos = await lienzo(page).evaluate((el) => {
    const out: [number, number][] = [];
    const dx = Math.max(80, el.clientWidth - 60);
    const dy = Math.max(80, el.clientHeight - 60);
    for (let y = 0; ; y += dy) {
      for (let x = 0; ; x += dx) {
        out.push([
          Math.min(x, el.scrollWidth - el.clientWidth),
          Math.min(y, el.scrollHeight - el.clientHeight),
        ]);
        if (x >= el.scrollWidth - el.clientWidth) break;
      }
      if (y >= el.scrollHeight - el.clientHeight) break;
    }
    return out;
  });
  for (const [x, y] of pasos) {
    await lienzo(page).evaluate((el, [a, b]) => el.scrollTo(a, b), [x, y] as const);
    await page.waitForTimeout(60);
    expect(await colisiones(page, "[data-mesa]"), `${donde} · desplazado ${x},${y}`).toEqual([]);
  }
  await lienzo(page).evaluate((el) => el.scrollTo(0, 0));
  // Cero texto recortado: ni «…», ni renglones limitados, ni texto escondido por su caja (la sala
  // de nombre largo y el complemento largo de la cola se ven completos).
  expect(await recortes(page, "[data-mesa]"), `${donde}: texto recortado`).toEqual([]);
  const ancho = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
  );
  expect(ancho, `${donde}: la página se sale a lo ancho`).toBe(true);
}

async function capturar(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await quieto(page);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

const masEn = (page: Page, sala: string, extra = false) =>
  page.locator(`button[data-libre]${extra ? "[data-extra]" : ""}[aria-label^="${sala}, "]`);

test.describe("mesa de la colegiada", () => {
  test("moderador: Semana, Día, Mes y Todos sin desborde a 1280 y 1920, claro y oscuro", async ({
    browser,
  }) => {
    test.setTimeout(600_000);
    const e = await sembrar();
    await sembrarSemana(e);
    const ctx = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: CAPTURAS ? 2 : 1,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
    await expect(page.getByRole("heading", { level: 1, name: "Colegiada" })).toBeVisible();
    await expect(page.locator("[data-mesa-rejilla]")).toBeVisible();
    await expect(page.locator('[data-chip][data-servicio="URO"]').first()).toBeVisible();
    // La forzada lleva su punto naranja; el turno completo es un solo chip.
    await expect(page.locator("[data-chip] .mesa-mk-punto").first()).toBeVisible();
    await capturar(page, "semana-1920-claro");
    for (const ancho of [1920, 1280])
      for (const tema of ["light", "dark"] as const) {
        await page.setViewportSize({ width: ancho, height: ancho > 1500 ? 1080 : 800 });
        await page.emulateMedia({ colorScheme: tema });
        await sinDesborde(page, `semana · ${ancho} · ${tema}`);
        if (ancho === 1920) await capturar(page, `semana-1920-${tema}`);
      }
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const tema of ["dark", "light"] as const) {
      await page.emulateMedia({ colorScheme: tema });
      await capturar(page, `semana-1440-${tema}`);
    }

    // Día: tocar el encabezado de un día lo abre.
    await page.locator("button.mesa-hd").first().click();
    await expect(page.locator(".mesa-rej[data-grande]")).toBeVisible();
    for (const ancho of [1920, 1280]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await sinDesborde(page, `día · ${ancho}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const tema of ["dark", "light"] as const) {
      await page.emulateMedia({ colorScheme: tema });
      await capturar(page, `dia-1440-${tema}`);
    }

    // Mes.
    await page.getByRole("group", { name: "Vista" }).getByRole("button", { name: "Mes" }).click();
    await expect(page.locator(".mesa-mes")).toBeVisible();
    for (const ancho of [1920, 1280]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await sinDesborde(page, `mes · ${ancho}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await capturar(page, "mes-1440");

    // Todos: la lista de cirugías y, en «Resumen», el Equilibrio.
    await page.getByRole("group", { name: "Vista" }).getByRole("button", { name: "Todos" }).click();
    await expect(page.locator("[data-lista-cirugias='todos']")).toBeVisible();
    await page.getByRole("button", { name: "Resumen", exact: true }).click();
    // Fuera del contenido: el puntero encima de un renglón abre su burbuja.
    await page.mouse.move(700, 4);
    await expect(
      page.locator(".mesa-todos-equi").getByLabel("Equilibrio de cirugías"),
    ).toBeVisible();
    for (const ancho of [1920, 1280]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await sinDesborde(page, `todos · ${ancho}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await capturar(page, "todos-equilibrio");

    // Ficha de una cirugía (forzada): horario con minuto 59 y su aviso.
    await page
      .getByRole("group", { name: "Vista" })
      .getByRole("button", { name: "Semana" })
      .click();
    await page.locator("[data-chip]:has(.mesa-mk-punto)").first().click();
    const ficha = page.getByRole("dialog");
    await expect(ficha.getByText("Puede no caber en el turno")).toBeVisible();
    await expect(ficha.getByText(/\d\d:\d9$/).first()).toBeVisible();
    await quieto(page);
    expect(await colisiones(page)).toEqual([]);
    expect(await recortes(page, "[data-mesa]")).toEqual([]);
    await capturar(page, "ficha");
    await ctx.close();
  });

  test("el calendario manda: días enteros y ≥ 80 % del ancho a 1280, 1440, 1100, 820 y 1920", async ({
    browser,
  }) => {
    test.setTimeout(600_000);
    const e = await sembrar();
    await sembrarSemana(e);
    const ANCHOS: [number, number][] = [
      [1280, 800],
      [1440, 900],
      [1100, 700],
      [820, 1100],
      [1920, 1080],
    ];
    for (const [w, h] of ANCHOS) {
      const ctx = await browser.newContext({
        viewport: { width: w, height: h },
        deviceScaleFactor: CAPTURAS ? 2 : 1,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      // La barra lateral de la app plegada (como en la laptop del dueño) y el panel de la mesa plegado.
      await ctx.addInitScript(() => {
        try {
          localStorage.setItem("gd_barra_amplia", "plegada");
          localStorage.setItem("gd_mesa_panel", "tira");
        } catch {
          // Sin almacenamiento: lo de fábrica.
        }
      });
      const page = await ctx.newPage();
      await entrarJefe(page, e.j);
      await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
      await expect(page.locator("[data-mesa-rejilla]")).toBeVisible();
      await expect(page.locator("[data-mesa]")).toHaveAttribute(
        "data-modo-panel",
        w < 1024 ? "hoja" : "tira",
      );
      await quieto(page);
      const medida = await page.evaluate(() => {
        const l = document.querySelector("[data-mesa-lienzo]")!.getBoundingClientRect();
        const m = document.querySelector("[data-mesa]")!.getBoundingClientRect();
        const dias = [...document.querySelectorAll(".mesa-tarjeta:not([data-salas])")].map((t) =>
          t.getBoundingClientRect(),
        );
        const vistos = dias.filter((r) => r.right > l.left + 1 && r.left < l.right - 1);
        return {
          parte: l.width / m.width,
          completos: vistos.filter((r) => r.left >= l.left - 1 && r.right <= l.right + 1).length,
          cortados: vistos.filter((r) => r.left < l.left - 1 || r.right > l.right + 1).length,
          anchos: [...new Set(dias.map((r) => Math.round(r.width)))],
          vertical:
            document.documentElement.scrollHeight <= document.documentElement.clientHeight + 1,
        };
      });
      expect(medida.parte, `${w}: el calendario ocupa ≥ 80 %`).toBeGreaterThanOrEqual(0.8);
      expect(medida.cortados, `${w}: ningún día cortado`).toBe(0);
      // Pedido de Ángel (22-dic): menos días a la vez y columnas donde se lee cada procedimiento.
      const esperados: Record<number, number> = { 820: 1, 1100: 1, 1280: 2, 1440: 2, 1920: 3 };
      expect(medida.completos, `${w}: días enteros`).toBeGreaterThanOrEqual(esperados[w] ?? 1);
      expect(medida.anchos[0], `${w}: cada turno mide 150 px o más`).toBeGreaterThanOrEqual(450);
      expect(medida.anchos, `${w}: todos los días miden igual`).toHaveLength(1);
      expect(medida.vertical, `${w}: la página no se desplaza a lo alto`).toBe(true);
      // Al desplazar de lado se detiene al inicio de un día: tampoco queda uno cortado.
      await lienzo(page).evaluate((el) => el.scrollBy({ left: 140 }));
      await page.waitForTimeout(500);
      const trasDesplazar = await page.evaluate(() => {
        const l = document.querySelector("[data-mesa-lienzo]")!;
        const r0 = l.getBoundingClientRect();
        const salas = document.querySelector(".mesa-tarjeta[data-salas]")!.getBoundingClientRect();
        return [...document.querySelectorAll(".mesa-tarjeta:not([data-salas])")]
          .map((t) => t.getBoundingClientRect())
          .filter((r) => r.right > salas.right + 1 && r.left < r0.right - 1)
          .filter((r) => r.left < salas.right - 1 || r.right > r0.right + 1).length;
      });
      expect(trasDesplazar, `${w}: desplazado, ningún día cortado`).toBe(0);
      await lienzo(page).evaluate((el) => el.scrollTo({ left: 0 }));
      for (const tema of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: tema });
        await sinDesborde(page, `protagonismo · ${w} · ${tema}`);
        await capturar(page, `protagonismo-${w}-${tema}`);
      }
      // La cola: cajón encima de la mesa (o la hoja desde abajo), sin empujar el calendario.
      const antes = await lienzo(page).evaluate((el) => el.getBoundingClientRect().width);
      await page.locator("[data-mesa-abrir-cola]").first().click();
      await expect(page.locator("[data-mesa-cajon][data-abierto]")).toBeVisible();
      await quieto(page);
      expect(await lienzo(page).evaluate((el) => el.getBoundingClientRect().width)).toBe(antes);
      expect(await recortes(page, "[data-mesa-cajon]"), `${w}: cajón recortado`).toEqual([]);
      // El Equilibrio va plegado (un renglón) y se despliega.
      const equi = page.locator("[data-mesa-cajon] [data-mesa-equi-plegable]");
      await expect(equi).toHaveAttribute("data-plegado");
      await equi.locator(".mesa-equi-pl").click();
      await expect(equi.locator(".mesa-equi-f").first()).toBeVisible();
      await quieto(page);
      expect(await recortes(page, "[data-mesa-cajon]"), `${w}: Equilibrio recortado`).toEqual([]);
      await capturar(page, `protagonismo-${w}-cajon`);
      await equi.locator(".mesa-equi-pl").click();
      // Tomar una cirugía pliega el cajón y deja ver los «+»; «Cancelar» lo vuelve a abrir.
      await page.locator("[data-mesa-cajon] button.mesa-qi-t[aria-pressed]").first().click();
      await expect(page.locator("[data-mesa-banda='tomada']")).toBeVisible();
      await expect(page.locator("[data-mesa-cajon][data-abierto]")).toHaveCount(0);
      await expect(page.locator("button[data-libre][data-cabe='si']").first()).toBeVisible();
      await page
        .locator("[data-mesa-banda='tomada']")
        .getByRole("button", { name: "Cancelar" })
        .click();
      await expect(page.locator("[data-mesa-cajon][data-abierto]")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.locator("[data-mesa-cajon][data-abierto]")).toHaveCount(0);
      await ctx.close();
    }
  });

  test("jefe: aparta en un paso, el primero gana, no cabe, turno completo y extra", async ({
    browser,
  }) => {
    const e = await sembrar();
    medico(e, "Urología", "Dra. Rosa Pech Uc");
    const [, s2, s3] = e.salas;
    const larga = pendiente(e, "URO", 400, 1);
    pendiente(e, "URO", 60, 2);
    pendiente(e, "URO", 60, 3, { operacion: OPERACION_LARGA });
    pendiente(e, "URO", 300, 4);
    pendiente(e, "URO", 90, 5, { listo: false });
    void larga;
    const { ctx, page } = await entrarConPin(browser, e, "Dra. Rosa Pech Uc");
    await page.goto(`/colegiada/tablero?semana=${e.lunes}&vista=dia&dia=${e.lunes}`);
    // A 1440 el panel va plegado (tira): «Mi cola» se abre encima de la mesa y Esc lo cierra.
    await page.locator("[data-mesa-abrir-cola]").click();
    await expect(page.getByRole("heading", { name: "Mi cola" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-mesa-cajon][data-abierto]")).toHaveCount(0);
    // Tocar el «+» del espacio 1 de la Sala 2 abre la cola de Urología.
    await masEn(page, "Sala 2").first().click();
    const hoja = page.getByRole("dialog");
    await expect(hoja.getByRole("heading", { name: "Cola de Urología" })).toBeVisible();
    // Lo que no cabe y lo incompleto salen bloqueados con el porqué.
    await expect(hoja.getByText(/No cabe: terminaría a las/)).toBeVisible();
    await expect(hoja.getByText(/Protocolo incompleto: falta/)).toBeVisible();
    await quieto(page);
    expect(await colisiones(page)).toEqual([]);
    expect(await recortes(page, "[data-mesa]"), "cola: texto recortado").toEqual([]);
    await capturar(page, "jefe-bloqueado");
    await capturar(page, "apartar");
    // Un paso: tocar la cirugía la pone.
    await hoja.locator("li[data-tono='ok'] button.mesa-eli-t").first().click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.locator('[data-chip][data-servicio="URO"][data-estado="apartado"]'),
    ).toHaveCount(1);
    // El primero gana: el moderador toma el espacio 2 mientras el jefe tiene abierta la cola.
    await masEn(page, "Sala 2").first().click();
    await expect(page.getByRole("dialog").locator("li[data-tono='ok']").first()).toBeVisible();
    await apartar(e, pendiente(e, "CG", 60, 9), s2, 0, "matutino", 2);
    await page.getByRole("dialog").locator("li[data-tono='ok'] button.mesa-eli-t").first().click();
    await expect(
      page.getByText(/se acaba de ocupar|ya no está libre|ocupad/i).first(),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    // 60 + 60 en la Sala 2: sobran 210 min (> 180) y aparece el espacio extra.
    await expect(masEn(page, "Sala 2", true).first()).toBeVisible();
    await expect(page.locator('[data-chip][data-servicio="CG"]')).toHaveCount(1);
    // Turno completo en la Sala 3 (vacía).
    await masEn(page, "Sala 3").first().click();
    const h2 = page.getByRole("dialog");
    await h2.getByRole("switch", { name: /Turno completo/ }).check();
    await h2.locator("li[data-tono='ok'] button.mesa-eli-t").first().click();
    await expect(page.locator('[data-chip][data-servicio="URO"]')).toHaveCount(2);
    await expect(
      page.locator(`[data-chip][aria-label^="Sala 3"][aria-label*="turno completo"]`),
    ).toHaveCount(1);
    void s3;
    await ctx.close();
  });

  test("moderador: se pasa del turno con aviso; propone espacios y el jefe acepta", async ({
    browser,
  }) => {
    const e = await sembrar();
    medico(e, "Urología", "Dr. Iván Cetina Uc");
    pendiente(e, "URO", 400, 1);
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: CAPTURAS ? 2 : 1,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano/colegiada?vista=dia&dia=${e.lunes}`);
    await masEn(page, "Sala 2").first().click();
    const hoja = page.getByRole("dialog");
    await expect(hoja.getByText(/Se pasa: terminaría a las/)).toBeVisible();
    await hoja.locator("li[data-tono='aviso'] button.mesa-eli-t").first().click();
    const alerta = page.getByRole("alertdialog");
    await expect(alerta.getByText(/Terminaría a las/)).toBeVisible();
    await quieto(page);
    await capturar(page, "moderador-forzando");
    await alerta.getByRole("button", { name: "Ponerla así" }).click();
    await expect(page.locator('[data-chip][data-servicio="URO"] .mesa-mk-punto')).toHaveCount(1);

    // La junta: Acomodo → Proponer espacios → Enviar al jefe.
    abrirJunta(e);
    for (let i = 0; i < 3; i++) pendiente(e, "URO", 90, 10 + i);
    await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
    await page.getByRole("button", { name: "Paso 3: Acomodo" }).click();
    await page
      .getByRole("group", { name: "Servicios" })
      .getByRole("button", { name: /Urología/ })
      .click();
    await page.getByRole("button", { name: "Proponer espacios" }).click();
    await expect(page.locator("[data-mesa-banda='borrador']")).toBeVisible();
    await expect(page.locator('[data-estado="borrador"]').first()).toBeVisible();
    await page.getByRole("button", { name: "Enviar al jefe" }).click();
    await expect(page.locator('[data-chip][data-estado="propuesto"]').first()).toBeVisible();
    const propuestas = await page.locator('[data-chip][data-estado="propuesto"]').count();
    expect(propuestas).toBeGreaterThan(0);
    // El jefe de Urología ve la propuesta y acepta.
    const jefe = await entrarConPin(browser, e, "Dr. Iván Cetina Uc");
    await jefe.page.goto(`/colegiada/tablero?semana=${e.lunes}`);
    await jefe.page.getByRole("button", { name: "Abrir lo que te piden" }).click();
    await expect(jefe.page.getByText("Te propone el moderador")).toBeVisible();
    await jefe.page.getByRole("button", { name: "Aceptar", exact: true }).first().click();
    await expect(jefe.page.getByRole("button", { name: "Aceptar", exact: true })).toHaveCount(
      propuestas - 1,
    );
    await jefe.ctx.close();
    await ctx.close();
  });

  test("pedir este lugar: otro jefe lo pide y el dueño acepta", async ({ browser }) => {
    const e = await sembrar();
    medico(e, "Urología", "Dra. Elena Uc Pech");
    medico(e, "Cirugía general", "Dr. Pablo Kú Chan");
    const [, s2] = e.salas;
    const uro = pendiente(e, "URO", 60, 1);
    await apartar(e, uro, s2, 1, "matutino", 1);
    pendiente(e, "CG", 60, 2);
    const cg = await entrarConPin(browser, e, "Dr. Pablo Kú Chan");
    await cg.page.goto(`/colegiada/tablero?semana=${e.lunes}`);
    await cg.page.locator('[data-chip][data-servicio="URO"]').first().click();
    await cg.page.getByRole("dialog").getByRole("button", { name: "Pedir este lugar" }).click();
    const hoja = cg.page.getByRole("dialog", { name: "Pedir este lugar" });
    await expect(hoja.getByText(/La suya pasaría a/)).toBeVisible();
    await hoja.locator("li[data-tono='ok'] button.mesa-eli-t").first().click();
    await expect(cg.page.getByText(/Se lo pediste/)).toBeVisible();
    const uroJefe = await entrarConPin(browser, e, "Dra. Elena Uc Pech");
    await uroJefe.page.goto(`/colegiada/tablero?semana=${e.lunes}`);
    await uroJefe.page.getByRole("button", { name: "Abrir lo que te piden" }).click();
    await expect(uroJefe.page.getByText("pide tu lugar")).toBeVisible();
    await uroJefe.page.getByRole("button", { name: "Aceptar cambio" }).click();
    await expect(uroJefe.page.getByText("Nadie te ha pedido un lugar.")).toBeVisible();
    await expect(
      uroJefe.page.locator(`[data-chip][data-servicio="CG"][aria-label^="Sala 2"]`).first(),
    ).toBeVisible();
    await cg.ctx.close();
    await uroJefe.ctx.close();
  });
});

test.describe("integración: entradas y requisitos", () => {
  test("médico con PIN (390) entra por su inicio; palomea requisitos y donación (1440)", async ({
    browser,
  }) => {
    const e = await sembrar();
    medico(e, "Urología", "Dra. Fátima Canul Ek");
    const incompleta = pendiente(e, "URO", 90, 1, { listo: false });
    // Teléfono: su única entrada a la mesa está en su inicio.
    const tel = await entrarConPin(browser, e, "Dra. Fátima Canul Ek", 390);
    await tel.page.locator("[data-entrada-mesa]").first().click();
    await expect(tel.page).toHaveURL(/\/colegiada\/tablero/);
    await expect(tel.page.locator("[data-mesa-telefono]")).toBeVisible();
    await tel.ctx.close();

    // Escritorio: Mi cola → detalle → palomea VPO, VPA y laboratorios, y un donador.
    const pc = await entrarConPin(browser, e, "Dra. Fátima Canul Ek", 1440);
    await pc.page.goto(`/colegiada/tablero?semana=${e.lunes}`);
    await pc.page.getByRole("button", { name: "Urología: 1 en cola" }).click();
    await pc.page.getByRole("button", { name: "Detalle y requisitos" }).first().click();
    const detalle = pc.page.locator("[data-mesa-hoja='detalle']");
    const req = detalle.locator("[data-requisitos]");
    await expect(req).toBeVisible();
    for (const clave of ["vpo", "vpa", "labs"]) {
      const caja = req.locator(`[data-requisito='${clave}'] [role='checkbox']`);
      await caja.click();
      await expect(caja).toHaveAttribute("aria-checked", "true");
    }
    await req.getByRole("radio", { name: "1 donador" }).click();
    await expect(req.getByRole("radio", { name: "1 donador" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect
      .poll(() =>
        psql(`select vpo::text || vpa::text || labs::text || ':' || donadores
                from public.mesa_cirugia_datos where ref_id = '${incompleta}'`),
      )
      .toBe("truetruetrue:1");
    await quieto(pc.page);
    expect(await colisiones(pc.page)).toEqual([]);
    await pc.page.keyboard.press("Escape");
    await expect(detalle).toHaveCount(0);
    // Esc otra vez cierra el cajón de la cola.
    await pc.page.keyboard.press("Escape");
    await expect(pc.page.locator("[data-mesa-cajon][data-abierto]")).toHaveCount(0);
    // Ya se puede apartar: tocar un «+» de la Sala 2 y elegirla.
    await masEn(pc.page, "Sala 2").first().click();
    await pc.page
      .getByRole("dialog")
      .locator("li[data-tono='ok'] button.mesa-eli-t")
      .first()
      .click();
    await expect(pc.page.locator('[data-chip][data-servicio="URO"]')).toHaveCount(1);
    await pc.ctx.close();
  });

  test("moderador sin jefatura: su única entrada lleva a la mesa con lo del moderador", async ({
    browser,
  }) => {
    const e = await sembrar();
    // El moderador sin jefatura (médico de base con cuenta, nombrado moderador): una sola entrada.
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
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const pm = await ctx.newPage();
    await pm.goto("/entrar");
    await pm.getByLabel("Correo").fill(correo);
    await pm.getByLabel("Contraseña").fill(contrasena);
    await pm.getByRole("button", { name: "Entrar" }).click();
    await expect(pm).toHaveURL(/\/colegiada$/);
    await expect(pm.locator("[data-entrada-mesa]")).toHaveCount(1);
    await pm.locator("[data-entrada-mesa]").click();
    await expect(pm).toHaveURL(/\/colegiada\/tablero/);
    await expect(pm.locator('[data-mesa][data-rol="moderador"]')).toBeVisible();
    await expect(pm.locator("[data-mesa-configuracion]")).toBeVisible();
    await expect(pm.locator("[data-boton-oficial]")).toBeVisible();
    await ctx.close();
  });
});
