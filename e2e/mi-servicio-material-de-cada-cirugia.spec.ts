import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import {
  chip,
  entrarJefe,
  fecha,
  quieto,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * «Mi servicio» y el material de cada cirugía (1379), a 1280 y a 390:
 *  1. Programada con su material ya pedido, y después se agrega material para otra: no dice que falta.
 *  2. A la que de verdad le falta se lo dice, una sola vez («Falta elegir el material»).
 * Datos ficticios. Es la semana antepasada: su hora ya pasó sin importar el día en que corra.
 *
 * CAPTURAS_MATERIAL=<carpeta> guarda las pantallas.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const CAPTURAS = process.env.CAPTURAS_MATERIAL ?? "";

let e: Escenario;
let dia: string;
let conPedido: string;
let sinPedido: string;

/** Una del paciente de Piso, programada ese día en la Sala 1. */
function programada(turno: "matutino" | "vespertino", hora: number, requiere: boolean) {
  const cx = uuid(
    psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
            diagnostico_cie10, diagnostico_texto, procedimiento_planeado_cie9, procedimiento_planeado_texto,
            requiere_material, creado_en)
          select unidad_id, servicio_id, paciente_id, id, 'piso', 'programada', 'S52.5', 'Fractura de prueba',
                 '79.35', 'Radio izquierdo', ${requiere}, now() - interval '20 days'
            from public.estancias where id = '${e.piso}' returning id`),
  );
  const instante = (h: number) =>
    `('${dia}'::timestamp + interval '${h} hours') at time zone app.zona_horaria_unidad('${e.unidadId}')`;
  const p = uuid(
    psql(`insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id,
            fecha, turno, inicio, fin, cirugia_id, estado, espacio, origen)
          values ('${e.unidadId}', '${e.servicioId}', '${e.sh}', '${e.sala1}', '${dia}', '${turno}',
            ${instante(hora)}, ${instante(hora + 2)}, '${cx}', 'programada', 1, 'mi_servicio') returning id`),
  );
  psql(`update public.cirugias set programacion_actual_id = '${p}' where id = '${cx}'`);
  return { cx, p };
}

test.beforeAll(async () => {
  e = await sembrarMiServicio();
  dia = fecha(psql(`select '${e.lunes}'::date - 13`));
  const una = programada("matutino", 8, true);
  conPedido = una.p;
  psql(`insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre,
          estado, creado_en)
        values ('${e.unidadId}', '${e.servicioId}', 'piso', '${una.cx}', '${e.piso}', 'Placa de prueba',
          'solicitado', now() - interval '20 days');
        insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, descripcion)
        values ('${e.unidadId}', '${e.servicioId}', '${e.piso}', 'material_osteosintesis', 'manual',
          'Placa para la siguiente')`);
  sinPedido = programada("vespertino", 14, true).p;
});

for (const [ancho, alto] of [
  [1280, 800],
  [390, 844],
] as const)
  test(`${ancho}: con su pedido no dice que falta; a la que le falta, una sola vez`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: alto });
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano?vista=dia&fecha=${dia}`);
    const ficha = page.locator("[data-ms-ficha]");
    const capturar = async (nombre: string) => {
      await quieto(page);
      if (!CAPTURAS) return;
      mkdirSync(CAPTURAS, { recursive: true });
      await page.screenshot({ path: `${CAPTURAS}/${ancho}-${nombre}.png` });
    };

    await expect(chip(page, conPedido)).toBeVisible({ timeout: 30_000 });
    await expect(chip(page, conPedido)).not.toContainText(/falta/i);
    await expect(chip(page, conPedido)).not.toHaveAttribute("aria-label", /falta/i);
    await capturar("1-dia");
    await chip(page, conPedido).click();
    await expect(ficha).toBeVisible();
    await expect(ficha).not.toContainText(/falta elegir/i);
    await capturar("2-con-pedido");
    await page.keyboard.press("Escape");
    await expect(ficha).toHaveCount(0);

    await chip(page, sinPedido).click();
    await expect(ficha).toContainText(/falta elegir el material/i);
    await expect(page.locator("body")).not.toContainText(/falta:? falta/i);
    await capturar("3-sin-pedido");
  });
