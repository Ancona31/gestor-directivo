import { execFileSync } from "node:child_process";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { abrirSeccion } from "./apoyo/secciones";
import { ETIQUETA_GRUPO, type HoyEnElPisoCrudo } from "../src/lib/dominio/censo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  clienteDePruebas,
} from "./apoyo/supabase";

// Pantallas reales del censo (Hoy en el piso, Censo, ficha) contra el Supabase local, con la
// semilla de datos ficticios y servicios propios de cada prueba.
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Servicio de la semilla (supabase/seed/semilla.sql). */
const SERVICIO_SEMILLA = "5e3d0000-0000-4000-8000-000000000101";

function bd() {
  return clienteDePruebas();
}

/** Abre el enlace personal (0050) en el navegador: aterriza en Hoy en el piso con su nombre. */
async function entrarComo(page: Page, servicioId: string, nombre: string) {
  await page.goto(`/e/${await crearEnlacePersona(servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}

test("Hoy en el piso muestra las cifras de la semilla", async ({ page }) => {
  test.setTimeout(120_000);
  // La semilla es idempotente: se siembra (o se confirma) en el Supabase local.
  execFileSync("bash", ["scripts/bd-semilla.sh", "supabase"], {
    env: { ...process.env, SUPABASE_BD_PUERTO: process.env.SUPABASE_BD_PUERTO ?? "54322" },
    stdio: "pipe",
  });
  // Lo que dice la base para el servicio, leído como un dispositivo del personal.
  const residente = await dispositivoDe(SERVICIO_SEMILLA, "Residente Prueba Dos");
  const { data, error } = await residente.schema("app").rpc("hoy_en_el_piso");
  expect(error).toBeNull();
  const hoy = data as unknown as HoyEnElPisoCrudo;
  expect(hoy.graves.length).toBeGreaterThan(0);

  await entrarComo(page, SERVICIO_SEMILLA, "Residente Prueba Uno");
  await expect(page.getByRole("heading", { level: 1, name: "Resumen de piso" })).toBeVisible();
  // Secciones plegadas (S1): se abren como lo haría la persona.
  await abrirSeccion(page, "atencion", "pendientes", "salidas", "manana");
  await expect(
    page.getByRole("button", { name: `Pacientes graves: ${hoy.graves.length}` }),
  ).toBeVisible();
  // Los tipos en cero no se muestran (opción B, 2 dic).
  for (const g of hoy.pendientes_por_tipo.filter((x) => x.conteo > 0)) {
    const nombre = ETIQUETA_GRUPO[g.grupo as keyof typeof ETIQUETA_GRUPO];
    await expect(page.getByRole("button", { name: `${nombre}: ${g.conteo}` })).toBeVisible();
  }
  const salidas = page.getByRole("region", { name: "Salidas" });
  for (const [titulo, n] of [
    ["Por egresar hoy", hoy.salidas.por_egresar.length],
    ["Altas detenidas", hoy.salidas.altas_detenidas.length],
    ["Prealtas", hoy.salidas.prealtas.length],
  ] as const) {
    await expect(salidas.getByLabel(`${titulo}: ${n}`)).toBeVisible();
  }
  const manana = page.getByRole("region", { name: "Preparar para mañana" });
  if (hoy.preparar_manana.length > 0) {
    // Cuántos se operan: en la línea del título de la sección (y una tarjeta por cada uno).
    await expect(page.locator('[data-seccion="manana"] [data-linea]')).toContainText(
      `${hoy.preparar_manana.length} ${hoy.preparar_manana.length === 1 ? "se opera" : "se operan"} mañana`,
    );
    await expect(manana.locator("[data-manana]")).toHaveCount(hoy.preparar_manana.length);
  } else {
    await expect(manana.getByText("Nadie se opera mañana")).toBeVisible();
  }
  // «El piso ahora»: la carga real sobre las camas censables (ocupación de la base, 0243).
  if (hoy.ocupacion?.camas_censables) {
    const piso = page.getByRole("region", { name: "El piso ahora" });
    await expect(
      piso.getByText(
        `${hoy.ocupacion.carga_real ?? hoy.ocupacion.pacientes ?? hoy.ocupacion.estancias_activas}/${hoy.ocupacion.camas_censables} camas`,
        { exact: false },
      ),
    ).toBeVisible();
  }

  // Al tocar un grave, su lista; al tocar el nombre, la ficha con el siguiente paso.
  await page.getByRole("button", { name: `Pacientes graves: ${hoy.graves.length}` }).click();
  const lista = page.getByRole("dialog", { name: /Pacientes graves/ });
  await expect(lista.getByText(hoy.graves[0].nombre)).toBeVisible();
  await lista.getByText(hoy.graves[0].nombre).click();
  const ficha = page.getByRole("complementary", { name: hoy.graves[0].nombre });
  await expect(ficha).toBeVisible();
  await expect(ficha.getByText(/^Grave/).first()).toBeVisible();
});

/** Servicio propio con un ingreso de urgencias (abre laboratorios, ECG y tele de tórax). */
async function servicioConIngreso() {
  const j = await sembrarJefatura();
  const dispositivo = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await dispositivo.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: "Paciente Prueba E2E Pantallas",
    p_via_ingreso: "urgencias",
    p_nss: String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10),
    p_agregado: "1M1980OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: "E2E-1",
  });
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  return { j, estanciaId };
}

async function abiertos(estanciaId: string, tipo: "labs_prequirurgicos" | "labs_tomados" | "ecg") {
  const { data } = await bd()
    .from("pendientes")
    .select("id, estado")
    .eq("estancia_id", estanciaId)
    .eq("tipo", tipo)
    .eq("estado", "abierto");
  return data ?? [];
}

test("pedir con un toque, recabar, cerrar y deshacer (0401)", async ({ page }) => {
  const { j, estanciaId } = await servicioConIngreso();
  expect(await abiertos(estanciaId, "labs_prequirurgicos")).toHaveLength(1);
  await entrarComo(page, j.servicioId, j.residente);
  const solicitud = async (tipo: string) =>
    (
      await bd()
        .from("pendiente_solicitudes")
        .select("modo, pendientes!inner(tipo, estancia_id)")
        .is("deshecha_en", null)
        .eq("pendientes.estancia_id", estanciaId)
        .eq("pendientes.tipo", tipo as never)
    ).data ?? [];

  // Hoy en el piso → Laboratorios → «Imprimir solicitud» (primer tiempo).
  await abrirSeccion(page, "pendientes");
  await page.getByRole("button", { name: "Laboratorios: 1" }).click();
  const lista = page.getByRole("dialog", { name: /Laboratorios pendientes/ });
  await lista
    .getByRole("button", { name: /^Imprimir solicitud: Pedir laboratorios prequirúrgicos/ })
    .click();
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · Laboratorio y rayos X/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await hoja.getByRole("button", { name: "Ya la entregué sin imprimir" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Entregada sin imprimir" }),
  ).toBeVisible();
  // El MISMO pendiente sigue abierto, ahora en «recabar» (ya no nace «¿Ya se tomaron?»).
  await expect.poll(async () => (await solicitud("labs_prequirurgicos")).length).toBe(1);
  expect(await abiertos(estanciaId, "labs_prequirurgicos")).toHaveLength(1);
  expect(await abiertos(estanciaId, "labs_tomados")).toHaveLength(0);

  // Deshacer: regresa a «pedir».
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(async () => (await solicitud("labs_prequirurgicos")).length).toBe(0);
  await expect(page.getByRole("button", { name: "Laboratorios: 1" })).toBeVisible();

  // Desde la ficha del censo (teléfono): ECG pedido sin hoja → «Recabar» → «Ya está».
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/censo");
  await page.getByRole("button", { name: /Paciente Prueba E2E Pantallas/ }).click();
  const ficha = page.getByRole("region", { name: "Paciente Prueba E2E Pantallas" });
  await expect(ficha.getByRole("link", { name: /Completar protocolo/ })).toBeVisible();
  await ficha.getByRole("button", { name: "Imprimir solicitud: Electrocardiograma" }).click();
  const hojaEcg = page.getByRole("dialog", { name: /Imprimir solicitud · 4-30-200/ });
  await hojaEcg.getByRole("button", { name: "Ya la entregué sin imprimir" }).click();
  await expect(hojaEcg).toBeHidden({ timeout: 15_000 });
  const recabar = ficha.getByRole("button", { name: "Cerrar: Recabar electrocardiograma" });
  await expect(recabar).toBeVisible({ timeout: 15_000 });
  await recabar.click();
  const cierre = page.getByRole("dialog", { name: "Recabar electrocardiograma" });
  await cierre.getByRole("button", { name: "Ya está" }).click();
  await expect.poll(async () => (await abiertos(estanciaId, "ecg")).length).toBe(0);
  await expect(recabar).toHaveCount(0);

  // El siguiente paso abre el embudo real de "Completar protocolo" (f1-ingreso-pantallas).
  await ficha.getByRole("link", { name: /Completar protocolo/ }).click();
  await expect(page).toHaveURL(new RegExp(`/censo/${estanciaId}/protocolo$`));
  await expect(page.getByRole("dialog").locator("[data-pregunta]").first()).toHaveText(/^Faltan /);
});

test("en la tabla del censo solo la cama queda fija", async ({ page }) => {
  const { j } = await servicioConIngreso();
  await entrarComo(page, j.servicioId, j.residente);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto("/censo");
  const region = page.getByRole("region", { name: "Pacientes del censo (datos de prueba)" });
  const fila = region.locator("tr[data-clave]").first();
  const cama = fila.locator('td[data-columna="cama"]');
  const nombre = fila.locator('td[data-columna="nombre"]');
  const nss = fila.locator('td[data-columna="nss"]');
  await expect(cama).toBeVisible();
  expect(await fila.locator("td").first().getAttribute("data-columna")).toBe("cama");
  // Nombre y NSS con su botón de copiar.
  await expect(nombre.getByRole("button", { name: /^Copiar nombre/ })).toBeAttached();
  await expect(nss.getByRole("button", { name: /^Copiar nss/ })).toBeAttached();

  const caja = (await region.boundingBox())!;
  await region.evaluate((el) => {
    el.scrollLeft = 600;
  });
  await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(300);
  const bCama = (await cama.boundingBox())!;
  expect(Math.abs(bCama.x - caja.x)).toBeLessThanOrEqual(1);
  const bNombre = (await nombre.boundingBox())!;
  expect(bNombre.x + bNombre.width).toBeLessThanOrEqual(bCama.x + bCama.width + 1);
});

async function entrarJefe(page: Page, browser: Browser) {
  void browser;
  const j = await sembrarJefatura();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  return j;
}

test("el jefe entra a Hoy en el piso y al censo con su cuenta", async ({ page, browser }) => {
  await entrarJefe(page, browser);
  await page.goto("/hoy");
  await expect(page).toHaveURL(/\/hoy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Resumen de piso" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Secciones" });
  // Navegación por bloques: Inicio (el tablero) arriba y el engrane de Configuración al fondo.
  await expect(page.getByRole("link", { name: "Inicio" })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Configuración/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pacientes graves: 0" })).toHaveCount(0);

  await nav.getByRole("link", { name: /Censo/ }).click();
  await expect(page).toHaveURL(/\/censo$/);
  await expect(page.getByText("El censo está vacío").filter({ visible: true })).toBeVisible();

  await page.getByRole("link", { name: "Inicio" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
});
