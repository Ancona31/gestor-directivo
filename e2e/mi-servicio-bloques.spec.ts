import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { recortes } from "./apoyo/recortes";
import {
  clienteAnonimo,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";

/**
 * S1 · «Mi servicio» por bloques en escritorio (miservicio-decisiones §5–§6; maqueta aprobada v2):
 *  1. Semana, Día y Mes con SOLO las salas propias, a 1280, 1440 y 1920, claro y oscuro: la página
 *     no se desplaza de lado, nada se recorta ni se encima; la franja «En la colegiada» en lectura.
 *  2. Programar por toques: «+» → «Elige la cirugía» (un paso) y tomar de la cola → «+»; ficha con
 *     «Subida a la cola» y «Programada … por …»; «Deshacer» desde la barra.
 *  3. Arrastre con ratón: cola → «+», mover a otro día, reordenar dentro del turno, destino inválido
 *     con su motivo, «Turno completo» al soltar en un turno vacío, y «Deshacer».
 *  4. Arrastre con el dedo (pulsación larga).
 * Datos ficticios. Nada depende de la hora: todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(300_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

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
const nssFicticio = () => `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

interface Escenario {
  j: Jefatura;
  servicioId: string;
  unidadId: string;
  sh: string;
  jefePersonal: string;
  lunes: string;
  dia: (n: number) => string;
  sala1: string;
  sala2: string;
  sala3: string;
  /** Cirugías de consulta externa por nombre corto. */
  cx: Record<string, string>;
  /** Programaciones sembradas por nombre corto. */
  prog: Record<string, string>;
  piso: string;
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

const NOMBRES: Record<string, [string, string]> = {
  ana: ["Ana Sofía Pech Tzuc", "Rodilla izq."],
  luis: ["Luis Chan May", "Cadera der."],
  rosa: ["Rosa May Kú", "Hombro izq."],
  jose: ["José Guadalupe Chuc Canché", "Tibia der."],
  maria: ["María de los Ángeles Concepción Hernández", "Fémur izq."],
  larga: ["Bartolomé Eustaquio Hernández", "Revisión de artroplastia total de cadera"],
  pedro: ["Pedro Ek Balam", "Clavícula der."],
  karla: ["Karla Puc Tun", "Muñeca der."],
  operada: ["Ismael Couoh Pech", "Rodilla izq."],
  suspendida: ["Jacinto Ek Tun", "Tobillo der."],
  colegiada: ["Damaris Uc Tec", "Rodilla izq."],
};

/** Una cirugía de consulta externa del servicio, en cola, con su protocolo al día (ficticia). */
function externa(
  e: Pick<Escenario, "unidadId" | "servicioId" | "jefePersonal">,
  clave: string,
): string {
  const [nombre, complemento] = NOMBRES[clave];
  const pa = uuid(
    psql(`insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
          values ('${e.unidadId}', '${e.servicioId}', '${nssFicticio()}', '1M1980OR', '${sql(nombre)}')
          returning id`),
  );
  const cx = uuid(
    psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9,
            procedimiento_planeado_texto)
          values ('${e.unidadId}', '${e.servicioId}', '${pa}', 'externa', '81.54', '${sql(complemento)}')
          returning id`),
  );
  psql(`insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha,
          vpa_fecha, declarado_por, declarado_en, enviada_el, clave_idempotencia)
        values ('${e.unidadId}', '${e.servicioId}', '${cx}', 47, app.hoy_de_la_unidad('${e.unidadId}') - 2,
          app.hoy_de_la_unidad('${e.unidadId}') - 2, app.hoy_de_la_unidad('${e.unidadId}') - 2,
          '${e.jefePersonal}', now() - interval '2 days', app.hoy_de_la_unidad('${e.unidadId}') - 3,
          gen_random_uuid())`);
  return cx;
}

/** Una sala con sus turnos; `propia`: chips de un solo servicio (el de la prueba). */
function sala(
  e: Pick<Escenario, "unidadId" | "servicioId" | "sh">,
  nombre: string,
  turnos: string[],
  propia: boolean,
) {
  return uuid(
    psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                    fija_servicio_hospital_id, ofrece_huecos)
          values ('${e.unidadId}', '${e.servicioId}', '${nombre}', '{${turnos.join(",")}}', false,
                  ${propia ? `'${e.sh}'` : "null"}, false)
          returning id`),
  );
}

async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  const sh = uuid(
    psql(`select id from public.servicios_hospital where unidad_id = '${unidadId}'
           and servicio_argus_id = '${servicioId}' and quitado_en is null`),
  );
  const jefePersonal = uuid(
    psql(`select id from public.personal where servicio_id = '${servicioId}' and tipo = 'jefe'
           order by creado_en limit 1`),
  );
  const base = { unidadId, servicioId, sh, jefePersonal };
  const sala1 = sala(base, "Sala 1", ["matutino", "vespertino"], true);
  const sala2 = sala(base, "Sala 2", ["matutino"], true);
  const sala3 = sala(base, "Sala 3", ["matutino", "vespertino"], false);
  psql(`select app.ms_convertir_fijas('${unidadId}')`);
  const hoy = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}')`));
  const lunes = fecha(psql(`select app.lunes_de('${hoy}'::date) + 7`));
  const dia = (n: number) => fecha(psql(`select '${lunes}'::date + ${n}`));
  // El viernes es festivo; el jueves, la Sala 2 está cerrada (mantenimiento).
  psql(`insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
        values ('${unidadId}', '${servicioId}', '${dia(4)}', 'Día ficticio', 'agregado')`);
  const cx: Record<string, string> = {};
  for (const k of Object.keys(NOMBRES)) cx[k] = externa(base, k);
  // La larga pide 6 h de sala: no cabe en un turno de 5 h 30.
  psql(`insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id,
          duracion_min)
        values ('${unidadId}', '${servicioId}', 'cirugia', '${cx.larga}', '${sh}', 360)`);
  const jefe = await clienteJefe(j);
  const { error: eCierre } = await jefe.schema("app").rpc("fn_ms_cerrar_fecha", {
    p_sala: sala2,
    p_fecha: dia(3),
    p_motivo: "Mantenimiento",
  } as never);
  expect(eCierre).toBeNull();
  const prog: Record<string, string> = {};
  const programar = async (
    k: string,
    salaId: string,
    d: number,
    turno: "matutino" | "vespertino",
    espacio: number,
    duracion: number,
  ) => {
    const { data, error } = await jefe.schema("app").rpc("fn_ms_programar", {
      p_ref_tipo: "cirugia",
      p_ref_id: cx[k],
      p_sala: salaId,
      p_fecha: dia(d),
      p_turno: turno,
      p_espacio: espacio,
      p_duracion_min: duracion,
      p_clave: randomUUID(),
    } as never);
    if (error) throw new Error(`programar ${k}: ${error.message}`);
    prog[k] = uuid(String((data as { programacion_id: string }).programacion_id));
  };
  await programar("ana", sala1, 0, "matutino", 1, 150);
  await programar("luis", sala1, 0, "matutino", 2, 90);
  await programar("rosa", sala2, 1, "matutino", 1, 120);
  await programar("jose", sala1, 2, "vespertino", 1, 60);
  // «En la colegiada»: una del servicio en la Sala 3 (apartada en la mesa), el martes.
  const p = uuid(
    psql(`insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha,
            turno, inicio, fin, cirugia_id, estado, espacio, origen, colocada_en, colocada_por)
          values ('${unidadId}', '${servicioId}', '${sh}', '${sala3}', '${dia(1)}', 'matutino',
            ('${dia(1)}'::timestamp + interval '8 hours') at time zone app.zona_horaria_unidad('${unidadId}'),
            ('${dia(1)}'::timestamp + interval '9 hours') at time zone app.zona_horaria_unidad('${unidadId}'),
            '${cx.colegiada}', 'propuesta', 1, 'apartado', now() - interval '1 day', '${jefePersonal}')
          returning id`),
  );
  psql(`update public.cirugias set estado = 'programada', programacion_actual_id = '${p}'
         where id = '${cx.colegiada}'`);
  // La semana pasada: una operada (✓) y una suspendida (atenuada bajo su turno), en la Sala 1.
  const pasado = fecha(psql(`select '${lunes}'::date - 7`));
  const instante = (min: number) =>
    `('${pasado}'::timestamp + interval '${min} minutes') at time zone app.zona_horaria_unidad('${unidadId}')`;
  for (const [k, e1, e2, liberada] of [
    ["operada", 480, 630, false],
    ["suspendida", 630, 720, true],
  ] as const) {
    const id = uuid(
      psql(`insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id,
              fecha, turno, inicio, fin, cirugia_id, estado, espacio, origen, colocada_en, colocada_por,
              liberada_en, liberada_motivo)
            values ('${unidadId}', '${servicioId}', '${sh}', '${sala1}', '${pasado}', 'matutino',
              ${instante(e1)}, ${instante(e2)}, '${cx[k]}', 'programada', ${liberada ? 2 : 1}, 'mi_servicio',
              now() - interval '9 days', '${jefePersonal}', ${liberada ? "now() - interval '7 days'" : "null"},
              ${liberada ? "'suspendida'" : "null"})
            returning id`),
    );
    psql(`update public.cirugias set estado = '${liberada ? "suspendida" : "realizada"}',
            programacion_actual_id = ${liberada ? "null" : `'${id}'`} where id = '${cx[k]}'`);
  }
  // Un paciente de Piso listo para programar.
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
  const { estanciaId } = await pacienteEn(s, {
    nombre: "Teodoro Balam Ek",
    cama: "306",
    protocolo: true,
    ingresoHaceHoras: 30,
  });
  await completarProtocolo(s, estanciaId);
  return {
    j,
    servicioId,
    unidadId,
    sh,
    jefePersonal,
    lunes,
    dia,
    sala1,
    sala2,
    sala3,
    cx,
    prog,
    piso: uuid(estanciaId),
  };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.context().clearCookies();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

const clave = (salaId: string, f: string, turno: string, espacio: number) =>
  `${salaId}|${f}|${turno}|${espacio}`;

async function abrirSemana(page: Page, e: Escenario) {
  await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
  await expect(page.locator("[data-ms='tablero'][data-ms-vista='semana']")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator(`[data-ms-chip='${e.prog.ana}']`)).toBeVisible();
}

/** Que terminen las animaciones (cajón, aviso, chips) antes de medir. */
async function quieto(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() =>
          Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))).then(
            () => r(),
          ),
        ),
      ),
  );
  await page.waitForTimeout(150);
}

/** Sin desborde lateral de la página, sin recortes ni palabras encimadas en el tablero. */
async function revisarAcabado(page: Page, donde: string) {
  await quieto(page);
  const lado = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    cuerpo: document.body.scrollWidth - document.body.clientWidth,
  }));
  expect(lado.doc, `${donde}: la página se desplaza de lado`).toBeLessThanOrEqual(0);
  expect(lado.cuerpo, `${donde}: la página se desplaza de lado`).toBeLessThanOrEqual(0);
  expect(await recortes(page, "[data-ms='tablero']"), `${donde}: recortes`).toEqual([]);
  expect(await encimados(page), `${donde}: encimados`).toEqual([]);
}

/**
 * Dos bloques del tablero que se cruzan (chips, espacios, encabezados, etiquetas, pastillas de la
 * barra): nada se encima. Lo pegado (sticky) que tapa lo desplazado no cuenta.
 */
async function encimados(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sel =
      "[data-ms='tablero'] :is(.ms-chip, .ms-bl, .ms-hd, .ms-rl, .ms-tl, .ms-sc, .ms-col, .ms-nr, .ms-th, .ms-barra > *, .ms-mdia, .ms-dias button, .ms-dia-cab > *)";
    const els = [...document.querySelectorAll<HTMLElement>(sel)].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== "hidden";
    });
    const visibleEn = (el: HTMLElement) => {
      const lienzo = el.closest<HTMLElement>("[data-ms-lienzo]");
      const r = el.getBoundingClientRect();
      if (!lienzo) return r;
      const c = lienzo.getBoundingClientRect();
      if (r.right <= c.left || r.left >= c.right || r.bottom <= c.top || r.top >= c.bottom)
        return null;
      return r;
    };
    const fallas: string[] = [];
    for (let i = 0; i < els.length; i++)
      for (let k = i + 1; k < els.length; k++) {
        const a = els[i];
        const b = els[k];
        if (a.contains(b) || b.contains(a)) continue;
        const sa = getComputedStyle(a).position === "sticky";
        const sb = getComputedStyle(b).position === "sticky";
        if (sa || sb) continue;
        const ra = visibleEn(a);
        const rb = visibleEn(b);
        if (!ra || !rb) continue;
        const x = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const y = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (x > 1 && y > 1)
          fallas.push(
            `«${a.textContent?.trim().slice(0, 30)}» con «${b.textContent?.trim().slice(0, 30)}»`,
          );
      }
    return fallas;
  });
}

async function capturar(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await quieto(page);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

const chip = (page: Page, id: string) => page.locator(`[data-ms-chip='${id}']`);
const espacio = (page: Page, k: string) => page.locator(`[data-ms-soltar='espacio|${k}']`);

/** Arrastra con el ratón de `desde` a `hasta`, con pasos (1:1) y esperando el pintado de destinos. */
async function arrastrarRaton(page: Page, desde: Locator, hasta: () => Locator) {
  const a = (await desde.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 12, a.y + a.height / 2 + 6, { steps: 4 });
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
  const destino = hasta();
  await destino.scrollIntoViewIfNeeded().catch(() => undefined);
  const b = (await destino.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  return {
    soltar: async () => {
      await page.mouse.up();
      await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(0);
    },
  };
}

async function abrirCola(page: Page, cola: "piso" | "externa" | "suspendidas") {
  const tira = page.locator(`[data-ms-tira-cola='${cola}']`);
  if (await tira.isVisible()) {
    await tira.click();
    await expect(page.locator("[data-ms-cajon]")).toHaveAttribute("data-abierto");
  } else await page.locator(`[data-ms-pestana='${cola}']`).click();
  await quieto(page);
}

test.describe.configure({ mode: "serial" });

let e: Escenario;
test.beforeAll(async () => {
  e = await sembrar();
});

test("Semana, Día y Mes: solo salas propias, sin desborde, recorte ni encimados (1280–1920, claro y oscuro)", async ({
  browser,
}) => {
  for (const tema of ["light", "dark"] as const) {
    const ctx: BrowserContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: CAPTURAS ? 2 : 1,
      colorScheme: tema,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    await entrarJefe(page, e.j);
    for (const ancho of [1280, 1440, 1920]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await abrirSemana(page, e);
      // Solo las salas propias; la de la colegiada, en la franja (lectura).
      await expect(page.locator(`[data-ms-sala='${e.sala1}']`)).toBeVisible();
      await expect(page.locator(`[data-ms-sala='${e.sala2}']`)).toBeVisible();
      await expect(page.locator(`[data-ms-sala='${e.sala3}']`)).toHaveCount(0);
      await expect(page.locator(`[data-ms-colegiada]`)).toHaveCount(1);
      await expect(page.locator(`[data-ms-colegiada]`)).toContainText("Sala 3");
      // Con 2 salas, los siete días caben desde 1280 (sin desplazar de lado).
      const lienzo = page.locator("[data-ms-lienzo]");
      await expect
        .poll(() => lienzo.evaluate((el) => el.scrollWidth - el.clientWidth), {
          message: `${ancho}: la semana completa cabe`,
        })
        .toBeLessThanOrEqual(1);
      // Festivo, cerrada, estado del chip.
      await expect(page.locator(`[data-ms-dia='${e.dia(4)}']`)).toContainText("Día ficticio");
      await expect(page.locator(`[data-ms-turno='${e.sala2}|${e.dia(3)}|matutino']`)).toContainText(
        "Cerrada",
      );
      await expect(chip(page, e.prog.ana)).toHaveAttribute("data-estado", "programada");
      await expect(chip(page, e.prog.ana)).toContainText("08:00–10:29");
      await expect(chip(page, e.prog.luis)).toContainText("10:30–11:59");
      await revisarAcabado(page, `semana ${ancho} ${tema}`);
      await capturar(page, `${ancho}-${tema}-semana`);
      // Cajón de la cola abierto encima.
      if (ancho < 1500) {
        await abrirCola(page, "externa");
        await revisarAcabado(page, `cajón ${ancho} ${tema}`);
        await capturar(page, `${ancho}-${tema}-semana-cajon`);
        await page.keyboard.press("Escape");
      } else await capturar(page, `${ancho}-${tema}-semana-cola-fija`);
      // Día.
      await page.locator(`[data-ms-dia='${e.dia(0)}']`).click();
      await expect(page.locator("[data-ms-rejilla='dia']")).toBeVisible();
      await expect(chip(page, e.prog.ana)).toContainText("Ana Sofía Pech Tzuc");
      await expect(page.locator("[data-ms-estado-dia]")).toContainText("Tentativa");
      await revisarAcabado(page, `día ${ancho} ${tema}`);
      await capturar(page, `${ancho}-${tema}-dia`);
      // Mes.
      await page.locator("[data-ms-vista='mes']").click();
      await expect(page.locator("[data-ms-rejilla='mes']")).toBeVisible({ timeout: 20_000 });
      await revisarAcabado(page, `mes ${ancho} ${tema}`);
      await capturar(page, `${ancho}-${tema}-mes`);
    }
    // La semana pasada: operada con ✓ y suspendida atenuada bajo su turno; nada se toca.
    await page.goto(
      `/quirofano?vista=semana&fecha=${fecha(psql(`select '${e.lunes}'::date - 7`))}`,
    );
    await expect(page.locator("[data-ms-no-realizada]")).toHaveCount(1);
    await expect(page.locator("[data-ms-chip][data-estado='operada']")).toHaveCount(1);
    await revisarAcabado(page, `semana pasada ${tema}`);
    await capturar(page, `1920-${tema}-semana-pasada`);
    await ctx.close();
  }
});

test("Programar por toques: «+» → Elige la cirugía; tomar de la cola → «+»; ficha; Deshacer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrarJefe(page, e.j);
  await abrirSemana(page, e);
  // «+» del martes (Sala 1, matutino, espacio 1) → «Elige la cirugía» → un toque programa.
  const k1 = clave(e.sala1, e.dia(1), "matutino", 1);
  await page.locator(`[data-ms-libre='${k1}']`).click();
  const hoja = page.locator("[data-ms-hoja='elegir']");
  await expect(hoja).toBeVisible();
  await expect(hoja.locator(`[data-ms-elegir='${e.cx.maria}']`)).toBeEnabled();
  // La de 6 h no cabe: lo dice el renglón.
  await expect(hoja.locator(`[data-ms-elegir='${e.cx.larga}']`)).toBeDisabled();
  await expect(hoja.locator(`[data-ms-elegir='${e.cx.larga}']`)).toContainText("No cabe");
  await capturar(page, "toques-elige-la-cirugia");
  await hoja.locator(`[data-ms-elegir='${e.cx.maria}']`).click();
  const turno1 = page.locator(`[data-ms-turno='${e.sala1}|${e.dia(1)}|matutino']`);
  await expect(turno1.locator("[data-ms-chip]")).toContainText("María");
  await expect(turno1.locator("[data-ms-chip]")).toContainText("08:00–");
  // Deshacer desde la barra: vuelve a la cola.
  await page.locator("[data-ms-deshacer]").click();
  await expect(turno1.locator("[data-ms-chip]")).toHaveCount(0);
  // Tomar de la cola → «+» resaltado.
  await abrirCola(page, "externa");
  await page.locator(`[data-ms-cola-item='${e.cx.maria}']`).click();
  await expect(page.locator("[data-ms-banda='tomada']")).toBeVisible();
  await expect(page.locator(`[data-ms-libre='${k1}']`)).toHaveAttribute("data-ms-destino", "ok");
  await capturar(page, "toques-tomada");
  await page.locator(`[data-ms-libre='${k1}']`).click();
  await expect(turno1.locator("[data-ms-chip]")).toContainText("María");
  await expect(page.locator("[data-ms-banda='tomada']")).toHaveCount(0);
  // Ficha: subida y «Programada … por …».
  await turno1.locator("[data-ms-chip]").click();
  const ficha = page.locator("[data-ms-ficha]");
  await expect(ficha).toBeVisible();
  await expect(ficha).toContainText("Subida a la cola");
  await expect(ficha.locator("[data-ms-colocada]")).toContainText(e.j.jefe);
  await revisarAcabado(page, "ficha");
  await capturar(page, "toques-ficha");
  await page.keyboard.press("Escape");
});

test("Arrastre con ratón: cola → «+», mover, reordenar, inválido, turno completo y Deshacer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrarJefe(page, e.j);
  await abrirSemana(page, e);
  // 1. De la cola a un «+» (jueves, Sala 1, matutino).
  await abrirCola(page, "externa");
  const kJue = clave(e.sala1, e.dia(3), "matutino", 1);
  let a = await arrastrarRaton(page, page.locator(`[data-ms-cola-item='${e.cx.pedro}']`), () =>
    espacio(page, kJue),
  );
  await expect(espacio(page, kJue)).toHaveAttribute("data-ms-encima", "ok");
  await expect(page.locator("[data-ms-fantasma]")).toContainText("Cabe");
  await capturar(page, "raton-cola-a-mas");
  await a.soltar();
  const jueves = page.locator(`[data-ms-turno='${e.sala1}|${e.dia(3)}|matutino']`);
  await expect(jueves.locator("[data-ms-chip]")).toContainText("Pedro");
  // 2. Mover un chip a otro día (miércoles vespertino → lunes vespertino).
  const kLunTv = clave(e.sala1, e.dia(0), "vespertino", 1);
  a = await arrastrarRaton(page, chip(page, e.prog.jose), () => espacio(page, kLunTv));
  await a.soltar();
  await expect(
    page.locator(
      `[data-ms-turno='${e.sala1}|${e.dia(0)}|vespertino'] [data-ms-chip='${e.prog.jose}']`,
    ),
  ).toBeVisible();
  // 3. Reordenar: la de 90 encima de la de 150 (caso M4): 08:00–09:29 y 09:30–11:59.
  a = await arrastrarRaton(page, chip(page, e.prog.luis), () => chip(page, e.prog.ana));
  await expect(page.locator("[data-ms-fantasma]")).toContainText("quedaría 08:00–09:29");
  await a.soltar();
  await expect(chip(page, e.prog.luis)).toContainText("08:00–09:29");
  await expect(chip(page, e.prog.ana)).toContainText("09:30–11:59");
  // 4. Inválido con su motivo: la de 6 h no cabe en un turno de 5 h 30.
  await abrirCola(page, "externa");
  const kMie = clave(e.sala2, e.dia(2), "matutino", 1);
  a = await arrastrarRaton(page, page.locator(`[data-ms-cola-item='${e.cx.larga}']`), () =>
    espacio(page, kMie),
  );
  await expect(espacio(page, kMie)).toHaveAttribute("data-ms-destino", "no");
  await expect(page.locator("[data-ms-fantasma]")).toContainText("No cabe: terminaría a las");
  await capturar(page, "raton-invalido-no-cabe");
  await a.soltar();
  await expect(
    page.locator(`[data-ms-turno='${e.sala2}|${e.dia(2)}|matutino'] [data-ms-chip]`),
  ).toHaveCount(0);
  // 5. Turno completo: soltar en la pastilla de un turno vacío.
  await abrirCola(page, "externa");
  const completo = `${e.sala2}|${e.dia(2)}|matutino`;
  a = await arrastrarRaton(page, page.locator(`[data-ms-cola-item='${e.cx.karla}']`), () =>
    page.locator(`[data-ms-completo='${completo}']`),
  );
  await capturar(page, "raton-turno-completo");
  await a.soltar();
  const cTurno = page.locator(`[data-ms-turno='${completo}'] [data-ms-chip]`);
  await expect(cTurno).toHaveAttribute("data-completo");
  // 6. Deshacer (pila): el turno completo se deshace.
  await page.locator("[data-ms-deshacer]").click();
  await expect(cTurno).toHaveCount(0);
  await revisarAcabado(page, "tras el arrastre");
});

test("Arrastre con el dedo: pulsación larga de la cola a un «+»", async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    hasTouch: true,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await entrarJefe(page, e.j);
  await abrirSemana(page, e);
  await abrirCola(page, "piso");
  const fila = page.locator(`[data-ms-cola-item='${e.piso}']`);
  const kMieS1 = clave(e.sala1, e.dia(2), "matutino", 1);
  const a = (await fila.boundingBox())!;
  const cdp = await ctx.newCDPSession(page);
  const tocar = (type: string, x: number, y: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  const x0 = a.x + a.width / 2;
  const y0 = a.y + a.height / 2;
  await tocar("touchStart", x0, y0);
  await page.waitForTimeout(500);
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
  const destino = espacio(page, kMieS1);
  const b = (await destino.boundingBox())!;
  for (let i = 1; i <= 14; i++)
    await tocar(
      "touchMove",
      x0 + ((b.x + b.width / 2 - x0) * i) / 14,
      y0 + ((b.y + b.height / 2 - y0) * i) / 14,
    );
  await expect(destino).toHaveAttribute("data-ms-encima", "ok");
  await capturar(page, "dedo-arrastre");
  await tocar("touchEnd", 0, 0);
  // Paciente de Piso: confirma lo de Piso si la base lo pide (sin protocolo, labs).
  const alerta = page.getByRole("alertdialog");
  if (await alerta.isVisible().catch(() => false)) await alerta.getByRole("button").last().click();
  // Sin código (Piso): se pide en el mismo paso.
  const codigo = page.locator("[data-ms-hoja='codigo']");
  if (await codigo.isVisible({ timeout: 3000 }).catch(() => false)) {
    await codigo.getByRole("combobox").first().fill("79.35");
    await codigo.locator('[role="option"][data-codigo="79.35"]').first().click();
    await codigo.getByRole("textbox", { name: /Complemento/ }).fill("Fijación con DHS de prueba");
    await page.locator("[data-ms-guardar-codigo]").click();
  }
  await expect(
    page.locator(`[data-ms-turno='${e.sala1}|${e.dia(2)}|matutino'] [data-ms-chip]`),
  ).toContainText("Teodoro");
  await ctx.close();
});
