import { mkdirSync } from "node:fs";
import { expect as esperar, test, type Page, type Route } from "@playwright/test";
import { colaAMano } from "./apoyo/cola-a-mano";
import { cerrarTarjeta, entrarDosPersonas, sinEnVivo, tarjetaDeChoque } from "./apoyo/dos-personas";
import { chip, uuid, type Escenario } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Ana guarda y se pierde la respuesta; Beto cambia ese mismo dato; Ana, sin haberlo visto, repite lo mismo en la misma
 * hoja (1367 y 1478). Se le dice qué hay y de quién, y elige: antes se le contestaba «listo». La ficha, un código, los
 * requisitos, la cola y los ajustes de una sala, a 1280 y a 390 px; también con el interruptor apagado. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });

/** Cada guardado va a la base y vuelve: con la máquina cargada, 5 s no alcanzan. */
const expect = esperar.configure({ timeout: 15_000 });

const SE_CORTO = "Se cortó la conexión. Revisa si ya quedó antes de repetirlo.";
const deRosa = (e: Escenario, que: string) =>
  psql(`select ${que} from public.cirugias where id = '${uuid(e.cx.rosa)}'`);
const renglon = (page: Page, cual: "ahora" | "tuyo") =>
  tarjetaDeChoque(page).locator(`[data-choque-renglon=${cual}]`);
const elegir = async (page: Page, nombre: string) => {
  await tarjetaDeChoque(page).getByRole("button", { name: nombre, exact: true }).click();
  await expect(tarjetaDeChoque(page)).toHaveCount(0);
};

/** Con MS_CAPTURAS=<carpeta>. Los ajustes tienen animaciones que no terminan: se espera un momento fijo. */
async function capturar(page: Page, nombre: string) {
  if (!process.env.MS_CAPTURAS) return;
  mkdirSync(process.env.MS_CAPTURAS, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${process.env.MS_CAPTURAS}/${nombre}.png` });
}
/** Lo que se guarda llega a la base, pero nada de lo que contesta llega a la pantalla. */
async function sinRespuesta(page: Page, hacer: () => Promise<unknown>) {
  const perder = async (ruta: Route) => {
    if (ruta.request().method() !== "POST" || !ruta.request().headers()["next-action"])
      return ruta.fallback();
    // Una lectura de fondo puede seguir en camino cuando vuelve la señal.
    await ruta.fetch().catch(() => undefined);
    await ruta.abort("connectionreset").catch(() => undefined);
  };
  await page.route("**/*", perder);
  await hacer();
  await page.unroute("**/*", perder);
}

for (const [nombre, viewport] of [
  ["1280", { width: 1280, height: 800 }],
  ["390", { width: 390, height: 844 }],
] as const) {
  const telefono = viewport.width < 700;
  const abrirFicha = async (page: Page, e: Escenario) => {
    await page.goto(`/quirofano?vista=${telefono ? "dia" : "semana"}&fecha=${e.dia(1)}`);
    await expect(chip(page, e.prog.rosa)).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(chip(page, e.prog.rosa));
    await chip(page, e.prog.rosa).click();
    return page.getByRole("dialog", { name: /Rosa May/ });
  };

  /** Ana pone 2 donadores en la mesa y no le llega la respuesta; alguien los deja en 1; Ana repite y elige. */
  const donadores = async (ana: Page, e: Escenario, cambiar: () => Promise<void>) => {
    const hay = () =>
      psql(
        `select coalesce(max(donadores), 0) from public.mesa_cirugia_datos where ref_id = '${uuid(e.cx.rosa)}'`,
      );
    const dos = (await requisitos(ana, e)).getByRole("radio", { name: "2 donadores" });
    await sinRespuesta(ana, async () => {
      await dos.click();
      await expect(dos).toHaveAttribute("aria-checked", "false", { timeout: 20_000 });
      await expect.poll(hay).toBe("2");
    });
    await cambiar();
    await expect.poll(hay).toBe("1");
    await dos.click();
    await expect(renglon(ana, "ahora")).toContainText("1 donador");
    await expect(renglon(ana, "ahora")).toContainText(/hace/);
    expect(hay()).toBe("1");
    await elegir(ana, "Poner 2 donadores");
    await expect.poll(hay).toBe("2");
    await expect(dos).toHaveAttribute("aria-checked", "true");
  };
  const requisitos = async (page: Page, e: Escenario) => {
    await page.goto(`/quirofano/colegiada?semana=${e.lunes}&vista=dia&dia=${e.dia(1)}`);
    const suya = page.getByRole("button", { name: /R\.M\.K\./ }).first();
    await expect(suya).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(suya);
    await suya.click();
    const req = page.getByRole("dialog").locator("[data-requisitos]");
    await expect(req.getByRole("radio", { name: "0 donadores" })).toBeVisible();
    return req;
  };

  test(`${nombre}: los donadores`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const [ana, beto] = paginas;
    await sinEnVivo(ana);
    await donadores(ana, e, async () =>
      (await requisitos(beto, e)).getByRole("radio", { name: "1 donador" }).click(),
    );
    await cerrar();
  });

  test(`${nombre}: las notas de la ficha`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    psql(`update public.cirugias set notas = null where id = '${uuid(e.cx.rosa)}'`);
    const abrir = async (page: Page) => {
      const ficha = await abrirFicha(page, e);
      const mas = ficha.locator("[data-ms-mas-datos]");
      if (await mas.isVisible()) await mas.click();
      await ficha.locator("[data-ms-cambiar-datos]").click();
      return {
        page,
        ficha,
        notas: ficha.getByRole("textbox", { name: "Notas" }),
        guardar: ficha.locator("[data-ms-guardar-datos]"),
      };
    };
    for (const p of paginas) await sinEnVivo(p);
    const ana = await abrir(paginas[0]);
    await ana.notas.fill("Nota de Ana");
    await sinRespuesta(ana.page, async () => {
      await ana.guardar.click();
      await expect(ana.ficha.getByRole("alert")).toHaveText(SE_CORTO, { timeout: 20_000 });
    });
    expect(deRosa(e, "notas")).toBe("Nota de Ana");
    const beto = await abrir(paginas[1]);
    await expect(beto.notas).toHaveValue("Nota de Ana");
    await beto.notas.fill("Nota de Beto");
    await beto.guardar.click();
    await expect.poll(() => deRosa(e, "notas")).toBe("Nota de Beto");

    // La hoja sigue abierta con lo suyo; al repetirlo, la tarjeta de siempre.
    await expect(ana.notas).toHaveValue("Nota de Ana");
    await ana.guardar.click();
    await expect(renglon(ana.page, "ahora")).toContainText("Nota de Beto");
    await expect(renglon(ana.page, "ahora")).toContainText(/hace/);
    await expect(renglon(ana.page, "tuyo")).toContainText("Nota de Ana");
    await capturar(ana.page, `repetir-notas-${nombre}`);
    await cerrarTarjeta(ana.page);
    await expect(ana.notas).toHaveValue("Nota de Ana");
    expect(deRosa(e, "notas")).toBe("Nota de Beto");
    // Tras la X, vuelve a preguntar; y «Poner…» sí guarda.
    await ana.guardar.click();
    await elegir(ana.page, "Poner solo el mío");
    await expect.poll(() => deRosa(e, "notas")).toBe("Nota de Ana");
    await expect(ana.notas).toHaveCount(0);

    // Beto lo regresa justo a como Ana lo veía al abrir: también se le dice, y «Poner…» guarda.
    const otra = await abrir(paginas[0]);
    await otra.notas.fill("Otra de Ana");
    await sinRespuesta(otra.page, async () => {
      await otra.guardar.click();
      await expect(otra.ficha.getByRole("alert")).toHaveText(SE_CORTO, { timeout: 20_000 });
    });
    expect(deRosa(e, "notas")).toBe("Otra de Ana");
    psql(`update public.cirugias set notas = 'Nota de Ana' where id = '${uuid(e.cx.rosa)}'`);
    await otra.guardar.click();
    await expect(renglon(otra.page, "ahora")).toContainText("Nota de Ana");
    await elegir(otra.page, "Poner solo el mío");
    await expect.poll(() => deRosa(e, "notas")).toBe("Otra de Ana");
    await cerrar();
  });

  test(`${nombre}: el código de una cirugía`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    psql(`update public.cirugias set procedimiento_planeado_cie9 = null, diagnostico_cie10 = 'S42.2',
                 diagnostico_texto = 'Fractura de prueba' where id = '${uuid(e.cx.rosa)}'`);
    const abrir = async (page: Page, codigo: string, texto: string) => {
      await sinEnVivo(page);
      const ficha = await abrirFicha(page, e);
      await ficha.getByRole("button", { name: "Poner código" }).click();
      const op = ficha.locator("[data-codigo-operacion]");
      await op.getByRole("combobox").fill(codigo);
      await op.locator(`[role="option"][data-codigo="${codigo}"]`).first().click();
      const complemento = op.getByRole("textbox", { name: /Complemento/ });
      await complemento.fill(texto);
      return { page, ficha, complemento, guardar: ficha.locator("[data-guardar-codigo]") };
    };
    const ana = await abrir(paginas[0], "79.35", "De Ana");
    const beto = await abrir(paginas[1], "81.52", "De Beto");
    const hay = () =>
      deRosa(e, "procedimiento_planeado_cie9 || ' ' || procedimiento_planeado_texto");
    await sinRespuesta(ana.page, async () => {
      await ana.guardar.click();
      await expect(ana.ficha.getByRole("alert")).toHaveText(SE_CORTO, { timeout: 20_000 });
    });
    expect(hay()).toBe("79.35 De Ana");
    await beto.guardar.click();
    await elegir(beto.page, "Poner el mío");
    await expect.poll(hay).toBe("81.52 De Beto");

    await ana.guardar.click();
    await expect(renglon(ana.page, "ahora")).toContainText("De Beto");
    await expect(renglon(ana.page, "ahora")).toContainText(/hace/);
    await capturar(ana.page, `repetir-codigo-${nombre}`);
    await cerrarTarjeta(ana.page);
    await expect(ana.complemento).toHaveValue("De Ana");
    await ana.guardar.click();
    await elegir(ana.page, "Dejar el de ahora");
    await expect(ana.ficha.locator("[data-ms-poner-codigo]")).toHaveCount(0);
    await expect(ana.ficha).toContainText("De Beto");
    expect(hay()).toBe("81.52 De Beto");
    await cerrar();
  });

  test(`${nombre}: el orden de la cola`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const [ana, beto] = paginas;
    const { guardado, abrir, subir } = colaAMano(e, telefono);
    await sinEnVivo(ana);
    await abrir(ana);
    let deAna: string[] = [];
    await sinRespuesta(ana, async () => {
      deAna = await subir(ana, 2);
      await expect(ana.getByText(SE_CORTO).first()).toBeVisible({ timeout: 20_000 });
      expect(guardado()).toBe(deAna.join(","));
      // Ana sigue sin señal mientras Beto la acomoda.
      await abrir(beto);
      const deBeto = await subir(beto, 1);
      await expect.poll(guardado).toBe(deBeto.join(","));
    });
    const deBeto = guardado().split(",");
    expect(deBeto).not.toEqual(deAna);

    // Sigue viendo la cola de antes: la acomoda igual.
    expect(await subir(ana, 2)).toEqual(deAna);
    await expect(
      tarjetaDeChoque(ana).getByRole("heading", { name: "El orden ya cambió" }),
    ).toBeVisible();
    await expect(renglon(ana, "ahora")).toContainText(/hace/);
    expect(guardado()).toBe(deBeto.join(","));
    await capturar(ana, `repetir-cola-${nombre}`);
    await elegir(ana, "Poner el mío");
    await expect.poll(guardado).toBe(deAna.join(","));
    await cerrar();
  });

  test(`${nombre}: los ajustes de una sala`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const [ana, beto] = paginas;
    const sh = (a: string) =>
      uuid(
        psql(`select id from public.servicios_hospital where unidad_id = '${e.unidadId}'
               and upper(abreviatura) = '${a}' and quitado_en is null`),
      );
    psql(`update public.salas set opera_fin_de_semana = true, admite = 'lista' where id = '${e.sala3}';
          insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
          select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', x from unnest(array['${sh("CG")}', '${sh("URO")}', '${e.sh}']::uuid[]) x;
          insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
          select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', d, 'matutino', 'colegiada' from generate_series(1, 7) d
          on conflict (unidad_id, sala_id, dia_semana, turno) do update set asignacion = 'colegiada'`);
    await sinEnVivo(ana);
    const sala = (page: Page) =>
      page
        .locator("article[data-sala]")
        .filter({ has: page.locator('[data-dia="6"]') })
        .nth(2);
    const abrir = async (page: Page) => {
      await page.goto("/configuracion/quirofano/salas");
      await expect(page.getByRole("heading", { name: "Horario del hospital" })).toBeVisible({
        timeout: 30_000,
      });
      await esperarHidratacion(sala(page).locator("button").first());
      const boton = sala(page).locator("[data-abrir-sala]");
      if (await boton.isVisible()) await boton.click();
    };
    const enSala = (que: string) =>
      psql(`select ${que} from public.salas s where s.id = '${e.sala3}'`);
    const SIN_SABER = "No sabemos si se guardó; revísalo antes de repetir.";

    // El nombre: la hoja sigue abierta.
    const renombrar = async (page: Page, n: string) => {
      const lapiz = sala(page).getByRole("button", { name: /^Cambiar el nombre de la/ });
      if (await lapiz.isVisible()) await lapiz.click();
      else await sala(page).locator("[data-renombrar-sala]").click();
      const hoja = page.getByRole("dialog", { name: "Nombre de la sala" });
      await hoja.getByLabel("Nombre de la sala").fill(n);
      return { hoja, guardar: () => hoja.getByRole("button", { name: "Guardar" }).click() };
    };
    await abrir(ana);
    const deAna = await renombrar(ana, "Sala de Ana");
    await sinRespuesta(ana, async () => {
      await deAna.guardar();
      await expect(deAna.hoja).toContainText(SE_CORTO);
    });
    expect(enSala("nombre")).toBe("Sala de Ana");
    await abrir(beto);
    const deBeto = await renombrar(beto, "Sala de Beto");
    await deBeto.guardar();
    await expect.poll(() => enSala("nombre")).toBe("Sala de Beto");
    await deAna.guardar();
    await expect(renglon(ana, "ahora")).toContainText("Sala de Beto");
    await expect(renglon(ana, "ahora")).toContainText(/hace/);
    await capturar(ana, `repetir-nombre-${nombre}`);
    await elegir(ana, "Poner el mío");
    await expect.poll(() => enSala("nombre")).toBe("Sala de Ana");
    await expect(deAna.hoja).toBeHidden();

    // Una lista: el turno que Ana cerró y Beto volvió a abrir. El otro que cerró Beto se queda.
    const turno = (page: Page, dia: number) =>
      sala(page).locator(`[data-dia="${dia}"][data-turno="matutino"]`);
    const abre = (dia: number) =>
      enSala(`(select x.asignacion <> 'sin_turno' from public.sala_semana_tipo x
                where x.sala_id = s.id and x.dia_semana = ${dia} and x.turno = 'matutino')`);
    await abrir(ana);
    await sinRespuesta(ana, async () => {
      await turno(ana, 6).click();
      await expect(ana.getByText(SIN_SABER).first()).toBeVisible();
      expect(abre(6)).toBe("f");
      // Ana sigue sin señal: su pantalla no se vuelve a leer.
      await abrir(beto);
      await turno(beto, 6).click();
      await expect.poll(() => abre(6)).toBe("t");
      await turno(beto, 7).click();
      await expect.poll(() => abre(7)).toBe("f");
    });
    await turno(ana, 6).click();
    await expect(renglon(ana, "ahora")).toContainText("Abierto");
    await expect(renglon(ana, "ahora")).toContainText(/hace/);
    await capturar(ana, `repetir-turno-${nombre}`);
    await elegir(ana, "Cerrarlo");
    await expect.poll(() => abre(6)).toBe("f");
    expect(abre(7)).toBe("f");

    // Los servicios de la sala: Ana quita uno; Beto lo regresa y agrega otro, que se queda.
    const usan = () =>
      enSala(`case when s.admite = 'todos' then 'todos' else (select string_agg(upper(h.abreviatura), ' ' order by upper(h.abreviatura))
                from public.sala_servicios_permitidos p join public.servicios_hospital h on h.id = p.servicio_hospital_id
               where p.sala_id = s.id and p.anulado_en is null) end`);
    const siglas = (page: Page, a: string) =>
      sala(page).getByRole("button", { name: new RegExp(`^${a} \\(`, "i") });
    await abrir(ana);
    const todos = usan().split(" ");
    await sinRespuesta(ana, async () => {
      await siglas(ana, "CG").click();
      await expect(ana.getByText(SIN_SABER).first()).toBeVisible();
      expect(usan()).toBe(todos.filter((x) => x !== "CG").join(" "));
      await abrir(beto);
      await siglas(beto, "CG").click();
      await expect.poll(usan).toBe(todos.join(" "));
      await siglas(beto, "GyO").click();
      await expect.poll(usan).toBe([...todos, "GYO"].sort().join(" "));
    });
    await siglas(ana, "CG").click();
    await expect(renglon(ana, "ahora")).toContainText("CG");
    await elegir(ana, "Poner lo mío");
    await expect.poll(usan).toBe([...todos.filter((x) => x !== "CG"), "GYO"].sort().join(" "));

    // Cerrar una fecha: antes, sin respuesta, la hoja se cerraba diciendo que ya estaba cerrada.
    await sala(ana).getByRole("button", { name: "Cerrar un día" }).click();
    const hoja = ana.getByRole("dialog", { name: "Cerrar por fecha" });
    await hoja.getByLabel("Fecha").fill(e.dia(20));
    await hoja.getByLabel("Motivo").fill("Fumigación");
    const cerrarDia = hoja.getByRole("button", { name: "Cerrar ese día" });
    await sinRespuesta(ana, async () => {
      await cerrarDia.click();
      await expect(hoja.getByRole("alert")).toHaveText(SE_CORTO);
    });
    const cierres = () =>
      enSala(`(select coalesce(string_agg(x.motivo, ','), '') from public.sala_excepciones x
                where x.sala_id = s.id and x.fecha = '${e.dia(20)}' and x.anulada_en is null)`);
    expect(cierres()).toBe("Fumigación");
    await abrir(beto);
    await sala(beto)
      .getByRole("button", { name: /^Quitar el cierre/ })
      .click();
    await expect.poll(cierres).toBe("");
    await cerrarDia.click();
    await expect(renglon(ana, "ahora")).toContainText("Ya no está cerrada");
    await capturar(ana, `repetir-cierre-${nombre}`);
    await elegir(ana, "Poner el mío");
    await expect.poll(cierres).toBe("Fumigación");
    await expect(hoja).toBeHidden();
    await cerrar();
  });

  test(`${nombre}: con el interruptor apagado tampoco dice «listo»`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, false);
    const [ana] = paginas;
    await sinEnVivo(ana);

    // La ficha: el rechazo por versión de siempre, y la hoja sigue abierta con lo escrito.
    psql(`update public.cirugias set notas = null where id = '${uuid(e.cx.rosa)}'`);
    const ficha = await abrirFicha(ana, e);
    const mas = ficha.locator("[data-ms-mas-datos]");
    if (await mas.isVisible()) await mas.click();
    await ficha.locator("[data-ms-cambiar-datos]").click();
    const notas = ficha.getByRole("textbox", { name: "Notas" });
    await notas.fill("Nota de Ana");
    const guardar = ficha.locator("[data-ms-guardar-datos]");
    await sinRespuesta(ana, async () => {
      await guardar.click();
      await expect(ficha.getByRole("alert")).toHaveText(SE_CORTO, { timeout: 20_000 });
    });
    expect(deRosa(e, "notas")).toBe("Nota de Ana");
    psql(`update public.cirugias set notas = 'Nota de Beto' where id = '${uuid(e.cx.rosa)}'`);
    await guardar.click();
    await expect(ficha.getByRole("alert")).toContainText("Cambió mientras tanto", {
      timeout: 20_000,
    });
    await expect(notas).toHaveValue("Nota de Ana");
    expect(deRosa(e, "notas")).toBe("Nota de Beto");

    // Un ajuste que nunca llevó versión: la misma tarjeta que encendido, y «Poner el mío» guarda.
    await ana.goto("/configuracion/quirofano/salas");
    const sala = ana.locator('article[data-sala="Sala 3"]');
    await expect(sala).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(sala.locator("button").first());
    const boton = sala.locator("[data-abrir-sala]");
    if (await boton.isVisible()) await boton.click();
    const lapiz = sala.getByRole("button", { name: /^Cambiar el nombre de la/ });
    if (await lapiz.isVisible()) await lapiz.click();
    else await sala.locator("[data-renombrar-sala]").click();
    const hoja = ana.getByRole("dialog", { name: "Nombre de la sala" });
    await hoja.getByLabel("Nombre de la sala").fill("Sala de Ana");
    const poner = hoja.getByRole("button", { name: "Guardar" });
    await sinRespuesta(ana, async () => {
      await poner.click();
      await expect(hoja).toContainText(SE_CORTO);
    });
    const seLlama = () => psql(`select nombre from public.salas where id = '${e.sala3}'`);
    expect(seLlama()).toBe("Sala de Ana");
    psql(`update public.salas set nombre = 'Sala de Beto' where id = '${e.sala3}'`);
    await poner.click();
    await expect(renglon(ana, "ahora")).toContainText("Sala de Beto");
    await capturar(ana, `repetir-apagado-${nombre}`);
    await elegir(ana, "Poner el mío");
    await expect.poll(seLlama).toBe("Sala de Ana");
    await expect(hoja).toBeHidden();

    // Uno que sí lleva versión: se rechaza una vez, se ve el de ahora y el siguiente toque guarda.
    await ana.goto("/configuracion/quirofano/colegiada");
    const cg = ana.locator('[data-servicio-icono="CG"]');
    await expect(cg).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(cg);
    await cg.click();
    const siglas = ana.getByRole("dialog").getByLabel("Siglas", { exact: true });
    await siglas.fill("CGB");
    const delCampo = ana.locator("[data-campo-siglas]");
    const guardarSiglas = ana.locator("[data-guardar-siglas]");
    await sinRespuesta(ana, async () => {
      await guardarSiglas.click();
      await expect(delCampo).toContainText(SE_CORTO);
    });
    const deCg = `unidad_id = '${e.unidadId}' and nombre = 'Cirugía general'`;
    const dicen = () =>
      psql(
        `select abreviatura from public.servicios_hospital where ${deCg} and quitado_en is null`,
      );
    expect(dicen()).toBe("CGB");
    psql(`update public.servicios_hospital set abreviatura = 'CGA' where ${deCg}`);
    await guardarSiglas.click();
    await expect(delCampo).toContainText("ahora dice CGA");
    await expect(siglas).toHaveValue("CGB");
    expect(dicen()).toBe("CGA");
    await guardarSiglas.click();
    await expect.poll(dicen).toBe("CGB");

    // Los donadores no llevan versión: la tarjeta, como encendido.
    await donadores(ana, e, async () => {
      psql(
        `update public.mesa_cirugia_datos set donadores = 1 where ref_id = '${uuid(e.cx.rosa)}'`,
      );
    });

    // La cola: otra persona solo le cambió el orden. También la tarjeta, y «Poner el mío» guarda.
    const { guardado, abrir, subir } = colaAMano(e, telefono);
    await abrir(ana);
    let deAna: string[] = [];
    await sinRespuesta(ana, async () => {
      deAna = await subir(ana, 2);
      await expect(ana.getByText(SE_CORTO).first()).toBeVisible({ timeout: 20_000 });
    });
    expect(guardado()).toBe(deAna.join(","));
    const alReves = [...deAna].reverse();
    psql(`update public.cola_orden set anulado_en = now() where servicio_id = '${e.servicioId}' and cola = 'externa' and anulado_en is null;
          insert into public.cola_orden (unidad_id, servicio_id, cola, cirugia_id, posicion, por)
          select '${e.unidadId}', '${e.servicioId}', 'externa', x, o, '${e.jefePersonal}'
            from unnest(array['${alReves.join("','")}']::uuid[]) with ordinality u (x, o)`);
    expect(await subir(ana, 2)).toEqual(deAna);
    await expect(
      tarjetaDeChoque(ana).getByRole("heading", { name: "El orden ya cambió" }),
    ).toBeVisible();
    await elegir(ana, "Poner el mío");
    await expect.poll(guardado).toBe(deAna.join(","));
    await cerrar();
  });
}
