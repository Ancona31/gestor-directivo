import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { clienteJefe } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  crearEnlacePiso,
  darPin,
  dispositivoDe,
  envejecerSesion,
  haySupabase,
  idDe,
  ipDePrueba,
  leerPorCambios,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  revocarSesion,
  sembrarJefatura,
  sesionesDe,
} from "./apoyo/supabase";

/**
 * Fase 3 · La computadora del piso con el registro de cambios encendido: al terminar y entrar otra persona, o
 * al quitarle la sesión y volver a entrar, el censo sigue oyendo lo de los demás sin recargar. Y en el equipo propio, al
 * quitar y devolver el acceso, y al bloquear y desbloquear. Realtime de verdad. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
// Su propia dirección: los frenos de intentos no se cuentan junto con los de otras pruebas.
test.beforeEach(({ page }) => page.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() }));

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

/** Un paciente ya ingresado y quien guarda desde otro equipo. */
async function otroGuarda(page: Page, j: Awaited<ReturnType<typeof sembrarJefatura>>) {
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
  const agregar = async (texto: string) => {
    const r = await otra.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estancia,
      p_tipo: "otro",
      p_descripcion: texto,
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
  };
  /** Con el censo abierto, llega lo que agrega otra persona. */
  const llega = async (texto: string) => {
    if (!page.url().endsWith("/censo")) {
      await page.getByRole("link", { name: "Censo", exact: true }).first().click();
      await expect(page).toHaveURL(/\/censo$/);
    }
    await expect(tabla).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(4_000);
    await agregar(texto);
    await expect(tabla).toContainText(texto, EN_VIVO);
  };
  return { agregar, llega, tabla, errores };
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
  const { llega, errores } = await otroGuarda(page, j);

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

/** Una residente en su propio equipo, con el censo abierto y oyendo. */
async function enSuEquipo(page: Page) {
  const ana = "Andrea Prueba Chan";
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: ana, grado: "R3", guardia: "B" }],
  });
  leerPorCambios(j.servicioId, true);
  const g = await otroGuarda(page, j);
  const entraConEnlace = async () => {
    await page.goto(`/e/${await crearEnlacePersona(j.servicioId, ana)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  };
  await entraConEnlace();
  await g.llega("Revisar la férula");
  const suya = async () => {
    const id = await idDe(j.servicioId, ana);
    const s = (await sesionesDe(j.servicioId)).filter(
      (x) => !x.revocada_en && x.personal_declarado_id === id,
    );
    return s.at(-1)!;
  };
  return { j, ana, ...g, entraConEnlace, suya };
}
const aLaVista = (page: Page) => page.getByText("Manuel Prueba Dzul").filter({ visible: true });

test("equipo propio: al quitarle el acceso se cierra la pantalla sola, y al devolvérselo vuelve a oír", async ({
  page,
}) => {
  const e = await enSuEquipo(page);
  const jefe = await clienteJefe(e.j);
  const r = await jefe
    .schema("app")
    .rpc("fn_revocar_enlace_persona", { persona: await idDe(e.j.servicioId, e.ana) } as never);
  expect(r.error).toBeNull();
  await expect(page).not.toHaveURL(/\/censo$/, { timeout: 10_000 });
  await expect(aLaVista(page)).toHaveCount(0);

  await e.entraConEnlace();
  await e.llega("Revisar el drenaje");
  expect(e.errores).toEqual([]);
});

test("equipo propio: bloqueado no queda nada a la vista; con el PIN trae lo que cambió y sigue oyendo", async ({
  page,
}) => {
  const e = await enSuEquipo(page);
  envejecerSesion((await e.suya()).id, 16);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page).toHaveURL(/\/desbloquear/, { timeout: 15_000 });
  await expect(aLaVista(page)).toHaveCount(0);
  // Lo que otro guarda mientras tanto.
  await e.agregar("Revisar el vendaje");
  const pin = page.getByLabel("Tu PIN");
  await esperarHidratacion(pin);
  // También lo demás de la página: entrar mientras React aún la prepara lo hace empezar de nuevo.
  await page.waitForLoadState("networkidle");
  await pin.fill(PIN_DE_PRUEBA);
  await expect(page).toHaveURL(/\/censo$/, { timeout: 20_000 });
  await expect(e.tabla).toContainText("Revisar el vendaje", { timeout: 20_000 });
  await e.llega("Revisar el drenaje");
  expect(e.errores).toEqual([]);
});
