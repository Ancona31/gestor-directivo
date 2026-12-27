import { expect, test, type Page } from "@playwright/test";
import { sembrarContratoDhs } from "./apoyo/material";
import { clienteJefe, entrarJefe, sembrarMiServicio, uuid } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Subir el Excel de un contrato en la pantalla, con un libro inventado que se arma aquí: encabezados abreviados
 * bajo títulos combinados, claves que no están en el catálogo, y una tabla que hay que señalar a mano. Lo que
 * hace la base se prueba en supabase/tests/1276 a 1279 y en material-excel-api.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);

type Celda = string | number | null;
interface Hoja {
  nombre: string;
  filas: Celda[][];
  /** Filas de título, combinadas de la columna A a la I. */
  titulos?: number[];
}
const letra = (c: number) => String.fromCharCode(65 + c);

/** El libro como lo entrega el lector de Excel; viaja como el contenido del archivo. */
const archivo = (...hojas: Hoja[]) => ({
  name: "contrato-de-prueba.xlsx",
  mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  buffer: Buffer.from(
    JSON.stringify({
      SheetNames: hojas.map((h) => h.nombre),
      Sheets: Object.fromEntries(
        hojas.map((h) => [
          h.nombre,
          {
            "!ref": `A1:M${h.filas.length}`,
            "!merges": (h.titulos ?? []).map((r) => ({ s: { r, c: 0 }, e: { r, c: 8 } })),
            ...Object.fromEntries(
              h.filas.flatMap((f, r) =>
                f.flatMap((v, c) => (v === null ? [] : [[`${letra(c)}${r + 1}`, { v }]])),
              ),
            ),
          },
        ]),
      ),
    }),
  ),
});

async function preparar(page: Page) {
  const e = await sembrarMiServicio();
  const jefe = await clienteJefe(e.j);
  await sembrarContratoDhs(e, jefe);
  // El lector se baja de su CDN: aquí, uno que contesta el libro que trae el archivo.
  await page.addInitScript(() =>
    Object.assign(window, {
      XLSX: { read: (datos: ArrayBuffer) => JSON.parse(new TextDecoder().decode(datos)) },
    }),
  );
  await entrarJefe(page, e.j);
  /** Dos claves que sí están en el catálogo y ya trae este contrato, con su descripción. */
  const claves = psql(
    `select n.clave || '|' || regexp_replace(n.descripcion_completa, '\\s+', ' ', 'g')
       from public.contrato_claves k join public.claves_material_nacional n on n.clave = k.clave
      where k.servicio_id = '${uuid(e.servicioId)}' order by k.clave limit 2`,
  )
    .split("\n")
    .map((l) => l.split(/\|(.*)/).slice(0, 2) as [string, string]);
  const cargas = () =>
    psql(
      `select coalesce(string_agg(claves || '/' || fuera, ',' order by creado_en), '')
         from public.importaciones_contrato where servicio_id = '${uuid(e.servicioId)}'`,
    );
  return { e, claves, cargas };
}

async function subir(page: Page, ...hojas: Hoja[]) {
  await page.goto("/configuracion/material/proveedores");
  const empresa = page
    .getByRole("list", { name: "Proveedores" })
    .getByRole("button", { name: /Ortopédica Ejemplo del Norte/ });
  await esperarHidratacion(empresa);
  await empresa.click();
  await page.getByRole("button", { name: "Subir su Excel" }).first().click({ timeout: 20_000 });
  await page.getByLabel("Excel del contrato").setInputFiles(archivo(...hojas));
  await page.getByRole("button", { name: "Siguiente" }).click();
}

/** Los renglones de ejemplo de «2. Columnas». */
const ejemplos = (page: Page) =>
  page.getByRole("region", { name: "Así se leen tus renglones" }).getByRole("listitem");
const asiEstaBien = (page: Page) => page.getByRole("button", { name: "Así está bien" });
const aplicar = (page: Page) => page.getByRole("button", { name: "Aplicar", exact: true });
const partes = (clave: string) => clave.split(".") as [string, string, string];

test("se lee solo, y lo que no está en el catálogo se deja fuera junto, con «Deshacer»", async ({
  page,
}) => {
  const { claves, cargas } = await preparar(page);
  const renglon = (
    n: number,
    [g, ge, es]: readonly [Celda, Celda, Celda],
    texto: string,
  ): Celda[] => [
    n === 1 ? "UNICA" : null,
    n,
    "Región de prueba",
    "Sistema de prueba",
    g,
    ge,
    es,
    texto,
    "PZA",
    1,
    100,
    100,
    116,
  ];
  const [[primera, descripcion], [segunda]] = claves;
  const [g, ge, es] = partes(primera);
  await subir(
    page,
    { nombre: "Resumen", filas: [["UNIDAD", "PRESUPUESTO"]] },
    {
      nombre: "Tabla",
      titulos: [0, 2],
      filas: [
        ["DEPENDENCIA DE PRUEBA"],
        [],
        ["ANEXO DE SISTEMAS DE PRUEBA"],
        [
          "Partida",
          "Renglón",
          "REGION ANATOMICA",
          "SISTEMA",
          "GPO",
          "GEN ",
          "ESP",
          "DESC CB",
        ].concat(["UNI", "CANT", "PRECIO UNITARIO", "MONTO", "MONTO CON IVA"]),
        // Como número: la app repone los ceros.
        renglon(1, [Number(g), Number(ge), Number(es)], descripcion),
        renglon(2, partes(segunda), "Silla de ruedas plegable con descansabrazos de prueba"),
        renglon(3, ["060", 999, 9001], "Pieza inventada uno"),
        renglon(4, ["060", "999", "9002"], "Pieza inventada dos"),
        renglon(5, ["060", "999", "9003"], "Pieza inventada tres"),
      ],
    },
  );
  await expect(page.getByText("Columnas E, F y G")).toBeVisible();
  await expect(page.getByText(/Hoja «Tabla», encabezados en la fila 4/)).toBeVisible();
  await expect(ejemplos(page)).toHaveCount(3);
  const conCeros = ejemplos(page).first();
  await expect(conCeros).toContainText("Fila 5 · hoja «Tabla»");
  for (const t of [`GPO: ${Number(g)}`, `ESP: ${Number(es)}`, primera, "$100.00"])
    await expect(conCeros).toContainText(t);
  await expect(conCeros).toContainText("Se agregó 1 cero");
  await expect(
    page.getByText(
      /catálogo nacional de trauma, ortopedia y columna; nada se guarda hasta aplicar/,
    ),
  ).toBeVisible();
  await asiEstaBien(page).click();

  await page
    .getByRole("tab", { name: /La clave no está en el catálogo/ })
    .click({ timeout: 20_000 });
  const juntas = page.getByRole("button", { name: "Dejar fuera las 3 juntas" });
  await juntas.click();
  const dialogo = page.getByRole("dialog", { name: "Dejar fuera 3 claves" });
  for (const n of [1, 2, 3]) await expect(dialogo).toContainText(`060.999.900${n}`);
  await expect(dialogo).not.toContainText(segunda);
  await dialogo.getByRole("button", { name: "Dejar fuera las 3" }).click();
  await expect(dialogo).toHaveCount(0);
  // El botón que se tocó ya no está: el teclado sigue en «Deshacer».
  await expect(page.getByRole("button", { name: "Deshacer" })).toBeFocused();
  // Solo falta la de otra descripción, que se decide aparte y sin nada en bloque.
  await expect(page.getByText("3 claves se quedan fuera")).toBeVisible();
  await expect(page.getByText("Falta 1 por decidir")).toBeVisible();

  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByText("Faltan 4 por decidir")).toBeVisible();
  await expect(juntas).toBeFocused();
  await expect(page.getByText("3 claves se quedan fuera")).toHaveCount(0);
  await expect(aplicar(page)).toBeDisabled();

  await juntas.click();
  await dialogo.getByRole("button", { name: "Dejar fuera las 3" }).click();
  await expect(page.getByRole("tab", { name: /La descripción no coincide/ })).toHaveAttribute(
    "aria-selected",
    "true",
    { timeout: 20_000 },
  );
  await expect(page.getByRole("button", { name: /juntas/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Homologar con el catálogo" }).click();
  await expect(page.getByText("Todo decidido")).toBeVisible();
  await aplicar(page).click();
  await expect(page.getByRole("heading", { name: "Listo" })).toBeVisible({ timeout: 20_000 });
  expect(cargas()).toBe("2/3");
});

test("sin clave ni descripción no se puede seguir, y lo señalado se recuerda con la hoja renombrada", async ({
  page,
}) => {
  const { claves, cargas } = await preparar(page);
  const tabla = (nombre: string, arriba: Celda[][]): Hoja => ({
    nombre,
    titulos: arriba.map((_, r) => r),
    filas: [
      ...arriba,
      ["Núm.", "Artículo", "Concepto", "Precio unitario"],
      ...claves.map(([clave, texto], i): Celda[] => [i + 1, clave, texto, 100 + i]),
    ],
  });
  await subir(page, tabla("Hoja de prueba", []));
  await expect(asiEstaBien(page)).toBeDisabled();
  await expect(asiEstaBien(page)).toHaveAccessibleDescription(
    "Falta señalar la columna de la clave y la de la descripción",
  );
  await page.getByLabel("Columna de la clave").selectOption({ label: "B · Artículo" });
  await expect(page.getByText("Falta señalar la columna de la descripción")).toBeVisible();
  await expect(asiEstaBien(page)).toBeDisabled();
  await page.getByLabel("Descripción", { exact: true }).selectOption({ label: "C · Concepto" });
  await expect(page.getByText(/Falta señalar/)).toHaveCount(0);
  await expect(page.getByText(/No reconocí/)).toHaveCount(0);
  await asiEstaBien(page).click();
  await expect(aplicar(page)).toBeEnabled({ timeout: 20_000 });
  await aplicar(page).click();
  await expect(page.getByRole("heading", { name: "Listo" })).toBeVisible({ timeout: 20_000 });
  expect(cargas()).toBe("2/0");

  await subir(
    page,
    { nombre: "Resumen", filas: [["UNIDAD", "PRESUPUESTO"]] },
    tabla("Otro nombre", [["TÍTULO DE PRUEBA"], ["OTRO TÍTULO DE PRUEBA"]]),
  );
  await expect(page.getByText(/Hoja «Otro nombre», encabezados en la fila 3/)).toBeVisible();
  await expect(page.getByText("Columna B", { exact: true })).toBeVisible();
  await expect(asiEstaBien(page)).toBeEnabled();
});

test("si cambió un encabezado señalado, esa columna no se adivina", async ({ page }) => {
  const { claves, cargas } = await preparar(page);
  const tabla = (...encabezados: string[]): Hoja => ({
    nombre: "Hoja de prueba",
    filas: [encabezados, ...claves.map(([clave, texto], i): Celda[] => [clave, texto, 100 + i])],
  });
  const precio = page.getByLabel("Precio unitario sin IVA");
  await subir(page, tabla("Artículo", "Concepto", "Importe"));
  await page.getByLabel("Columna de la clave").selectOption({ label: "A · Artículo" });
  await page.getByLabel("Descripción", { exact: true }).selectOption({ label: "B · Concepto" });
  await precio.selectOption({ label: "C · Importe" });
  await asiEstaBien(page).click();
  await expect(aplicar(page)).toBeEnabled({ timeout: 20_000 });
  await aplicar(page).click();
  await expect(page.getByRole("heading", { name: "Listo" })).toBeVisible({ timeout: 20_000 });
  expect(cargas()).toBe("2/0");

  await subir(page, tabla("Artículo", "Concepto", "Cantidad"));
  await expect(page.getByText("No reconocí la columna del precio")).toBeVisible();
  await expect(asiEstaBien(page)).toBeDisabled();
  await expect(asiEstaBien(page)).toHaveAccessibleDescription(
    "Falta señalar la columna del precio",
  );
  await expect(precio).toHaveValue("");
  await precio.selectOption({ label: "No viene" });
  await expect(page.getByText(/No reconocí/)).toHaveCount(0);
  await expect(asiEstaBien(page)).toBeEnabled();

  await subir(page, tabla("Modelo", "Concepto", "Importe"));
  await expect(page.getByText("No reconocí la columna de la clave")).toBeVisible();
  await expect(asiEstaBien(page)).toBeDisabled();
});

test("con dudas o sin claves válidas no se puede seguir", async ({ page }) => {
  const { claves } = await preparar(page);
  const maximo: Hoja = {
    nombre: "Precios",
    filas: [
      ["CLAVE", "DESCRIPCIÓN", "PRECIO MÍNIMO", "PRECIO MÁXIMO"],
      ...claves.map(([clave, texto], i): Celda[] => [clave, texto, 100 + i, 900 + i]),
    ],
  };
  await subir(page, maximo);
  await expect(ejemplos(page).first()).toContainText("Precio sin reconocer");
  await expect(asiEstaBien(page)).toHaveAccessibleDescription(
    "Falta señalar la columna del precio",
  );
  await page.getByLabel("Precio unitario sin IVA").selectOption({ label: "C · PRECIO MÍNIMO" });
  await expect(ejemplos(page).first()).toContainText("$100.00");
  await page.getByLabel("Precio unitario sin IVA").selectOption({ label: "D · PRECIO MÁXIMO" });
  await expect(ejemplos(page).first()).toContainText("$900.00");
  await expect(asiEstaBien(page)).toBeEnabled();

  await subir(page, {
    nombre: "Resumen",
    filas: [
      ["SISTEMA", "CLAVE", "DESCRIPCIÓN", "PRECIO"],
      ["Uno", 12, "Resumen de prueba", 100],
      ["Dos", 30, "Otro resumen de prueba", 200],
    ],
  });
  await expect(asiEstaBien(page)).toBeDisabled();
  await expect(asiEstaBien(page)).toHaveAccessibleDescription(
    "Ningún renglón sale con una clave válida: revisa la columna de la clave",
  );

  // Con pocas claves válidas avisa, pero deja seguir.
  await subir(page, {
    nombre: "Con renglones sin clave",
    filas: [
      ["CLAVE", "DESCRIPCIÓN", "PRECIO UNITARIO"],
      [claves[0][0], claves[0][1], 100],
      ...Array.from({ length: 9 }, (_, i): Celda[] => [
        `S/C ${i + 1}`,
        `Pieza sin clave ${i + 1}`,
        50,
      ]),
    ],
  });
  await expect(asiEstaBien(page)).toHaveAccessibleDescription(/^Solo 1 de 10 renglones sale/);
  await asiEstaBien(page).click();
  await expect(page.getByText(/por decidir/).first()).toBeVisible();
});

test("clave con terminación: se guarda completa; y se dice qué renglones no se leyeron", async ({
  page,
}) => {
  const { claves, cargas } = await preparar(page);
  const [[una, textoUna], [dos, textoDos]] = claves;
  await subir(page, {
    nombre: "Con terminación",
    filas: [
      ["CLAVE", "DESCRIPCIÓN", "PRECIO UNITARIO"],
      ["PLACAS", null, null],
      [`${una}.00.01`, textoUna, 100],
      [`${dos}.00.01`, textoDos, 200],
      ["TOTAL", null, 300],
      ["060.725.1642.00.01", "Pieza de prueba", 100],
    ],
  });
  await expect(ejemplos(page).first()).toContainText(`${una}.00.01`);
  await expect(ejemplos(page).first()).toContainText(
    "«.00.01» es su terminación: con otra, es otra pieza",
  );
  await expect(page.getByText("Se saltaron 3 renglones: filas 2, 5 y 6.")).toBeVisible();
  await expect(page.getByText("Hay claves después de la fila 5")).toBeVisible();
  if (process.env.CAPTURA_113)
    await page.screenshot({ path: process.env.CAPTURA_113, fullPage: true });
  await asiEstaBien(page).click();
  await expect(page.getByText("Todo decidido")).toBeVisible();
  await aplicar(page).click();
  await expect.poll(cargas, { timeout: 20_000 }).not.toBe("");
  expect(
    psql(`select string_agg(r.clave || ' ' || r.clave_excel, ',' order by r.fila)
            from public.importacion_renglones r where r.clave_excel like '%.00.01' and r.importacion_id =
                 (select id from public.importaciones_contrato order by creado_en desc limit 1)`),
  ).toBe(`${una} ${una}.00.01,${dos} ${dos}.00.01`);
});

test("la misma clave con dos terminaciones: separadas en el contrato, al pedir y en lo usado", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const foto = async (nombre: string) => {
    if (!process.env.CAPTURAS_TERMINACION) return;
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${process.env.CAPTURAS_TERMINACION}/${nombre}.png` });
  };
  const { e, cargas } = await preparar(page);
  const PLACA = "060.725.6609";
  const texto = psql(
    `select regexp_replace(descripcion_completa, '\\s+', ' ', 'g') from public.claves_material_nacional where clave = '${PLACA}'`,
  );
  const contrato = () =>
    psql(`select string_agg(clave || terminacion || '=' || coalesce(precio_unitario::integer::text, '-'), ' ' order by terminacion)
            from public.contrato_claves where servicio_id = '${uuid(e.servicioId)}' and clave = '${PLACA}' and activo`);
  const libro = (segunda: number): Hoja => ({
    nombre: "Dos terminaciones",
    filas: [
      ["CLAVE", "DESCRIPCIÓN", "PRECIO UNITARIO"],
      ["CADERA", null, null],
      [`${PLACA}.00.01`, texto, 100],
      [`${PLACA}.00.02`, texto, segunda],
    ],
  });
  const subirYAplicar = async (segunda: number, cuantas: number) => {
    await subir(page, libro(segunda));
    await asiEstaBien(page).click();
    await expect(page.getByText("Esta clave viene dos veces")).toHaveCount(0);
    await expect(page.getByText("Todo decidido")).toBeVisible();
    await foto(`1-cotejo-${cuantas}`);
    await aplicar(page).click();
    await expect
      .poll(() => cargas().split(",").filter(Boolean).length, { timeout: 20_000 })
      .toBe(cuantas);
  };
  expect(contrato()).toBe(`${PLACA}=-`);
  await subirYAplicar(120, 1);
  expect(contrato()).toBe(`${PLACA}.00.01=100 ${PLACA}.00.02=120`);
  // Subirlo otra vez no las duplica.
  await subirYAplicar(125, 2);
  expect(contrato()).toBe(`${PLACA}.00.01=100 ${PLACA}.00.02=125`);

  // En su grupo se ven las dos, cada una con su precio.
  await page.goto("/configuracion/material/proveedores");
  const empresa = page
    .getByRole("list", { name: "Proveedores" })
    .getByRole("button", { name: /Ortopédica Ejemplo del Norte/ });
  await esperarHidratacion(empresa);
  await expect(empresa).toContainText("10 claves");
  await empresa.click();
  await page
    .getByRole("button", { name: /^Cadera/ })
    .first()
    .click();
  await expect(page.getByText(`${PLACA}.00.01`)).toBeVisible();
  await expect(page.getByText(`${PLACA}.00.02`)).toBeVisible();
  await page.getByText(`${PLACA}.00.02`).scrollIntoViewIfNeeded();
  await foto("2-grupo");

  // Se piden las dos.
  psql(
    `update public.cirugias set procedimiento_planeado_cie9 = '79.35' where id = '${uuid(e.cx.ana)}'`,
  );
  await page.goto(`/quirofano?vista=dia&fecha=${e.dia(0)}`);
  await page.locator(`[data-ms-chip="${e.prog.ana}"]`).first().click({ timeout: 30_000 });
  await page.getByRole("button", { name: "Elegir material" }).click();
  const panel = page.locator("dialog[open]").filter({ has: page.locator("[data-panel-material]") });
  await panel.getByLabel("Buscar sistema").fill("DHS");
  await panel.locator('[data-sistema="DHS"]').first().click();
  const piezas = panel.locator(`[data-pieza="${PLACA}"]`);
  await expect(piezas).toContainText("Falta elegir la terminación");
  await foto("3-pedir-falta");
  await piezas.getByRole("button", { name: ".00.01", exact: true }).click();
  await piezas.getByRole("button", { name: "+ Otra terminación" }).click();
  await piezas.nth(1).getByRole("button", { name: ".00.02", exact: true }).click();
  await expect(piezas.nth(1)).toContainText(`${PLACA}.00.02`);
  await foto("4-pedir");
  await panel.getByRole("button", { name: "Guardar material" }).click();
  await expect(page.getByRole("dialog", { name: "Material guardado" })).toBeVisible({
    timeout: 20_000,
  });
  expect(
    psql(`select string_agg(r.clave || r.terminacion, ' ' order by r.terminacion) from public.solicitud_material_renglones r
           where r.servicio_id = '${uuid(e.servicioId)}' and r.clave = '${PLACA}'`),
  ).toBe(`${PLACA}.00.01 ${PLACA}.00.02`);
  await page.getByRole("button", { name: "Imprimir solicitud" }).last().click();
  await expect(page.getByRole("dialog", { name: "Solicitud de material" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("Generando la vista previa")).toHaveCount(0, { timeout: 30_000 });
  await foto("5-vale");

  // Lo usado: cada una es su pieza; cambiarla mueve lo anotado y el costo es el suyo.
  psql(`update public.programaciones_quirofano
           set inicio = now() - interval '3 hours', fin = now() - interval '1 hour',
               fecha = app.hoy_de_la_unidad('${uuid(e.unidadId)}')
         where id = '${uuid(e.prog.ana)}';
        update public.cirugias set estado = 'realizada', entrada_quirofano = now() - interval '3 hours',
               salida_quirofano = now() - interval '1 hour'
         where id = '${uuid(e.cx.ana)}'`);
  await page.goto(`/quirofano/cierre/${e.cx.ana}`);
  const caja = page.locator(`[data-material-usado-de="${e.cx.ana}"]`);
  const completar = caja.getByRole("button", { name: "Completarlo" });
  await esperarHidratacion(completar);
  await completar.click();
  const hoja = page.getByRole("dialog", { name: "Material usado" }).last();
  const usada = hoja.locator(`[data-clave="${PLACA}"]`).filter({ hasText: `${PLACA}.00.02` });
  await usada.locator("input").fill("4");
  await usada.locator("input").press("Enter");
  await expect(usada.getByRole("button", { name: ".00.02", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // Las terminaciones van abajo, en su renglón: el nombre conserva su ancho.
  expect((await usada.locator(".mto-us-d").boundingBox())!.width).toBeGreaterThan(150);
  await foto("6-usado");
  await hoja.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(caja).toContainText(`${PLACA}.00.02`, { timeout: 20_000 });
  await foto("7-anotado");
  expect(
    psql(`select string_agg(r.terminacion || '=' || c.precio_unitario::integer, ' ') from public.material_usado_renglones r
            join public.material_usado_costos c on c.renglon_id = r.id
           where r.servicio_id = '${uuid(e.servicioId)}' and r.anulado_en is null`),
  ).toBe(".00.02=125");
});
