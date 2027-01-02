import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { TAMANOS } from "./apoyo/dos-personas";
import { entrarJefe, sembrarMiServicio } from "./apoyo/mi-servicio-bloques";
import { conRelojDeLaOficial, ponerHora } from "./apoyo/reloj-oficial";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, ipDePrueba, leerPorCambios, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * La franja «Liberar la de mañana» de Mi servicio, con el registro de cambios encendido: enseña a los
 * pacientes de todo el hospital, así que la cama que otro servicio le pone al suyo se ve sola, con la
 * hoja abierta y sin volver a leer la pantalla. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);

for (const [nombre, viewport] of TAMANOS) {
  test(`${nombre}: la cama que pone otro servicio llega a la franja`, async ({ browser }) => {
    conRelojDeLaOficial();
    const e = await sembrarMiServicio();
    leerPorCambios(e.servicioId, true, ["piso", "quirofano"]);
    ponerHora(e.unidadId, e.dia(0), "14:05");
    const [servicio, medica, paciente, estancia, cx, prog] = Array.from({ length: 6 }, () =>
      randomUUID(),
    );
    const manana = e.dia(1);
    // Cirugía tiene a un internado sin cama que se opera mañana en la Sala 3.
    psql(`begin;
          insert into public.servicios (id, unidad_id, nombre, clave) values ('${servicio}', '${e.unidadId}', 'Cirugía', 'cirugia');
          insert into public.configuracion_servicio (servicio_id, unidad_id) values ('${servicio}', '${e.unidadId}');
          insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
          values ('${medica}', '${e.unidadId}', '${servicio}', 'jefe', 'Jefa Ficticia de Cirugía');
          insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
          values ('${paciente}', '${e.unidadId}', '${servicio}', '${nssFicticio()}', '1M1980OR', 'Tomás Prueba Canul');
          insert into public.estancias (id, unidad_id, servicio_id, paciente_id, clave_idempotencia, cama, edad_al_ingreso, diagnostico_cie10, diagnostico_texto, lado,
                                        via_ingreso, requiere_protocolo)
          values ('${estancia}', '${e.unidadId}', '${servicio}', '${paciente}', gen_random_uuid(), null, 46, 'S72.0', 'Fractura de cadera', 'izquierdo',
                  'urgencias', false);
          insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_cie9,
                                       procedimiento_planeado_texto)
          values ('${cx}', '${e.unidadId}', '${servicio}', '${paciente}', '${estancia}', 'piso', '81.54', 'Procedimiento ficticio');
          insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha,
                                                       turno, inicio, fin, cirugia_id, estado, espacio, origen, colocada_en, colocada_por)
          select '${prog}', '${e.unidadId}', '${servicio}', h.id, '${e.sala3}', '${manana}', 'vespertino',
                 ('${manana}'::date + time '15:00') at time zone z, ('${manana}'::date + time '16:00') at time zone z,
                 '${cx}', 'programada', 1, 'apartado', now(), '${e.jefePersonal}'
            from app.zona_horaria_unidad('${e.unidadId}') z, public.servicios_hospital h
           where h.unidad_id = '${e.unidadId}' and h.abreviatura = 'CG' and h.quitado_en is null;
          update public.cirugias set estado = 'programada', programacion_actual_id = '${prog}' where id = '${cx}';
          commit;`);

    const ctx = await browser.newContext({
      viewport,
      hasTouch: viewport.width < 700,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    ctx.setDefaultTimeout(15_000);
    const page = await ctx.newPage();
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
    const franja = page.locator("[data-franja-oficial='lista']");
    await expect(franja).toBeVisible();
    const abrir = franja.getByRole("button").first();
    await esperarHidratacion(abrir);
    await abrir.click();
    const sinCama = page.locator("[data-le-falta='cama']");
    await expect(sinCama).toContainText("1 sin cama");
    await expect(sinCama).toContainText("T.P.C.");

    psql(`update public.estancias set cama = '412' where id = '${estancia}'`);
    await expect(sinCama).toHaveCount(0, { timeout: 10_000 });
    // La hoja sigue abierta, con la misma cirugía.
    await expect(page.locator("[data-franja-liberar]")).toBeVisible();
    await ctx.close();
  });
}
