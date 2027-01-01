import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePiso,
  darPin,
  dispositivoDe,
  haySupabase,
  idDe,
  leerPorCambios,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  revocarSesion,
  sembrarJefatura,
  sesionesDe,
} from "./apoyo/supabase";

/**
 * Fase 3 · La computadora del piso con el registro de cambios encendido: al terminar y entrar otra persona, o
 * al quitarle la sesión y volver a entrar, el censo sigue oyendo lo de los demás sin recargar. Realtime de verdad. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);

/** Por el aviso. Sin canal, el sondeo tarda más. */
const EN_VIVO = { timeout: 5_000 };

async function entrar(page: Page, nombre: string) {
  await expect(page.getByRole("heading", { name: "¿Quién eres?" })).toBeVisible({
    timeout: 20_000,
  });
  const campo = page.getByLabel("Escribe tu nombre");
  await esperarHidratacion(campo);
  await campo.fill(nombre);
  await page.getByRole("button", { name: new RegExp(nombre) }).click();
  await page.getByLabel("Tu PIN").fill(PIN_DE_PRUEBA);
  await expect(page).toHaveURL(/\/(hoy|censo)$/, { timeout: 20_000 });
}

test("computadora del piso: cada quien que entra oye lo de los demás, y sin sesión no queda nada a la vista", async ({
  page,
}) => {
  const ana = "Andrea Prueba Chan";
  const beto = "Roberto Prueba Poot";
  const j = await sembrarJefatura({
    otrosResidentes: [
      { nombre: ana, grado: "R3", guardia: "B" },
      { nombre: beto, grado: "R2", guardia: "A" },
    ],
  });
  leerPorCambios(j.servicioId, true);
  for (const x of [ana, beto]) darPin(await idDe(j.servicioId, x), PIN_DE_PRUEBA);
  // Quien guarda lo hace desde otro equipo.
  const otra = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await otra.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: "Manuel Prueba Dzul",
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S82.6",
    p_diagnostico_texto: "Fractura de tobillo, Weber B",
    p_lado: "izquierdo",
    p_cama: "301",
    p_requiere_protocolo: false,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estancia = (data as { estancia_id: string }).estancia_id;
  const tabla = page.getByRole("region", { name: "Pacientes del censo (datos de prueba)" });
  const errores: string[] = [];
  page.on("pageerror", (x) => errores.push(x.message));
  /** Con el censo abierto, llega lo que agrega otra persona. */
  const llega = async (texto: string) => {
    if (!page.url().endsWith("/censo")) {
      await page.getByRole("link", { name: "Censo", exact: true }).first().click();
      await expect(page).toHaveURL(/\/censo$/);
    }
    await expect(tabla).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(4_000);
    const r = await otra.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estancia,
      p_tipo: "otro",
      p_descripcion: texto,
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
    await expect(tabla).toContainText(texto, EN_VIVO);
  };

  await page.goto(`/e/${await crearEnlacePiso(j.servicioId)}`);
  await entrar(page, ana);
  await llega("Revisar la férula");

  // Termina una y entra otra, sin recargar la página.
  await page.getByRole("button", { name: "Terminar" }).first().click();
  await entrar(page, beto);
  await llega("Revisar el drenaje");

  // Se le quita la sesión con el censo abierto.
  const suya = (await sesionesDe(j.servicioId)).filter((s) => !s.revocada_en).at(-1)!;
  await revocarSesion(suya.id);
  await expect(page).not.toHaveURL(/\/censo$/, { timeout: 10_000 });
  await expect(page.getByText("Manuel Prueba Dzul").filter({ visible: true })).toHaveCount(0);
  expect(errores).toEqual([]);
});
