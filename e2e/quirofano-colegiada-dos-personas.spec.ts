import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { cerrarTarjeta, entrarDosPersonas, tarjetaDeChoque, TAMANOS } from "./apoyo/dos-personas";
import { uuid, type Escenario } from "./apoyo/mi-servicio-bloques";
import { elegirCon } from "./apoyo/recorte-quirofano";
import { abrirHospital, elegirNombre, escribirPin, sembrarHospital } from "./apoyo/entrada";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  darPin,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
} from "./apoyo/supabase";

/**
 * Dos personas y la misma junta de la colegiada (1466 y siguientes), con el interruptor encendido solo en el hospital de
 * la prueba: Ana, jefa, y Beto, su suplente y moderador, cada quien con su cuenta y su navegador. En lo mismo se dice qué
 * hay, quién y cuándo, y se elige; lo distinto se queda de los dos. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });

/** Con MS_CAPTURAS=<carpeta>. Estas pantallas tienen animaciones que no terminan: se espera un momento fijo. */
async function capturar(page: Page, nombre: string) {
  if (!process.env.MS_CAPTURAS) return;
  mkdirSync(process.env.MS_CAPTURAS, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${process.env.MS_CAPTURAS}/${nombre}.png` });
}
const renglon = (page: Page, cual: "ahora" | "tuyo") =>
  tarjetaDeChoque(page).locator(`[data-choque-renglon=${cual}]`);
/** Sin avisos en vivo, la pantalla sigue como se abrió. */
const sinEnVivo = (page: Page) => page.routeWebSocket(/\/realtime\//, () => undefined);

/** Los dos moderan la colegiada; la junta de la semana pasada, cerrada, y la de la que viene, en curso. */
async function entrarALaJunta(browser: Browser, viewport: { width: number; height: number }) {
  const x = await entrarDosPersonas(browser, viewport, true);
  const { e } = x;
  const beto = uuid(await idDe(e.servicioId, e.j.medicos[0]));
  psql(`insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id, nombrado_por)
        values ('${e.unidadId}', '${e.servicioId}', '${beto}', '${e.servicioId}', '${e.jefePersonal}')`);
  const ciclo = (dias: number, cerrada: boolean) =>
    uuid(
      psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en,
                                                 limite_en, cerrada_en, cerrada_por)
            select '${e.unidadId}', '${e.servicioId}', j.id, s, daterange(s, s + 7), t - interval '1 day', t,
                   t + interval '3 hours', ${cerrada ? `t + interval '1 hour', '${e.jefePersonal}'` : "null, null"}
              from public.colegiada_juntas j, (select '${e.lunes}'::date + (${dias}) as s) x,
                   (select now() - interval '${cerrada ? "8 days" : "5 minutes"}' as t) y
             where j.unidad_id = '${e.unidadId}' and j.quitada_en is null limit 1
            on conflict (unidad_id, junta_id, semana) do update
              set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en,
                  cerrada_en = excluded.cerrada_en, cerrada_por = excluded.cerrada_por
            returning id`),
    );
  return { ...x, pasado: ciclo(-7, true), actual: ciclo(0, false) };
}

const compromiso = (e: Escenario, cicloId: string, texto: string) =>
  uuid(
    psql(`insert into public.colegiada_compromisos (unidad_id, servicio_id, ciclo_id, responsable_servicio_hospital_id,
                                                    texto, para_fecha, general, anotado_por)
          select '${e.unidadId}', '${e.servicioId}', '${cicloId}', s.id, '${texto}', '${e.lunes}'::date - 3, true,
                 '${e.jefePersonal}'
            from public.servicios_hospital s where s.unidad_id = '${e.unidadId}' and s.abreviatura = 'BS'
                 and s.quitado_en is null
          returning id`),
  );

// La junta pasada se lleva en pantalla grande (quirofano-colegiada-mesa.md §3): no hay versión de teléfono.
test("computadora: un compromiso que otra persona ya revisó", async ({ browser }) => {
  const { e, paginas, pasado, cerrar } = await entrarALaJunta(browser, TAMANOS[0][1]);
  const id = compromiso(e, pasado, "Dos paquetes de sangre");
  const estado = () =>
    psql(`select k.estado || '|' || coalesce((k.revisado_por = '${e.jefePersonal}')::text, '-')
            from public.colegiada_compromisos k where k.id = '${id}'`);
  await sinEnVivo(paginas[1]);
  const [ana, beto] = await Promise.all(
    paginas.map(async (page) => {
      await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
      await page.locator('.mesa-pasos button[aria-label^="Paso 1:"]').click();
      await expect(page.locator(`[data-compromiso="${id}"]`)).toBeVisible();
      return page;
    }),
  );
  const boton = (page: Page, cual: "si" | "no") =>
    page.locator(`[data-compromiso="${id}"] [data-revision="${cual}"]`);

  await boton(ana, "si").click();
  await expect.poll(estado).toBe("cumplido|true");
  await boton(beto, "no").click();
  const t = tarjetaDeChoque(beto);
  await expect(t.getByRole("heading", { name: "Ese compromiso ya se revisó" })).toBeVisible();
  await expect(t).toContainText("Dos paquetes de sangre");
  await expect(renglon(beto, "ahora")).toContainText("Cumplido");
  await expect(renglon(beto, "tuyo")).toContainText("No cumplido");
  await expect(renglon(beto, "tuyo")).toContainText("Al abrir decía por revisar");
  await capturar(beto, "choque-compromiso-computadora");
  // La X tampoco guarda nada: se enseña cómo está ahora.
  await cerrarTarjeta(beto);
  await expect(boton(beto, "si")).toHaveAttribute("aria-pressed", "true");
  expect(estado()).toBe("cumplido|true");
  // Mientras tanto, Ana lo regresa a «por revisar» y lo vuelve a marcar.
  await boton(ana, "si").click();
  await expect.poll(estado).toBe("pendiente|-");
  await boton(beto, "no").click();
  await expect(renglon(beto, "ahora")).toContainText("Por revisar");
  await t.getByRole("button", { name: "Dejar por revisar" }).click();
  // Ya releyó: ninguno de los dos queda marcado.
  await expect(boton(beto, "no")).toHaveAttribute("aria-pressed", "false");
  await expect(boton(beto, "si")).toHaveAttribute("aria-pressed", "false");
  expect(estado()).toBe("pendiente|-");
  // Ya lo vio: ahora sí, lo suyo.
  await boton(beto, "no").click();
  await expect.poll(estado).toBe("no_cumplido|false");
  await expect(tarjetaDeChoque(beto)).toHaveCount(0);
  await cerrar();
});

for (const [nombre, viewport] of TAMANOS) {
  test(`${nombre}: el enlace de la semana y la foto del acta, solo los que se veían`, async ({
    browser,
  }) => {
    const { e, paginas, pasado, actual, cerrar } = await entrarALaJunta(browser, viewport);
    psql(`insert into public.colegiada_actas (unidad_id, servicio_id, ciclo_id, tipo, numero, contenido, corte_en, generada_por)
          values ('${e.unidadId}', '${e.servicioId}', '${pasado}', 'acta', '90/2026', '{}', now(), '${e.jefePersonal}')`);
    for (const p of paginas) await sinEnVivo(p);
    const abrir = async (page: Page) => {
      await page.goto("/configuracion/quirofano/colegiada");
      await expect(page.locator("[data-enlace-publico]")).toBeVisible({ timeout: 30_000 });
      return page;
    };
    const ana = await abrir(paginas[0]);
    const enlace = (page: Page) => page.locator("[data-enlace-publico]");
    const activo = (page: Page) => enlace(page).getByRole("switch", { name: "Enlace activo" });
    const url = async (page: Page) =>
      ((await enlace(page).locator(".ea-url").textContent()) ?? "").trim();
    const vigente = () =>
      psql(`select id || '|' || (creado_por = '${e.jefePersonal}') from privado.colegiada_enlaces
             where ciclo_id = '${actual}' and apagado_en is null`);
    const cambiar = async (page: Page) => {
      await enlace(page)
        .getByRole("button", { name: /Cambiar enlace/ })
        .click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Cambiar", exact: true })
        .click();
    };

    await activo(ana).click();
    await expect(activo(ana)).toBeChecked();
    const beto = await abrir(paginas[1]);
    const primero = await url(beto);
    expect(primero).toContain("/programacion/");
    // Ana lo cambia y comparte el nuevo; Beto cambia el que veía: no se apaga el de Ana.
    await cambiar(ana);
    await expect.poll(() => url(ana)).not.toBe(primero);
    const deAna = vigente();
    await cambiar(beto);
    const t = tarjetaDeChoque(beto);
    await expect(t.getByRole("heading", { name: "El enlace ya cambió" })).toBeVisible();
    await expect(renglon(beto, "ahora")).toContainText("Un enlace nuevo, activo");
    await expect(renglon(beto, "ahora")).toContainText(/hace un momento|min/);
    await expect(renglon(beto, "tuyo")).toContainText("Cambiar el enlace");
    await capturar(beto, `choque-enlace-${nombre}`);
    await cerrarTarjeta(beto);
    await expect.poll(() => url(beto)).toBe(await url(ana));
    expect(vigente()).toBe(deAna);
    await cambiar(ana);
    await expect.poll(vigente).not.toBe(deAna);
    const otroDeAna = vigente();
    await cambiar(beto);
    await t.getByRole("button", { name: "Dejar el de ahora" }).click();
    // Se enseña el de Ana, listo para copiarse.
    await expect.poll(() => url(beto)).toBe(await url(ana));
    expect(vigente()).toBe(otroDeAna);
    // Ya lo ve: lo apaga. Ana, que lo veía encendido, no crea otro sin saberlo.
    await activo(beto).click();
    await expect.poll(vigente).toBe("");
    await cambiar(ana);
    await expect(
      tarjetaDeChoque(ana).getByRole("heading", { name: "El enlace ya se apagó" }),
    ).toBeVisible();
    await tarjetaDeChoque(ana).getByRole("button", { name: "Crear uno nuevo" }).click();
    await expect.poll(vigente).toMatch(/\|true$/);

    // La foto del acta: Beto la veía vacía.
    const acta = (page: Page) => page.locator("[data-acta]");
    const subir = (page: Page, texto: string) =>
      elegirCon(acta(page).locator("[data-foto-acta]"), "pdf", {
        name: "acta.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(`%PDF-1.4\n% ${texto}\n%%EOF\n`),
      });
    const foto = () =>
      psql(`select (foto_subida_por = '${e.jefePersonal}')::text || '|' || foto_archivo_id
              from public.colegiada_actas where unidad_id = '${e.unidadId}' and foto_archivo_id is not null`);
    await subir(ana, "de Ana");
    await expect(acta(ana).getByRole("button", { name: "Ver foto" })).toBeVisible();
    const laDeAna = foto();
    expect(laDeAna).toMatch(/^true\|/);
    await subir(beto, "de Beto");
    await expect(t.getByRole("heading", { name: "El acta ya tiene foto" })).toBeVisible();
    await expect(t).toContainText("Acta núm. 90/2026");
    await capturar(beto, `choque-foto-${nombre}`);
    expect(foto()).toBe(laDeAna);
    await t.getByRole("button", { name: "Poner la mía" }).click();
    await expect(acta(beto).getByRole("button", { name: "Ver foto" })).toBeVisible();
    const laDeBeto = foto();
    expect(laDeBeto).toMatch(/^false\|/);
    // Ana quita la que veía: la de Beto se queda, y ahora la ve.
    await acta(ana).getByRole("button", { name: "Quitar", exact: true }).click();
    await expect(
      tarjetaDeChoque(ana).getByRole("heading", { name: "La foto del acta ya cambió" }),
    ).toBeVisible();
    await tarjetaDeChoque(ana).getByRole("button", { name: "Dejar la de ahora" }).click();
    expect(foto()).toBe(laDeBeto);
    await acta(ana).getByRole("button", { name: "Quitar", exact: true }).click();
    await expect.poll(foto).toBe("");
    await cerrar();
  });
}

/** Un médico de la colegiada, de Urología, con su PIN y su navegador, en su inicio. */
async function entrarUrologo(
  browser: Browser,
  e: Escenario,
  nombre: string,
  viewport: { width: number; height: number },
) {
  const id = uuid(
    psql(`with p as (
            insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
            values ('${e.unidadId}', '${e.servicioId}', 'colegiada_medico', '${nombre}')
            returning id, unidad_id, servicio_id, tipo)
          insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
          select id, unidad_id, servicio_id, tipo, 'Urología' from p returning personal_id`),
  );
  darPin(id, PIN_DE_PRUEBA);
  const ctx = await browser.newContext({
    viewport,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  ctx.setDefaultTimeout(15_000);
  // En el teléfono entra directo a la mesa; aquí se empieza en su inicio.
  await ctx.addInitScript(() => {
    if (location.origin !== "null") sessionStorage.setItem("colegiada:mesa-abierta", "1");
  });
  const page = await ctx.newPage();
  await abrirHospital(page, sembrarHospital(e.servicioId));
  await elegirNombre(page, nombre, nombre.split(" ").slice(-2).join(" "));
  await escribirPin(page, PIN_DE_PRUEBA);
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/colegiada$/);
  return { id, page };
}

for (const [nombre, viewport] of TAMANOS) {
  test(`${nombre}: días y horas de la junta, y moverla`, async ({ browser }) => {
    const { e, paginas, actual, cerrar } = await entrarALaJunta(browser, viewport);
    for (const p of paginas) await sinEnVivo(p);
    const [ana, beto] = await Promise.all(
      paginas.map(async (page) => {
        await page.goto("/configuracion/quirofano/colegiada");
        await expect(page.getByRole("heading", { name: "Juntas de la semana" })).toBeVisible({
          timeout: 30_000,
        });
        await esperarHidratacion(page.getByRole("button", { name: "Mover la junta" }));
        return page;
      }),
    );
    const junta = () =>
      psql(`select to_char(hora, 'HH24:MI') || '|' || to_char(limite_hora, 'HH24:MI') from public.colegiada_juntas
             where unidad_id = '${e.unidadId}' and quitada_en is null`);
    const campo = (page: Page, cual: string) => page.getByLabel(new RegExp(`^${cual}`));
    expect(junta()).toBe("12:00|15:00");

    // Datos distintos: se quedan los dos.
    await campo(ana, "Hora de la junta").selectOption("13:00");
    await expect.poll(junta).toBe("13:00|15:00");
    await campo(beto, "Hora límite para cerrar").selectOption("16:00");
    await expect.poll(junta).toBe("13:00|16:00");
    // El mismo: se dice qué hay y se elige.
    await campo(ana, "Hora de la junta").selectOption("11:00");
    await expect.poll(junta).toBe("11:00|16:00");
    await campo(beto, "Hora de la junta").selectOption("10:00");
    const t = tarjetaDeChoque(beto);
    await expect(t.getByRole("heading", { name: "La hora de la junta ya cambió" })).toBeVisible();
    await expect(renglon(beto, "ahora")).toContainText("11:00");
    await expect(renglon(beto, "tuyo")).toContainText("10:00");
    await expect(renglon(beto, "tuyo")).toContainText("Al abrir decía 13:00");
    await capturar(beto, `choque-junta-${nombre}`);
    await cerrarTarjeta(beto);
    await expect(campo(beto, "Hora de la junta")).toHaveValue("11:00");
    await campo(ana, "Hora de la junta").selectOption("09:00");
    await expect.poll(junta).toBe("09:00|16:00");
    await campo(beto, "Hora de la junta").selectOption("10:00");
    await expect(renglon(beto, "ahora")).toContainText("09:00");
    await t.getByRole("button", { name: "Dejar lo de ahora" }).click();
    await expect(campo(beto, "Hora de la junta")).toHaveValue("09:00");
    expect(junta()).toBe("09:00|16:00");

    // Mover la de esta semana: Beto tiene abierta la hoja con la hora de antes.
    const en = () =>
      psql(`select to_char(junta_en at time zone app.zona_horaria_unidad(unidad_id), 'HH24:MI')
              from public.colegiada_ciclos where id = '${actual}'`);
    const manana = psql(`select app.hoy_de_la_unidad('${e.unidadId}') + 1`);
    const mover = async (page: Page, hora: string) => {
      const hoja = page.getByRole("dialog", { name: "Mover la junta" });
      if (!(await hoja.isVisible()))
        await page.getByRole("button", { name: "Mover la junta" }).click();
      await hoja.getByLabel("Día").fill(manana);
      await hoja.getByLabel("Hora").fill(hora);
      return hoja;
    };
    await mover(beto, "10:15");
    await (await mover(ana, "09:15")).getByRole("button", { name: "Mover", exact: true }).click();
    await expect.poll(en).toBe("09:15");
    const hoja = await mover(beto, "10:15");
    await hoja.getByRole("button", { name: "Mover", exact: true }).click();
    await expect(t.getByRole("heading", { name: "La junta ya se movió" })).toBeVisible();
    await expect(renglon(beto, "ahora")).toContainText("Mañana a las 09:15");
    await expect(renglon(beto, "tuyo")).toContainText("Mañana a las 10:15");
    await capturar(beto, `choque-mover-junta-${nombre}`);
    // La X conserva lo elegido en la hoja; «Dejar…» la cierra.
    await cerrarTarjeta(beto);
    await expect(hoja.getByLabel("Hora")).toHaveValue("10:15");
    await hoja.getByRole("button", { name: "Mover", exact: true }).click();
    await t.getByRole("button", { name: "Dejar la de ahora" }).click();
    await expect(hoja).toBeHidden();
    expect(en()).toBe("09:15");
    // Con la hoja abierta otra vez, Ana la mueve de nuevo y Beto pone la suya.
    await mover(beto, "10:15");
    await (await mover(ana, "08:15")).getByRole("button", { name: "Mover", exact: true }).click();
    await expect.poll(en).toBe("08:15");
    await hoja.getByRole("button", { name: "Mover", exact: true }).click();
    await t.getByRole("button", { name: "Poner la mía" }).click();
    await expect.poll(en).toBe("10:15");
    await expect(hoja).toBeHidden();
    await cerrar();
  });

  test(`${nombre}: una pendiente que edita y quita otro médico del servicio`, async ({
    browser,
  }) => {
    const { e, cerrar } = await entrarALaJunta(browser, viewport);
    const eva = await entrarUrologo(browser, e, "Dra. Eva Ficticia Uno", viewport);
    const fer = await entrarUrologo(browser, e, "Dr. Fer Ficticio Dos", viewport);
    const id = uuid(
      psql(`insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por,
              paciente_nombre, nss, agregado, edad, diagnostico_cie10, diagnostico_texto, procedimiento_cie9,
              procedimiento_texto, cirujano_nombre, duracion_min, procedencia)
            select '${e.unidadId}', '${e.servicioId}', s.id, '${eva.id}', 'Paciente Ficticio Prueba', '9801468009',
                   '1F1970OR', 56, 'N20.0', 'Lito de prueba', '55.04', 'Con láser de prueba', 'Dr. Uno', 60, 'Externo'
              from public.servicios_hospital s where s.unidad_id = '${e.unidadId}' and s.abreviatura = 'URO'
                   and s.quitado_en is null returning id`),
    );
    const quedo = () =>
      psql(
        `select cirujano_nombre || '|' || duracion_min || '|' || estado from public.colegiada_pendientes where id = '${id}'`,
      );
    const editar = async (page: Page) => {
      await page.goto(`/colegiada/anotar?editar=${id}`);
      const emb = page.locator("[data-embudo-pendiente]");
      const siguiente = emb.locator("[data-siguiente]");
      await esperarHidratacion(siguiente);
      await siguiente.click();
      await expect(emb).toHaveAttribute("data-paso", "2");
      await siguiente.click();
      await expect(emb.getByRole("textbox", { name: "Cirujano" })).toHaveValue(/./);
      return emb;
    };
    const [deEva, deFer] = [await editar(eva.page), await editar(fer.page)];
    const guardar = (emb: typeof deEva) => emb.locator("[data-siguiente]").click();

    await deEva.getByRole("textbox", { name: "Cirujano" }).fill("Dra. Eva");
    await guardar(deEva);
    await expect(eva.page).toHaveURL(/\/colegiada$/);
    expect(quedo()).toBe("Dra. Eva|60|pendiente");
    // Fer cambia el tiempo de sala y el cirujano: solo el cirujano choca, y nada de lo escrito se borra.
    await deFer.getByRole("textbox", { name: "Cirujano" }).fill("Dr. Fer");
    await deFer
      .getByRole("group", { name: "Tiempo de sala" })
      .getByRole("button", { name: "1 h 30" })
      .click();
    await guardar(deFer);
    const t = tarjetaDeChoque(fer.page);
    await expect(t.getByRole("heading", { name: "El cirujano ya cambió" })).toBeVisible();
    await expect(renglon(fer.page, "ahora")).toContainText("Dra. Eva");
    await expect(renglon(fer.page, "tuyo")).toContainText("Dr. Fer");
    await capturar(fer.page, `choque-pendiente-${nombre}`);
    await expect(renglon(fer.page, "ahora")).toContainText(/\d{2}:\d{2}, hace/);
    // La X conserva lo escrito y no guarda; «Dejar…» suelta solo ese dato y guarda lo demás.
    await cerrarTarjeta(fer.page);
    await expect(deFer.getByRole("textbox", { name: "Cirujano" })).toHaveValue("Dr. Fer");
    expect(quedo()).toBe("Dra. Eva|60|pendiente");
    await guardar(deFer);
    await t.getByRole("button", { name: "Dejar lo de ahora" }).click();
    await expect(fer.page).toHaveURL(/\/colegiada$/);
    expect(quedo()).toBe("Dra. Eva|90|pendiente");

    // Eva la quita con la lista de antes: se le dice qué cambió.
    const quitar = async (page: Page) => {
      const directo = page.getByRole("button", { name: "Quitar Paciente Ficticio Prueba" });
      if (await directo.isVisible()) await directo.click();
      else {
        // En el teléfono se quita desde su detalle.
        await page.getByRole("button", { name: "Ver Paciente Ficticio Prueba" }).click();
        await page
          .getByRole("dialog", { name: "Paciente Ficticio Prueba" })
          .getByRole("button", { name: "Quitar", exact: true })
          .click();
      }
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Quitar", exact: true })
        .click();
    };
    await sinEnVivo(eva.page);
    await sinEnVivo(fer.page);
    await eva.page.goto("/colegiada");
    await esperarHidratacion(
      eva.page.getByRole("button", { name: "Ver Paciente Ficticio Prueba" }),
    );
    psql(
      `update public.colegiada_pendientes set duracion_min = 120, editada_por = '${fer.id}' where id = '${id}'`,
    );
    await quitar(eva.page);
    const q = tarjetaDeChoque(eva.page);
    await expect(q.getByRole("heading", { name: "Esa cirugía ya cambió" })).toBeVisible();
    await expect(renglon(eva.page, "ahora")).toContainText("Tiempo de sala: 2 h");
    await capturar(eva.page, `choque-quitar-pendiente-${nombre}`);
    await cerrarTarjeta(eva.page);
    expect(quedo()).toBe("Dra. Eva|120|pendiente");
    psql(`update public.colegiada_pendientes set duracion_min = 150 where id = '${id}'`);
    await quitar(eva.page);
    await expect(renglon(eva.page, "ahora")).toContainText("Tiempo de sala: 2 h 30 min");
    await q.getByRole("button", { name: "Dejar la cirugía" }).click();
    await expect(q).toBeHidden();
    expect(quedo()).toBe("Dra. Eva|150|pendiente");
    psql(`update public.colegiada_pendientes set duracion_min = 120 where id = '${id}'`);
    await quitar(eva.page);
    await q.getByRole("button", { name: "Quitarla", exact: true }).click();
    await expect.poll(quedo).toBe("Dra. Eva|120|quitada");
    // Otra persona la regresa y la vuelve a quitar: Eva ya no deshace lo que no es suyo.
    psql(`update public.colegiada_pendientes set estado = 'pendiente', quitada_en = null, quitada_por = null where id = '${id}';
          update public.colegiada_pendientes set estado = 'quitada', quitada_en = now(), quitada_por = '${fer.id}' where id = '${id}'`);
    await eva.page.getByRole("button", { name: "Deshacer" }).click();
    await expect(
      eva.page.getByRole("dialog").getByRole("heading", { name: "Ya no se puede deshacer" }),
    ).toBeVisible();
    expect(quedo()).toBe("Dra. Eva|120|quitada");
    // Lo propio, sí.
    psql(
      `update public.colegiada_pendientes set estado = 'pendiente', quitada_en = null, quitada_por = null where id = '${id}'`,
    );
    await fer.page.goto("/colegiada");
    await esperarHidratacion(
      fer.page.getByRole("button", { name: "Ver Paciente Ficticio Prueba" }),
    );
    await quitar(fer.page);
    await expect.poll(quedo).toBe("Dra. Eva|120|quitada");
    await fer.page.getByRole("button", { name: "Deshacer" }).click();
    await expect.poll(quedo).toBe("Dra. Eva|120|pendiente");
    await Promise.all([eva.page.context().close(), fer.page.context().close()]);
    await cerrar();
  });
}

for (const [nombre, viewport] of TAMANOS) {
  test(`${nombre}: los datos de una persona de la colegiada`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarALaJunta(browser, viewport);
    const id = uuid(
      psql(`with p as (
              insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
              values ('${e.unidadId}', '${e.servicioId}', 'colegiada_medico', 'Uróloga Ficticia Uno')
              returning id, unidad_id, servicio_id, tipo)
            insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
            select id, unidad_id, servicio_id, tipo, 'Urología' from p returning personal_id`),
    );
    const quedo = () =>
      psql(`select p.nombre_completo || '|' || coalesce(f.cargo, '-') || '|' || coalesce(f.correo, '-') || '|' || coalesce(f.envio_enlace, '-')
              from public.personal p left join public.colegiada_personas f on f.personal_id = p.id where p.id = '${id}'`);
    const [ana, beto] = await Promise.all(
      paginas.map(async (page) => {
        await sinEnVivo(page);
        await page.goto("/colegiada/personas");
        const renglon = page.locator(`#pe-${id}`);
        await expect(renglon).toBeVisible({ timeout: 30_000 });
        await esperarHidratacion(renglon);
        await renglon.click();
        return page;
      }),
    );
    const campo = (page: Page, cual: string) =>
      page.locator(".pe-editor").getByLabel(cual, { exact: true });
    const escribir = async (page: Page, cual: string, v: string) => {
      await campo(page, cual).fill(v);
      await campo(page, cual).press("Enter");
    };

    // Datos distintos: los dos. Ana enciende el correo; Beto, Telegram.
    await escribir(ana, "Cargo", "Jefa de Urología");
    await expect.poll(quedo).toBe("Uróloga Ficticia Uno|Jefa de Urología|-|ninguno");
    await escribir(beto, "Correo", "ficticia@ejemplo.mx");
    await expect
      .poll(quedo)
      .toBe("Uróloga Ficticia Uno|Jefa de Urología|ficticia@ejemplo.mx|ninguno");
    await expect(campo(beto, "Cargo")).toHaveValue("Jefa de Urología");
    await campo(ana, "Enviar por correo").click();
    await expect.poll(quedo).toMatch(/\|correo$/);
    await campo(beto, "Enviar por Telegram").click();
    await expect.poll(quedo).toMatch(/\|ambos$/);

    // El mismo nombre: la X conserva lo escrito y «Dejar…» enseña el de ahora.
    await escribir(ana, "Nombre", "Uróloga De Ana");
    await expect.poll(quedo).toMatch(/^Uróloga De Ana\|/);
    await escribir(beto, "Nombre", "Uróloga De Beto");
    const t = tarjetaDeChoque(beto);
    await expect(t.getByRole("heading", { name: "El nombre ya cambió" })).toBeVisible();
    await expect(renglon(beto, "ahora")).toContainText("Uróloga De Ana");
    await expect(renglon(beto, "ahora")).toContainText(/\d{2}:\d{2}, hace/);
    await expect(renglon(beto, "tuyo")).toContainText("Al abrir decía Uróloga Ficticia Uno");
    await capturar(beto, `choque-persona-${nombre}`);
    await cerrarTarjeta(beto);
    await expect(campo(beto, "Nombre")).toHaveValue("Uróloga De Beto");
    await escribir(beto, "Nombre", "Uróloga De Beto Dos");
    await t.getByRole("button", { name: "Dejar el de ahora" }).click();
    await expect(campo(beto, "Nombre")).toHaveValue("Uróloga De Ana");
    await expect(t).toHaveCount(0);
    expect(quedo()).toMatch(/^Uróloga De Ana\|/);
    // Con la pantalla de antes, poner el suyo.
    await escribir(ana, "Nombre", "Uróloga De Ana Tres");
    await expect.poll(quedo).toMatch(/^Uróloga De Ana Tres\|/);
    await escribir(beto, "Nombre", "Uróloga De Beto");
    await t.getByRole("button", { name: "Poner el mío" }).click();
    await expect.poll(quedo).toMatch(/^Uróloga De Beto\|/);
    await cerrar();
  });
}

/** A 1280 y a 390: «Dejar…» suelta solo lo que chocó y guarda lo demás; la X no guarda y conserva lo escrito. */
for (const [nombre, viewport] of [
  ["1280", { width: 1280, height: 800 }],
  ["390", { width: 390, height: 844 }],
] as const) {
  test(`${nombre}: en Personas, dejar un dato guarda lo demás que seguía escrito`, async ({
    browser,
  }) => {
    const { e, paginas, cerrar } = await entrarALaJunta(browser, viewport);
    const id = uuid(
      psql(`with p as (
              insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
              values ('${e.unidadId}', '${e.servicioId}', 'colegiada_medico', 'Uróloga Ficticia Uno')
              returning id, unidad_id, servicio_id, tipo)
            insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
            select id, unidad_id, servicio_id, tipo, 'Urología' from p returning personal_id`),
    );
    const quedo = () =>
      psql(`select concat_ws('|', p.nombre_completo, coalesce(f.cargo, '-'), coalesce(f.correo, '-'))
              from public.personal p left join public.colegiada_personas f on f.personal_id = p.id where p.id = '${id}'`);
    const [ana, beto] = await Promise.all(
      paginas.map(async (page) => {
        await sinEnVivo(page);
        await page.goto("/colegiada/personas");
        const fila = page.locator(`#pe-${id}`);
        await expect(fila).toBeVisible({ timeout: 30_000 });
        await esperarHidratacion(fila);
        await fila.click();
        return page;
      }),
    );
    const campo = (page: Page, cual: string) =>
      page.locator(".pe-editor").getByLabel(cual, { exact: true });
    const escribir = async (page: Page, cual: string, v: string) => {
      await campo(page, cual).fill(v);
      await campo(page, cual).press("Enter");
    };
    const t = tarjetaDeChoque(beto);
    await escribir(ana, "Nombre", "Uróloga De Ana");
    await expect.poll(quedo).toBe("Uróloga De Ana|-|-");
    await escribir(beto, "Nombre", "Uróloga De Beto");
    await expect(t).toContainText("El nombre ya cambió");
    await cerrarTarjeta(beto);
    await expect(campo(beto, "Nombre")).toBeEnabled();
    // Guardar otro dato vuelve a leer la ficha: lo escrito en el nombre sigue ahí, sin guardar.
    await escribir(beto, "Correo", "ficticia@ejemplo.mx");
    await expect.poll(quedo).toBe("Uróloga De Ana|-|ficticia@ejemplo.mx");
    await expect(campo(beto, "Nombre")).toBeEnabled();
    await expect(campo(beto, "Nombre")).toHaveValue("Uróloga De Beto");
    // El cargo choca; al dejar el de Ana se guarda el nombre que seguía escrito (ya nadie lo tiene cambiado).
    await escribir(ana, "Cargo", "Jefa");
    await expect.poll(quedo).toBe("Uróloga De Ana|Jefa|ficticia@ejemplo.mx");
    psql(`update public.personal set nombre_completo = 'Uróloga Ficticia Uno' where id = '${id}'`);
    await escribir(beto, "Cargo", "Jefa de Urología");
    await expect(t).toContainText("El cargo ya cambió");
    await t.getByRole("button", { name: "Dejar el de ahora" }).click();
    await expect.poll(quedo).toBe("Uróloga De Beto|Jefa|ficticia@ejemplo.mx");
    await expect(campo(beto, "Cargo")).toHaveValue("Jefa");
    await expect(campo(beto, "Nombre")).toHaveValue("Uróloga De Beto");
    await cerrar();
  });

  test(`${nombre}: la foto elegida para el acta sigue con la X, y no se sube dos veces`, async ({
    browser,
  }) => {
    const { e, paginas, pasado, cerrar } = await entrarALaJunta(browser, viewport);
    const actaId = uuid(
      psql(`insert into public.colegiada_actas (unidad_id, servicio_id, ciclo_id, tipo, numero, contenido, corte_en, generada_por)
            values ('${e.unidadId}', '${e.servicioId}', '${pasado}', 'acta', '91/2026', '{}', now(), '${e.jefePersonal}')
            returning id`),
    );
    for (const p of paginas) await sinEnVivo(p);
    const [ana, beto] = await Promise.all(
      paginas.map(async (page) => {
        await page.goto("/configuracion/quirofano/colegiada");
        const boton = page.locator("[data-foto-acta] button").first();
        await expect(boton).toBeVisible({ timeout: 30_000 });
        await esperarHidratacion(boton);
        return page;
      }),
    );
    const elegir = (page: Page, texto: string) =>
      elegirCon(page.locator("[data-foto-acta]"), "pdf", {
        name: `acta-${texto}.pdf`,
        mimeType: "application/pdf",
        buffer: Buffer.from(`%PDF-1.4\n% ${texto}\n%%EOF\n`),
      });
    /** «archivos|dados de baja|quién la puso». */
    const hay = () =>
      psql(`select concat_ws('|', count(*), count(x.anulado_en),
                     (select (a.foto_subida_por = '${e.jefePersonal}')::text from public.colegiada_actas a where a.id = '${actaId}'))
              from public.archivos x where x.recurso_id = '${actaId}'`);
    await elegir(ana, "ana");
    await expect.poll(hay).toBe("1|0|true");
    // Beto la veía vacía: se le dice antes de subir nada. Con la X, la suya sigue lista.
    await elegir(beto, "beto");
    const t = tarjetaDeChoque(beto);
    const lista = beto.locator("[data-foto-elegida]");
    await expect(t).toContainText("El acta ya tiene foto");
    expect(hay()).toBe("1|0|true");
    await cerrarTarjeta(beto);
    await expect(lista).toContainText("acta-beto.pdf");
    await expect(lista).toContainText("Sin guardar");
    await expect(beto.locator("[data-acta]")).toContainText("Subida el");
    await capturar(beto, `foto-elegida-${nombre}`);
    expect(hay()).toBe("1|0|true");
    // Al ponerla, Ana la cambia otra vez justo después de que sube: ya está arriba y no se vuelve a subir.
    let subidas = 0;
    await beto.route("**/storage/v1/object/upload/sign/**", async (ruta) => {
      subidas += 1;
      psql(`update public.colegiada_actas set foto_subida_en = now() where id = '${actaId}'`);
      await ruta.continue();
    });
    await lista.getByRole("button", { name: "Guardar foto" }).click();
    await t.getByRole("button", { name: "Poner la mía" }).click();
    await expect.poll(() => subidas).toBe(1);
    await expect(t).toContainText("El acta ya tiene foto");
    expect(hay()).toBe("2|0|true");
    await cerrarTarjeta(beto);
    await lista.getByRole("button", { name: "Guardar foto" }).click();
    await expect(t).toContainText("El acta ya tiene foto");
    // «Dejar…»: se queda la de Ana y el archivo de Beto se da de baja.
    await t.getByRole("button", { name: "Dejar la de ahora" }).click();
    await expect(lista).toHaveCount(0);
    await expect.poll(hay).toBe("2|1|true");
    expect(subidas).toBe(1);
    await cerrar();
  });
}

test("computadora: dos compromisos seguidos; dejar uno guarda el otro", async ({ browser }) => {
  const { e, paginas, pasado, actual, cerrar } = await entrarALaJunta(browser, {
    width: 1280,
    height: 800,
  });
  const beto = paginas[1];
  const uno = compromiso(e, pasado, "Dos paquetes de sangre");
  const otro = compromiso(e, pasado, "Una charola de prueba");
  const estado = (id: string) =>
    psql(`select estado from public.colegiada_compromisos where id = '${id}'`);
  await sinEnVivo(beto);
  await beto.goto(`/quirofano/colegiada?semana=${e.lunes}`);
  await beto.locator('.mesa-pasos button[aria-label^="Paso 1:"]').click();
  const boton = (id: string, cual: "si" | "no") =>
    beto.locator(`[data-compromiso="${id}"] [data-revision="${cual}"]`);
  await expect(boton(otro, "si")).toBeVisible();
  psql(`update public.colegiada_compromisos set estado = 'cumplido', revisado_por = '${e.jefePersonal}', revisado_en = now(),
           revisado_en_ciclo_id = '${actual}'
         where id = '${uno}'`);
  // Los dos toques van antes de que la base conteste.
  await beto.evaluate(
    async ([a, b]) => {
      for (const [id, cual] of [
        [a, "no"],
        [b, "si"],
      ]) {
        document
          .querySelector<HTMLButtonElement>(`[data-compromiso="${id}"] [data-revision="${cual}"]`)!
          .click();
        await new Promise((listo) => setTimeout(listo));
      }
    },
    [uno, otro],
  );
  await expect(tarjetaDeChoque(beto)).toContainText("Dos paquetes de sangre");
  await tarjetaDeChoque(beto).getByRole("button", { name: "Dejar cumplido" }).click();
  await expect.poll(() => estado(otro)).toBe("cumplido");
  await expect(boton(uno, "si")).toHaveAttribute("aria-pressed", "true");
  await expect(boton(otro, "si")).toHaveAttribute("aria-pressed", "true");
  expect(estado(uno)).toBe("cumplido");
  await cerrar();
});
