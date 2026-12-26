import { expect, test, type Page } from "@playwright/test";
import { fotoDeHoja, usarRecorte } from "./apoyo/recorte";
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

// «Con foto» al pedir cualquier pendiente (Ángel, 25-dic-2026; 1395): apagado de inicio; con él, no queda
// hecho sin su foto, que se pide al final. En un laboratorio va primero la foto y luego sus números.
// Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });
test.use({ viewport: { width: 390, height: 844 } });

type Dispositivo = Awaited<ReturnType<typeof dispositivoDe>>;

async function preparar(
  page: Page,
  nombre: string,
  /** Lo que ya tenía el paciente al entrar (el enlace nuevo deja sin efecto esta sesión). */
  antes: (d: Dispositivo, estanciaId: string) => Promise<void> = async () => undefined,
) {
  const j: Jefatura = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "T14.2",
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10),
    p_agregado: "1M1950OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: "CF-1",
    p_requiere_protocolo: false,
  });
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  await antes(d, estanciaId);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|proteger)$/);
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/hoy$/);
  }
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
  const ficha = page.getByRole("dialog", { name: nombre, exact: true });
  await expect(ficha).toBeVisible({ timeout: 20_000 });
  return { estanciaId, ficha };
}
const estado = (estanciaId: string, texto: string) =>
  psql(`select estado::text || ' ' || coalesce(datos ->> 'exige_foto', '-') from public.pendientes
         where estancia_id = '${estanciaId}' and descripcion = '${texto}'`);

test("«Con foto» al agregar: un pendiente simple no queda hecho sin ella", async ({ page }) => {
  const { estanciaId, ficha } = await preparar(page, "Paciente Prueba Con Foto");
  await ficha.getByRole("button", { name: "Agregar pendiente" }).first().click();
  const hoja = page.getByRole("dialog", { name: "Agregar pendiente", exact: true });
  await hoja.locator("[data-campo-pendiente]").fill("Revisar herida");
  const conFoto = hoja.getByRole("switch", { name: "Con foto" });
  await expect(conFoto).not.toBeChecked();
  await conFoto.click();
  await hoja.locator("[data-agregar-pendiente]").click();
  await expect.poll(() => estado(estanciaId, "Revisar herida")).toBe("abierto true");

  const renglon = ficha.getByRole("button", { name: "Resolver: Revisar herida" });
  await expect(renglon).toContainText("Con foto", { timeout: 15_000 });
  await renglon.click();
  const cierre = page.getByRole("dialog", { name: "¿Quedó hecho?" });
  await expect(cierre.getByRole("button", { name: "Hecho", exact: true })).toBeDisabled();
  const elegir = page.waitForEvent("filechooser");
  await cierre.locator("[data-foto-evidencia]").click();
  await (
    await elegir
  ).setFiles({ name: "f.jpg", mimeType: "image/jpeg", buffer: await fotoDeHoja(page) });
  await usarRecorte(page);
  await cierre.getByRole("button", { name: "Hecho", exact: true }).click({ timeout: 20_000 });
  await expect.poll(() => estado(estanciaId, "Revisar herida")).toBe("resuelto true");
});

test("laboratorio con foto: primero la foto del reporte y sigue sola la captura", async ({
  page,
}) => {
  let id = "";
  await preparar(page, "Paciente Prueba Lab Foto", async (d, estanciaId) => {
    const { data, error } = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: "lab_especial",
      p_descripcion: "Hb de control",
      p_datos: { escrito: true, estudios: ["hb"], exige_foto: true },
    } as never);
    if (error) throw new Error(error.message);
    id = (data as { id: string }).id;
    const { error: e2 } = await d
      .schema("app")
      .rpc("fn_pendiente_solicitar", { p_pendiente: id } as never);
    if (e2) throw new Error(e2.message);
  });
  await page.locator(`[id="pendiente-${id}"] > button`).click();
  const primero = page.locator("[data-hoja-primero-foto]");
  await expect(primero).toBeVisible({ timeout: 15_000 });
  const elegir = page.waitForEvent("filechooser");
  await primero.locator("[data-foto-reporte]").click();
  await (
    await elegir
  ).setFiles({ name: "f.jpg", mimeType: "image/jpeg", buffer: await fotoDeHoja(page) });
  await usarRecorte(page);
  // La captura de siempre, sin otro toque.
  await expect(primero).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByRole("dialog").getByLabel(/^Hb/).first()).toBeVisible({
    timeout: 15_000,
  });
});

test("al egresar, la hoja dice cuál quedará sin su foto; un prioritario con foto detiene el alta y dice por qué", async ({
  page,
}) => {
  const { estanciaId } = await preparar(page, "Paciente Prueba Egreso Foto", async (d, id) => {
    const r = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: id,
      p_tipo: "otro",
      p_descripcion: "Cambiar férula",
      p_datos: { escrito: true, exige_foto: true },
    } as never);
    if (r.error) throw new Error(r.error.message);
  });
  // Prioritario del jefe: el alta espera, y dice que lo que falta es la foto.
  const prioridad =
    psql(`insert into public.pendiente_prioridades (unidad_id, servicio_id, pendiente_id, estancia_id, marcada_por)
     select p.unidad_id, p.servicio_id, p.id, p.estancia_id,
            (select x.id from public.personal x where x.servicio_id = p.servicio_id order by (x.tipo = 'jefe') desc, x.id limit 1)
       from public.pendientes p where p.estancia_id = '${estanciaId}' and p.descripcion = 'Cambiar férula' returning id`);
  await page.goto(`/censo/${estanciaId}/egreso`);
  const bloqueo = page.locator("[data-bloqueo=prioritario]");
  await expect(bloqueo).toContainText("Falta la foto de «Cambiar férula»: se pidió con foto");
  psql(
    `update public.pendiente_prioridades set retirada_en = now(), retirada_por = marcada_por where id = '${prioridad}'`,
  );

  await page.goto(`/censo/${estanciaId}/egreso`);
  const hoja = page.getByRole("dialog");
  await hoja.getByRole("button", { name: /^Alta/ }).first().click();
  await hoja.getByRole("button", { name: /^Por sus medios/ }).click();
  const resueltos = hoja.getByRole("button", { name: /^Ya se resolvieron/ });
  await expect(resueltos).toContainText("«sin la foto que pedía»: Cambiar férula");
  await resueltos.click();
  await hoja.getByRole("button", { name: /^Egresar · Alta/ }).click();
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText(
    "Egresado · Alta",
  );
  expect(
    psql(`select estado::text || ' · ' || cierre_nota from public.pendientes
           where estancia_id = '${estanciaId}' and descripcion = 'Cambiar férula'`),
  ).toBe("cancelado · Al egreso: sin la foto que pedía");
});
