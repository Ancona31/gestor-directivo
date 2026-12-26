import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { simularImpresora } from "./apoyo/impresion";
import { elegirCamara, fotoDeHoja, usarRecorte } from "./apoyo/recorte";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Correcciones de Ángel del 25-dic-2026: las dos imágenes del operado («Lesión, antes» y «Control,
// después») con su foto o «No aplica»; evidencia desde la ficha antes y después de completar; «¿Quedó
// hecho?» recuerda la foto guardada; «Imprimir todas» avanza cada solicitud también con el médico de
// base y dice cuál faltó. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const nss = () => String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10);

async function ingresar(j: Jefatura, nombre: string, cama: string) {
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "T14.2",
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: nss(),
    p_agregado: "1M1950OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: cama,
    p_requiere_protocolo: true,
  });
  if (error) throw new Error(`ingreso: ${error.message}`);
  return { d, estanciaId: (data as { estancia_id: string }).estancia_id };
}

const operar = (estanciaId: string) =>
  psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id, estado,
          diagnostico_cie10, cerrada_por, entrada_quirofano, salida_quirofano, sangrado_ml)
        select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', e.medico_tratante_id, 'realizada', 'S72.0',
               e.medico_tratante_id, now() - interval '3 hours', now() - interval '2 hours', 50
          from public.estancias e where e.id = '${estanciaId}'`);

async function entrar(browser: Browser, j: Jefatura, persona: string, celular = false) {
  const ctx = await browser.newContext({
    ...(celular ? devices["iPhone 15"] : { viewport: { width: 1440, height: 900 } }),
    ...(celular ? { defaultBrowserType: undefined } : {}),
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, persona)}`);
  await expect(page).toHaveURL(/\/(hoy|proteger)$/);
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/hoy$/);
  }
  return page;
}

async function ficha(page: Page, estanciaId: string, nombre: string) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  const f = page.getByRole("dialog", { name: nombre, exact: true });
  await page.waitForLoadState("load");
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

const estado = (estanciaId: string, tipo: string) =>
  psql(`select string_agg(p.estado::text, ',' order by p.creado_en, p.id) from public.pendientes p
         where p.estancia_id = '${estanciaId}' and p.tipo = '${tipo}'
           and not exists (select from public.pendientes s where s.anterior_id = p.id)`);

test("operado: dos renglones de imagen, la lesión fuera del protocolo; «No aplica» se cambia y la foto de control cierra su pendiente", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Operado";
  const j = await sembrarJefatura();
  const { estanciaId } = await ingresar(j, nombre, "IO-1");
  operar(estanciaId);
  const page = await entrar(browser, j, j.residente, true);
  const f = await ficha(page, estanciaId, nombre);
  const bloque = f.getByRole("region", { name: "Resultado de la cirugía" });
  await expect(bloque.locator("[data-imagen-operado]")).toHaveCount(2);
  await expect(
    f
      .getByRole("region", { name: "Protocolo prequirúrgico" })
      .getByText("Radiografía de la lesión"),
  ).toHaveCount(0);

  // Un toque: no aplica. Y se puede cambiar.
  await bloque.getByRole("button", { name: "No aplica: Lesión, antes" }).click();
  await expect.poll(() => estado(estanciaId, "rx_lesion")).toBe("cancelado");
  await expect(bloque.getByRole("button", { name: "Tomar foto: Lesión, antes" })).toHaveCount(0);
  await bloque.getByRole("button", { name: "Cambiar: Lesión, antes" }).click();
  await expect.poll(() => estado(estanciaId, "rx_lesion")).toBe("abierto");
  await expect(bloque.getByRole("button", { name: "Tomar foto: Lesión, antes" })).toBeVisible();

  // La foto de control cierra su pendiente; otra después es opcional.
  await bloque.getByRole("button", { name: "Tomar foto: Control, después" }).click();
  const hoja = page.getByRole("dialog", { name: "Fotos del control" });
  const elegir = page.waitForEvent("filechooser");
  await hoja.locator("#tarjeta-ap").click();
  await (
    await elegir
  ).setFiles({ name: "rx.jpg", mimeType: "image/jpeg", buffer: await fotoDeHoja(page) });
  await expect(hoja.locator("#tarjeta-ap")).toHaveAccessibleName(/Repetir foto/, {
    timeout: 20_000,
  });
  await hoja.locator("[data-guardar-estudio]").click();
  await expect(hoja).toBeHidden({ timeout: 20_000 });
  await expect.poll(() => estado(estanciaId, "rx_control")).toBe("resuelto");
  await expect(bloque.getByRole("button", { name: "Ver foto: Control, después" })).toBeVisible({
    timeout: 15_000,
  });

  // Con foto, «No aplica» la esconde sin borrarla; al cambiar, vuelve y no queda pendiente.
  await bloque.getByRole("button", { name: "Más: Control, después" }).click();
  await page.getByRole("menuitem", { name: "No aplica" }).click();
  await expect.poll(() => estado(estanciaId, "rx_control")).toBe("cancelado");
  await expect(bloque.getByRole("button", { name: "Ver foto: Control, después" })).toHaveCount(0);
  await bloque.getByRole("button", { name: "Cambiar: Control, después" }).click();
  await expect.poll(() => estado(estanciaId, "rx_control")).toBe("resuelto");
  await expect(bloque.getByRole("button", { name: "Ver foto: Control, después" })).toBeVisible({
    timeout: 15_000,
  });
  if (process.env.CAPTURAS_IMAGENES) {
    await bloque.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${process.env.CAPTURAS_IMAGENES}/celular.png` });
    const jefe = await entrar(browser, j, j.medicos[0], true);
    psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
           where estancia_id = '${estanciaId}' and tipo = 'rx_torax'`);
    const g = await ficha(jefe, estanciaId, nombre);
    await g.getByRole("region", { name: "Resultado de la cirugía" }).scrollIntoViewIfNeeded();
    await jefe.waitForTimeout(800);
    await jefe.screenshot({ path: `${process.env.CAPTURAS_IMAGENES}/medico.png` });
  }
  await page.context().close();
});

test("evidencia desde la ficha: «¿Quedó hecho?» recuerda la foto guardada y, ya hecho, el clip sigue", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Evidencia";
  const j = await sembrarJefatura();
  const { d, estanciaId } = await ingresar(j, nombre, "IO-2");
  const { error } = await d.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: estanciaId,
    p_tipo: "otro",
    p_descripcion: "Cambiar férula",
  } as never);
  if (error) throw new Error(error.message);
  const page = await entrar(browser, j, j.residente);
  const f = await ficha(page, estanciaId, nombre);
  const clip = f.getByRole("button", { name: "Agregar evidencia: Cambiar férula" });
  await clip.click();
  const hoja = page.getByRole("dialog", { name: "¿Quedó hecho?" });
  const elegir = page.waitForEvent("filechooser");
  await hoja.locator("[data-foto-evidencia]").click();
  await (
    await elegir
  ).setFiles({ name: "f.jpg", mimeType: "image/jpeg", buffer: await fotoDeHoja(page) });
  await usarRecorte(page);
  await expect(hoja.locator("[data-foto-guardada]")).toBeVisible({ timeout: 20_000 });
  await hoja.getByText("Cerrar", { exact: true }).click();
  await expect(hoja).toBeHidden();
  // Se vuelve a abrir: la foto sigue contada.
  await clip.click();
  await expect(hoja.locator("[data-foto-guardada]")).toContainText("Guardada", { timeout: 15_000 });
  await hoja.getByRole("button", { name: "Hecho", exact: true }).click();
  await expect(hoja).toBeHidden({ timeout: 15_000 });
  await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
  const hechos = page.getByRole("dialog", { name: "Otros pendientes completados" });
  await hechos.getByRole("button", { name: "Agregar evidencia: Cambiar férula" }).last().click();
  await elegirCamara(page);
  await page.context().close();
});

test("«Imprimir todas» con el médico de base: cada solicitud pasa a «recabar» y, si una no se marca, se dice cuál", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Solicitudes";
  const j = await sembrarJefatura();
  const { estanciaId } = await ingresar(j, nombre, "IO-3");
  const porPedir = () =>
    Number(
      psql(`select count(*) from public.pendientes p where p.estancia_id = '${estanciaId}' and p.estado = 'abierto'
              and p.tipo = any (app.tipos_de_solicitud())
              and not exists (select from public.pendiente_solicitudes s where s.pendiente_id = p.id and s.deshecha_en is null)`),
    );
  const page = await entrar(browser, j, j.medicos[0]);
  await page.addInitScript(simularImpresora);
  await page.goto("/pendientes");
  await page.locator('[data-documento="solicitudes"]').click();
  const hoja = page.getByRole("dialog", { name: "Imprimir solicitudes" });
  const antes = porPedir();
  expect(antes).toBeGreaterThan(1);
  // Una deja de estar abierta entre el PDF y la marca: las demás siguen.
  await page.route("**/api/formatos/todas", async (ruta) => {
    const r = await ruta.fetch();
    psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica',
                 cierre_nota = 'Ya no hace falta'
           where estancia_id = '${estanciaId}' and tipo = 'ecg'`);
    await ruta.fulfill({ response: r });
  });
  await hoja.locator("[data-imprimir-todas-boton]").click();
  await expect(hoja.getByRole("alert")).toContainText(/no se marcó una: Electrocardiograma/, {
    timeout: 60_000,
  });
  expect(porPedir()).toBe(0);
  await page.context().close();
});
