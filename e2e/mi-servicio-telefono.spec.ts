import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { recortes } from "./apoyo/recortes";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import {
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { cajaVisible } from "./apoyo/caja-visible";

/**
 * «Mi servicio» por bloques en el teléfono (390) y el plegable abierto (820), claro y oscuro (S3;
 * maqueta v2, pantallas «Teléfono» y «Plegable»). El jefe, con su sala propia (Sala 1, chips solo de
 * su servicio):
 *  1. Teléfono: Día con el selector de siete días; «Por programar» con un toque (hoja con Piso,
 *     Externa y Suspendidas); toma a una de Piso, toca un «+» verde, pone el código que le falta y
 *     queda programada (origen Mi servicio, por espacios); su ficha dice «Subida» y «Colocada»;
 *     «Mover» la lleva a otro turno y «Deshacer» la regresa; tocar un «+» sin tomada abre «¿A
 *     quién pones?»; «Subir» cambia el orden del turno; Semana por día; «Desprogramar» la regresa.
 *  2. Plegable: Semana en rejilla (salas fijas, desplazamiento propio), Día y Mes, la cola como hoja.
 * En cada pantalla: nada recortado ni encimado y la página nunca se desplaza de lado. Datos
 * ficticios; nada depende de la hora: el día que se usa es hábil, futuro y no festivo.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(300_000);
test.describe.configure({ mode: "serial" });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.CAPTURAS_MI_SERVICIO_TELEFONO ?? "";
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
const fecha = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`fecha inválida: ${v}`);
  return v;
};

interface Escenario {
  j: Jefatura;
  unidadId: string;
  salaId: string;
  dia: string;
  a: { nombre: string; estancia: string };
  b: { nombre: string; estancia: string };
}
let e: Escenario;

async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  // Sala propia: la sala fija del servicio, convertida a chips de uno (la regla de S0).
  const salaId = uuid(
    psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                    fija_servicio_hospital_id, ofrece_huecos)
          select '${unidadId}', '${servicioId}', 'Sala 1', '{matutino,vespertino,nocturno}', true, h.id, false
            from public.servicios_hospital h
           where h.unidad_id = '${unidadId}' and h.servicio_argus_id = '${servicioId}' and h.quitado_en is null
          returning id`),
  );
  psql(`select app.ms_convertir_fijas('${unidadId}')`);
  // Un día hábil a partir de pasado mañana, no festivo (nada depende de hoy).
  const dia = fecha(
    psql(`select d::date from generate_series(app.hoy_de_la_unidad('${unidadId}') + 2,
                                               app.hoy_de_la_unidad('${unidadId}') + 20, interval '1 day') d
           where extract(isodow from d) between 1 and 5 and app.ms_festivo('${unidadId}', d::date) is null
           order by d limit 1`),
  );
  const medicos = await Promise.all(
    j.medicos.map(async (nombre) => ({ id: await idDe(servicioId, nombre), nombre })),
  );
  const s = {
    servicioId,
    unidadId,
    residente: j.residente,
    medicos,
    sufijo: randomUUID().slice(0, 6),
  };
  const nuevo = async (nombre: string, cama: string) => {
    const estancia = (await pacienteEn(s, { nombre, cama, protocolo: true, ingresoHaceHoras: 30 }))
      .estanciaId;
    await completarProtocolo(s, estancia);
    expect(psql(`select estado from public.estancias where id = '${uuid(estancia)}'`)).toBe(
      "listo_para_programar",
    );
    return { nombre, estancia };
  };
  const a = await nuevo(`Paciente Telefono Uno ${s.sufijo}`, "321");
  const b = await nuevo(`Paciente Telefono Dos ${s.sufijo}`, "322");
  return { j, unidadId, salaId, dia, a, b };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

async function quieta(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length),
    )
    .toBe(0);
  await page.waitForTimeout(150);
}

/** Nada encimado ni recortado; la página no se desplaza de lado; objetivos de al menos 44 px. */
async function sinChoques(page: Page, nombre: string) {
  await quieta(page);
  expect(await colisiones(page, "[data-ms='telefono']"), nombre).toEqual([]);
  expect(await recortes(page, "[data-ms='telefono']"), `${nombre}: texto recortado`).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    `${nombre}: la página no se desplaza de lado`,
  ).toBe(true);
  const chicos = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-ms-chip], [data-ms-libre], [data-ms-franja]")]
      .filter((x) => x.getBoundingClientRect().width > 0)
      .filter((x) => x.getBoundingClientRect().height < 43.5)
      .map((x) => x.getAttribute("aria-label") ?? x.textContent),
  );
  expect(chicos, `${nombre}: objetivos de menos de 44 px`).toEqual([]);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

const programacion = (estancia: string) =>
  psql(`select coalesce(p.turno::text, '') || '|' || coalesce(p.espacio::text, '') || '|' || p.origen || '|' || p.hora_fija
          from public.programaciones_quirofano p join public.cirugias c on c.id = p.cirugia_id
         where c.estancia_id = '${uuid(estancia)}' and p.liberada_en is null`);

/** La pantalla ya muestra a esa cirugía en ese turno del día. */
async function enTurno(page: Page, turno: string, nombre: string) {
  await expect(
    page.locator(`[data-ms-turno="${e.salaId}|${e.dia}|${turno}"] [data-ms-chip]`, {
      hasText: nombre,
    }),
  ).toBeVisible();
}

/** Quita el aviso breve de arriba (se cierra al tocarlo) para que no tape la barra. */
async function sinAviso(page: Page) {
  const aviso = page.locator("[role='status'].vidrio");
  await expect(async () => {
    if (await aviso.isVisible()) await aviso.click({ timeout: 1000 });
    await expect(aviso).toBeHidden({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
}

/** Cambia de vista con el control segmentado (el radio va oculto: se toca su etiqueta). */
async function vista(page: Page, nombre: "Día" | "Semana" | "Mes") {
  await sinAviso(page);
  await page
    .getByRole("radiogroup", { name: "Vista" })
    .getByRole("radio", { name: nombre, exact: true })
    .dispatchEvent("click");
}

/** El código que le falta a una de Piso (CIE-9 del catálogo y complemento). */
async function ponerCodigo(page: Page) {
  const modal = page.getByRole("dialog", { name: "Falta el código" });
  await expect(modal).toBeVisible();
  const bloque = modal.locator("[data-codigo-operacion]");
  await bloque.getByRole("combobox").fill("79.35");
  await bloque.locator('[role="option"][data-codigo="79.35"]').first().click();
  await bloque.getByRole("textbox", { name: /Complemento/ }).fill("Cadera derecha de prueba");
  await modal.getByRole("button", { name: "Guardar y seguir" }).click();
  await expect(modal).toBeHidden();
}

for (const tema of ["claro", "oscuro"] as const) {
  test(`teléfono 390 (${tema}): Día, cola, programar, ficha, mover, deshacer, elegir, subir, semana y desprogramar`, async ({
    page,
  }) => {
    e = await sembrar();
    await page.emulateMedia({ colorScheme: tema === "oscuro" ? "dark" : "light" });
    await entrarJefe(page, e.j);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/quirofano?vista=dia&fecha=${e.dia}`);
    const ms = page.locator("[data-ms='telefono']");
    await expect(ms).toHaveAttribute("data-ms-modo", "telefono", { timeout: 30_000 });
    await expect(ms).toHaveAttribute("data-ms-vista", "dia");
    await expect(page.locator(`[data-ms-vista-dia="${e.dia}"]`)).toBeVisible();
    await expect(page.locator("[data-tira-actual] button")).toHaveCount(7);
    await expect(page.locator(`[data-dia="${e.dia}"]`)).toHaveAttribute("aria-pressed", "true");
    await sinChoques(page, `390-${tema}-dia`);

    // «Por programar» con un toque: Piso, Externa, Suspendidas.
    await page.locator("[data-boton-por-programar]").click();
    const cola = page.getByRole("dialog", { name: "Por programar" });
    await expect(cola).toBeVisible();
    await expect(cola.getByRole("tab", { name: "Piso 2" })).toBeVisible();
    await sinChoques(page, `390-${tema}-cola`);
    await cola.locator(`[data-ms-cola-item="${e.a.estancia}"]`).click();
    await expect(cola).toBeHidden();
    await expect(page.locator("[data-ms-toma='colocar']")).toContainText(e.a.nombre);
    const verde = page
      .locator(`[data-ms-libre^="${e.salaId}|${e.dia}|matutino|"][data-ms-destino="ok"]`)
      .first();
    await expect(verde).toBeVisible();
    await sinChoques(page, `390-${tema}-tomada`);
    await verde.click();
    await ponerCodigo(page);
    await expect.poll(() => programacion(e.a.estancia)).toBe("matutino|1|mi_servicio|false");
    await expect(page.locator("[data-ms-toma]")).toHaveCount(0);
    await enTurno(page, "matutino", e.a.nombre);

    // Su ficha: subida, colocada, tiempo de sala; «Mover» al vespertino y «Deshacer».
    const chipA = page.locator("[data-ms-chip]", { hasText: e.a.nombre });
    await expect(chipA).toBeVisible();
    await sinAviso(page);
    await chipA.click();
    const ficha = page.getByRole("dialog", { name: new RegExp(e.a.nombre) });
    await expect(ficha).toBeVisible();
    // Primero lo que se hace; lo demás, en «Más datos».
    await sinChoques(page, `390-${tema}-ficha`);
    await expect(ficha.getByText("Subida a la cola")).toBeHidden();
    await ficha.locator("[data-ms-mas-datos]").click();
    await expect(ficha.getByText("Subida a la cola")).toBeVisible();
    await expect(ficha.getByText("Colocada")).toBeVisible();
    await expect(
      ficha.locator("[data-tiempo-sala], [role='group'][aria-label='Tiempo de sala']").first(),
    ).toBeVisible();
    await sinChoques(page, `390-${tema}-ficha-datos`);
    await ficha.getByRole("button", { name: "Mover" }).click();
    await expect(page.locator("[data-ms-toma='mover']")).toContainText(e.a.nombre);
    await page
      .locator(`[data-ms-libre^="${e.salaId}|${e.dia}|vespertino|"][data-ms-destino="ok"]`)
      .first()
      .click();
    await expect.poll(() => programacion(e.a.estancia)).toBe("vespertino|1|mi_servicio|false");
    await enTurno(page, "vespertino", e.a.nombre);
    await sinAviso(page);
    await page.locator("[data-ms-deshacer]").click();
    await expect.poll(() => programacion(e.a.estancia)).toBe("matutino|1|mi_servicio|false");
    await enTurno(page, "matutino", e.a.nombre);

    // Tocar un «+» sin tomada: «¿A quién pones?» con la cola; un toque la programa.
    await page.locator(`[data-ms-libre="${e.salaId}|${e.dia}|matutino|2"]`).click();
    const elegir = page.getByRole("dialog", { name: "¿A quién pones?" });
    await expect(elegir).toBeVisible();
    await sinChoques(page, `390-${tema}-elegir`);
    await elegir.locator(`[data-ms-cola-item="${e.b.estancia}"]`).click();
    await ponerCodigo(page);
    await expect.poll(() => programacion(e.b.estancia)).toBe("matutino|2|mi_servicio|false");
    await enTurno(page, "matutino", e.b.nombre);

    // «Subir» en el turno: la segunda pasa al primer espacio y la otra se recorre.
    await sinAviso(page);
    await page.locator("[data-ms-chip]", { hasText: e.b.nombre }).click();
    const fichaB = page.getByRole("dialog", { name: new RegExp(e.b.nombre) });
    await fichaB.getByRole("button", { name: "Subir en el turno" }).click();
    await expect.poll(() => programacion(e.b.estancia)).toBe("matutino|1|mi_servicio|false");
    await expect.poll(() => programacion(e.a.estancia)).toBe("matutino|2|mi_servicio|false");
    await page.keyboard.press("Escape");
    await expect(fichaB).toBeHidden();

    // Semana: un día ancho con la orilla del siguiente; la página no se desplaza de lado.
    await vista(page, "Semana");
    await expect(ms).toHaveAttribute("data-ms-vista", "semana");
    await expect(page.locator(`[data-ms-dia="${e.dia}"]`)).toBeVisible();
    await sinChoques(page, `390-${tema}-semana`);
    await page.locator(`button[data-ms-dia="${e.dia}"]`).click();
    await expect(ms).toHaveAttribute("data-ms-vista", "dia");

    // «Desprogramar» (de mañana en adelante): vuelve a «Por programar».
    await sinAviso(page);
    await page.locator("[data-ms-chip]", { hasText: e.a.nombre }).click();
    await page
      .getByRole("dialog", { name: new RegExp(e.a.nombre) })
      .getByRole("button", { name: "Desprogramar" })
      .click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Desprogramar" }).click();
    await expect.poll(() => programacion(e.a.estancia)).toBe("");
  });

  test(`plegable 820 (${tema}): Semana en rejilla, Día, Mes y la cola como hoja`, async ({
    page,
  }) => {
    e = await sembrar();
    await page.emulateMedia({ colorScheme: tema === "oscuro" ? "dark" : "light" });
    await entrarJefe(page, e.j);
    await page.setViewportSize({ width: 820, height: 1180 });
    await page.goto(`/quirofano?vista=semana&fecha=${e.dia}`);
    const ms = page.locator("[data-ms='telefono']");
    await expect(ms).toHaveAttribute("data-ms-modo", "plegable", { timeout: 30_000 });
    await expect(ms).toHaveAttribute("data-ms-vista", "semana");
    const rejilla = page.locator("[data-ms-semana-rejilla]");
    await expect(rejilla).toBeVisible();
    // Se desplaza por dentro (días enteros); la columna de salas queda fija.
    expect(await rejilla.evaluate((x) => x.scrollWidth > x.clientWidth)).toBe(true);
    await sinChoques(page, `820-${tema}-semana`);
    const sala = page.locator(".mst-rj-sala").first();
    const x0 = (await cajaVisible(sala)).x;
    await rejilla.evaluate((x) => x.scrollBy({ left: 400 }));
    await page.waitForTimeout(200);
    expect(Math.abs((await cajaVisible(sala)).x - x0)).toBeLessThan(25);

    // La cola como hoja desde abajo; tomar y colocar en un «+» verde.
    await page.locator("[data-boton-por-programar]").click();
    const cola = page.getByRole("dialog", { name: "Por programar" });
    await expect(cola).toBeVisible();
    await sinChoques(page, `820-${tema}-cola`);
    await cola.locator(`[data-ms-cola-item="${e.a.estancia}"]`).click();
    await page
      .locator(`[data-ms-libre^="${e.salaId}|${e.dia}|matutino|"][data-ms-destino="ok"]`)
      .first()
      .click();
    await ponerCodigo(page);
    await expect.poll(() => programacion(e.a.estancia)).toBe("matutino|1|mi_servicio|false");

    // Día (encabezados y turnos lado a lado) y Mes (tocar un día abre su Día).
    await vista(page, "Día");
    await expect(ms).toHaveAttribute("data-ms-vista", "dia");
    await expect(page.locator("[data-ms-chip]", { hasText: e.a.nombre })).toBeVisible();
    await sinChoques(page, `820-${tema}-dia`);
    await vista(page, "Mes");
    await expect(ms).toHaveAttribute("data-ms-vista", "mes");
    await expect(page.locator(`.mst-mes-d[data-fecha="${e.dia}"]`)).toBeVisible();
    await sinChoques(page, `820-${tema}-mes`);
    await page.locator(`.mst-mes-d[data-fecha="${e.dia}"]`).click();
    await expect(ms).toHaveAttribute("data-ms-vista", "dia");
    await expect(page.locator(`[data-dia="${e.dia}"]`)).toHaveAttribute("aria-pressed", "true");
  });
}
