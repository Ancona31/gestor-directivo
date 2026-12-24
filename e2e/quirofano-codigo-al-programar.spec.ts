import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { abrirPorProgramar, chipDe, filaDeCola, soltarEn } from "./apoyo/mi-servicio";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import {
  clienteAnonimo,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
  sinFestivosDeFabrica,
} from "./apoyo/supabase";
import { quitarSesion } from "./apoyo/sesion";

/**
 * El código se pide al programar (1138; Ángel, 18-dic: «Pedirlo al programar»). Un paciente de
 * Piso cuya cirugía aún no tiene código CIE-9: la hoja de programar pide la operación (código y
 * complemento) ANTES de dar fecha, con el texto de Piso como búsqueda inicial y ofrecido al
 * complemento con un toque; sin ellos no deja programar; al programar, la base guarda los dos y el
 * tablero los pinta. Por arrastre y por toque en «Mi servicio». Lo que se aparta en la mesa de la
 * colegiada (pidiendo ahí mismo el código que le falte, 1185) se ve en «Mi servicio» a la hora que
 * calculó la mesa.
 * Con código, la hoja es la de siempre. Lo ya programado sin código se completa desde «Sin código».
 * Cero colisiones en 390, 820, 1280 y 1440, claro y oscuro. Datos ficticios; las fechas son de la
 * semana siguiente (no dependen del día ni de la hora).
 *
 * Capturas opcionales (deviceScaleFactor 2): CAPTURAS_DIR=<carpeta>.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
const fecha = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`fecha inválida: ${v}`);
  return v;
};

/** Lo que escribió Piso (el «tratamiento requerido» de la estancia): la búsqueda inicial. */
const TRATAMIENTO = "RAFI de radio distal";

interface Escenario {
  j: Jefatura;
  unidadId: string;
  servicioId: string;
  sala1: string;
  sala2: string;
  lunes: string;
  sufijo: string;
  /** Sin código: su cirugía todavía no existe (la crea programar). */
  sinCodigo: { estancia: string; nombre: string }[];
  /** Con código: de vuelta en la cola con su cirugía ya codificada. */
  conCodigo: { estancia: string; nombre: string };
  /** Ya programada antes de 1138, sin código (para «Sin código»). */
  programadaSinCodigo: { cirugia: string; nombre: string };
}

async function clienteJefe(j: Jefatura) {
  const cliente = clienteAnonimo();
  const { error } = await cliente.auth.signInWithPassword({
    email: j.correo,
    password: j.contrasena,
  });
  if (error) throw new Error(`entrar como jefe: ${error.message}`);
  return cliente;
}

async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  sinFestivosDeFabrica(unidadId, servicioId);
  const jefe = await clienteJefe(j);
  const salas: string[] = [];
  for (const [i, nombre] of ["Sala 1", "Sala 2"].entries()) {
    const { data, error } = await jefe.schema("app").rpc("fn_guardar_sala", {
      p_sala: null as unknown as string,
      p_datos: {
        nombre,
        turnos: ["matutino", "vespertino", "nocturno"],
        opera_fin_de_semana: true,
        ...(i === 0
          ? {
              fija: psql(`select id from public.servicios_hospital
                           where unidad_id = '${unidadId}' and servicio_argus_id = '${servicioId}'`),
            }
          : {}),
      },
      p_version: null as unknown as number,
    });
    expect(error).toBeNull();
    salas.push(uuid(String(data)));
  }
  // Sala fija → sala propia (chips de un solo servicio), como la conversión de 1200.
  psql(`select app.ms_convertir_fijas('${unidadId}')`);
  const hoy = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}')`));
  const lunes = fecha(psql(`select app.lunes_de('${hoy}'::date) + 7`));
  // La colegiada de la semana que viene, en la carga.
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${unidadId}', '${servicioId}', j.id, '${lunes}'::date, daterange('${lunes}'::date, '${lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, semana) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en;`);

  const medicos = await Promise.all(
    j.medicos.map(async (nombre) => ({ id: await idDe(servicioId, nombre), nombre })),
  );
  const sufijo = randomUUID().slice(0, 6);
  const s = { servicioId, unidadId, residente: j.residente, medicos, sufijo };
  const listo = async (nombre: string, cama: string) => {
    const { estanciaId } = await pacienteEn(s, {
      nombre,
      cama,
      protocolo: true,
      ingresoHaceHoras: 30,
    });
    await completarProtocolo(s, estanciaId);
    const id = uuid(estanciaId);
    // Lo que Piso escribió como tratamiento (texto libre, sin código).
    psql(`update public.estancias set tratamiento_requerido = '${TRATAMIENTO}' where id = '${id}'`);
    expect(psql(`select estado from public.estancias where id = '${id}'`)).toBe(
      "listo_para_programar",
    );
    return id;
  };
  const sinCodigo = [];
  for (const [i, n] of ["Arrastre", "Toque", "Colegiada"].entries()) {
    const nombre = `Paciente Prueba ${n} ${sufijo}`;
    sinCodigo.push({ estancia: await listo(nombre, `30${i + 1}`), nombre });
  }
  // Con código: de vuelta en la cola (desprogramada) con su cirugía ya codificada.
  const nombreCon = `Paciente Prueba Con Código ${sufijo}`;
  const estanciaCon = await listo(nombreCon, "310");
  psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                     diagnostico_cie10, diagnostico_texto, procedimiento_planeado_cie9,
                                     procedimiento_planeado_texto)
        select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'en_cola', e.diagnostico_cie10,
               e.diagnostico_texto, '79.32', 'RAFI de radio distal con placa volar'
          from public.estancias e where e.id = '${estanciaCon}'`);
  // Ya programada antes de 1138: con código y luego sin él (como quedaron las de antes).
  const nombreProg = `Paciente Prueba Ya Programada ${sufijo}`;
  const estanciaProg = await listo(nombreProg, "320");
  const { data: inicio } = await jefe
    .schema("app")
    .rpc("instante_quirofano", { p_fecha: lunes, p_minuto: 18 * 60 });
  const { data, error } = await jefe.schema("app").rpc("fn_programar", {
    p_cirugia: null as unknown as string,
    p_estancia: estanciaProg,
    p_sala: salas[0],
    p_inicio: String(inicio),
    p_duracion_min: 60,
    p_clave: randomUUID(),
    p_procedimiento_cie9: "79.32",
    p_procedimiento_texto: "Temporal",
  });
  expect(error).toBeNull();
  const cirugiaProg = uuid((data as { cirugia_id: string }).cirugia_id);
  psql(`update public.cirugias set procedimiento_planeado_cie9 = null,
                                   procedimiento_planeado_texto = '${TRATAMIENTO}'
         where id = '${cirugiaProg}'`);
  return {
    j,
    unidadId,
    servicioId,
    sala1: salas[0],
    sala2: salas[1],
    lunes,
    sufijo,
    sinCodigo,
    conCodigo: { estancia: estanciaCon, nombre: nombreCon },
    programadaSinCodigo: { cirugia: cirugiaProg, nombre: nombreProg },
  };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

/** Lo guardado en la cirugía de la estancia: «código|complemento». */
const operacionDe = (estancia: string) =>
  psql(`select coalesce(c.procedimiento_planeado_cie9, '') || '|' || coalesce(c.procedimiento_planeado_texto, '')
          from public.cirugias c where c.estancia_id = '${uuid(estancia)}' and c.estado = 'programada'`);

/**
 * La hoja pide la operación: búsqueda inicial con el texto de Piso, «Programar» apagado y la razón;
 * se elige la primera opción, se añade lo escrito al complemento con un toque. Devuelve el código.
 */
async function pedirOperacion(page: Page, hoja: Locator): Promise<string> {
  const bloque = hoja.locator("[data-codigo-operacion]");
  await expect(bloque).toBeVisible();
  await expect(bloque.getByRole("combobox")).toHaveValue(TRATAMIENTO);
  const programar = hoja.getByRole("button", { name: /^(Programar|Guardar y seguir)$/ });
  await expect(programar).toBeDisabled();
  // Las opciones salen solas (sin teclear): nada se elige solo.
  const opcion = bloque.locator('[role="option"]').first();
  await expect(opcion).toBeVisible({ timeout: 15_000 });
  const codigo = (await opcion.getAttribute("data-codigo"))!;
  await opcion.click();
  // Lo de Piso se ofrece al complemento con un toque; el complemento empieza vacío.
  const complemento = bloque.getByRole("textbox", { name: /Complemento/ });
  await expect(complemento).toHaveValue("");
  await expect(programar).toBeDisabled();
  await expect(bloque.locator("[data-resto-complemento]")).toContainText(
    `También escribiste: ${TRATAMIENTO}`,
  );
  await bloque.getByRole("button", { name: "Añadir al complemento" }).click();
  await expect(complemento).toHaveValue(TRATAMIENTO);
  await expect(programar).toBeEnabled();
  return codigo;
}

test.describe("el código se pide al programar (1138)", () => {
  test("Mi servicio: por arrastre (1280) y por toque (390); con código, la hoja de siempre; «Sin código»", async ({
    page,
  }) => {
    const e = await sembrar();
    const [arrastre, toque] = e.sinCodigo;
    await page.setViewportSize({ width: 1280, height: 900 });
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
    await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();

    // 1. Por arrastre: al soltar en el espacio se pide la operación antes de dar fecha.
    await abrirPorProgramar(page, "piso");
    await soltarEn(page, filaDeCola(page, arrastre.estancia), `${e.sala1}|${e.lunes}|matutino|1`);
    const hoja = page.getByRole("dialog", { name: "Falta el código" });
    await expect(hoja).toBeVisible();
    // El diagnóstico ya trae código y complemento de Piso: no se pide.
    await expect(hoja.locator("[data-codigo-diagnostico]")).toHaveCount(0);
    const codigo = await pedirOperacion(page, hoja);
    expect(await colisiones(page), "1280 · hoja con la operación").toEqual([]);
    await hoja.getByRole("button", { name: "Programar", exact: true }).click();
    await expect(hoja).toHaveCount(0);
    await expect.poll(() => operacionDe(arrastre.estancia)).toBe(`${codigo}|${TRATAMIENTO}`);
    // El tablero lo pinta con su complemento.
    await expect(page.locator("[data-ms-chip]", { hasText: TRATAMIENTO }).first()).toBeVisible();

    // 2. Con código: se programa sin preguntar nada.
    await abrirPorProgramar(page, "piso");
    await soltarEn(
      page,
      filaDeCola(page, e.conCodigo.estancia),
      `${e.sala1}|${e.lunes}|matutino|2`,
    );
    await expect
      .poll(() => operacionDe(e.conCodigo.estancia))
      .toBe("79.32|RAFI de radio distal con placa volar");
    await expect(hoja).toHaveCount(0);

    // 3. «Sin código»: la ya programada sin código se completa con la misma pieza.
    const pildora = page.locator("[data-sin-codigo]");
    await expect(pildora).toHaveText(/1 sin código/);
    await pildora.click();
    const sinCodigo = page.getByRole("dialog", { name: "Sin código" });
    await expect(sinCodigo).toContainText(e.programadaSinCodigo.nombre);
    await sinCodigo.getByRole("button", { name: "Completar" }).click();
    const bloque = sinCodigo.locator("[data-codigo-operacion]");
    await expect(bloque.getByRole("combobox")).toHaveValue(TRATAMIENTO);
    const guardar = sinCodigo.locator("[data-guardar-codigo]");
    await expect(guardar).toBeDisabled();
    await bloque.getByRole("combobox").fill("79.32");
    await bloque.locator('[role="option"][data-codigo="79.32"]').first().click();
    await bloque
      .getByRole("textbox", { name: /Complemento/ })
      .fill("RAFI de radio distal izquierdo con placa");
    await guardar.click();
    await expect(sinCodigo).toContainText("Listo: ya no queda ninguna sin código.");
    expect(
      psql(`select procedimiento_planeado_cie9 || '|' || procedimiento_planeado_texto from public.cirugias
             where id = '${uuid(e.programadaSinCodigo.cirugia)}'`),
    ).toBe("79.32|RAFI de radio distal izquierdo con placa");
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-sin-codigo]")).toHaveCount(0);

    // 4. Por toque en el teléfono: el paciente, el espacio y se pide la operación.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/quirofano?vista=dia&fecha=${masDias(e.lunes, 1)}`);
    await abrirPorProgramar(page, "piso");
    await filaDeCola(page, toque.estancia).click();
    await expect(page.locator("[data-ms-toma='colocar']")).toContainText(toque.nombre);
    await page
      .locator(
        `[data-ms-libre="${e.sala1}|${masDias(e.lunes, 1)}|matutino|1"][data-ms-destino="ok"]`,
      )
      .click();
    await expect(hoja).toBeVisible();
    const codigo2 = await pedirOperacion(page, hoja);
    await page.waitForTimeout(300);
    expect(await colisiones(page), "390 · hoja con la operación").toEqual([]);
    await hoja.getByRole("button", { name: "Guardar y seguir" }).click();
    await expect(hoja).toHaveCount(0);
    await expect.poll(() => operacionDe(toque.estancia)).toBe(`${codigo2}|${TRATAMIENTO}`);
  });

  test("mesa de la colegiada: lo apartado se ve en «Mi servicio» a su hora", async ({ page }) => {
    const e = await sembrar();
    const colegiada = e.sinCodigo[2];
    await page.setViewportSize({ width: 1440, height: 900 });
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano/colegiada?vista=dia&dia=${e.lunes}`);
    await expect(page.locator("[data-mesa]")).toBeVisible();
    // Espacio 1 del matutino de la Sala 2: la cola de Ortopedia, tocar al paciente lo aparta.
    const mas = page.locator('button[data-libre][aria-label^="Sala 2, "]').first();
    await mas.scrollIntoViewIfNeeded();
    await mas.click();
    const hoja = page.getByRole("dialog");
    // En la mesa el paciente va con iniciales; sin código no se aparta: se pide ahí mismo (1185).
    await expect(hoja.locator(`li[data-ref="${colegiada.estancia}"]`)).not.toContainText(
      colegiada.nombre,
    );
    await hoja.locator(`li[data-ref="${colegiada.estancia}"] button.mesa-eli-t`).click();
    const captura = hoja.locator("[data-mesa-codigo]");
    await expect(captura).toBeVisible();
    const guardar = captura.locator("[data-guardar-codigo]");
    await expect(guardar).toBeDisabled();
    const bloque = captura.locator("[data-codigo-operacion]");
    await bloque.getByRole("combobox").fill("79.32");
    await bloque.locator('[role="option"][data-codigo="79.32"]').first().click();
    await bloque
      .getByRole("textbox", { name: /Complemento/ })
      .fill("RAFI de radio distal derecho con placa");
    await guardar.click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect
      .poll(() =>
        psql(`select coalesce(max(c.procedimiento_planeado_cie9 || '|' || c.procedimiento_planeado_texto), '')
                from public.cirugias c where c.estancia_id = '${uuid(colegiada.estancia)}' and c.estado = 'programada'`),
      )
      .toBe("79.32|RAFI de radio distal derecho con placa");
    const progDe = () =>
      psql(`select coalesce(max(p.id::text), '') from public.programaciones_quirofano p
              join public.cirugias c on c.id = p.cirugia_id
             where c.estancia_id = '${uuid(colegiada.estancia)}' and p.liberada_en is null`);
    await expect.poll(progDe).not.toBe("");
    const prog = uuid(progDe());
    const hora =
      psql(`select to_char(inicio at time zone app.zona_horaria_unidad(unidad_id), 'HH24:MI')
                         from public.programaciones_quirofano where id = '${prog}'`);
    // «Mi servicio» la muestra en la franja «En la colegiada» (lectura), a la hora de la mesa.
    await page.goto(`/quirofano?vista=dia&fecha=${e.lunes}`);
    const franja = page
      .locator(`[data-ms-franja="${prog}"], [data-ms-colegiada="${prog}"]`)
      .first();
    await expect(franja).toBeVisible();
    await expect(franja).toContainText(hora);
    await expect(chipDe(page, colegiada.nombre)).toHaveCount(0);
  });
});

const masDias = (f: string, n: number) => {
  const d = new Date(`${f}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
