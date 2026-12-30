import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import { TAMANOS } from "./apoyo/dos-personas";
import { entrarJefe, sembrarMiServicio, uuid } from "./apoyo/mi-servicio-bloques";
import {
  clienteDePruebas,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";

/**
 * Liberar en la mesa la cirugía de un internado de otro servicio (1445): quien modera y es jefe de otro servicio no puede,
 * y se le dice quién sí; no se cambia nada. En computadora y a 390 px. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);

for (const [nombre, viewport] of TAMANOS) {
  test(`${nombre}: la de un internado de otro servicio dice quién puede quitarla`, async ({
    browser,
  }) => {
    const e = await sembrarMiServicio();
    // La jefa de Cirugía, que también modera la colegiada.
    const [servicio, persona] = [randomUUID(), randomUUID()];
    const correo = `jefa-cg-${randomBytes(4).toString("hex")}@ejemplo.test`;
    const contrasena = `Prueba-${randomBytes(6).toString("hex")}`;
    const { data, error } = await clienteDePruebas().auth.admin.createUser({
      email: correo,
      password: contrasena,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`cuenta: ${error?.message}`);
    const dia = e.dia(2);
    const cx = randomUUID();
    const prog = randomUUID();
    psql(`insert into public.servicios (id, unidad_id, nombre, clave) values ('${servicio}', '${e.unidadId}', 'Cirugía', 'cirugia');
          insert into public.configuracion_servicio (servicio_id, unidad_id) values ('${servicio}', '${e.unidadId}');
          insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id, requiere_segundo_factor)
          values ('${persona}', '${e.unidadId}', '${servicio}', 'jefe', 'Jefa Ficticia de Cirugía', '${uuid(data.user.id)}', false);
          insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id, nombrado_por)
          values ('${e.unidadId}', '${e.servicioId}', '${persona}', '${servicio}', '${e.jefePersonal}');
          update public.servicios_hospital set servicio_argus_id = '${servicio}'
           where unidad_id = '${e.unidadId}' and abreviatura = 'CG' and quitado_en is null;
          insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
          select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', d, 'matutino', 'colegiada' from generate_series(1, 5) d
          on conflict (unidad_id, sala_id, dia_semana, turno) do update set asignacion = 'colegiada';
          insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
          select '${e.unidadId}', '${e.servicioId}', j.id, '${e.lunes}'::date, daterange('${e.lunes}'::date, '${e.lunes}'::date + 7),
                 now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
            from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
          on conflict (unidad_id, junta_id, dia_junta) do update
            set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en;
          insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_cie9,
                                       procedimiento_planeado_texto)
          select '${cx}', x.unidad_id, x.servicio_id, x.paciente_id, x.id, 'piso', '81.54', 'Radio izq.'
            from public.estancias x where x.id = '${e.piso}';
          insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha,
                                                       turno, inicio, fin, cirugia_id, estado, espacio, origen, colocada_en, colocada_por)
          select '${prog}', '${e.unidadId}', '${e.servicioId}', '${e.sh}', '${e.sala3}', '${dia}', 'matutino',
                 ('${dia}'::date + time '08:00') at time zone z, ('${dia}'::date + time '09:00') at time zone z,
                 '${cx}', 'propuesta', 1, 'apartado', now(), '${e.jefePersonal}'
            from app.zona_horaria_unidad('${e.unidadId}') z;
          update public.cirugias set estado = 'programada', programacion_actual_id = '${prog}' where id = '${cx}'`);
    const quedo = () =>
      psql(`select (p.liberada_en is null) || '|' || c.estado from public.programaciones_quirofano p
              join public.cirugias c on c.id = p.cirugia_id where p.id = '${prog}'`);

    const ctx = await browser.newContext({
      viewport,
      hasTouch: viewport.width < 700,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    ctx.setDefaultTimeout(15_000);
    const page = await ctx.newPage();
    await entrarJefe(page, { ...e.j, correo, contrasena });
    await page.goto(`/quirofano/colegiada?vista=dia&dia=${dia}`);
    const chip = page.locator(`[data-programacion="${prog}"]`).first();
    await esperarHidratacion(chip);
    await chip.click();
    const alerta = page.getByRole("alertdialog");
    if (viewport.width < 700) {
      await page.getByRole("button", { name: "A la cola" }).click();
      await alerta.getByRole("button", { name: "A la cola" }).click();
    } else {
      await page.getByRole("button", { name: "Liberar espacio" }).click();
      await alerta.getByRole("button", { name: "Liberar", exact: true }).click();
    }
    // Dentro de la ficha, donde se lee: no en el aviso que queda detrás.
    await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(
      /^Esta cirugía es de .+: solo su jefe o su suplente puede quitarla\.$/,
    );
    if (process.env.MS_CAPTURAS) {
      mkdirSync(process.env.MS_CAPTURAS, { recursive: true });
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${process.env.MS_CAPTURAS}/liberar-ajena-${nombre}.png` });
    }
    expect(quedo()).toBe("true|programada");
    await ctx.close();
  });
}
