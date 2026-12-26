import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import {
  cerrarTarjeta,
  entrarDosPersonas,
  sinEnVivo,
  tarjetaDeChoque,
  TAMANOS,
} from "./apoyo/dos-personas";
import {
  abrirCola,
  arrastrarRaton,
  capturar,
  chip,
  quieto,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { cajaVisible } from "./apoyo/caja-visible";
import { recortes } from "./apoyo/recortes";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, idDe, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Dos personas y el mismo dato de una cirugía (1362), en computadora y a 390 px, con el interruptor encendido solo en el
 * hospital de la prueba: el código, los donadores, el anestesiólogo y la procedencia. A quien llega después se le dice
 * qué quedó y lo suyo sigue a la vista; elige. Datos ficticios; todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });

const cirugia = (e: Escenario, que: string) =>
  psql(`select ${que} from public.cirugias where id = '${uuid(e.cx.rosa)}'`);
const tocar = async (page: Page, id: string) => {
  await expect(chip(page, id)).toBeVisible({ timeout: 30_000 });
  await esperarHidratacion(chip(page, id));
  await chip(page, id).click();
};

const tocarCola = async (page: Page) => {
  const pestana = page
    .locator("[data-ms-tira-cola='externa'], [data-ms-pestana='externa']")
    .first();
  await expect(pestana).toBeVisible({ timeout: 30_000 });
  await esperarHidratacion(pestana);
  await abrirCola(page, "externa");
};
/** El asa de un renglón: se levanta sin esperar y se suelta arriba del otro. */
const arrastrarDedo = async (page: Page, desde: Locator, hasta: Locator) => {
  const cdp = await page.context().newCDPSession(page);
  const tocarEn = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  const a = await cajaVisible(desde);
  const x = a.x + a.width / 2;
  const y = a.y + a.height / 2;
  await tocarEn("touchStart", x, y);
  await tocarEn("touchMove", x, y - 8);
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
  const b = await cajaVisible(hasta);
  for (let i = 1; i <= 12; i++) await tocarEn("touchMove", x, y + ((b.y + 5 - y) * i) / 12);
  await tocarEn("touchEnd");
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(0);
  await cdp.detach();
};

for (const [nombre, viewport] of TAMANOS) {
  test(`${nombre}: el código que otra persona ya puso`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    psql(`update public.cirugias set procedimiento_planeado_cie9 = null, diagnostico_cie10 = 'S42.2',
                 diagnostico_texto = 'Fractura de prueba' where id = '${uuid(e.cx.rosa)}'`);
    const abrir = async (page: Page, codigo: string, complemento: string) => {
      await page.goto(
        `/quirofano?vista=${viewport.width < 700 ? "dia" : "semana"}&fecha=${e.dia(1)}`,
      );
      await tocar(page, e.prog.rosa);
      const ficha = page.getByRole("dialog", { name: /Rosa May/ });
      await ficha.getByRole("button", { name: "Poner código" }).click();
      const op = ficha.locator("[data-codigo-operacion]");
      await op.getByRole("combobox").fill(codigo);
      await op.locator(`[role="option"][data-codigo="${codigo}"]`).first().click();
      const texto = op.getByRole("textbox", { name: /Complemento/ });
      await texto.fill(complemento);
      return { page, ficha, texto, guardar: ficha.locator("[data-guardar-codigo]") };
    };
    const [ana, beto] = await Promise.all([
      abrir(paginas[0], "79.35", "Hombro de Ana"),
      abrir(paginas[1], "81.52", "Hombro de Beto"),
    ]);
    await ana.guardar.click();
    await expect(ana.guardar).toHaveCount(0);
    await beto.guardar.click();
    const t = tarjetaDeChoque(beto.page);
    await expect(t.getByRole("heading", { name: "La operación ya tiene código" })).toBeVisible();
    await expect(t.locator("[data-choque-renglon=ahora]")).toContainText(
      "79.35 · Reducción abierta de fractura con fijación interna, fémur · Hombro de Ana",
    );
    await expect(t.locator("[data-choque-renglon=ahora]")).toContainText("hace un momento");
    await expect(t.locator("[data-choque-renglon=tuyo]")).toContainText(
      "81.52 · Sustitución parcial de cadera · Hombro de Beto",
    );
    // Los nombres largos caben: sin recortes ni desplazamiento.
    expect(await recortes(beto.page, "[data-prueba=choque-de-guardado]")).toEqual([]);
    expect(
      await t
        .locator("[data-desplazable]")
        .last()
        .evaluate((x) => x.scrollHeight - x.clientHeight),
    ).toBeLessThanOrEqual(1);
    await capturar(beto.page, `choque-codigo-${nombre}`);
    // La X no guarda nada, y lo escrito sigue.
    await cerrarTarjeta(beto.page);
    await expect(beto.texto).toHaveValue("Hombro de Beto");
    expect(cirugia(e, "procedimiento_planeado_texto")).toBe("Hombro de Ana");
    await beto.guardar.click();
    await tarjetaDeChoque(beto.page).getByRole("button", { name: "Poner el mío" }).click();
    await expect(beto.guardar).toHaveCount(0);
    expect(cirugia(e, "procedimiento_planeado_cie9 || ' ' || procedimiento_planeado_texto")).toBe(
      "81.52 Hombro de Beto",
    );
    await cerrar();
  });

  test(`${nombre}: donadores, anestesiólogo y procedencia`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const suplente = uuid(await idDe(e.servicioId, e.j.medicos[0]));
    psql(`insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
          select '${e.unidadId}', '${e.servicioId}', x, '${e.servicioId}'
            from unnest(array['${suplente}', '${e.jefePersonal}']::uuid[]) x on conflict do nothing`);

    // Donadores, en la mesa.
    const donadores = async (page: Page) => {
      await page.goto(`/quirofano/colegiada?semana=${e.lunes}&vista=dia&dia=${e.dia(1)}`);
      const suya = page.getByRole("button", { name: /R\.M\.K\./ }).first();
      await expect(suya).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(suya);
      await suya.click();
      const req = page.getByRole("dialog").locator("[data-requisitos]");
      await expect(req.getByRole("radio", { name: "0 donadores" })).toBeVisible();
      return req;
    };
    const [da, db] = await Promise.all(paginas.map(donadores));
    await da.getByRole("radio", { name: "2 donadores" }).click();
    const hay = () =>
      psql(
        `select coalesce(max(donadores), 0) from public.mesa_cirugia_datos where ref_id = '${uuid(e.cx.rosa)}'`,
      );
    await expect.poll(hay).toBe("2");
    const uno = db.getByRole("radio", { name: "1 donador" });
    await uno.click();
    const t = tarjetaDeChoque(paginas[1]);
    await expect(t.getByRole("heading", { name: "Los donadores ya cambiaron" })).toBeVisible();
    await capturar(paginas[1], `choque-donadores-${nombre}`);
    await t.getByRole("button", { name: "Dejar 2 donadores" }).click();
    await expect(db.getByRole("radio", { name: "2 donadores" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await uno.click();
    await expect.poll(hay).toBe("1");

    // Programación oficial: una de otro servicio, sin procedencia.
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
    const oficial = async (page: Page) => {
      await page.goto(`/quirofano/colegiada/oficial?dia=${e.dia(1)}`);
      const fila = page.locator("[data-fila-oficial]", { hasText: "Paula Ficticia" });
      await expect(fila).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(fila);
      return { page, fila, turno: page.locator("[data-anestesiologo-turno]").first() };
    };
    const [ana, beto] = await Promise.all(paginas.map(oficial));
    const escribir = async (p: { page: Page; turno: ReturnType<Page["locator"]> }, n: string) => {
      await p.turno.click();
      await p.page.getByLabel("Buscar o escribir un nombre").fill(n);
    };
    await escribir(ana, "Dra. Ficticia Uno");
    await escribir(beto, "Dr. Ficticio Dos");
    await ana.page.locator("[data-poner-nuevo]").click();
    await expect(ana.turno).toContainText("Dra. Ficticia Uno", { timeout: 20_000 });
    await beto.page.locator("[data-poner-nuevo]").click();
    const a = tarjetaDeChoque(beto.page);
    await expect(a.getByRole("heading", { name: "El anestesiólogo ya cambió" })).toBeVisible();
    await expect(a.locator("[data-choque-renglon=ahora]")).toContainText("Dra. Ficticia Uno");
    await capturar(beto.page, `choque-anestesiologo-${nombre}`);
    await cerrarTarjeta(beto.page);
    await expect(beto.page.getByLabel("Buscar o escribir un nombre")).toHaveValue(
      "Dr. Ficticio Dos",
    );
    await beto.page.locator("[data-poner-nuevo]").click();
    await a.getByRole("button", { name: "Poner Dr. Ficticio Dos" }).click();
    await expect(beto.turno).toContainText("Dr. Ficticio Dos", { timeout: 20_000 });

    for (const p of [ana, beto]) await p.fila.click();
    await ana.page
      .locator("[data-poner-procedencia]")
      .getByRole("button", { name: "Externo" })
      .click();
    await expect(ana.page.locator("[data-ficha-oficial]")).toContainText("Externo");
    await beto.page
      .locator("[data-poner-procedencia]")
      .getByRole("button", { name: "En cama" })
      .click();
    await beto.page.getByLabel("Número de cama").fill("218");
    await beto.page.getByLabel("Número de cama").press("Enter");
    const b = tarjetaDeChoque(beto.page);
    await expect(b.getByRole("heading", { name: "La procedencia ya cambió" })).toBeVisible();
    // Con la X, la cama escrita sigue aunque la ficha ya diga otra cosa; guardarla otra vez vuelve a preguntar.
    await cerrarTarjeta(beto.page);
    await expect(beto.page.getByLabel("Número de cama")).toHaveValue("218");
    await beto.page.getByLabel("Número de cama").press("Enter");
    await b.getByRole("button", { name: "Poner Cama 218" }).click();
    await expect(beto.page.locator("[data-ficha-oficial]")).toContainText("Cama 218");
    await expect
      .poll(() =>
        psql(
          `select procedencia from public.cirugias_otros_servicios where unidad_id = '${e.unidadId}'`,
        ),
      )
      .toBe("Cama 218");
    await cerrar();
  });

  test(`${nombre}: el orden de la cola que otra persona ya movió`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const guardado = () =>
      psql(`select coalesce(string_agg(cirugia_id::text, ',' order by posicion), '') from public.cola_orden
             where servicio_id = '${e.servicioId}' and cola = 'externa' and anulado_en is null`);
    const telefono = viewport.width < 700;
    const abrir = async (page: Page) => {
      await page.goto(`/quirofano?vista=${telefono ? "dia" : "semana"}&fecha=${e.dia(1)}`);
      if (telefono) {
        const boton = page.locator("[data-boton-por-programar]");
        await expect(boton).toBeVisible({ timeout: 30_000 });
        await esperarHidratacion(boton);
        await boton.click();
        await page.getByRole("dialog").locator("[data-ms-pestana='externa']").click();
      } else {
        await tocarCola(page);
        await page.locator("[data-ms-acomodar-boton]").click();
      }
      await quieto(page);
    };
    const enPantalla = (page: Page) =>
      page
        .locator("[data-ms-cola-item]:visible")
        .evaluateAll((l) => l.map((x) => x.getAttribute("data-ms-cola-item")!));
    /** Sube la segunda (o la tercera) al primer lugar. */
    const subir = async (page: Page, cual: number) => {
      const ids = await enPantalla(page);
      const fila = (id: string) => page.locator(`[data-ms-cola-item='${id}']:visible`);
      if (telefono)
        await arrastrarDedo(page, page.locator(`[data-ms-asa-de='${ids[cual]}']`), fila(ids[0]));
      else {
        const g = await arrastrarRaton(page, fila(ids[cual]), () => fila(ids[0]));
        const b = await cajaVisible(fila(ids[0]));
        await page.mouse.move(b.x + b.width / 2, b.y + 5, { steps: 4 });
        await g.soltar();
      }
      return [ids[cual], ...ids.filter((_, k) => k !== cual)];
    };
    // Sin avisos en vivo ni lectura de respaldo, Beto sigue viendo el orden de antes.
    await sinEnVivo(paginas[1]);
    await Promise.all(paginas.map(abrir));
    const deAna = await subir(paginas[0], 2);
    await expect.poll(guardado).toBe(deAna.join(","));
    const deBeto = await subir(paginas[1], 1);
    const t = tarjetaDeChoque(paginas[1]);
    await expect(t.getByRole("heading", { name: "El orden ya cambió" })).toBeVisible();
    expect(guardado()).toBe(deAna.join(","));
    await capturar(paginas[1], `choque-cola-${nombre}`);
    // Dejar el de Ana: se vuelve a leer y se ve el suyo.
    await t.getByRole("button", { name: "Dejar el de ahora" }).click();
    await expect.poll(() => enPantalla(paginas[1]), { timeout: 20_000 }).toEqual(deAna);
    expect(guardado()).toBe(deAna.join(","));
    // Ya visto, moverla no choca.
    await expect(t).toBeHidden();
    await quieto(paginas[1]);
    const otra = await subir(paginas[1], 1);
    await expect.poll(guardado).toBe(otra.join(","));
    await expect(t).toBeHidden();
    expect(deBeto).not.toEqual(deAna);
    await cerrar();
  });
}

for (const [nombre, viewport] of [
  ["1280", { width: 1280, height: 800 }],
  ["390", { width: 390, height: 844 }],
] as const)
  test(`${nombre}: donadores, apagado: se pierde la respuesta, otra persona los cambia y se repite`, async ({
    browser,
  }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, false);
    const suplente = uuid(await idDe(e.servicioId, e.j.medicos[0]));
    psql(`insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
          select '${e.unidadId}', '${e.servicioId}', x, '${e.servicioId}'
            from unnest(array['${suplente}', '${e.jefePersonal}']::uuid[]) x on conflict do nothing`);
    const hay = () =>
      psql(
        `select coalesce(max(donadores), 0) from public.mesa_cirugia_datos where ref_id = '${uuid(e.cx.rosa)}'`,
      );
    const [ana, beto] = paginas;
    await sinEnVivo(ana);
    const abrir = async (page: Page) => {
      await page.goto(`/quirofano/colegiada?semana=${e.lunes}&vista=dia&dia=${e.dia(1)}`);
      const suya = page.getByRole("button", { name: /R\.M\.K\./ }).first();
      await expect(suya).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(suya);
      await suya.click();
      const req = page.getByRole("dialog").locator("[data-requisitos]");
      await expect(req.getByRole("radio", { name: "0 donadores" })).toBeVisible();
      return req;
    };
    const da = await abrir(ana);
    const dos = da.getByRole("radio", { name: "2 donadores" });
    // La base guarda lo de Ana, pero la respuesta no llega.
    const perder = async (ruta: Route) => {
      if (!ruta.request().headers()["next-action"]) return ruta.fallback();
      await ruta.fetch();
      return ruta.abort("connectionreset");
    };
    await ana.route("**/*", perder);
    await dos.click();
    await expect.poll(hay).toBe("2");
    await expect(da.getByRole("alert")).toBeVisible();
    await ana.unroute("**/*", perder);
    const db = await abrir(beto);
    await db.getByRole("radio", { name: "1 donador" }).click();
    await expect.poll(hay).toBe("1");

    // Repite sin haberlo visto: no se guarda, y ya se ve lo de ahora.
    await dos.click();
    await expect(da.getByRole("alert")).toBeVisible();
    await expect(da.getByRole("radio", { name: "1 donador" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(hay()).toBe("1");
    // Volver a tocar guarda sobre lo de ahora.
    await dos.click();
    await expect.poll(hay).toBe("2");
    await expect(dos).toHaveAttribute("aria-checked", "true");
    await cerrar();
  });
