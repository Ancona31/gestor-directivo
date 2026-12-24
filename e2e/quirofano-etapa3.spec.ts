import { randomUUID } from "node:crypto";
import { devices, expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { esperarHidratacion } from "./apoyo/reposo";
import { abrirPorProgramar, chipDe, filaDeCola, noRealizadaDe } from "./apoyo/mi-servicio";
import { capturarPdfs } from "./apoyo/impresion";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import {
  clienteAnonimo,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
  publicarAlLiberar,
} from "./apoyo/supabase";
import { quitarSesion } from "./apoyo/sesion";

/**
 * Etapa 3 de Quirófano de punta a punta (integración I4): lo que Q3A, Q3B y Q3C construyeron por
 * separado, junto y con datos reales.
 *  1. Programar → liberar (el día queda publicado) → imprimir la hoja quirúrgica (la ruta de
 *     impresos, sin caché) → llega el día → el residente abre `/q/<token>` en su teléfono → cierra.
 *     Un solo QR por cirugía (0966): la reimpresión lleva el mismo; cerrada, el QR ya no sirve.
 *  2. Suspender: por causa del paciente (patología agregada) el internado vuelve DETENIDO; por causa
 *     ajena (falta de insumos), vuelve listo. Cancelar es definitivo: no vuelve a ninguna cola.
 *  3. Urgencia (el residente, en el teléfono y en la computadora) → paquete por la ruta de impresos
 *     (queda en los impresos de Quirófano, con su QR) → «Cerrar a mano» desde la lista de la guardia.
 * Datos ficticios; nada depende del día ni de la hora (las horas se siembran relativas a «ahora»).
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

interface Escenario {
  j: Jefatura;
  servicioId: string;
  unidadId: string;
  salaId: string;
  hoy: string;
  s: Parameters<typeof pacienteEn>[0];
}

/** Jefe con su servicio, el quirófano estrenado y su sala fija. */
async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  const salaId = uuid(
    psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                    fija_servicio_hospital_id, ofrece_huecos)
          select '${unidadId}', '${servicioId}', 'Sala 1', '{matutino,vespertino,nocturno}', true, h.id, false
            from public.servicios_hospital h
           where h.unidad_id = '${unidadId}' and h.servicio_argus_id = '${servicioId}' and h.quitado_en is null
          returning id`),
  );
  // Sala fija → sala propia (chips de un solo servicio), como la conversión de 1200.
  psql(`select app.ms_convertir_fijas('${unidadId}')`);
  const hoy = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}')`));
  const medicos = await Promise.all(
    j.medicos.map(async (nombre) => ({ id: await idDe(servicioId, nombre), nombre })),
  );
  return {
    j,
    servicioId,
    unidadId,
    salaId,
    hoy,
    s: { servicioId, unidadId, residente: j.residente, medicos, sufijo: randomUUID().slice(0, 6) },
  };
}

async function pacienteListo(e: Escenario, nombre: string, cama: string): Promise<string> {
  const { estanciaId } = await pacienteEn(e.s, {
    nombre,
    cama,
    protocolo: true,
    ingresoHaceHoras: 30,
  });
  await completarProtocolo(e.s, estanciaId);
  return uuid(estanciaId);
}

/**
 * La programa en la base como lo deja app.fn_programar, a una hora cualquiera (también pasada: «su
 * día ya llegó»), 2 h; el día quirúrgico y el turno los da la base. Como en quirofano-cierre.
 */
function programarEn(e: Escenario, estancia: string, inicio: string): { cirugia: string } {
  const cirugia = uuid(
    psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                       diagnostico_texto, procedimiento_planeado_texto, cirujano_id, modalidad)
          select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'programada', 'Fractura de prueba',
                 'Osteosíntesis de prueba', e.medico_tratante_id, 'hospitalizacion'
            from public.estancias e where e.id = '${uuid(estancia)}'
          returning id`),
  );
  const dia = fecha(
    psql(`with i as (select date_trunc('hour', ${inicio}) as t),
               u as (select x.* from i, app.quirofano_ubicar('${e.unidadId}', i.t) x),
               p as (insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id,
                                                                  sala_id, fecha, turno, inicio, fin, cirugia_id, estado)
                     select '${e.unidadId}', '${e.servicioId}', s.fija_servicio_hospital_id, s.id, u.fecha, u.turno,
                            i.t, i.t + interval '2 hours', '${cirugia}', 'programada'
                       from public.salas s, i, u where s.id = '${e.salaId}'
                     returning id, fecha)
          update public.cirugias c set programacion_actual_id = p.id from p
           where c.id = '${cirugia}' returning p.fecha`),
  );
  psql(`select app.preparar_cirugia_interna('${cirugia}', '${dia}')`);
  return { cirugia };
}

/** La programa con app.fn_programar (todas sus reglas), con la cuenta del jefe. */
async function programar(e: Escenario, estancia: string, dia: string, minuto: number) {
  const jefe = await clienteJefe(e.j);
  const { data: inicio } = await jefe
    .schema("app")
    .rpc("instante_quirofano", { p_fecha: dia, p_minuto: minuto });
  const { data, error } = await jefe.schema("app").rpc("fn_programar", {
    p_cirugia: null as unknown as string,
    p_estancia: estancia,
    p_sala: e.salaId,
    p_inicio: String(inicio),
    p_duracion_min: 120,
    p_clave: randomUUID(),
    // 1138: sin código de la operación no se programa a un paciente de Piso.
    p_procedimiento_cie9: "79.35",
    p_procedimiento_texto: "RAFI de prueba con placa",
  });
  expect(error).toBeNull();
  const r = data as { cirugia_id: string; programacion_id: string };
  return { cirugia: uuid(r.cirugia_id), programacion: uuid(r.programacion_id) };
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

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

async function entrarComo(page: Page, j: Jefatura, nombre: string) {
  await quitarSesion(page);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}

const pregunta = (page: Page, id: string) => page.locator(`[data-pregunta="${id}"]`);
const estadoDe = (cirugia: string) =>
  psql(`select estado || '|' || coalesce(herida::text, '-') || '|' || coalesce(cerrada_via, '-')
          from public.cirugias where id = '${uuid(cirugia)}'`);
const qrDe = (cirugia: string) =>
  psql(`select codigo_qr from public.cirugias where id = '${uuid(cirugia)}'`);

/** «Urgencias N» (QY): un botón compacto en la barra (o flotante en el teléfono) con su hoja. */
async function abrirUrgencias(page: Page) {
  // Sin quirófano estrenado no hay tablero: ahí la lista de la guardia sigue a la vista.
  await expect(page.locator("[data-ms], [data-urgencias-guardia]").first()).toBeVisible();
  if (!(await page.locator("[data-boton-urgencias]").count())) return;
  await page.locator("[data-boton-urgencias]").filter({ visible: true }).first().click();
  await expect(page.getByRole("dialog", { name: "Urgencias de la guardia" })).toBeVisible();
}

/**
 * Registra «se operó» con lo mínimo (sin material pedido; «¿Se operó?» ya viene en Sí): 5 toques;
 * internado, 6 («¿Cómo sale?»).
 */
async function cerrarRealizada(page: Page) {
  await expect(
    pregunta(page, "realizada").getByRole("button", { name: "Sí", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await pregunta(page, "planeada").getByRole("button", { name: "Sí, esa", exact: true }).click();
  await pregunta(page, "complicaciones").getByRole("button", { name: "No", exact: true }).click();
  await pregunta(page, "sangrado").getByRole("button", { name: "200 ml" }).click();
  await pregunta(page, "herida").getByRole("button", { name: "Limpia", exact: true }).click();
  const sale = pregunta(page, "sale");
  if (await sale.count()) await sale.getByRole("button", { name: /^Alta/ }).click();
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("heading", { name: "Cirugía cerrada" })).toBeVisible();
}

test.describe("de la programación al cierre por QR", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("programar → liberar → hoja quirúrgica → /q/<token> en el teléfono → cerrar", async ({
    page,
    browser,
  }) => {
    const e = await sembrar();
    const nombre = `Paciente Prueba Punta ${e.s.sufijo}`;
    const estancia = await pacienteListo(e, nombre, "401");
    const manana = fecha(psql(`select '${e.hoy}'::date + 1`));
    const { cirugia, programacion } = await programar(e, estancia, manana, 480);
    expect(psql(`select estado from public.estancias where id = '${estancia}'`)).toBe("programado");

    // Al liberar la programación oficial, el día queda publicado (aquí nadie lo publica).
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano?vista=dia&fecha=${manana}`);
    const banda = page.locator("[data-ms-dia-cab]");
    await expect(banda).toContainText("Tentativa");
    publicarAlLiberar(e.servicioId, manana);
    await page.reload();
    await expect(banda).toContainText("Publicada");
    expect(
      psql(`select count(*) from public.publicaciones_dia
             where servicio_id = '${e.servicioId}' and fecha = '${manana}'`),
    ).toBe("1");

    // Imprimir su hoja quirúrgica por la ruta de impresos (sin caché): queda impresa con su QR.
    const r = await page.request.get(
      `/api/quirofano/pdf?${new URLSearchParams({ tipo: "hoja_quirurgica", fecha: manana })}`,
    );
    expect(r.status()).toBe(200);
    expect(r.headers()["cache-control"]).toContain("no-store");
    // El código solo viaja en el QR: se reimprime con la cuenta del jefe para leerlo (el mismo).
    const { data: emitidas } = await (
      await clienteJefe(e.j)
    )
      .schema("app")
      .rpc("fn_emitir_hojas_quirurgicas", { p_fecha: manana, p_programaciones: [programacion] });
    const token = String((emitidas as { hojas: { token: string }[] }).hojas[0].token);
    expect(token).toBe(qrDe(cirugia));
    expect(
      psql(`select count(*) from public.impresos_quirofano
             where cirugia_id = '${cirugia}' and tipo = 'hoja_quirurgica'`),
    ).toBe("2");

    // Llega el día: la cirugía se hizo y terminó hace una hora (se mueve su hora en la base).
    psql(`with u as (select * from app.quirofano_ubicar('${e.unidadId}', date_trunc('hour', now()) - interval '3 hours'))
          update public.programaciones_quirofano p
             set inicio = date_trunc('hour', now()) - interval '3 hours',
                 fin = date_trunc('hour', now()) - interval '1 hour', fecha = u.fecha, turno = u.turno
            from u where p.id = '${programacion}'`);

    // El residente, en su teléfono ya registrado, escanea el QR: abre el cierre directo.
    const tel = await browser.newContext({
      ...devices["iPhone 15"],
      viewport: { width: 390, height: 844 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const movil = await tel.newPage();
    await entrarComo(movil, e.j, e.j.residente);
    await movil.goto(`/q/${token}`);
    await expect(movil).toHaveURL(new RegExp(`/quirofano/cierre/${cirugia}\\?via=qr$`));
    await expect(movil.locator(".cz-top")).toContainText(nombre);
    await cerrarRealizada(movil);
    expect(estadoDe(cirugia)).toBe("realizada|limpia|qr");
    // Cerrada: el mismo QR ya no acepta otro cierre y lo dice.
    await movil.goto(`/q/${token}`);
    await expect(movil).toHaveURL(/\/q\/entrar\?r=realizada$/);
    await tel.close();
  });
});

test.describe("suspender y cancelar (el jefe, 1280)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("causa del paciente: vuelve detenido; causa ajena: vuelve listo; cancelada: no vuelve", async ({
    page,
  }) => {
    const e = await sembrar();
    const suf = e.s.sufijo;
    const pPac = await pacienteListo(e, `Paciente Prueba Patologia ${suf}`, "402");
    const pAje = await pacienteListo(e, `Paciente Prueba Insumos ${suf}`, "403");
    const pCan = await pacienteListo(e, `Paciente Prueba Defuncion ${suf}`, "404");
    // Hoy, en la noche (19:00, 21:00 y 23:00 de la unidad): su día ya llegó.
    const noche = (h: number) => `app.instante_en_unidad('${e.unidadId}', '${e.hoy}', ${h * 60})`;
    const pac = programarEn(e, pPac, noche(19));
    const aje = programarEn(e, pAje, noche(21));
    const can = programarEn(e, pCan, noche(23));
    await entrarJefe(page, e.j);

    async function noRealizada(cirugia: string, tipo: RegExp, grupo: string | null, causa: string) {
      await page.goto(`/quirofano/cierre/${cirugia}`);
      await pregunta(page, "realizada")
        .getByRole("button", { name: "No se operó", exact: true })
        .click();
      await page.getByRole("button", { name: tipo }).click();
      if (grupo) await pregunta(page, "grupo").getByRole("button", { name: grupo }).click();
      await pregunta(page, "causa").getByRole("button", { name: causa }).click();
      await page.getByRole("button", { name: "Guardar" }).click();
    }

    // Causa del paciente: patología agregada → detenido en Piso (no listo).
    await noRealizada(pac.cirugia, /^Se suspendió/, "Paciente", "Patología agregada");
    await expect(page.getByRole("heading", { name: "Suspendida" })).toBeVisible();
    await expect(
      page.getByText("En Piso queda detenido hasta completar lo que falte"),
    ).toBeVisible();
    expect(estadoDe(pac.cirugia)).toBe("suspendida|-|-");
    expect(
      psql(`select count(*) from public.programar_detenciones
             where estancia_id = '${pPac}' and terminada_en is null`),
    ).toBe("1");
    expect(psql(`select estado from public.estancias where id = '${pPac}'`)).not.toBe(
      "listo_para_programar",
    );

    // Causa ajena: falta de insumos → listo para programar (y en «Suspendidas», reprogramable).
    await noRealizada(aje.cirugia, /^Se suspendió/, "Material", "Falta de insumos");
    await expect(page.getByText("En Piso vuelve a listo para programar")).toBeVisible();
    expect(psql(`select estado from public.estancias where id = '${pAje}'`)).toBe(
      "listo_para_programar",
    );
    expect(
      psql(`select count(*) from public.programar_detenciones
             where estancia_id = '${pAje}' and terminada_en is null`),
    ).toBe("0");

    // Cancelada (defunción): definitiva; ni detenida ni en ninguna cola.
    await noRealizada(can.cirugia, /^Se canceló/, null, "Defunción");
    await expect(page.getByRole("heading", { name: "Cancelada" })).toBeVisible();
    await expect(page.getByText("En Piso sigue en evolución, sin cirugía pendiente")).toBeVisible();
    expect(psql(`select estado from public.estancias where id = '${pCan}'`)).toBe("en_evolucion");

    // En «Mi servicio»: la suspendida por causa ajena está en «Suspendidas»; la cancelada en ninguna.
    await page.goto(`/quirofano?vista=semana&fecha=${e.hoy}`);
    await abrirPorProgramar(page, "suspendidas");
    await expect(filaDeCola(page, aje.cirugia)).toBeVisible();
    await expect(filaDeCola(page, can.cirugia)).toHaveCount(0);
    await expect(
      page.locator("[data-ms-cola-item]", { hasText: `Paciente Prueba Defuncion ${suf}` }),
    ).toHaveCount(0);
    // 1141: en el tablero de hoy solo se ve atenuada y tachada en su lugar (no ocupa nada).
    await page.goto(`/quirofano?vista=dia&fecha=${e.hoy}`);
    const nombre = `Paciente Prueba Defuncion ${suf}`;
    await expect(noRealizadaDe(page, nombre)).toHaveAttribute("data-estado", "cancelada");
    await expect(chipDe(page, nombre)).toHaveCount(0);
  });
});

test.describe("urgencia → paquete → cierre (el residente)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("el residente la alcanza en la computadora y en el teléfono, imprime el paquete y la cierra a mano", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    const nombre = `Paciente Prueba Urgencia Punta ${randomUUID().slice(0, 6)}`;
    await entrarComo(page, j, j.residente);

    // Computadora: el residente no solicita cirugía de consulta externa (QX), pero sí urgencias.
    await page.goto("/quirofano/solicitar");
    await expect(page).toHaveURL(/\/quirofano$/);
    await abrirUrgencias(page);
    await expect(page.locator("[data-solicitar-urgencia]")).toBeVisible();

    // Teléfono.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/quirofano");
    await abrirUrgencias(page);
    await page.locator("[data-solicitar-urgencia]").click();
    await expect(page).toHaveURL(/\/quirofano\/urgencia$/);
    // En el teléfono primero sale el censo; el nuevo, con «No está en el censo».
    await page.locator("[data-paciente-nuevo]").click();
    await page.locator('[data-campo="nombre"]').fill(nombre);
    for (const [cat, texto, codigo] of [
      ["CIE-10", "fractura tibia", "S82"],
      ["CIE-9", "fijador externo", "78.1"],
    ] as const) {
      await page.getByRole("combobox", { name: new RegExp(`código ${cat}`) }).fill(texto);
      const opcion = page.getByRole("option").filter({ hasText: codigo }).first();
      await expect(opcion).toBeVisible();
      await opcion.click();
      // 1136: el complemento es obligatorio.
      await page
        .locator(`[data-buscador-cie="${cat === "CIE-10" ? "cie10" : "cie9"}"]`)
        .getByLabel("Complemento")
        .fill(`${texto} de prueba`);
    }
    await page
      .getByRole("group", { name: "Motivo de la urgencia" })
      .getByRole("button", { name: "Fractura expuesta" })
      .click();
    await page.locator('[data-campo="cirujano"]').selectOption({ label: j.medicos[0] });
    await expect(page.locator("[data-faltan]")).toContainText("Listo para guardar");
    await page.locator("[data-guardar-urgencia]").click();
    await expect(page.locator("[data-urgencia-registrada]")).toBeVisible();
    const cirugia = uuid(
      psql(`select c.id from public.cirugias c join public.pacientes p on p.id = c.paciente_id
             where p.nombre_completo = '${nombre}'`),
    );

    // El paquete sale por la ruta de impresos de Quirófano y queda registrado, con su QR.
    const { servidos, soltar } = await capturarPdfs(page, "**/api/quirofano/pdf*");
    await page.locator("[data-imprimir-paquete]").click();
    await expect(page.locator("[data-vista-previa-paquete]")).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => servidos.length, { timeout: 30_000 }).toBeGreaterThan(0);
    await soltar();
    await page.keyboard.press("Escape");
    expect(
      psql(`select count(*) from public.impresos_quirofano
             where cirugia_id = '${cirugia}' and tipo = 'paquete_urgencia'`),
    ).not.toBe("0");
    expect(
      psql(`select bool_and((contenido ->> 'con_qr')::boolean) from public.impresos_quirofano
             where cirugia_id = '${cirugia}' and tipo = 'paquete_urgencia'`),
    ).toBe("t");

    // En la lista de la guardia: «Cerrar» a mano (mismo cierre que el QR), sin choques.
    await page.locator("[data-listo]").click();
    await expect(page).toHaveURL(/\/quirofano$/);
    await abrirUrgencias(page);
    const renglon = page.locator(`[data-urgencia="${cirugia}"]`);
    await expect(renglon).toContainText(nombre);
    for (const tema of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: tema });
      expect(await colisiones(page, "[data-urgencias-guardia]"), tema).toEqual([]);
    }
    await page.emulateMedia({ colorScheme: "light" });
    await renglon.locator(`[data-cerrar-urgencia="${cirugia}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/quirofano/cierre/${cirugia}$`));
    await cerrarRealizada(page);
    expect(estadoDe(cirugia)).toBe("realizada|limpia|mano");
    await page.goto("/quirofano");
    await expect(page.locator(`[data-cerrar-urgencia="${cirugia}"]`)).toHaveCount(0);
  });
});

test.describe("«Mi servicio» con todo lo de la etapa 3, sin choques", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("jefe, médico de base y residente: 1440, 1280, 820, 390 y 320, claro y oscuro", async ({
    page,
  }) => {
    test.setTimeout(360_000);
    const e = await sembrar();
    const suf = e.s.sufijo;
    // Hoy: una programada esta noche (banda del día) y otra que se suspendió por falta de insumos
    // (pestaña «Suspendidas»); hace dos días, una sin cierre (lista del jefe); y una urgencia.
    const noche = (h: number) => `app.instante_en_unidad('${e.unidadId}', '${e.hoy}', ${h * 60})`;
    programarEn(e, await pacienteListo(e, `Paciente Prueba Banda ${suf}`, "411"), noche(20));
    const sus = programarEn(
      e,
      await pacienteListo(e, `Paciente Prueba Pausa ${suf}`, "412"),
      noche(22),
    );
    programarEn(
      e,
      await pacienteListo(e, `Paciente Prueba Olvido ${suf}`, "413"),
      "now() - interval '2 days'",
    );
    const jefe = await clienteJefe(e.j);
    const { error: eSus } = await jefe.schema("app").rpc("fn_suspender", {
      p_cirugia: sus.cirugia,
      p_tipo: "suspendida",
      p_causa: "falta_insumos",
    });
    expect(eSus).toBeNull();
    const residente = await dispositivoDe(e.servicioId, e.j.residente);
    const { error: eUrg } = await residente.schema("app").rpc("fn_solicitar_urgencia", {
      p_paciente: { nombre: `Paciente Prueba Guardia ${suf}` },
      p_datos: {
        diagnostico_cie10: "S82.2",
        diagnostico_texto: "Fractura expuesta de tibia derecha",
        procedimiento_cie9: "78.17",
        procedimiento_texto: "Lavado y fijación externa de tibia",
        motivo: "fractura_expuesta",
        cirujano_id: e.s.medicos[0].id,
      },
      p_clave: randomUUID(),
    });
    expect(eUrg).toBeNull();

    // La que quedó sin cierre crea un pendiente prioritario (la tarea pasa cada 15 min: aquí, ya).
    psql("select app.quirofano_pendientes_sin_cierre_todos()");

    const anchos = [1440, 1280, 820, 390, 320];
    async function revisar(rol: string, bloques: string[]) {
      await page.goto(`/quirofano?vista=dia&fecha=${e.hoy}`);
      await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
      for (const b of bloques) await expect(page.locator(b).first()).toBeVisible();
      for (const ancho of anchos)
        for (const tema of ["light", "dark"] as const) {
          await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
          await page.emulateMedia({ colorScheme: tema });
          await page.waitForTimeout(300);
          const donde = `${rol} · ${ancho} · ${tema}`;
          if (process.env.FOTOS_I4)
            await page.screenshot({
              path: `${process.env.FOTOS_I4}/${rol}-${ancho}-${tema}.png`,
              fullPage: true,
            });
          for (const b of bloques)
            if (await page.locator(b).count())
              expect(await colisiones(page, b), `${donde} · ${b}`).toEqual([]);
          // QY: urgencias y «sin cierre» son botones compactos con su hoja: abierta, sin choques.
          for (const [boton, hoja] of [
            ["[data-boton-urgencias]", "Urgencias de la guardia"],
            // En el teléfono, la campana junta lo que falta de cierre y de código.
            ancho < 700
              ? ["[data-ms-pendientes]", "Pendientes de quirófano"]
              : ["[data-sin-cierre]", "Sin cierre registrado"],
          ] as const) {
            if (!(await page.locator(boton).count())) continue;
            await page.locator(boton).filter({ visible: true }).first().click();
            await expect(page.getByRole("dialog", { name: hoja })).toBeVisible();
            await page.waitForTimeout(400);
            expect(await colisiones(page), `${donde} · hoja ${hoja}`).toEqual([]);
            await page.keyboard.press("Escape");
            await expect(page.getByRole("dialog", { name: hoja })).toBeHidden();
          }
          // La barra lateral (el marco) recorta a propósito el nombre de la persona y su ficha «Mi
          // acceso» recorta el detalle del residente: es de Acceso (encargo anotado en el reporte de
          // I4), no de Quirófano. Lo demás de la página, sin choques.
          const marco = (await page.locator('nav[aria-label="Secciones"]').allTextContents()).join(
            " ",
          );
          expect(
            (await colisiones(page)).filter((f) => {
              const t = /«(.+)»/.exec(f)?.[1];
              const sin = (x: string) => x.replace(/[\s·]+/g, "");
              if (f.includes("Residente · R2 · Guardia")) return false;
              return !(t && !f.startsWith("encimados") && sin(marco).includes(sin(t)));
            }),
            donde,
          ).toEqual([]);
          // Nada se sale por la derecha: la página no desplaza a lo ancho y ningún botón o enlace
          // del encabezado y de las listas queda fuera de la ventana.
          const fuera = await page.evaluate(() => {
            const w = document.documentElement.clientWidth;
            const malos = [...document.querySelectorAll<HTMLElement>("main a, main button")]
              .filter((x) => {
                const r = x.getBoundingClientRect();
                const st = getComputedStyle(x);
                if (
                  r.width < 2 ||
                  st.visibility === "hidden" ||
                  x.closest("[data-ms-lienzo], [data-ms-semana-rejilla]")
                )
                  return false;
                return r.right > w + 1 || r.left < -1;
              })
              .map((x) => x.textContent?.trim().slice(0, 30));
            return { ancho: document.documentElement.scrollWidth > w + 1, malos };
          });
          expect(fuera, donde).toEqual({ ancho: false, malos: [] });
        }
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ colorScheme: "light" });
    }

    await entrarJefe(page, e.j);
    await revisar("jefe", [
      "[data-boton-urgencias]",
      "[data-sin-cierre]",
      "[data-ms-dia-cab], [data-banda-del-dia]",
    ]);
    await entrarComo(page, e.j, e.j.medicos[0]);
    await revisar("médico de base", [
      "[data-boton-urgencias]",
      "[data-ms-dia-cab], [data-banda-del-dia]",
    ]);
    await expect(page.locator("[data-sin-cierre]")).toHaveCount(0);
    await entrarComo(page, e.j, e.j.residente);
    // Ese prioritario se le avisa encima de la pantalla hasta que lo ve.
    const prioritario = page.getByRole("dialog", { name: /prioritario/ });
    await expect(prioritario).toContainText(`Paciente Prueba Olvido ${suf}`, { timeout: 15_000 });
    await prioritario.getByRole("button", { name: "Enterado" }).click();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await revisar("residente", [
      "[data-boton-urgencias]",
      "[data-ms-dia-cab], [data-banda-del-dia]",
    ]);
    await expect(page.locator("[data-acciones-externa]")).toHaveCount(0);
  });
});

test.describe("Resumen de piso: la suspendida y la cancelada no se van sin rastro", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("programar → suspender o cancelar con motivo → su renglón y el aviso, a 390 y 1280, claro y oscuro", async ({
    page,
  }) => {
    const e = await sembrar();
    const suf = e.s.sufijo;
    const noche = (h: number) => `app.instante_en_unidad('${e.unidadId}', '${e.hoy}', ${h * 60})`;
    // Hoy: una que sigue vigente, una que se suspende por falta de insumos (con una nota larga, que
    // pasa a otro renglón sin cortarse) y una que se cancela por negativa del paciente.
    programarEn(e, await pacienteListo(e, `Paciente Prueba Vigente ${suf}`, "421"), noche(19));
    const sus = programarEn(
      e,
      await pacienteListo(e, `Paciente Prueba Suspendida ${suf}`, "422"),
      noche(21),
    );
    const can = programarEn(
      e,
      await pacienteListo(e, `Paciente Prueba Cancelada ${suf}`, "423"),
      noche(23),
    );
    const nota =
      "El proveedor entrega la placa bloqueada hasta el lunes por la mañana y hay que reconfirmar";
    const jefe = await clienteJefe(e.j);
    for (const [cirugia, tipo, causa, detalle] of [
      [sus.cirugia, "suspendida", "falta_insumos", nota],
      [can.cirugia, "cancelada", "negativa_paciente", null],
    ] as const) {
      const { error } = await jefe.schema("app").rpc("fn_suspender", {
        p_cirugia: cirugia,
        p_tipo: tipo,
        p_causa: causa,
        ...(detalle ? { p_detalle: detalle } : {}),
      });
      expect(error).toBeNull();
    }

    await entrarComo(page, e.j, e.j.residente);
    await page.goto("/hoy");
    // El aviso en «Requiere atención»: uno por cirugía, con su motivo.
    const atencion = page.getByRole("region", { name: "Requiere atención" });
    const avisos = atencion.locator('[data-atencion="suspendidas"]');
    await expect(avisos).toHaveCount(2);
    await expect(atencion).toContainText("Se suspendió la cirugía de la 422 (hoy)");
    await expect(atencion).toContainText("Material · falta de insumos");
    await expect(atencion).toContainText("Se canceló la cirugía de la 423 (hoy)");
    await expect(atencion).toContainText("Negativa del paciente");
    // Lleva a «Programados», donde siguen en su día, aparte de la vigente.
    await esperarHidratacion(avisos.first());
    await avisos.first().click();
    const prog = page.locator('[data-seccion="programados"]');
    await expect(prog).toBeVisible();
    const hoy = prog.locator(`[data-dia="${e.hoy}"]`);
    await expect(hoy.locator("[data-dia-cuenta]")).toHaveText(
      "1 programada · 1 suspendida · 1 cancelada",
    );
    await expect(hoy).toContainText(`Paciente Prueba Vigente ${suf}`);
    const suspendida = hoy.locator('[data-suspendida="suspendida"]');
    await expect(suspendida).toContainText(`Paciente Prueba Suspendida ${suf}`);
    await expect(suspendida).toContainText("Suspendida");
    await expect(suspendida.locator("[data-motivo]")).toHaveText(
      `Material · falta de insumos · ${nota}`,
    );
    await expect(suspendida.locator("[data-reprogramada]")).toHaveCount(0);
    const cancelada = hoy.locator('[data-suspendida="cancelada"]');
    await expect(cancelada).toContainText("Cancelada");
    await expect(cancelada.locator("[data-motivo]")).toHaveText("Negativa del paciente");
    // La cifra de programados cuenta solo la vigente.
    await expect(
      page.locator("[data-programados]").getByRole("button", { name: "Programados con fecha: 1" }),
    ).toBeVisible();

    for (const ancho of [390, 1280])
      for (const tema of ["light", "dark"] as const) {
        await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
        await page.emulateMedia({ colorScheme: tema });
        await page.waitForTimeout(300);
        const donde = `${ancho} · ${tema}`;
        expect(await colisiones(page, '[data-seccion="programados"]'), donde).toEqual([]);
        expect(await colisiones(page, '[data-seccion="atencion"]'), donde).toEqual([]);
      }

    // El renglón abre la ficha del paciente, como los demás.
    await suspendida.click();
    await expect(
      page.getByRole("dialog", { name: `Paciente Prueba Suspendida ${suf}`, exact: true }),
    ).toBeVisible();
  });
});
