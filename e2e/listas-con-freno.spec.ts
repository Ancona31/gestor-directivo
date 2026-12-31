import { expect, test, type Browser, type Page } from "@playwright/test";
import { exigirATiempo, medida, ponerMedidor, tocarTrabada, type Medidor } from "./apoyo/a-tiempo";
import { clienteJefe, uuid } from "./apoyo/mi-servicio-bloques";
import {
  comoResidente,
  COMPUTADORA,
  escenario,
  IPAD,
  sinAvisoTardio,
  TELEFONO,
  type Escenario,
} from "./apoyo/otro-paciente";
import { esperarHidratacion } from "./apoyo/reposo";
import { abrirSeccion } from "./apoyo/secciones";
import { haySupabase, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Las demás listas del piso (pase, Resumen, asignados, egresados, la de la ficha, Pendientes por cama y el buscador): si
 * otra persona quita o mete a alguien, los renglones se mueven y el toque que ya venía no cae en otro paciente; pasado
 * el momento, sí cuenta. Lo que escoge, desliza o escribe la propia persona no espera. Toque real. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const EN_VIVO = { timeout: 30_000 };
// 500 y no más: ver `a-tiempo.ts`.
const MOMENTOS = [100, 400, 500, 1_000];
const TODOS = [
  ["teléfono", TELEFONO],
  ["iPad", IPAD],
  ["computadora", COMPUTADORA],
] as const;
type Pantalla = { width: number; height: number };
const conDedo = (v: Pantalla) => v.width < COMPUTADORA.width;
const tocar = (page: Page, v: Pantalla, x: number, y: number) =>
  conDedo(v) ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);

const LETRAS = "ABCDEFGHI";
const letraDe = (e: Escenario, id: string | null | undefined) =>
  LETRAS[e.pacientes.findIndex((p) => p.id === id)] ?? null;
const nuevo = (letras = "ABCDEF") => escenario("otro", "Avisar al familiar", letras);

type Sonda = {
  /** Dónde estaba uno y ahora está otro. */
  cruce?: { x: number; y: number; iba: string; cae: string; cuando: number };
  toco?: string | null;
  /** A cuánto de haberse movido cayó de verdad el dedo. */
  aLos?: number;
};
/**
 * Apunta dónde está cada renglón y, en cuanto alguno se mueve, busca el punto que era de uno y ahora es de otro: ahí
 * cae el toque que ya venía. `dentro`: lo que se toca del renglón; `cae`: solo cuentan los que son así; `abierto`: el que
 * ya está a la vista no cuenta, porque caer en él no se notaría.
 */
async function vigilar(
  page: Page,
  renglon: string,
  dentro = "",
  cae = "",
  abierto: string | null = null,
  tarda = 0,
) {
  await page.waitForTimeout(2_500); // el canal ya escucha
  await page
    .locator(renglon)
    .locator("visible=true")
    .first()
    .evaluate((r) => r.scrollIntoView({ block: "center", inline: "nearest" }));
  await page.waitForTimeout(700);
  await ponerMedidor(page, { tarda, renglon });
  await page.evaluate(
    ([sel, dentro, cae, abierto]) => {
      const { medidor } = window as unknown as { medidor: Medidor };
      const cual = (r: HTMLElement) => {
        const t = `${r.getAttribute("aria-label") ?? ""} ${r.innerText}`;
        const cama = /\b30(\d)\b/.exec(t)?.[1];
        return (
          r.dataset.atencion ??
          /Paciente Prueba ([A-Z])/.exec(t)?.[1] ??
          (cama ? String.fromCharCode(64 + Number(cama)) : null)
        );
      };
      const renglones = () =>
        [...document.querySelectorAll<HTMLElement>(sel)].filter(
          (r) => r.getClientRects().length && cual(r),
        );
      const habia = renglones().map((r) => ({ r, de: cual(r)!, c: r.getBoundingClientRect() }));
      const s: Sonda = ((window as unknown as { sonda: Sonda }).sonda = {});
      const mirar = () => {
        for (const y of renglones()) {
          if (cae && !y.matches(cae)) continue;
          const suyo = cual(y)!;
          if (suyo === abierto) continue;
          const b = dentro ? y.querySelector<HTMLElement>(dentro) : y;
          if (!b) continue;
          const c = b.getBoundingClientRect();
          for (const x of habia) {
            if (x.de === suyo || x.r.contains(y) || y.contains(x.r)) continue;
            const [izq, der] = [Math.max(x.c.left, c.left), Math.min(x.c.right, c.right)];
            const [arr, aba] = [Math.max(x.c.top, c.top), Math.min(x.c.bottom, c.bottom)];
            if (der - izq < 6 || aba - arr < 6) continue;
            const p = { x: (izq + der) / 2, y: (arr + aba) / 2 };
            // Lo que ya era suyo no se le puede quitar.
            if (
              habia.some(
                (h) =>
                  h.de === suyo &&
                  p.x >= h.c.left &&
                  p.x <= h.c.right &&
                  p.y >= h.c.top &&
                  p.y <= h.c.bottom,
              )
            )
              continue;
            if (!b.contains(document.elementFromPoint(p.x, p.y))) continue;
            s.cruce = { ...p, iba: x.de, cae: suyo, cuando: medidor.marcar() };
            return;
          }
        }
        requestAnimationFrame(mirar);
      };
      mirar();
      window.addEventListener(
        "click",
        (ev) => {
          const r = (ev.target as Element).closest<HTMLElement>(sel);
          if (!ev.isTrusted || s.toco !== undefined) return;
          s.toco = r && cual(r);
          s.aLos = medidor.aLos(ev);
        },
        true,
      );
    },
    [renglon, dentro, cae, abierto] as const,
  );
}
/**
 * El toque que ya venía cae `ms` después de que se movieron; con `trabada`, la app lo atiende ese tiempo más tarde.
 * `limite`: hasta cuándo es válida la medición.
 */
async function tocarTras(
  page: Page,
  v: Pantalla,
  ms: number,
  { trabada = 0, limite }: { trabada?: number; limite?: number } = {},
) {
  const cruce = await page
    .waitForFunction(
      (ms) => {
        const { cruce } = (window as unknown as { sonda: Sonda }).sonda;
        return cruce && performance.now() - cruce.cuando >= ms ? cruce : null;
      },
      trabada ? 0 : ms,
      { polling: "raf", ...EN_VIVO },
    )
    .then((h) => h.jsonValue());
  if (trabada) await tocarTrabada(page, [cruce!.x, cruce!.y], { ms, trabada, dedo: conDedo(v) });
  else await tocar(page, v, cruce!.x, cruce!.y);
  // De verdad cayó en otro que al que iba.
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { sonda: Sonda }).sonda.toco))
    .toBe(cruce!.cae);
  expect(cruce!.iba).not.toBe(cruce!.cae);
  exigirATiempo(
    ms,
    (await page.evaluate(() => (window as unknown as { sonda: Sonda }).sonda.aLos))!,
    limite,
  );
  return cruce!.cae;
}

// ── Qué quedó abierto ────────────────────────────────────────────────────────
type Abierto = (page: Page, e: Escenario) => Promise<string | null>;
const atributo = async (page: Page, sel: string, attr: string) => {
  const uno = page.locator(sel).locator("visible=true").first();
  return (await uno.count()) ? uno.getAttribute(attr) : null;
};
const ficha: Abierto = async (page, e) =>
  letraDe(e, await atributo(page, "[data-tarjeta-paciente]", "data-tarjeta-paciente"));
const enElPase: Abierto = async (page, e) =>
  letraDe(e, await atributo(page, "[data-tarjeta-pase][data-actual]", "data-tarjeta-pase"));
const fichaDelCenso: Abierto = async (page, e) =>
  letraDe(e, new URL(page.url()).searchParams.get("paciente"));
const camaALaVista: Abierto = async (page) => {
  const cama = await page.locator("[data-donde] b").textContent();
  return LETRAS[Number(cama!.trim().slice(-1)) - 1];
};
const camaElegida: Abierto = async (page) =>
  /Paciente Prueba ([A-Z])/.exec(
    (await atributo(page, '[data-elegir-grupo][aria-current="true"]', "aria-label")) ?? "",
  )?.[1] ?? null;

// ── Cómo se llega ────────────────────────────────────────────────────────────
async function pase(page: Page, e: Escenario) {
  await page.goto(`/hoy/pase?paciente=${e.pacientes[0].id}&filtro=todos`);
  await sinAvisoTardio(page);
  await esperarHidratacion(page.locator("[data-visto]:visible").first());
}
async function finDelPase(page: Page, e: Escenario) {
  await pase(page, e);
  for (let n = 0; n < e.pacientes.length; n++) {
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(500);
  }
  await expect(page.locator("[data-fin-pase]").locator("visible=true").first()).toBeInViewport();
}
async function resumen(page: Page) {
  await page.goto("/hoy");
  await sinAvisoTardio(page);
  await esperarHidratacion(page.locator('[data-pestana="manana"]'));
}
async function censo(page: Page) {
  await page.goto("/censo");
  await sinAvisoTardio(page);
}
async function egresados(page: Page, e: Escenario) {
  for (const n of [0, 1, 2, 3]) await e.egresar(n);
  await abrirEgresados(page);
}
async function abrirEgresados(page: Page) {
  await censo(page);
  const chip = page.locator('[data-chips-rapidos]:visible [data-chip="egresos"]');
  if (page.viewportSize()!.width < 1024) await chip.click();
  else
    await page
      .getByRole("radiogroup", { name: "Filtrar pacientes" })
      .filter({ visible: true })
      .locator("label")
      .filter({ hasText: /^Egresos$/ })
      .click();
  await expect(page.locator("[data-deshacer-egreso]:visible")).toHaveCount(4, { timeout: 20_000 });
}
async function conLaFicha(page: Page, e: Escenario) {
  await page.goto(`/censo?paciente=${e.pacientes[0].id}`);
  await sinAvisoTardio(page);
  await expect(page.locator("[data-tarjeta-paciente]")).toBeVisible({ timeout: 20_000 });
  const otra = page.locator("[data-posicion-tarjeta]");
  await page.waitForTimeout(800);
  if (await otra.isVisible()) await otra.click();
  await expect(page.locator("[data-fila-tarjeta]:visible").first()).toBeVisible();
}
async function porCama(page: Page) {
  await page.goto("/pendientes");
  await sinAvisoTardio(page);
  const todos = page.locator('[data-filtro="todos"]');
  await esperarHidratacion(todos);
  await todos.click();
  await expect(page.locator("[data-abrir-ficha]:visible").first()).toBeVisible();
}
async function buscar(page: Page, texto = "Paciente Prueba") {
  await resumen(page);
  const campo = page.locator("[data-buscador-paciente] input").locator("visible=true").first();
  await campo.click();
  await campo.pressSequentially(texto);
  await expect(page.locator("[data-resultados-busqueda] li").first()).toBeVisible();
}
const asignados = async () => {
  const e = await nuevo("ABCDE");
  for (const n of [0, 1, 2, 3, 4]) await e.asignar(n, e.j.residente);
  return e;
};
/** Todos con su cirugía dentro de `dias`; los `suspendidos` se suspenden. */
async function conCirugia(dias: number, suspendidos: readonly number[] = []) {
  const e = await nuevo();
  const servicio = uuid(e.j.servicioId);
  const unidad = uuid(psql(`select unidad_id from public.servicios where id = '${servicio}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidad}', '${servicio}');
        select app.quirofano_sembrar('${unidad}', '${servicio}')`);
  const sh = uuid(
    psql(`select id from public.servicios_hospital where unidad_id = '${unidad}'
           and servicio_argus_id = '${servicio}' and quitado_en is null`),
  );
  const jefe = uuid(
    psql(`select id from public.personal where servicio_id = '${servicio}' and tipo = 'jefe'
           order by creado_en limit 1`),
  );
  const sala = uuid(
    psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                    fija_servicio_hospital_id, ofrece_huecos)
          values ('${unidad}', '${servicio}', 'Sala 1', '{matutino}', true, '${sh}', false) returning id`),
  );
  // De madrugada (antes de las 07:00), «Preparar para mañana» cuenta desde el día de guardia, que aún es el de ayer;
  // las suspendidas, desde el del calendario.
  const [deGuardia, deCalendario] = [
    `app.dia_de_guardia_de('${servicio}', now())`,
    `app.hoy_de_la_unidad('${unidad}')`,
  ].map((hoy) => psql(`select ${hoy} + ${dias}`));
  const cirugias = e.pacientes.map((p, n) => {
    const dia = suspendidos.includes(n) ? deCalendario : deGuardia;
    const cx = uuid(
      psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen,
              procedimiento_planeado_cie9, procedimiento_planeado_texto, diagnostico_cie10, diagnostico_texto)
            select unidad_id, servicio_id, paciente_id, id, 'piso', '79.36', 'Placa de prueba', 'S82.6', 'Fractura de prueba'
              from public.estancias where id = '${uuid(p.id)}' returning id`),
    );
    const inicio = `('${dia}'::timestamp + interval '${480 + n * 30} minutes') at time zone app.zona_horaria_unidad('${unidad}')`;
    const prog = uuid(
      psql(`begin; select set_config('app.mesa_escribe', '1', true) is null;
            insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha,
              turno, inicio, fin, cirugia_id, estado, espacio, origen, colocada_en, colocada_por)
            values ('${unidad}', '${servicio}', '${sh}', '${sala}', '${dia}', 'matutino', ${inicio},
              ${inicio} + interval '30 minutes', '${cx}', 'programada', ${n + 1}, 'mi_servicio', now(), '${jefe}')
            returning id; commit;`)
        .split("\n")
        .find((x) => /^[0-9a-f-]{36}$/.test(x)) ?? "",
    );
    psql(`update public.cirugias set estado = 'programada', programacion_actual_id = '${prog}' where id = '${cx}';
          select app.preparar_cirugia_interna('${cx}', '${dia}') is null`);
    return cx;
  });
  if (suspendidos.length) {
    const cliente = await clienteJefe(e.j);
    for (const n of suspendidos) {
      const { error } = await cliente.schema("app").rpc("fn_suspender", {
        p_cirugia: cirugias[n],
        p_tipo: "suspendida",
        p_causa: "falta_insumos",
        p_que_falta: "Conseguir la placa",
      } as never);
      if (error) throw new Error(`suspender: ${error.message}`);
    }
  }
  /** Sale de la lista: dejó de estar programada. */
  const quitar = (n: number) =>
    psql(`begin; select set_config('app.mesa_escribe', '1', true) is null;
          update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'cancelada'
           where cirugia_id = '${cirugias[n]}' and liberada_en is null;
          update public.cirugias set estado = 'cancelada', programacion_actual_id = null where id = '${cirugias[n]}'; commit;`);
  return { e, quitar };
}

// ── Un toque por lista ───────────────────────────────────────────────────────
type Lista = {
  lista: string;
  en?: readonly (readonly [string, Pantalla])[];
  preparar?: () => Promise<{ e: Escenario; quitar?: (n: number) => unknown }>;
  llegar: (page: Page, e: Escenario) => Promise<void>;
  renglon: string;
  dentro?: string;
  cae?: string;
  /** Lo que hace otra persona; por omisión, egresa al segundo. */
  pasa?: (e: Escenario, quitar?: (n: number) => unknown) => unknown;
  abierto: Abierto;
};
const deLaFranja = {
  preparar: async () => ({ e: await asignados() }),
  renglon: "[data-franja-asignados] li",
  dentro: "button",
  abierto: ficha,
};
const LISTAS: Lista[] = [
  {
    lista: "Pase, riel de camas",
    en: TODOS.slice(1),
    llegar: pase,
    renglon: "[data-cama-lista]",
    abierto: enElPase,
  },
  {
    lista: "Pase, los puntos",
    en: TODOS.slice(0, 1),
    llegar: pase,
    renglon: "[data-punto]",
    abierto: enElPase,
  },
  {
    lista: "Pase, «Toca una cama para ir directo»",
    llegar: finDelPase,
    renglon: "[data-fin-pase] li",
    dentro: "button",
    abierto: enElPase,
  },
  {
    lista: "Resumen, graves",
    preparar: async () => ({
      e: await escenario("otro", "Avisar al familiar", "ABCDE", false, true),
    }),
    llegar: resumen,
    renglon: "[data-atencion]",
    cae: '[data-atencion="graves"]',
    // Entra arriba de los que esperan cama.
    pasa: (e) => e.agravar(0),
    abierto: async (page) =>
      (await page.locator("dialog[open]").filter({ hasText: "Pacientes graves" }).count())
        ? "graves"
        : null,
  },
  {
    lista: "Resumen, en espera de cama",
    preparar: async () => ({
      e: await escenario("otro", "Avisar al familiar", "ABCDE", false, true),
    }),
    llegar: resumen,
    renglon: "[data-espera-asignar] li",
    dentro: "button",
    abierto: ficha,
  },
  {
    lista: "Resumen, preparar para mañana",
    preparar: () => conCirugia(1),
    llegar: async (page) => {
      await resumen(page);
      await abrirSeccion(page, "manana");
    },
    renglon: "[data-manana]",
    dentro: "header button",
    pasa: (_, quitar) => quitar!(0),
    abierto: ficha,
  },
  {
    lista: "Resumen, suspendidas",
    preparar: () => conCirugia(1, [2, 3, 4, 5]),
    llegar: async (page) => {
      await resumen(page);
      await abrirSeccion(page, "manana");
    },
    renglon: "[data-manana], [data-suspendida]",
    cae: "[data-suspendida]",
    pasa: (_, quitar) => quitar!(0),
    abierto: ficha,
  },
  {
    lista: "Resumen, programados",
    preparar: () => conCirugia(4),
    llegar: async (page) => {
      await resumen(page);
      await abrirSeccion(page, "programados");
    },
    renglon: "[data-dia] button",
    // La segunda: si se va la primera, el navegador a veces compensa y nada se mueve.
    pasa: (_, quitar) => quitar!(1),
    abierto: ficha,
  },
  { lista: "Asignados en Censo", llegar: censo, ...deLaFranja },
  { lista: "Asignados en Resumen", llegar: resumen, ...deLaFranja },
  {
    ...deLaFranja,
    lista: "Asignados en el modo pendientes",
    en: TODOS.slice(0, 2),
    llegar: async (page) => {
      await page.goto("/pendientes?vista=modo");
      await sinAvisoTardio(page);
      // Plegada: solo el título.
      const titulo = page.locator("[data-modo-telefono] [data-franja-asignados] > button");
      await esperarHidratacion(titulo);
      await titulo.click();
      await expect(page.locator(`${deLaFranja.renglon}:visible`).first()).toBeVisible();
    },
    abierto: fichaDelCenso,
  },
  {
    lista: "Egresados hoy",
    llegar: egresados,
    renglon: "li:has([data-deshacer-egreso]), tr:has([data-deshacer-egreso])",
    dentro: "[data-deshacer-egreso]",
    // Otra persona regresó a uno al censo.
    pasa: (e) =>
      psql(
        `update public.estancias set egreso_en = null, egreso_tipo = null where id = '${uuid(e.pacientes[1].id)}'`,
      ),
    abierto: async (page) => {
      const pregunta = page.getByRole("alertdialog").locator("visible=true").first();
      return (await pregunta.count())
        ? (/Paciente Prueba ([A-Z])/.exec(await pregunta.innerText())?.[1] ?? null)
        : null;
    },
  },
  {
    lista: "La lista junto a la ficha",
    llegar: conLaFicha,
    renglon: "[data-fila-tarjeta]",
    abierto: ficha,
  },
  {
    lista: "Pendientes por cama, la flecha a la ficha",
    en: TODOS.slice(0, 1),
    llegar: porCama,
    renglon: "[data-abrir-ficha]",
    // Se va la que se ve: la siguiente toma su lugar.
    pasa: (e) => e.egresar(0),
    abierto: fichaDelCenso,
  },
  {
    lista: "Pendientes por cama, los puntos",
    en: TODOS.slice(0, 1),
    llegar: porCama,
    renglon: '[aria-label^="Ir a cama"]',
    abierto: camaALaVista,
  },
  {
    lista: "Resultados del buscador",
    llegar: (page) => buscar(page),
    renglon: "[data-resultados-busqueda] li",
    dentro: "button",
    abierto: ficha,
  },
];

/** Con la pantalla trabada vale cuándo cayó el dedo, no cuándo lo atendió la app. */
const TRABADAS = ["Pase, riel de camas", "Asignados en Resumen", "Pendientes por cama, los puntos"];
/** Con el aparato lento el cambio tarda en pintarse: se cuenta desde que se ve. */
const LENTAS = [
  "Pase, riel de camas",
  "Resumen, preparar para mañana",
  "Pendientes por cama, los puntos",
];
for (const l of LISTAS)
  for (const [aparato, viewport] of l.en ?? TODOS)
    for (const [ms, trabada, tarda] of [
      ...MOMENTOS.map((ms) => [ms, 0, 0] as const),
      ...(TRABADAS.includes(l.lista)
        ? ([
            [450, 300, 0],
            [700, 300, 0],
          ] as const)
        : []),
      ...(LENTAS.includes(l.lista)
        ? ([
            [500, 0, 200],
            [700, 0, 200],
          ] as const)
        : []),
    ]) {
      const cuenta = ms > 600;
      medida(
        `${l.lista} en ${aparato}: otra persona la mueve${trabada ? " y la pantalla se traba" : tarda ? " y tarda en pintarse" : ""}; a los ${ms} ms el toque ${cuenta ? "sí cuenta" : "no abre a otro"}`,
        async ({ browser }) => {
          const { e, quitar } = l.preparar
            ? await l.preparar()
            : { e: await nuevo(), quitar: undefined };
          const page = await comoResidente(browser, e, viewport);
          await l.llegar(page, e);
          const antes = await l.abierto(page, e);
          await vigilar(page, l.renglon, l.dentro, l.cae, antes, tarda);
          if (l.renglon === deLaFranja.renglon) {
            // La completa otra persona: el primero que se ve.
            const texto = await page.locator(l.renglon).locator("visible=true").first().innerText();
            const letra = /Paciente Prueba ([A-Z])/.exec(texto)?.[1];
            const n = letra ? LETRAS.indexOf(letra) : Number(/\b30(\d)\b/.exec(texto)![1]) - 1;
            await e.resolver(n);
          } else await (l.pasa ?? ((e: Escenario) => e.egresar(1)))(e, quitar);
          const cae = await tocarTras(page, viewport, ms, { trabada });
          await page.waitForTimeout(2_000);
          expect(await l.abierto(page, e)).toBe(cuenta ? cae : antes);
          await page.context().close();
        },
      );
    }

// ── «Cama anterior / siguiente»: no se mueven, pero llevan a otra ────────────
for (const [aparato, viewport, boton, abierto] of [
  ["teléfono", TELEFONO, ["Cama anterior", "Cama siguiente"], camaALaVista],
  ["iPad", IPAD, ["Cama 302", "Cama 304"], camaElegida],
] as const)
  for (const lado of [0, 1] as const)
    for (const ms of MOMENTOS) {
      const cuenta = ms > 600;
      medida(
        `«Cama ${lado ? "siguiente" : "anterior"}» en ${aparato}: egresan a la de al lado; a los ${ms} ms el toque ${cuenta ? "sí cuenta" : "no lleva a otra"}`,
        async ({ browser }) => {
          const e = await nuevo();
          const page = await comoResidente(browser, e, viewport);
          await porCama(page);
          // En la tercera.
          const tercera =
            aparato === "iPad"
              ? page.locator("[data-elegir-grupo]").nth(2)
              : page.getByRole("button", { name: "Ir a cama 303" });
          await tercera.click();
          await expect.poll(() => abierto(page, e)).toBe("C");
          await page.waitForTimeout(2_500); // el canal ya escucha
          const c = (await page
            .getByRole("button", { name: boton[lado], exact: true })
            .boundingBox())!;
          const punto = [c.x + c.width / 2, c.y + c.height / 2] as const;
          await ponerMedidor(page);
          await page.evaluate(() => {
            const w = window as unknown as { cambio: number; aLos?: number; medidor: Medidor };
            window.addEventListener(
              "click",
              (ev) => {
                if (ev.isTrusted) w.aLos ??= w.medidor.aLos(ev);
              },
              true,
            );
            const camas = () =>
              document.querySelectorAll('[aria-label^="Ir a cama"], [data-elegir-grupo]').length;
            const habia = camas();
            w.cambio = 0;
            const mirar = () => {
              if (camas() !== habia) w.cambio = w.medidor.marcar();
              else requestAnimationFrame(mirar);
            };
            mirar();
          });
          await e.egresar(lado ? 3 : 1);
          await page.waitForFunction(
            (ms) => {
              const { cambio } = window as unknown as { cambio: number };
              return cambio && performance.now() - cambio >= ms;
            },
            ms,
            { polling: "raf", ...EN_VIVO },
          );
          await tocar(page, viewport, ...punto);
          const aLos = () =>
            page.evaluate(() => (window as unknown as { aLos?: number }).aLos ?? null);
          await expect.poll(aLos).not.toBeNull();
          exigirATiempo(ms, (await aLos())!);
          await page.waitForTimeout(1_500);
          expect(await abierto(page, e)).toBe(cuenta ? (lado ? "E" : "A") : "C");
          await page.context().close();
        },
      );
    }

// ── «Egresos de hoy»: lo que regresa quien mira ──────────────────────────────
const EGRESADOS = LISTAS.find((l) => l.lista === "Egresados hoy")!;
/** Cuatro egresados; al segundo lo egresó quien mira: «Deshacer» es de un toque. */
async function conUnoPropio(browser: Browser, v: Pantalla) {
  const e = await nuevo();
  const page = await comoResidente(browser, e, v);
  for (const n of [0, 1, 2, 3]) await e.egresar(n);
  psql(`begin; alter table public.estancias disable trigger estancia_egreso_sello;
    update public.estancias set egreso_registrado_por = (select id from public.personal
      where servicio_id = '${uuid(e.j.servicioId)}' and nombre_completo = '${e.j.residente}')
     where id = '${uuid(e.pacientes[1].id)}';
    alter table public.estancias enable trigger estancia_egreso_sello; commit`);
  await abrirEgresados(page);
  await expect(page.locator('[data-deshacer-egreso="directo"]:visible')).toHaveCount(1);
  await vigilar(page, EGRESADOS.renglon, EGRESADOS.dentro);
  return { e, page };
}
/** Quien mira regresa al suyo. Sin toque de verdad: la sonda apunta el primero, que es el que se mide. */
const regresarElSuyo = (page: Page) =>
  page
    .locator('[data-deshacer-egreso="directo"]:visible')
    .evaluate((b) => (b as HTMLButtonElement).click());

for (const [aparato, viewport] of [TODOS[0], TODOS[2]]) {
  for (const ms of [100, 400])
    medida(
      `Egresados hoy en ${aparato}: lo regresa quien mira; a los ${ms} ms el toque ${ms > 300 ? "sí cuenta" : "no abre a otro"}`,
      async ({ browser }) => {
        const { e, page } = await conUnoPropio(browser, viewport);
        await regresarElSuyo(page);
        const cae = await tocarTras(page, viewport, ms, { limite: ms > 300 ? undefined : 295 });
        await page.waitForTimeout(2_000);
        expect(await EGRESADOS.abierto(page, e)).toBe(ms > 300 ? cae : null);
        await page.context().close();
      },
    );

  for (const quien of ["quien mira", "otra persona"])
    test(`Egresados hoy en ${aparato}: lo regresa ${quien}; en cuanto «Deshacer» se ve listo, el toque cuenta`, async ({
      browser,
    }) => {
      const { e, page } = await conUnoPropio(browser, viewport);
      if (quien === "quien mira") await regresarElSuyo(page);
      else await EGRESADOS.pasa!(e);
      const cruce = await page
        .waitForFunction(
          () => {
            const { cruce } = (window as unknown as { sonda: Sonda }).sonda;
            const b =
              cruce &&
              document
                .elementFromPoint(cruce.x, cruce.y)
                ?.closest<HTMLButtonElement>("[data-deshacer-egreso]");
            return b && !b.disabled && getComputedStyle(b).opacity === "1" ? cruce : null;
          },
          undefined,
          { polling: "raf", ...EN_VIVO },
        )
        .then((h) => h.jsonValue());
      await tocar(page, viewport, cruce!.x, cruce!.y);
      await expect.poll(() => EGRESADOS.abierto(page, e)).toBe(cruce!.cae);
      await page.context().close();
    });
}

// ── Lo propio no espera ──────────────────────────────────────────────────────
async function tocarEn(page: Page, v: Pantalla, sel: string, n = 0) {
  const c = (await page.locator(sel).locator("visible=true").nth(n).boundingBox())!;
  await tocar(page, v, c.x + c.width / 2, c.y + c.height / 2);
}
const SEGUIDOS = [
  ["Pase, riel de camas", "iPad", IPAD, pase, "[data-cama-lista]", enElPase],
  ["Pase, riel de camas", "computadora", COMPUTADORA, pase, "[data-cama-lista]", enElPase],
  ["Pase, los puntos", "teléfono", TELEFONO, pase, "[data-punto]", enElPase],
  [
    "Pendientes, los puntos",
    "teléfono",
    TELEFONO,
    porCama,
    '[aria-label^="Ir a cama"]',
    camaALaVista,
  ],
  [
    "La lista junto a la ficha",
    "computadora",
    COMPUTADORA,
    conLaFicha,
    "[data-fila-tarjeta]",
    ficha,
  ],
] as const;
for (const [lista, aparato, viewport, llegar, sel, abierto] of SEGUIDOS)
  // 700: ya se acomodó lo de antes, y el toque es lo primero que se mide.
  for (const pausa of [60, 700])
    test(`${lista} en ${aparato}: escoger uno tras otro cada ${pausa} ms cuenta sin esperar`, async ({
      browser,
    }) => {
      const e = await nuevo();
      const page = await comoResidente(browser, e, viewport);
      await llegar(page, e);
      await page.waitForTimeout(1_500);
      for (const n of [1, 2, 4, 3, 1]) {
        await tocarEn(page, viewport, sel, n);
        await page.waitForTimeout(pausa);
        await expect
          .poll(() => abierto(page, e), { timeout: 400, intervals: [20] })
          .toBe(LETRAS[n]);
      }
      await page.context().close();
    });

for (const [aparato, viewport, sel, abierto] of [
  ["teléfono", TELEFONO, "[data-cama-siguiente]", camaALaVista],
  ["iPad", IPAD, "[data-cama-vecina]", camaElegida],
] as const)
  test(`«Cama siguiente» en ${aparato}: varias veces seguidas cuentan todas`, async ({
    browser,
  }) => {
    const e = await nuevo();
    const page = await comoResidente(browser, e, viewport);
    await porCama(page);
    await page.waitForTimeout(1_500);
    for (let n = 1; n < 6; n++) {
      // En el iPad, el último de los dos es «siguiente».
      const cuantos = await page.locator(sel).locator("visible=true").count();
      await tocarEn(page, viewport, sel, cuantos - 1);
      await page.waitForTimeout(60);
    }
    await expect.poll(() => abierto(page, e)).toBe("F");
    await page.context().close();
  });

test("Pendientes en teléfono: deslizar a otra cama no frena los puntos ni las flechas", async ({
  browser,
}) => {
  const e = await nuevo();
  const page = await comoResidente(browser, e, TELEFONO);
  await porCama(page);
  await page.waitForTimeout(1_500);
  const cdp = await page.context().newCDPSession(page);
  const deslizar = async () => {
    const dedo = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: x === undefined ? [] : [{ x, y: 450 }],
      });
    await dedo("touchStart", 330);
    for (let x = 330; x > 60; x -= 18) await dedo("touchMove", x);
    await dedo("touchEnd");
  };
  await deslizar();
  await expect.poll(() => camaALaVista(page, e), { intervals: [20] }).toBe("B");
  await tocarEn(page, TELEFONO, '[aria-label^="Ir a cama"]', 4);
  await expect.poll(() => camaALaVista(page, e), { timeout: 1_500 }).toBe("E");
  await tocarEn(page, TELEFONO, '[aria-label="Cama anterior"]');
  await expect.poll(() => camaALaVista(page, e), { timeout: 1_500 }).toBe("D");
  await page.context().close();
});

for (const [aparato, viewport] of TODOS)
  test(`Resultados del buscador en ${aparato}: escribir y tocar cuenta`, async ({ browser }) => {
    const e = await nuevo();
    const page = await comoResidente(browser, e, viewport);
    await buscar(page, "30");
    await page.keyboard.type("4");
    const filas = page.locator("[data-resultados-busqueda] li");
    await expect(filas).toHaveCount(1);
    await page.waitForTimeout(320);
    await tocarEn(page, viewport, "[data-resultados-busqueda] li button");
    await expect.poll(() => ficha(page, e)).toBe("D");
    await page.context().close();
  });
