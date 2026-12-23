import { expect, test, type Locator, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  capturar,
  chip,
  clienteJefe,
  entrarJefe,
  quieto,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { recortes } from "./apoyo/recortes";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * «Fuera de turno» en Mi servicio: ninguna cirugía del servicio queda sin verse, en computadora
 * (1366), plegable (820) y teléfono (390), claro y oscuro, en Semana, Día y Mes:
 *  - la que no tiene turno (empieza a las 07:15, entre el nocturno y el matutino);
 *  - la ya operada en un turno que la sala dejó de abrir después (con la función de la app);
 *  - la de la colegiada sin turno.
 * Tocarla abre su ficha; sin ninguna, no hay franja. Datos ficticios: todo se siembra en la semana
 * que viene y en la pasada de la unidad, a horas fijas; nada depende de la hora ni del día.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.describe.configure({ mode: "serial" });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

let e: Escenario;
let sinTurno: string;
let turnoCerrado: string;
let colegiada: string;
let miercoles: string;
let viernesPasado: string;

/** Una programación viva a una hora fija del día (minutos desde medianoche, en la zona de la unidad). */
function sembrar(d: {
  cx: string;
  sala: string;
  dia: string;
  inicio: number;
  fin: number;
  turno: "matutino" | null;
  origen: "mi_servicio" | "apartado";
  operada?: boolean;
}): string {
  const instante = (min: number) =>
    `('${d.dia}'::timestamp + interval '${min} minutes') at time zone app.zona_horaria_unidad('${e.unidadId}')`;
  const id = uuid(
    psql(`insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id,
            fecha, turno, inicio, fin, cirugia_id, estado, espacio, origen, colocada_en, colocada_por)
          values ('${e.unidadId}', '${e.servicioId}', '${e.sh}', '${d.sala}', '${d.dia}',
            ${d.turno ? `'${d.turno}'` : "null"}, ${instante(d.inicio)}, ${instante(d.fin)}, '${d.cx}',
            'programada', ${d.turno ? 1 : "null"}, '${d.origen}', now() - interval '9 days', '${e.jefePersonal}')
          returning id`),
  );
  psql(`update public.cirugias set estado = '${d.operada ? "realizada" : "programada"}',
          programacion_actual_id = '${id}' where id = '${d.cx}'`);
  return id;
}

test.beforeAll(async () => {
  e = await sembrarMiServicio();
  miercoles = e.dia(2);
  viernesPasado = e.dia(-10); // el de la semana antes de hoy: siempre ya pasó
  sinTurno = sembrar({
    cx: e.cx.karla,
    sala: e.sala1,
    dia: miercoles,
    inicio: 435,
    fin: 495,
    turno: null,
    origen: "mi_servicio",
  });
  colegiada = sembrar({
    cx: e.cx.pedro,
    sala: e.sala3,
    dia: miercoles,
    inicio: 435,
    fin: 495,
    turno: null,
    origen: "apartado",
  });
  turnoCerrado = sembrar({
    cx: e.cx.maria,
    sala: e.sala2,
    dia: viernesPasado,
    inicio: 480,
    fin: 600,
    turno: "matutino",
    origen: "mi_servicio",
    operada: true,
  });
  // Después, el jefe deja de abrir los viernes la Sala 2 (la base solo cuida lo de hoy en adelante).
  const jefe = await clienteJefe(e.j);
  const { error } = await jefe.schema("app").rpc("fn_mesa_guardar_dias_sala", {
    p_sala: e.sala2,
    p_abiertos: [1, 2, 3, 4].map((dia) => ({ dia, turno: "matutino" })),
  } as never);
  expect(error).toBeNull();
});

const ANCHOS = [
  { nombre: "computadora", width: 1366, height: 800 },
  { nombre: "plegable", width: 820, height: 1000 },
  { nombre: "telefono", width: 390, height: 844 },
] as const;

/** A la vista de verdad: pintada y al frente (no tapada ni fuera del calendario que se desplaza). */
async function seVe(l: Locator) {
  await expect(l).toHaveCount(1);
  await expect(l).toBeVisible({ timeout: 30_000 });
  await l.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
  await expect
    .poll(() =>
      l.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!x && el.contains(x);
      }),
    )
    .toBe(true);
}

async function sana(page: Page, nombre: string) {
  await quieto(page);
  expect(await colisiones(page, "[data-ms]"), `${nombre}: encimado`).toEqual([]);
  expect(await recortes(page, "[data-ms]"), `${nombre}: recortado`).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
    `${nombre}: la página no se desplaza de lado`,
  ).toBeLessThanOrEqual(0);
}

const franja = (page: Page) =>
  page.locator("[data-ms]").getByText("Fuera de turno", { exact: true });

for (const a of ANCHOS)
  for (const tema of ["light", "dark"] as const)
    test.describe(`${a.nombre} ${a.width} (${tema})`, () => {
      test.use({ viewport: { width: a.width, height: a.height }, colorScheme: tema });

      test("Semana, Día y Mes: se ven, se cuentan y abren su ficha", async ({ page }) => {
        await entrarJefe(page, e.j);
        const ir = async (vista: string, dia: string) => {
          await page.goto(`/quirofano?vista=${vista}&fecha=${dia}`);
          await expect(page.locator(`[data-ms][data-ms-vista='${vista}']`)).toBeVisible({
            timeout: 30_000,
          });
        };
        const deColegiada = page.locator(
          `:is([data-ms-colegiada='${colegiada}'], [data-ms-franja='${colegiada}'], .mst-col[href]:has-text("Pedro Ek"))`,
        );
        for (const vista of ["semana", "dia"]) {
          await ir(vista, miercoles);
          await seVe(chip(page, sinTurno));
          await expect(franja(page)).toHaveCount(1);
          await seVe(deColegiada);
          await seVe(chip(page, sinTurno));
          await sana(page, `${a.nombre} ${vista}`);
          await capturar(page, `fuera-${a.nombre}-${tema}-${vista}`);
          await ir(vista, viernesPasado);
          await seVe(chip(page, turnoCerrado));
          await expect(franja(page)).toHaveCount(1);
          await sana(page, `${a.nombre} ${vista} (turno cerrado)`);
          await capturar(page, `fuera-${a.nombre}-${tema}-${vista}-cerrado`);
        }
        // Tocarla abre su ficha.
        await ir("dia", miercoles);
        await seVe(chip(page, sinTurno));
        await chip(page, sinTurno).click();
        const ficha = page.locator(`[data-ms-ficha='${sinTurno}']`);
        await expect(ficha).toBeVisible();
        await expect(page.locator("dialog[open]").filter({ has: ficha })).toContainText(
          "Karla Puc",
        );
        // El Mes la cuenta (y en el teléfono, además, la lista del día la pinta).
        await ir("mes", miercoles);
        if (a.nombre === "telefono") {
          await seVe(chip(page, sinTurno));
        } else {
          const dia = page.locator(
            `:is([data-ms-mes-dia='${miercoles}'], [data-fecha='${miercoles}'])`,
          );
          await expect(dia).toBeVisible({ timeout: 30_000 });
          await expect(dia).toHaveAttribute("aria-label", /2 cirugías/);
        }
        await sana(page, `${a.nombre} mes`);
        await capturar(page, `fuera-${a.nombre}-${tema}-mes`);
        // Un día sin ninguna no lleva franja.
        await ir("dia", e.dia(0));
        await expect(chip(page, e.prog.ana)).toBeVisible({ timeout: 30_000 });
        await expect(franja(page)).toHaveCount(0);
      });
    });

test("Computadora: el día la cuenta y «Quitar la fecha» la regresa a la cola", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 });
  await entrarJefe(page, e.j);
  await page.goto(`/quirofano?vista=semana&fecha=${miercoles}`);
  await seVe(chip(page, sinTurno));
  // José (Sala 1, vespertino) y la de fuera de turno.
  await expect(page.locator(`[data-ms-dia='${miercoles}']`)).toContainText("2 cirugías");
  await chip(page, sinTurno).click();
  await page.locator("[data-ms-desprogramar]").click();
  await expect(chip(page, sinTurno)).toHaveCount(0);
  await expect
    .poll(() => psql(`select estado from public.cirugias where id = '${e.cx.karla}'`))
    .toBe("en_cola");
  await expect(franja(page)).toHaveCount(0);
  await expect(page.locator(`[data-ms-dia='${miercoles}']`)).toContainText("1 cirugía");
});
