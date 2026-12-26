import { expect, test, type Page, type Route } from "@playwright/test";
import {
  cerrarTarjeta,
  entrarDosPersonas,
  entrarModerador,
  tarjetaDeChoque,
  TAMANOS,
} from "./apoyo/dos-personas";
import {
  abrirCola,
  capturar,
  chip,
  clave,
  espacio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, idDe, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * La tarjeta de choque en Quirófano: «Dejar…» quita de la pantalla solo lo que no se guardó y enseña el de ahora; la X
 * conserva lo escrito. Ninguna de las dos guarda. En computadora y a 390 px. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });

const deCirugia = (id: string, que: string) =>
  psql(`select ${que} from public.cirugias where id = '${uuid(id)}'`);
const CODIGO = "procedimiento_planeado_cie9 || ' ' || procedimiento_planeado_texto";
/** El código que Ana guarda mientras Beto escribe el suyo. */
const ponerCodigoDeAna = (id: string) =>
  psql(`update public.cirugias set procedimiento_planeado_cie9 = '79.35',
               procedimiento_planeado_texto = 'De Ana' where id = '${uuid(id)}'`);
const dejar = async (page: Page, nombre: string | RegExp) => {
  await tarjetaDeChoque(page).getByRole("button", { name: nombre }).click();
  await expect(tarjetaDeChoque(page)).toHaveCount(0);
};
const abrirFicha = async (page: Page, e: Escenario) => {
  await page.goto(
    `/quirofano?vista=${page.viewportSize()!.width < 700 ? "dia" : "semana"}&fecha=${e.dia(1)}`,
  );
  await expect(chip(page, e.prog.rosa)).toBeVisible({ timeout: 30_000 });
  await esperarHidratacion(chip(page, e.prog.rosa));
  await chip(page, e.prog.rosa).click();
  return page.getByRole("dialog", { name: /Rosa May/ });
};
const escribirCodigo = async (donde: ReturnType<Page["locator"]>, texto: string) => {
  const op = donde.locator("[data-codigo-operacion]");
  await op.getByRole("combobox").fill("81.52");
  await op.locator('[role="option"][data-codigo="81.52"]').first().click();
  const complemento = op.getByRole("textbox", { name: /Complemento/ });
  await complemento.fill(texto);
  return complemento;
};
const escribirDiagnostico = async (donde: ReturnType<Page["locator"]>, texto: string) => {
  const dx = donde.locator("[data-codigo-diagnostico]");
  await dx.getByRole("combobox").fill("S42.2");
  await dx.locator('[role="option"]').first().click();
  const complemento = dx.getByRole("textbox", { name: /Complemento/ });
  await complemento.fill(texto);
  return complemento;
};
const moderan = async (e: Escenario) => {
  const suplente = uuid(await idDe(e.servicioId, e.j.medicos[0]));
  psql(`insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
        select '${e.unidadId}', '${e.servicioId}', x, '${e.servicioId}'
          from unnest(array['${suplente}', '${e.jefePersonal}']::uuid[]) x on conflict do nothing`);
};

/** La Sala 3 abre en la mañana y la colegiada de esa semana está en la carga. */
const mesaAbierta = (e: Escenario) =>
  psql(`update public.salas set admite = 'todos' where id = '${e.sala3}';
        insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
        select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', d, 'matutino', 'colegiada' from generate_series(1, 5) d
        on conflict (unidad_id, sala_id, dia_semana, turno) do update set asignacion = 'colegiada';
        insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${e.unidadId}', '${e.servicioId}', j.id, '${e.lunes}'::date, daterange('${e.lunes}'::date, '${e.lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, semana) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en`);

/** Una cirugía de un servicio sin Argus, el martes en la tarde: su procedencia se pone en la oficial. */
const sembrarOtra = (e: Escenario) =>
  psql(`with o as (insert into public.cirugias_otros_servicios (unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
                     select '${e.unidadId}', '${e.servicioId}', h.id, 'Paula Ficticia Uc' from public.servicios_hospital h
                      where h.unidad_id = '${e.unidadId}' and h.abreviatura = 'CG' and h.quitado_en is null
                     returning id, servicio_hospital_id)
          insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
              inicio, fin, cirugia_otro_id, estado, espacio, origen)
          select '${e.unidadId}', '${e.servicioId}', o.servicio_hospital_id, '${e.sala3}', '${e.dia(1)}', 'vespertino',
                 ('${e.dia(1)}'::timestamp + interval '15 hours') at time zone app.zona_horaria_unidad('${e.unidadId}'),
                 ('${e.dia(1)}'::timestamp + interval '16 hours') at time zone app.zona_horaria_unidad('${e.unidadId}'),
                 o.id, 'programada', 1, 'apartado' from o`);

/** Pasa a ser de otro servicio con Argus del mismo hospital, subida a la vista de quien modera. */
const deOtroServicio = (e: Escenario, cx: string) =>
  psql(`begin; set local session_replication_role = replica;
        with s as (insert into public.servicios (unidad_id, nombre, clave)
                     values ('${e.unidadId}', 'Cirugía ficticia', 'cg-${e.unidadId.slice(0, 8)}') returning id),
          c as (insert into public.configuracion_servicio (servicio_id, unidad_id) select id, '${e.unidadId}' from s),
          h as (update public.servicios_hospital x set servicio_argus_id = s.id from s
                 where x.unidad_id = '${e.unidadId}' and x.abreviatura = 'CG' and x.quitado_en is null returning x.id, s.id as servicio),
          p as (update public.pacientes x set servicio_id = h.servicio from h
                 where x.id = (select paciente_id from public.cirugias where id = '${uuid(cx)}')),
          z as (update public.solicitudes_externa x set servicio_id = h.servicio from h where x.cirugia_id = '${uuid(cx)}'),
          q as (update public.cirugias x set servicio_id = h.servicio, procedimiento_planeado_cie9 = null from h where x.id = '${uuid(cx)}')
        insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, subida_en, subida_por)
        select '${e.unidadId}', h.servicio, 'cirugia', '${uuid(cx)}', h.id, now(), '${e.jefePersonal}' from h;
        commit;`);

for (const [nombre, viewport] of TAMANOS) {
  const telefono = viewport.width < 700;

  test(`${nombre}: en la ficha, dejar uno guarda lo demás`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const beto = paginas[1];
    const [, medico2, medico3] = e.j.medicos;
    const hay = () =>
      psql(`select concat_ws('|', coalesce(p.nombre_completo, '-'), coalesce(c.sangre_paquetes || c.sangre_tipo, '-'), c.notas)
              from public.cirugias c left join public.personal p on p.id = c.cirujano_id where c.id = '${uuid(e.cx.rosa)}'`);
    const deAna = async (cirujano: string | null, notas: string) =>
      psql(`update public.cirugias set notas = '${notas}', sangre_paquetes = null, sangre_tipo = null,
                   cirujano_id = ${cirujano ? `'${uuid(await idDe(e.servicioId, cirujano))}'` : "null"}
             where id = '${uuid(e.cx.rosa)}'`);
    const abrir = async () => {
      psql(`update public.cirugias set cirujano_id = null, notas = null, sangre_paquetes = null, sangre_tipo = null
             where id = '${uuid(e.cx.rosa)}'`);
      const ficha = await abrirFicha(beto, e);
      const mas = ficha.locator("[data-ms-mas-datos]");
      if (await mas.isVisible()) await mas.click();
      await ficha.locator("[data-ms-cambiar-datos]").click();
      await ficha.getByRole("combobox").selectOption({ label: medico3 });
      await ficha.getByRole("textbox", { name: "Notas" }).fill("Nota de Beto");
      return {
        cirujano: ficha.getByRole("combobox").locator("option:checked"),
        notas: ficha.getByRole("textbox", { name: "Notas" }),
        guardar: ficha.locator("[data-ms-guardar-datos]"),
        datos: ficha.locator("[data-ms-datos]"),
      };
    };
    // Solo choca la nota: queda la de Ana y se guarda el cirujano de Beto.
    let d = await abrir();
    await deAna(null, "Nota de Ana");
    await d.guardar.click();
    await expect(tarjetaDeChoque(beto)).toContainText("Alguien más ya lo escribió");
    // La X no guarda nada y conserva los dos.
    await cerrarTarjeta(beto);
    await expect(d.cirujano).toHaveText(medico3);
    await expect(d.notas).toHaveValue("Nota de Beto");
    expect(hay()).toBe("-|-|Nota de Ana");
    await d.guardar.click();
    await dejar(beto, "Dejar solo el de ahora");
    await expect(d.datos).toHaveAttribute("data-ms-datos", "");
    await expect.poll(hay).toBe(`${medico3}|-|Nota de Ana`);
    await expect(d.datos).toContainText("Nota de Ana");
    await expect(d.datos).toContainText(medico3);
    // Chocan los dos: se deja el cirujano y se pone la nota.
    d = await abrir();
    await deAna(medico2, "Nota de Ana");
    await d.guardar.click();
    await tarjetaDeChoque(beto)
      .getByRole("button", { name: `Dejar ${medico2}` })
      .click();
    await expect(tarjetaDeChoque(beto)).toContainText("Alguien más ya lo escribió");
    await expect(d.cirujano).toHaveText(medico2);
    await tarjetaDeChoque(beto).getByRole("button", { name: "Poner solo el mío" }).click();
    await expect.poll(hay).toBe(`${medico2}|-|Nota de Beto`);
    await cerrar();
  });

  test(`${nombre}: el código, en la ficha y al programar`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const beto = paginas[1];
    psql(`update public.cirugias set procedimiento_planeado_cie9 = null, diagnostico_cie10 = 'S42.2',
                 diagnostico_texto = 'Fractura de prueba'
           where id in ('${uuid(e.cx.rosa)}', '${uuid(e.cx.pedro)}')`);
    // En la ficha faltan los dos: Ana pone los dos; Beto pone su diagnóstico y deja la operación.
    psql(`update public.cirugias set diagnostico_cie10 = null where id = '${uuid(e.cx.rosa)}'`);
    const ficha = await abrirFicha(beto, e);
    const guardar = ficha.locator("[data-guardar-codigo]");
    const abrirCodigo = async () => {
      await ficha.getByRole("button", { name: "Poner código" }).click();
      const op = await escribirCodigo(ficha, "De Beto");
      return { op, dx: await escribirDiagnostico(ficha, "Diagnóstico de Beto") };
    };
    await abrirCodigo();
    ponerCodigoDeAna(e.cx.rosa);
    psql(`update public.cirugias set diagnostico_cie10 = 'S42.2', diagnostico_texto = 'Diagnóstico de Ana'
           where id = '${uuid(e.cx.rosa)}'`);
    await guardar.click();
    await expect(tarjetaDeChoque(beto)).toContainText("El diagnóstico ya tiene código");
    await tarjetaDeChoque(beto).getByRole("button", { name: "Poner el mío" }).click();
    await expect(tarjetaDeChoque(beto)).toContainText("La operación ya tiene código");
    await dejar(beto, "Dejar el de ahora");
    await expect(ficha.locator("[data-ms-poner-codigo]")).toHaveCount(0);
    await expect(ficha).toContainText("79.35", { timeout: 20_000 });
    expect(deCirugia(e.cx.rosa, CODIGO)).toBe("79.35 De Ana");
    expect(deCirugia(e.cx.rosa, "diagnostico_texto")).toBe("Diagnóstico de Beto");

    // Solo choca la operación: el diagnóstico se guarda. Y tras dejar una y cerrar la otra, no se dicen dos cosas.
    psql(`update public.cirugias set procedimiento_planeado_cie9 = null, diagnostico_cie10 = null
           where id = '${uuid(e.cx.rosa)}'`);
    await abrirFicha(beto, e);
    const escrito = await abrirCodigo();
    ponerCodigoDeAna(e.cx.rosa);
    psql(`update public.cirugias set diagnostico_cie10 = 'S42.2', diagnostico_texto = 'Diagnóstico de Ana'
           where id = '${uuid(e.cx.rosa)}'`);
    await guardar.click();
    await tarjetaDeChoque(beto).getByRole("button", { name: "Dejar el de ahora" }).click();
    await expect(tarjetaDeChoque(beto)).toContainText("La operación ya tiene código");
    await cerrarTarjeta(beto);
    await expect(ficha.locator("[data-codigo-dejado]")).toContainText("Diagnóstico de Ana");
    await expect(ficha).not.toContainText("Su diagnóstico no tiene código");
    await expect(ficha.locator("[data-codigo-operacion]")).toContainText("Ya tiene 79.35");
    await expect(ficha).not.toContainText("Todavía no tiene su código");
    await expect(escrito.op).toHaveValue("De Beto");
    await capturar(beto, `dejar-un-codigo-${nombre}`);
    psql(`update public.cirugias set diagnostico_cie10 = null where id = '${uuid(e.cx.rosa)}'`);
    await abrirFicha(beto, e);
    psql(
      `update public.cirugias set procedimiento_planeado_cie9 = null where id = '${uuid(e.cx.rosa)}'`,
    );
    await abrirFicha(beto, e);
    await abrirCodigo();
    ponerCodigoDeAna(e.cx.rosa);
    await guardar.click();
    await dejar(beto, "Dejar el de ahora");
    await expect.poll(() => deCirugia(e.cx.rosa, "diagnostico_texto")).toBe("Diagnóstico de Beto");
    expect(deCirugia(e.cx.rosa, CODIGO)).toBe("79.35 De Ana");

    // Al programar una de consulta externa que no lo tiene.
    await beto.goto(`/quirofano?vista=${telefono ? "dia" : "semana"}&fecha=${e.dia(2)}`);
    const lugar = clave(e.sala1, e.dia(2), "matutino", 1);
    const item = beto.locator(`[data-ms-cola-item='${e.cx.pedro}']:visible`);
    if (telefono) {
      const boton = beto.locator("[data-boton-por-programar]");
      await expect(boton).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(boton);
      await boton.click();
      await beto.getByRole("dialog").locator("[data-ms-pestana='externa']").click();
      await item.click();
      await beto.locator(`[data-ms-libre="${lugar}"]`).click();
    } else {
      const tira = beto
        .locator("[data-ms-tira-cola='externa'], [data-ms-pestana='externa']")
        .first();
      await expect(tira).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(tira);
      await abrirCola(beto, "externa");
      await item.click();
      await espacio(beto, lugar).click();
    }
    const hoja = beto.getByRole("dialog", { name: "Falta el código" });
    const seguir = hoja.locator("[data-guardar-codigo], [data-ms-guardar-codigo]");
    const complemento = await escribirCodigo(hoja, "De Beto");
    ponerCodigoDeAna(e.cx.pedro);
    await seguir.click();
    await expect(tarjetaDeChoque(beto)).toContainText("La operación ya tiene código");
    // La X se detiene y conserva lo escrito.
    await cerrarTarjeta(beto);
    await expect(complemento).toHaveValue("De Beto");
    await expect(hoja.locator("[data-codigo-operacion]")).toContainText("81.52");
    await capturar(beto, `cerrar-al-programar-${nombre}`);
    expect(deCirugia(e.cx.pedro, "estado")).toBe("en_cola");
    // Al dejar el de ahora, se programa sola con ese.
    await seguir.click();
    await dejar(beto, "Dejar el de ahora");
    await expect(hoja).toHaveCount(0);
    await expect.poll(() => deCirugia(e.cx.pedro, "estado")).toBe("programada");
    expect(deCirugia(e.cx.pedro, CODIGO)).toBe("79.35 De Ana");
    await expect(
      beto
        .locator(`[data-ms-turno='${e.sala1}|${e.dia(2)}|matutino'] [data-ms-chip]`)
        .or(beto.locator("[data-ms-chip]", { hasText: "Pedro Ek" }))
        .first(),
    ).toBeVisible();
    await cerrar();
  });

  test(`${nombre}: anestesiólogo y procedencia`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const beto = paginas[1];
    await moderan(e);
    sembrarOtra(e);
    await beto.routeWebSocket(/\/realtime\//, () => undefined);
    await beto.goto(`/quirofano/colegiada/oficial?dia=${e.dia(1)}`);
    const fila = beto.locator("[data-fila-oficial]", { hasText: "Paula Ficticia" });
    await expect(fila).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(fila);
    const turno = beto.locator("[data-anestesiologo-turno]").first();
    await turno.click();
    await beto.getByLabel("Buscar o escribir un nombre").fill("Dr. Ficticio Dos");
    psql(`insert into public.mesa_anestesiologos (unidad_id, servicio_id, fecha, sala_id, turno, nombre, puesto_por)
          select distinct p.unidad_id, '${e.servicioId}'::uuid, p.fecha, p.sala_id, p.turno, 'Dra. Ficticia Uno', '${e.jefePersonal}'::uuid
            from public.programaciones_quirofano p where p.unidad_id = '${e.unidadId}' and p.fecha = '${e.dia(1)}'`);
    await beto.locator("[data-poner-nuevo]").click();
    await dejar(beto, "Dejar Dra. Ficticia Uno");
    // Era lo único de la hoja: se cierra y su renglón dice el de ahora.
    await expect(beto.locator("[data-hoja-anestesiologo]")).toHaveCount(0);
    await expect(turno).toContainText("Dra. Ficticia Uno", { timeout: 20_000 });

    await fila.click();
    await beto.locator("[data-poner-procedencia]").getByRole("button", { name: "En cama" }).click();
    await beto.getByLabel("Número de cama").fill("218");
    psql(
      `update public.cirugias_otros_servicios set procedencia = 'Externo' where unidad_id = '${e.unidadId}'`,
    );
    const cama = beto.getByLabel("Número de cama");
    await cama.press("Enter");
    // Escape hace lo mismo que la X.
    await expect(tarjetaDeChoque(beto)).toBeVisible();
    await beto.keyboard.press("Escape");
    await expect(tarjetaDeChoque(beto)).toHaveCount(0);
    await beto.waitForTimeout(1500);
    await expect(cama).toHaveValue("218");
    await cama.press("Enter");
    await dejar(beto, "Dejar Externo");
    await expect(beto.locator("[data-ficha-oficial]")).toContainText("Externo", {
      timeout: 20_000,
    });
    await expect(beto.getByLabel("Número de cama")).toHaveCount(0);

    await cerrar();
  });

  test(`${nombre}: en la mesa, dejar el código aparta, y cerrar y cancelar lo vuelve a leer`, async ({
    browser,
  }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const beto = paginas[1];
    await moderan(e);
    mesaAbierta(e);
    // Sin avisos en vivo: lo que se vea nuevo lo leyó la pantalla.
    await beto.routeWebSocket(/\/realtime\//, () => undefined);
    psql(`update public.cirugias set procedimiento_planeado_cie9 = null
           where id in ('${uuid(e.cx.pedro)}', '${uuid(e.cx.karla)}')`);
    const elegir = async (cx: string, d: number, servicio?: string) => {
      await beto.goto(`/quirofano/colegiada?semana=${e.lunes}&vista=dia&dia=${e.dia(d)}`);
      const mas = telefono
        ? beto.locator(`[data-qt-celda*="${e.sala3}"] [data-tipo="mas"]`).first()
        : beto.locator('button[data-libre][aria-label^="Sala 3, "]').first();
      await expect(mas).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(mas);
      await mas.click();
      const item = telefono
        ? beto.locator(`[data-item-cola='${cx}']`).first()
        : beto.locator(`li[data-ref="${cx}"] button.mesa-eli-t`);
      if (servicio && !telefono)
        await beto.getByRole("dialog").locator(".mesa-stab", { hasText: servicio }).click();
      await item.click();
      return item;
    };
    const captura = beto.locator("[data-mesa-codigo]");
    const guardar = captura.locator("[data-guardar-codigo]");

    // La X, Cancelar y otra vez Pedro: ya trae código y se aparta sin pedirlo.
    const pedro = await elegir(e.cx.pedro, 0);
    const complemento = await escribirCodigo(captura, "De Beto");
    ponerCodigoDeAna(e.cx.pedro);
    await guardar.click();
    // Con su hora, no solo «hace un momento».
    await expect(tarjetaDeChoque(beto).locator("[data-choque-renglon=ahora]")).toContainText(
      /\d\d:\d\d/,
    );
    await cerrarTarjeta(beto);
    await expect(complemento).toHaveValue("De Beto");
    expect(deCirugia(e.cx.pedro, "estado")).toBe("en_cola");
    await captura.getByRole("button", { name: "Cancelar" }).click();
    await beto.waitForTimeout(2500);
    if (!(await pedro.isVisible()))
      await beto.locator(`[data-qt-celda*="${e.sala3}"] [data-tipo="mas"]`).first().click();
    await pedro.click();
    await expect.poll(() => deCirugia(e.cx.pedro, "estado")).toBe("programada");
    expect(deCirugia(e.cx.pedro, CODIGO)).toBe("79.35 De Ana");

    // Dejar el de ahora: sigue y aparta sola, con ese.
    await elegir(e.cx.karla, 1);
    await escribirCodigo(captura, "De Beto");
    ponerCodigoDeAna(e.cx.karla);
    await guardar.click();
    await dejar(beto, "Dejar el de ahora");
    await expect.poll(() => deCirugia(e.cx.karla, "estado")).toBe("programada");
    expect(deCirugia(e.cx.karla, CODIGO)).toBe("79.35 De Ana");

    // La de otro servicio: solo se puede dejar el de ahora.
    deOtroServicio(e, e.cx.maria);
    await elegir(e.cx.maria, 2, "CG");
    await escribirCodigo(captura, "De Beto");
    ponerCodigoDeAna(e.cx.maria);
    await guardar.click();
    const t = tarjetaDeChoque(beto);
    await expect(t).toContainText("Es de otro servicio");
    await expect(t.getByRole("button", { name: /^Poner/ })).toHaveCount(0);
    await expect(t.locator("[data-choque-renglon=ahora]")).toContainText(/\d\d:\d\d/);
    await capturar(beto, `codigo-ajeno-${nombre}`);
    await dejar(beto, "Dejar el de ahora");
    await expect.poll(() => deCirugia(e.cx.maria, CODIGO)).toBe("79.35 De Ana");
    await cerrar();
  });

  test(`${nombre}: se pierde la respuesta al poner el código`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const beto = paginas[1];
    psql(
      `update public.cirugias set procedimiento_planeado_cie9 = null, diagnostico_cie10 = 'S42.2',
                 diagnostico_texto = 'Fractura de prueba' where id = '${uuid(e.cx.rosa)}'`,
    );
    const ficha = await abrirFicha(beto, e);
    await ficha.getByRole("button", { name: "Poner código" }).click();
    await escribirCodigo(ficha, "De Beto");
    const perder = async (ruta: Route) => {
      if (ruta.request().method() !== "POST" || !ruta.request().headers()["next-action"])
        return ruta.fallback();
      await ruta.fetch();
      return ruta.abort("connectionreset");
    };
    await beto.route("**/*", perder);
    await ficha.locator("[data-guardar-codigo]").click();
    await expect(ficha.getByRole("alert")).toHaveText(
      "Se cortó la conexión. Revisa si ya quedó antes de repetirlo.",
    );
    expect(deCirugia(e.cx.rosa, CODIGO)).toBe("81.52 De Beto");
    // Repetirlo no choca con lo suyo ni lo guarda dos veces.
    await beto.unroute("**/*", perder);
    await ficha.locator("[data-guardar-codigo]").click();
    await expect(ficha.locator("[data-ms-poner-codigo]")).toHaveCount(0);
    await expect(ficha).toContainText("81.52");
    await cerrar();
  });

  test(`${nombre}: quien modera sin ser jefe, en la programación oficial`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const ana = paginas[0];
    await moderan(e);
    sembrarOtra(e);
    const mod = await entrarModerador(browser, viewport, e);
    for (const p of [ana, mod.page]) await p.routeWebSocket(/\/realtime\//, () => undefined);
    const abrir = async (page: Page, ruta: string) => {
      await page.goto(`${ruta}/oficial?dia=${e.dia(1)}`);
      const fila = page.locator("[data-fila-oficial]", { hasText: "Paula Ficticia" });
      await expect(fila).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(fila);
      await fila.click();
      await page
        .locator("[data-poner-procedencia]")
        .getByRole("button", { name: "En cama" })
        .click();
      return page.getByLabel("Número de cama");
    };
    const procedencia = () =>
      psql(
        `select procedencia from public.cirugias_otros_servicios where unidad_id = '${e.unidadId}'`,
      );
    const ahora = (page: Page) => tarjetaDeChoque(page).locator("[data-choque-renglon=ahora]");
    let deAna = await abrir(ana, "/quirofano/colegiada");
    const deMod = await abrir(mod.page, "/colegiada/tablero");
    // Los dos veían «sin procedencia». Ana guarda; a quien modera se le dice cuál quedó y de quién.
    await deAna.fill("1");
    await deAna.press("Enter");
    await expect.poll(procedencia).toBe("Cama 1");
    await deMod.fill("9");
    await deMod.press("Enter");
    await expect(ahora(mod.page)).toContainText("Cama 1");
    await expect(ahora(mod.page)).toContainText(/hace/);
    expect(procedencia()).toBe("Cama 1");
    await capturar(mod.page, `modera-oficial-${nombre}`);
    await cerrarTarjeta(mod.page);
    await expect(deMod).toHaveValue("9");
    await deMod.press("Enter");
    await tarjetaDeChoque(mod.page).getByRole("button", { name: "Poner Cama 9" }).click();
    await expect.poll(procedencia).toBe("Cama 9");
    await expect(mod.page.locator("[data-ficha-oficial]")).toContainText("Cama 9");

    // Al revés: Ana, con la ficha abierta desde antes, ve que fue quien modera.
    psql(
      `update public.cirugias_otros_servicios set procedencia = null where unidad_id = '${e.unidadId}'`,
    );
    deAna = await abrir(ana, "/quirofano/colegiada");
    const otraVez = await abrir(mod.page, "/colegiada/tablero");
    await otraVez.fill("4");
    await otraVez.press("Enter");
    await expect.poll(procedencia).toBe("Cama 4");
    await deAna.fill("5");
    await deAna.press("Enter");
    await expect(ahora(ana)).toContainText("Cama 4");
    // «Dr. Prueba Dos a1b2c3» se dice «Dr. Dos».
    await expect(ahora(ana)).toContainText(`${mod.nombre.split(" ").at(-2)} ·`);
    await dejar(ana, "Dejar Cama 4");
    await expect(ana.locator("[data-ficha-oficial]")).toContainText("Cama 4", { timeout: 20_000 });
    expect(procedencia()).toBe("Cama 4");
    await mod.page.context().close();
    await cerrar();
  });
}
