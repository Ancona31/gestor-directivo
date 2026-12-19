import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { digitoVerificadorNss } from "../src/lib/dominio/nss";
import { colisiones } from "./apoyo/colisiones";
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
  sembrarPersonas,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * E4B · El tablero colegiado (quirofano-colegiada.md §4–§7; maqueta aprobada
 * docs/maquetas/quirofano-colegiada.html; el jefe, 16 dic: el mismo lenguaje de «Mi servicio»).
 *  1. Cero colisiones con datos pesados: siete salas (una con nombre largo), muchos servicios
 *     distintos, nombres, diagnósticos y operaciones largos, sangre y material, varias cirugías por
 *     turno, a 1440, 1280 y 390, claro y oscuro, Semana y Día, con el cajón de la junta abierto y
 *     cerrado y los filtros; recorriendo TODO el tablero (de lado y hacia abajo).
 *  2. El moderador suelta una cirugía encima de otra: «Intercambiar las dos» (lo hace la base, todo
 *     o nada) y toca un hueco: «Agregar cirugía» con el formulario corto.
 * Datos ficticios. Nada depende de la hora: todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(300_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
const fecha = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`fecha inválida: ${v}`);
  return v;
};
const nssFicticio = () => `98${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

interface Escenario {
  j: Jefatura;
  unidadId: string;
  /** Lunes de la semana que viene. */
  lunes: string;
  salas: string[];
  servicios: { id: string; abreviatura: string }[];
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

const NOMBRES = [
  "María de los Ángeles Concepción Hernández Villanueva",
  "José Guadalupe Bartolomé Chuc Canché Escalante",
  "Ana Sofía Guadalupe Pech Tzuc de la Cruz Montalvo",
  "Bartolomé Eustaquio Hernández de la Concepción",
  "Luis Chan",
  "Rosa May Kú",
];
const OPERACIONES = [
  "Colecistectomía laparoscópica con exploración de vías biliares y colangiografía transoperatoria",
  "Histerectomía total abdominal con salpingooforectomía bilateral",
  "Nefrolitotomía percutánea",
  "Facoemulsificación con implante de lente intraocular plegable",
];

/**
 * El jefe (Ortopedia, anfitrión y moderador de fábrica) estrena el quirófano con siete salas: la 1
 * fija de Ortopedia y las demás colegiadas; luego, como moderador, carga con el formulario corto
 * muchas cirugías de muchos servicios (dos o tres por turno) en la semana que viene.
 */
async function sembrar(pesados = true): Promise<Escenario> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  const jefe = await clienteJefe(j);
  const salas: string[] = [];
  const nombres = [
    "Sala 1",
    "Sala 2",
    "Sala 3",
    "Sala 4",
    "Sala 5",
    "Sala 6",
    "Quirófano de Cirugía Pediátrica Neonatal",
  ];
  for (const [i, nombre] of nombres.entries()) {
    const ort = i === 0;
    const { data, error } = await jefe.schema("app").rpc("fn_guardar_sala", {
      p_sala: null as unknown as string,
      p_datos: {
        nombre,
        turnos: ["matutino", "vespertino"],
        ...(ort
          ? {
              fija: psql(`select id from public.servicios_hospital
                           where unidad_id = '${unidadId}' and servicio_argus_id = '${servicioId}'`),
            }
          : {}),
      },
      p_version: null as unknown as number,
    });
    expect(error).toBeNull();
    salas.push(uuid(String(data)));
  }
  const servicios = psql(
    `select string_agg(id || ':' || abreviatura, ',' order by nombre) from public.servicios_hospital
      where unidad_id = '${unidadId}' and quitado_en is null and opera and servicio_argus_id is null`,
  )
    .split(",")
    .map((x) => {
      const [id, abreviatura] = x.split(":");
      return { id: uuid(id), abreviatura };
    });
  const hoy = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}')`));
  const lunes = fecha(psql(`select app.lunes_de('${hoy}'::date) + 7`));
  const e: Escenario = { j, unidadId, lunes, salas, servicios };
  if (!pesados) return e;
  let k = 0;
  for (let d = 0; d < 5; d++) {
    const dia = fecha(psql(`select '${lunes}'::date + ${d}`));
    for (const [s, sala] of salas.slice(1).entries())
      for (const [minuto, dur] of (s + d) % 2
        ? [
            [480, 90],
            [600, 120],
            [840, 150],
          ]
        : [
            [480, 120],
            [900, 90],
          ]) {
        const sv = e.servicios[k % e.servicios.length];
        const n = k++;
        const { data: inicio } = await jefe
          .schema("app")
          .rpc("instante_quirofano", { p_fecha: dia, p_minuto: minuto });
        const { error } = await jefe.schema("app").rpc("fn_cargar_colegiada", {
          p_cirugia: {
            servicio_hospital_id: sv.id,
            paciente: `${NOMBRES[n % NOMBRES.length]} ${n}`,
            nss: nssFicticio(),
            agregado: "1F1980OR",
            edad: 30 + (n % 50),
            diagnostico_cie10: "K80.2",
            diagnostico: "Colecistitis crónica litiásica agudizada con datos de colangitis",
            procedimiento_cie9: "51.23",
            procedimiento: OPERACIONES[n % OPERACIONES.length],
            cirujano: "Dr. Cirujano de Prueba Con Nombre Largo",
            duracion_min: dur,
            material: n % 3 === 0,
            material_texto: n % 3 === 0 ? "Engrapadora lineal cortante y cargas" : null,
            sangre: n % 2 ? { paquetes: 2, tipo: n % 4 ? "O-" : "sin_tipificar" } : null,
          },
          p_sala: sala,
          p_inicio: String(inicio),
          p_clave: randomUUID(),
        });
        expect(error).toBeNull();
      }
  }
  // La junta con datos: el ciclo de la semana que viene (en la carga) y el de esta semana ya
  // cerrado, con un compromiso por revisar; compromisos largos y una suspendida anotada a mano.
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en,
                                             limite_en, cerrada_en, cerrada_por)
        select '${unidadId}', '${servicioId}', j.id, '${lunes}'::date - 7, daterange('${lunes}'::date - 7, '${lunes}'::date),
               now() - interval '9 days', now() - interval '8 days', now() - interval '8 days' + interval '3 hours',
               now() - interval '8 days' + interval '1 hour', (select id from public.personal where servicio_id = '${servicioId}' and tipo = 'jefe' limit 1)
          from public.colegiada_juntas j where j.unidad_id = '${unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, semana) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en,
              cerrada_en = excluded.cerrada_en, cerrada_por = excluded.cerrada_por;
        insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${unidadId}', '${servicioId}', j.id, '${lunes}'::date, daterange('${lunes}'::date, '${lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, semana) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en;`);
  const ciclo = uuid(
    psql(
      `select id from public.colegiada_ciclos where unidad_id = '${unidadId}' and rango @> '${lunes}'::date`,
    ),
  );
  const anterior = psql(
    `select id from public.colegiada_ciclos where unidad_id = '${unidadId}' and rango @> ('${lunes}'::date - 7)`,
  );
  if (anterior)
    psql(`insert into public.colegiada_compromisos (unidad_id, servicio_id, ciclo_id, responsable_servicio_hospital_id, texto, para_fecha)
          values ('${unidadId}', '${servicioId}', '${uuid(anterior)}', '${e.servicios[0].id}',
                  'Tener lista la torre de laparoscopía con su segunda fuente de luz', '${lunes}'::date - 3)`);
  const prog = psql(
    `select id from public.programaciones_quirofano where unidad_id = '${unidadId}' and liberada_en is null order by inicio limit 1`,
  );
  for (const [i, texto] of [
    "Material listo",
    "Sangre disponible: dos paquetes O negativo cruzados el día anterior",
    "Cama de terapia intensiva posquirúrgica reservada para el paciente",
  ].entries()) {
    const { error } = await jefe.schema("app").rpc("fn_guardar_compromiso", {
      p_compromiso: null as unknown as string,
      p_datos: {
        ciclo_id: ciclo,
        responsable_servicio_hospital_id: e.servicios[i + 1].id,
        texto,
        ...(i === 0 && prog ? { programacion_id: uuid(prog) } : { para_fecha: lunes }),
      },
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
  }
  const { error: eSus } = await jefe.schema("app").rpc("fn_anotar_suspendida", {
    p_ciclo: ciclo,
    p_datos: {
      servicio_hospital_id: e.servicios[2].id,
      paciente: "Bartolomé Eustaquio Hernández de la Concepción",
      operacion: OPERACIONES[0],
      causa: "Falta de tiempo quirúrgico",
    },
    p_clave: randomUUID(),
  });
  expect(eSus).toBeNull();
  return e;
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.context().clearCookies();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

const tablero = (page: Page) => page.locator("[data-tablero]");
const cajon = (page: Page) => page.locator("[data-cajon]");

async function filtroMarco(page: Page) {
  const marco =
    (await page
      .locator('nav[aria-label="Secciones"]')
      .textContent()
      .catch(() => null)) ?? "";
  const sin = (x: string) => x.replace(/[\s·]+/g, "");
  return (f: string) => {
    const t = /«(.+)»/.exec(f)?.[1];
    return !(t && !f.startsWith("encimados") && sin(marco).includes(sin(t)));
  };
}

/** Recorre el tablero por dentro, una pantalla a la vez, y busca choques en lo que se ve. */
async function sinChoques(page: Page, donde: string) {
  const deja = await filtroMarco(page);
  const pasos = await tablero(page).evaluate((el) => {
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
    await tablero(page).evaluate((el, [a, b]) => el.scrollTo(a, b), [x, y] as const);
    await page.waitForTimeout(60);
    const f = (await colisiones(page)).filter(deja);
    expect(f, `${donde} · desplazado ${x},${y}`).toEqual([]);
  }
  await tablero(page).evaluate((el) => el.scrollTo(0, 0));
  const fuera = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const malos = [...document.querySelectorAll<HTMLElement>(".qy-barra button, .qy-barra a")]
      .filter((x) => {
        const r = x.getBoundingClientRect();
        return r.width > 2 && (r.right > w + 1 || r.left < -1);
      })
      .map((x) => x.textContent?.trim().slice(0, 30));
    return { ancho: document.documentElement.scrollWidth > w + 1, malos };
  });
  expect(fuera, donde).toEqual({ ancho: false, malos: [] });
}

test.describe("tablero colegiado: cero colisiones con datos pesados", () => {
  test.setTimeout(900_000);

  test("moderador: 1440, 1280 y 390, claro y oscuro, Semana y Día, junta y filtros", async ({
    page,
  }) => {
    const e = await sembrar();
    await entrarJefe(page, e.j);
    for (const vista of ["semana", "dia"] as const) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/quirofano/colegiada?vista=${vista}&fecha=${e.lunes}`);
      await expect(page.getByRole("heading", { level: 1, name: "Colegiada" })).toBeVisible();
      await expect(tablero(page)).toBeVisible();
      // Todas las salas del hospital, con lo de otros servicios (su abreviatura identifica).
      await expect(page.locator("[data-servicio]").first()).toBeVisible();
      for (const ancho of [1440, 1280, 390])
        for (const tema of ["light", "dark"] as const) {
          await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
          await page.emulateMedia({ colorScheme: tema });
          await page.waitForTimeout(250);
          const donde = `${vista} · ${ancho} · ${tema}`;
          await sinChoques(page, `${donde} · cajón cerrado`);
          // La junta en su cajón: cada pestaña sin choques.
          await page.locator("[data-boton-junta]").filter({ visible: true }).first().click();
          await expect(cajon(page)).toHaveAttribute("data-abierto", "");
          await page.waitForTimeout(380);
          // Las cuatro listas caben enteras en el cajón (nada recortado por su borde).
          const sale = await page.evaluate(() => {
            const c = document.querySelector("[data-cajon]")!.getBoundingClientRect();
            return [...document.querySelectorAll("[data-panel-junta] .qx-tabs button")]
              .map((b) => b.getBoundingClientRect())
              .some((r) => r.right > c.right + 0.5 || r.left < c.left - 0.5);
          });
          expect(sale, `${donde} · pestañas de la junta`).toBe(false);
          for (const pestana of [/^Compromisos/, /^Asistentes/, /^Pendientes/, /^Solicitudes/]) {
            await cajon(page).getByRole("button", { name: pestana }).click();
            expect(await colisiones(page, "[data-cajon]"), `${donde} · junta ${pestana}`).toEqual(
              [],
            );
          }
          await cajon(page).locator("[data-ocultar-cajon]").click();
          await expect(cajon(page)).not.toHaveAttribute("data-abierto", "");
          await page.waitForTimeout(380);
        }
      // Filtros: «Resaltar» no aplica al moderador sin servicio propio en la colegiada; servicio y
      // sala sí. La hoja de filtros sin choques.
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.locator("[data-boton-filtros]").click();
      await expect(page.locator("[data-filtros-colegiada]")).toBeVisible();
      expect(await colisiones(page)).toEqual([]);
      await page.getByLabel("Sala", { exact: true }).selectOption({ index: 7 });
      await page.getByRole("button", { name: "Listo" }).click();
      await expect(page.locator("[data-filtros-colegiada]")).toBeHidden();
      await page.waitForTimeout(300);
      await sinChoques(page, `${vista} · una sala`);
    }
    await page.emulateMedia({ colorScheme: "light" });
  });
});

test.describe("tablero colegiado: el moderador mueve y agrega", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("soltar encima de otra: «Intercambiar las dos»; tocar un hueco: formulario corto", async ({
    page,
  }) => {
    const e = await sembrar(false);
    const jefe = await clienteJefe(e.j);
    const cargar = async (sala: string, minuto: number, paciente: string, sv: number) => {
      const { data: inicio } = await jefe
        .schema("app")
        .rpc("instante_quirofano", { p_fecha: e.lunes, p_minuto: minuto });
      const { data, error } = await jefe.schema("app").rpc("fn_cargar_colegiada", {
        p_cirugia: {
          servicio_hospital_id: e.servicios[sv].id,
          paciente,
          nss: nssFicticio(),
          agregado: "1F1980OR",
          edad: 40,
          diagnostico_cie10: "K80.2",
          diagnostico: "Colecistitis",
          procedimiento_cie9: "51.23",
          procedimiento: "Colecistectomía",
          cirujano: "Dr. Prueba",
          duracion_min: 90,
        },
        p_sala: sala,
        p_inicio: String(inicio),
        p_clave: randomUUID(),
      });
      expect(error).toBeNull();
      return uuid(String((data as { programacion_id: string }).programacion_id));
    };
    const a = await cargar(e.salas[1], 480, "Paciente Prueba Uno", 0);
    const b = await cargar(e.salas[2], 600, "Paciente Prueba Dos", 1);
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano/colegiada?vista=dia&fecha=${e.lunes}`);
    await expect(tablero(page)).toBeVisible();
    // Arrastrar la de la Sala 2 encima de la de la Sala 3.
    const desde = page.locator(`[data-cirugia="${a}"]`);
    const hasta = page.locator(`[data-cirugia="${b}"]`);
    await desde.scrollIntoViewIfNeeded();
    const p0 = (await desde.boundingBox())!;
    await page.mouse.move(p0.x + p0.width / 2, p0.y + 20);
    await page.mouse.down();
    await page.mouse.move(p0.x + p0.width / 2 + 14, p0.y + 30, { steps: 4 });
    await expect(page.locator(".qx-copia")).toBeVisible();
    const p1 = (await hasta.boundingBox())!;
    await page.mouse.move(p1.x + p1.width / 2, p1.y + p1.height / 2, { steps: 14 });
    await page.mouse.up();
    await page.getByRole("button", { name: "Intercambiar las dos" }).click();
    await expect
      .poll(() =>
        psql(`select (select sala_id from public.programaciones_quirofano where id = '${a}') = '${e.salas[2]}'
                 and (select sala_id from public.programaciones_quirofano where id = '${b}') = '${e.salas[1]}'`),
      )
      .toBe("t");
    // Tocar un hueco libre: «Agregar cirugía» con el formulario corto (el moderador elige servicio).
    await page.reload();
    await expect(tablero(page)).toBeVisible();
    await page.locator("button[data-hueco]").first().click();
    await expect(page.locator("[data-hoja-cargar]")).toBeVisible();
    await expect(page.getByLabel("Servicio que opera")).toBeVisible();
    expect(await colisiones(page)).toEqual([]);
  });
});

/** El ciclo de la semana que viene, en la carga (la gente de la colegiada agrega en ella). */
function cicloEnCarga(e: Escenario) {
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${e.unidadId}', '${uuid(e.j.servicioId)}', j.id, '${e.lunes}'::date,
               daterange('${e.lunes}'::date, '${e.lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, semana) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en;`);
}

/**
 * «Agregar cirugía» con el formulario corto hasta guardar: el buscador CIE-9 da resultados por
 * nombre («artroplastia») y por código («79.35»), se elige uno y la cirugía queda con él. Sin
 * choques con los resultados abiertos.
 */
async function agregarConElFormularioCorto(page: Page, e: Escenario, paciente: string) {
  const hueco = page.locator(`button[data-hueco^="${e.lunes}|${e.salas[2]}|matutino|"]`).first();
  await hueco.scrollIntoViewIfNeeded();
  await hueco.click();
  const hoja = page.locator("[data-hoja-cargar]");
  await expect(hoja).toBeVisible();
  await hoja.getByRole("group", { name: "Tiempo de sala" }).getByRole("button").nth(3).click();
  await hoja.getByLabel("Nombre del paciente").fill(paciente);
  // NSS con su verificador (opcional): se acepta y a la base van los 10.
  const diez = nssFicticio();
  await hoja.getByLabel("NSS").fill(diez + digitoVerificadorNss(diez));
  await expect(hoja.getByText("Verificador correcto")).toBeVisible();
  await hoja.getByLabel("Agregado").fill("1F1980OR");
  await hoja.getByLabel("Edad").fill("44");
  const dx = hoja.locator('[data-buscador-cie="cie10"] input[role="combobox"]');
  await dx.fill("S72");
  await hoja.getByRole("listbox", { name: "Opciones CIE-10" }).getByRole("option").first().click();
  // 1136: el complemento es obligatorio.
  await hoja
    .locator('[data-buscador-cie="cie10"]')
    .getByLabel("Complemento")
    .fill("Fractura de cadera izquierda de prueba");
  // La operación: por nombre…
  // Para mirar choques, el buscador arriba de la hoja: nada queda cortado a medias por el borde
  // del cuerpo que se desplaza (eso no es un choque). Si el cuerpo ya no baja más (pocos resultados
  // debajo), el buscador no llega arriba y el borde cae donde caiga según el ancho de la fuente:
  // con la del CI cortaba por la mitad el título «Diagnóstico y operación», que por un par de
  // píxeles contaba como visible y «encimado» con la fecha del encabezado de la hoja (en pantalla
  // no se tocan: el cuerpo recorta). Ahí se sube lo justo para que esa línea se vea entera.
  const buscadorArriba = () =>
    hoja.locator('[data-buscador-cie="cie9"]').evaluate((el) => {
      el.scrollIntoView({ block: "start" });
      let cuerpo = el.parentElement;
      while (cuerpo && !/auto|scroll/.test(getComputedStyle(cuerpo).overflowY))
        cuerpo = cuerpo.parentElement;
      if (!cuerpo) return;
      const borde = cuerpo.getBoundingClientRect().top;
      let arriba = borde;
      for (const x of cuerpo.querySelectorAll<HTMLElement>("*")) {
        const conTexto = [...x.childNodes].some(
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
        );
        if (!conTexto) continue;
        const r = x.getBoundingClientRect();
        if (r.top < borde && r.bottom > borde) arriba = Math.min(arriba, r.top);
      }
      cuerpo.scrollTop -= Math.ceil(borde - arriba);
    });
  const op = hoja.locator('[data-buscador-cie="cie9"] input[role="combobox"]');
  const opciones = hoja.getByRole("listbox", { name: "Opciones CIE-9" }).getByRole("option");
  await op.fill("artroplastia");
  await expect(opciones.first()).toBeVisible({ timeout: 15_000 });
  await expect(hoja.getByText("Sin resultados en CIE-9.")).toHaveCount(0);
  await buscadorArriba();
  expect(await colisiones(page)).toEqual([]);
  // …y por código; se elige ese.
  await op.fill("79.35");
  const rafi = hoja
    .getByRole("listbox", { name: "Opciones CIE-9" })
    .locator('[data-codigo="79.35"]');
  await expect(rafi).toBeVisible({ timeout: 15_000 });
  await buscadorArriba();
  expect(await colisiones(page)).toEqual([]);
  await rafi.click();
  // 1134: el código con su nombre del catálogo y el complemento vacío (lo tecleado era un código:
  // no se ofrece).
  const bloqueOp = hoja.locator('[data-buscador-cie="cie9"]');
  await expect(bloqueOp.locator("[data-nombre-catalogo]")).toHaveText(
    "Reducción abierta de fractura con fijación interna, fémur",
  );
  await expect(bloqueOp.getByLabel("Complemento")).toHaveValue("");
  await expect(bloqueOp.locator("[data-resto-complemento]")).toHaveCount(0);
  // Sin complemento no se carga (1136); con él, sí.
  await hoja.getByLabel("Cirujano").fill("Dr. Cirujano de Prueba");
  await expect(hoja.locator("[data-cargar-colegiada]")).toBeDisabled();
  await bloqueOp.getByLabel("Complemento").fill("RAFI de fémur con placa de prueba");
  expect(await colisiones(page)).toEqual([]);
  await hoja.locator("[data-cargar-colegiada]").click();
  await expect(hoja).toBeHidden({ timeout: 15_000 });
  await expect
    .poll(() =>
      psql(`select coalesce(max(o.procedimiento_cie9), '')
              from public.cirugias_otros_servicios o
              join public.programaciones_quirofano p on p.cirugia_otro_id = o.id and p.liberada_en is null
             where o.unidad_id = '${e.unidadId}' and o.paciente_nombre = '${paciente}'`),
    )
    .toBe("79.35");
  // En la base: código y complemento (el nombre del catálogo no se copia).
  expect(
    psql(`select coalesce(o.diagnostico_texto, '∅') || '|' || coalesce(o.procedimiento_texto, '∅')
            from public.cirugias_otros_servicios o
           where o.unidad_id = '${e.unidadId}' and o.paciente_nombre = '${paciente}'`),
  ).toBe("Fractura de cadera izquierda de prueba|RAFI de fémur con placa de prueba");
}

test.describe("formulario corto: el buscador de operaciones para quien no es jefe", () => {
  test("el médico de la colegiada (PIN, 390) y el moderador sin jefatura (cuenta, 1440)", async ({
    browser,
  }) => {
    const e = await sembrar(false);
    cicloEnCarga(e);
    const servicioId = uuid(e.j.servicioId);
    // El médico de la colegiada, de un servicio del hospital que opera, con su PIN.
    const origen = psql(
      `select nombre from public.servicios_hospital where id = '${e.servicios[0].id}'`,
    );
    const nombre = `Dra. Colegiada Buscador ${randomUUID().slice(0, 6)}`;
    const persona = uuid(
      psql(`with p as (
              insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
              values ('${e.unidadId}', '${servicioId}', 'colegiada_medico', '${nombre}')
              returning id, unidad_id, servicio_id, tipo)
            insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
            select id, unidad_id, servicio_id, tipo, '${origen.replace(/'/g, "''")}' from p
            returning personal_id`),
    );
    darPin(persona, PIN_DE_PRUEBA);
    const tel = await browser.newContext({
      viewport: { width: 390, height: 844 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const pt = await tel.newPage();
    await abrirHospital(pt, sembrarHospital(servicioId));
    await elegirNombre(pt, nombre, "colegiada buscador");
    await escribirPin(pt, PIN_DE_PRUEBA);
    await pt.getByRole("button", { name: "Empezar" }).click();
    await expect(pt).toHaveURL(/\/colegiada$/);
    await pt.goto(`/colegiada/tablero?vista=dia&fecha=${e.lunes}`);
    await expect(tablero(pt)).toBeVisible();
    await agregarConElFormularioCorto(pt, e, "Paciente Buscador Colegiada");
    await tel.close();

    // El moderador sin jefatura: un médico de base del anfitrión con su cuenta, nombrado moderador.
    const medico = await idDe(servicioId, e.j.medicos[0]!);
    const correo = `moderador-${randomUUID().slice(0, 8)}@ejemplo.test`;
    const contrasena = `Prueba-${randomUUID().slice(0, 12)}`;
    const { data, error } = await clienteDePruebas().auth.admin.createUser({
      email: correo,
      password: contrasena,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`cuenta del moderador: ${error?.message}`);
    psql(`update public.personal set auth_user_id = '${uuid(data.user.id)}' where id = '${medico}';
          insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
          values ('${e.unidadId}', '${servicioId}', '${medico}', '${servicioId}')`);
    const esc = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const pm = await esc.newPage();
    await pm.goto("/entrar");
    await pm.getByLabel("Correo").fill(correo);
    await pm.getByLabel("Contraseña").fill(contrasena);
    await pm.getByRole("button", { name: "Entrar" }).click();
    await expect(pm).toHaveURL(/\/colegiada$/);
    await pm.goto(`/colegiada/tablero?vista=dia&fecha=${e.lunes}`);
    await expect(tablero(pm)).toBeVisible();
    await agregarConElFormularioCorto(pm, e, "Paciente Buscador Moderador");
    await esc.close();
  });
});

test.describe("«Mi servicio»: el mismo control para el jefe", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("soltar encima de otra en su sala: «Recorrer las siguientes»", async ({ page }) => {
    const e = await sembrar(false);
    const jefe = await clienteJefe(e.j);
    const servicioId = uuid(e.j.servicioId);
    // Dos cirugías de consulta externa en cola, programadas en su Sala 1 (fija) el lunes.
    const programar = async (minuto: number, paciente: string) => {
      const pa = uuid(
        psql(`insert into public.pacientes (unidad_id, servicio_id, nombre_completo, nss, agregado)
              values ('${e.unidadId}', '${servicioId}', '${paciente}', '${nssFicticio()}', '1M1980OR') returning id`),
      );
      const c = uuid(
        psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado, diagnostico_texto,
                                           procedimiento_planeado_texto, requiere_material)
              values ('${e.unidadId}', '${servicioId}', '${pa}', 'externa', 'en_cola', 'Fractura', 'RAFI', false)
              returning id`),
      );
      const { data: inicio } = await jefe
        .schema("app")
        .rpc("instante_quirofano", { p_fecha: e.lunes, p_minuto: minuto });
      const { data, error } = await jefe.schema("app").rpc("fn_programar", {
        p_cirugia: c,
        p_estancia: null as unknown as string,
        p_sala: e.salas[0],
        p_inicio: String(inicio),
        p_duracion_min: 90,
        p_clave: randomUUID(),
      });
      expect(error).toBeNull();
      return uuid(String((data as { programacion_id: string }).programacion_id));
    };
    const a = await programar(480, "Paciente Prueba Primera");
    const b = await programar(720, "Paciente Prueba Segunda");
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano?vista=dia&fecha=${e.lunes}`);
    await expect(tablero(page)).toBeVisible();
    // La de las 12:00 encima de la de las 08:00: toma su lugar y la otra se recorre.
    const desde = page.locator(`[data-cirugia="${b}"]`);
    const hasta = page.locator(`[data-cirugia="${a}"]`);
    await desde.scrollIntoViewIfNeeded();
    const p0 = (await desde.boundingBox())!;
    await page.mouse.move(p0.x + p0.width / 2, p0.y + 20);
    await page.mouse.down();
    await page.mouse.move(p0.x + p0.width / 2 + 14, p0.y + 30, { steps: 4 });
    await expect(page.locator(".qx-copia")).toBeVisible();
    await hasta.scrollIntoViewIfNeeded();
    const p1 = (await hasta.boundingBox())!;
    await page.mouse.move(p1.x + p1.width / 2, p1.y + p1.height / 2, { steps: 14 });
    await page.mouse.up();
    await page.getByRole("button", { name: "Recorrer las siguientes" }).click();
    await expect
      .poll(() =>
        psql(`select string_agg(to_char(inicio at time zone app.zona_horaria_unidad(unidad_id), 'HH24:MI'), ' ' order by id = '${b}' desc)
                from public.programaciones_quirofano where id in ('${a}', '${b}')`),
      )
      .toBe("08:00 09:30");
  });
});

test.describe("tras el cierre: el jefe de otro servicio solicita agregar de su consulta externa", () => {
  test("toca un hueco de una sala colegiada, elige de su cola, pone duración y motivo", async ({
    page,
  }) => {
    const e = await sembrar(false);
    // Otro servicio de Argus en el mismo hospital (no es el anfitrión: su jefe no modera), ligado
    // a su servicio del hospital, con su jefe con cuenta.
    const otro = randomUUID();
    psql(`insert into public.servicios (id, unidad_id, nombre, clave)
            values ('${otro}', '${e.unidadId}', 'Cirugía General E2E', 'cirugia-general');
          insert into public.configuracion_servicio (servicio_id, unidad_id, banderas)
            values ('${otro}', '${e.unidadId}', '{}');
          select app.quirofano_ligar_servicios('${e.unidadId}', '${uuid(e.j.servicioId)}');`);
    const correo = `jefe-cg-${randomUUID().slice(0, 6)}@ejemplo.test`;
    const contrasena = `Prueba-${randomUUID().slice(0, 12)}`;
    const { data: cuenta, error: eCuenta } = await clienteDePruebas().auth.admin.createUser({
      email: correo,
      password: contrasena,
      email_confirm: true,
    });
    expect(eCuenta).toBeNull();
    sembrarPersonas(e.unidadId, otro, [
      { tipo: "jefe", nombre: "Jefa Cirugía General E2E", authUserId: cuenta.user!.id },
    ]);
    // La colegiada de la semana que viene, ya cerrada.
    psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en,
                                               limite_en, cerrada_en, cerrada_por)
          select '${e.unidadId}', '${uuid(e.j.servicioId)}', j.id, '${e.lunes}'::date,
                 daterange('${e.lunes}'::date, '${e.lunes}'::date + 7), now() - interval '2 days',
                 now() - interval '1 day', now() - interval '1 day' + interval '3 hours',
                 now() - interval '1 day' + interval '1 hour',
                 (select id from public.personal where servicio_id = '${uuid(e.j.servicioId)}' and tipo = 'jefe' limit 1)
            from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
          on conflict (unidad_id, junta_id, semana) do update
            set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en,
                cerrada_en = excluded.cerrada_en, cerrada_por = excluded.cerrada_por;`);
    // Su cola de consulta externa: un paciente.
    const jefa = clienteAnonimo();
    const { error: eEntrar } = await jefa.auth.signInWithPassword({
      email: correo,
      password: contrasena,
    });
    expect(eEntrar).toBeNull();
    const hace = fecha(psql(`select app.hoy_de_la_unidad('${e.unidadId}') - 5`));
    const { error: eSol } = await jefa.schema("app").rpc("fn_solicitar_externa", {
      p_paciente: {
        nss: nssFicticio(),
        agregado: "1F1980OR",
        nombre: "Paciente Prueba Externa Larga de la Concepción",
        edad: 52,
      },
      p_cirugia: {
        diagnostico_cie10: "K80.2",
        diagnostico_texto: "Colecistitis crónica litiásica",
        procedimiento_cie9: "51.23",
        procedimiento_texto: "Colecistectomía laparoscópica de cuatro puertos",
        prioritaria: false,
        ruta: "ambulatoria",
      },
      p_protocolo: {
        laboratorios: { ok: true, fecha: hace },
        vpo: { ok: true, fecha: hace },
        vpa: { ok: true, fecha: hace },
      },
      p_incapacidad: { tiene: false },
      p_material: { requiere: false },
      p_clave: randomUUID(),
    });
    expect(eSol).toBeNull();
    const cirugia = uuid(
      psql(
        `select c.id from public.cirugias c where c.servicio_id = '${otro}' and c.estado = 'en_cola'`,
      ),
    );

    await entrarJefe(page, { ...e.j, correo, contrasena });
    for (const [ancho, alto] of [
      [390, 844],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width: ancho, height: alto });
      await page.goto(`/quirofano/colegiada?vista=dia&fecha=${e.lunes}`);
      await expect(tablero(page)).toBeVisible();
      // Un hueco de la Sala 2 (colegiada), ya cerrada: se toca para solicitar.
      const hueco = page.locator(`button[data-hueco^="${e.lunes}|${e.salas[1]}|matutino"]`).first();
      await hueco.scrollIntoViewIfNeeded();
      await hueco.click();
      const elegir = page.getByRole("dialog", { name: "¿A quién pides agregar?" });
      await expect(elegir).toContainText("La colegiada ya se cerró");
      await page.waitForTimeout(300);
      expect(await colisiones(page), `${ancho} · elegir`).toEqual([]);
      await elegir.getByRole("button", { name: /Paciente Prueba Externa/ }).click();
      const hoja = page.locator("[data-hoja-solicitar-agregar]");
      await expect(hoja).toBeVisible();
      await page.waitForTimeout(300);
      expect(await colisiones(page), `${ancho} · solicitar`).toEqual([]);
      if (ancho < 600) {
        await page.getByRole("button", { name: "Cancelar" }).click();
        await expect(hoja).toBeHidden();
        continue;
      }
      await hoja.getByRole("group", { name: "Tiempo de sala" }).getByRole("button").nth(3).click();
      await hoja.getByLabel("Motivo").fill("Paciente con dolor que no cede; hay hueco libre");
      await hoja.getByRole("button", { name: "Solicitar" }).click();
      await expect(hoja).toBeHidden();
      await expect
        .poll(() =>
          psql(`select tipo || ' ' || estado || ' ' || (propuesta ->> 'cirugia_id') || ' ' || (propuesta ->> 'duracion_min')
                  from public.colegiada_solicitudes_cambio where unidad_id = '${e.unidadId}'`),
        )
        .toBe(`agregar pendiente ${cirugia} 90`);
    }

    // Sin duplicadas (decidido por Ángel, 16-dic-2026): con su solicitud pendiente, el paciente sale
    // «Ya solicitado» y no se toca, a 1440, 1280 y 390, claro y oscuro, sin encimados.
    const fallas: string[] = [];
    for (const [ancho, alto] of [
      [1440, 900],
      [1280, 900],
      [390, 844],
    ] as const)
      for (const tema of ["light", "dark"] as const) {
        await page.setViewportSize({ width: ancho, height: alto });
        await page.emulateMedia({ colorScheme: tema });
        await page.goto(`/quirofano/colegiada?vista=dia&fecha=${e.lunes}`);
        await expect(tablero(page)).toBeVisible();
        const hueco = page
          .locator(`button[data-hueco^="${e.lunes}|${e.salas[1]}|matutino"]`)
          .first();
        await hueco.scrollIntoViewIfNeeded();
        await hueco.click();
        const elegir = page.getByRole("dialog", { name: "¿A quién pides agregar?" });
        const ya = elegir.getByRole("button", { name: /Paciente Prueba Externa/ });
        await expect(ya).toContainText("Ya solicitado");
        await expect(ya).toBeDisabled();
        await page.waitForTimeout(300);
        for (const f of await colisiones(page)) fallas.push(`${ancho} ${tema} ya solicitado: ${f}`);
      }
    expect(fallas).toEqual([]);
    await page.emulateMedia({ colorScheme: "light" });
    // La base lo impide de verdad, con su mensaje en llano.
    const { error: eOtra } = await jefa.schema("app").rpc("fn_solicitar_cambio", {
      p_tipo: "agregar",
      p_programacion: null as unknown as string,
      p_propuesta: {
        sala_id: e.salas[1],
        inicio: psql(`select app.instante_en_unidad('${e.unidadId}', '${e.lunes}'::date + 1, 600)`),
        cirugia_id: cirugia,
        duracion_min: 60,
      },
      p_motivo: "Otra vez",
      p_clave: randomUUID(),
    });
    expect(eOtra?.message).toBe("Esa cirugía ya tiene una solicitud por resolver");
    // Rechazada, se vuelve a pedir: ya no sale marcada.
    psql(`update public.colegiada_solicitudes_cambio
             set estado = 'rechazada', rechazo = 'sin_hueco', resuelta_en = now(),
                 resuelta_por = (select id from public.personal
                                  where servicio_id = '${uuid(e.j.servicioId)}' and tipo = 'jefe' limit 1)
           where unidad_id = '${e.unidadId}' and estado = 'pendiente'`);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/quirofano/colegiada?vista=dia&fecha=${e.lunes}`);
    await expect(tablero(page)).toBeVisible();
    await page.locator(`button[data-hueco^="${e.lunes}|${e.salas[1]}|matutino"]`).first().click();
    const otra = page
      .getByRole("dialog", { name: "¿A quién pides agregar?" })
      .getByRole("button", { name: /Paciente Prueba Externa/ });
    await expect(otra).toBeEnabled();
    await expect(otra).not.toContainText("Ya solicitado");
  });
});

/* ── QC1 · El evento lleva el color de su estado; el servicio, su chip ────────────────────────── */

test.describe("QC1 · color por estado y chip del servicio", () => {
  test.setTimeout(600_000);
  test.use({ actionTimeout: 20_000 });

  test("propuesta, programada y operada por estado; suspendida y cancelada futuras fuera; chip, leyenda y resaltar", async ({
    page,
  }) => {
    const e = await sembrar(false);
    const jefe = await clienteJefe(e.j);
    const servicioId = uuid(e.j.servicioId);
    const suf = randomUUID().slice(0, 6);
    const n = {
      propuesta: `Paciente Prueba Propuesta ${suf}`,
      programada: `Paciente Prueba Programada ${suf}`,
      operada: `Paciente Prueba Operada ${suf}`,
      suspendida: `Paciente Prueba Suspendida ${suf}`,
      cancelada: `Paciente Prueba Cancelada ${suf}`,
    };
    const instante = async (minuto: number) =>
      String(
        (await jefe.schema("app").rpc("instante_quirofano", { p_fecha: e.lunes, p_minuto: minuto }))
          .data,
      );
    // De Ortopedia (Argus), de consulta externa, en su Sala 1 (fija) el lunes que viene.
    const programar = async (minuto: number, paciente: string) => {
      const pa = uuid(
        psql(`insert into public.pacientes (unidad_id, servicio_id, nombre_completo, nss, agregado)
              values ('${e.unidadId}', '${servicioId}', '${paciente}', '${nssFicticio()}', '1M1980OR') returning id`),
      );
      const c = uuid(
        psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado, diagnostico_texto,
                                           procedimiento_planeado_texto, requiere_material)
              values ('${e.unidadId}', '${servicioId}', '${pa}', 'externa', 'en_cola', 'Fractura', 'RAFI', false)
              returning id`),
      );
      const { error } = await jefe.schema("app").rpc("fn_programar", {
        p_cirugia: c,
        p_estancia: null as unknown as string,
        p_sala: e.salas[0],
        p_inicio: await instante(minuto),
        p_duracion_min: 60,
        p_clave: randomUUID(),
      });
      expect(error).toBeNull();
      return c;
    };
    await programar(480, n.programada);
    const operada = await programar(600, n.operada);
    psql(`update public.cirugias set estado = 'realizada', cerrada_en = now(), cerrada_via = 'mano',
                 entrada_quirofano = now() - interval '2 hours', salida_quirofano = now() - interval '1 hour'
           where id = '${operada}'`);
    for (const [tipo, minuto] of [
      ["suspendida", 720],
      ["cancelada", 900],
    ] as const) {
      const c = await programar(minuto, n[tipo]);
      const { error } = await jefe.schema("app").rpc("fn_suspender", {
        p_cirugia: c,
        p_tipo: tipo,
        p_causa: tipo === "suspendida" ? "falta_insumos" : "negativa_paciente",
      });
      expect(error).toBeNull();
    }
    // De otro servicio, en sala colegiada: nace propuesta.
    const { error: eCarga } = await jefe.schema("app").rpc("fn_cargar_colegiada", {
      p_cirugia: {
        servicio_hospital_id: e.servicios[0].id,
        paciente: n.propuesta,
        nss: nssFicticio(),
        agregado: "1F1980OR",
        edad: 40,
        diagnostico_cie10: "K80.2",
        diagnostico: "Colecistitis",
        procedimiento_cie9: "51.23",
        procedimiento: "Colecistectomía",
        cirujano: "Dr. Prueba",
        duracion_min: 90,
      },
      p_sala: e.salas[1],
      p_inicio: await instante(480),
      p_clave: randomUUID(),
    });
    expect(eCarga).toBeNull();
    const abOrt = psql(
      `select abreviatura from public.servicios_hospital where unidad_id = '${e.unidadId}' and servicio_argus_id = '${servicioId}'`,
    );

    await entrarJefe(page, e.j);
    for (const vista of ["semana", "dia"] as const) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(`/quirofano/colegiada?vista=${vista}&fecha=${e.lunes}`);
      await expect(tablero(page)).toBeVisible();
      const tarjeta = (nombre: string) =>
        tablero(page).locator(".qx-cx[data-cirugia]", { hasText: nombre });
      for (const tema of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: tema });
        for (const k of ["propuesta", "programada", "operada"] as const) {
          const t = tarjeta(n[k]);
          await expect(t, `${vista} · ${tema} · ${k}`).toHaveAttribute("data-tono-evento", k);
          // El evento: el token de su estado. El chip: el color del servicio (otro color).
          const c = await t.evaluate((el, token) => {
            const chip = el.querySelector<HTMLElement>("[data-chip-servicio]")!;
            const probar = document.createElement("i");
            probar.style.color = getComputedStyle(el).getPropertyValue("--oc");
            el.append(probar);
            const evento = getComputedStyle(probar).color;
            probar.remove();
            return {
              oc: getComputedStyle(el).getPropertyValue("--oc").trim(),
              token: getComputedStyle(el).getPropertyValue(token).trim(),
              evento,
              chip: getComputedStyle(chip).backgroundColor,
              chipTexto: chip.textContent,
            };
          }, `--color-cirugia-${k}`);
          expect(c.oc, `${vista} · ${tema} · ${k}`).toBe(c.token);
          expect(c.chip).not.toBe("rgba(0, 0, 0, 0)");
          expect(c.chip, `${vista} · ${tema} · ${k}: chip ≠ evento`).not.toBe(c.evento);
          if (k !== "propuesta") expect(c.chipTexto).toBe(abOrt);
        }
      }
      await page.emulateMedia({ colorScheme: "light" });
      await expect(tarjeta(n.operada)).toHaveAttribute("aria-label", /\. Operada\. Ver detalle$/);
      await expect(
        tarjeta(n.operada).locator('[data-resultado="operada"] [role="img"]'),
      ).toHaveAttribute("aria-label", "Operada");
      await expect(tarjeta(n.programada).locator("[data-resultado]")).toHaveCount(0);
      // La suspendida y la cancelada de un día FUTURO no se ven (1141: atenuadas en su lugar solo
      // hoy y en días pasados; en el futuro su hueco queda libre para reprogramar).
      await expect(tarjeta(n.suspendida)).toHaveCount(0);
      await expect(tarjeta(n.cancelada)).toHaveCount(0);
      await expect(tablero(page).locator(".qx-nr")).toHaveCount(0);
      // Cero colisiones donde cambió algo (cada evento con su chip y su marca), a 1440, 1280, 820
      // y 390, claro y oscuro; la página nunca se desplaza de lado. (El recorrido completo del
      // tablero con datos pesados es la prueba de arriba.)
      const deja = await filtroMarco(page);
      for (const ancho of [1440, 1280, 820, 390])
        for (const tema of ["light", "dark"] as const) {
          await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
          await page.emulateMedia({ colorScheme: tema });
          await page.waitForTimeout(250);
          const donde = `QC1 · ${vista} · ${ancho} · ${tema}`;
          for (const k of ["propuesta", "programada", "operada"] as const) {
            await tarjeta(n[k]).evaluate((el) =>
              el.scrollIntoView({ block: "center", inline: "center" }),
            );
            await page.waitForTimeout(60);
            expect((await colisiones(page)).filter(deja), `${donde} · ${k}`).toEqual([]);
          }
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
            ),
            `${donde}: la página se desplaza de lado`,
          ).toBe(false);
        }
    }
    // Filtros: la leyenda de colores, sin choques; «Resaltar mi servicio» sigue: lo demás en gris.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`/quirofano/colegiada?vista=dia&fecha=${e.lunes}`);
    await page.locator("[data-boton-filtros]").click();
    const ley = page.locator("[data-leyenda-colores]");
    await expect(ley).toBeVisible();
    await expect(ley.locator("li")).toHaveText([
      "Programada",
      "Propuesta",
      "Operada",
      "Suspendida (atenuada en su lugar)",
      "Cancelada (tachada, en su lugar)",
      "Libre",
      `${abOrt}El servicio que opera`,
    ]);
    for (const tema of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: tema });
      expect(await colisiones(page), `filtros · ${tema}`).toEqual([]);
    }
    await page.emulateMedia({ colorScheme: "light" });
    await page.getByLabel("Resaltar mi servicio").check();
    await page.getByRole("button", { name: "Listo" }).click();
    const otra = tablero(page).locator(".qx-cx[data-cirugia]", { hasText: n.propuesta });
    await expect(otra).toHaveAttribute("data-gris", "");
    const gris = await otra.evaluate((el) => [
      getComputedStyle(el).getPropertyValue("--oc").trim(),
      getComputedStyle(el).getPropertyValue("--color-sistema-gris").trim(),
    ]);
    expect(gris[0]).toBe(gris[1]);
    const mia = tablero(page).locator(".qx-cx[data-cirugia]", { hasText: n.operada });
    await expect(mia).not.toHaveAttribute("data-gris", "");
    await expect(mia).toHaveAttribute("data-tono-evento", "operada");
    await page
      .getByLabel("Resaltar mi servicio")
      .uncheck()
      .catch(() => {});
    await capturasQc1(page, e.lunes);
  });
});

/* ── 1141 · Suspendidas y canceladas atenuadas en su lugar; «Libre» azul grisáceo ───────────────── */

test.describe("1141 · suspendidas y canceladas atenuadas en su lugar (colegiado)", () => {
  test.setTimeout(900_000);
  test.use({ actionTimeout: 20_000 });

  test("hoy y ayer en su lugar con el chip del servicio, mañana no; conviven; sin choques", async ({
    page,
  }) => {
    const e = await sembrar(false);
    // Su Sala 1 opera también sábado y domingo (hoy, ayer o pasado mañana pueden serlo).
    psql(`update public.salas set opera_fin_de_semana = true where id = '${uuid(e.salas[0])}'`);
    const jefe = await clienteJefe(e.j);
    const servicioId = uuid(e.j.servicioId);
    const hoy = fecha(psql(`select app.hoy_de_la_unidad('${e.unidadId}')`));
    const ayer = fecha(psql(`select '${hoy}'::date - 1`));
    const manana = fecha(psql(`select '${hoy}'::date + 1`));
    const pasado = fecha(psql(`select '${hoy}'::date + 2`));
    const suf = randomUUID().slice(0, 6);
    const n = {
      hoySusp: `Paciente Prueba Suspendida Hoy ${suf}`,
      enSuHueco: `Paciente Prueba En Su Hueco ${suf}`,
      hoyCanc: `Paciente Prueba Cancelada Hoy ${suf}`,
      operada: `Paciente Prueba Operada Hoy ${suf}`,
      ayerSusp: `Paciente Prueba Suspendida Ayer ${suf}`,
      manana: `Paciente Prueba Suspendida Mañana ${suf}`,
    };
    // De Ortopedia (Argus), de consulta externa, en su Sala 1 (fija).
    const programar = async (dia: string, minuto: number, paciente: string, dur = 60) => {
      const pa = uuid(
        psql(`insert into public.pacientes (unidad_id, servicio_id, nombre_completo, nss, agregado)
              values ('${e.unidadId}', '${servicioId}', '${paciente}', '${nssFicticio()}', '1M1980OR') returning id`),
      );
      const c = uuid(
        psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado, diagnostico_cie10,
                                           diagnostico_texto, procedimiento_planeado_cie9,
                                           procedimiento_planeado_texto, requiere_material)
              values ('${e.unidadId}', '${servicioId}', '${pa}', 'externa', 'en_cola', 'S52.5', 'Fractura',
                      '79.32', 'RAFI', false)
              returning id`),
      );
      const { data: inicio } = await jefe
        .schema("app")
        .rpc("instante_quirofano", { p_fecha: dia, p_minuto: minuto });
      const { error } = await jefe.schema("app").rpc("fn_programar", {
        p_cirugia: c,
        p_estancia: null as unknown as string,
        p_sala: e.salas[0],
        p_inicio: String(inicio),
        p_duracion_min: dur,
        p_clave: randomUUID(),
      });
      expect(error).toBeNull();
      return c;
    };
    const registrar = async (c: string, tipo: "suspendida" | "cancelada") => {
      const { error } = await jefe.schema("app").rpc("fn_suspender", {
        p_cirugia: c,
        p_tipo: tipo,
        p_causa: tipo === "suspendida" ? "falta_insumos" : "negativa_paciente",
      });
      expect(error).toBeNull();
    };
    await registrar(await programar(hoy, 480, n.hoySusp, 120), "suspendida");
    await programar(hoy, 480, n.enSuHueco, 120);
    await registrar(await programar(hoy, 660, n.hoyCanc), "cancelada");
    const op = await programar(hoy, 840, n.operada);
    psql(`update public.cirugias set estado = 'realizada', cerrada_en = now(), cerrada_via = 'mano',
                 entrada_quirofano = now() - interval '2 hours', salida_quirofano = now() - interval '1 hour'
           where id = '${op}'`);
    const sAyer = await programar(pasado, 480, n.ayerSusp, 90);
    await registrar(sAyer, "suspendida");
    psql(`alter table public.programaciones_quirofano disable trigger fija;
          update public.programaciones_quirofano
             set fecha = fecha - 3, inicio = inicio - interval '3 days', fin = fin - interval '3 days'
           where cirugia_id = '${uuid(sAyer)}' and liberada_en is not null;
          alter table public.programaciones_quirofano enable trigger fija;`);
    await registrar(await programar(manana, 480, n.manana), "suspendida");
    const abOrt = psql(
      `select abreviatura from public.servicios_hospital where unidad_id = '${e.unidadId}' and servicio_argus_id = '${servicioId}'`,
    );

    await entrarJefe(page, e.j);
    const franja = (nombre: string) => tablero(page).locator(".qx-nr", { hasText: nombre });
    const deja = await filtroMarco(page);
    for (const vista of ["semana", "dia"] as const) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(`/quirofano/colegiada?vista=${vista}&fecha=${hoy}`);
      await expect(tablero(page)).toBeVisible();
      const s = franja(n.hoySusp);
      await expect(s, vista).toHaveAttribute("data-tipo-primera", "suspendida");
      await expect(s).toHaveAttribute("aria-label", /^Suspendida: 08:00 a 10:00, /);
      // El chip del servicio se conserva (su abreviatura sobre su color).
      await expect(s.locator(".qc-ab")).toHaveText(abOrt);
      const c = franja(n.hoyCanc);
      await expect(c).toHaveAttribute("data-tipo-primera", "cancelada");
      expect(
        await c.locator(".qx-nr-n").evaluate((el) => getComputedStyle(el).textDecorationLine),
      ).toContain("line-through");
      // La que tomó su lugar manda y se ve completa; la operada, verde.
      const real = tablero(page).locator(".qx-cx[data-cirugia]", { hasText: n.enSuHueco });
      await expect(real).toHaveAttribute("data-tono-evento", "programada");
      await expect(
        tablero(page).locator(".qx-cx[data-cirugia]", { hasText: n.operada }),
      ).toHaveAttribute("data-tono-evento", "operada");
      await expect(
        tablero(page).locator(".qx-nr[data-arrastre], .qx-nr[data-cirugia]"),
      ).toHaveCount(0);
      await expect(franja(n.manana)).toHaveCount(0);
      // «Libre» en azul grisáceo (su token, claro y oscuro), no en verde.
      const libre = tablero(page).locator(".qx-lx[data-libre]").first();
      await expect(libre).toBeVisible();
      for (const tema of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: tema });
        const [cl, token] = await libre.evaluate((el) => {
          const i = document.createElement("i");
          i.style.color = "var(--color-hueco-libre-texto)";
          el.parentElement!.append(i);
          const t = getComputedStyle(i).color;
          i.remove();
          return [getComputedStyle(el).color, t];
        });
        expect(cl, `«Libre» · ${vista} · ${tema}`).toBe(token);
      }
      for (const ancho of [1440, 1280, 820, 390])
        for (const tema of ["light", "dark"] as const) {
          await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
          await page.emulateMedia({ colorScheme: tema });
          await page.waitForTimeout(250);
          const donde = `1141 · ${vista} · ${ancho} · ${tema}`;
          for (const nombre of [n.hoySusp, n.hoyCanc, n.enSuHueco]) {
            await tablero(page)
              .locator(".qx-nr, .qx-cx[data-cirugia]", { hasText: nombre })
              .first()
              .evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
            await page.waitForTimeout(60);
            expect((await colisiones(page)).filter(deja), `${donde} · ${nombre}`).toEqual([]);
          }
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
            ),
            `${donde}: la página se desplaza de lado`,
          ).toBe(false);
        }
      // Ayer: la suspendida, sola en su hora.
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(`/quirofano/colegiada?vista=${vista}&fecha=${ayer}`);
      await expect(franja(n.ayerSusp)).toHaveAttribute("data-tipo-primera", "suspendida");
    }
    // Al tocarla: su causa y, para el jefe de su servicio, «Reprogramar en Mi servicio».
    await page.goto(`/quirofano/colegiada?vista=dia&fecha=${hoy}`);
    await franja(n.hoySusp).click();
    const det = page.locator("[data-detalle-no-realizadas]").filter({ visible: true }).first();
    await expect(det).toContainText("Suspendida · Material · falta de insumos");
    await expect(det).toContainText("Ortopedia");
    expect((await colisiones(page)).filter(deja)).toEqual([]);
    await det.locator("[data-reprogramar-no-realizada]").click();
    await expect(page).toHaveURL(/\/quirofano(\?|$)/);
    await expect(page.getByText(/Toca un turno para/)).toBeVisible();
    await capturas1141Colegiado(page, hoy, ayer);
  });
});

/** Capturas para el jefe (solo con CAPTURAS_QT1=<carpeta fuera del repo>), a escala 2. */
async function capturas1141Colegiado(page: Page, hoy: string, ayer: string) {
  const dir = process.env.CAPTURAS_QT1;
  if (!dir) return;
  const cookies = await page.context().cookies();
  for (const [ancho, alto] of [
    [1440, 900],
    [390, 844],
  ] as const)
    for (const tema of ["light", "dark"] as const) {
      const ctx = await page
        .context()
        .browser()!
        .newContext({
          viewport: { width: ancho, height: alto },
          deviceScaleFactor: 2,
          colorScheme: tema,
          hasTouch: ancho < 600,
          isMobile: ancho < 600,
          extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
        });
      await ctx.addCookies(cookies);
      const p = await ctx.newPage();
      const t = tema === "light" ? "claro" : "oscuro";
      for (const [dia, cual] of [
        [hoy, "hoy"],
        [ayer, "ayer"],
      ] as const)
        for (const vista of ["semana", "dia"] as const) {
          if (cual === "ayer" && vista === "semana" && ancho > 600) continue;
          await p.goto(`/quirofano/colegiada?vista=${vista}&fecha=${dia}`);
          await expect(tablero(p)).toBeVisible();
          await p.waitForTimeout(600);
          await tablero(p).evaluate((el) => {
            const f = el.querySelector(".qx-nr");
            if (f) f.scrollIntoView({ block: "center", inline: "center" });
          });
          await p.waitForTimeout(300);
          await p.screenshot({ path: `${dir}/colegiado-${cual}-${vista}-${ancho}-${t}.png` });
        }
      if (ancho > 600) {
        await p.goto(`/quirofano/colegiada?vista=dia&fecha=${hoy}`);
        await tablero(p).locator(".qx-nr").first().click();
        await p.waitForTimeout(500);
        await p.screenshot({ path: `${dir}/colegiado-detalle-${ancho}-${t}.png` });
        await p.keyboard.press("Escape");
        await p.locator("[data-boton-filtros]").click();
        await expect(p.locator("[data-leyenda-colores]")).toBeVisible();
        await p.waitForTimeout(400);
        await p.screenshot({ path: `${dir}/colegiado-leyenda-${ancho}-${t}.png` });
      }
      await ctx.close();
    }
}

/** Capturas para el jefe (solo con CAPTURAS_QC1=<carpeta fuera del repo>), a escala 2. */
async function capturasQc1(page: Page, lunes: string) {
  const dir = process.env.CAPTURAS_QC1;
  if (!dir) return;
  const cookies = await page.context().cookies();
  for (const [ancho, alto] of [
    [1440, 900],
    [390, 844],
  ] as const)
    for (const tema of ["light", "dark"] as const) {
      const ctx = await page
        .context()
        .browser()!
        .newContext({
          viewport: { width: ancho, height: alto },
          deviceScaleFactor: 2,
          colorScheme: tema,
          hasTouch: ancho < 600,
          isMobile: ancho < 600,
          extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
        });
      await ctx.addCookies(cookies);
      const p = await ctx.newPage();
      for (const vista of ["semana", "dia"] as const) {
        await p.goto(`/quirofano/colegiada?vista=${vista}&fecha=${lunes}`);
        await expect(tablero(p)).toBeVisible();
        await p.waitForTimeout(600);
        await p.screenshot({
          path: `${dir}/colegiado-${vista}-${ancho}-${tema === "light" ? "claro" : "oscuro"}.png`,
        });
      }
      if (ancho > 600) {
        await p.locator("[data-boton-filtros]").click();
        await expect(p.locator("[data-leyenda-colores]")).toBeVisible();
        await p.waitForTimeout(400);
        await p.screenshot({
          path: `${dir}/colegiado-leyenda-${ancho}-${tema === "light" ? "claro" : "oscuro"}.png`,
        });
      }
      await ctx.close();
    }
}

/* ── Capturas (solo con CAPTURAS_E4B=<carpeta>) ───────────────────────────────────────────────── */

test.describe("capturas del tablero colegiado", () => {
  test.skip(!process.env.CAPTURAS_E4B, "Solo con CAPTURAS_E4B=<carpeta>");
  test.setTimeout(300_000);

  test("Semana, Día, junta y teléfono con datos pesados", async ({ browser }) => {
    const e = await sembrar();
    const dir = process.env.CAPTURAS_E4B!;
    for (const [ancho, alto, tema, vista, junta] of [
      [1440, 900, "dark", "semana", false],
      [1440, 900, "light", "dia", false],
      [1280, 860, "light", "semana", true],
      [390, 844, "dark", "dia", false],
      [390, 844, "light", "semana", false],
    ] as const) {
      const ctx = await browser.newContext({
        viewport: { width: ancho, height: alto },
        colorScheme: tema,
        hasTouch: ancho < 600,
        isMobile: ancho < 600,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      const page = await ctx.newPage();
      await entrarJefe(page, e.j);
      await page.goto(`/quirofano/colegiada?vista=${vista}&fecha=${e.lunes}`);
      await expect(tablero(page)).toBeVisible();
      if (junta) {
        await page.locator("[data-boton-junta]").filter({ visible: true }).first().click();
        await page.waitForTimeout(450);
      }
      await page.waitForTimeout(400);
      await page.screenshot({
        path: `${dir}/${ancho}-${tema}-${vista}${junta ? "-junta" : ""}.png`,
      });
      await ctx.close();
    }
  });
});
