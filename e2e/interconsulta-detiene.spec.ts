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

// Pedido 141 (1507): una valoración de otra especialidad, abierta, quita «Listo para programar» y lo dice con su acceso
// directo; al contestarla regresa solo. Datos ficticios. Con CAPTURAS=<carpeta> guarda las imágenes.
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
 * Con protocolo (joven: VPA, labs, ECG, tele y Rx de la lesión), todo capturado por un médico de base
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
  const d = await dispositivoDe(j.servicioId, j.medicos[0]);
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
  const f = page.getByRole("dialog", { name: p.nombre, exact: true });
  await page.waitForLoadState("load");
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

const estado = (p: Paciente) =>
  psql(`select estado from public.estancias where id = '${p.estanciaId}'`);

async function foto(page: Page, nombre: string) {
  if (!process.env.CAPTURAS) return;
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${process.env.CAPTURAS}/${nombre}.png` });
}

for (const [equipo, viewport] of [
  ["computadora", { width: 1280, height: 860 }],
  ["telefono", { width: 390, height: 844 }],
] as const) {
  test(`${equipo}: la interconsulta abierta lo detiene y al contestarla regresa`, async ({
    browser,
  }) => {
    const j = await sembrarJefatura();
    const p = await conProtocolo(j, "Paciente Prueba Interconsulta");
    expect(estado(p)).toBe("listo_para_programar");
    const ctx = await contexto(browser, viewport);
    const page = await entrarResidente(ctx, j);
    let f = await ficha(page, p);
    await expect(
      f.getByText("Listo para programar").filter({ visible: true }).first(),
    ).toBeVisible();
    await foto(page, `${equipo}-1-antes`);

    const d = await dispositivoDe(j.servicioId, j.medicos[0]);
    const pedido = await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: p.estanciaId,
      p_tipo: "interconsulta",
      p_descripcion: "Cardiología",
      p_datos: { servicio: "Cardiología", ambito: "dentro" },
      p_clave: randomUUID(),
    } as never);
    if (pedido.error) throw new Error(`interconsulta: ${pedido.error.message}`);
    expect(estado(p)).toBe("recien_ingresado");
    f = await ficha(page, p);
    await expect(f.getByText("Listo para programar")).toHaveCount(0);
    await expect(
      f
        .getByText(/Completar protocolo/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    // Un mismo juicio: el encabezado del protocolo no dice «Completo».
    const protocolo = f.locator('[data-seccion-ficha="protocolo"]');
    await expect(protocolo).toContainText("Falta 1: Valoración de Cardiología");
    await expect(protocolo.getByText("Completo", { exact: true })).toHaveCount(0);
    await expect(f.getByText(/Falta: Falta/)).toHaveCount(0);
    await foto(page, `${equipo}-2-con-interconsulta`);

    // «Completar protocolo» no dice «completo»: el motivo, con su acceso directo.
    await page.goto(`/censo/${p.estanciaId}/protocolo`);
    const motivo = page.getByRole("link", { name: /Falta valoración de Cardiología/ });
    await expect(motivo).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Protocolo completo")).toHaveCount(0);
    await foto(page, `${equipo}-3-completar-protocolo`);
    await motivo.click();
    await expect(page).toHaveURL(new RegExp(`paciente=${p.estanciaId}`), { timeout: 20_000 });
    await expect(
      page
        .getByRole("dialog", { name: p.nombre, exact: true })
        .getByText("Interconsulta a Cardiología")
        .filter({ visible: true })
        .first(),
    ).toBeVisible({ timeout: 20_000 });

    const cierre = await d.schema("app").rpc("fn_resolver_pendiente", {
      p_pendiente: abiertoDe(p.estanciaId, "interconsulta"),
      p_nota: "Se puede operar",
    } as never);
    if (cierre.error) throw new Error(`cierre: ${cierre.error.message}`);
    expect(estado(p)).toBe("listo_para_programar");
    f = await ficha(page, p);
    await expect(
      f.getByText("Listo para programar").filter({ visible: true }).first(),
    ).toBeVisible();
    await foto(page, `${equipo}-4-contestada`);
    await ctx.close();
  });
}
