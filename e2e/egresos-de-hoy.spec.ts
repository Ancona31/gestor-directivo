import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, webkit, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { enLaEntrega } from "./apoyo/entrega";
import { pacienteEn } from "./apoyo/salidas";
import {
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  ponerZonaFija,
  psql,
} from "./apoyo/supabase";

/**
 * «Egresos de hoy» en el censo (cierre de Piso 3, punto 1; app.egresos_de_hoy, 0221): un filtro
 * más del censo, junto a Todos · Pend. · +7 días · Sin act., que lista los egresos desde el último corte (07:00, 1359)
 * con la cama que tenía, NSS, diagnóstico, tipo (la defunción sobria), la hora REAL, la marca
 * «registrado después» y quién lo registró; y, marcados aparte, los registrados hoy con hora real
 * de ayer (auditoría de cierre de Piso, hallazgo 7: un egreso registrado tarde nunca queda
 * invisible). Excluye el registro inválido y lo de ayer registrado ayer; el conteo «Egresos» del
 * pie coincide con la lista. Solo lectura. Escritorio (tabla) y teléfono (lista), y WebKit iPhone.
 * La entrega de guardia muestra sus egresos con la misma marca.
 *
 * Sin depender de la hora del día: la unidad de la prueba usa una zona fija en la que ahora es
 * mediodía (12:00–12:59), así el egreso de hace 3 h es de hoy y de la guardia a cualquier hora.
 * Los de ayer se fechan POR CALENDARIO en esa zona (ayer 22:30 y 21:00 locales), no «hace N
 * horas», y la hora esperada se pinta en la zona de la unidad, como la app (0280).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.CAPTURAS_CIERRE3 === "1";
const RAIZ = resolve("docs/capturas/f1-cierre-piso-3");
const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

/** Zona fija (Etc/GMT±N) en la que ahora es mediodía. */
function zonaMediodia(): string {
  const n = 12 - new Date().getUTCHours();
  return n > 0 ? `Etc/GMT-${n}` : n < 0 ? `Etc/GMT+${-n}` : "Etc/GMT";
}

/** Un segmento del filtro del censo (el visible: teléfono o escritorio). */
const segmento = (page: Page, texto: string) =>
  page
    .getByRole("radiogroup", { name: "Filtrar pacientes" })
    .filter({ visible: true })
    .locator("label")
    .filter({ hasText: new RegExp(`^${texto}$`) });

/** En el teléfono los filtros rápidos son chips a la vista (entrevista del 2 dic, punto 18). */
const chip = (page: Page, clave: string) =>
  page.locator(`[data-chips-rapidos]:visible [data-chip="${clave}"]`);

/** Hora de pared «AAAA-MM-DDTHH:MM» de un instante en una zona. */
function pared(ms: number, zona: string): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zona,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(ms))
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** «HH:MM» en la zona de la unidad, como la pinta la app (0280). */
const horaEn = (ms: number, zona: string) => pared(ms, zona).slice(11, 16);

/** Instante de las 00:00 de hoy en la zona (Etc/GMT±N: desfase fijo, sin horario de verano). */
function inicioDeHoy(zona: string, ahora: number): number {
  const desfase = Date.parse(`${pared(ahora, zona)}:00Z`) - Math.floor(ahora / 60_000) * 60_000;
  return Date.parse(`${pared(ahora, zona).slice(0, 10)}T00:00:00Z`) - desfase;
}

interface Escenario {
  s: ServicioCenso;
  zona: string;
  tarde: { nombre: string; nss: string; egreso: number };
  ahora: { nombre: string };
  ayer: { nombre: string; egreso: number };
}

async function escenario(): Promise<Escenario> {
  const s = await sembrarCensoIngreso();
  const zona = zonaMediodia();
  ponerZonaFija(s.unidadId, zona);
  // Ayer por fecha en la zona de la unidad: 22:30 y 21:00 de ayer (13.5–15 h atrás, después de
  // los ingresos de hace 30 y 40 h), sea la hora que sea.
  const hoy0 = inicioDeHoy(zona, Date.now());
  const egresoAyer = hoy0 - 90 * 60_000;
  const n = (x: string) => `Paciente Prueba ${x} ${s.sufijo}`;
  const sigue = await pacienteEn(s, { nombre: n("Sigue"), cama: "301" });
  const tarde = await pacienteEn(s, {
    nombre: n("Tarde"),
    cama: "302",
    estado: "listo_para_alta",
    ingresoHaceHoras: 30,
  });
  const ahora = await pacienteEn(s, { nombre: n("Ahora"), cama: "303", ingresoHaceHoras: 30 });
  const ayer = await pacienteEn(s, { nombre: n("Ayer"), cama: "304", ingresoHaceHoras: 30 });
  const invalido = await pacienteEn(s, { nombre: n("Invalido"), cama: "305" });
  const viejo = await pacienteEn(s, { nombre: n("Viejo"), cama: "306", ingresoHaceHoras: 40 });
  const d = await dispositivoDe(s.servicioId, s.residente);
  const egresar = async (id: string, args: Record<string, unknown>) => {
    const { error } = await d
      .schema("app")
      .rpc("fn_egresar_censo", { p_estancia: id, p_pendientes: "no_aplican", ...args } as never);
    if (error) throw new Error(`egreso: ${error.message}`);
  };
  const egresoTarde = Date.now() - 3 * 3_600_000;
  // Hace 3 h y registrado ahora: «registrado después». Defunción (tono sobrio).
  await egresar(tarde.estanciaId, {
    p_tipo: "defuncion",
    p_egreso_en: new Date(egresoTarde).toISOString(),
  });
  await egresar(ahora.estanciaId, { p_tipo: "alta", p_medio: "propios_medios" });
  // Ayer 22:30 en la zona de la unidad, registrado hoy: sale aparte, «registrado hoy · salió
  // ayer 22:30».
  await egresar(ayer.estanciaId, {
    p_tipo: "alta",
    p_medio: "propios_medios",
    p_egreso_en: new Date(egresoAyer).toISOString(),
  });
  const { error } = await d.schema("app").rpc("fn_anular_ingreso", {
    p_estancia: invalido.estanciaId,
    p_motivo: "Paciente equivocado de prueba",
  } as never);
  if (error) throw new Error(`anular: ${error.message}`);
  // Ayer y registrado ayer: no es de hoy (la captura la sella el disparador; aquí se fecha a mano
  // en una sola transacción, nadie más lo ve deshabilitado).
  psql(`begin;
        alter table public.estancias disable trigger estancia_egreso_sello;
        update public.estancias
           set egreso_en = '${new Date(hoy0 - 3 * 3_600_000).toISOString()}',
               egreso_capturado_en = '${new Date(hoy0 - 2 * 3_600_000).toISOString()}',
               egreso_tipo = 'alta', egreso_medio = 'propios_medios'
         where id = '${viejo.estanciaId}';
        alter table public.estancias enable trigger estancia_egreso_sello;
        commit;`);
  void sigue;
  return {
    s,
    zona,
    tarde: { nombre: n("Tarde"), nss: tarde.nss, egreso: egresoTarde },
    ahora: { nombre: n("Ahora") },
    ayer: { nombre: n("Ayer"), egreso: egresoAyer },
  };
}

test("escritorio: «Egresos» lista los de hoy con su hora real; el pie cuenta lo mismo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const e = await escenario();
  await entrarComoResidente(page, e.s);
  await page.goto("/censo");
  await expect(page.getByRole("table")).toBeVisible();
  const pie = page.locator("li", { hasText: /^\d+\s*Egresos$/ });
  await expect(pie).toHaveText(/^3\s*Egresos$/);

  // Un toque en el segmento.
  await segmento(page, "Egresos").click();
  const tabla = page.getByRole("table", { name: /Egresos de hoy/ });
  await expect(tabla).toBeVisible();
  const filas = tabla.locator("tbody tr");
  await expect(filas).toHaveCount(3);
  // Por hora real: primero el de ayer registrado hoy, marcado aparte.
  const deAyer = filas.nth(0);
  await expect(deAyer).toContainText(e.ayer.nombre);
  await expect(deAyer.locator("[data-salio-antes]")).toHaveText(
    `registrado hoy · salió ayer ${horaEn(e.ayer.egreso, e.zona)}`,
  );
  const primera = filas.nth(1);
  await expect(primera).toContainText("302");
  await expect(primera).toContainText(e.tarde.nombre);
  await expect(primera).toContainText(e.tarde.nss);
  await expect(primera).toContainText("Defunción");
  await expect(primera).toContainText(horaEn(e.tarde.egreso, e.zona));
  await expect(primera.locator("[data-registrado-despues]")).toHaveText("registrado después");
  await expect(primera).toContainText(e.s.residente);
  const segunda = filas.nth(2);
  await expect(segunda).toContainText(e.ahora.nombre);
  await expect(segunda).toContainText("Alta");
  await expect(segunda.locator("[data-registrado-despues]")).toHaveCount(0);
  // Ni el de ayer registrado ayer, ni el registro anulado, ni los internados.
  await expect(tabla).not.toContainText("Paciente Prueba Viejo");
  await expect(tabla).not.toContainText("Paciente Prueba Invalido");
  await expect(tabla).not.toContainText("Paciente Prueba Sigue");
  // El pie cuenta lo mismo que la lista.
  await expect(pie).toHaveText(/^3\s*Egresos$/);
  await expect(page.getByText("3 visibles")).toBeVisible();
  await foto(page, "1440-egresos-de-hoy");

  // Solo lectura: la fila no abre nada.
  await primera.locator("td").nth(1).click();
  await expect(page.locator("dialog[data-tarjeta-paciente]")).toHaveCount(0);
  // La búsqueda del censo filtra también los egresos.
  await page.getByRole("searchbox", { name: /Buscar en el censo/ }).fill(e.tarde.nss);
  await expect(filas).toHaveCount(1);
  await expect(page.getByText("1 visibles")).toBeVisible();

  // Volver a «Todos»: los internados.
  await page.getByRole("searchbox", { name: /Buscar en el censo/ }).fill("");
  await segmento(page, "Todos").click();
  await expect(page.getByRole("table", { name: /Pacientes del censo/ })).toContainText(
    "Paciente Prueba Sigue",
  );
});

test("teléfono 390: la lista equivalente, con la marca y quién lo registró", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const e = await escenario();
  await entrarComoResidente(page, e.s);
  await page.goto("/censo");
  await chip(page, "egresos").click();
  const lista = page.locator("[data-egreso-de-hoy]");
  await expect(lista).toHaveCount(3);
  await expect(page.getByText("Egresos de hoy · 2")).toBeVisible();
  await expect(page.getByText("Registrados hoy, salieron antes · 1")).toBeVisible();
  await expect(lista.nth(0)).toContainText("Defunción");
  await expect(lista.nth(0)).toContainText(horaEn(e.tarde.egreso, e.zona));
  await expect(lista.nth(0)).toContainText("registrado después");
  await expect(lista.nth(0)).toContainText(`Registró: ${e.s.residente}`);
  await expect(lista.nth(1)).toContainText("Alta");
  await expect(lista.nth(2)).toContainText(
    `registrado hoy · salió ayer ${horaEn(e.ayer.egreso, e.zona)}`,
  );
  await expect(page.getByText(/Paciente Prueba Viejo/)).toHaveCount(0);
  await foto(page, "390-egresos-de-hoy");
});

for (const ancho of [320, 1280])
  test(`de madrugada, ${ancho} px: lo de anoche sigue en la lista hasta el corte de las 07:00`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: 800 });
    const s = await sembrarCensoIngreso();
    // Zona fija en la que ahora son las 02:00.
    const h = new Date().getUTCHours();
    const n = 2 - h < -12 ? 26 - h : 2 - h;
    const zona = n > 0 ? `Etc/GMT-${n}` : n < 0 ? `Etc/GMT+${-n}` : "Etc/GMT";
    ponerZonaFija(s.unidadId, zona);
    const d = await dispositivoDe(s.servicioId, s.residente);
    const sale = async (que: string, hace: number) => {
      const nombre = `Paciente Prueba ${que} ${s.sufijo}`;
      const { estanciaId } = await pacienteEn(s, { nombre, ingresoHaceHoras: 60 });
      const { error } = await d.schema("app").rpc("fn_egresar_censo", {
        p_estancia: estanciaId,
        p_pendientes: "no_aplican",
        p_tipo: "alta",
        p_medio: "propios_medios",
      } as never);
      if (error) throw new Error(error.message);
      const en = Date.now() - hace * 3_600_000;
      psql(`begin; set local session_replication_role = replica;
        update public.estancias set egreso_en = '${new Date(en).toISOString()}',
               egreso_capturado_en = '${new Date(en).toISOString()}' where id = '${estanciaId}'; commit`);
      return { nombre, en };
    };
    const anoche = await sale("Anoche", 5);
    const antes = await sale("Antes", 20);
    await entrarComoResidente(page, s);
    await page.goto("/censo");
    if (ancho < 1024) await chip(page, "egresos").click();
    else {
      await expect(page.locator("li", { hasText: /^\d+\s*Egresos$/ })).toHaveText(/^1\s*Egresos$/);
      await segmento(page, "Egresos").click();
    }
    const suyo = page
      .locator(ancho < 1024 ? "[data-egreso-de-hoy]" : "tbody tr")
      .filter({ hasText: ancho < 1024 ? /Alta/ : anoche.nombre });
    await expect(suyo).toHaveCount(1);
    await expect(suyo).toContainText(`ayer ${horaEn(anoche.en, zona)}`);
    await expect(suyo.locator("[data-salio-antes]")).toHaveCount(0);
    await expect(suyo.locator("[data-deshacer-egreso]")).toHaveCount(1);
    await expect(page.getByText(antes.nombre)).toHaveCount(0);
  });

test("WebKit iPhone: el chip «Egresos» de un toque y la lista", async ({ baseURL }) => {
  test.skip(process.env.E2E_WEBKIT === "0", "E2E_WEBKIT=0");
  const e = await escenario();
  const navegador = await webkit.launch({
    executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined,
  });
  try {
    const ctx = await navegador.newContext({
      ...devices["iPhone 13"],
      baseURL,
      colorScheme: "dark",
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      serviceWorkers: "block",
    });
    const page = await ctx.newPage();
    await entrarComoResidente(page, e.s);
    await page.goto("/censo");
    await chip(page, "egresos").tap();
    await expect(page.locator("[data-egreso-de-hoy]")).toHaveCount(3);
    await expect(page.getByText("Egresos de hoy · 2")).toBeVisible();
    await foto(page, "390-egresos-de-hoy-webkit-oscuro");
  } finally {
    await navegador.close();
  }
});

test("entrega de guardia: sus egresos con la hora real y la marca «registrado después»", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const e = await escenario();
  // La entrega lee los egresos de la guardia que se entrega (0331: de las 07:00 del día anterior
  // al corte a las 07:00 del corte), no de la que está en curso: dos egresos dentro de ese periodo,
  // a cualquier hora en que corra la prueba. Uno de hace 3 h más (siempre con su marca).
  const d = await dispositivoDe(e.s.servicioId, e.s.residente);
  const enGuardia = { nombre: `Paciente Prueba En Guardia ${e.s.sufijo}` };
  const tardeGuardia = { nombre: `Paciente Prueba Tarde Guardia ${e.s.sufijo}` };
  for (const [p, min] of [
    [enGuardia, 5],
    [tardeGuardia, 185],
  ] as const) {
    const { estanciaId } = await pacienteEn(e.s, { nombre: p.nombre, ingresoHaceHoras: 40 });
    const { error } = await d.schema("app").rpc("fn_egresar_censo", {
      p_estancia: estanciaId,
      p_pendientes: "no_aplican", // 0593: ningún egreso deja pendientes sin decidir.
      p_tipo: "alta",
      p_medio: "propios_medios",
      p_egreso_en: enLaEntrega(e.s.servicioId, min),
    } as never);
    if (error) throw new Error(`egreso: ${error.message}`);
  }
  await entrarComoResidente(page, e.s);
  await page.goto("/hoy/entrega");
  const siguiente = page.locator("#f-siguiente");
  const bloque = page.locator("[data-egresos-guardia]");
  await expect(siguiente.or(bloque).first()).toBeVisible();
  // Recorre los pacientes (sin portadas, 2 dic) hasta la revisión final.
  for (let i = 0; i < 40 && !(await bloque.isVisible()); i++) {
    if (await siguiente.isVisible()) await siguiente.click();
    await page.waitForTimeout(300);
  }
  await expect(bloque).toBeVisible();
  await expect(bloque).toContainText(enGuardia.nombre);
  // El de 3 h antes siempre lleva marca: «registrado después» o, si salió antes del inicio de la
  // guardia, «registrado en la guardia · salió …».
  await expect(
    bloque.locator("[data-registrado-despues]").filter({ hasText: tardeGuardia.nombre }),
  ).toContainText(/registrado (después|en la guardia)/);
  await foto(page, "390-entrega-egresos-guardia");
});
