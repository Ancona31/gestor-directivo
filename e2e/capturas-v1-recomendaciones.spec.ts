import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { dispositivoDe, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { relojEnVentanaEntrega } from "./apoyo/entrega";
import { camasDelCatalogo, completarProtocolo, pacienteEn } from "./apoyo/salidas";
import { abrirSeccion } from "./apoyo/secciones";

/**
 * Capturas de las entregas 1 y 2 de docs/propuestas/flujo-valoraciones-preoperatorias.md
 * (docs/capturas/v1-recomendaciones/), a 390 y 1280, con datos ficticios: la valoración con
 * recomendaciones, la ficha con ellas arriba, «Listos para programar», «Algo lo detiene», la
 * entrega y el anexo del censo impreso. Solo con CAPTURAS_V1=1.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_V1, "Solo con CAPTURAS_V1=1");
test.setTimeout(300_000);
const DIR = resolve("docs/capturas/v1-recomendaciones");
mkdirSync(DIR, { recursive: true });

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const boton = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();

function uuid(v: string) {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error("id inválido");
  return v;
}

async function rpc(s: ServicioCenso, nombre: string, args: Record<string, unknown>) {
  const c = await dispositivoDe(s.servicioId, s.residente);
  const { data, error } = await c.schema("app").rpc(nombre as never, args as never);
  if (error) throw new Error(`${nombre}: ${error.message}`);
  return data as unknown;
}

async function programarDe(estanciaId: string) {
  return psql(`select id from public.pendientes where estancia_id = '${uuid(estanciaId)}'
                and tipo = 'programar_cirugia' and estado = 'abierto'`);
}

/** Cirugía programada para el día del corte de la entrega (lo que hará Quirófano). */
function programarParaElCorte(s: ServicioCenso, estanciaId: string) {
  psql(`with c as (select corte from app.relevo_para('${uuid(s.servicioId)}', null, now())),
             x as (
               insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                            diagnostico_cie10, procedimiento_planeado_texto)
               select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'programada', 'S52.5',
                      'RAFI de radio distal'
                 from public.estancias e where e.id = '${uuid(estanciaId)}'
               returning *)
        insert into public.cirugia_preparacion (unidad_id, servicio_id, cirugia_id, estancia_id, fecha_cirugia)
        select x.unidad_id, x.servicio_id, x.id, x.estancia_id, c.corte from x, c`);
}

async function escenario() {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["101", "102", "103", "104", "105", "106"]);
  const con = await pacienteEn(s, {
    nombre: "Paciente Prueba Recomendaciones",
    cama: "101",
    protocolo: true,
  });
  const material = await pacienteEn(s, {
    nombre: "Paciente Prueba Material",
    cama: "102",
    protocolo: true,
  });
  const opera = await pacienteEn(s, {
    nombre: "Paciente Prueba Se Opera",
    cama: "103",
    protocolo: true,
  });
  const nueva = await pacienteEn(s, {
    nombre: "Paciente Prueba Valoracion",
    cama: "104",
    protocolo: true,
  });
  for (const x of [con, material, opera]) await completarProtocolo(s, x.estanciaId);
  await rpc(s, "fn_capturar_valoracion", {
    p_estancia: con.estanciaId,
    p_tipo: "vpa",
    p_resultado: "apto_con_recomendaciones",
    p_nota: "Reservar 2 paquetes globulares cruzados.\nSuspender metformina 24 h antes.",
  });
  await rpc(s, "fn_capturar_valoracion", {
    p_estancia: opera.estanciaId,
    p_tipo: "vpo",
    p_resultado: "apto_con_recomendaciones",
    p_nota: "Tomar antihipertensivo la mañana de la cirugía. Medias compresivas.",
  });
  await rpc(s, "fn_detener_programar", {
    p_pendiente: await programarDe(material.estanciaId),
    p_motivo: "material",
  });
  // Lleva 3 días esperando material (como el dueño de la base).
  psql(`begin;
        alter table public.programar_detenciones disable trigger user;
        update public.programar_detenciones set creado_en = creado_en - interval '3 days'
         where estancia_id = '${uuid(material.estanciaId)}';
        alter table public.programar_detenciones enable trigger user;
        commit;`);
  programarParaElCorte(s, opera.estanciaId);
  return { s, con, material, opera, nueva };
}

for (const [ancho, alto] of [
  [390, 844],
  [1280, 860],
] as const) {
  test(`capturas v1 ${ancho}`, async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: ancho, height: alto },
      deviceScaleFactor: ancho === 390 ? 2 : 1,
      colorScheme: "light",
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    const foto = async (n: string) => {
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${DIR}/${ancho}-${n}.png` });
    };
    const e = await escenario();
    await relojEnVentanaEntrega(page, e.s.servicioId);
    await entrarComoResidente(page, e.s);

    // 1. La valoración «Apto con recomendaciones»: el texto escrito a mano, obligatorio.
    await page.goto(`/censo/${e.nueva.estanciaId}/protocolo`);
    await page.waitForLoadState("load");
    await boton(page, /Aún no se piden/).click();
    for (let i = 0; i < 6; i++) {
      const q = await pregunta(page).textContent();
      if (q?.startsWith("Valoración preoperatoria")) break;
      await boton(page, /^Aún no/).click();
      await page.waitForTimeout(300);
    }
    await expect(pregunta(page)).toHaveText("Valoración preoperatoria (VPO)");
    await boton(page, /^Apto con recomendaciones$/).click();
    await expect(pregunta(page)).toHaveText("¿Qué recomendaciones dejó?");
    await page
      .getByRole("dialog")
      .getByLabel("Recomendaciones")
      .fill("Tomar antihipertensivo la mañana de la cirugía. Medias compresivas.");
    await foto("01-valoracion-con-recomendaciones");

    // 2. La ficha: las recomendaciones arriba, con «Editar recomendaciones».
    await page.goto(`/censo?paciente=${e.con.estanciaId}`);
    await page.waitForLoadState("load");
    const tarjeta = page.locator("[data-recomendaciones]").filter({ visible: true }).first();
    await expect(tarjeta).toContainText("Reservar 2 paquetes globulares", { timeout: 20_000 });
    await foto("02-ficha-recomendaciones-arriba");

    // 3. Listos para programar: evidencia, recomendaciones y la leyenda del material.
    await page.goto("/hoy");
    await page.waitForLoadState("load");
    // Tablero (16 dic): «Listos» es una pestaña de Quirófano.
    await abrirSeccion(page, "listos");
    const listos = page.locator('[data-seccion="listos"]');
    await expect(listos.locator("[data-listo]")).toHaveCount(2, { timeout: 20_000 });
    await expect(listos).toContainText("Espera material · 3 d");
    await listos.scrollIntoViewIfNeeded();
    await foto("03-listos-para-programar");

    // 4. Programar sin pregunta y «Algo lo detiene».
    await page.goto(`/censo/${e.material.estanciaId}/programar`);
    await page.waitForLoadState("load");
    await expect(page.locator("[data-estado-programar='listo']")).toContainText(
      "Espera material · 3 d",
      { timeout: 20_000 },
    );
    await foto("04-programar-sin-pregunta");
    await page.goto(`/censo/${e.con.estanciaId}/programar`);
    await page.waitForLoadState("load");
    await page.getByRole("button", { name: "Algo lo detiene" }).click();
    await expect(pregunta(page)).toHaveText("¿Qué lo detiene?");
    await foto("05-algo-lo-detiene");

    // 5. La entrega: «Se operan hoy» (todos los programados, 0466), con el texto en la tarjeta.
    await page.goto("/hoy/entrega");
    await page.waitForLoadState("load");
    const enTarjeta = actual(page).locator("[data-tarjeta-entrega]");
    await expect(enTarjeta).toBeVisible({ timeout: 20_000 });
    for (let i = 0; i < 8; i++) {
      if (((await enTarjeta.textContent()) ?? "").includes("Paciente Prueba Se Opera")) break;
      await actual(page).getByRole("button", { name: "Siguiente" }).first().click();
      await page.waitForTimeout(400);
    }
    await expect(enTarjeta).toContainText("Tomar antihipertensivo la mañana");
    await foto("06-entrega-se-operan-hoy");

    // 6. El censo impreso: anexo al final (la última hoja, a imagen).
    if (ancho === 1280) {
      const r = await page.request.get("/api/censo/impreso");
      expect(r.ok()).toBe(true);
      const dir = mkdtempSync(join(tmpdir(), "v1-impreso-"));
      try {
        const pdf = join(dir, "censo.pdf");
        writeFileSync(pdf, await r.body());
        const hojas = Number(
          /Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [pdf], { encoding: "utf8" }))![1],
        );
        execFileSync("pdftoppm", [
          "-png",
          "-r",
          "110",
          "-singlefile",
          "-f",
          String(hojas),
          "-l",
          String(hojas),
          pdf,
          `${DIR}/07-impreso-anexo`,
        ]);
        const texto = execFileSync("pdftotext", ["-f", String(hojas), pdf, "-"], {
          encoding: "utf8",
        });
        expect(texto).toContain("Recomendaciones de listos y programados");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    await ctx.close();
  });
}
