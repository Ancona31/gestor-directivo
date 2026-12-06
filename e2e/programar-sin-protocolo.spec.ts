import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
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

// Camino 2 (0632): «Programar sin protocolo / de urgencia», la única salida de lo que detiene el
// camino normal; y «Se sugiere reprogramar» (burbuja que se cierra) en un programado al que le
// salió algo serio. Ángel, 6 dic. No depende de la hora del día. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

interface Paciente {
  estanciaId: string;
  nombre: string;
}

const abiertoDe = (estanciaId: string, tipo: string) =>
  psql(`select coalesce((select id::text from public.pendientes where estancia_id = '${estanciaId}'
          and tipo = '${tipo}' and estado = 'abierto' order by nacio_en limit 1), '')`);

/**
 * Con protocolo (joven: VPA, labs, ECG, tele y Rx de la lesión), todo capturado por el residente
 * con los valores dados y la VPA apta, salvo que `vpa` sea false.
 */
async function conProtocolo(
  j: Jefatura,
  nombre: string,
  {
    hb = 13,
    plaquetas = 250000,
    vpa = true,
  }: { hb?: number; plaquetas?: number; vpa?: boolean } = {},
): Promise<Paciente> {
  const s = Math.random().toString(16).slice(2, 6);
  const completo = `${nombre} ${s}`;
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: completo,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M2000OR",
    p_diagnostico_cie10: "S82.2",
    p_diagnostico_texto: "Fractura de tibia de prueba",
    p_lado: "derecho",
    p_cama: `R-${s.slice(0, 3)}`,
    p_requiere_protocolo: true,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  const labs = await d.schema("app").rpc("fn_capturar_laboratorios", {
    p_estancia: estanciaId,
    p_hb: hb,
    p_tp_seg: 12,
    p_plaquetas: plaquetas,
    p_tomado_en: new Date(Date.now() - 3_600_000).toISOString(),
    p_contexto: "prequirurgico",
    p_clave_idempotencia: randomUUID(),
  } as never);
  if (labs.error) throw new Error(`labs: ${labs.error.message}`);
  for (const t of ["ecg", "rx_torax", "rx_lesion"]) {
    const id = abiertoDe(estanciaId, t);
    if (!id) continue;
    const r = await d
      .schema("app")
      .rpc("fn_resolver_pendiente", { p_pendiente: id, p_nota: "Ya está" } as never);
    if (r.error) throw new Error(`${t}: ${r.error.message}`);
  }
  if (vpa) {
    const v = await d.schema("app").rpc("fn_capturar_valoracion", {
      p_estancia: estanciaId,
      p_tipo: "vpa",
      p_resultado: "apto",
      p_clave_idempotencia: randomUUID(),
    } as never);
    if (v.error) throw new Error(`vpa: ${v.error.message}`);
  }
  return { estanciaId, nombre: completo };
}

async function contexto(
  browser: Browser,
  viewport: { width: number; height: number } = { width: 1280, height: 860 },
): Promise<BrowserContext> {
  const telefono = viewport.width < 900;
  return browser.newContext({
    viewport,
    hasTouch: telefono,
    isMobile: telefono,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function entrarResidente(ctx: BrowserContext, j: Jefatura): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.waitForLoadState("load");
  return page;
}

async function ficha(page: Page, p: Paciente) {
  await page.goto(`/censo?paciente=${p.estanciaId}`);
  const f = page
    .getByRole("complementary", { name: p.nombre })
    .or(page.getByRole("region", { name: p.nombre, exact: true }));
  await page.waitForLoadState("load");
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

async function entrarPersona(ctx: BrowserContext, j: Jefatura, persona: string): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, persona)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.waitForLoadState("load");
  return page;
}

test("residente: no ve «Programar sin protocolo»; la página le dice que es del jefe y los médicos de base", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await conProtocolo(j, "Paciente Prueba Sin Vpa", { vpa: false });
  const ctx = await contexto(browser);
  const page = await entrarResidente(ctx, j);
  const f = await ficha(page, p);
  await expect(f.getByText("Programar sin protocolo…")).toHaveCount(0);
  await page.goto(`/censo/${p.estanciaId}/sin-protocolo`);
  await expect(page.getByText("Solo el jefe y los médicos de base")).toBeVisible({
    timeout: 20_000,
  });
  await ctx.close();
});

test("médico de base: programa sin protocolo con motivo de un toque; queda marcado y se deshace", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await conProtocolo(j, "Paciente Prueba Urgencia", { vpa: false });
  expect(psql(`select estado from public.estancias where id = '${p.estanciaId}'`)).toBe(
    "recien_ingresado",
  );
  const ctx = await contexto(browser, { width: 390, height: 844 });
  const page = await entrarPersona(ctx, j, j.medicos[0]);
  const f = await ficha(page, p);
  await f.getByText("Programar sin protocolo…").click();
  await expect(page).toHaveURL(new RegExp(`/censo/${p.estanciaId}/sin-protocolo$`), {
    timeout: 20_000,
  });
  // El aviso con TODO lo que falta, y el motivo obligatorio.
  await expect(page.getByText("Al paciente le hacen falta cosas")).toBeVisible();
  await expect(page.getByRole("region", { name: "Le falta" })).toContainText(/VPA/);
  const programar = page.getByRole("button", { name: "Programar sin protocolo" });
  await expect(programar).toBeDisabled();
  await page.getByRole("button", { name: "Urgencia", exact: true }).click();
  await programar.click();
  await expect(page).toHaveURL(/\/censo\?paciente=/, { timeout: 20_000 });
  expect(psql(`select estado from public.estancias where id = '${p.estanciaId}'`)).toBe(
    "listo_para_programar",
  );
  expect(
    psql(`select motivo || ' · ' || (faltaba @> '[{"clave": "falta_vpa"}]')::text
            from public.protocolo_excepciones where estancia_id = '${p.estanciaId}'`),
  ).toBe("urgencia · true");
  // La VPA sigue abierta: el protocolo no se da por hecho.
  expect(
    psql(`select count(*) from public.pendientes where estancia_id = '${p.estanciaId}'
            and tipo = 'vpa' and estado = 'abierto'`),
  ).toBe("1");
  const f2 = await ficha(page, p);
  const marca = f2.locator("[data-marca-sin-protocolo]");
  await expect(marca).toContainText("Sin protocolo completo · Urgencia");
  await marca.click();
  await page.getByRole("button", { name: "Deshacer «Sin protocolo completo»" }).click();
  await expect(page).toHaveURL(/\/censo\?paciente=/, { timeout: 20_000 });
  expect(psql(`select estado from public.estancias where id = '${p.estanciaId}'`)).toBe(
    "recien_ingresado",
  );
  await ctx.close();
});

test("programado con algo serio: burbuja «Se sugiere reprogramar» que se cierra y deja la señal", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await conProtocolo(j, "Paciente Prueba Reprogramar");
  // «Programado» lo pone Quirófano (aún no existe): aquí como dueño; después, grave.
  psql(`update public.estancias set estado = 'programado', grave = true, grave_motivo = 'Choque'
         where id = '${p.estanciaId}'`);
  const ctx = await contexto(browser);
  const page = await entrarResidente(ctx, j);
  const f = await ficha(page, p);
  const burbuja = f.locator("[data-burbuja-reprogramar]");
  await expect(burbuja).toContainText("Se sugiere reprogramar");
  await expect(burbuja).toContainText("Grave");
  await burbuja.getByRole("button", { name: "Cerrar el aviso de reprogramar" }).click();
  await expect(burbuja).toHaveCount(0);
  await expect(f.locator("[data-sugerir-reprogramar]").first()).toBeVisible();
  // Sigue «Programado»: el estado no cambia.
  expect(psql(`select estado from public.estancias where id = '${p.estanciaId}'`)).toBe(
    "programado",
  );
  // Cerrada para quien mira: al volver no sale otra vez (mismo motivo).
  const f2 = await ficha(page, p);
  await expect(f2.locator("[data-burbuja-reprogramar]")).toHaveCount(0);
  await expect(f2.locator("[data-sugerir-reprogramar]").first()).toBeVisible();
  await ctx.close();
});
