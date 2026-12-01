import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, webkit, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { pacienteEn } from "./apoyo/salidas";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * «Egresos de hoy» en el censo (cierre de Piso 3, punto 1; app.egresos_de_hoy, 0221): un filtro
 * más del censo, junto a Todos · Pend. · +7 días · Sin act., que lista los egresos del día natural
 * con la cama que tenía, NSS, diagnóstico, tipo (la defunción sobria), la hora REAL, la marca
 * «registrado después» y quién lo registró; y, marcados aparte, los registrados hoy con hora real
 * de ayer (auditoría de cierre de Piso, hallazgo 7: un egreso registrado tarde nunca queda
 * invisible). Excluye el registro inválido y lo de ayer registrado ayer; el conteo «Egresos» del
 * pie coincide con la lista. Solo lectura. Escritorio (tabla) y teléfono (lista), y WebKit iPhone.
 * La entrega de guardia muestra sus egresos con la misma marca.
 *
 * Sin depender de la hora del día: la unidad de la prueba usa una zona fija en la que ahora es
 * mediodía, así el egreso de hace 3 h es de hoy y el de hace 13 h de ayer a cualquier hora.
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

/** «HH:MM» de pared de Mérida (UTC−6), como la pinta la app. */
const paredMerida = (ms: number) => new Date(ms - 6 * 3_600_000).toISOString().slice(11, 16);

interface Escenario {
  s: ServicioCenso;
  tarde: { nombre: string; nss: string; egreso: number };
  ahora: { nombre: string };
  ayer: { nombre: string; egreso: number };
}

async function escenario(): Promise<Escenario> {
  const s = await sembrarCensoIngreso();
  psql(`update public.unidades set zona_horaria = '${zonaMediodia()}' where id = '${s.unidadId}'`);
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
      .rpc("fn_egresar_censo", { p_estancia: id, ...args } as never);
    if (error) throw new Error(`egreso: ${error.message}`);
  };
  const egresoTarde = Date.now() - 3 * 3_600_000;
  // Hace 3 h y registrado ahora: «registrado después». Defunción (tono sobrio).
  await egresar(tarde.estanciaId, {
    p_tipo: "defuncion",
    p_egreso_en: new Date(egresoTarde).toISOString(),
  });
  await egresar(ahora.estanciaId, { p_tipo: "alta", p_medio: "propios_medios" });
  // Hace 13 h (ayer en la zona de la unidad) registrado hoy: sale aparte, «registrado hoy · salió
  // ayer …».
  await egresar(ayer.estanciaId, {
    p_tipo: "alta",
    p_medio: "propios_medios",
    p_egreso_en: new Date(Date.now() - 13 * 3_600_000).toISOString(),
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
           set egreso_en = now() - interval '14 hours', egreso_capturado_en = now() - interval '13 hours',
               egreso_tipo = 'alta', egreso_medio = 'propios_medios'
         where id = '${viejo.estanciaId}';
        alter table public.estancias enable trigger estancia_egreso_sello;
        commit;`);
  void sigue;
  return {
    s,
    tarde: { nombre: n("Tarde"), nss: tarde.nss, egreso: egresoTarde },
    ahora: { nombre: n("Ahora") },
    ayer: { nombre: n("Ayer"), egreso: Date.now() - 13 * 3_600_000 },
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
    `registrado hoy · salió ayer ${paredMerida(e.ayer.egreso)}`,
  );
  const primera = filas.nth(1);
  await expect(primera).toContainText("302");
  await expect(primera).toContainText(e.tarde.nombre);
  await expect(primera).toContainText(e.tarde.nss);
  await expect(primera).toContainText("Defunción");
  await expect(primera).toContainText(paredMerida(e.tarde.egreso));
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
  await expect(page.locator("[data-inspector]")).toHaveCount(0);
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
  await segmento(page, "Egresos").click();
  const lista = page.locator("[data-egreso-de-hoy]");
  await expect(lista).toHaveCount(3);
  await expect(page.getByText("Egresos de hoy · 2")).toBeVisible();
  await expect(page.getByText("Registrados hoy, salieron antes · 1")).toBeVisible();
  await expect(lista.nth(0)).toContainText("Defunción");
  await expect(lista.nth(0)).toContainText(paredMerida(e.tarde.egreso));
  await expect(lista.nth(0)).toContainText("registrado después");
  await expect(lista.nth(0)).toContainText(`Registró: ${e.s.residente}`);
  await expect(lista.nth(1)).toContainText("Alta");
  await expect(lista.nth(2)).toContainText(
    `registrado hoy · salió ayer ${paredMerida(e.ayer.egreso)}`,
  );
  await expect(page.getByText(/Paciente Prueba Viejo/)).toHaveCount(0);
  await foto(page, "390-egresos-de-hoy");
});

test("WebKit iPhone: el segmento «Egresos» de un toque y la lista", async ({ baseURL }) => {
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
    await segmento(page, "Egresos").tap();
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
  await entrarComoResidente(page, e.s);
  await page.goto("/hoy/entrega");
  const siguiente = page.locator("#f-siguiente");
  const bloque = page.locator("[data-egresos-guardia]");
  await expect(siguiente).toBeVisible();
  // Recorre las portadas y pacientes hasta la revisión final.
  for (let i = 0; i < 40 && !(await bloque.isVisible()); i++) {
    if (await siguiente.isVisible()) await siguiente.click();
    await page.waitForTimeout(300);
  }
  await expect(bloque).toBeVisible();
  await expect(bloque).toContainText(e.ahora.nombre);
  // El de hace 3 h siempre lleva marca: «registrado después» o, si salió antes de las 07:00,
  // «registrado en la guardia · salió …».
  await expect(
    bloque.locator("[data-registrado-despues]").filter({ hasText: e.tarde.nombre }),
  ).toContainText(/registrado (después|en la guardia)/);
  await foto(page, "390-entrega-egresos-guardia");
});
