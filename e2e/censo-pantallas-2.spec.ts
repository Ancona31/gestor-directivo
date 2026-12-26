import { expect, test, type Browser, type Page } from "@playwright/test";
import { abrirSeccion } from "./apoyo/secciones";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
  clienteDePruebas,
  psql,
} from "./apoyo/supabase";

// Pantallas del censo, ronda 2 (docs/decisiones/2026-11-29-ronda-nocturna.md y "Gravedad" de
// 2026-11-30-acceso.md): pendientes libres y del jefe, ocupación con sobreocupación, gravedad con
// motivo, valoraciones con comentario, reasignar/retirar/restituir y catálogo de camas.
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1440, height: 900 } });
// Recorridos largos (varias sesiones y navegaciones): margen para el contenedor compartido.
test.describe.configure({ timeout: 90_000 });

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

function bd() {
  return clienteDePruebas();
}

const nss = () => String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10);

/** Servicio propio con jefe y un ingreso (o varios) hechos por el residente. */
async function servicio(nombres = ["Paciente Prueba R2 Uno"]) {
  const j = await sembrarJefatura();
  const dispositivo = await dispositivoDe(j.servicioId, j.residente);
  const estancias: string[] = [];
  for (const [i, nombre] of nombres.entries()) {
    const { data, error } = await dispositivo.schema("app").rpc("fn_ingresar_paciente", {
      p_diagnostico_cie10: "T14.2",
      p_clave_idempotencia: crypto.randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nss(),
      p_agregado: "1M1980OR",
      p_diagnostico_texto: "Fractura de prueba",
      p_cama: `R2-${i + 1}`,
    });
    if (error) throw new Error(`ingreso: ${error.message}`);
    estancias.push((data as { estancia_id: string }).estancia_id);
  }
  return { j, dispositivo, estancias };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

async function residenteEn(browser: Browser, j: Jefatura) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  return { ctx, page };
}

/** Abre la ficha (inspector) desde la tabla del censo de escritorio. */
async function abrirFicha(page: Page, nombre: string) {
  await page.goto("/censo");
  await page
    .getByRole("region", { name: "Pacientes del censo (datos de prueba)" })
    .locator("tr[data-clave]", { hasText: nombre })
    .locator('td[data-columna="edad"]')
    .click();
  const ficha = page.getByRole("dialog", { name: nombre, exact: true });
  await expect(ficha).toBeVisible();
  return ficha;
}

async function abrirMas(ficha: ReturnType<Page["getByRole"]>) {
  const mas = ficha.getByRole("button", { name: "Abrir todo" });
  if ((await mas.getAttribute("aria-expanded")) !== "true") await mas.click();
}

test("el jefe asigna un pendiente libre desde la tabla; al equipo le llega nuevo y del jefe", async ({
  page,
  browser,
}) => {
  const { j, estancias } = await servicio();
  await entrarJefe(page, j);
  await page.goto("/censo");
  // «Tarea» va apagada de fábrica (ronda del 2 dic, punto 16): el jefe la prende en «Columnas».
  await page.getByRole("button", { name: "Columnas", exact: true }).click();
  await page.getByRole("checkbox", { name: "Mostrar Tarea" }).check();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Agregar pendiente a Paciente Prueba R2 Uno" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar pendiente" });
  await tarjeta
    .getByRole("textbox", { name: "Pendiente" })
    .fill("Solicitar interconsulta a Hematología");
  await tarjeta.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(tarjeta).toBeHidden();
  const leer = async () =>
    (
      await bd()
        .from("pendientes")
        .select("id, tipo, descripcion, del_jefe, visto_en")
        .eq("estancia_id", estancias[0])
        .eq("tipo", "otro")
    ).data ?? [];
  await expect.poll(async () => (await leer()).length).toBe(1);
  expect((await leer())[0]).toMatchObject({ del_jefe: true, visto_en: null });

  // El residente: "Otros" con "1 nuevo · 1 del jefe" en Hoy en el piso.
  const { ctx, page: celular } = await residenteEn(browser, j);
  await abrirSeccion(celular, "pendientes");
  const otros = celular.getByRole("button", { name: /^Otros: 1/ });
  await expect(otros).toBeVisible();
  await expect(otros).toContainText("1 nuevo");
  await expect(otros).toContainText("1 del jefe");

  // Al abrir la ficha lo ve marcado y queda visto PARA ÉL (lote 4: "nuevo" es por persona).
  const ficha = await abrirFicha(celular, "Paciente Prueba R2 Uno");
  const fila = ficha.getByRole("button", {
    name: "Resolver: Solicitar interconsulta a Hematología",
  });
  await expect(fila).toContainText("Nuevo");
  await expect(fila).toContainText("Del jefe");
  const vistos = async () =>
    (
      await bd()
        .from("pendientes_vistos")
        .select("personal_id")
        .eq("pendiente_id", (await leer())[0].id)
    ).data ?? [];
  await expect.poll(async () => (await vistos()).length).toBe(1);
  expect((await leer())[0].visto_en).toBeNull();

  // El jefe lo creó: para él nunca fue nuevo.
  const fichaJefe = await abrirFicha(page, "Paciente Prueba R2 Uno");
  // Para el jefe el toque del renglón es lo que sigue, como para los demás (26 dic).
  const filaJefe = fichaJefe.getByRole("button", {
    name: "Imprimir solicitud: Solicitar interconsulta a Hematología",
  });
  await expect(filaJefe).toBeVisible();
  await expect(filaJefe).not.toContainText("Nuevo");
  expect(await vistos(), "el jefe no registra visto de lo suyo").toHaveLength(1);

  // Y agrega uno propio con texto libre: dos toques más escribir.
  await ficha.getByRole("button", { name: "Agregar pendiente" }).click();
  const propia = celular.getByRole("dialog", { name: "Agregar pendiente" });
  await propia.getByRole("textbox", { name: "Pendiente" }).fill("Pedir valoración por Nefrología");
  await propia.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect.poll(async () => (await leer()).length).toBe(2);
  const nueva = (await leer()).find((x) => x.descripcion === "Pedir valoración por Nefrología");
  expect(nueva?.del_jefe).toBe(false);
  await ctx.close();
});

test("ocupación: el que espera cama cuenta y se ve la sobreocupación en naranja, sin rojo", async ({
  browser,
}) => {
  const { j } = await servicio(["Paciente Prueba R2 Uno", "Paciente Prueba R2 Dos"]);
  await bd()
    .from("configuracion_servicio")
    .update({ camas_censables: 1 })
    .eq("servicio_id", j.servicioId);
  const { ctx, page } = await residenteEn(browser, j);
  await expect(page.getByText("2/1")).toBeVisible();
  const sobre = page.getByText("Sobreocupación +100 %");
  await expect(sobre).toBeVisible();
  expect(await sobre.evaluate((el) => el.className)).not.toMatch(/rojo/);
  expect(await sobre.evaluate((el) => el.className)).toMatch(/naranja/);
  await ctx.close();
});

test("marcar grave con un motivo sugerido y quitarlo (cualquier médico)", async ({ browser }) => {
  const { j, estancias } = await servicio();
  const { ctx, page } = await residenteEn(browser, j);
  const ficha = await abrirFicha(page, "Paciente Prueba R2 Uno");
  await abrirMas(ficha);
  // Un solo camino para marcar grave: el embudo de un toque (f1-salidas).
  await ficha.getByRole("link", { name: /^Marcar grave/ }).click();
  const tarjeta = page.getByRole("dialog", { name: /^Marcar grave/ });
  await tarjeta.getByRole("button", { name: /^Derrame pleural/ }).click();
  // Guarda en ese toque y regresa a la ficha con la barra «Sigue» (sin «Listo», e3-embudos-cortos).
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText("Marcado grave");
  const estancia = async () =>
    (await bd().from("estancias").select("grave, grave_motivo").eq("id", estancias[0]).single())
      .data;
  await expect.poll(estancia).toMatchObject({ grave: true, grave_motivo: "Derrame pleural" });
  await expect(ficha.getByText("Grave · Derrame pleural")).toBeVisible();
  // Ningún rastro de "impedimentos".
  await expect(page.getByText(/impedimento/i)).toHaveCount(0);

  await abrirMas(ficha);
  await ficha.getByRole("button", { name: /^Quitar grave/ }).click();
  await expect.poll(estancia).toMatchObject({ grave: false });
  await ctx.close();
});

test("valoraciones: 'Apto con recomendaciones' arriba de la ficha, se corrige sin perder la anterior, y el motivo del no apto a la vista", async ({
  browser,
}) => {
  const { j, dispositivo, estancias } = await servicio();
  for (const [tipo, resultado, nota] of [
    ["vpo", "apto_con_recomendaciones", "Corregir Hb antes de la cirugía"],
    ["vpa", "no_apto", "TSH elevada; control tiroideo antes de operar"],
  ] as const) {
    const { error } = await dispositivo.schema("app").rpc("fn_capturar_valoracion", {
      p_estancia: estancias[0],
      p_tipo: tipo,
      p_resultado: resultado,
      p_nota: nota,
    });
    expect(error).toBeNull();
  }
  const { ctx, page } = await residenteEn(browser, j);
  const ficha = await abrirFicha(page, "Paciente Prueba R2 Uno");
  // Sin desplegar "Más": las recomendaciones, arriba, tal cual se escribieron.
  const tarjeta = ficha.getByRole("region", { name: "Con recomendaciones" });
  await expect(tarjeta).toContainText("Corregir Hb antes de la cirugía");
  await expect(
    ficha.getByText("VPA no apto: TSH elevada; control tiroideo antes de operar"),
  ).toBeVisible();
  await abrirMas(ficha);
  const valoraciones = ficha.getByRole("region", { name: "Valoraciones" });
  await expect(valoraciones.getByText("Apto con recomendaciones")).toBeVisible();
  await expect(valoraciones.getByText("Corregir Hb antes de la cirugía")).toBeVisible();
  await expect(ficha.getByText(/condicionad/i)).toHaveCount(0);
  // «Editar recomendaciones»: la nueva queda vigente; la anterior, anulada (no se pisa).
  await tarjeta.getByRole("button", { name: "Editar recomendaciones" }).click();
  const hoja = page.getByRole("dialog", { name: "Editar recomendaciones" });
  await hoja.getByLabel("¿Qué recomendaciones dejó?").fill("Transfundir 1 paquete globular antes");
  await hoja.getByRole("button", { name: "Guardar" }).click();
  await expect(tarjeta).toContainText("Transfundir 1 paquete globular antes");
  await expect
    .poll(() =>
      psql(`select string_agg(nota || ' | ' || coalesce(anulado_motivo, 'vigente'), ' ; ' order by creado_en)
              from public.valoraciones where estancia_id = '${estancias[0]}' and tipo = 'vpo'`),
    )
    .toBe(
      "Corregir Hb antes de la cirugía | Recomendaciones corregidas ; Transfundir 1 paquete globular antes | vigente",
    );
  await ctx.close();
});

test("solo el jefe: reasigna el tratante, retira por error y restituye desde Jefatura", async ({
  page,
  browser,
}) => {
  const { j, estancias } = await servicio();
  const tratante = async () =>
    (
      await bd()
        .from("estancias")
        .select("medico_tratante_id, invalidada_en")
        .eq("id", estancias[0])
        .single()
    ).data!;
  const antes = (await tratante()).medico_tratante_id;

  // El residente no ve las acciones del jefe.
  const residente = await residenteEn(browser, j);
  const suya = await abrirFicha(residente.page, "Paciente Prueba R2 Uno");
  await abrirMas(suya);
  await expect(suya.getByRole("button", { name: /Reasignar médico tratante/ })).toHaveCount(0);
  await residente.ctx.close();

  await entrarJefe(page, j);
  let ficha = await abrirFicha(page, "Paciente Prueba R2 Uno");
  await abrirMas(ficha);
  await ficha.getByRole("button", { name: /^Reasignar médico tratante/ }).click();
  const lista = page.getByRole("dialog", { name: "Reasignar médico tratante" });
  await expect(
    lista
      .getByRole("button")
      .filter({ hasText: /pacientes?/ })
      .first(),
  ).toBeVisible();
  // Un médico distinto del actual (el actual queda deshabilitado).
  await lista
    .locator("button:not([disabled])")
    .filter({ hasText: /pacientes?/ })
    .first()
    .click();
  await expect.poll(async () => (await tratante()).medico_tratante_id).not.toBe(antes);

  ficha = await abrirFicha(page, "Paciente Prueba R2 Uno");
  await abrirMas(ficha);
  await ficha.getByRole("button", { name: /^Retirar por error/ }).click();
  const retirar = page.getByRole("dialog", { name: "Retirar por error" });
  await expect(retirar.getByText(/no cuenta en ninguna estadística/)).toBeVisible();
  await retirar.getByRole("textbox").fill("Se capturó dos veces");
  await retirar.getByRole("button", { name: "Retirar del censo" }).click();
  await expect.poll(async () => (await tratante()).invalidada_en).not.toBeNull();
  await page.goto("/censo");
  await expect(page.getByText("El censo está vacío").filter({ visible: true })).toBeVisible();

  await page.goto("/jefatura/servicio");
  const fila = page.getByRole("listitem").filter({ hasText: "Paciente Prueba R2 Uno" });
  await expect(fila).toContainText("Retirado por error");
  await fila.getByRole("button", { name: "Restituir" }).click();
  await expect.poll(async () => (await tratante()).invalidada_en).toBeNull();
});

test("Servicio: camas pegando una lista, desactivar una, modo del tratante y carga por médico", async ({
  page,
}) => {
  const { j } = await servicio();
  await entrarJefe(page, j);
  await page.goto("/jefatura/servicio");
  await page.getByRole("button", { name: "Agregar camas…" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar camas" });
  await tarjeta.getByLabel("Camas").fill("401\n402, 403");
  await tarjeta.getByRole("button", { name: "Agregar", exact: true }).click();
  const camas = async () =>
    (
      await bd()
        .from("camas")
        .select("identificador, activa")
        .eq("servicio_id", j.servicioId)
        .order("identificador")
    ).data ?? [];
  await expect
    .poll(async () => (await camas()).map((c) => c.identificador))
    .toEqual(["401", "402", "403"]);
  await page.getByRole("button", { name: "Cama 402", exact: true }).click();
  const cama = page.getByRole("dialog", { name: "Cama 402" });
  await cama.getByRole("switch", { name: "Activa" }).click();
  await expect
    .poll(async () => (await camas()).find((c) => c.identificador === "402")?.activa)
    .toBe(false);
  await cama.getByRole("button", { name: "Cerrar", exact: true }).last().click();
  await expect(cama).toBeHidden();

  // Por omisión: quien ingresa se lo queda. Cambiar a "por rol, al ingresar".
  const modo = (nombre: RegExp) => page.getByRole("button", { name: nombre });
  await expect(modo(/El médico de base que ingresa se queda al paciente/)).toHaveAttribute(
    "aria-pressed",
    "true",
    { timeout: 15_000 },
  );
  await modo(/Por rol, al ingresar/).click();
  await expect(page.getByText("Médico tratante: por rol, al ingresar.")).toBeVisible();
  await page.reload();
  await expect(modo(/Por rol, al ingresar/)).toHaveAttribute("aria-pressed", "true", {
    timeout: 15_000,
  });

  // Carga por médico: los tres médicos de la prueba.
  const carga = page.getByRole("region", { name: "Carga por médico" });
  for (const m of j.medicos) await expect(carga.getByText(m)).toBeVisible();
});

test("Servicio: unidades de destino de los traslados (agregar y quitar); sin incapacidades", async ({
  page,
}) => {
  const { j } = await servicio();
  await entrarJefe(page, j);
  await page.goto("/jefatura/servicio");
  const lista = async () =>
    (
      (await bd().schema("app").rpc("config_censo", { servicio: j.servicioId })).data as {
        unidades_destino?: string[];
      } | null
    )?.unidades_destino ?? [];
  await expect(page.getByText("Sin lista: al trasladar se escribe la unidad")).toBeVisible();
  await page.getByRole("button", { name: "Agregar unidades…" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar unidades de destino" });
  await tarjeta.getByLabel("Unidades").fill("UMAE de Prueba Uno\nHospital de Prueba Dos");
  await tarjeta.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect.poll(lista).toEqual(["UMAE de Prueba Uno", "Hospital de Prueba Dos"]);
  await page.getByRole("button", { name: "Quitar UMAE de Prueba Uno" }).click();
  await expect.poll(lista).toEqual(["Hospital de Prueba Dos"]);
  await expect(page.getByText("Se quitó UMAE de Prueba Uno.")).toBeVisible();
  // Incapacidades (E-18): fuera del censo; sus umbrales ya no se ofrecen.
  await expect(page.getByText(/Incapacidad/i)).toHaveCount(0);
});
