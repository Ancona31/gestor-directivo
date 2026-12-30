import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { perderLaSiguienteRespuesta } from "./apoyo/red";
import { haceDias, llenarSolicitud } from "./apoyo/solicitud-externa";
import { elegirCon } from "./apoyo/recorte-quirofano";
import { esperarHidratacion } from "./apoyo/reposo";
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

/**
 * Cuando la señal se cae a media escritura en Quirófano: la pantalla no se queda en «Enviando…» ni
 * se cae, conserva lo escrito, dice la verdad (no se sabe si quedó) y repetir no duplica. La
 * respuesta «perdida» es de verdad: la acción llega y se cumple, y solo se corta el regreso.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ viewport: { width: 1280, height: 900 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);
const formulario = (page: Page) => page.locator("[data-formulario-externa]");
const cuantas = (j: Jefatura) =>
  psql(`select count(*) from public.solicitudes_externa where servicio_id = '${j.servicioId}'`);

async function solicitar(page: Page, nss: string, nombre: string) {
  const j = await sembrarJefatura();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/quirofano/solicitar");
  await llenarSolicitud(page, nss, nombre);
  return j;
}

test("solicitud externa: se pierde la respuesta y enviar otra vez no duplica (con su archivo)", async ({
  page,
}) => {
  const j = await solicitar(page, "1234567890", "Paciente Prueba Señal Uno");
  await elegirCon(page.locator('[data-subir="laboratorios"]'), "pdf", {
    name: "laboratorios.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  const perdida = await perderLaSiguienteRespuesta(page, "p_protocolo");
  const enviar = page.locator("[data-enviar]");
  await enviar.click();
  await perdida.ocurrio;
  expect(cuantas(j)).toBe("1");
  await expect(formulario(page).getByRole("alert")).toContainText("No sabemos si se envió");
  await expect(enviar).toBeEnabled();
  await expect(page.locator('[data-campo="nombre"]')).toHaveValue("Paciente Prueba Señal Uno");
  await expect(page.locator('[data-archivo="laboratorios"]')).toHaveCount(1);
  await enviar.click();
  await expect(page.locator("[data-solicitud-enviada]")).toContainText(
    "Paciente Prueba Señal Uno ya está en la cola",
    { timeout: 30_000 },
  );
  expect(cuantas(j)).toBe("1");
  expect(
    psql(`select count(*) from public.archivos where servicio_id = '${j.servicioId}'
           and recurso_tipo = 'solicitud_externa_laboratorios' and subido_en is not null`),
  ).toBe("1");
});

test("solicitud externa: sin red no se queda «Enviando…» y al volver entra una sola", async ({
  page,
  context,
}) => {
  const j = await solicitar(page, "1234567891", "Paciente Prueba Señal Dos");
  await context.setOffline(true);
  await page.locator("[data-enviar]").click();
  await expect(formulario(page).getByRole("alert")).toContainText("No sabemos si se envió");
  await expect(page.locator("[data-enviar]")).toBeEnabled();
  expect(cuantas(j)).toBe("0");
  await context.setOffline(false);
  await page.locator("[data-enviar]").click();
  await expect(page.locator("[data-solicitud-enviada]")).toBeVisible({ timeout: 30_000 });
  expect(cuantas(j)).toBe("1");
});

test("solicitud externa: tras recargar dice si el envío anterior quedó, sin guardar datos del paciente", async ({
  page,
}) => {
  const j = await solicitar(page, "1234567892", "Paciente Prueba Señal Tres");
  const perdida = await perderLaSiguienteRespuesta(page, "p_protocolo");
  await page.locator("[data-enviar]").click();
  await perdida.ocurrio;
  await expect(formulario(page).getByRole("alert")).toContainText("No sabemos si se envió");
  const guardado = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
  );
  expect(guardado).not.toMatch(/Señal Tres|1234567892|1M1985OR/i);
  await page.reload();
  const aviso = page.locator("[data-envio-anterior]");
  await expect(aviso).toContainText("Paciente Prueba Señal Tres ya está en la cola");
  // Ya se dijo: no vuelve a salir.
  await page.reload();
  await expect(formulario(page)).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(aviso).toHaveCount(0);
  // Y aunque se capture de nuevo, la base no la repite.
  await llenarSolicitud(page, "1234567892", "Paciente Prueba Señal Tres");
  await page.locator("[data-enviar]").click();
  await expect(formulario(page).getByRole("alert")).toContainText("ya está en la cola");
  expect(cuantas(j)).toBe("1");
});

test("solicitud externa: el envío que no llegó también se dice al recargar", async ({
  page,
  context,
}) => {
  await solicitar(page, "1234567893", "Paciente Prueba Señal Cuatro");
  await context.setOffline(true);
  await page.locator("[data-enviar]").click();
  await expect(formulario(page).getByRole("alert")).toContainText("No sabemos si se envió");
  await context.setOffline(false);
  await page.reload();
  await expect(page.locator("[data-envio-anterior]")).toContainText("no quedó registrada");
});

test("solicitud externa: si cambia de paciente tras perder la respuesta, no se confunden", async ({
  page,
}) => {
  const j = await solicitar(page, "1234567894", "Paciente Prueba Señal Cinco");
  const pdf = (name: string) => ({ name, mimeType: "application/pdf", buffer: PDF });
  await elegirCon(page.locator('[data-subir="laboratorios"]'), "pdf", pdf("de-cinco.pdf"));
  const perdida = await perderLaSiguienteRespuesta(page, "p_protocolo");
  await page.locator("[data-enviar]").click();
  await perdida.ocurrio;
  await expect(formulario(page).getByRole("alert")).toContainText("No sabemos si se envió");
  await page.locator('[data-campo="nss"]').fill("1234567895");
  await page.locator('[data-campo="nombre"]').fill("Paciente Prueba Señal Seis");
  await elegirCon(page.locator('[data-subir="vpo"]'), "pdf", pdf("de-seis.pdf"));
  await page.locator("[data-enviar]").click();
  // El de antes sí había quedado: se dice, y el nuevo no se da por enviado.
  await expect(formulario(page).getByRole("alert")).toContainText(
    "Paciente Prueba Señal Cinco ya estaba en la cola",
  );
  await expect(page.locator("[data-solicitud-enviada]")).toHaveCount(0);
  // Los archivos del anterior no se van con el nuevo; los que ya eligió para este, sí.
  await expect(page.locator("[data-archivo]")).toHaveText([/de-seis\.pdf/]);
  expect(cuantas(j)).toBe("1");
  await page.locator("[data-enviar]").click();
  await expect(page.locator("[data-solicitud-enviada]")).toContainText(
    "Paciente Prueba Señal Seis ya está en la cola",
    { timeout: 30_000 },
  );
  expect(cuantas(j)).toBe("2");
  expect(
    psql(`select string_agg(p.nss || ':' || a.recurso_tipo, ',') from public.archivos a
            join public.solicitudes_externa s on s.id = a.recurso_id
            join public.cirugias c on c.id = s.cirugia_id join public.pacientes p on p.id = c.paciente_id
           where a.servicio_id = '${j.servicioId}'`),
  ).toBe("1234567895:solicitud_externa_vpo");
});

test("«Mis solicitudes»: renovar un estudio con la respuesta perdida conserva la hoja y la fecha", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  const cliente = await dispositivoDe(j.servicioId, j.medicos[0]);
  const punto = { ok: true, fecha: haceDias(20) };
  const { data, error } = await cliente.schema("app").rpc("fn_solicitar_externa", {
    p_paciente: {
      nss: "1234567896",
      agregado: "1F1963OR",
      nombre: "Paciente Renovar",
      edad: 63,
      telefono: "9990000001",
    },
    p_cirugia: {
      diagnostico_cie10: "M17.1",
      diagnostico_texto: "Gonartrosis derecha",
      procedimiento_cie9: "81.54",
      procedimiento_texto: "Prótesis total de rodilla derecha",
      prioritaria: false,
      ruta: "con_ingreso",
      lado: "derecho",
    },
    p_protocolo: { laboratorios: punto, vpo: punto, vpa: punto },
    p_incapacidad: { tiene: false },
    p_material: { requiere: false },
    p_clave: randomUUID(),
  });
  expect(error).toBeNull();
  psql(`update public.solicitudes_externa set labs_fecha = labs_fecha - 120 where id = '${data}'`);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/quirofano/mis-solicitudes");
  const cirugia = psql(`select cirugia_id from public.solicitudes_externa where id = '${data}'`);
  await page.locator(`[data-solicitud="${cirugia}"]:visible`).click({ position: { x: 24, y: 18 } });
  const renovar = page.locator('[data-estudio="laboratorios"][data-abierto]');
  await expect(renovar).toBeVisible();
  await renovar.getByRole("button", { name: "Ayer" }).click();
  const guardar = page.locator("[data-guardar]:visible");
  const perdida = await perderLaSiguienteRespuesta(page, "laboratorios");
  await guardar.click();
  await perdida.ocurrio;
  await expect(page.locator("[data-detalle-solicitud]").getByRole("alert")).toContainText(
    "No sabemos si se guardó",
  );
  await expect(guardar).toBeEnabled();
  await expect(renovar).toContainText("Vigente hasta el");
  // Repetirlo no lo pone dos veces ni choca consigo mismo.
  await guardar.click();
  await expect(renovar).toHaveCount(0);
  expect(
    psql(`select count(*) from public.solicitud_externa_estudios where solicitud_id = '${data}'`),
  ).toBe("1");
});

test("festivos: respuesta perdida y sin red no tumban la pantalla ni borran lo escrito", async ({
  page,
  context,
}) => {
  const j = await sembrarJefatura();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  await page.goto("/quirofano/configuracion");
  await expect(page).toHaveURL(/\/servicios\?primera=1$/, { timeout: 30_000 });
  await page.goto("/quirofano/configuracion/festivos?anio=2027");
  const nuevo = page.getByRole("group", { name: "Agregar festivo" });
  // Lo escrito antes de hidratar se pierde: la fecha volvía a la de la pantalla.
  await esperarHidratacion(nuevo.getByLabel("Fecha del festivo"));
  await nuevo.getByLabel("Fecha del festivo").fill("2027-01-06");
  await nuevo.getByLabel("Nombre del festivo").fill("Fumigación de prueba");
  const perdida = await perderLaSiguienteRespuesta(page, "Fumigación de prueba");
  await nuevo.getByRole("button", { name: "Agregar festivo" }).click();
  await perdida.ocurrio;
  await expect(page.getByText("No sabemos si se guardó").first()).toBeVisible();
  await expect(nuevo.getByLabel("Nombre del festivo")).toHaveValue("Fumigación de prueba");
  await expect(nuevo.getByLabel("Fecha del festivo")).toHaveValue("2027-01-06");
  // Los interruptores, sin red.
  const madres = page.locator('[data-festivo="2027-05-10"]');
  await expect(madres.getByRole("switch")).toBeEnabled();
  await context.setOffline(true);
  await madres.getByRole("switch").click();
  await expect(
    page.getByRole("status").filter({ hasText: "No sabemos si se guardó" }).first(),
  ).toBeVisible();
  await expect(madres.getByRole("switch")).toBeEnabled();
  await expect(madres.getByRole("switch")).toBeChecked();
  await context.setOffline(false);
  await madres.getByRole("switch").click();
  await expect(madres).toHaveAttribute("data-apagado", "");
});
