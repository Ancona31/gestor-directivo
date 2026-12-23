import { expect, test, type Page } from "@playwright/test";
import { abrirSeccion } from "./apoyo/secciones";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Costuras de la integración de la segunda tanda de Piso: Hoy en el piso (e1) con lo que dejaron
 * las otras ramas. «Ver mis pacientes» abre el censo con «Mis pacientes» puesto (e4) sin ningún
 * id en la URL, y los pendientes que pide el médico de base dicen «Para ti · lo pidió…» también
 * en las listas de Hoy (`textoPendiente`). Datos ficticios; sin depender de la hora del día.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });
test.use({
  viewport: { width: 1280, height: 800 },
  extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  serviceWorkers: "block",
  actionTimeout: 15_000,
});

const nss = () => `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const RESIDENTE_DOS = "Residente Dos Prueba";

/** Dos pacientes del primer médico de base y uno del segundo; dos residentes. */
async function escenario() {
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: RESIDENTE_DOS, grado: "R1", guardia: "A" }],
  });
  const tratantes = [j.medicos[0], j.medicos[0], j.medicos[1]];
  const estancias: string[] = [];
  const nombres: string[] = [];
  for (const [i, medico] of tratantes.entries()) {
    const d = await dispositivoDe(j.servicioId, medico);
    const nombre = `Paciente Prueba Integra ${i + 1} ${j.servicioId.slice(0, 6)}`;
    const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_diagnostico_cie10: "T14.2",
      p_clave_idempotencia: crypto.randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nss(),
      p_agregado: "1M1950OR",
      p_diagnostico_texto: `Fractura de prueba ${i + 1}`,
      p_cama: `I-${i + 1}`,
    });
    if (error) throw new Error(`ingreso: ${error.message}`);
    estancias.push((data as { estancia_id: string }).estancia_id);
    nombres.push(nombre);
  }
  return { j, estancias, nombres };
}

async function entrarPersona(page: Page, servicioId: string, nombre: string) {
  await page.goto(`/e/${await crearEnlacePersona(servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.waitForLoadState("load");
}

test("«Ver mis pacientes» de Hoy abre el censo con «Mis pacientes» puesto, sin ids en la URL", async ({
  page,
}) => {
  const { j } = await escenario();
  await entrarPersona(page, j.servicioId, j.medicos[0]);
  await page.goto("/hoy");
  const ahora = page.locator("[data-ahora]");
  await expect(ahora).toHaveAttribute("data-ahora", "mis_pacientes");
  await expect(ahora).toContainText("2 pacientes");
  const ver = ahora.getByRole("link", { name: "Ver mis pacientes" });
  await esperarHidratacion(ver);
  await ver.click();
  // Solo un indicador: ningún id de persona ni de servicio viaja en la dirección.
  await expect(page).toHaveURL(/\/censo\?mios=1$/);
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.locator("[data-aviso-filtro]:visible")).toContainText("Viendo 2 de 3");
  await expect(page.getByRole("button", { name: /^Mis pacientes/ }).first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("el pendiente que pide el médico de base dice «Para ti · lo pidió…» en las listas de Hoy", async ({
  page,
}) => {
  const { j, estancias, nombres } = await escenario();
  const medico = await dispositivoDe(j.servicioId, j.medicos[0]);
  const { error } = await medico.schema("app").rpc("fn_pedir_pendiente", {
    p_estancia: estancias[0],
    p_tipo: "curacion",
    p_descripcion: null,
    p_para: await idDe(j.servicioId, RESIDENTE_DOS),
    p_clave: crypto.randomUUID(),
  } as never);
  if (error) throw new Error(`pedir: ${error.message}`);

  // El residente asignado: «Para ti · lo pidió Dr. …» en la lista de curaciones de Hoy.
  await entrarPersona(page, j.servicioId, RESIDENTE_DOS);
  await page.goto("/hoy");
  await abrirSeccion(page, "pendientes");
  const tipos = page.getByRole("region", { name: "Pendientes del piso" });
  const curaciones = tipos.getByRole("button", { name: /^Curaciones/ });
  await esperarHidratacion(curaciones);
  await curaciones.click();
  const lista = page.getByRole("dialog");
  await expect(lista).toContainText(nombres[0]);
  await expect(lista).toContainText(/Curación · Para ti · lo pidió Dr\. /);

  // Otro residente lee a quién se le pidió.
  await entrarPersona(page, j.servicioId, j.residente);
  await page.goto("/hoy");
  await abrirSeccion(page, "pendientes");
  const otra = page.getByRole("region", { name: "Pendientes del piso" });
  const cur = otra.getByRole("button", { name: /^Curaciones/ });
  await esperarHidratacion(cur);
  await cur.click();
  await expect(page.getByRole("dialog")).toContainText(
    /Curación · Solicitado por Dr\. .* · para R1 Dos/,
  );
});
