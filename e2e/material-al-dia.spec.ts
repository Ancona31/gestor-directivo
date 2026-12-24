import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { entrarComoResidente, nssFicticio, sembrarCensoIngreso } from "./apoyo/censo";
import { cerrarGuardado } from "./apoyo/material";
import { panelDeMaterial } from "./apoyo/material-piso";
import {
  abrirCola,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import {
  ampliarDispositivos,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";
import { abrirBloque, tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * Guardar material confirma sin esperar a que se relea la pantalla. Aquí, que nada se quede atrás: con
 * el en vivo cortado, el bloque, la cola y las urgencias se ponen al día solos; una respuesta perdida no
 * pide dos veces, y dos personas a la vez no se pisan. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ viewport: { width: 1440, height: 900 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  // Sin en vivo: lo que se vea al día lo leyó quien guardó. (El sondeo de respaldo espera a que no
  // haya hojas abiertas; por eso se mira con la hoja abierta.)
  await context.routeWebSocket(/\/realtime\//, (ws) => ws.close());
});

const tarjeta = (page: Page, estado: string) => page.locator(`[data-tarjeta-material="${estado}"]`);
const chip = (page: Page, e: Escenario, cual: string) =>
  page.locator(`[data-ms-chip="${e.prog[cual]}"]`).filter({ visible: true }).first();
/** «pedidos vivos|opción 1|observaciones». */
const pedido = (cirugia: string) =>
  psql(`select count(*) || '|' || coalesce(max(m.nombre), '') || '|' || coalesce(max(x.observaciones), '')
          from public.solicitud_material_pedidos x
          join public.solicitudes_material m on m.id = x.solicitud_id
         where m.cirugia_id = '${uuid(cirugia)}' and x.anulado_en is null`);

async function abrirFicha(page: Page, e: Escenario, cual: string) {
  await page.goto(`/quirofano?vista=dia&fecha=${e.dia(0)}`);
  await chip(page, e, cual).click({ timeout: 30_000 });
  await expect(page.locator("[data-tarjeta-material]").first()).toBeVisible({ timeout: 20_000 });
}

/** En el panel abierto: el DHS, sin guardar todavía. */
async function ponerDhs(page: Page) {
  const panel = panelDeMaterial(page);
  await panel.getByLabel("Buscar sistema").fill("DHS");
  await panel.locator('[data-sistema="DHS"]').first().click();
  await expect(panel.locator("[data-editor-opcion]")).toBeVisible();
}
const guardar = (page: Page) =>
  panelDeMaterial(page).getByRole("button", { name: "Guardar material" }).click();
const guardado = (page: Page) => page.getByRole("dialog", { name: "Material guardado" });

test("una respuesta perdida y otro toque: un solo pedido, y el bloque al día", async ({ page }) => {
  const e = await sembrarMiServicio();
  ampliarDispositivos(e.servicioId);
  await entrarJefe(page, e.j);
  await abrirFicha(page, e, "ana");
  await page.getByRole("button", { name: "Elegir material" }).click();
  await ponerDhs(page);
  // La base guarda, pero la respuesta no llega.
  let perdidas = 0;
  await page.route("**/quirofano**", async (ruta) => {
    if (ruta.request().method() !== "POST" || perdidas) return ruta.fallback();
    perdidas++;
    await ruta.fetch();
    await ruta.abort("connectionreset");
  });
  await guardar(page);
  await expect(panelDeMaterial(page).getByRole("alert")).toContainText("No hubo conexión");
  expect(perdidas).toBe(1);
  expect(pedido(e.cx.ana)).toBe("1|DHS|");
  await guardar(page);
  await expect(guardado(page)).toContainText("000001");
  expect(pedido(e.cx.ana)).toBe("1|DHS|");
  await expect(chip(page, e, "ana")).toHaveAttribute("aria-label", /Material: Solicitado/);
  await cerrarGuardado(page);
  await expect(tarjeta(page, "solicitado")).toBeVisible();

  // Marcar a mano: también al día, con la ficha abierta.
  await page.getByRole("button", { name: "Marcar confirmado a mano" }).click();
  await page
    .getByRole("dialog", { name: "Marcar confirmado a mano" })
    .getByRole("button", { name: /1\. DHS/ })
    .click();
  await expect(tarjeta(page, "confirmado")).toBeVisible();
  await expect(chip(page, e, "ana")).toHaveAttribute("aria-label", /Material: Confirmado/);
});

test("dos personas a la vez: la segunda no pisa a la primera ni insistiendo", async ({ page }) => {
  const e = await sembrarMiServicio();
  ampliarDispositivos(e.servicioId);
  const jefe = await clienteJefe(e.j);
  const sistema = psql(`select id from public.sistemas_material
                         where servicio_id = '${e.servicioId}' and nombre = 'DHS'`);
  const pedir = async (observaciones: string, version: number | null) => {
    const { data, error } = await jefe.schema("app").rpc("fn_pedir_material", {
      p_cirugia: e.cx.ana,
      p_estancia: null,
      p_opciones: [
        { sistema_id: sistema, renglones: [{ tipo: "pieza", clave: "060.725.6609", cantidad: 1 }] },
      ],
      p_observaciones: observaciones,
      p_version: version,
      p_clave: randomUUID(),
    } as never);
    expect(error).toBeNull();
    return (data as unknown as { version: number }).version;
  };
  const version = await pedir("Lo primero", null);
  await entrarJefe(page, e.j);
  await abrirFicha(page, e, "ana");
  const cambiar = page.getByRole("button", { name: "Cambiar el pedido" });
  const notas = panelDeMaterial(page).getByLabel("Observaciones");
  await cambiar.click();
  await expect(notas).toHaveValue("Lo primero");
  await pedir("Lo de la otra persona", version);
  await notas.fill("Lo mío");
  const error = panelDeMaterial(page).getByRole("alert");
  await guardar(page);
  await expect(error).toContainText("Alguien cambió este pedido");
  // La ficha ya releyó lo vigente por detrás; insistir sin volver a abrirlo tampoco lo pisa.
  await page.waitForLoadState("networkidle");
  await notas.fill("Lo mío otra vez");
  await guardar(page);
  await expect(error).toContainText("Alguien cambió este pedido");
  expect(pedido(e.cx.ana)).toBe("1|DHS|Lo de la otra persona");
  // Al volver a abrirlo se ve lo de la otra persona, y ya se puede cambiar.
  await page.keyboard.press("Escape");
  await expect(panelDeMaterial(page)).toHaveCount(0);
  await cambiar.click();
  await expect(notas).toHaveValue("Lo de la otra persona");
  await notas.fill("Lo de las dos");
  await guardar(page);
  await cerrarGuardado(page);
  expect(pedido(e.cx.ana)).toBe("1|DHS|Lo de las dos");
});

test("sin en vivo: la cola, las urgencias y el teléfono se ponen al día al guardar", async ({
  page,
}) => {
  const e = await sembrarMiServicio();
  ampliarDispositivos(e.servicioId);
  psql(`update public.cirugias set requiere_material = true where id = '${uuid(e.cx.maria)}'`);
  const medico = await dispositivoDe(e.servicioId, e.j.medicos[1]);
  const { error } = await medico.schema("app").rpc("fn_solicitar_urgencia", {
    p_paciente: { nombre: "Paciente Prueba Urgencia" },
    p_datos: {
      diagnostico_cie10: "S72.1",
      diagnostico_texto: "Fractura intertrocantérica",
      procedimiento_cie9: "79.35",
      procedimiento_texto: "RAFI de cadera",
      motivo: "fractura_expuesta",
      cirujano_id: psql(`select id from public.personal
                          where servicio_id = '${e.servicioId}' and nombre_completo = '${e.j.medicos[1]}'`),
    },
    p_clave: randomUUID(),
  } as never);
  expect(error).toBeNull();
  await entrarJefe(page, e.j);

  // La cola.
  await page.goto("/quirofano");
  await expect(page.locator("[data-ms='tablero']")).toBeVisible({ timeout: 30_000 });
  await abrirCola(page, "externa");
  const renglon = page
    .locator(".ms-qi-caja")
    .filter({ has: page.locator(`[data-ms-cola-item="${e.cx.maria}"]`) });
  await renglon.getByRole("button", { name: "Elegir material" }).click();
  await ponerDhs(page);
  await guardar(page);
  await expect(guardado(page)).toBeVisible();
  await expect(renglon).toContainText("Solicitado");
  await cerrarGuardado(page);

  // La lista de urgencias.
  const urgencia = page.locator("[data-urgencia]").filter({ hasText: "Paciente Prueba Urgencia" });
  await page.locator("[data-boton-urgencias]").filter({ visible: true }).first().click();
  await urgencia.getByRole("button", { name: "Elegir material" }).click();
  await ponerDhs(page);
  await guardar(page);
  await expect(guardado(page)).toBeVisible();
  await expect(urgencia).toContainText("Solicitado");
  await cerrarGuardado(page);

  // En el teléfono, desde la ficha.
  await page.setViewportSize({ width: 390, height: 844 });
  await abrirFicha(page, e, "luis");
  await page.getByRole("button", { name: "Elegir material" }).filter({ visible: true }).click();
  await ponerDhs(page);
  await guardar(page);
  await expect(guardado(page)).toBeVisible();
  await expect(chip(page, e, "luis")).toHaveAttribute("aria-label", /Material: Solicitado/);
  await cerrarGuardado(page);
  await expect(tarjeta(page, "solicitado").filter({ visible: true })).toBeVisible();
});

test("en Piso, sin en vivo: «No requiere» quita su pendiente de la ficha abierta", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const nombre = "Paciente Prueba Norequiere";
  const d = await dispositivoDe(s.servicioId, s.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S72.1",
    p_diagnostico_texto: "Fractura transtrocantérica de fémur",
    p_lado: "derecho",
    p_requiere_protocolo: true,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  expect(error).toBeNull();
  const estancia = uuid((data as unknown as { estancia_id: string }).estancia_id);
  const r = await d
    .schema("app")
    .rpc("fn_contestar_material", { p_estancia: estancia, p_requiere: true });
  expect(r.error).toBeNull();
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${estancia}`);
  const f = tarjetaPaciente(page, nombre);
  const pendiente = f.getByRole("button", { name: /^Elegir: Elegir material/ });
  await expect(pendiente).toBeVisible({ timeout: 20_000 });
  const bloque = await abrirBloque(f, "material");
  await bloque.getByRole("button", { name: "No requiere" }).click({ timeout: 20_000 });
  await expect(tarjeta(page, "no_requiere")).toBeVisible();
  await expect(pendiente).toHaveCount(0);
});
