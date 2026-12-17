import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import { abrirSeccion } from "./apoyo/secciones";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Entregas 5, 6 y 7 de docs/propuestas/flujo-valoraciones-preoperatorias.md (decisión del 3 dic):
 *  1. «No es candidato a cirugía»: el residente lo captura y el jefe decide desde «Solo tú lo
 *     resuelves»: «Se va sin operarse», «Pedir otra opinión» y «Se opera aceptando el riesgo».
 *  2. La pelota a la vista: en la ficha («Lo tiene Medicina interna») y en «Les falta algo» de
 *     Resumen de piso, agrupado por quién la tiene.
 *  3. Urgencia sin valoración: operado con la VPO abierta, la VPO se cierra sola.
 *  4. Aviso de los 30 días: la valoración no caduca; «Pedir revaloración» a un toque, con Deshacer.
 * Datos ficticios. Con CAPTURAS_V3=1 además guarda capturas (390 y 1280) en
 * docs/capturas/v3-valoraciones-cierre/.
 */
test.skip(!haySupabase, "Requiere el Supabase local");
test.describe.configure({ mode: "serial" });
test.setTimeout(300_000);
const CAPTURAS = Boolean(process.env.CAPTURAS_V3);
const DIR = resolve("docs/capturas/v3-valoraciones-cierre");
if (CAPTURAS) mkdirSync(DIR, { recursive: true });

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const boton = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const continuar = (page: Page) => page.locator("#f-ok").filter({ visible: true }).first();

function uuid(v: string) {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
}

const abierto = (estanciaId: string, tipo: string) =>
  psql(`select id from public.pendientes where estancia_id = '${uuid(estanciaId)}'
         and tipo = '${tipo}' and estado = 'abierto' order by creado_en limit 1`);

interface Escenario {
  j: Jefatura;
  rpc: (nombre: string, args: Record<string, unknown>) => Promise<unknown>;
  ingresar: (nombre: string) => Promise<string>;
}

async function escenario(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const rpc = async (nombre: string, args: Record<string, unknown>) => {
    const { data, error } = await d.schema("app").rpc(nombre as never, args as never);
    if (error) throw new Error(`${nombre}: ${error.message}`);
    return data as unknown;
  };
  const ingresar = async (nombre: string) => {
    const r = (await rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: crypto.randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
      p_agregado: "1M1950OR",
      p_diagnostico_cie10: "S72.0",
      p_diagnostico_texto: "Fractura de cuello femoral derecho",
      p_lado: "derecho",
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_requiere_protocolo: true,
    })) as { estancia_id: string };
    return r.estancia_id;
  };
  return { j, rpc, ingresar };
}

async function contexto(
  browser: import("@playwright/test").Browser,
  ancho: number,
): Promise<BrowserContext> {
  return browser.newContext({
    viewport: { width: ancho, height: ancho === 390 ? 844 : 860 },
    deviceScaleFactor: ancho === 390 ? 2 : 1,
    colorScheme: "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
}

async function entrarResidente(page: Page, e: Escenario) {
  await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  await page.waitForLoadState("networkidle");
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await esperarHidratacion(page.getByRole("button", { name: "Entrar" }));
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  await page.waitForLoadState("load");
}

async function fichaDe(page: Page, estanciaId: string) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
}

for (const ancho of [390, 1280] as const) {
  // Sin capturas basta un ancho: el de teléfono.
  if (!CAPTURAS && ancho !== 390) continue;
  const foto = async (page: Page, n: string) => {
    if (!CAPTURAS) return;
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${DIR}/${ancho}-${n}.png` });
  };

  test(`«No es candidato»: el residente lo captura y el jefe decide (${ancho})`, async ({
    browser,
  }) => {
    const e = await escenario();
    const s = e.j.servicioId.slice(0, 4);
    const [va, opinion, riesgo] = await Promise.all([
      e.ingresar(`Paciente Prueba Se Va ${s}`),
      e.ingresar(`Paciente Prueba Opinion ${s}`),
      e.ingresar(`Paciente Prueba Riesgo ${s}`),
    ]);
    const madres = [va, opinion, riesgo].map((x) => abierto(x, "vpo"));
    for (const m of madres) await e.rpc("fn_pendiente_solicitar", { p_pendiente: m });
    // Dos por fuera (otro residente, en su celular); uno en la pantalla.
    for (const m of madres.slice(1))
      await e.rpc("fn_valoracion_no_apta", {
        p_pendiente: m,
        p_motivo: "Cardiopatía isquémica descompensada",
        p_siguiente: "no_candidato",
      });

    const ctx = await contexto(browser, ancho);
    const page = await ctx.newPage();
    await entrarResidente(page, e);
    await fichaDe(page, va);
    const fila = page.locator(`[id="pendiente-${uuid(madres[0]!)}"]`).filter({ visible: true });
    await expect(fila.first()).toBeVisible({ timeout: 20_000 });
    await fila.first().click();
    await page.getByRole("dialog").getByRole("button", { name: "No apto", exact: true }).click();
    await expect(pregunta(page)).toHaveText("¿Por qué no es apto?", { timeout: 20_000 });
    await boton(page, /^Cardiopatía por estudiar/).click();
    // Decisión (a): un dato opcional que lo complete.
    await expect(pregunta(page)).toHaveText("¿Algún dato que lo complete?");
    await page.getByRole("dialog").getByLabel("Dato").fill("FEVI 25 %");
    await continuar(page).click();
    await expect(pregunta(page)).toHaveText("¿Qué sigue?");
    await boton(page, /^No es candidato a cirugía/).click();
    await expect(page.locator("[data-esto-va-a-pasar]")).toContainText(
      "No es candidato a cirugía · decisión de jefatura",
    );
    await foto(page, "01-no-es-candidato");
    await page.locator("#f-confirm").click();
    await expect(page.locator("[data-barra-sigue]")).toContainText(
      "No es candidato · a la jefatura",
      { timeout: 20_000 },
    );
    expect(
      psql(`select motivo from public.valoracion_vueltas where madre_id = '${uuid(madres[0]!)}'
             and anulada_en is null`),
    ).toBe("Cardiopatía por estudiar, FEVI 25 %");
    // La pelota es de la jefatura: en la ficha y en «Les falta algo».
    await fichaDe(page, va);
    await expect(page.locator("[data-pelota-ficha='jefatura']").first()).toContainText(
      "Decide la jefatura",
      { timeout: 20_000 },
    );
    await page.goto("/hoy");
    // Tablero (16 dic): la pestaña «Les falta» de Quirófano; su línea de resumen ya lo dice y,
    // abajo, el renglón va en su grupo.
    await abrirSeccion(page, "les-falta");
    await expect(page.locator('[data-seccion="les-falta"] [data-linea]')).toContainText(
      "3 esperan decisión de jefatura",
      { timeout: 20_000 },
    );
    const falta = page.locator('[data-seccion="les-falta"]');
    await expect(falta.locator(`[data-le-falta="${va}"] [data-pelota='jefatura']`)).toHaveText(
      "Decisión de jefatura",
      { timeout: 20_000 },
    );
    await foto(page, "02-les-falta-algo-por-pelota");
    await ctx.close();

    // ── El jefe: «Pide tu decisión» · un renglón por decisión de cirugía ──────────
    const cj = await contexto(browser, ancho);
    const pj = await cj.newPage();
    await entrarJefe(pj, e.j);
    const decisiones = pj.locator("[data-pide-decision] [data-decision='valoracion']");
    await expect(decisiones).toHaveCount(3, { timeout: 20_000 });
    await esperarHidratacion(decisiones.first().locator("[data-decision-jefe]"));
    await foto(pj, "03-pide-tu-decision");
    await expect(pj.locator("[data-decision-jefe]")).toHaveCount(3);
    await expect(pj.locator("[data-cifra='valoraciones-detenidas']")).toContainText("3");

    // 1. «Se va sin operarse» (desde su renglón).
    await pj.locator(`[data-decision-jefe][href*="${madres[0]}"]`).first().click();
    await expect(pregunta(pj)).toHaveText("¿Qué se decide con este paciente?", {
      timeout: 20_000,
    });
    await foto(pj, "04-que-se-decide");
    await boton(pj, /^Se va sin operarse/).click();
    await continuar(pj).click();
    await expect(pj.locator("[data-esto-va-a-pasar]")).toContainText("Se cierra el protocolo");
    await pj.locator("#f-confirm").click();
    await expect(pj.locator("[data-barra-sigue]")).toContainText("Se va sin operarse", {
      timeout: 20_000,
    });
    expect(
      psql(`select decision from public.valoracion_decisiones where madre_id = '${madres[0]}'
             and anulada_en is null`),
    ).toBe("se_va_sin_operarse");

    // 2. «Pedir otra opinión» → Cardiología: la VPO sigue viva con su dueño nuevo.
    await pj.goto(`/censo/${opinion}/valoracion?pendiente=${madres[1]}&modo=decidir`);
    await expect(pregunta(pj)).toHaveText("¿Qué se decide con este paciente?", {
      timeout: 20_000,
    });
    await boton(pj, /^Pedir otra opinión/).click();
    await expect(pregunta(pj)).toHaveText("¿Quién da la otra opinión?");
    await boton(pj, /^Cardiología/).click();
    await pj.locator("#f-confirm").click();
    await expect(pj.locator("[data-barra-sigue]")).toContainText("Otra opinión · Cardiología", {
      timeout: 20_000,
    });
    expect(psql(`select estado from public.pendientes where id = '${madres[1]}'`)).toBe("abierto");

    // 3. «Se opera aceptando el riesgo»: la nota es obligatoria; entra como urgencia.
    await pj.goto(`/censo/${riesgo}/valoracion?pendiente=${madres[2]}&modo=decidir`);
    await expect(pregunta(pj)).toHaveText("¿Qué se decide con este paciente?", {
      timeout: 20_000,
    });
    await boton(pj, /^Se opera aceptando el riesgo/).click();
    await expect(pregunta(pj)).toHaveText("¿Por qué se opera aceptando el riesgo?");
    await expect(continuar(pj)).toBeDisabled();
    await pj
      .getByRole("dialog")
      .getByLabel("Por qué")
      .fill("Fractura inestable; la familia acepta");
    await continuar(pj).click();
    await expect(pj.locator("[data-esto-va-a-pasar]")).toContainText("Entra como urgencia");
    await foto(pj, "05-se-opera-con-riesgo");
    await pj.locator("#f-confirm").click();
    await expect(pj.locator("[data-barra-sigue]")).toContainText("Se opera aceptando el riesgo", {
      timeout: 20_000,
    });
    await fichaDe(pj, riesgo);
    await expect(pj.locator("[data-urgencia-ficha]").first()).toContainText(
      "Urgencia · se opera aceptando el riesgo: Fractura inestable; la familia acepta",
      { timeout: 20_000 },
    );
    await foto(pj, "06-ficha-urgencia");
    expect(psql(`select estado from public.pendientes where id = '${madres[2]}'`)).toBe(
      "cancelado",
    );
    await cj.close();
  });

  test(`pelota en la ficha, urgencia sin valoración y aviso de 30 días (${ancho})`, async ({
    browser,
  }) => {
    const e = await escenario();
    const s = e.j.servicioId.slice(0, 4);
    const [espera, operado, antigua] = await Promise.all([
      e.ingresar(`Paciente Prueba Espera ${s}`),
      e.ingresar(`Paciente Prueba Operado ${s}`),
      e.ingresar(`Paciente Prueba Antigua ${s}`),
    ]);
    // La VPO se pidió: la pelota es de Medicina interna.
    const vpoEspera = abierto(espera, "vpo");
    await e.rpc("fn_pendiente_solicitar", { p_pendiente: vpoEspera });
    // Operado de urgencia con la VPO abierta (como lo dejaría Quirófano): se cierra sola.
    const vpoOperado = abierto(operado, "vpo");
    psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
            diagnostico_cie10, procedimiento_realizado_texto, cerrada_en, cerrada_por, entrada_quirofano,
            salida_quirofano, sangrado_ml)
          select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'realizada', 'S72.0',
                 'Hemiartroplastia de cadera', now() - interval '1 hour',
                 (select id from public.personal where servicio_id = e.servicio_id and tipo = 'medico_base'
                   order by nombre_completo limit 1),
                 now() - interval '3 hours', now() - interval '1 hour', 150
            from public.estancias e where e.id = '${uuid(operado)}'`);
    // Valoración apta de hace 34 días.
    await e.rpc("fn_capturar_valoracion", {
      p_estancia: antigua,
      p_tipo: "vpo",
      p_resultado: "apto",
      p_fecha: psql(
        `select (app.fecha_local(now(), app.zona_horaria_servicio('${uuid(e.j.servicioId)}')) - 34)::text`,
      ),
    });

    const ctx = await contexto(browser, ancho);
    const page = await ctx.newPage();
    await entrarResidente(page, e);

    await fichaDe(page, espera);
    // La cabecera dice la pelota más urgente (falta pedir el resto del protocolo: «Nos toca»);
    // el renglón de la VPO dice quién la tiene.
    await expect(page.locator("[data-pelota-ficha='residente']").first()).toContainText(
      "Nos toca",
      { timeout: 20_000 },
    );
    await expect(
      page
        .locator(`[id="pendiente-${uuid(vpoEspera)}"]`)
        .filter({ visible: true })
        .first(),
    ).toContainText("Lo tiene Medicina interna");
    await foto(page, "07-ficha-pelota");

    expect(
      psql(
        `select estado || ' · ' || cierre_nota from public.pendientes where id = '${vpoOperado}'`,
      ),
    ).toMatch(/^cancelado · Se operó de urgencia sin valoración/);

    await fichaDe(page, antigua);
    const aviso = page.locator("[data-valoracion-antigua-ficha='vpo']").first();
    await expect(aviso).toContainText("VPO de hace 34 días", { timeout: 20_000 });
    await foto(page, "08-aviso-30-dias");
    // No bloquea: la VPO sigue apta. Un toque pide la revaloración; «Deshacer» la quita.
    await esperarHidratacion(aviso.getByRole("button", { name: "Pedir revaloración" }));
    await aviso.getByRole("button", { name: "Pedir revaloración" }).click();
    await expect(page.getByText("Revaloración preoperatoria pedida").first()).toBeVisible({
      timeout: 20_000,
    });
    await expect.poll(() => abierto(antigua, "vpo")).toMatch(/^[0-9a-f-]{36}$/);
    await page.getByRole("button", { name: "Deshacer" }).first().click();
    await expect.poll(() => abierto(antigua, "vpo"), { timeout: 20_000 }).toBe("");
    await ctx.close();
  });
}
