import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { capturar, entrarJefe } from "./apoyo/mi-servicio-bloques";
import { abrirBloque } from "./apoyo/tarjeta";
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

// «Programar sin protocolo quirúrgico» (1509; Ángel, 30 dic): una advertencia, sin motivo, y directo a
// Quirófano; el grave, a su urgencia. Y «Se sugiere reprogramar» (burbuja que se cierra) en un programado al que le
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

/** Operado y en evolución, como dueño: sin pasar por Quirófano. */
const operar = (p: Paciente) =>
  psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                     diagnostico_texto, procedimiento_planeado_texto)
          select unidad_id, servicio_id, paciente_id, id, 'piso', 'realizada', 'Fractura', 'Osteosíntesis'
            from public.estancias where id = '${p.estanciaId}';
        update public.estancias set estado = 'en_evolucion', estado_manual = true, estado_motivo = 'Infección'
         where id = '${p.estanciaId}'`);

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

test("médico de base: una advertencia y queda en «Por programar»; la ficha dice quién, y se deshace", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await conProtocolo(j, "Paciente Prueba Directo", { vpa: false });
  const estado = () => psql(`select estado from public.estancias where id = '${p.estanciaId}'`);
  expect(estado()).toBe("recien_ingresado");
  const ctx = await contexto(browser, { width: 390, height: 844 });
  const page = await entrarPersona(ctx, j, j.medicos[0]);
  const f = await ficha(page, p);
  await abrirBloque(f, "acciones");
  await f.getByText("Programar sin protocolo quirúrgico").click();
  await expect(page).toHaveURL(new RegExp(`/censo/${p.estanciaId}/sin-protocolo$`), {
    timeout: 20_000,
  });
  // La advertencia dice lo que falta y no pide motivo.
  await expect(page.getByText("No tiene protocolo quirúrgico completo")).toBeVisible();
  await expect(page.getByRole("region", { name: "Le falta" })).toContainText(/VPA/);
  await expect(page.getByText(/Motivo/)).toHaveCount(0);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Quedó en «Por programar»")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("La jefatura le da día y sala.")).toBeVisible();
  // Tocar el botón no cambia el estado ni cierra lo que falta.
  expect(estado()).toBe("recien_ingresado");
  expect(
    psql(`select (faltaba @> '[{"clave": "falta_vpa"}]')::text
            from public.programaciones_directas where estancia_id = '${p.estanciaId}'`),
  ).toBe("true");
  expect(abiertoDe(p.estanciaId, "vpa")).not.toBe("");
  const f2 = await ficha(page, p);
  const marca = f2.locator("[data-marca-programar-directo]");
  await expect(marca).toContainText(`Programar sin protocolo · ${j.medicos[0]}`);
  await expect(marca).toContainText(/VPA/);
  await marca.getByRole("button", { name: "Deshacer" }).click();
  await expect(marca).toHaveCount(0, { timeout: 20_000 });
  expect(
    psql(`select (deshecha_en is not null)::text from public.programaciones_directas
           where estancia_id = '${p.estanciaId}'`),
  ).toBe("true");
  await ctx.close();
});

test("operado en evolución: el jefe sigue a «Mi servicio» con el paciente puesto; grave, directo a su urgencia", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await conProtocolo(j, "Paciente Prueba Operado", { vpa: false });
  operar(p);
  const ctx = await contexto(browser);
  const page = await ctx.newPage();
  await entrarJefe(page, j);
  let f = await ficha(page, p);
  await abrirBloque(f, "acciones");
  await f.getByText("Programar sin protocolo quirúrgico").click();
  await expect(page.getByText("No tiene protocolo quirúrgico completo")).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("no tiene un protocolo que saltar")).toHaveCount(0);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page).toHaveURL(/\/quirofano/, { timeout: 20_000 });
  expect(
    psql(`select e.estado || ' · ' || (select count(*) from public.protocolo_inicios i where i.estancia_id = e.id)
            from public.estancias e where e.id = '${p.estanciaId}'`),
  ).toBe("en_evolucion · 0");

  psql(
    `update public.estancias set grave = true, grave_motivo = 'Choque' where id = '${p.estanciaId}'`,
  );
  f = await ficha(page, p);
  await expect(f.locator('[data-programar-sin-protocolo="urgencia"]')).toHaveAttribute(
    "href",
    `/quirofano/urgencia?paciente=${p.estanciaId}`,
  );
  await f.locator('[data-programar-sin-protocolo="urgencia"]').click();
  await expect(page).toHaveURL(/\/quirofano\/urgencia/, { timeout: 20_000 });
  await ctx.close();
});

// Con sus capturas (MS_CAPTURAS): la ficha y la advertencia, para el médico de base y el jefe.
// El paciente ya puesto en «Mi servicio» y en «Solicitar urgencia» lo hace Quirófano (1510).
for (const [equipo, viewport] of [
  ["computadora", { width: 1280, height: 860 }],
  ["telefono", { width: 390, height: 844 }],
] as const) {
  test(`${equipo}: operado en evolución y grave, con el médico de base y con el jefe`, async ({
    browser,
  }) => {
    const j = await sembrarJefatura();
    const operado = await conProtocolo(j, "Paciente Prueba Operado", { vpa: false });
    operar(operado);
    const grave = await conProtocolo(j, "Paciente Prueba Grave", { vpa: false });
    psql(`update public.estancias set grave = true, grave_motivo = 'Choque'
           where id = '${grave.estanciaId}'`);
    for (const rol of ["base", "jefe"] as const) {
      const foto = (page: Page, que: string) =>
        capturar(page, `sin-protocolo-${equipo}-${rol}-${que}`);
      const ctx = await contexto(browser, viewport);
      let page: Page;
      if (rol === "base") page = await entrarPersona(ctx, j, j.medicos[0]);
      else {
        page = await ctx.newPage();
        await entrarJefe(page, j);
      }

      // Operado: desde «Acciones», la advertencia con lo que falta.
      let f = await ficha(page, operado);
      await abrirBloque(f, "acciones");
      const accion = f.getByText("Programar sin protocolo quirúrgico");
      await accion.scrollIntoViewIfNeeded();
      // El médico de base no da día ni sala: se le dice quién.
      await expect(f.getByText("la jefatura le da día y sala")).toHaveCount(rol === "base" ? 1 : 0);
      await foto(page, "1-ficha-operado");
      await accion.click();
      await expect(page.getByText("No tiene protocolo quirúrgico completo")).toBeVisible({
        timeout: 20_000,
      });
      // Su valoración se cerró sola al operarse: se dice.
      await expect(page.getByRole("region", { name: "Le falta" })).toContainText(
        "Valoración para esta cirugía",
      );
      await foto(page, "2-advertencia");
      await page.getByRole("button", { name: "Continuar" }).click();
      if (rol === "base")
        await expect(page.getByText("Quedó en «Por programar»")).toBeVisible({ timeout: 20_000 });
      else await expect(page).toHaveURL(/\/quirofano/, { timeout: 20_000 });
      await foto(page, "3-al-continuar");

      // La ficha dice quién y cuándo, sigue «En evolución», y se deshace.
      f = await ficha(page, operado);
      const marca = f.locator("[data-marca-programar-directo]");
      await expect(marca).toContainText("Programar sin protocolo");
      await expect(marca).toContainText("Le faltaba: valoración para esta cirugía");
      await expect(marca.getByRole("link", { name: "Darle día y sala" })).toHaveCount(
        rol === "jefe" ? 1 : 0,
      );
      expect(psql(`select estado from public.estancias where id = '${operado.estanciaId}'`)).toBe(
        "en_evolucion",
      );
      await marca.scrollIntoViewIfNeeded();
      await foto(page, "4-ficha-despues");

      // Se pone grave después: solo su urgencia; al dejar de estarlo, vuelve lo otro.
      const ponerGrave = (si: boolean) =>
        psql(`update public.estancias set grave = ${si}, grave_motivo = ${si ? "'Choque'" : "null"}
               where id = '${operado.estanciaId}'`);
      const dia = () => marca.getByRole("link", { name: "Darle día y sala" });
      ponerGrave(true);
      f = await ficha(page, operado);
      await expect(f.locator('[data-programar-sin-protocolo="urgencia"]')).toHaveCount(1);
      await expect(dia()).toHaveCount(0);
      ponerGrave(false);
      f = await ficha(page, operado);
      await expect(marca).toBeVisible();
      await expect(dia()).toHaveCount(rol === "jefe" ? 1 : 0);
      await expect(f.locator('[data-programar-sin-protocolo="urgencia"]')).toHaveCount(0);
      await marca.getByRole("button", { name: "Deshacer" }).click();
      await expect(marca).toHaveCount(0, { timeout: 20_000 });

      // Grave: sin advertencia, directo a «Solicitar urgencia» con el paciente puesto.
      f = await ficha(page, grave);
      const urgencia = f.locator('[data-programar-sin-protocolo="urgencia"]');
      await urgencia.scrollIntoViewIfNeeded();
      await foto(page, "5-ficha-grave");
      await urgencia.click();
      await expect(page.locator("[data-formulario-urgencia]")).toContainText(grave.nombre, {
        timeout: 20_000,
      });
      await foto(page, "6-solicitar-urgencia");
      await ctx.close();
    }
  });
}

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
