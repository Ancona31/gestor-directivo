import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { recortes } from "./apoyo/recortes";
import { conRelojDeLaOficial, ponerHora, quitarHora } from "./apoyo/reloj-oficial";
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
  sinFestivosDeFabrica,
} from "./apoyo/supabase";
import { cajaVisible } from "./apoyo/caja-visible";

/**
 * La colegiada en el teléfono (maqueta de celular del 22-dic, aprobada), a 360, 390 y 430 px, claro y
 * oscuro:
 *  1. Médico de Urología (nombre y PIN): entra directo a la mesa y «‹» lo regresa a su inicio; «+» →
 *     «¿A quién pones?»; tomar de «Mi cola»; «Mover» en la ficha; «A la cola»; «Deshacer»; Semana y Mes.
 *  2. Con el dedo mantenido: a otra sala, a otro día (quedándose en la tira), desde la cola; soltarla
 *     donde estaba no la mueve; lo de otro servicio no se levanta; con la junta cerrada queda por
 *     autorizar.
 *  3. «Me piden»: aceptar o no con un toque.
 *  4. Moderador: iniciar la junta pide confirmación; mover; cerrar con el acta; autorizar.
 *  5. Banco de sangre (asistente): sus compromisos y la mesa en lectura, sin «+».
 * En cada pantalla: nada recortado ni encimado, toques de 44 px y la página nunca de lado. Datos
 * ficticios; nada depende de la hora: todo es de la semana que viene.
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
  salas: string[];
  medicoUro: string;
  asistenteBs: string;
  /** Pendientes de Urología: lista, sin protocolo, pediátrica lista. */
  pendientes: { lista: string; sinProtocolo: string; pediatrica: string };
}

let e: Escenario;
const ANCHOS = [360, 390, 430] as const;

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
  sinFestivosDeFabrica(unidadId, anfitrion);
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
    ["Quirófano de Cirugía Pediátrica", {}],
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
          on conflict (unidad_id, junta_id, dia_junta) do update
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
    salas,
    medicoUro,
    asistenteBs,
    pendientes,
  };
}

/** Una cirugía ya puesta en la mesa (por la misma función de la app). */
async function puesta(
  sh: string,
  texto: string,
  minutos: number,
  sala: string,
  dia: number,
  turno: "matutino" | "vespertino",
): Promise<string> {
  const id = uuid(
    psql(`insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por,
            paciente_nombre, nss, agregado, edad, diagnostico_cie10, diagnostico_texto, procedimiento_cie9,
            procedimiento_texto, cirujano_nombre, duracion_min, requiere_material)
          values ('${e.unidadId}', '${e.anfitrion}', '${sh}', '${e.medicoUro}', 'Bartolomé Ku Canché', '${nssFicticio()}',
            '1F1970OR', 58, 'N20.0', 'Diagnóstico de prueba', '55.04', '${sql(texto)}', 'Dr. Cirujano de Prueba', ${minutos}, false)
          returning id`),
  );
  psql(`insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, vpo, vpa, labs)
        values ('${e.unidadId}', '${e.anfitrion}', 'pendiente', '${id}', '${sh}', true, true, true)`);
  const jefe = await clienteJefe(e.j);
  const { data, error } = await jefe.schema("app").rpc("fn_mesa_apartar", {
    p_ref_tipo: "pendiente",
    p_ref_id: id,
    p_sala: sala,
    p_fecha: diaMas(dia),
    p_turno: turno,
    p_espacio: 1,
    p_completo: false,
    p_forzar: false,
    p_clave: randomUUID(),
  });
  if (error) throw new Error(`apartar: ${error.message}`);
  return uuid(String((data as { programacion_id: string }).programacion_id));
}
const diaMas = (n: number) => fecha(psql(`select '${e.lunes}'::date + ${n}`));
const dondeEsta = (id: string) =>
  psql(`select sala_id || '|' || fecha || '|' || turno || '|' || espacio
          from public.programaciones_quirofano where id = '${uuid(id)}' and liberada_en is null`);

async function entrarConPin(browser: Browser, nombre: string, ancho = 390, oscuro = false) {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: 844 },
    colorScheme: oscuro ? "dark" : "light",
    hasTouch: true,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await abrirHospital(page, sembrarHospital(e.anfitrion));
  await elegirNombre(page, nombre, nombre.split(" ").slice(-2).join(" "));
  await escribirPin(page, PIN_DE_PRUEBA);
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/colegiada(\/tablero)?$/);
  return { ctx, page };
}

/** El moderador (la jefatura del anfitrión), con su cuenta, en un teléfono. */
async function entrarModerador(browser: Browser, ancho = 390) {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: 844 },
    hasTouch: true,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(e.j.correo);
  await page.getByLabel("Contraseña").fill(e.j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return { ctx, page };
}

/** Espera a que no se anime nada (hojas, controles, notificaciones) antes de medir. */
async function quieta(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) =>
                a.playState === "running" && a.effect?.getComputedTiming().iterations !== Infinity,
            ).length,
      ),
    )
    .toBe(0);
  await page.waitForTimeout(120);
}

/** Todo lo que se toca (lo de enfrente: la hoja abierta o la pantalla) mide al menos 44 × 44 px. */
const chicos = (page: Page) =>
  page.evaluate(() => {
    const dialogos = [...document.querySelectorAll<HTMLElement>("dialog[open]")];
    const raiz = dialogos.at(-1) ?? document.body;
    return [
      ...raiz.querySelectorAll<HTMLElement>(
        "button, a[href], select, [role='switch'], [role='tab']",
      ),
    ].flatMap((el) => {
      if (el.closest("[inert]") || !el.checkVisibility({ visibilityProperty: true })) return [];
      const r = el.getBoundingClientRect();
      if (r.width < 2 || el.closest(".sr-only")) return [];
      // Área de toque ampliada con ::after (la × de la hoja, la «i» de las burbujas).
      const a = getComputedStyle(el, "::after");
      const mas = a.content !== "none" && a.position === "absolute" ? -parseFloat(a.top) || 0 : 0;
      const w = r.width + 2 * Math.max(0, mas);
      const h = r.height + 2 * Math.max(0, mas);
      return w < 43.5 || h < 43.5
        ? [
            `${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 40)} (${Math.round(w)}×${Math.round(h)})`,
          ]
        : [];
    });
  });

const RESULTADOS: { pantalla: string; ancho: number; fallas: string[] }[] = [];

/** Mide y captura la pantalla en los tres anchos, claro y oscuro. */
async function medir(page: Page, nombre: string, { anchos = ANCHOS as readonly number[] } = {}) {
  const era = page.viewportSize()!;
  // El aviso de lo recién hecho va encima unos segundos: se mide la pantalla cuando ya se fue.
  await expect(page.locator('[role="status"][tabindex="0"]')).toHaveCount(0, { timeout: 15_000 });
  for (const ancho of anchos) {
    await page.setViewportSize({ width: ancho, height: ancho === 360 ? 740 : 844 });
    for (const tema of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: tema });
      await quieta(page);
      const fallas = [
        ...(await colisiones(page)),
        ...(await recortes(page, "[data-mesa-telefono], [data-mis-compromisos]")),
        ...(await chicos(page)).map((x) => `toque chico: ${x}`),
      ];
      RESULTADOS.push({ pantalla: `${nombre}-${tema}`, ancho, fallas });
      expect.soft(fallas, `${nombre} a ${ancho} px (${tema})`).toEqual([]);
      if (CAPTURAS) {
        mkdirSync(CAPTURAS, { recursive: true });
        await page.screenshot({ path: `${CAPTURAS}/${nombre}-${ancho}-${tema}.png` });
      }
    }
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize(era);
  await quieta(page);
}

test.afterAll(() => {
  const malas = RESULTADOS.filter((r) => r.fallas.length);
  console.log(`Medición: ${RESULTADOS.length} pantallas, ${malas.length} con fallas`);
});

/**
 * Elige un segmento (radio nativo, visualmente oculto) sin depender de lo que tenga encima (la
 * notificación de arriba al acabar de apartar).
 */
async function elegir(zona: Locator, nombre: string | RegExp) {
  const radio = zona.getByRole("radio", { name: nombre });
  await radio.evaluate((x: HTMLInputElement) => x.click());
  await expect(radio).toBeChecked();
}

const mesa = (page: Page) => page.locator("[data-mesa-telefono]");
const chip = (page: Page, id: string) =>
  mesa(page).locator(`.qt-cal [data-programacion="${uuid(id)}"]`);
const turno = (page: Page, sala: string, dia: string, t: string) =>
  mesa(page).locator(`[data-qt-celda="${sala}|${dia}|${t}"]`);
const mas = (page: Page, sala: string, dia: string, t: string) =>
  turno(page, sala, dia, t).locator('[data-tipo="mas"]');
const hoja = (page: Page, nombre: string | RegExp) => page.getByRole("dialog", { name: nombre });
const cerrar = (d: Locator) =>
  d.getByRole("button", { name: "Cerrar", exact: true }).first().click();
const dia = (page: Page, f: string) => page.locator(`[data-tira-actual] [data-dia="${f}"]`);

/** El dedo de verdad: pulsación, movimiento y soltar por el protocolo del navegador. */
async function dedo(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  let en = { x: 0, y: 0 };
  const mandar = (type: "touchStart" | "touchMove" | "touchEnd") =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [en] });
  const centro = async (l: Locator) => {
    const b = await cajaVisible(l);
    return { x: b.x + Math.min(b.width / 2, 60), y: b.y + Math.min(b.height / 2, 24) };
  };
  return {
    async levantar(l: Locator) {
      await quieta(page);
      en = await centro(l);
      await mandar("touchStart");
      await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
    },
    async a(l: Locator) {
      const b = await centro(l);
      const a = en;
      for (let i = 1; i <= 10; i++) {
        en = { x: a.x + ((b.x - a.x) * i) / 10, y: a.y + ((b.y - a.y) * i) / 10 };
        await mandar("touchMove");
        await page.waitForTimeout(16);
      }
    },
    soltar: () => mandar("touchEnd"),
  };
}
const copia = (page: Page) => page.locator("[data-ms-fantasma]");

test.beforeAll(async () => {
  conRelojDeLaOficial();
  e = await sembrar();
});

test("médico: entra directo a la mesa, aparta, mueve, regresa a la cola y deshace", async ({
  browser,
}) => {
  const { ctx, page } = await entrarConPin(browser, `Dra. Urología ${e.anfitrion.slice(0, 4)}`);
  const [, s2, s3] = e.salas;
  // Entra directo; «‹» lo regresa a su inicio y ahí se queda.
  await expect(page).toHaveURL(/\/colegiada\/tablero$/);
  await expect(mesa(page)).toBeVisible();
  // Sin pestañas ni bloques que no puede abrir.
  await expect(page.getByRole("navigation", { name: "Secciones" })).toHaveCount(0);
  await expect(page.locator("[data-pildora-bloque]")).toHaveCount(0);
  await page.getByRole("link", { name: "Volver a la colegiada" }).click();
  await expect(page).toHaveURL(/\/colegiada$/);
  await expect(page.locator("[data-inicio-colegiada]")).toBeVisible();
  await page.waitForTimeout(600);
  await expect(page).toHaveURL(/\/colegiada$/);
  await medir(page, "inicio-medico");
  await page.locator("[data-entrada-mesa]").click();
  await expect(mesa(page)).toBeVisible();

  await page.goto(`/colegiada/tablero?vista=dia&dia=${e.lunes}`);
  await expect(page.locator('[data-momento="carga"]')).toContainText("Junta");
  await expect(dia(page, e.lunes)).toHaveAttribute("aria-pressed", "true");
  await medir(page, "jefe-dia-vacio");

  // «+» → «¿A quién pones?»: la que no tiene protocolo, deshabilitada; la lista cabe y se aparta.
  await mas(page, s2, e.lunes, "matutino").click();
  const aquien = hoja(page, "¿A quién pones?");
  await expect(aquien.locator(`[data-item-cola="${e.pendientes.sinProtocolo}"]`)).toBeDisabled();
  await expect(aquien.locator(`[data-item-cola="${e.pendientes.lista}"]`)).toContainText(
    "Cabe · 08:00–09:29",
  );
  await medir(page, "jefe-a-quien");
  await aquien.locator(`[data-item-cola="${e.pendientes.lista}"]`).click();
  await expect(aquien).toHaveCount(0);
  const programacion = () =>
    psql(`select p.id from public.programaciones_quirofano p
            join public.colegiada_pendientes c on c.programacion_id = p.id
           where c.id = '${e.pendientes.lista}' and p.liberada_en is null`);
  await expect.poll(programacion).not.toBe("");
  const lista = uuid(programacion());
  // Siglas, hora, iniciales y procedimiento (complemento).
  await expect(chip(page, lista)).toContainText("URO");
  await expect(chip(page, lista)).toContainText("08:00");
  await expect(chip(page, lista)).toContainText("M.H.V., 56 a");
  await expect(chip(page, lista)).toContainText("Nefrolitotomía percutánea derecha");

  // Tomar de «Mi cola»: se ve dónde cabe y un toque la pone.
  await page.locator("[data-abrir-cola]").click();
  await expect(page.locator("[data-hoja-colas] [data-cola]")).toHaveCount(2);
  await medir(page, "jefe-mi-cola");
  await page.locator(`[data-cola="${e.pendientes.pediatrica}"]`).click();
  await expect(page.locator("[data-tomada]")).toContainText("Colocar a");
  await medir(page, "jefe-colocar");
  await mas(page, s2, e.lunes, "vespertino").click();
  await expect(page.locator("[data-tomada]")).toHaveCount(0);
  await expect(turno(page, s2, e.lunes, "vespertino").locator("[data-pediatrico]")).toHaveCount(1);

  // «Deshacer» la regresa a la cola; la anterior sigue.
  const deshacer = page.locator("[data-deshacer]");
  await expect(deshacer).toBeEnabled();
  await deshacer.click();
  await expect(turno(page, s2, e.lunes, "vespertino").locator("[data-programacion]")).toHaveCount(
    0,
  );
  await expect(chip(page, lista)).toBeVisible();

  // La ficha: primero las acciones; «Mover» a otra sala y «Deshacer».
  await chip(page, lista).click();
  const ficha = page.locator("[data-ficha]");
  await expect(ficha.getByRole("button", { name: "Mover" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: /Martina Hernández Villanueva/ })).toBeVisible();
  await ficha.locator("[data-mas-datos]").click();
  await expect(ficha.locator("[data-ficha-colocada]")).toBeVisible();
  await medir(page, "jefe-ficha");
  await ficha.getByRole("button", { name: "Mover" }).click();
  await expect(page.locator('[data-tomada="mover"]')).toContainText("Mover a");
  await mas(page, s3, e.lunes, "vespertino").click();
  await expect.poll(() => dondeEsta(lista)).toBe(`${s3}|${e.lunes}|vespertino|1`);
  await expect(deshacer).toBeEnabled();
  await deshacer.click();
  await expect.poll(() => dondeEsta(lista)).toBe(`${s2}|${e.lunes}|matutino|1`);

  // «A la cola» pide confirmar y se puede deshacer.
  await expect(chip(page, lista)).toBeVisible();
  await chip(page, lista).click();
  await ficha.getByRole("button", { name: "A la cola" }).click();
  await page.getByRole("button", { name: "A la cola", exact: true }).last().click();
  await expect.poll(programacion).toBe("");
  await expect(deshacer).toBeEnabled();
  await deshacer.click();
  await expect.poll(programacion).not.toBe("");

  // Semana: se desliza por dentro; tocar un día lo abre. Mes: también.
  await elegir(mesa(page), "Semana");
  const cal = page.locator('[data-espacios="semana"]');
  await expect(cal).toBeVisible();
  expect(await cal.evaluate((x) => x.scrollWidth > x.clientWidth)).toBe(true);
  await medir(page, "jefe-semana");
  await page.getByRole("button", { name: /^Abrir lunes/ }).click();
  await expect(page.locator('[data-espacios="dia"]')).toBeVisible();
  await elegir(mesa(page), "Mes");
  await expect(page.locator(`[data-qt-mes] [data-fecha="${e.lunes}"]`)).toContainText(/lib\./);
  await medir(page, "jefe-mes");
  await page.getByRole("button", { name: "Abrir día" }).click();
  await expect(page.locator('[data-espacios="dia"]')).toBeVisible();

  // Momento de la junta y «Más opciones», con lo que sí puede abrir.
  await page.locator("[data-momento]").click();
  await expect(page.locator("[data-hoja-junta]")).toBeVisible();
  await expect(page.locator("[data-iniciar-junta]")).toHaveCount(0);
  await medir(page, "jefe-junta", { anchos: [360] });
  await cerrar(hoja(page, /Junta/));
  await page.locator("[data-mas]").click();
  const opciones = page.locator("[data-hoja-mas]");
  await expect(opciones.getByRole("link", { name: /Anotar cirugía/ })).toBeVisible();
  await expect(opciones.getByRole("link", { name: /Mi acceso/ })).toBeVisible();
  await expect(opciones.getByRole("link", { name: /Actas|Personas/ })).toHaveCount(0);
  await medir(page, "jefe-mas", { anchos: [360] });
  await page.locator("[data-leyenda]").click();
  await medir(page, "leyenda", { anchos: [360] });
  await ctx.close();
});

test("con el dedo: otra sala, otro día, desde la cola; cerrada la junta, por autorizar", async ({
  browser,
}) => {
  const [, s2, s3] = e.salas;
  const martes = diaMas(1);
  const mia = await puesta(e.uro, "Ureteroscopia con láser", 90, s2, 1, "matutino");
  const ajena = await puesta(e.cg, "Colecistectomía laparoscópica", 60, s3, 1, "matutino");
  const { ctx, page } = await entrarConPin(browser, `Dra. Urología ${e.anfitrion.slice(0, 4)}`);
  await page.goto(`/colegiada/tablero?vista=dia&dia=${martes}`);
  await expect(chip(page, mia)).toBeVisible();
  await expect(chip(page, mia)).toHaveAttribute("data-ms-arrastrable", /^chip:/);
  await expect(chip(page, ajena)).not.toHaveAttribute("data-ms-arrastrable");
  const d = await dedo(page);

  // Soltarla en su mismo turno no la mueve; a otro turno, sí.
  await d.levantar(chip(page, mia));
  await expect(copia(page)).toContainText("Aquí está ahora");
  await d.a(turno(page, s2, martes, "vespertino"));
  await expect(copia(page)).toContainText("Cabe");
  await quieta(page).catch(() => undefined);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/jefe-arrastre-390-light.png` });
  await d.soltar();
  await expect.poll(() => dondeEsta(mia)).toBe(`${s2}|${martes}|vespertino|1`);
  await expect(page.locator("[data-deshacer]")).toBeEnabled();

  // Quedándose sobre otro día de la tira, lo abre sin soltarla.
  const miercoles = diaMas(2);
  await d.levantar(chip(page, mia));
  await d.a(dia(page, miercoles));
  await expect(dia(page, miercoles)).toHaveAttribute("aria-pressed", "true");
  await d.a(turno(page, s2, miercoles, "matutino"));
  await expect(copia(page)).toContainText("Cabe");
  await d.soltar();
  await expect.poll(() => dondeEsta(mia)).toBe(`${s2}|${miercoles}|matutino|1`);
  await expect(chip(page, mia)).toBeVisible();

  // De la cola a la mesa: la hoja se quita al levantarla.
  await page.locator("[data-abrir-cola]").click();
  await d.levantar(page.locator(`[data-cola="${e.pendientes.pediatrica}"]`));
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await d.a(turno(page, s2, miercoles, "vespertino"));
  await d.soltar();
  await expect(turno(page, s2, miercoles, "vespertino").locator("[data-pediatrico]")).toHaveCount(
    1,
  );

  // Un toque corto sigue abriendo la ficha; la de otro servicio se puede pedir.
  await page.waitForTimeout(500);
  await chip(page, mia).tap();
  await expect(page.locator("[data-ficha]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-ficha]")).toHaveCount(0);
  await dia(page, martes).click();
  await chip(page, ajena).scrollIntoViewIfNeeded();
  await chip(page, ajena).click();
  await expect(page.locator("[data-ficha]").getByRole("button", { name: "Mover" })).toHaveCount(0);
  await medir(page, "jefe-ficha-ajena", { anchos: [360] });
  await page.locator("[data-ficha]").getByRole("button", { name: "Pedir este lugar" }).click();
  const pedir = hoja(page, "Pedir este lugar");
  await expect(pedir).toContainText("La suya pasaría a");
  await medir(page, "jefe-pedir-lugar", { anchos: [360] });
  await cerrar(pedir);

  // Con la junta abierta nada se levanta y los libres dicen por qué.
  psql(`update public.colegiada_ciclos set junta_en = now() - interval '5 minutes',
               limite_en = now() + interval '3 hours' where id = '${e.cicloId}'`);
  await page.goto(`/colegiada/tablero?vista=dia&dia=${miercoles}`);
  await expect(chip(page, mia)).toBeVisible();
  await expect(chip(page, mia)).not.toHaveAttribute("data-ms-arrastrable");
  await expect(mesa(page).locator('[data-tipo="mas"]')).toHaveCount(0);
  const libre = turno(page, s2, miercoles, "matutino").locator('[data-tipo="libre"]');
  await libre.click();
  await expect(libre).toContainText("Junta abierta");

  // Cerrada: se mueve, queda por autorizar, su lugar se guarda y no se ofrece deshacer.
  const cliente = await clienteJefe(e.j);
  const { error } = await cliente
    .schema("app")
    .rpc("fn_cerrar_colegiada", { p_ciclo: e.cicloId } as never);
  expect(error).toBeNull();
  await page.goto(`/colegiada/tablero?vista=dia&dia=${miercoles}`);
  await expect(chip(page, mia)).toHaveAttribute("data-ms-arrastrable", /^chip:/);
  await d.levantar(chip(page, mia));
  await d.a(turno(page, s2, miercoles, "vespertino"));
  await expect(copia(page)).toContainText("quedará por autorizar");
  await d.soltar();
  await expect(chip(page, mia)).toHaveAttribute("data-estado", "por_autorizar");
  await expect(
    turno(page, s2, miercoles, "matutino").locator('[data-tipo="bloqueo"]'),
  ).toBeVisible();
  await expect(page.locator("[data-deshacer]")).toBeDisabled();
  await medir(page, "jefe-por-autorizar");
  await ctx.close();
});

/**
 * A las 14:05 de la víspera la franja de arriba de la mesa pide liberar la programación. La cifra de
 * «Autorizar» no lo cuenta: dice las solicitudes que enseña su hoja, ni una más.
 */
async function autorizarConElAviso(browser: Browser, solicitudes: 0 | 1) {
  ponerHora(e.unidadId, diaMas(1), "14:05");
  try {
    const { ctx, page } = await entrarModerador(browser);
    await page.goto(`/quirofano/colegiada?vista=dia&dia=${diaMas(2)}`);
    await expect(page.locator("[data-franja-oficial='lista']")).toContainText(
      "Falta liberar la de mañana",
    );
    const boton = page.locator("[data-abrir-pendientes]");
    await expect(boton).toContainText(`Autorizar ${solicitudes}`);
    await boton.click();
    const porAutorizar = hoja(page, "Por autorizar");
    await expect(porAutorizar.locator("[data-solicitud]")).toHaveCount(solicitudes);
    if (!solicitudes) await expect(porAutorizar).toContainText("Nada por autorizar.");
    await expect(porAutorizar).not.toContainText(/liberar? la/i);
    // Abrir la hoja vuelve a leer los avisos: la cifra no se mueve.
    await cerrar(porAutorizar);
    await expect(boton).toContainText(`Autorizar ${solicitudes}`);
    await ctx.close();
  } finally {
    quitarHora(e.unidadId);
  }
}

test("moderador: con la franja de liberar arriba, «Autorizar 1» si hay una solicitud", async ({
  browser,
}) => autorizarConElAviso(browser, 1));

test("moderador: autoriza lo que quedó pendiente", async ({ browser }) => {
  const { ctx, page } = await entrarModerador(browser);
  await page.goto(`/quirofano/colegiada?vista=dia&dia=${diaMas(2)}`);
  await expect(mesa(page)).toBeVisible();
  // Dentro de la app: su barra de abajo y el selector de bloques.
  await expect(page.getByRole("navigation", { name: "Secciones" })).toBeVisible();
  await expect(page.locator("[data-pildora-bloque]").first()).toBeVisible();
  await expect(page.locator("[data-abrir-pendientes]")).toContainText("Autorizar 1");
  await medir(page, "mod-dia-cerrada");
  await page.locator("[data-abrir-pendientes]").click();
  const solicitud = page.locator("[data-bandeja-por-autorizar] [data-solicitud]");
  await expect(solicitud).toHaveCount(1);
  await medir(page, "mod-autorizar");
  await solicitud.getByRole("button", { name: "Autorizar", exact: true }).click();
  await expect(solicitud).toHaveCount(0);
  await cerrar(hoja(page, "Por autorizar"));
  await expect(page.locator("[data-abrir-pendientes]")).toContainText("Autorizar 0");
  await page.locator("[data-momento]").click();
  await expect(page.locator('[data-hoja-junta="cerrada"] [data-ver-acta]')).toBeVisible();
  await medir(page, "mod-junta-cerrada");
  await cerrar(hoja(page, "Junta cerrada"));
  await page.locator("[data-mas]").click();
  await expect(page.locator("[data-tarjeta-oficial]")).toBeVisible();
  await expect(page.locator("[data-hoja-mas] [data-en-pantalla-grande]")).toBeVisible();
  await medir(page, "mod-mas");
  await ctx.close();
});

test("moderador: con la franja de liberar arriba y nada que autorizar, «Autorizar 0»", async ({
  browser,
}) => autorizarConElAviso(browser, 0));

test("me piden: aceptar o no con un toque", async ({ browser }) => {
  // Otro hospital, con su junta en la carga (la anterior ya se cerró).
  e = await sembrar();
  const prog = await puesta(e.uro, "Cistoscopia", 60, e.salas[1], 3, "matutino");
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
  await expect(page.locator("[data-abrir-pendientes]")).toContainText(/Me piden [1-9]/);
  await page.locator("[data-abrir-pendientes]").click();
  const tarjeta = page.locator(`[data-peticion="${peticion}"]`);
  await expect(tarjeta).toContainText("pide tu lugar");
  await expect(tarjeta).toContainText("Sala 3 · lun · TM");
  await medir(page, "jefe-me-piden");
  await tarjeta.getByRole("button", { name: "No aceptar" }).click();
  await expect(tarjeta).toHaveCount(0);
  await expect
    .poll(() => psql(`select estado from public.mesa_peticiones where id = '${peticion}'`))
    .toBe("rechazada");
  await ctx.close();
});

test("servicio de apoyo: sus compromisos y la mesa sin «+»", async ({ browser }) => {
  const prog = await puesta(
    e.uro,
    "Resección transuretral de próstata",
    60,
    e.salas[1],
    4,
    "matutino",
  );
  psql(`insert into public.colegiada_compromisos (unidad_id, servicio_id, ciclo_id, responsable_servicio_hospital_id,
          texto, para_fecha, programacion_id, anotado_por)
        values ('${e.unidadId}', '${e.anfitrion}', '${e.cicloId}', '${e.bs}', 'Sangre disponible: 2 paquetes O+',
                '${diaMas(4)}', '${prog}', '${e.medicoUro}'),
               ('${e.unidadId}', '${e.anfitrion}', '${e.cicloId}', '${e.ceye}', 'Material listo',
                '${diaMas(4)}', '${prog}', '${e.medicoUro}')`);
  const { ctx, page } = await entrarConPin(browser, `Lic. Banco ${e.anfitrion.slice(0, 4)}`);
  const lista = page.locator("[data-lista-compromisos]");
  await expect(lista.locator("[data-compromiso]")).toHaveCount(1);
  await expect(lista).toContainText("Sangre disponible");
  await expect(lista).not.toContainText("Material listo");
  await expect(lista.locator("[data-lugar]")).toContainText("Sala 2");
  await medir(page, "apoyo-compromisos");
  await lista.locator("[data-compromiso]").click();
  await expect(page.locator("[data-ficha]")).toBeVisible();
  await expect(page.locator("[data-ficha] .mt-acc")).toHaveCount(0);
  await medir(page, "apoyo-ficha", { anchos: [360] });
  await page.keyboard.press("Escape");
  await elegir(page.locator("[data-mis-compromisos]"), "Mesa");
  const lectura = page.locator("[data-mesa-lectura]");
  await dia(page, diaMas(4)).click();
  await expect(lectura.locator(`[data-programacion="${prog}"]`)).toBeVisible();
  await expect(lectura.locator('[data-tipo="mas"]')).toHaveCount(0);
  await medir(page, "apoyo-mesa");
  await ctx.close();
});

test("moderador: iniciar la junta pide confirmación; mueve lo de otro servicio y cierra con el acta", async ({
  browser,
}) => {
  const s3 = e.salas[2];
  const viernes = diaMas(4);
  // Una sala que ese día no usan las demás pruebas, con otra ya puesta en el turno de destino.
  await puesta(e.uro, "Cistoscopia", 60, s3, 4, "matutino");
  const cg = await puesta(e.cg, "Hernioplastia inguinal", 60, s3, 4, "vespertino");
  const { ctx, page } = await entrarModerador(browser);
  await page.goto(`/quirofano/colegiada?vista=dia&dia=${viernes}`);
  await page.locator('[data-momento="carga"]').click();
  await medir(page, "mod-junta-carga");
  const enSesion = () =>
    psql(`select (junta_en <= now())::text from public.colegiada_ciclos where id = '${e.cicloId}'`);
  await page.locator("[data-iniciar-junta]").click();
  await expect(page.getByText("¿Iniciar la junta?")).toBeVisible();
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/mod-iniciar-390-light.png` });
  await page.getByRole("button", { name: "Todavía no" }).click();
  await expect(page.getByText("¿Iniciar la junta?")).toBeHidden();
  expect(enSesion()).toBe("false");
  await page.locator("[data-iniciar-junta]").click();
  await page.getByRole("button", { name: "Sí, iniciar" }).click();
  await expect.poll(enSesion).toBe("true");
  await expect(page.locator('[data-hoja-junta="en_sesion"]')).toBeVisible();
  await cerrar(hoja(page, "Junta en curso"));
  await page.locator("[data-abrir-cola]").click();
  await medir(page, "mod-colas");
  await cerrar(hoja(page, "Colas"));

  // En la junta el moderador mueve lo de cualquier servicio, con el dedo.
  const d = await dedo(page);
  await chip(page, cg).scrollIntoViewIfNeeded();
  await d.levantar(chip(page, cg));
  await d.a(turno(page, s3, viernes, "matutino"));
  await expect(copia(page)).toContainText("Cabe");
  await d.soltar();
  await expect.poll(() => dondeEsta(cg)).toBe(`${s3}|${viernes}|matutino|2`);
  await page.locator("[data-deshacer]").click();
  await expect.poll(() => dondeEsta(cg)).toBe(`${s3}|${viernes}|vespertino|1`);

  await page.locator("[data-momento]").click();
  await page.locator("[data-ver-acta-y-cerrar]").click();
  const acta = page.getByRole("dialog", { name: "Cerrar la junta" });
  await expect(acta).toBeVisible();
  await acta.getByRole("button", { name: /Cerrar y generar el acta/ }).click();
  await expect
    .poll(() =>
      psql(
        `select (cerrada_en is not null)::text from public.colegiada_ciclos where id = '${e.cicloId}'`,
      ),
    )
    .toBe("true");
  await ctx.close();
});
