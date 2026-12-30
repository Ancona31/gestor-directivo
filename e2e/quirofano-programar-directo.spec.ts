import { randomUUID } from "node:crypto";
import { expect as esperar, test, type Page } from "@playwright/test";
import { elegirOperacion } from "./apoyo/mi-servicio";
import {
  abrirCola,
  capturar,
  clave,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import { haySupabase, idDe, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * «Programar sin protocolo quirúrgico» (Piso, 1509) ya en Quirófano (1510): el operado que sigue «En evolución» llega tomado a «Mi
 * servicio», sus detalles dicen quién lo decidió y qué faltaba, se programa y su primera cirugía no cambia. Y el que está grave
 * llega elegido a «Solicitar urgencia». Computadora y teléfono. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });
const expect = esperar.configure({ timeout: 20_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const NOMBRE = "Rufino Canul Dzib";

/** Se operó ayer, sigue «En evolución» y nadie ha contestado si la que sigue lleva material. */
async function operado(e: Escenario) {
  const { estanciaId } = await pacienteEn(
    {
      servicioId: e.servicioId,
      unidadId: e.unidadId,
      residente: e.j.residente,
      medicos: await Promise.all(
        e.j.medicos.map(async (nombre) => ({ id: await idDe(e.servicioId, nombre), nombre })),
      ),
      sufijo: randomUUID().slice(0, 6),
    },
    { nombre: NOMBRE, cama: "309", protocolo: true, ingresoHaceHoras: 50 },
  );
  const id = uuid(estanciaId);
  psql(`begin; set local session_replication_role = replica;
        insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, procedimiento_planeado_cie9,
                                     procedimiento_planeado_texto, creado_en)
          select unidad_id, servicio_id, paciente_id, id, 'piso', 'realizada', '79.35', 'Primera ficticia', now() - interval '1 day'
            from public.estancias where id = '${id}';
        update public.estancias set estado = 'en_evolucion', estado_manual = true, estado_motivo = 'Vigilancia posquirúrgica'
         where id = '${id}'; commit;`);
  return id;
}

const cirugias = (estancia: string) =>
  psql(`select string_agg(c.estado || ':' || c.procedimiento_planeado_texto, ' ' order by c.creado_en) || '|' || max(e.estado::text)
          from public.cirugias c join public.estancias e on e.id = c.estancia_id where e.id = '${estancia}'`);

const detalles = (page: Page, id: string) => page.locator(`[data-ms-detalles-de='${id}']`);

for (const [nombre, viewport] of [
  ["computadora", { width: 1280, height: 800 }],
  ["teléfono", { width: 390, height: 844 }],
] as const) {
  const telefono = viewport.width < 700;
  test(`${nombre}: el operado llega tomado, se programa y su primera cirugía no cambia`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const e = await sembrarMiServicio();
    const estancia = await operado(e);
    const jefe = (await clienteJefe(e.j)).schema("app");
    const { error } = await jefe.rpc(
      "fn_programar_directo" as never,
      { p_estancia: estancia, p_clave: randomUUID() } as never,
    );
    expect(error).toBeNull();
    await entrarJefe(page, e.j);

    // En la cola: qué cirugía es y, en sus detalles, quién lo decidió y qué faltaba.
    const dia = telefono ? e.dia(1) : e.lunes;
    const donde = `/quirofano?vista=${telefono ? "dia" : "semana"}&fecha=${dia}`;
    await page.goto(donde);
    const renglon = page.locator(`[data-ms-cola-item='${estancia}']`).filter({ visible: true });
    if (telefono) {
      const abre = page.getByRole("button", { name: /^Por programar/ });
      await esperarHidratacion(abre);
      await abre.click();
    } else {
      await esperarHidratacion(page.locator("[data-ms-tira-cola='piso']"));
      await abrirCola(page, "piso");
    }
    await expect(renglon.first()).toContainText("Segunda cirugía");
    await expect(renglon.first()).toContainText("Sin protocolo completo");
    await expect(renglon.first()).toContainText("Falta decir si lleva material");
    await page
      .locator(`[data-ms-detalles='${estancia}']`)
      .filter({ visible: true })
      .first()
      .click();
    await expect(detalles(page, estancia)).toContainText(
      /Se programa sin protocolo completo, por decisión de .+\. Faltaba: .+/,
    );
    await capturar(page, `directo-detalles-${nombre}`);

    // Desde la ficha de Piso llega tomado: un lugar, su código y listo.
    await page.goto(`${donde}&programar=${estancia}`);
    const libre = page.locator(`[data-ms-libre='${clave(e.sala1, e.dia(1), "matutino", 1)}']`);
    await esperarHidratacion(libre);
    await expect(page.getByText(NOMBRE).filter({ visible: true }).first()).toBeVisible();
    await capturar(page, `directo-tomado-${nombre}`);
    await libre.click();
    const hoja = page.getByRole("dialog").filter({ hasText: "Falta el código" });
    await elegirOperacion(hoja, { complemento: "Segunda ficticia" });
    await hoja.getByRole("button", { name: /^(Programar|Guardar y seguir)$/ }).click();
    await expect
      .poll(() => cirugias(estancia))
      .toBe("realizada:Primera ficticia programada:Segunda ficticia|en_evolucion");
    await expect(
      page.getByText(/Falta decir si lleva material\./).filter({ visible: true }),
    ).toBeVisible();
    await capturar(page, `directo-programada-${nombre}`);
  });

  test(`${nombre}: «Solicitar urgencia» abre con el paciente elegido`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const e = await sembrarMiServicio();
    const estancia = await operado(e);
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano/urgencia?paciente=${estancia}`);
    const formulario = page.locator("[data-formulario-urgencia]");
    await expect(formulario).toContainText(NOMBRE);
    await expect(formulario.locator("[data-cambiar-paciente]")).toBeVisible();
    await capturar(page, `directo-urgencia-${nombre}`);
  });
}
