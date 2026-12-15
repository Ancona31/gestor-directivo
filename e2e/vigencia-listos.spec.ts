import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { abrirSeccion } from "./apoyo/secciones";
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
import {
  materialSiLoPide,
  entrarComoResidente,
  estanciaDe,
  irAlCensoTrasIngresar,
  nssFicticio,
  sembrarCensoIngreso,
  type ServicioCenso,
} from "./apoyo/censo";
import { pacienteEn } from "./apoyo/salidas";
import { esperarHidratacion } from "./apoyo/reposo";
import { fotoDeHoja, usarRecorte } from "./apoyo/recorte";

/**
 * Vigencia de los laboratorios prequirúrgicos (30 días desde la toma), "Listos para programar" y
 * «Les falta algo» en Resumen de piso, y la foto de la hoja que nunca sustituye la
 * captura (docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md, respuestas de
 * Ángel; agregados del dueño). Contra el Supabase local, con datos ficticios. Las tomas viejas se
 * fabrican con días relativos a hoy (no depende de la hora). Capturas en
 * docs/capturas/f1-vigencia-listos/ solo con CAPTURAS_VIGENCIA=1.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.CAPTURAS_VIGENCIA === "1";
const RAIZ = resolve("docs/capturas/f1-vigencia-listos");
const UUID = /^[0-9a-f-]{36}$/;
const DX = "S52.5 - Fractura de radio distal izquierdo";

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

/**
 * 07:00 de Mérida de hace `dias` días, en ISO. Nunca en el futuro: de 00:00 a 07:00 de Mérida las
 * 07:00 de hoy aún no llegan y la base rechaza una toma futura; ahí se usa el instante actual, que
 * cae en el mismo día de calendario (la vigencia cuenta días, no horas).
 */
function diaMerida(dias: number) {
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Merida" });
  const [a, m, d] = hoy.split("-").map(Number);
  const sieteAm = Date.UTC(a, m - 1, d - dias, 13, 0);
  return new Date(Math.min(sieteAm, Date.now() - 1000)).toISOString();
}

interface Escenario {
  j: Jefatura;
  s: ServicioCenso;
  /** Labs de hoy: listo para programar. */
  listo: { estanciaId: string; nombre: string };
  /** Labs de hace 28 días: listo, vence en 2 días. */
  porVencer: { estanciaId: string; nombre: string };
  /** Labs de hace 32 días: vencidos (aún sin sincronizar). */
  vencido: { estanciaId: string; nombre: string };
  /** «Algo lo detiene · Otro»: valoración por otro servicio, hace 4 días (sale de Listos). */
  leFalta: { estanciaId: string; nombre: string; programarId: string };
}

/**
 * Protocolo completo con la toma del día indicado (mayor de 45: VPO y VPA aptas; ECG, Rx de la
 * lesión y tele hechos). Con esto nace "Programar cirugía".
 */
async function protocoloCon(s: ServicioCenso, estanciaId: string, tomado: string) {
  const c = await dispositivoDe(s.servicioId, s.residente);
  const llamar = async (n: string, a: Record<string, unknown>) => {
    const { error } = await c.schema("app").rpc(n as never, a as never);
    if (error) throw new Error(`${n}: ${error.message}`);
  };
  await llamar("fn_capturar_bateria", {
    p_estancia: estanciaId,
    p_tomado_en: tomado,
    p_clave_idempotencia: crypto.randomUUID(),
    p_fijos: { hb: 13.1, tp_seg: 12, plaquetas: 240000 },
  });
  for (const tipo of ["vpo", "vpa"])
    await llamar("fn_capturar_valoracion", {
      p_estancia: estanciaId,
      p_tipo: tipo,
      p_resultado: "apto",
    });
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    const ids = psql(`select string_agg(id::text, ',') from public.pendientes
                       where estancia_id = '${estanciaId}' and estado = 'abierto'
                         and tipo in ('labs_tomados', 'ecg', 'rx_lesion', 'rx_torax')`);
    for (const id of ids.split(",").filter(Boolean))
      await llamar("fn_decidir_pendiente", { p_pendiente: id, p_decision: "hecho" });
  }
  return llamar;
}

function programarDe(estanciaId: string) {
  if (!UUID.test(estanciaId)) throw new Error("id inválido");
  return psql(`select id from public.pendientes where estancia_id = '${estanciaId}'
                and tipo = 'programar_cirugia' and estado = 'abierto'`);
}

/** Mueve la toma (y su batería) `dias` días atrás, como el dueño de la base. */
function envejecerLabs(estanciaId: string, dias: number) {
  if (!UUID.test(estanciaId)) throw new Error("id inválido");
  psql(`begin;
        alter table public.laboratorios disable trigger user;
        alter table public.baterias_laboratorio disable trigger user;
        update public.laboratorios set tomado_en = tomado_en - interval '${dias} days' where estancia_id = '${estanciaId}';
        update public.baterias_laboratorio set tomado_en = tomado_en - interval '${dias} days' where estancia_id = '${estanciaId}';
        alter table public.laboratorios enable trigger user;
        alter table public.baterias_laboratorio enable trigger user;
        commit;`);
}

/** Pendientes de la estancia nacidos hace `dias` días (antigüedad), como el dueño de la base. */
function envejecerPendientes(estanciaId: string, dias: number, filtro = "true") {
  if (!UUID.test(estanciaId)) throw new Error("id inválido");
  psql(`begin;
        alter table public.pendientes disable trigger user;
        update public.pendientes
           set creado_en = creado_en - interval '${dias} days', nacio_en = nacio_en - interval '${dias} days',
               proceso_desde = proceso_desde - interval '${dias} days', actualizado_en = actualizado_en - interval '${dias} days'
         where estancia_id = '${estanciaId}' and ${filtro};
        alter table public.pendientes enable trigger user;
        alter table public.programar_eventos disable trigger user;
        update public.programar_eventos set creado_en = creado_en - interval '${dias} days'
         where estancia_id = '${estanciaId}';
        alter table public.programar_eventos enable trigger user;
        alter table public.programar_detenciones disable trigger user;
        update public.programar_detenciones set creado_en = creado_en - interval '${dias} days'
         where estancia_id = '${estanciaId}';
        alter table public.programar_detenciones enable trigger user;
        commit;`);
}

async function escenario(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const s = {
    servicioId: j.servicioId,
    unidadId: "",
    residente: j.residente,
    medicos: [],
    sufijo: "",
  } as unknown as ServicioCenso;
  const crear = async (nombre: string, cama: string, hace: number) => {
    const { estanciaId } = await pacienteEn(s, { nombre, cama, protocolo: true });
    const llamar = await protocoloCon(s, estanciaId, diaMerida(hace));
    return { estanciaId, nombre, llamar };
  };
  const listo = await crear("Paciente Prueba Listo", "AA-1", 0);
  const porVencer = await crear("Paciente Prueba Por Vencer", "AA-2", 28);
  const vencido = await crear("Paciente Prueba Vencido", "AA-3", 29);
  envejecerLabs(vencido.estanciaId, 3); // hace 32 días: vencidos (nadie lo ha tocado)
  const cond = await crear("Paciente Prueba Detenido", "AA-4", 1);
  const programarId = programarDe(cond.estanciaId);
  await cond.llamar("fn_detener_programar", {
    p_pendiente: programarId,
    p_motivo: "otro",
    p_texto: "Valoración por otro servicio",
  });
  envejecerPendientes(cond.estanciaId, 4);
  return {
    j,
    s,
    listo,
    porVencer,
    vencido,
    leFalta: { estanciaId: cond.estanciaId, nombre: cond.nombre, programarId },
  };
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

async function ficha(page: Page, ruta: string, nombre: string) {
  await page.goto(ruta);
  await page.waitForLoadState("load");
  const f = page
    .getByRole("complementary", { name: nombre })
    .or(page.getByRole("region", { name: nombre, exact: true }));
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

async function estudios(f: Locator) {
  const r = f.getByRole("radio", { name: /^Estudios y laboratorios/ });
  await esperarHidratacion(r);
  await r.evaluate((x: HTMLInputElement) => x.click());
  await expect(r).toBeChecked();
  await expect(f.locator("[data-baterias]")).toBeVisible();
}

test.describe("escritorio", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("vigencia en la ficha: por vencer, vencidos (en la lectura) y el pendiente que renace", async ({
    page,
  }) => {
    const e = await escenario();
    await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.j.residente)}`);
    await expect(page).toHaveURL(/\/(hoy|proteger)$/, { timeout: 20_000 });
    await page.waitForLoadState("load");

    // Por vencer: "Vence en 2 días" en el tono de atención; la toma lo dice junto a su fecha.
    let f = await ficha(page, `/censo?paciente=${e.porVencer.estanciaId}`, e.porVencer.nombre);
    await estudios(f);
    const hb = f.locator('[data-vigencia-lab="hb"]').filter({ visible: true });
    await expect(hb).toHaveText("Vence en 2 días");
    await expect(hb).toHaveAttribute("data-atencion", "");
    await expect(f.locator("[data-vigencia-toma]").first()).toHaveText("vence en 2 días");

    // Vencidos: se ven así EN LA LECTURA, sin que ninguna sincronización haya corrido.
    expect(
      psql(`select count(*) from public.pendientes where estancia_id = '${e.vencido.estanciaId}'
              and tipo = 'labs_prequirurgicos' and estado = 'abierto'`),
    ).toBe("0");
    f = await ficha(page, `/censo?paciente=${e.vencido.estanciaId}`, e.vencido.nombre);
    // Resumen: el renglón de laboratorios del protocolo ya no cuenta como cumplido.
    const renglon = f.locator('[data-renglon-hecho="labs_prequirurgicos"][data-vencido]');
    await expect(renglon).toBeVisible();
    await expect(f.getByText("Los laboratorios vencieron · tomarlos de nuevo")).toBeVisible();
    await captura(page, "03-ficha-vencidos-protocolo-1440-claro");
    await estudios(f);
    await expect(f.locator('[data-vigencia-lab="tp"]').filter({ visible: true })).toHaveText(
      "Vencidos",
    );
    await expect(f.locator("[data-vigencia-toma]").first()).toHaveText("vencidos");

    // La tarea programada (00:02 y cada hora) renace "Pedir laboratorios" y lo deja en «le falta».
    psql(`select app.recalcular_estado('${e.vencido.estanciaId}')`);
    expect(
      psql(`select descripcion || '|' || (nacio_de is null) from public.pendientes
             where estancia_id = '${e.vencido.estanciaId}' and tipo = 'labs_prequirurgicos' and estado = 'abierto'`),
    ).toBe("Los anteriores vencieron|true");
    f = await ficha(page, `/censo?paciente=${e.vencido.estanciaId}`, e.vencido.nombre);
    await expect(
      f.getByRole("button", {
        // Primer tiempo (0401): se pide imprimiendo su solicitud.
        name: "Imprimir solicitud: Pedir laboratorios prequirúrgicos · los anteriores vencieron",
      }),
    ).toBeVisible();
    // Vigente: "Vence en 30 días" sin tono de atención.
    f = await ficha(page, `/censo?paciente=${e.listo.estanciaId}`, e.listo.nombre);
    await estudios(f);
    const vig = f.locator('[data-vigencia-lab="hb"]').filter({ visible: true });
    await expect(vig).toHaveText("Vence en 30 días");
    await expect(vig).not.toHaveAttribute("data-atencion", "");
  });

  test("Resumen de piso: listos, les falta algo y la ficha en ese pendiente; el plazo en Configuración", async ({
    page,
  }) => {
    const e = await escenario();
    await entrarJefe(page, e.j);
    // El tablero ya no enlista la programación (2 dic, puntos 28–31): da la cifra con la MISMA
    // definición de «listo» que Resumen de piso, y la lista vive allá.
    const cifra = page.locator("[data-bloque='piso'] [data-cifra='por-programar']");
    await expect(cifra).toContainText("2 de 4", { timeout: 30_000 });
    await expect(cifra).toContainText("2 les falta algo");
    await page.goto("/hoy");
    // Secciones plegadas (S1): plegada, «Listos» ya dice cuántos en su cuenta; se abre de un toque.
    await expect(page.locator('[data-seccion="listos"] [data-cuenta]')).toHaveText("2");
    await abrirSeccion(page, "listos");
    const listos = page.getByRole("region", { name: "Listos para programar" });
    await expect(listos.locator("[data-listo]")).toHaveCount(2);
    await expect(listos).toContainText(e.listo.nombre);
    await expect(listos).toContainText(e.porVencer.nombre);
    await expect(listos).toContainText(DX);
    // Sin pregunta: cada renglón dice por qué está listo y avisa antes de que venzan los labs.
    const pv = listos.locator(`[data-listo="${e.porVencer.estanciaId}"]`);
    await expect(pv.locator("[data-evidencia]")).toContainText("VPO apto");
    await expect(pv.locator("[data-aviso-labs]")).toHaveText("Labs vencen en 2 días");
    await expect(
      listos.locator(`[data-listo="${e.listo.estanciaId}"] [data-aviso-labs]`),
    ).toHaveCount(0);
    // Los que no están listos NO van en listos: el vencido (en la lectura) y el detenido.
    await expect(listos).not.toContainText(e.vencido.nombre);
    // Empieza plegada en un renglón con su cuenta y su línea; se despliega al tocar el título.
    const plegada = page.locator('[data-seccion="les-falta"]');
    await expect(plegada).toHaveAttribute("data-abierta", "no");
    await expect(plegada.locator("[data-cuenta]")).toHaveText("2");
    await expect(plegada.locator("[data-linea]")).toContainText("1 pasa del límite");
    await abrirSeccion(page, "les-falta");
    const cond = page.getByRole("region", { name: "Les falta algo" });
    const c1 = cond.locator(`[data-le-falta="${e.leFalta.estanciaId}"]`);
    // Entrega 6: el renglón dice quién tiene la pelota y, debajo, qué es.
    await expect(c1.locator("[data-pelota]")).toHaveText("Falta que pidamos");
    await expect(c1).toContainText(`${e.leFalta.nombre} · Valoración por otro servicio`);
    await expect(c1.locator("[data-alerta]")).toHaveText("hace 4 días");
    await expect(cond).toContainText("Laboratorios vencidos: Hb, TP, plaquetas (más de 30 días)");
    // Del que más lleva al más reciente.
    await expect(cond.locator("[data-le-falta]").first()).toContainText(e.leFalta.nombre);
    // Pendientes más antiguos: «Programar» en «le falta» no se pinta como alerta; lo que falta sí.
    await abrirSeccion(page, "pendientes");
    await expect(page.locator("[data-renglon-antiguos] [data-conteo-alerta]")).toHaveText(
      "1 con más de 72 h",
    );
    await page.goto("/hoy/pendientes");
    const prog = page.locator(`[data-pendiente-antiguo="${e.leFalta.programarId}"]`);
    await expect(prog).toBeVisible();
    await expect(prog.locator("[data-alerta]")).toHaveCount(0);
    await captura(page, "01-pendientes-1440-claro");

    // Cada renglón abre la ficha en ese pendiente.
    await page.goto("/hoy");
    // Lo que abrió se recuerda en el aparato: «Les falta algo» sigue abierta.
    await expect(page.locator('[data-seccion="les-falta"]')).toHaveAttribute("data-abierta", "si");
    const cond2 = page.getByRole("region", { name: "Les falta algo" });
    await esperarHidratacion(cond2.locator("[data-le-falta]").first().getByRole("link"));
    await cond2.locator(`[data-le-falta="${e.leFalta.estanciaId}"]`).getByRole("link").click();
    await expect(page).toHaveURL(
      new RegExp(`/censo\\?paciente=${e.leFalta.estanciaId}&pendiente=${e.leFalta.programarId}`),
    );
    const f = page
      .getByRole("complementary", { name: e.leFalta.nombre })
      .or(page.getByRole("region", { name: e.leFalta.nombre, exact: true }));
    await expect(f).toBeVisible({ timeout: 20_000 });
    await expect(f.getByRole("link", { name: /^Abrir: Programar cirugía/ })).toBeFocused({
      timeout: 10_000,
    });

    // Configuración › Servicio: el jefe alarga la vigencia; el vencido (32 días) vuelve a listo.
    await page.goto("/jefatura/servicio");
    const de45 = page.getByRole("button", { name: /^45 días/ });
    await esperarHidratacion(de45);
    await expect(async () => {
      await de45.click();
      await expect(page.getByText("Laboratorios vigentes 45 días.")).toBeVisible({
        timeout: 2_000,
      });
    }).toPass({ timeout: 20_000 });
    expect(psql(`select app.config_censo('${e.j.servicioId}') ->> 'vigencia_labs_dias'`)).toBe(
      "45",
    );
    await page.goto("/hoy");
    await page.waitForLoadState("load");
    await expect(page.getByRole("region", { name: "Listos para programar" })).toContainText(
      e.vencido.nombre,
      { timeout: 30_000 },
    );
  });
});

test.describe("teléfono del residente", () => {
  test("Resumen de piso: listos y les falta algo a la vista; cada renglón abre la ficha", async ({
    browser,
  }) => {
    const ctx = await contexto(browser, 390, false);
    const page = await ctx.newPage();
    const e = await escenario();
    await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.j.residente)}`);
    await expect(page).toHaveURL(/\/hoy$/);
    // En el teléfono «Les falta algo» va bajo «Listos para programar»; ambas se abren de un toque.
    await abrirSeccion(page, "listos", "les-falta");
    const cond = page.getByRole("region", { name: "Les falta algo" });
    await expect(cond.locator("[data-le-falta]")).toHaveCount(2, { timeout: 30_000 });
    const listos = page.getByRole("region", { name: "Listos para programar" });
    await expect(listos.locator("[data-listo]")).toHaveCount(2);
    const r = listos.locator("[data-listo]").first();
    const id = await r.getAttribute("data-listo");
    await r.getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`paciente=${id}`));
    await ctx.close();
  });
});

// ── La foto de la hoja nunca sustituye la captura ─────────────────────────────────
test.describe("ingreso con foto de la hoja", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const embudo = (page: Page) => page.getByRole("dialog").first();
  const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
  const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
  const opcion = (page: Page, n: string | RegExp) =>
    actual(page).getByRole("button", { name: n }).first();

  test("sin valores no hay foto; con valores se liga a la batería sin sumar toques", async ({
    page,
  }) => {
    const s = await sembrarCensoIngreso();
    await entrarComoResidente(page, s);
    const nss = nssFicticio();
    await page.goto("/censo/ingresar?via=urgencias");
    await page.waitForLoadState("load");
    await esperarHidratacion(opcion(page, /Tomar foto de la cartilla/));
    await embudo(page).getByLabel("NSS").fill(nss);
    await opcion(page, "Continuar").click();
    await embudo(page).getByLabel("Agregado").fill("1M1990OR");
    await opcion(page, "Continuar").click();
    await page.getByLabel("Nombre completo").fill("Paciente Prueba Hoja");
    await opcion(page, "Continuar").click();
    await opcion(page, /Fractura de la epífisis inferior del radio/).click();
    await embudo(page)
      .getByLabel("Complemento diagnóstico")
      .fill("Fractura de radio distal izquierdo");
    await opcion(page, "Continuar").click();
    await opcion(page, /^Espera cama en urgencias/).click();
    await opcion(page, /^Acaba de llegar/).click();
    await opcion(page, /No, ninguna/).click();
    await opcion(page, /Sin alergias conocidas/).click();
    await opcion(page, /No toma/).click();
    await opcion(page, /^Sí, se va a operar/).click();
    await expect(pregunta(page)).toHaveText("¿Requiere material de osteosíntesis?");
    await opcion(page, /^No requiere material/).click();
    await expect(pregunta(page)).toHaveText("¿Ya tiene laboratorios?");

    // Camino medido (igual que sin foto): Hoy (1) · Hb ⏎ TP ⏎ (2) · Plaquetas y Siguiente (1).
    let toques = 0;
    await actual(page).getByRole("radio", { name: "Hoy", exact: true }).click();
    toques++;
    await expect(pregunta(page)).toHaveText("Resultados de laboratorio");
    // Sin ningún valor, la foto no se puede adjuntar (la hoja nunca sustituye la captura).
    const tomar = actual(page).getByRole("button", { name: "Tomar foto" });
    await expect(tomar).toBeDisabled();
    await expect(actual(page).locator('[data-foto-hoja="sin-valores"]')).toContainText(
      "escribe al menos un valor para adjuntar la hoja",
    );
    await expect(actual(page).locator('input[data-bateria-campo="hb"]')).toBeFocused();
    for (const v of ["12.4", "13.1"]) {
      await page.keyboard.type(v);
      await page.keyboard.press("Enter");
      toques++;
    }
    await page.keyboard.type("245");
    await captura(page, "05-ingreso-foto-opcional-390-claro");
    // La foto es opcional (no cuenta en el camino): con valores ya se puede.
    await expect(tomar).toBeEnabled();
    const elegir = page.waitForEvent("filechooser");
    await tomar.click();
    await (
      await elegir
    ).setFiles({ name: "hoja.jpg", mimeType: "image/jpeg", buffer: await fotoDeHoja(page) });
    await usarRecorte(page, { detectada: true });
    await expect(actual(page).getByText("Foto de la hoja lista")).toBeVisible();
    await opcion(page, "Siguiente").click();
    toques++;
    expect(toques, "toques de la captura (sin contar la foto opcional)").toBeLessThanOrEqual(4);
    await expect(pregunta(page)).toHaveText(/estudios/);
    await embudo(page)
      .getByRole("button", { name: /Ir al resumen/ })
      .click();
    await materialSiLoPide(page);
    await expect(embudo(page).locator("[data-resumen-hoja]")).toBeVisible();
    await opcion(page, "Ingresar al censo").click();
    await irAlCensoTrasIngresar(page);

    const est = (await estanciaDe(nss, s.unidadId))!.estancias![0];
    const fila = psql(`select b.id || '|' || a.titulo || '|' || a.tipo
                         from public.adjuntos a join public.baterias_laboratorio b on b.id = a.bateria_id
                        where a.estancia_id = '${est.id}'`);
    expect(fila).toMatch(/^[0-9a-f-]{36}\|Hoja de laboratorio\|documento$/);
    // Los valores (no la foto) cierran "Pedir laboratorios".
    expect(
      psql(`select count(*) from public.pendientes where estancia_id = '${est.id}'
              and tipo = 'labs_prequirurgicos' and estado = 'abierto'`),
    ).toBe("0");
  });

  test("adversaria: una hoja sin valores no se guarda, no cierra el pendiente ni completa nada", async () => {
    const s = await sembrarCensoIngreso();
    const { estanciaId } = await pacienteEn(s, {
      nombre: "Paciente Prueba Solo Hoja",
      cama: "B-1",
      protocolo: true,
    });
    const c = await dispositivoDe(s.servicioId, s.residente);
    // Una batería solo con un agregado (no requerido) y luego anulado: queda sin valores.
    const { data: b, error } = await c.schema("app").rpc("fn_capturar_bateria", {
      p_estancia: estanciaId,
      p_tomado_en: new Date().toISOString(),
      p_clave_idempotencia: crypto.randomUUID(),
      // 0710: la PCR con número ya tiene su renglón; un «otro» que no lo tiene.
      p_otros: [{ nombre: "Ferritina", valor: "3" }],
    } as never);
    expect(error).toBeNull();
    const bateriaId = (b as { bateria_id: string }).bateria_id;
    const lab = psql(
      `select id from public.laboratorios_personalizados where bateria_id = '${bateriaId}'`,
    );
    await c.schema("app").rpc("fn_anular_laboratorio_personalizado", {
      p_laboratorio: lab,
      p_motivo: "Prueba",
    } as never);
    const r = await c.schema("app").rpc("fn_reservar_hoja_laboratorio", {
      p_bateria: bateriaId,
      p_bytes: 1000,
    } as never);
    expect(r.error?.message).toContain("captura al menos un valor");
    // Ni batería sin valores, ni pendiente cerrado, ni protocolo completo.
    const vacia = await c.schema("app").rpc("fn_capturar_bateria", {
      p_estancia: estanciaId,
      p_tomado_en: new Date().toISOString(),
      p_clave_idempotencia: crypto.randomUUID(),
    } as never);
    expect(vacia.error?.message).toContain("Captura al menos un valor");
    expect(psql(`select count(*) from public.adjuntos where estancia_id = '${estanciaId}'`)).toBe(
      "0",
    );
    expect(
      psql(`select count(*) from public.pendientes where estancia_id = '${estanciaId}'
              and tipo = 'labs_prequirurgicos' and estado = 'abierto'`),
    ).toBe("1");
    expect(psql(`select estado from public.estancias where id = '${estanciaId}'`)).toBe(
      "recien_ingresado",
    );
  });
});

// ── Capturas (solo con CAPTURAS_VIGENCIA=1) ────────────────────────────────────────
async function contexto(navegador: Browser, ancho: number, oscuro: boolean) {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: oscuro ? "dark" : "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
}

function preferir(j: Jefatura, nombre: string, apariencia: "clara" | "oscura") {
  psql(`insert into public.preferencias_apariencia (unidad_id, servicio_id, personal_id, tema_claro, intensidad, apariencia)
        select unidad_id, servicio_id, id, 'actual', 100, '${apariencia}'
          from public.personal where servicio_id = '${j.servicioId}' and nombre_completo = '${nombre}'
        on conflict (personal_id) do update set apariencia = excluded.apariencia`);
}

test("capturas: tablero con la programación y ficha con labs vigentes, por vencer y vencidos", async ({
  browser,
}) => {
  test.skip(!CAPTURAS, "Solo con CAPTURAS_VIGENCIA=1");
  test.setTimeout(600_000);
  const e = await escenario();
  for (const oscuro of [false, true]) {
    preferir(e.j, e.j.jefe, oscuro ? "oscura" : "clara");
    for (const ancho of [1440, 390]) {
      const ctx = await contexto(browser, ancho, oscuro);
      const page = await ctx.newPage();
      await entrarJefe(page, e.j);
      const sufijo = `${ancho}-${oscuro ? "oscuro" : "claro"}`;
      await expect(
        page.getByRole("region", { name: "Programación" }).filter({ visible: true }),
      ).toBeVisible({ timeout: 30_000 });
      await captura(page, `01-tablero-${sufijo}`);
      const t = page.getByRole("region", { name: "Programación" }).filter({ visible: true });
      await t.scrollIntoViewIfNeeded();
      await captura(page, `02-tablero-programacion-${sufijo}`);
      for (const [clave, p] of [
        ["vigentes", e.listo],
        ["por-vencer", e.porVencer],
        ["vencidos", e.vencido],
      ] as const) {
        const f = await ficha(page, `/censo?paciente=${p.estanciaId}`, p.nombre);
        if (clave === "vencidos") {
          await f.locator('[data-renglon-hecho="labs_prequirurgicos"]').scrollIntoViewIfNeeded();
          await captura(page, `03-ficha-protocolo-${clave}-${sufijo}`);
        }
        await estudios(f);
        await captura(page, `04-ficha-labs-${clave}-${sufijo}`);
      }
      await ctx.close();
    }
  }
});
