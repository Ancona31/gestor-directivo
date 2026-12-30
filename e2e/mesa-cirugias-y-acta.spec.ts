import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  clienteJefe,
  entrarJefe,
  NOMBRES,
  quieto,
  sembrarMiServicio,
  sql,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { recortes } from "./apoyo/recortes";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Todas las cirugías de la semana (vista concentrada, 1256) y el acta con su anexo semanal (1257).
 *  1. El moderador ve todos los servicios, con iniciales en la lista y el nombre al tocar; filtra; un
 *     servicio sin Argus dice «Sin dato» en procedencia; operada y suspendida con su motivo.
 *  2. Un jefe que no modera entra con un toque desde «Mi servicio», solo ve lo suyo, por día y con
 *     nombres, y regresa con otro toque; en el teléfono igual.
 *  3. El acta termina en firmas y lleva el anexo semanal (pantalla y PDF); una guardada antes sigue
 *     abriendo e imprimiendo con su formato, sin datos inventados.
 * A 390, 884 (plegable) y 1366, claro y oscuro: nada encimado ni cortado, la página nunca de lado.
 * Datos ficticios; todo es de la semana que viene o de la pasada.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(300_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.CONCENTRADA_CAPTURAS ?? "";
const TAMANOS = [
  { n: "390", width: 390, height: 844 },
  { n: "plegable", width: 884, height: 1104 },
  { n: "1366", width: 1366, height: 768 },
];

/** Plegable y laptop: la mesa de pantalla grande (cruzar 700 px monta la del teléfono). */
const GRANDES = TAMANOS.slice(1);

/** Encimados, recortes y desplazamiento lateral a los tres tamaños, claro y oscuro. */
async function revisar(page: Page, nombre: string, tamanos = TAMANOS) {
  for (const { n, ...tamano } of tamanos) {
    await page.setViewportSize(tamano);
    for (const esquema of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: esquema });
      await quieto(page);
      const donde = `${nombre} · ${n} · ${esquema}`;
      expect.soft(await colisiones(page), donde).toEqual([]);
      expect.soft(await recortes(page, "main"), `${donde}: texto recortado`).toEqual([]);
      expect
        .soft(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          `${donde}: la página se sale de lado`,
        )
        .toBe(true);
      if (CAPTURAS) {
        mkdirSync(CAPTURAS, { recursive: true });
        await page.screenshot({ path: `${CAPTURAS}/${nombre}-${n}-${esquema}.png` });
      }
    }
  }
  await page.emulateMedia({ colorScheme: "light" });
}

/** Una cirugía de un servicio sin Argus, apartada en la Sala 3 (de la colegiada). */
async function apartarOtro(
  e: Escenario,
  abreviatura: string,
  paciente: string,
  operacion: string,
  lugar: { dia: number; turno: "matutino" | "vespertino"; espacio: number; min: number },
) {
  const sh = uuid(
    psql(`select id from public.servicios_hospital where unidad_id = '${e.unidadId}'
           and abreviatura = '${abreviatura}' and quitado_en is null`),
  );
  const id = uuid(
    psql(`insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por,
            paciente_nombre, nss, agregado, edad, diagnostico_cie10, diagnostico_texto, procedimiento_cie9,
            procedimiento_texto, cirujano_nombre, duracion_min)
          values ('${e.unidadId}', '${e.servicioId}', '${sh}', '${e.jefePersonal}', '${sql(paciente)}',
            '9812345678', '2F1980OR', 46, 'N20.0', 'Lito coraliforme parcial del lado izquierdo', '55.04',
            '${sql(operacion)}', 'Dr. Maximiliano Fernández de la Concepción', ${lugar.min})
          returning id`),
  );
  psql(`insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, vpo, vpa, labs)
        values ('${e.unidadId}', '${e.servicioId}', 'pendiente', '${id}', '${sh}', true, true, true)`);
  const jefe = await clienteJefe(e.j);
  const { error } = await jefe.schema("app").rpc("fn_mesa_apartar", {
    p_ref_tipo: "pendiente",
    p_ref_id: id,
    p_sala: e.sala3,
    p_fecha: e.dia(lugar.dia),
    p_turno: lugar.turno,
    p_espacio: lugar.espacio,
    p_clave: randomUUID(),
  });
  if (error) throw new Error(`apartar ${paciente}: ${error.message}`);
}

const URO = "Nefrolitotomía percutánea izquierda con fragmentación por láser y catéter doble J";

/** «Mi servicio» sembrado, más la semana de la colegiada con otros servicios y uno de Piso. */
async function sembrar(): Promise<Escenario> {
  const e = await sembrarMiServicio();
  // La Sala 3 abre de lunes a viernes para la colegiada, matutino y vespertino.
  psql(`insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
        select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', d, t::public.turno_quirurgico, 'colegiada'
          from generate_series(1, 5) d, unnest(array['matutino', 'vespertino']) t
         where not exists (select from public.sala_semana_tipo x
                            where x.sala_id = '${e.sala3}' and x.dia_semana = d and x.turno::text = t)`);
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${e.unidadId}', '${e.servicioId}', j.id, '${e.lunes}'::date, daterange('${e.lunes}'::date, '${e.lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, dia_junta) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en`);
  await apartarOtro(e, "URO", "Silvia Ek Moo", URO, {
    dia: 0,
    turno: "matutino",
    espacio: 1,
    min: 150,
  });
  // 330 min llenan el vespertino sin marcarlo: turno completo.
  await apartarOtro(e, "CG", "Guadalupe Mis Poot", "Hemicolectomía derecha", {
    dia: 0,
    turno: "vespertino",
    espacio: 1,
    min: 330,
  });
  const jefe = await clienteJefe(e.j);
  const { error } = await jefe.schema("app").rpc("fn_ms_programar", {
    p_ref_tipo: "estancia",
    p_ref_id: e.piso,
    p_sala: e.sala1,
    p_fecha: e.dia(3),
    p_turno: "matutino",
    p_espacio: 1,
    p_duracion_min: 120,
    p_codigos: {
      procedimiento_cie9: "81.52",
      procedimiento_texto: "Hemiartroplastia bipolar izquierda",
      diagnostico_cie10: "S72.0",
      diagnostico_texto: "Garden IV izquierda",
    },
    p_clave: randomUUID(),
  } as never);
  if (error) throw new Error(`programar piso: ${error.message}`);
  // La suspendida de la semana pasada, con su registro.
  psql(`insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, programacion_id, tipo, grupo, causa,
                                                 detalle, registrada_por, via)
        select p.unidad_id, p.servicio_id, p.cirugia_id, p.id, 'suspendida', c.grupo, c.clave, 'No llegó la caja de clavos',
               '${e.jefePersonal}', 'mano'
          from public.programaciones_quirofano p, app.causas_oficiales() c
         where p.cirugia_id = '${e.cx.suspendida}' and c.clave = 'falta_insumos'`);
  return e;
}

const lista = (page: Page) => page.locator("[data-lista-cirugias]");
const fila = (page: Page, texto: string | RegExp) =>
  page.locator("[data-lista-fila]").filter({ hasText: texto });

test("el moderador ve todos los servicios; la lista filtra y abre el detalle", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const e = await sembrar();
  await entrarJefe(page, e.j);
  await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
  await page.getByRole("group", { name: "Vista" }).getByRole("button", { name: "Todos" }).click();
  await expect(lista(page)).toHaveAttribute("data-lista-cirugias", "todos", { timeout: 30_000 });
  await expect(page.locator("[data-lista-grupo]")).toHaveCount(3);
  // Iniciales en la lista, nunca el nombre; código y complemento.
  await expect(fila(page, "S.E.M.")).toContainText(URO);
  await expect(fila(page, "S.E.M.")).toContainText("55.04");
  await expect(fila(page, "S.E.M.")).toContainText("Sin dato");
  await expect(fila(page, "Hemiartroplastia bipolar")).toContainText("Piso, 306");
  await expect(lista(page)).not.toContainText("Silvia Ek");
  await revisar(page, "moderador-lista");

  // Filtros: servicio, sala, procedencia; se quitan con un toque.
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.locator("[data-lista-servicio='CG']").click();
  await expect(page.locator("[data-lista-fila]")).toHaveCount(1);
  await page.locator("[data-lista-servicio='CG']").click();
  await page
    .locator(".mesa-lista-fil [data-filtro='cirujano']")
    .selectOption({ label: "Dr. Maximiliano Fernández de la Concepción (2)" });
  await page.locator(".mesa-lista-fil [data-filtro='procedencia']").selectOption("-");
  await expect(page.locator("[data-lista-fila]")).toHaveCount(2);
  await revisar(page, "moderador-filtros", GRANDES);
  // Teléfono: los mismos filtros en una hoja.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("[data-lista-filtros]").click();
  const hoja = page.getByRole("dialog", { name: "Filtros" });
  await hoja.locator("[data-filtro='procedencia']").selectOption("-");
  await revisar(page, "moderador-hoja-filtros", [TAMANOS[0]]);
  await page.getByRole("button", { name: "Ver 2 cirugías" }).click();
  await expect(page.locator("[data-lista-fila]")).toHaveCount(2);
  await fila(page, "Hemicolectomía derecha").click();
  await revisar(page, "moderador-detalle", [TAMANOS[0]]);
  await page.keyboard.press("Escape");

  // El detalle: nombre completo, códigos y turno completo por duración.
  await page.setViewportSize({ width: 1366, height: 768 });
  await fila(page, "Hemicolectomía derecha").click();
  const detalle = page.getByRole("dialog", { name: "Guadalupe Mis Poot" });
  await expect(detalle).toContainText("CIE-9 55.04");
  await expect(detalle).toContainText("CIE-10 N20.0");
  await expect(detalle).toContainText("turno completo");
  await revisar(page, "moderador-detalle", GRANDES);
  await page.setViewportSize({ width: 1366, height: 768 });
  await detalle.locator("[data-lista-ver]").click();
  await expect(page.locator("[data-mesa-lienzo][data-vista='dia']")).toBeVisible();

  // La semana pasada: operada y suspendida con su motivo.
  await page.goto(`/quirofano/colegiada?vista=todos&semana=${e.lunes}`);
  await page.getByRole("button", { name: "Semana anterior" }).click();
  await expect(fila(page, "Operada")).toHaveCount(1);
  await fila(page, "Suspendida").click();
  await expect(page.locator("[data-lista-detalle]")).toContainText("No llegó la caja de clavos");
});

test("un jefe entra desde Mi servicio, ve solo lo suyo con nombres y regresa", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const e = await sembrar();
  // Otro servicio es el anfitrión: el jefe de la prueba deja de moderar.
  const otro = randomUUID();
  psql(`insert into public.servicios (id, unidad_id, nombre, clave)
        values ('${otro}', '${e.unidadId}', 'Anfitrión ficticio', 'anfitrion-ficticio');
        update privado.colegiada_anfitrion set servicio_id = '${otro}' where unidad_id = '${e.unidadId}'`);
  await entrarJefe(page, e.j);
  await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
  await revisar(page, "mi-servicio-entrada");
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.locator("[data-ms-cirugias]").click();
  await expect(lista(page)).toHaveAttribute("data-lista-cirugias", "servicio", { timeout: 30_000 });
  await expect(fila(page, NOMBRES.ana[0])).toHaveCount(1);
  await expect(fila(page, NOMBRES.colegiada[0])).toHaveCount(1);
  await expect(lista(page)).not.toContainText("Nefrolitotomía");
  await expect(lista(page)).not.toContainText("Hemicolectomía");
  await expect(page.locator("[data-lista-servicio]")).toHaveCount(0);
  await revisar(page, "jefe-lista");
  // Cambiar de semana conserva el regreso.
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByRole("button", { name: "Semana anterior" }).click();
  await expect(fila(page, "Suspendida")).toHaveCount(1);
  await page.locator("[data-lista-regreso]").click();
  await expect(page.locator("[data-ms='tablero']")).toBeVisible({ timeout: 30_000 });

  // Teléfono: la misma entrada y la misma lista; también desde la mesa.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
  await page.locator("[data-ms-cirugias]").click();
  await expect(fila(page, NOMBRES.ana[0])).toHaveCount(1, { timeout: 30_000 });
  await fila(page, NOMBRES.colegiada[0]).click();
  await page.locator("[data-lista-ver]").click();
  await expect(page.locator("[data-espacios]")).toBeVisible();
  await page.locator("[data-ver-cirugias]").click();
  await expect(fila(page, NOMBRES.ana[0])).toHaveCount(1);
  // La semana se cambia con las mismas flechas; el mismo botón regresa al calendario.
  await page.getByRole("button", { name: "Semana anterior" }).click();
  await expect(fila(page, "Suspendida")).toHaveCount(1);
  for (const width of [360, 390, 430])
    await revisar(page, `lista-${width}`, [{ n: `${width}`, width, height: 844 }]);
  await page.locator("[data-ver-cirugias]").click();
  await expect(page.locator("[data-espacios]")).toBeVisible();
});

test("la lista viene con la mesa: al tocarla ya está, y cada quien recibe solo lo suyo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const e = await sembrar();
  await entrarJefe(page, e.j);
  // Ninguna acción de servidor sale del navegador: la lista no se puede pedir aparte.
  await page.route("**/*", (ruta) =>
    ruta.request().headers()["next-action"] ? ruta.abort() : ruta.fallback(),
  );
  const abrir = async (vista: "Todos" | "Cirugías") => {
    const r = await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
    const cuerpo = (await r!.body()).toString("utf8");
    await expect(page.locator("[data-mesa-lienzo][data-vista='semana']")).toBeVisible();
    await page.getByRole("group", { name: "Vista" }).getByRole("button", { name: vista }).click();
    await expect(page.locator("[data-lista-fila]").first()).toBeVisible();
    return cuerpo;
  };
  const deTodos = await abrir("Todos");
  await expect(page.locator("[data-lista-grupo]")).toHaveCount(3);
  expect(deTodos).toContain("Silvia Ek Moo");

  // Otro servicio es el anfitrión: deja de moderar y solo recibe lo de su servicio.
  const otro = randomUUID();
  psql(`insert into public.servicios (id, unidad_id, nombre, clave)
        values ('${otro}', '${e.unidadId}', 'Anfitrión ficticio', 'anfitrion-ficticio');
        update privado.colegiada_anfitrion set servicio_id = '${otro}' where unidad_id = '${e.unidadId}'`);
  const delJefe = await abrir("Cirugías");
  await expect(lista(page)).toHaveAttribute("data-lista-cirugias", "servicio");
  await expect(fila(page, NOMBRES.ana[0])).toHaveCount(1);
  expect(delJefe).toContain(NOMBRES.ana[0]);
  expect(delJefe).not.toContain("Silvia Ek");
  expect(delJefe).not.toContain("Guadalupe Mis");
});

const textoPdf = (pdf: Buffer, nombre: string) => {
  const ruta = path.join(CAPTURAS || tmpdir(), `${nombre}-${randomUUID().slice(0, 6)}.pdf`);
  writeFileSync(ruta, pdf);
  return execFileSync("pdftotext", ["-layout", ruta, "-"]).toString();
};

test("el acta termina en firmas y lleva el anexo semanal; una de antes abre igual", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const e = await sembrar();
  psql(`update public.colegiada_ciclos set junta_en = now() - interval '5 minutes', limite_en = now() + interval '3 hours'
         where unidad_id = '${e.unidadId}' and rango @> '${e.lunes}'::date`);
  await entrarJefe(page, e.j);
  await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
  const verActa = async () => {
    await page.locator('.mesa-pasos button[aria-label^="Paso 5:"]').click();
    await page.getByRole("button", { name: "Ver acta y cerrar" }).click();
  };
  const acta = page.locator("[data-vista-acta][data-acta-version='2']");
  const anexo = acta.locator("[data-anexo-semanal]");
  for (const t of GRANDES) {
    // Cada tamaño se abre de nuevo: al cambiar el ancho el panel de la mesa se vuelve a montar.
    await page.setViewportSize({ width: t.width, height: t.height });
    await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
    await verActa();
    await expect(acta).toBeVisible({ timeout: 30_000 });
    await revisar(page, "acta", [t]);
    await anexo.locator("summary").first().click();
    await anexo.scrollIntoViewIfNeeded();
    await revisar(page, "acta-anexo", [t]);
    await expect(acta).toBeVisible();
  }
  await expect(anexo).toContainText("S.E.M. 46 a");
  await expect(anexo).toContainText("Dr. Maximiliano Fernández de la Concepción");
  await expect(anexo).toContainText("turno completo");
  await expect(acta).not.toContainText("Silvia Ek");
  // En el teléfono, desde el momento de la junta.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("[data-momento]").click();
  await page.getByRole("button", { name: "Ver acta y cerrar" }).click();
  await anexo.locator("summary").first().click();
  await revisar(page, "acta-anexo", [TAMANOS[0]]);
  await page.setViewportSize({ width: 1366, height: 768 });
  await verActa();
  await page.getByRole("button", { name: "Cerrar y generar el acta" }).click();
  await expect(page.getByRole("button", { name: "Imprimir acta" })).toBeVisible({
    timeout: 30_000,
  });
  const actaId = (semana: string) =>
    uuid(
      psql(`select a.id from public.colegiada_actas a join public.colegiada_ciclos c on c.id = a.ciclo_id
             where a.unidad_id = '${e.unidadId}' and a.tipo = 'acta' and c.semana = '${semana}'`),
    );
  const r = await page.request.get(`/api/quirofano/pdf?tipo=acta&acta=${actaId(e.lunes)}`);
  expect(r.status()).toBe(200);
  const t = textoPdf(await r.body(), "acta");
  expect(t.indexOf("7. Firmas")).toBeGreaterThan(t.indexOf("6. Compromisos nuevos"));
  expect(t.indexOf("Anexo semanal: la semana como quedó")).toBeGreaterThan(t.indexOf("7. Firmas"));
  expect(t).toContain("S.E.M. 46 a");
  expect(t).not.toContain("Silvia Ek");

  // Un acta guardada antes de 1257: con el contenido de entonces.
  const vieja = psql(`select '${e.lunes}'::date - 7`);
  const ciclo = randomUUID();
  psql(`insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en,
                                             limite_en, cerrada_en, cerrada_por)
        select '${ciclo}', '${e.unidadId}', '${e.servicioId}', j.id, '${vieja}', daterange('${vieja}'::date, '${vieja}'::date + 7),
               now() - interval '9 days', now() - interval '8 days', now() - interval '7 days', now() - interval '8 days',
               '${e.jefePersonal}'
          from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, dia_junta) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en,
              cerrada_en = excluded.cerrada_en, cerrada_por = excluded.cerrada_por;
        insert into public.colegiada_actas (unidad_id, servicio_id, ciclo_id, tipo, numero, contenido, corte_en, generada_por, generada_en)
        select c.unidad_id, c.servicio_id, c.id, 'acta', '90/2020',
               app.colegiada_encabezado_acta(c) || jsonb_build_object('formato', 'mesa', 'tablero', null, 'junta', '{}'::jsonb,
                 'mesa', app.mesa_acta_contenido_1175(c.unidad_id, c.id, '90/2020')),
               c.cerrada_en, c.cerrada_por, c.cerrada_en
          from public.colegiada_ciclos c where c.unidad_id = '${e.unidadId}' and c.semana = '${vieja}'`);
  const rv = await page.request.get(`/api/quirofano/pdf?tipo=acta&acta=${actaId(vieja)}`);
  expect(rv.status()).toBe(200);
  const tv = textoPdf(await rv.body(), "acta-anterior");
  expect(tv).toContain("4. La semana como quedó");
  expect(tv).toContain("9. Firmas");
  expect(tv).not.toContain("Anexo semanal");
  expect(tv).not.toContain("Cirujano sin asignar");
  await page.goto(`/quirofano/colegiada?semana=${vieja}`);
  const verGuardada = page.locator("[data-ver-acta]");
  if (!(await verGuardada.isVisible()))
    await page.locator("[data-mesa-fijar], .mesa-tira button").first().click();
  await verGuardada.click();
  await expect(page.locator("[data-vista-acta]")).toContainText("La semana como quedó");
  await expect(page.locator("[data-acta-version]")).toHaveCount(0);
});
