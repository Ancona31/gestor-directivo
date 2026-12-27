import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { entrarComoResidente, nssFicticio, sembrarCensoIngreso } from "./apoyo/censo";
import { impresiones, simularImpresora } from "./apoyo/impresion";
import { solicitudAbierta } from "./apoyo/material";
import { guardarMaterial, panelDeMaterial } from "./apoyo/material-piso";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import { abrirBloque, tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * «No se imprimió» y «Dejar sin imprimir» en la solicitud de material (105, Ángel, 26-dic): al imprimir
 * queda como impresa y se ofrece corregirlo. La primera abre otra vez la impresión; la segunda solo quita
 * la marca. El material y el pendiente no cambian. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ viewport: { width: 1280, height: 900 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  await context.addInitScript(simularImpresora);
});

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
/** «impreso|cuántas impresiones|estado del pedido». */
const vale = (estanciaId: string) =>
  psql(`select (x.impreso_en is not null) || '|' || jsonb_array_length(x.impresiones) || '|' || m.estado
          from public.solicitud_material_pedidos x join public.solicitudes_material m on m.id = x.solicitud_id
         where m.estancia_id = '${uuid(estanciaId)}' and x.anulado_en is null`);
const pendientes = (estanciaId: string) =>
  psql(`select string_agg(estado::text || ':' || (cierre_nota like '%, impreso'), ',') from public.pendientes
         where estancia_id = '${uuid(estanciaId)}' and tipo = 'material_osteosintesis'`);
const aviso = (page: Page) =>
  page.getByRole("status").filter({ hasText: "Solicitud de material impresa" });

/** Se cierra el diálogo de impresión: la persona vuelve a mover el puntero. */
async function volver(page: Page) {
  await page.mouse.move(300 + Math.random() * 100, 400);
  await page.mouse.move(420, 420);
}

async function imprimir(page: Page, veces: number) {
  const hoja = solicitudAbierta(page);
  const boton = hoja.getByRole("button", { name: "Imprimir", exact: true });
  await expect(boton).toBeEnabled({ timeout: 45_000 });
  await boton.click();
  await expect.poll(async () => (await impresiones(page)).llamadas).toBe(veces);
}

test("imprimir y corregir: desde el panel y desde la tarjeta", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  const nombre = "Paciente Prueba Vale";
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
  const id = uuid((data as { estancia_id: string }).estancia_id);
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${id}`);
  const f = tarjetaPaciente(page, nombre);
  await expect(f).toBeVisible({ timeout: 20_000 });
  const bloque = await abrirBloque(f, "material");
  await bloque.getByRole("button", { name: "Elegir material" }).click();
  const panel = panelDeMaterial(page);
  await expect(async () => {
    await panel.getByLabel("Buscar sistema").fill("DHS");
    await panel.locator('[data-sistema="DHS"]').first().click({ timeout: 3_000 });
    await expect(panel.locator("[data-editor-opcion]")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await guardarMaterial(page);
  expect(vale(id)).toBe("false|0|solicitado");

  // 1. Desde el panel: imprime, cancela y «No se imprimió» abre otra vez la impresión, sin otro toque.
  const guardado = page.getByRole("dialog", { name: "Material guardado" });
  await guardado.getByRole("button", { name: "Imprimir solicitud" }).click();
  await imprimir(page, 1);
  await expect.poll(() => vale(id)).toBe("true|1|solicitado");
  expect(pendientes(id)).toBe("resuelto:true");
  await volver(page);
  await expect(solicitudAbierta(page)).toHaveCount(0);
  await expect(aviso(page)).toContainText(nombre);
  await aviso(page).getByRole("button", { name: "No se imprimió" }).click();
  await expect.poll(async () => (await impresiones(page)).llamadas, { timeout: 45_000 }).toBe(2);
  // Una sola: se quitó la primera.
  await expect.poll(() => vale(id)).toBe("true|1|solicitado");
  await volver(page);
  await aviso(page).getByRole("button", { name: "Dejar sin imprimir" }).click();
  await expect.poll(() => vale(id)).toBe("false|0|solicitado");
  expect(pendientes(id)).toBe("resuelto:false");
  await guardado.getByRole("button", { name: "Listo" }).click();
  await expect(guardado).toHaveCount(0);

  // 2. Desde la tarjeta: ido el aviso, los dos botones siguen ahí.
  await expect(bloque.locator('[data-tarjeta-material="solicitado"]')).toBeVisible();
  const corregir = bloque.locator("[data-corregir-impresion]");
  await expect(corregir).toHaveCount(0);
  await bloque.getByRole("button", { name: "Imprimir solicitud" }).click();
  await imprimir(page, 3);
  await volver(page);
  await expect(aviso(page)).toBeVisible();
  await expect(corregir).toBeVisible();
  await page.reload();
  const otraVez = await abrirBloque(tarjetaPaciente(page, nombre), "material");
  await otraVez.getByRole("button", { name: "Dejar sin imprimir" }).click();
  await expect.poll(() => vale(id)).toBe("false|0|solicitado");
  await expect(otraVez.locator("[data-corregir-impresion]")).toHaveCount(0);

  // 3. Si no se pudo guardar no se dice que quedó: se dice que no se anotó y se puede repetir.
  const guardar = "**/censo**";
  await otraVez.getByRole("button", { name: "Imprimir solicitud" }).click();
  await expect(
    solicitudAbierta(page).getByRole("button", { name: "Imprimir", exact: true }),
  ).toBeEnabled({ timeout: 45_000 });
  await page.route(guardar, (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  await imprimir(page, 1);
  await volver(page);
  const falla = page.getByRole("status").filter({ hasText: "No se anotó como impresa" });
  await expect(falla).toBeVisible({ timeout: 20_000 });
  expect(vale(id)).toBe("false|0|solicitado");
  await page.unroute(guardar);
  await falla.getByRole("button", { name: "Volver a intentar" }).click();
  await expect.poll(() => vale(id)).toBe("true|1|solicitado");
});
