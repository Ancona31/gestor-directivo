import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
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
 * h1 · Decisiones del jefe (6 dic), con un paciente ficticio:
 *   1. «que vpo sea igual que la preanestesica»: la VPO ya no se cierra con «Ya está»; la base lo
 *      rechaza y la hoja de «recabar» solo ofrece su resultado (0672). «Apto» la cierra.
 *   2. «quita el completado sin resultado capturado donde no tenga sentido»: la vuelta de una serie
 *      de «otro» o «transfundir» cerrada sin foto ni nota dice solo «Hecho»; el pendiente suelto de
 *      «otro» conserva el aviso naranja.
 * Nada depende de la hora del día.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

type Dispositivo = Awaited<ReturnType<typeof dispositivoDe>>;
const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error("id inválido");
  return v;
};

function sinError<T>(r: { data: T; error: { message: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.message}`);
  return r.data;
}

async function crear(
  d: Dispositivo,
  estanciaId: string,
  tipo: string,
  descripcion?: string,
  escrito = false,
) {
  const p = sinError(
    await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: tipo,
      ...(descripcion ? { p_descripcion: descripcion } : {}),
      ...(escrito ? { p_datos: { escrito: true } } : {}),
    } as never),
    `pendiente ${tipo}`,
  ) as unknown as { id: string };
  return p.id;
}

interface Escena {
  j: Jefatura;
  d: Dispositivo;
  estanciaId: string;
  paciente: string;
}

async function escena(): Promise<Escena> {
  const paciente = `Paciente Prueba Vpo ${Math.random().toString(16).slice(2, 6)}`;
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const ingreso = sinError(
    await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: paciente,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1980OR",
      p_diagnostico_cie10: "S72.1",
      p_diagnostico_texto: "Fractura de prueba",
      p_lado: "izquierdo",
      p_cama: "H1-1",
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_requiere_protocolo: false,
    } as never),
    "ingreso",
  ) as unknown as { estancia_id: string };
  return { j, d, estanciaId: ingreso.estancia_id, paciente };
}

async function entrar(browser: Browser, j: Jefatura) {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/hoy$/);
  }
  return page;
}

async function ficha(page: Page, e: Escena) {
  await page.goto(`/censo?paciente=${e.estanciaId}`);
  await page.waitForLoadState("load");
  const f = page
    .getByRole("complementary", { name: e.paciente })
    .or(page.getByRole("region", { name: e.paciente, exact: true }));
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

const estado = (id: string) =>
  psql(`select estado::text from public.pendientes where id = '${uuid(id)}'`);

test("la VPO se cierra solo con su resultado; la vuelta de una serie cerrada sin nada dice «Hecho»", async ({
  browser,
}) => {
  const e = await escena();
  // 1. VPO en su segundo tiempo: «Ya está» ya no la cierra (la base lo rechaza).
  const vpo = await crear(e.d, e.estanciaId, "vpo");
  sinError(
    await e.d
      .schema("app")
      .rpc("fn_pendiente_solicitar", { p_pendiente: vpo, p_clave: randomUUID() } as never),
    "solicitar VPO",
  );
  const rechazo = await e.d
    .schema("app")
    .rpc("fn_resolver_pendiente", { p_pendiente: vpo, p_nota: "Ya está" } as never);
  expect(rechazo.error?.message).toContain("La VPO se cierra con su resultado");
  expect(estado(vpo)).toBe("abierto");

  // 2. Una vuelta de serie de «otro», una de «transfundir» y un «otro» suelto, cerrados sin nada.
  const serie = async (tipo: string, descripcion: string) =>
    (
      sinError(
        await e.d.schema("app").rpc("fn_serie_crear", {
          p_estancia: e.estanciaId,
          p_tipo: tipo,
          p_descripcion: descripcion,
          p_frecuencia: "diario",
        } as never),
        `serie ${tipo}`,
      ) as unknown as { pendiente_id: string }
    ).pendiente_id;
  const vueltaOtro = await serie("otro", "Revisar glucemia capilar");
  const vueltaTransfundir = await serie("transfundir", "Paquete globular de la serie");
  const suelto = await crear(e.d, e.estanciaId, "otro", "Llamar al familiar");
  for (const id of [vueltaOtro, vueltaTransfundir, suelto])
    sinError(
      await e.d.schema("app").rpc("fn_resolver_pendiente", { p_pendiente: id } as never),
      "cerrar",
    );

  const page = await entrar(browser, e.j);
  let f = await ficha(page, e);

  // La hoja de la VPO: su resultado, sin «Ya está».
  await f.getByRole("button", { name: /VPO/ }).first().click();
  const hojaVpo = page.locator("dialog[open]").filter({ has: page.locator("[data-hoja-cierre]") });
  await expect(hojaVpo.locator("[data-hoja-cierre='valoracion']")).toBeVisible();
  await expect(hojaVpo).toContainText("¿Cómo salió la valoración preoperatoria?");
  await expect(hojaVpo.getByRole("button", { name: "Ya está" })).toHaveCount(0);
  // «Apto» guarda en ese toque y la cierra.
  await hojaVpo.getByRole("button", { name: "Apto", exact: true }).click();
  await expect(hojaVpo).toBeHidden({ timeout: 20_000 });
  await expect.poll(() => estado(vpo)).toBe("resuelto");

  // Los completados: las vueltas sin naranja; el suelto, con él.
  f = await ficha(page, e);
  await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
  const lista = page.getByRole("dialog", { name: "Otros pendientes completados" });
  const renOtro = lista.getByRole("button", { name: /^Ver: .*Revisar glucemia capilar/ }).last();
  await expect(renOtro).toBeVisible();
  await expect(renOtro.locator("[data-sin-resultado]")).toHaveCount(0);
  const renTransfundir = lista.getByRole("button", { name: /^Ver: Transfundir/ }).last();
  await expect(renTransfundir).toBeVisible();
  await expect(renTransfundir.locator("[data-sin-resultado]")).toHaveCount(0);
  const renSuelto = lista.getByRole("button", { name: /^Ver: .*Llamar al familiar/ }).last();
  await expect(renSuelto).toBeVisible();
  await expect(renSuelto.locator("[data-sin-resultado]")).toHaveText(
    "Completado sin resultado capturado",
  );

  // El detalle de la vuelta: «Hecho», sin el aviso naranja.
  await renOtro.click();
  const detalle = page.getByRole("dialog").filter({ hasText: "Lo pidió" }).last();
  await expect(detalle).toContainText("Hecho");
  await expect(detalle).not.toContainText("Completado sin resultado capturado");
  await page.context().close();
});
