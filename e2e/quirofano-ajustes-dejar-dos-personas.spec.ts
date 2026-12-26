import { expect, test, type Page } from "@playwright/test";
import {
  cerrarTarjeta,
  entrarDosPersonas,
  entrarModerador,
  tarjetaDeChoque,
} from "./apoyo/dos-personas";
import { uuid, type Escenario } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Los ajustes de Quirófano con dos personas: «Dejar…» suelta solo el dato que chocó y guarda lo demás que se cambió; la X
 * no guarda nada y conserva lo escrito. A 1280 y a 390 px. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });

const RUTA = "/configuracion/quirofano";
const MEDIDAS = [
  ["1280", { width: 1280, height: 800 }],
  ["390", { width: 390, height: 844 }],
] as const;

const sinEnVivo = (page: Page) => page.routeWebSocket(/\/realtime\//, () => undefined);
const dejar = async (page: Page, nombre: string) => {
  await tarjetaDeChoque(page).getByRole("button", { name: nombre }).click();
  await expect(tarjetaDeChoque(page)).toHaveCount(0);
};
const listo = async (page: Page, boton: ReturnType<Page["locator"]>) => {
  await expect(boton).toBeVisible({ timeout: 30_000 });
  await esperarHidratacion(boton);
  return page;
};
const sala = (page: Page) => page.locator('article[data-sala="Sala 3"]');
async function abrirSalas(page: Page, ruta = `${RUTA}/salas`) {
  await page.goto(ruta);
  await expect(page.getByRole("heading", { name: "Horario del hospital" })).toBeVisible({
    timeout: 30_000,
  });
  await esperarHidratacion(sala(page).locator("button").first());
  const abrir = sala(page).locator("[data-abrir-sala]");
  if (await abrir.isVisible()) await abrir.click();
}
const caja = (donde: ReturnType<Page["locator"]>, turno: string) =>
  donde.locator(`select[aria-label$="${turno}: primera cirugía"]`);
/** En el teléfono solo se ve un turno a la vez. */
async function poner(donde: ReturnType<Page["locator"]>, turno: string, hora: string) {
  if (!(await caja(donde, turno).isVisible()))
    await donde
      .locator(`[data-jornada="entre_semana"][data-turno="${turno.toLowerCase()}"] .cm-abrir`)
      .click();
  await caja(donde, turno).selectOption(hora);
}
const delHospital = (page: Page) => page.locator("[data-horario-hospital]");
const guardarHorario = (page: Page) =>
  page.getByRole("button", { name: "Guardar horario", exact: true });
const guardarPropio = (page: Page) =>
  sala(page).getByRole("button", { name: "Guardar horario propio" });
const primeras = (e: Escenario, deSala = false) =>
  psql(`select concat_ws('|', h ->> 'entre_semana:matutino:primera', h ->> 'entre_semana:vespertino:primera')
          from app.mesa_horario_vigente('${uuid(e.unidadId)}', ${deSala ? `'${uuid(e.sala3)}'` : "null"}) h`);
const reglas = (e: Escenario) =>
  psql(`select espacios_por_turno || '|' || tiempo_sala_min from public.quirofano_unidad
         where unidad_id = '${uuid(e.unidadId)}'`);
/** Toques seguidos, antes de que conteste la base. */
const tocar = (page: Page, botones: string[]) =>
  page.evaluate(async (nombres) => {
    for (const n of nombres) {
      document.querySelector<HTMLButtonElement>(`button[aria-label="${n}"]`)!.click();
      await new Promise((listo) => setTimeout(listo));
    }
  }, botones);

for (const [nombre, viewport] of MEDIDAS) {
  test(`${nombre}: horario del hospital, el de la sala y las reglas`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    for (const p of paginas) await sinEnVivo(p);
    const [ana, beto] = paginas;
    await Promise.all(paginas.map((p) => abrirSalas(p)));

    // Del hospital: los dos cambian la del matutino; Beto, también la del vespertino.
    await poner(delHospital(ana), "Matutino", "08:30");
    await guardarHorario(ana).click();
    await expect.poll(() => primeras(e)).toBe("08:30|15:00");
    await poner(delHospital(beto), "Matutino", "09:00");
    await poner(delHospital(beto), "Vespertino", "15:30");
    await guardarHorario(beto).click();
    await expect(tarjetaDeChoque(beto)).toContainText("Esa hora ya cambió");
    await cerrarTarjeta(beto);
    await expect(caja(delHospital(beto), "Matutino")).toHaveValue("09:00");
    await expect(caja(delHospital(beto), "Vespertino")).toHaveValue("15:30");
    expect(primeras(e)).toBe("08:30|15:00");
    await guardarHorario(beto).click();
    await dejar(beto, "Dejar 08:30");
    await expect.poll(() => primeras(e)).toBe("08:30|15:30");
    await expect(caja(delHospital(beto), "Matutino")).toHaveValue("08:30");
    await expect(caja(delHospital(beto), "Vespertino")).toHaveValue("15:30");
    await expect(guardarHorario(beto)).toHaveCount(0);

    // De la sala: los dos parten del mismo horario propio.
    await abrirSalas(ana);
    await sala(ana)
      .locator("label", { hasText: /^Horario propio$/ })
      .click();
    await poner(sala(ana), "Matutino", "09:00");
    await guardarPropio(ana).click();
    await expect.poll(() => primeras(e, true)).toBe("09:00|15:30");
    await abrirSalas(beto);
    await expect(guardarPropio(ana)).toHaveCount(0);
    await poner(sala(ana), "Matutino", "08:00");
    await guardarPropio(ana).click();
    await expect.poll(() => primeras(e, true)).toBe("08:00|15:30");
    await poner(sala(beto), "Matutino", "09:30");
    await poner(sala(beto), "Vespertino", "16:00");
    await guardarPropio(beto).click();
    await expect(tarjetaDeChoque(beto)).toContainText("Horario de la Sala 3");
    await dejar(beto, "Dejar 08:00");
    await expect.poll(() => primeras(e, true)).toBe("08:00|16:00");
    await expect(caja(sala(beto), "Matutino")).toHaveValue("08:00");
    expect(primeras(e)).toBe("08:30|15:30");

    // Reglas: Beto toca dos veces la que Ana cambió y una vez otra, sin esperar.
    const [masEspacios, masSala] = [
      "Aumentar Espacios por turno",
      "Aumentar Tiempo de sala si la cirugía no lo trae",
    ];
    await tocar(ana, [masEspacios, masEspacios]);
    await expect.poll(() => reglas(e)).toBe("4|120");
    await tocar(beto, [masEspacios, masEspacios, masEspacios, masSala]);
    await expect(tarjetaDeChoque(beto)).toContainText("Esa regla ya cambió");
    expect(reglas(e)).toBe("4|120");
    await dejar(beto, "Dejar 4");
    await expect.poll(() => reglas(e)).toBe("4|135");
    await expect(tarjetaDeChoque(beto)).toHaveCount(0);
    await cerrar();
  });

  test(`${nombre}: servicio, siglas con su icono, y vigencias`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    for (const p of paginas) await sinEnVivo(p);
    const [ana, beto] = paginas;
    const cg = uuid(
      psql(`select id from public.servicios_hospital where unidad_id = '${uuid(e.unidadId)}'
             and abreviatura = 'CG' and quitado_en is null`),
    );
    const servicio = () =>
      psql(
        `select concat_ws('|', nombre, abreviatura) from public.servicios_hospital where id = '${cg}'`,
      );
    const abrirServicio = async (page: Page) => {
      await page.goto(`${RUTA}/servicios`);
      const boton = page
        .getByRole("region", { name: "Especialidades que operan" })
        .getByRole("button", { name: /^CG\b/ });
      await listo(page, boton);
      await boton.click();
      return {
        nombre: page.getByLabel("Nombre", { exact: true }).last(),
        siglas: page.getByLabel("Abreviatura").last(),
      };
    };
    const deAna = await abrirServicio(ana);
    const deBeto = await abrirServicio(beto);
    await deAna.nombre.fill("Cirugía de Ana");
    await deAna.nombre.press("Enter");
    await expect.poll(servicio).toBe("Cirugía de Ana|CG");
    // Al pasar a las siglas se guarda el nombre, que choca mientras las escribe.
    await deBeto.nombre.fill("Cirugía de Beto");
    await deBeto.siglas.fill("Cx");
    await expect(tarjetaDeChoque(beto)).toContainText("El nombre ya cambió");
    await cerrarTarjeta(beto);
    await expect(deBeto.nombre).toHaveValue("Cirugía de Beto");
    await expect(deBeto.siglas).toHaveValue("Cx");
    expect(servicio()).toBe("Cirugía de Ana|CG");
    // Otra vez desde el principio y ahora deja el nombre de Ana: las siglas se guardan.
    await beto.goto("about:blank");
    psql(`update public.servicios_hospital set nombre = 'Cirugía general' where id = '${cg}'`);
    const otra = await abrirServicio(beto);
    psql(`update public.servicios_hospital set nombre = 'Cirugía de Ana' where id = '${cg}'`);
    await otra.nombre.fill("Cirugía de Beto");
    await otra.siglas.fill("Cx");
    await expect(tarjetaDeChoque(beto)).toContainText("El nombre ya cambió");
    await dejar(beto, "Dejar el de ahora");
    await expect.poll(servicio).toBe("Cirugía de Ana|Cx");
    await expect(otra.nombre).toHaveValue("Cirugía de Ana");
    await expect(otra.siglas).toHaveValue("Cx");

    // Colegiada: siglas escritas y un icono que Ana ya cambió.
    const icono = () =>
      psql(
        `select concat_ws('|', coalesce(icono, '-'), abreviatura) from public.servicios_hospital where id = '${cg}'`,
      );
    const abrirIcono = async (page: Page) => {
      await page.goto(`${RUTA}/colegiada`);
      const boton = page.locator('[data-servicio-icono="Cx"]');
      await listo(page, boton);
      await boton.click();
      return page.getByRole("dialog").filter({ has: page.locator("[data-selector-icono]") });
    };
    const hojaAna = await abrirIcono(ana);
    const hoja = await abrirIcono(beto);
    const opciones = await hoja
      .locator('[data-icono-opcion][aria-pressed="false"]')
      .evaluateAll((x) => x.slice(0, 2).map((b) => b.getAttribute("data-icono-opcion")!));
    await hojaAna.locator(`[data-icono-opcion="${opciones[0]}"]`).click();
    await expect.poll(icono).toBe(`${opciones[0]}|Cx`);
    const siglas = hoja.getByLabel("Siglas", { exact: true });
    await siglas.fill("Cgb");
    const elegir = hoja.locator(`[data-icono-opcion="${opciones[1]}"]`);
    await elegir.click();
    await expect(tarjetaDeChoque(beto)).toContainText("El icono ya cambió");
    // La X no guarda nada: la hoja vuelve con las siglas escritas.
    await cerrarTarjeta(beto);
    await expect(siglas).toHaveValue("Cgb");
    expect(icono()).toBe(`${opciones[0]}|Cx`);
    await elegir.click();
    await tarjetaDeChoque(beto)
      .getByRole("button", { name: /^Dejar / })
      .click();
    await expect.poll(icono).toBe(`${opciones[0]}|Cgb`);
    await expect(beto.locator('[data-servicio-icono="Cgb"]')).toBeVisible();

    // Vigencias: dos toques seguidos en dos distintas.
    for (const p of paginas) {
      await p.goto(`${RUTA}/vigencias`);
      await listo(p, p.getByRole("button", { name: /^Aumentar/ }).first());
    }
    const vigencias = () =>
      psql(`select vpo || '|' || laboratorios from app.config_externa('${uuid(e.servicioId)}')`);
    const [masVpo, masLabs] = ["Aumentar Valoración preoperatoria", "Aumentar Laboratorios"];
    await tocar(ana, [masVpo, masVpo]);
    await expect.poll(vigencias).toBe("8|3");
    await tocar(beto, [masVpo, masLabs]);
    await expect(tarjetaDeChoque(beto)).toContainText("Esa vigencia ya cambió");
    await dejar(beto, "Dejar 8 meses");
    await expect.poll(vigencias).toBe("8|4");
    await expect(beto.locator("[data-vigencias]")).toContainText("8 meses");
    await expect(beto.locator("[data-vigencias]")).toContainText("4 meses");
    await cerrar();
  });

  test(`${nombre}: si era lo único que se cambió, se ve el de ahora`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const beto = paginas[1];
    await sinEnVivo(beto);
    // Nombre de la sala: es lo único de su hoja.
    await beto.goto("/configuracion/quirofano/salas");
    const laSala = beto.locator('article[data-sala="Sala 3"]');
    await expect(laSala).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(laSala.locator("button").first());
    const abrir = laSala.locator("[data-abrir-sala]");
    if (await abrir.isVisible()) await abrir.click();
    const lapiz = beto.getByRole("button", { name: "Cambiar el nombre de la Sala 3" });
    if (await lapiz.isVisible()) await lapiz.click();
    else await laSala.locator("[data-renombrar-sala]").click();
    const renombrar = beto.getByRole("dialog", { name: "Nombre de la sala" });
    await renombrar.getByLabel("Nombre de la sala").fill("Sala de Beto");
    psql(`update public.salas set nombre = 'Sala de Ana' where id = '${uuid(e.sala3)}'`);
    await renombrar.getByRole("button", { name: "Guardar" }).click();
    await dejar(beto, "Dejar el de ahora");
    await expect(renombrar).toBeHidden();
    await expect(beto.locator('article[data-sala="Sala de Ana"]')).toBeVisible();

    // Siglas: la hoja también trae el icono, así que sigue abierta con las de ahora.
    await beto.goto("/configuracion/quirofano/colegiada");
    const cg = beto.locator('[data-servicio-icono="CG"]');
    await expect(cg).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(cg);
    await cg.click();
    const siglas = beto.getByRole("dialog").getByLabel("Siglas", { exact: true });
    await siglas.fill("CGB");
    psql(
      `update public.servicios_hospital set abreviatura = 'CGA' where unidad_id = '${e.unidadId}' and abreviatura = 'CG'`,
    );
    await beto.locator("[data-guardar-siglas]").click();
    await cerrarTarjeta(beto);
    await expect(siglas).toHaveValue("CGB");
    await beto.locator("[data-guardar-siglas]").click();
    await dejar(beto, "Dejar CGA");
    await expect(siglas).toHaveValue("CGA");
    await expect(beto.locator("[data-guardar-siglas]")).toBeDisabled();
    expect(
      psql(
        `select count(*) from public.servicios_hospital where unidad_id = '${e.unidadId}' and abreviatura = 'CGA'`,
      ),
    ).toBe("1");

    // Festivo: sale el nombre escrito y la lista dice el de ahora.
    await beto.goto("/configuracion/quirofano/festivos?anio=2027");
    const agregar = beto.getByRole("button", { name: "Agregar festivo" });
    await expect(agregar).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(agregar);
    await beto.getByLabel("Fecha del festivo").fill("2027-01-06");
    await beto.getByLabel("Nombre del festivo").fill("Aniversario");
    psql(`insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
          values ('${e.unidadId}', '${e.servicioId}', '2027-01-06', 'Fumigación', 'agregado')`);
    await agregar.click();
    await dejar(beto, "Dejar lo de ahora");
    await expect(beto.getByLabel("Nombre del festivo")).toHaveValue("");
    await expect(beto.locator('[data-festivo="2027-01-06"]')).toContainText("Fumigación");
    await cerrar();
  });

  test(`${nombre}: quien modera sin ser jefe, en el horario`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const [ana] = paginas;
    const { page: dora } = await entrarModerador(browser, viewport, e);
    for (const p of [ana, dora]) await sinEnVivo(p);
    await abrirSalas(ana);
    await abrirSalas(dora, "/colegiada/configuracion");
    await poner(delHospital(ana), "Matutino", "08:30");
    await guardarHorario(ana).click();
    await expect.poll(() => primeras(e)).toBe("08:30|15:00");
    await poner(delHospital(dora), "Matutino", "09:00");
    await poner(delHospital(dora), "Vespertino", "15:30");
    await guardarHorario(dora).click();
    await expect(tarjetaDeChoque(dora)).toContainText("Esa hora ya cambió");
    await dejar(dora, "Dejar 08:30");
    await expect.poll(() => primeras(e)).toBe("08:30|15:30");
    await dora.context().close();
    await cerrar();
  });
}

test("1280: lo que se quita y se agrega otra vez no se confunde con lo de antes", async ({
  browser,
}) => {
  const { e, paginas, cerrar } = await entrarDosPersonas(browser, MEDIDAS[0][1], true);
  const [ana, beto] = paginas;
  await sinEnVivo(ana);
  // Se pierde la respuesta al quitar la sala, el otro la regresa y se vuelve a quitar.
  await abrirSalas(ana);
  await ana.getByRole("button", { name: "Agregar sala" }).click();
  const nueva = () =>
    psql(
      `select id from public.salas where unidad_id = '${uuid(e.unidadId)}' order by creado_en desc limit 1`,
    );
  await expect.poll(() => nueva() !== e.sala3).toBe(true);
  const id = uuid(nueva());
  const quitada = () => psql(`select quitada_en is not null from public.salas where id = '${id}'`);
  const laNueva = ana.locator("article[data-sala]").last();
  await expect(ana.locator("article[data-sala]")).toHaveCount(4);
  let perder = true;
  await ana.route("**/configuracion/quirofano/salas", async (ruta) => {
    if (ruta.request().method() !== "POST" || !perder) return ruta.fallback();
    perder = false;
    await ruta.fetch();
    await ruta.abort();
  });
  const quitar = laNueva.getByRole("button", { name: "Quitar la sala" });
  await quitar.click();
  await expect.poll(quitada).toBe("t");
  psql(`update public.salas set quitada_en = null where id = '${id}'`);
  // Otro ajuste vuelve a leer la pantalla: la sala ya es otra versión.
  await tocar(ana, ["Aumentar Espacios por turno"]);
  await expect.poll(() => reglas(e)).toBe("3|120");
  await ana.waitForLoadState("networkidle");
  await quitar.click();
  await expect.poll(quitada).toBe("t");

  // El mismo servicio, agregado otra vez después de quitarlo.
  const vivos = () =>
    psql(`select count(*) from public.servicios_hospital where unidad_id = '${uuid(e.unidadId)}'
           and nombre = 'Clínica Ficticia' and quitado_en is null`);
  await beto.goto(`${RUTA}/servicios`);
  const apoyo = beto.getByRole("region", { name: "Servicios de apoyo que asisten" });
  const agregarOtro = apoyo.getByRole("button", { name: "Agregar otro" });
  await listo(beto, agregarOtro);
  const agregar = async () => {
    await agregarOtro.click();
    await apoyo.getByLabel("Nombre del servicio").fill("Clínica Ficticia");
    await apoyo.getByLabel("Abreviatura (2 a 4 letras)").fill("Cfi");
    await apoyo.getByRole("button", { name: "Agregar", exact: true }).click();
    await expect.poll(vivos).toBe("1");
    await expect(beto.getByRole("button", { name: "Quitar Clínica Ficticia" })).toBeVisible();
  };
  await agregar();
  await beto.getByRole("button", { name: "Quitar Clínica Ficticia" }).click();
  await expect.poll(vivos).toBe("0");
  await agregar();
  await cerrar();
});
