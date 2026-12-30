import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  entrarComoResidente,
  estudioDeImagen,
  irAlCensoTrasIngresar,
  nssFicticio,
  sembrarCensoIngreso,
} from "./apoyo/censo";
import { colisiones } from "./apoyo/colisiones";
import { pacienteEn } from "./apoyo/salidas";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Pedido 154 (1528): una operación suspendida no deja otra abierta.
 *  1. Al ingresar por cualquier vía a quien traía suspendida una de consulta externa, se ofrece y se liga esa misma; o se
 *     deja pendiente y no se liga.
 *  2. Operado de urgencia de lo mismo, la suspendida sale sola de Suspendidas, con aviso y «Deshacer», al
 *     cerrar y al volver a abrir la ya cerrada.
 * Datos ficticios. Con CAPTURAS_154=<carpeta> deja además las vistas.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({
  viewport: { width: 390, height: 844 },
  ...(process.env.CAPTURAS_154 ? { deviceScaleFactor: 2 } : {}),
});
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

type Servicio = Awaited<ReturnType<typeof sembrarCensoIngreso>>;
const CAPTURAS = process.env.CAPTURAS_154;
const foto = async (page: Page, nombre: string) => {
  if (!CAPTURAS) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
};

const embudo = (page: Page) => page.getByRole("dialog");
const paso = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => paso(page).locator("[data-pregunta]");
const opcion = (page: Page, nombre: string | RegExp) =>
  paso(page).getByRole("button", { name: nombre }).first();

/** Una cirugía suspendida hace dos días por falta de insumos; de Piso si trae estancia, si no de consulta externa. */
function suspendida(
  s: Servicio,
  o: { paciente: string; estancia?: string; material?: string },
): string {
  const id = randomUUID();
  psql(`insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_cie10,
            diagnostico_texto, procedimiento_planeado_cie9, procedimiento_planeado_texto, cirujano_id, veces_suspendida, requiere_material)
          values ('${id}', '${s.unidadId}', '${s.servicioId}', '${o.paciente}', ${o.estancia ? `'${o.estancia}'` : "null"},
            '${o.estancia ? "piso" : "externa"}', 'suspendida', 'S72.0', 'Fractura de cadera derecha', '79.35',
            'Clavo de fémur derecho', '${s.medicos[0].id}', 1, ${!!o.material});
        insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, tipo, grupo, causa, registrada_por, registrada_en, via)
          values ('${s.unidadId}', '${s.servicioId}', '${id}', 'suspendida', app.causa_grupo('falta_insumos'), 'falta_insumos',
            '${s.medicos[0].id}', now() - interval '2 days', 'mano');
        ${
          o.material
            ? `insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, creado_en, solicitada_en, solicitada_por)
          values ('${s.unidadId}', '${s.servicioId}', 'piso', '${id}', '${o.estancia}', '${o.material}', 'solicitado', now() - interval '2 days', now() - interval '2 days', '${s.medicos[0].id}');`
            : ""
        }`);
  return id;
}

/** «estado|abierta o cerrada|con qué se operó». */
const comoEsta = (id: string) =>
  psql(`select c.estado || '|' || case when s.resuelta_en is null then 'abierta' else 'cerrada' end || '|' || coalesce(s.operada_en_id::text, '')
          from public.cirugias c join public.cirugia_suspensiones s on s.cirugia_id = c.id where c.id = '${id}'`);
const DIA = /\d{1,2} de [a-z]+/;

/** Alguien con una suspendida de consulta externa, en el ingreso por esa vía y ya con su diagnóstico y su estudio. */
async function ingresando(page: Page, via: string) {
  const s = await sembrarCensoIngreso();
  const nss = nssFicticio();
  const paciente = randomUUID();
  psql(`insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
          values ('${paciente}', '${s.unidadId}', '${s.servicioId}', '${nss}', '1M1990OR', 'Paciente Prueba Suspendida')`);
  const cirugia = suspendida(s, { paciente });

  await entrarComoResidente(page, s);
  await page.goto(`/censo/ingresar?via=${via}`);
  await embudo(page).getByLabel("NSS").fill(nss);

  await paso(page)
    .getByRole("button", { name: /Paciente Prueba Suspendida/ })
    .click();
  await embudo(page).getByLabel("Buscar diagnóstico").fill("S72.0");
  await opcion(page, /S72\.0/).click();
  await embudo(page).getByLabel("Complemento diagnóstico").fill("Fractura de cadera derecha");
  await opcion(page, "Continuar").click();
  await estudioDeImagen(page, "no_aplica");
  return { paciente, cirugia };
}
const alResumen = (page: Page) =>
  embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();

test("al ingresar, la externa suspendida se ofrece y se liga esa misma", async ({ page }) => {
  const { paciente, cirugia } = await ingresando(page, "consulta_externa");
  await opcion(page, /^Se interna para operarse/).click();

  // La suspendida, con su día, su causa y su cirujano; no viene elegida.
  await expect(pregunta(page)).toHaveText("¿Cuál es su cirugía?");
  await expect(
    paso(page).getByText("Se suspendió y espera fecha: se reprograma esa misma."),
  ).toBeVisible();
  const suya = paso(page).locator(`[data-ligable="${cirugia}"]`);
  await expect(suya).toContainText(
    /Suspendida el \d{1,2} de [a-z]+ · Falta de insumos · Dr\. Prueba Uno/,
  );
  await expect(suya).toHaveAttribute("aria-pressed", "false");
  for (const tema of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: tema });
    await page.waitForTimeout(200);
    expect(await colisiones(page, "[data-paso]:not([data-saliente])"), tema).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: "light" });
  await foto(page, "ingreso-ligar");
  await suya.click();
  await expect(pregunta(page)).not.toHaveText("¿Cuál es su cirugía?");
  await opcion(page, /^Espera cama en urgencias/).click();
  await opcion(page, /^Acaba de llegar/).click();
  await expect(pregunta(page)).toHaveText("¿Tiene enfermedades crónicas?");
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await expect(embudo(page).getByText(/Se liga: suspendida el \d{1,2} de [a-z]+/)).toBeVisible();
  await foto(page, "ingreso-resumen");
  await opcion(page, "Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);

  // Es la misma: ligada a su internamiento, sigue por reprogramar y no hay otra.
  expect(
    psql(
      `select count(*) || '|' || count(c.estancia_id) from public.cirugias c where c.paciente_id = '${paciente}'`,
    ),
  ).toBe("1|1");
  expect(comoEsta(cirugia)).toBe("suspendida|abierta|");
});

for (const [via, entra, liga] of [
  ["urgencias", async () => {}, true],
  // «Ir al resumen» pasa antes por la pregunta.
  ["otro_servicio", alResumen, true],
  ["consulta_externa", (page: Page) => opcion(page, /^Otra razón/).click(), false],
] as const)
  test(`por ${via}${liga ? "" : ", otra razón"}: ${liga ? "se liga la misma" : "la deja pendiente y no se liga"}`, async ({
    page,
  }) => {
    const { paciente, cirugia } = await ingresando(page, via);
    await entra(page);
    await expect(pregunta(page)).toHaveText("¿Cuál es su cirugía?");
    const suya = paso(page).locator(`[data-ligable="${cirugia}"]`);
    await expect(suya).toHaveAttribute("aria-pressed", "false");
    expect(await colisiones(page, "[data-paso]:not([data-saliente])")).toEqual([]);
    await foto(page, `ingreso-${via}`);
    await (liga ? suya : opcion(page, /^Ninguna de estas/)).click();
    await expect(pregunta(page)).not.toHaveText("¿Cuál es su cirugía?");
    if (via !== "otro_servicio") await alResumen(page);
    // Lo que falte por contestar no es esto.
    const material = opcion(page, /^No requiere material|^No$/);
    const fila = embudo(page).locator("#s-suspendida");
    await expect(material.or(fila).first()).toBeVisible();
    if (!(await fila.isVisible())) await material.click();
    await expect(fila).toContainText(
      liga ? /Se liga: suspendida el \d{1,2} de [a-z]+/ : /Ninguna de estas/,
    );
    await foto(page, `resumen-${via}`);
    await opcion(page, "Ingresar al censo").click();
    await irAlCensoTrasIngresar(page);
    expect(
      psql(
        `select count(*) || '|' || count(c.estancia_id) from public.cirugias c where c.paciente_id = '${paciente}'`,
      ),
    ).toBe(liga ? "1|1" : "1|0");
    expect(comoEsta(cirugia)).toBe("suspendida|abierta|");
  });

test("si no se alcanzó a saber que trae una, no ingresa sin preguntarlo", async ({ page }) => {
  // La primera consulta con NSS y agregado es la de sus cirugías: se queda sin respuesta.
  let caidas = 0;
  let consultas = 0;
  await page.route("**/censo/ingresar**", async (ruta) => {
    const cuerpo = ruta.request().postData() ?? "";
    if (/^\["\d{10}","1M1990OR"\]$/.test(cuerpo) && ++consultas === 1) {
      caidas++;
      return ruta.abort();
    }
    return ruta.continue();
  });
  const { cirugia } = await ingresando(page, "urgencias");
  await expect(pregunta(page)).not.toHaveText("¿Cuál es su cirugía?");
  expect(caidas).toBe(1);
  await alResumen(page);
  const material = opcion(page, /^No requiere material|^No$/);
  const ingresar = opcion(page, "Ingresar al censo");
  await expect(material.or(ingresar).first()).toBeVisible();
  if (!(await ingresar.isVisible())) await material.click();
  await ingresar.click();
  await expect(pregunta(page)).toHaveText("¿Cuál es su cirugía?");
  await paso(page).locator(`[data-ligable="${cirugia}"]`).click();
  await expect(embudo(page).locator("#s-suspendida")).toContainText("Se liga: suspendida el");
  await opcion(page, "Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);
  expect(psql(`select estancia_id is not null from public.cirugias where id = '${cirugia}'`)).toBe(
    "t",
  );
});

test("operado de urgencia de lo mismo: sale de Suspendidas, y «Deshacer» la regresa con su material", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const { estanciaId } = await pacienteEn(s, {
    nombre: "Paciente Prueba Urgencia",
    cama: "311",
    protocolo: true,
    ingresoHaceHoras: 80,
  });
  const paciente = psql(`select paciente_id from public.estancias where id = '${estanciaId}'`);
  const antes = suspendida(s, { paciente, estancia: estanciaId, material: "Clavo ficticio" });
  const urgencia = randomUUID();
  psql(`insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_cie10,
            diagnostico_texto, procedimiento_planeado_cie9, procedimiento_planeado_texto, cirujano_id, solicitada_en)
          values ('${urgencia}', '${s.unidadId}', '${s.servicioId}', '${paciente}', '${estanciaId}', 'urgencia', 'programada', 'S72.0',
            'Fractura de cadera derecha', '79.35', 'Enclavado de fémur derecho', '${s.medicos[0].id}', now() - interval '4 hours')`);

  await entrarComoResidente(page, s);
  const contesta = (id: string, nombre: string | RegExp) =>
    page
      .locator(`[data-pregunta="${id}"]`)
      .getByRole("button", { name: nombre, exact: typeof nombre === "string" })
      .click();
  await page.goto(`/quirofano/cierre/${urgencia}`);
  await contesta("planeada", "Sí, esa");
  await contesta("complicaciones", "No");
  await contesta("sangrado", "50 ml");
  await contesta("herida", "Limpia");
  await contesta("sale", /^Prealta/);
  const horas = page.locator('[data-pregunta="horas"] input[type="time"]');
  if (await horas.count()) await expect(horas.first()).not.toHaveValue("");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("heading", { name: "Cirugía cerrada" })).toBeVisible();

  const aviso = page.locator("[data-suspendida-operada]");
  await expect(aviso).toContainText(new RegExp(`Salió de Suspendidas la del ${DIA.source}`));
  await expect(aviso).toContainText(
    "Es la misma operación y el mismo lado. Se canceló su material: Clavo ficticio",
  );
  expect(comoEsta(antes)).toBe(`cancelada|cerrada|${urgencia}`);
  await foto(page, "cierre-aviso");

  // Al volver a abrirla sigue ahí, sin encimarse.
  await page.goto(`/quirofano/cierre/${urgencia}`);
  await expect(page.locator("[data-cierre-registrado='realizada']")).toBeVisible();
  await expect(aviso).toHaveAttribute("data-suspendida-operada", "cerrada");
  for (const ancho of [390, 1280])
    for (const tema of ["light", "dark"] as const) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await page.emulateMedia({ colorScheme: tema });
      await page.waitForTimeout(200);
      expect(await colisiones(page, "[data-cierre-registrado]"), `${ancho} · ${tema}`).toEqual([]);
    }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "light" });
  await foto(page, "cierre-cerrada");

  // La suspendida dice qué pasó con ella.
  await page.goto(`/quirofano/cierre/${antes}`);
  await expect(page.getByRole("heading", { name: "Ya se operó" })).toBeVisible();
  await expect(
    page.getByText(new RegExp(`No: se operó de urgencia el ${DIA.source}`)),
  ).toBeVisible();
  await foto(page, "suspendida-ya-operada");

  await page.goto(`/quirofano/cierre/${urgencia}`);
  await aviso.getByRole("button", { name: "Deshacer" }).click();
  await expect(aviso).toContainText("Regresó a Suspendidas");
  await expect(aviso).toContainText("También regresó su material");
  await expect(aviso.getByRole("button", { name: "Deshacer" })).toHaveCount(0);
  await foto(page, "cierre-deshecho");
  expect(comoEsta(antes)).toBe("suspendida|abierta|");
  expect(
    psql(
      `select count(*) from public.solicitudes_material where cirugia_id = '${antes}' and anulada_en is null`,
    ),
  ).toBe("1");
  expect(psql(`select estado from public.cirugias where id = '${urgencia}'`)).toBe("realizada");
});
