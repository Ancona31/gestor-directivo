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
 * g1 · Decisiones del jefe (6 dic, noche), con un paciente ficticio:
 *   1. La VPA ya no se cierra con «Ya está»: la base lo rechaza y la hoja de «recabar» solo ofrece
 *      su resultado (Apto, Apto con recomendaciones, No apto), sin «Ya está» (0670).
 *   2. Curación cerrada sin foto dice solo «Hecho», sin el naranja «Completado sin resultado
 *      capturado»; lo que sí debía traer dato (una Rx de control sin foto) lo sigue diciendo.
 *   3. Laboratorio especial cerrado sin resultado (dato de antes de 0650): «Agregar resultado» desde
 *      su detalle; el texto sale en el renglón y en «Agregado después», con quién (0671).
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
  const paciente = `Paciente Prueba Decisiones ${Math.random().toString(16).slice(2, 6)}`;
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
      p_cama: "G1-1",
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

test("la VPA se cierra solo con su resultado; la curación sin foto dice «Hecho»; al laboratorio especial cerrado se le agrega el resultado", async ({
  browser,
}) => {
  const e = await escena();
  // 1. VPA en su segundo tiempo: «Ya está» ya no la cierra (la base lo rechaza).
  const vpa = await crear(e.d, e.estanciaId, "vpa");
  sinError(
    await e.d
      .schema("app")
      .rpc("fn_pendiente_solicitar", { p_pendiente: vpa, p_clave: randomUUID() } as never),
    "solicitar VPA",
  );
  const rechazo = await e.d
    .schema("app")
    .rpc("fn_resolver_pendiente", { p_pendiente: vpa, p_nota: "Ya está" } as never);
  expect(rechazo.error?.message).toContain("La VPA se cierra con su resultado");
  expect(estado(vpa)).toBe("abierto");

  // 2. Curación y Rx de control, las dos sin foto.
  const curacion = await crear(e.d, e.estanciaId, "curacion", "Curación de la herida", true);
  sinError(
    await e.d.schema("app").rpc("fn_resolver_pendiente", { p_pendiente: curacion } as never),
    "curación",
  );
  const rx = await crear(e.d, e.estanciaId, "rx_control", "Rx de control de cadera");
  sinError(
    await e.d
      .schema("app")
      .rpc("fn_pendiente_solicitar", { p_pendiente: rx, p_clave: randomUUID() } as never),
    "solicitar Rx",
  );
  sinError(
    await e.d.schema("app").rpc("fn_resolver_pendiente", { p_pendiente: rx } as never),
    "Rx",
  );

  // 3. Laboratorio especial cerrado sin resultado, como quedó lo cerrado antes de 0650 (dato
  // viejo: se escribe sin el disparador, solo en esta sesión).
  const especial = await crear(e.d, e.estanciaId, "lab_especial", "Ferritina sérica");
  psql(`begin;
        set local session_replication_role = replica;
        update public.pendientes set estado = 'resuelto', cerrado_en = now(), cierre_decision = 'hecho'
         where id = '${uuid(especial)}';
        commit;`);

  const page = await entrar(browser, e.j);
  let f = await ficha(page, e);

  // La hoja de la VPA: su resultado, sin «Ya está».
  await f.getByRole("button", { name: /VPA/ }).first().click();
  const hojaVpa = page.locator("dialog[open]").filter({ has: page.locator("[data-hoja-cierre]") });
  await expect(hojaVpa.locator("[data-hoja-cierre='valoracion']")).toBeVisible();
  await expect(hojaVpa.getByRole("button", { name: "Apto", exact: true })).toBeVisible();
  await expect(hojaVpa.getByRole("button", { name: "Ya está" })).toHaveCount(0);
  await hojaVpa.getByRole("button", { name: "Cerrar", exact: true }).last().click();
  await expect(hojaVpa).toBeHidden();

  // Los completados: la curación sin naranja; la Rx y el especial, con él.
  await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
  let lista = page.getByRole("dialog", { name: "Otros pendientes completados" });
  const renCuracion = lista.getByRole("button", { name: /^Ver: Curación/ }).last();
  await expect(renCuracion).toBeVisible();
  await expect(renCuracion.locator("[data-sin-resultado]")).toHaveCount(0);
  await expect(
    lista
      .getByRole("button", { name: /^Ver: .*Rx de control de cadera/ })
      .last()
      .locator("[data-sin-resultado]"),
  ).toHaveText("Completado sin resultado capturado");
  const renEspecial = lista.getByRole("button", { name: /^Ver: .*Ferritina sérica/ }).last();
  await expect(renEspecial.locator("[data-sin-resultado]")).toHaveCount(1);

  // El detalle de la curación: «Hecho», sin el aviso naranja.
  await renCuracion.click();
  let detalle = page.getByRole("dialog").filter({ hasText: "Lo pidió" }).last();
  await expect(detalle).toContainText("Hecho");
  await expect(detalle).not.toContainText("Completado sin resultado capturado");
  // Con su «Cerrar» (Escape cerraría también la ficha).
  await detalle.getByRole("button", { name: "Cerrar" }).first().click();
  await expect(detalle).toBeHidden();
  if (!(await lista.isVisible())) {
    await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
  }

  // «Agregar resultado» en el laboratorio especial cerrado.
  await renEspecial.click();
  detalle = page.getByRole("dialog").filter({ hasText: "Lo pidió" }).last();
  await detalle.locator("[data-agregar-resultado]").click();
  const hoja = page
    .locator("dialog[open]")
    .filter({ has: page.locator("[data-hoja-especial='agregar']") });
  await expect(hoja).toBeVisible();
  await expect(hoja.locator("[data-cerrar-especial]")).toBeDisabled();
  await hoja.getByLabel("Resultado").fill("Ferritina 480 ng/mL");
  await hoja.locator("[data-cerrar-especial]").click();
  await expect(hoja).toBeHidden({ timeout: 20_000 });
  await expect(page.getByRole("status").filter({ hasText: "Resultado agregado" })).toBeVisible();
  // Quedó con quién y cuándo; el cierre no se tocó.
  expect(
    psql(`select texto || '|' || (creado_por is not null)::text from public.pendiente_resultados_agregados
           where pendiente_id = '${uuid(especial)}'`),
  ).toBe("Ferritina 480 ng/mL|true");
  expect(
    psql(`select coalesce(cierre_nota, '') from public.pendientes where id = '${uuid(especial)}'`),
  ).toBe("");

  // En el renglón ya no sale el naranja, y el detalle dice «Agregado después».
  f = await ficha(page, e);
  await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
  lista = page.getByRole("dialog", { name: "Otros pendientes completados" });
  const conResultado = lista.getByRole("button", { name: /^Ver: .*Ferritina sérica/ }).last();
  await expect(conResultado).toContainText("Ferritina 480 ng/mL");
  await expect(conResultado.locator("[data-sin-resultado]")).toHaveCount(0);
  await conResultado.click();
  detalle = page.getByRole("dialog").filter({ hasText: "Lo pidió" }).last();
  await expect(detalle.locator("[data-agregados]")).toContainText("Ferritina 480 ng/mL");
  await page.context().close();
});
