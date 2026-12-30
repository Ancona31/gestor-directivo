import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { devices, expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { quitarSesion } from "./apoyo/sesion";
import { APOYO_POR_HORA } from "./apoyo/por-dentro";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  sinFestivosDeFabrica,
  type Jefatura,
} from "./apoyo/supabase";
import { toquesChicos } from "./apoyo/telefono";

/**
 * «Mis solicitudes» en la computadora (Ángel, 26-dic): la misma tabla, los mismos filtros y el mismo
 * panel que «Solicitudes» de la jefatura, sin el médico; por debajo de 640, la lista en grupos. A
 * 390, 639, 640, 1280 y 1440, en claro y oscuro, con ratón y con teclado. Renovar, subir archivos y
 * retirar desde el panel los prueban quirofano-renovar-estudio y quirofano-retirar-externa. Datos
 * ficticios; no depende del día ni de la hora. Con MIAS_CAPTURAS=<carpeta>: capturas.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
const menosDias = (f: string, n: number) => {
  const d = new Date(`${f}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

const CAPTURAS = process.env.MIAS_CAPTURAS ?? "";
async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

/** Del médico para la jefatura, con dos renglones. */
const OBSERVACIONES = "Vive fuera de la ciudad.\nSolo puede internarse de lunes a miércoles.";
/** El paciente de cada caso; el último lo mandó otro médico. */
const CASOS = {
  larga: "María de los Ángeles Guadalupe Hernández-Villanueva Sánchez",
  vencida: "Silvia Guadalupe May Kú",
  programada: "Claudia Beatriz Tzuc Can",
  suspendida: "Verónica Isabel Chi Euán",
  cancelada: "Ricardo Manuel Puc Xool",
  operada: "Teresa de Jesús Can Ucán",
  quitada: "Sergio Eduardo Mex Dzib",
  retirada: "Leticia Margarita Kumul Ay",
  eg: "Héctor Iván Dzul Chan",
  simple: "Ramón Abelardo Cauich Tun",
  ajena: "Patricia Elizabeth Ku Tec",
} as const;
type Caso = keyof typeof CASOS;
const MIAS = Object.keys(CASOS).length - 1;

const DX: Record<Caso, [string, string, string, string]> = {
  larga: [
    "M16.1",
    "Coxartrosis primaria unilateral derecha con deformidad en flexión y acortamiento",
    "81.51",
    "Reemplazo total de cadera derecha no cementado por abordaje posterolateral",
  ],
  vencida: ["M17.1", "Gonartrosis primaria derecha", "81.54", "Prótesis total de rodilla derecha"],
  programada: ["M75.1", "Manguito rotador derecho", "83.63", "Reparación del manguito derecho"],
  suspendida: ["M16.1", "Coxartrosis primaria derecha", "81.51", "Prótesis de cadera derecha"],
  cancelada: ["S52.3", "Diáfisis del radio derecho", "79.32", "RAFI de radio derecho"],
  operada: ["M65.3", "Dedo en gatillo derecho", "82.01", "Liberación de polea derecha"],
  quitada: ["S83.2", "Menisco derecho", "80.6", "Meniscectomía derecha"],
  retirada: ["M17.1", "Gonartrosis derecha", "81.54", "Prótesis total de rodilla derecha"],
  eg: ["M16.0", "Coxartrosis bilateral, primero la derecha", "81.51", "Prótesis de cadera derecha"],
  simple: ["G56.0", "Túnel carpiano derecho", "04.43", "Liberación del túnel del carpo derecho"],
  ajena: ["M77.1", "Epicondilitis derecha", "83.14", "Fasciotomía derecha"],
};

interface Sembrado {
  j: Jefatura;
  id: Record<Caso, string>;
}

async function sembrar(): Promise<Sembrado> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  sinFestivosDeFabrica(unidadId, servicioId);
  psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                  fija_servicio_hospital_id, ofrece_huecos)
        select '${unidadId}', '${servicioId}', 'Sala 1', '{matutino,vespertino,nocturno}', true, h.id, false
          from public.servicios_hospital h
         where h.unidad_id = '${unidadId}' and h.servicio_argus_id = '${servicioId}' and h.quitado_en is null`);
  psql(`select app.ms_convertir_fijas('${unidadId}')`);
  const sala = uuid(
    psql(`select id from public.salas where servicio_id = '${servicioId}' limit 1`),
  );
  const hoy = psql(`select app.hoy_de_la_unidad('${unidadId}')`);
  const jefeAuth = uuid(
    psql(
      `select auth_user_id from public.personal where servicio_id = '${servicioId}' and tipo = 'jefe'`,
    ),
  );
  const mio = await dispositivoDe(servicioId, j.medicos[0]);
  const ajeno = await dispositivoDe(servicioId, j.medicos[1]);
  const id = {} as Record<Caso, string>;
  for (const [i, caso] of (Object.keys(CASOS) as Caso[]).entries()) {
    const [cie10, dx, cie9, cx] = DX[caso];
    const { data, error } = await (caso === "ajena" ? ajeno : mio)
      .schema("app")
      .rpc("fn_solicitar_externa", {
        p_paciente: {
          nss: `96${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
          agregado: "2F1963OR",
          nombre: CASOS[caso],
          edad: 30 + i,
          telefono: "9990000001",
          telefono_2: "9990000002",
        },
        p_cirugia: {
          diagnostico_cie10: cie10,
          diagnostico_texto: dx,
          procedimiento_cie9: cie9,
          procedimiento_texto: cx,
          lado: "derecho",
          prioritaria: caso === "larga",
          observaciones: caso === "larga" ? OBSERVACIONES : null,
          ruta: "con_ingreso",
        },
        p_protocolo: {
          laboratorios: { ok: true, fecha: menosDias(hoy, 20) },
          vpo: { ok: true, fecha: menosDias(hoy, 30) },
          vpa: { ok: true, fecha: menosDias(hoy, 10) },
        },
        p_incapacidad:
          caso === "larga"
            ? { tiene: true, tipo: "riesgo_trabajo", inicio: menosDias(hoy, 150) }
            : caso === "eg"
              ? { tiene: true, tipo: "enfermedad_general", inicio: menosDias(hoy, 20) }
              : { tiene: false },
        p_material: { requiere: false },
        p_clave: randomUUID(),
      });
    expect(error).toBeNull();
    id[caso] = uuid(
      psql(`select cirugia_id from public.solicitudes_externa where id = '${uuid(String(data))}'`),
    );
  }
  psql(`alter table public.solicitudes_externa disable trigger fija;
        update public.solicitudes_externa set enviada_el = enviada_el - 40 where cirugia_id = '${id.larga}';
        alter table public.solicitudes_externa enable trigger fija;
        update public.solicitudes_externa set labs_fecha = labs_fecha - 120 where cirugia_id = '${id.vencida}';`);
  const inicio = (d: number) =>
    `'${psql(`select ((app.hoy_de_la_unidad('${unidadId}') + ${d})::timestamp + interval '8 hours')
                     at time zone app.zona_horaria_unidad('${unidadId}')`)}'::timestamptz`;
  // Como el jefe con su cuenta (claims de su usuario), en una transacción.
  psql(`${APOYO_POR_HORA}
        begin;
        select set_config('request.jwt.claim.sub', '${jefeAuth}', true),
               set_config('request.jwt.claims', '{"sub": "${jefeAuth}"}', true);
        select pg_temp.programar_por_hora('${id.programada}', null, '${sala}', ${inicio(21)}, 120);
        select pg_temp.programar_por_hora('${id.suspendida}', null, '${sala}', ${inicio(22)}, 120);
        select pg_temp.programar_por_hora('${id.cancelada}', null, '${sala}', ${inicio(23)}, 120);
        select pg_temp.programar_por_hora('${id.operada}', null, '${sala}', ${inicio(24)}, 120);
        select app.fn_suspender('${id.suspendida}', 'suspendida', 'falta_insumos', null, 'Gasas y suturas');
        select app.fn_suspender('${id.cancelada}', 'cancelada', 'negativa_paciente');
        select app.fn_retirar_externa('${id.quitada}', 'Solicitud duplicada');
        commit;`);
  psql(`update public.cirugias set estado = 'realizada', entrada_quirofano = ${inicio(24)},
               salida_quirofano = ${inicio(24)} + interval '2 hours', cerrada_en = now()
         where id = '${id.operada}'`);
  const { error } = await mio.schema("app").rpc("fn_retirar_externa", {
    p_cirugia: id.retirada,
    p_motivo: "Mejoró con tratamiento conservador",
  });
  expect(error).toBeNull();
  return { j, id };
}

let datos: Sembrado | null = null;
const sembrado = async () => (datos ??= await sembrar());

async function entrar(page: Page, j: Jefatura, medico = j.medicos[0]) {
  await quitarSesion(page);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, medico)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/quirofano/mis-solicitudes");
  await expect(page.getByRole("heading", { level: 1, name: "Mis solicitudes" })).toBeVisible();
}

async function entrarJefe(page: Page, j: Jefatura) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

const visibles = (page: Page) => page.locator("[data-mis-solicitudes] [data-solicitud]:visible");
const una = (page: Page, id: string) =>
  page.locator(`[data-mis-solicitudes] [data-solicitud="${id}"]:visible`);
const nombres = (page: Page) => page.locator("[data-tabla] .cs-nom").allTextContents();

const quieta = (page: Page) =>
  page.evaluate(() => ({
    ancho: document.documentElement.scrollWidth <= window.innerWidth + 1,
    alto: document.documentElement.scrollHeight <= window.innerHeight + 1,
  }));

for (const ancho of [390, 639, 640, 1280, 1440]) {
  const telefono = ancho < 640;
  test.describe(`a ${ancho} px`, () => {
    const { userAgent, isMobile, hasTouch } = devices["iPhone 15"];
    const viewport = { width: ancho, height: telefono ? 844 : ancho === 1440 ? 900 : 800 };
    test.use(ancho === 390 ? { userAgent, isMobile, hasTouch, viewport } : { viewport });

    test("lo propio y nada más, sin nada encimado, con su detalle; claro y oscuro", async ({
      page,
    }) => {
      const d = await sembrado();
      await entrar(page, d.j);
      await expect(visibles(page)).toHaveCount(MIAS);
      await expect(page.locator("[data-mis-solicitudes]")).not.toContainText(CASOS.ajena);
      await expect(page.locator("[data-tabla]")).toBeVisible({ visible: !telefono });
      await expect(page.locator("[data-grupo]")).toHaveCount(4);
      await expect(page.locator("[data-grupo]").first()).toBeVisible({ visible: telefono });

      for (const tema of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: tema, reducedMotion: "reduce" });
        await page.waitForTimeout(300);
        await captura(page, `${ancho}-${tema}-lista`);
        expect(await colisiones(page, "[data-concentrado]"), `lista ${tema}`).toEqual([]);
        const q = await quieta(page);
        expect(q.ancho).toBe(true);
        if (!telefono) expect(q.alto).toBe(true);
        if (ancho === 390) expect(await toquesChicos(page), `toques ${tema}`).toEqual([]);

        for (const caso of ["larga", "vencida", "suspendida", "programada", "quitada"] as const) {
          // Sobre el nombre: en el centro del renglón puede haber una burbuja, que no abre el detalle.
          await una(page, d.id[caso]).click({ position: { x: 24, y: 18 } });
          const detalle = page.locator("[data-detalle-solicitud]");
          await expect(detalle).toHaveCount(1);
          // Las cerradas ya no se actualizan.
          await expect(detalle.locator("[data-estudio]")).toHaveCount(caso === "quitada" ? 0 : 3);
          await expect(detalle.locator("[data-telefonos]")).toHaveText(
            "999 000 0001 · 999 000 0002",
          );
          const observaciones = detalle.locator("[data-observaciones]");
          if (caso === "larga") await expect(observaciones).toHaveText(OBSERVACIONES);
          else await expect(observaciones).toHaveCount(0);
          await page.waitForTimeout(350);
          await captura(page, `${ancho}-${tema}-detalle-${caso}`);
          expect(
            await colisiones(page, telefono ? "dialog[open]" : "[data-detalle]"),
            `detalle ${caso} ${tema}`,
          ).toEqual([]);
          await expect(detalle).toContainText(
            {
              larga: "Prioritario",
              vencida: "Venció el",
              suspendida: "Falta: Gasas y suturas",
              programada: telefono ? "Programada para el" : "Programada",
              quitada: "Solicitud duplicada",
            }[caso],
          );
          // Aquí no se programa ni se quita: eso es de la jefatura.
          await expect(detalle.locator("[data-acciones]")).toHaveCount(0);
          await page.keyboard.press("Escape");
          await expect(detalle).toHaveCount(0);
        }
      }
    });

    if (ancho === 390)
      test("en la pantalla más angosta cada teléfono se toca en su lugar", async ({ page }) => {
        const d = await sembrado();
        await page.setViewportSize({ width: 320, height: 700 });
        await entrar(page, d.j);
        await una(page, d.id.larga).click({ position: { x: 24, y: 18 } });
        const enlaces = page.locator("[data-detalle-solicitud] [data-telefonos] a");
        await expect(enlaces).toHaveCount(2);
        await enlaces.first().scrollIntoViewIfNeeded();
        await page.waitForTimeout(350);
        for (const [i, tel] of ["9990000001", "9990000002"].entries()) {
          const tocados = await enlaces.nth(i).evaluate((a) => {
            const r = a.getBoundingClientRect();
            return [r.top + 1, (r.top + r.bottom) / 2, r.bottom - 1].map((y) =>
              document
                .elementFromPoint((r.left + r.right) / 2, y)
                ?.closest("a")
                ?.getAttribute("href"),
            );
          });
          expect(tocados).toEqual(Array(3).fill(`tel:${tel}`));
        }
      });
  });
}

for (const ancho of [1280, 1440]) {
  test.describe(`igual que en la jefatura, a ${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: 800 } });

    test("mismas columnas y filtros, en el mismo lugar y en un renglón", async ({ page }) => {
      const d = await sembrado();
      const medir = () =>
        page.evaluate(() => {
          // Desde el título: arriba, el marco de la app no es el mismo para la jefatura.
          const cero = document.querySelector("[data-concentrado] h1")!.getBoundingClientRect().y;
          const caja = (s: string) => {
            const r = document.querySelector(s)!.getBoundingClientRect();
            return { x: Math.round(r.x), y: Math.round(r.y - cero), alto: Math.round(r.height) };
          };
          return {
            filtros: caja("[data-filtros]"),
            tabla: caja("[data-tabla] thead th"),
            fila: caja("[data-tabla] tbody tr"),
            columnas: [...document.querySelectorAll("[data-tabla] thead th")].map((x) =>
              x.textContent!.trim(),
            ),
          };
        });
      await entrarJefe(page, d.j);
      await page.goto("/quirofano/solicitudes");
      await expect(page.locator("[data-tabla] tbody tr[data-solicitud]")).toHaveCount(MIAS + 1);
      await expect(page.locator("[data-tabla]")).toBeVisible();
      const jefatura = await medir();
      await captura(page, `${ancho}-jefatura`);
      await entrar(page, d.j);
      await expect(visibles(page)).toHaveCount(MIAS);
      const mias = await medir();
      await captura(page, `${ancho}-mias`);
      expect(mias.columnas).toEqual(
        jefatura.columnas.filter((c) => !/^Médico que solicita$/.test(c)),
      );
      expect(mias.columnas).toHaveLength(8);
      expect(mias.filtros).toEqual(jefatura.filtros);
      expect(mias.tabla).toEqual(jefatura.tabla);
      expect(mias.fila.x).toBe(jefatura.fila.x);
      await expect(page.locator("[data-filtros]")).not.toContainText("Médico de base");
    });
  });
}

test.describe("con teclado y con filtros, a 1280 px", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("Enter abre, el foco entra y regresa; Esc cierra", async ({ page }) => {
    const d = await sembrado();
    await entrar(page, d.j);
    const fila = una(page, d.id.programada);
    const detalle = page.locator("[data-detalle-solicitud]");
    for (const tecla of ["Enter", "Space"]) {
      await fila.focus();
      await page.keyboard.press(tecla);
      await expect(detalle).toBeVisible();
      await expect(detalle.getByRole("button", { name: "Cerrar" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(detalle).toHaveCount(0);
      await expect(fila).toBeFocused();
    }
    // De la última opción de los filtros, Tab llega a la tabla (el orden de su encabezado).
    await page.locator("[data-filtros]").getByRole("combobox", { name: "Orden" }).focus();
    let dentro = false;
    for (let i = 0; i < 4 && !dentro; i++) {
      await page.keyboard.press("Tab");
      dentro = await page.evaluate(() => !!document.activeElement?.closest("[data-tabla]"));
    }
    expect(dentro).toBe(true);
  });

  test("buscar, estado, incapacidad, patología y orden", async ({ page }) => {
    const d = await sembrado();
    await entrar(page, d.j);
    const filtros = page.locator("[data-filtros]");
    const estado = filtros.locator("[data-filtro-estado]");
    // La de más espera va primero y las cerradas al final.
    expect((await nombres(page))[0]).toBe(CASOS.larga);

    await page.getByRole("searchbox").fill("kumul");
    await expect(visibles(page)).toHaveCount(1);
    await page.getByRole("searchbox").fill("nadie con ese nombre");
    await expect(visibles(page)).toHaveCount(0);
    await expect(page.locator("[data-vacio]:visible")).toBeVisible();
    await captura(page, "1280-sin-resultados");
    await page.getByRole("searchbox").fill("");
    await expect(visibles(page)).toHaveCount(MIAS);

    await expect(estado.locator("option", { hasText: "Retiradas" })).toHaveCount(1);
    for (const [valor, casos] of [
      ["programada", ["programada"]],
      ["suspendida", ["suspendida"]],
      ["retirada", ["retirada"]],
      ["cancelada", ["cancelada", "quitada"]],
      ["en_cola", ["larga", "vencida", "eg", "simple"]],
    ] as const) {
      await estado.selectOption(valor);
      await expect(visibles(page)).toHaveCount(casos.length);
      for (const c of casos) await expect(una(page, d.id[c])).toBeVisible();
    }
    await estado.selectOption("todas");

    await filtros.getByRole("button", { name: "RT", exact: true }).click();
    await expect(visibles(page)).toHaveCount(1);
    await expect(una(page, d.id.larga)).toBeVisible();
    await filtros.getByRole("button", { name: "RT", exact: true }).click();

    await filtros.getByRole("combobox", { name: "Orden" }).selectOption({
      label: "Más días de incapacidad",
    });
    expect((await nombres(page)).slice(0, 2)).toEqual([CASOS.larga, CASOS.eg]);
  });

  test("sin ninguna: lo dice y ofrece mandar la primera", async ({ page }) => {
    const d = await sembrado();
    for (const [ancho, tema] of [
      [1280, "light"],
      [390, "dark"],
    ] as const) {
      await page.setViewportSize({ width: ancho, height: 800 });
      await page.emulateMedia({ colorScheme: tema });
      await entrar(page, d.j, d.j.medicos[2]);
      await expect(page.getByText("Aún no mandas pacientes")).toBeVisible();
      await captura(page, `${ancho}-${tema}-ninguna`);
      expect(await colisiones(page, "[data-concentrado]")).toEqual([]);
      const nueva = page.getByRole("link", { name: "Nueva solicitud" });
      await expect(nueva).toBeVisible();
      await expect(nueva).toHaveAttribute("href", "/quirofano/solicitar");
    }
  });
});

test.describe("filtros en el teléfono", () => {
  const { userAgent, isMobile, hasTouch } = devices["iPhone 15"];
  test.use({ userAgent, isMobile, hasTouch, viewport: { width: 390, height: 844 } });

  test("los conteos filtran, los puestos se quitan y el orden va dentro de cada grupo", async ({
    page,
  }) => {
    const d = await sembrado();
    await entrar(page, d.j);
    await expect(page.locator("[data-grupo]")).toHaveCount(4);
    await page.locator("[data-abrir-filtros]").click();
    const hoja = page.locator("[data-hoja-filtros]");
    await expect(hoja).toHaveAttribute("data-abierto", "");
    await expect(hoja).toContainText("Orden dentro de cada grupo");
    await expect(hoja).not.toContainText("Médico de base");
    await hoja.getByRole("button", { name: "RT", exact: true }).click();
    await page.waitForTimeout(350);
    await captura(page, "390-light-filtros");
    expect(await colisiones(page, "[data-hoja-filtros]")).toEqual([]);
    await hoja.getByRole("button", { name: /^Ver 1$/ }).click();
    await expect(hoja).not.toHaveAttribute("data-abierto", "");
    await expect(visibles(page)).toHaveCount(1);
    await page.waitForTimeout(350);
    await captura(page, "390-light-filtrada");
    expect(await colisiones(page)).toEqual([]);
    await page.locator("[data-activos] button", { hasText: "RT" }).click();
    await expect(visibles(page)).toHaveCount(MIAS);

    const enEspera = page.locator('[data-grupo="en_espera"] [data-solicitud]');
    await expect(enEspera.last()).toHaveAttribute("data-solicitud", d.id.larga);
    await page.locator("[data-abrir-filtros]").click();
    await hoja
      .getByRole("combobox", { name: "Orden" })
      .selectOption({ label: "Más espera primero" });
    await hoja.getByRole("button", { name: /^Ver / }).click();
    await expect(enEspera.first()).toHaveAttribute("data-solicitud", d.id.larga);
  });
});

test("con fecha propuesta, computadora y teléfono dicen lo mismo: en cola, sin la fecha", async ({
  page,
}) => {
  const { j, id } = await sembrado();
  // Un lugar apartado que todavía no es firme.
  const propuesta = uuid(
    psql(`insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id,
            fecha, turno, inicio, fin, cirugia_id, estado, espacio, origen, colocada_en)
          select c.unidad_id, c.servicio_id, h.id, s.id, d.dia, 'matutino',
                 (d.dia + interval '10 hours') at time zone app.zona_horaria_unidad(c.unidad_id),
                 (d.dia + interval '11 hours') at time zone app.zona_horaria_unidad(c.unidad_id),
                 c.id, 'propuesta', 2, 'apartado', now()
            from public.cirugias c
            join public.salas s on s.servicio_id = c.servicio_id
            join public.servicios_hospital h on h.servicio_argus_id = c.servicio_id and h.quitado_en is null
           cross join lateral (select app.hoy_de_la_unidad(c.unidad_id) + 26 as dia) d
           where c.id = '${id.simple}' limit 1 returning id`),
  );
  try {
    expect(psql(`select estado from public.cirugias where id = '${id.simple}'`)).toBe("en_cola");
    await page.setViewportSize({ width: 1280, height: 800 });
    await entrar(page, j);
    await expect(una(page, id.simple)).toHaveAttribute("data-estado", "en_cola");
    await expect(una(page, id.simple)).not.toContainText("Programada");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(una(page, id.simple)).toHaveAttribute("data-estado", "en_cola");
    await expect(una(page, id.simple)).toContainText("días hábiles");
  } finally {
    psql(`update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'suspendida'
           where id = '${propuesta}'`);
  }
});
