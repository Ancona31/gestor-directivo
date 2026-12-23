import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { sembrarHospital } from "./apoyo/entrada";
import {
  clienteAnonimo,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { quitarSesion } from "./apoyo/sesion";

/**
 * Mesa de la colegiada · P3 (mesa-decisiones.md §9–§11; maqueta v6 y v10): compromisos, junta pasada
 * y presentes, dentro de la mesa (/quirofano/colegiada): pasos 1 y 4 del orden del día, la vista
 * «Compromisos» del selector y el botón de presentes de la barra.
 *  1. El moderador levanta un compromiso ligado a una cirugía (un toque en «Sangre disponible»),
 *     el contador de la cirugía sube y la vista Compromisos lo filtra por responsable y servicio.
 *  2. Junta pasada: «Cumplido» de un toque queda en la base; lo que quedó fuera se lista.
 *  3. Presentes: el moderador queda «En la app» al entrar a la junta; «Quitar» lo pasa a Quitados
 *     y no vuelve solo; «Volver a agregar»; del directorio; «Agregar persona nueva» (con «Otro»
 *     servicio) queda «Alta en la junta» y ofrece su QR de registro.
 *  Sin recortes ni encimados ni desplazamiento de lado, a 1920 y 1440 (la junta se proyecta; en el
 *  teléfono la mesa es la de P2), claro y oscuro.
 * Datos ficticios. Nada depende de la hora: la junta es de la semana que viene.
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

interface Escenario {
  j: Jefatura;
  unidadId: string;
  lunes: string;
  ciclo: string;
  pasado: string;
  revisar: string;
  directorio: string;
}

async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  sembrarHospital(servicioId);
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  const jefe = clienteAnonimo();
  const { error: eEntrar } = await jefe.auth.signInWithPassword({
    email: j.correo,
    password: j.contrasena,
  });
  expect(eEntrar).toBeNull();
  const salas: string[] = [];
  for (const nombre of ["Sala 1", "Sala 2"]) {
    const { data, error } = await jefe.schema("app").rpc("fn_guardar_sala", {
      p_sala: null as unknown as string,
      p_datos: { nombre, turnos: ["matutino", "vespertino"] },
      p_version: null as unknown as number,
    });
    expect(error).toBeNull();
    salas.push(uuid(String(data)));
  }
  const sh = (abrev: string) =>
    uuid(
      psql(`select id from public.servicios_hospital where unidad_id = '${unidadId}'
             and abreviatura = '${abrev}' and quitado_en is null`),
    );
  const hoy = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}')`));
  const lunes = fecha(psql(`select app.lunes_de('${hoy}'::date) + 7`));
  const jefeId = uuid(
    psql(`select id from public.personal where servicio_id = '${servicioId}' and tipo = 'jefe'`),
  );
  // La semana pasada (cerrada) y la de la junta (en la carga para cargar; luego en sesión).
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en,
                                             limite_en, cerrada_en, cerrada_por)
        select '${unidadId}', '${servicioId}', j.id, '${lunes}'::date - 7, daterange('${lunes}'::date - 7, '${lunes}'::date),
               now() - interval '9 days', now() - interval '8 days', now() - interval '8 days' + interval '3 hours',
               now() - interval '8 days' + interval '1 hour', '${jefeId}'
          from public.colegiada_juntas j where j.unidad_id = '${unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, semana) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en,
              cerrada_en = excluded.cerrada_en, cerrada_por = excluded.cerrada_por;
        insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${unidadId}', '${servicioId}', j.id, '${lunes}'::date, daterange('${lunes}'::date, '${lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, semana) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en,
              cerrada_en = null;`);
  const ciclo = uuid(
    psql(
      `select id from public.colegiada_ciclos where unidad_id = '${unidadId}' and rango @> '${lunes}'::date`,
    ),
  );
  const pasado = uuid(
    psql(`select id from public.colegiada_ciclos where unidad_id = '${unidadId}'
           and rango @> ('${lunes}'::date - 7)`),
  );
  // Cirugías de otros servicios en la semana de la junta (formulario corto de siempre).
  const cargas: [string, number, number, string, string][] = [
    [
      "CG",
      0,
      480,
      "María de los Ángeles Concepción Hernández Villanueva",
      "Colecistectomía laparoscópica con exploración de vías biliares",
    ],
    ["URO", 1, 480, "José Guadalupe Chuc Canché", "Nefrolitotomía percutánea"],
    ["NCX", 2, 900, "Ana Sofía Pech Tzuc", "Escisión de lesión de las meninges cerebrales"],
  ];
  for (const [i, [abrev, dia, minuto, paciente, procedimiento]] of cargas.entries()) {
    const d = fecha(psql(`select '${lunes}'::date + ${dia}`));
    const { data: inicio } = await jefe
      .schema("app")
      .rpc("instante_quirofano", { p_fecha: d, p_minuto: minuto });
    const { error } = await jefe.schema("app").rpc("fn_cargar_colegiada", {
      p_cirugia: {
        servicio_hospital_id: sh(abrev),
        paciente,
        nss: `98${String(10000000 + i * 7919).padStart(8, "0")}`,
        agregado: "1F1980OR",
        edad: 40 + i * 9,
        diagnostico_cie10: "K80.2",
        diagnostico: "Diagnóstico ficticio de prueba",
        procedimiento_cie9: "51.23",
        procedimiento,
        cirujano: "Dr. Cirujano de Prueba",
        duracion_min: 120,
      },
      p_sala: salas[i % 2],
      p_inicio: String(inicio),
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
  }
  // Lo que quedó fuera de la junta pasada: una pendiente de Urología en la cola desde antes.
  psql(`insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por,
          paciente_nombre, nss, agregado, edad, diagnostico_cie10, diagnostico_texto, procedimiento_cie9,
          procedimiento_texto, cirujano_nombre, duracion_min, requiere_material, creado_en)
        values ('${unidadId}', '${servicioId}', '${sh("URO")}', '${jefeId}',
          'Bartolomé Eustaquio Hernández de la Concepción', '9800001170', '1M1970OR', 56, 'N20.0',
          'Litiasis renal ficticia', '55.04', 'Nefrolitotomía ficticia', 'Dr. Prueba Ficticio', 90, false,
          now() - interval '10 days')`);
  // Compromisos de la junta pasada, ligados a una cirugía (por revisar).
  const prog = uuid(
    psql(`select id from public.programaciones_quirofano where unidad_id = '${unidadId}'
           and liberada_en is null order by inicio limit 1`),
  );
  const revisar = uuid(
    psql(`insert into public.colegiada_compromisos (unidad_id, servicio_id, ciclo_id, responsable_servicio_hospital_id,
                                                    texto, para_fecha, programacion_id)
          values ('${unidadId}', '${servicioId}', '${pasado}', '${sh("BS")}', 'Dos paquetes de sangre O+',
                  '${lunes}'::date - 3, '${prog}') returning id`),
  );
  psql(`insert into public.colegiada_compromisos (unidad_id, servicio_id, ciclo_id, responsable_servicio_hospital_id,
                                                  texto, para_fecha, programacion_id)
        values ('${unidadId}', '${servicioId}', '${pasado}', '${sh("CEYE")}', 'Arco en C en sala 1',
                '${lunes}'::date - 2, '${prog}')`);
  // Alguien en el directorio de la colegiada que aún no está en la junta.
  const directorio = randomUUID();
  psql(`insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
        values ('${directorio}', '${unidadId}', '${servicioId}', 'colegiada_medico', 'Dra. Carmen Uicab Prueba');
        insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
        values ('${directorio}', '${unidadId}', '${servicioId}', 'colegiada_medico', 'Oftalmología');`);
  // Empieza la junta.
  psql(`update public.colegiada_ciclos set junta_en = now() - interval '5 minutes', limite_en = now() + interval '3 hours'
         where id = '${ciclo}'`);
  return { j, unidadId, lunes, ciclo, pasado, revisar, directorio };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

async function sinChoques(page: Page, donde: string, selector?: string) {
  await page.waitForTimeout(300);
  expect(await colisiones(page, selector), donde).toEqual([]);
  const ancho = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(ancho, `${donde}: sin desplazamiento de lado`).toBe(false);
}

/** El paso del orden del día del moderador (la barra de la mesa durante la junta). */
async function irAlPaso(page: Page, n: number) {
  await page.locator(`.mesa-pasos button[aria-label^="Paso ${n}:"]`).click();
  await expect(page.locator(`.mesa-izq [data-paso="${n}"]`)).toBeVisible();
}

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

test("compromisos, junta pasada y presentes del moderador", async ({ page }) => {
  const e = await sembrar();
  await entrarJefe(page, e.j);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
  const pasada = page.locator("[data-paso-junta-pasada]");
  const paso4 = page.locator("[data-paso-compromisos]");
  await irAlPaso(page, 4);
  await expect(paso4.locator("[data-cirugia]")).toHaveCount(3);
  await irAlPaso(page, 1);
  await expect(pasada.getByText("Dos paquetes de sangre O+")).toBeVisible();

  // ── Presente solo al entrar durante la junta ─────────────────────────────────
  await expect
    .poll(() =>
      psql(`select origen || ':' || presente from public.colegiada_asistencias
             where ciclo_id = '${e.ciclo}' and personal_id = (select id from public.personal
               where servicio_id = '${e.j.servicioId}' and tipo = 'jefe')`),
    )
    .toBe("app:true");

  // ── 2. Junta pasada: cumplido de un toque; lo que quedó fuera ───────────────
  await expect(pasada.getByText(/de 2 revisados/)).toBeVisible();
  const fila = pasada.locator(`[data-compromiso="${e.revisar}"]`);
  await fila.locator('[data-revision="si"]').click();
  await expect(fila.locator('[data-revision="si"]')).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() => psql(`select estado from public.colegiada_compromisos where id = '${e.revisar}'`))
    .toBe("cumplido");
  await expect(pasada.getByText("1 de 2 revisados", { exact: false })).toBeVisible();
  await expect(pasada.locator("[data-fuera]")).toHaveCount(1);
  await sinChoques(page, "junta 1440 claro");
  await captura(page, "junta-1440-claro");

  // ── 1. Compromiso ligado: un toque en un rápido lo guarda ───────────────────
  await irAlPaso(page, 4);
  const primera = paso4.locator("[data-cirugia]").first();
  const progId = uuid((await primera.getAttribute("data-cirugia")) ?? "");
  await primera.locator("[data-mas-compromiso]").click();
  const hoja = page.locator("[data-hoja-compromiso]");
  await expect(hoja).toBeVisible();
  await expect(hoja.locator("[data-rapido]").first()).toBeDisabled();
  await hoja.locator('[data-responsable="BS"]').click();
  await expect(hoja.locator("[data-para-cuando]")).toHaveValue(
    psql(`select fecha from public.programaciones_quirofano where id = '${progId}'`),
  );
  await sinChoques(page, "hoja compromiso 1440");
  await captura(page, "hoja-compromiso-1440");
  await hoja.locator('[data-rapido="Sangre disponible"]').click();
  await expect(hoja).toBeHidden();
  // Cuenta todos los de la cirugía (los dos de la junta pasada y el nuevo).
  await expect(primera.locator("[data-contador-compromisos]")).toHaveText("3");
  expect(
    psql(`select general::text || ':' || texto from public.colegiada_compromisos
           where programacion_id = '${progId}' and ciclo_id = '${e.ciclo}'`),
  ).toBe("false:Sangre disponible");
  // Uno escrito, con otro responsable.
  await primera.locator("[data-mas-compromiso]").click();
  await hoja.locator('[data-responsable="CEYE"]').click();
  await hoja
    .locator("[data-texto-compromiso]")
    .fill("Torre de laparoscopía con segunda fuente de luz");
  await page.locator("[data-guardar-compromiso]").click();
  await expect(hoja).toBeHidden();
  await expect(primera.locator("[data-contador-compromisos]")).toHaveText("4");

  // ── Vista Compromisos: filtros con contador ─────────────────────────────────
  await page.goto(`/quirofano/colegiada?vista=compromisos&semana=${e.lunes}`);
  const vista = page.locator("[data-vista-compromisos]");
  await expect(vista.locator("[data-compromiso]")).toHaveCount(2);
  await vista.locator('[data-filtro-responsable="BS"]').click();
  await expect(vista.locator("[data-compromiso]")).toHaveCount(1);
  await expect(vista.getByText("Sangre disponible")).toBeVisible();
  await expect(vista.getByText(/Sala \d · \w+ \d+ · TM/).first()).toBeVisible();
  await vista.locator('[data-filtro-responsable="BS"]').click();
  await expect(vista.locator('[data-filtro-quirurgico="CG"]')).toBeVisible();
  for (const tema of ["light", "dark"] as const)
    for (const ancho of [1920, 1440]) {
      await page.emulateMedia({ colorScheme: tema });
      await page.setViewportSize({ width: ancho, height: ancho > 1600 ? 1080 : 900 });
      await sinChoques(page, `compromisos ${ancho} ${tema}`);
      await captura(page, `compromisos-${ancho}-${tema === "light" ? "claro" : "oscuro"}`);
    }
  // Compromiso general desde la vista.
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('[data-boton-compromiso="general"]').click();
  await hoja.locator('[data-responsable="ALM"]').click();
  await hoja.locator('[data-rapido="Material listo"]').click();
  await expect(hoja).toBeHidden();
  await expect(vista.locator("[data-compromiso]")).toHaveCount(3);
  expect(
    psql(
      `select count(*) from public.colegiada_compromisos where ciclo_id = '${e.ciclo}' and general`,
    ),
  ).toBe("1");

  // ── 3. Presentes ────────────────────────────────────────────────────────────
  await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
  await page.locator("[data-boton-presentes]").click();
  const presentes = page.locator("[data-hoja-presentes]");
  const enApp = presentes.locator('[data-grupo-presentes="en-app"]');
  await expect(enApp.locator("[data-persona]")).toHaveCount(1);
  await sinChoques(page, "presentes 1440");
  await captura(page, "presentes-1440-claro");
  // Quitar: pasa a Quitados; al volver a entrar no reaparece solo.
  await enApp.locator("[data-quitar]").click();
  const quitados = presentes.locator('[data-grupo-presentes="quitados"]');
  await expect(quitados.locator("[data-persona]")).toHaveCount(1);
  await page.reload();
  await page.locator("[data-boton-presentes]").click();
  await expect(quitados.locator("[data-persona]")).toHaveCount(1);
  await expect(enApp.locator("[data-persona]")).toHaveCount(0);
  // Volver a agregar: regresa con su origen (entró con la app) y deja de estar en Quitados.
  await quitados.locator("[data-volver-a-agregar]").click();
  await expect(enApp.locator("[data-persona]")).toHaveCount(1);
  await expect(quitados).toHaveCount(0);
  const agregados = presentes.locator('[data-grupo-presentes="agregados"]');
  // Del directorio.
  const dir = presentes.locator('[data-grupo-presentes="directorio"]');
  await dir.getByRole("searchbox").fill("uicab");
  await dir.locator(`[data-agregar="${e.directorio}"]`).click();
  await expect(agregados.locator(`[data-persona="${e.directorio}"]`)).toBeVisible();
  // Persona nueva, con un servicio que no está en la lista («Otro»).
  await page.locator("[data-agregar-persona-nueva]").click();
  const alta = page.locator("[data-alta-en-junta]");
  await alta.locator('[data-campo="nombre"]').fill("Dra. Laura Chi Pool");
  await alta.locator('[data-campo="servicio"]').selectOption({ label: "Otro…" });
  await alta.locator('[data-campo="otro"]').fill("Nutrición clínica");
  await alta.locator('[data-campo="cargo"]').fill("Médica adscrita");
  await sinChoques(page, "alta 1440");
  await captura(page, "alta-formulario-1440");
  await page.locator("[data-guardar-alta]").click();
  const lista = page.locator("[data-alta-lista]");
  await expect(lista).toBeVisible({ timeout: 20_000 });
  await expect(lista.locator("[data-qr-registro] svg")).toBeVisible();
  await sinChoques(page, "alta con QR 1440");
  await captura(page, "alta-con-qr-1440");
  expect(
    psql(`select a.origen || ':' || a.presente from public.colegiada_asistencias a
            join public.personal p on p.id = a.personal_id
           where a.ciclo_id = '${e.ciclo}' and p.nombre_completo = 'Dra. Laura Chi Pool'`),
  ).toBe("alta_en_junta:true");
  expect(
    psql(`select opera::text from public.servicios_hospital where unidad_id = '${e.unidadId}'
           and nombre = 'Nutrición clínica'`),
  ).toBe("false");
  await page.locator("[data-ver-presentes]").click();
  await expect(agregados.locator("[data-persona]")).toHaveCount(2);
  await expect(agregados.getByText("Alta en la junta")).toBeVisible();
  for (const tema of ["light", "dark"] as const)
    for (const ancho of [1920, 1440]) {
      await page.emulateMedia({ colorScheme: tema });
      await page.setViewportSize({ width: ancho, height: ancho > 1600 ? 1080 : 900 });
      await sinChoques(page, `presentes ${ancho} ${tema}`);
      await captura(page, `presentes-${ancho}-${tema === "light" ? "claro" : "oscuro"}`);
    }
  // Las bolitas de la barra cuentan a los tres.
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(page.locator("[data-boton-presentes]")).toHaveAttribute("data-boton-presentes", "3");
  for (const tema of ["light", "dark"] as const)
    for (const ancho of [1920, 1440]) {
      await page.emulateMedia({ colorScheme: tema });
      await page.setViewportSize({ width: ancho, height: ancho > 1600 ? 1080 : 900 });
      await sinChoques(page, `junta ${ancho} ${tema}`);
      await captura(page, `junta-${ancho}-${tema === "light" ? "claro" : "oscuro"}`);
    }
});
