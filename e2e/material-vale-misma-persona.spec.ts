import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { entrarComoResidente, nssFicticio, sembrarCensoIngreso } from "./apoyo/censo";
import {
  comparticiones,
  impresiones,
  modoCompartir,
  simularCompartir,
  simularImpresora,
} from "./apoyo/impresion";
import { solicitudAbierta } from "./apoyo/material";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import { abrirBloque, tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * El papel del vale y su folio llevan siempre a la misma persona (1517): si cambia el médico tratante con la hoja abierta,
 * la hoja se pone al día sola y lo dice; y si alcanzó a salir la de antes, no se anota y se pide otra vez. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);

const NOMBRE = "Paciente Prueba Tratante";
const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
/** «cuántas impresiones|a quién guardó el folio». */
const folio = (estancia: string) =>
  psql(`select jsonb_array_length(x.impresiones) || '|' || coalesce(x.firma ->> 'persona', 'nadie')
          from public.solicitud_material_pedidos x join public.solicitudes_material m on m.id = x.solicitud_id
         where m.estancia_id = '${uuid(estancia)}' and x.anulado_en is null`);
const tratante = (estancia: string, medico: string) =>
  psql(
    `update public.estancias set medico_tratante_id = '${uuid(medico)}' where id = '${uuid(estancia)}'`,
  );

/** Un paciente con su material pedido y la hoja del vale abierta. `papeles`: a quién lleva cada PDF que llegó. */
async function conLaHojaAbierta(page: Page) {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  const s = await sembrarCensoIngreso();
  const d = (await dispositivoDe(s.servicioId, s.residente)).schema("app");
  const ingreso = await d.rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: NOMBRE,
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
  expect(ingreso.error).toBeNull();
  const id = uuid((ingreso.data as { estancia_id: string }).estancia_id);
  const [uno, dos] = s.medicos;
  tratante(id, uno.id);
  const pedido = await d.rpc("fn_pedir_material", {
    p_cirugia: null,
    p_estancia: id,
    p_opciones: [{ renglones: [{ tipo: "pieza", clave: "060.725.1642" }] }],
    p_clave: randomUUID(),
  } as never);
  expect(pedido.error).toBeNull();

  const papeles: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/api/material/vale") && r.ok())
      papeles.push(r.headers()["x-vale-persona"] ?? "");
  });
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${id}`);
  const f = tarjetaPaciente(page, NOMBRE);
  await expect(f).toBeVisible({ timeout: 20_000 });
  const bloque = await abrirBloque(f, "material");
  await bloque.getByRole("button", { name: "Imprimir solicitud" }).click();
  await expect(boton(page)).toBeEnabled({ timeout: 45_000 });
  expect(papeles.at(-1)).toBe(uno.id);
  return { id, uno, dos, papeles };
}
const boton = (page: Page) =>
  solicitudAbierta(page).getByRole("button", { name: "Imprimir", exact: true });
const cambio = (page: Page) => solicitudAbierta(page).locator("[data-vale-cambio]");
async function volver(page: Page) {
  await page.mouse.move(300 + Math.random() * 100, 400);
  await page.mouse.move(420, 420);
}

for (const [equipo, viewport] of [
  ["computadora", { width: 1280, height: 900 }],
  ["teléfono", { width: 390, height: 844 }],
] as const)
  test.describe(equipo, () => {
    test.use({ viewport, hasTouch: equipo === "teléfono" });
    test("cambia el médico con la hoja abierta: se pone al día sola y el folio guarda al del papel", async ({
      page,
    }) => {
      await page.addInitScript(simularImpresora);
      if (equipo === "teléfono") await page.addInitScript(simularCompartir);
      const c = await conLaHojaAbierta(page);
      await expect(cambio(page)).toHaveCount(0);
      tratante(c.id, c.dos.id);
      await expect(cambio(page)).toContainText(`ahora sale a nombre de ${c.dos.nombre}`, {
        timeout: 25_000,
      });
      await expect(boton(page)).toBeEnabled({ timeout: 45_000 });
      expect(c.papeles.at(-1)).toBe(c.dos.id);
      // Un solo toque.
      await boton(page).click();
      await expect.poll(() => folio(c.id)).toBe(`1|${c.dos.id}`);
      expect(c.papeles).toHaveLength(2);
    });
  });

test.describe("teléfono, sin compartir", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("el PDF anterior no se queda a la mano mientras llega el nuevo, ni si éste falla", async ({
    page,
  }) => {
    await page.addInitScript(simularCompartir);
    const c = await conLaHojaAbierta(page);
    const panel = solicitudAbierta(page).locator("[data-panel-entrega]");
    const cancelar = async (veces: number) => {
      await boton(page).click();
      await expect.poll(async () => (await comparticiones(page)).llamadas).toBe(veces);
      await expect(panel).toBeVisible();
    };
    await modoCompartir(page, "AbortError");
    await cancelar(1);
    let soltar = () => {};
    const detenida = new Promise<void>((r) => (soltar = r));
    await page.route("**/api/material/vale**", async (r) => {
      await detenida;
      await r.fallback();
    });
    tratante(c.id, c.dos.id);
    await expect(cambio(page)).toBeVisible({ timeout: 25_000 });
    await expect(boton(page)).toBeDisabled();
    await expect(panel).toHaveCount(0);
    soltar();
    await expect(boton(page)).toBeEnabled({ timeout: 45_000 });
    await expect(panel).toHaveCount(0);

    // Otra vez, y ahora no llega.
    await cancelar(2);
    await page.route("**/api/material/vale**", (r) => r.abort());
    tratante(c.id, c.uno.id);
    await expect(solicitudAbierta(page).getByRole("alert")).toContainText("Revisa la conexión", {
      timeout: 25_000,
    });
    await expect(panel).toHaveCount(0);
    expect(folio(c.id)).toBe("0|nadie");
  });
});

test.describe("si alcanzó a salir la de antes", () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test("no se anota, se dice y otra impresión lleva al vigente", async ({ page }) => {
    await page.addInitScript(simularImpresora);
    // La pregunta de la hoja (el paciente y la persona, sin id de impresión) nunca llega: no se entera del cambio.
    await page.route("**/censo**", (r) => {
      const cuerpo = r.request().postData() ?? "";
      const ids = cuerpo.match(/[0-9a-f]{8}-[0-9a-f-]{27}/g) ?? [];
      return /^\[\{"(estancia|cirugia)Id"/.test(cuerpo) && ids.length === 2
        ? r.abort()
        : r.fallback();
    });
    const c = await conLaHojaAbierta(page);
    tratante(c.id, c.dos.id);
    await boton(page).click();
    await expect.poll(async () => (await impresiones(page)).llamadas).toBe(1);
    await volver(page);
    const falla = page.getByRole("status").filter({ hasText: "Hay que imprimirla otra vez" });
    await expect(falla).toBeVisible({ timeout: 20_000 });
    expect(folio(c.id)).toBe("0|nadie");
    await falla.getByRole("button", { name: "Imprimir otra vez" }).click();
    await expect.poll(() => folio(c.id), { timeout: 45_000 }).toBe(`1|${c.dos.id}`);
    expect(c.papeles.at(-1)).toBe(c.dos.id);
  });
});
