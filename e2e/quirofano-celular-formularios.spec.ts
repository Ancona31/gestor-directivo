import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { camposTapados, toquesChicos } from "./apoyo/telefono";
import { APOYO_POR_HORA } from "./apoyo/por-dentro";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Formularios y listas de Quirófano en el celular (maqueta aprobada el 23-dic): urgencia, solicitudes
 * del servicio, mis solicitudes, Configuración › Quirófano, solicitar cirugía y cierre. A 360, 390 y 430 px, claro y oscuro: la
 * página no se desplaza de lado, nada recortado ni encimado, toques de 44 px y, con el teclado
 * abierto, ningún campo queda debajo de la barra. Datos ficticios.
 * Con CAPTURAS_TEL=<carpeta>: capturas de cada pantalla.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(300_000);

const CAPTURAS = process.env.CAPTURAS_TEL;
const ANCHOS = [360, 390, 430] as const;

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
const nssFicticio = () => `98${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

interface Escenario {
  j: Jefatura;
  medico: string;
  hoy: string;
  /** Quien tiene los laboratorios vencidos, quien tiene fecha y quien espera. */
  vencida: string;
  programada: string;
  espera: string;
  estancia: string;
}

let datos: Promise<Escenario> | null = null;
const escenario = () => (datos ??= sembrar());

async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');
        insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                  fija_servicio_hospital_id, ofrece_huecos)
        select '${unidadId}', '${servicioId}', 'Sala 1', '{matutino,vespertino,nocturno}', true, h.id, false
          from public.servicios_hospital h
         where h.unidad_id = '${unidadId}' and h.servicio_argus_id = '${servicioId}' and h.quitado_en is null;
        select app.ms_convertir_fijas('${unidadId}');`);
  const sala = uuid(
    psql(`select id from public.salas where servicio_id = '${servicioId}' limit 1`),
  );
  const hoy = psql(`select app.hoy_de_la_unidad('${unidadId}')`);
  const medico = j.medicos[0];
  const cliente = await dispositivoDe(servicioId, medico);
  const menos = (n: number) => {
    const d = new Date(`${hoy}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
  };
  const cirugias = new Map<string, string>();
  const solicitar = async (paciente: string, dx: string, cx: string, incapacidad = false) => {
    const { error } = await cliente.schema("app").rpc("fn_solicitar_externa", {
      p_paciente: {
        nss: nssFicticio(),
        agregado: "1F1963OR",
        nombre: paciente,
        edad: 63,
        telefono: "9990000001",
      },
      p_cirugia: {
        diagnostico_cie10: "M17.1",
        diagnostico_texto: dx,
        procedimiento_cie9: "81.54",
        procedimiento_texto: cx,
        prioritaria: false,
        ruta: "con_ingreso",
        lado: "derecho",
      },
      p_protocolo: {
        laboratorios: { ok: true, fecha: menos(20) },
        vpo: { ok: true, fecha: menos(20) },
        vpa: { ok: true, fecha: menos(20) },
      },
      p_incapacidad: incapacidad
        ? { tiene: true, tipo: "riesgo_trabajo", inicio: menos(130) }
        : { tiene: false },
      p_material: { requiere: true, texto: "Rodilla total cementada" },
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
    cirugias.set(
      paciente,
      uuid(
        psql(`select c.id from public.cirugias c join public.pacientes p on p.id = c.paciente_id
               where c.servicio_id = '${servicioId}' and p.nombre_completo = '${paciente}'`),
      ),
    );
  };
  const sufijo = randomUUID().slice(0, 4);
  const vencida = `Leticia Pech Moo ${sufijo}`;
  const programada = `María de los Ángeles Guadalupe Hernández-Villanueva Sánchez ${sufijo}`;
  const espera = `Consuelo Baas Tamay ${sufijo}`;
  await solicitar(vencida, "Inestabilidad de rodilla izquierda", "Ligamento cruzado anterior");
  await solicitar(
    programada,
    "Gonartrosis grado 4 derecha con deformidad en varo y contractura en flexión de 15 grados",
    "Prótesis total de rodilla derecha estabilizada posterior con aumento tibial",
    true,
  );
  await solicitar(espera, "Gonartrosis derecha", "Prótesis total de rodilla derecha");
  psql(`alter table public.solicitudes_externa disable trigger fija;
        update public.solicitudes_externa set labs_fecha = labs_fecha - 120 where cirugia_id = '${cirugias.get(vencida)}';
        alter table public.solicitudes_externa enable trigger fija;`);
  const jefeAuth = uuid(
    psql(
      `select auth_user_id from public.personal where servicio_id = '${servicioId}' and tipo = 'jefe'`,
    ),
  );
  const inicio =
    psql(`select ((app.hoy_de_la_unidad('${unidadId}') + 21)::timestamp + interval '8 hours')
                         at time zone app.zona_horaria_unidad('${unidadId}')`);
  psql(`${APOYO_POR_HORA}
        begin;
        select set_config('request.jwt.claim.sub', '${jefeAuth}', true),
               set_config('request.jwt.claims', '{"sub": "${jefeAuth}"}', true);
        select pg_temp.programar_por_hora('${cirugias.get(programada)}', null, '${sala}', '${inicio}'::timestamptz, 120);
        commit;`);
  const { data, error } = await cliente.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: `Armando Pacheco Dzul ${sufijo}`,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1990OR",
    p_diagnostico_cie10: "S82.2",
    p_diagnostico_texto: "Fractura expuesta de tibia derecha",
    p_lado: "derecho",
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_requiere_protocolo: true,
  });
  expect(error).toBeNull();
  return {
    j,
    medico,
    hoy,
    vencida,
    programada,
    espera,
    estancia: uuid((data as { estancia_id: string }).estancia_id),
  };
}

async function telefono(browser: Browser, ancho: number, oscuro: boolean) {
  const { userAgent } = devices["iPhone 15"];
  const ctx = await browser.newContext({
    userAgent,
    viewport: { width: ancho, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: CAPTURAS ? 2 : 1,
    colorScheme: oscuro ? "dark" : "light",
    reducedMotion: "reduce",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return ctx.newPage();
}

async function entrarMedico(page: Page, e: Escenario) {
  await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.medico)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

/** Mide lo que se ve y lo anota con su pantalla, ancho y tema. */
function medidor(page: Page, ancho: number, oscuro: boolean, fallas: string[]) {
  const donde = `${ancho}${oscuro ? " oscuro" : ""}`;
  return async (nombre: string, opciones: { selector?: string; teclado?: boolean } = {}) => {
    await page.waitForTimeout(350);
    const anotar = (l: string[]) => l.forEach((x) => fallas.push(`${donde} ${nombre}: ${x}`));
    if (CAPTURAS) {
      mkdirSync(CAPTURAS, { recursive: true });
      const base = `${CAPTURAS}/${nombre}-${ancho}-${oscuro ? "oscuro" : "claro"}`;
      await page.screenshot({ path: `${base}.png` });
      if (!opciones.selector) await page.screenshot({ path: `${base}-toda.png`, fullPage: true });
    }
    anotar(await colisiones(page, opciones.selector));
    anotar((await toquesChicos(page, opciones.selector)).map((x) => `toque chico ${x}`));
    // El botón del formulario nunca pasa de dos renglones.
    const renglones = await page.evaluate(() => {
      const b = document.querySelector<HTMLElement>(".bf-boton, .cz-guardar");
      if (!b) return 0;
      const e = getComputedStyle(b);
      const alto = b.clientHeight - parseFloat(e.paddingTop) - parseFloat(e.paddingBottom);
      return b.scrollHeight > 48 ? Math.round(alto / parseFloat(e.lineHeight)) : 1;
    });
    if (renglones > 2) anotar([`el botón ocupa ${renglones} renglones`]);
    if (opciones.teclado) anotar((await camposTapados(page)).map((x) => `teclado: ${x}`));
  };
}

async function enCadaTamano(
  browser: Browser,
  recorrido: (
    page: Page,
    medir: ReturnType<typeof medidor>,
    ancho: number,
    oscuro: boolean,
  ) => Promise<void>,
) {
  const fallas: string[] = [];
  for (const ancho of ANCHOS)
    for (const oscuro of [false, true]) {
      const page = await telefono(browser, ancho, oscuro);
      await recorrido(page, medidor(page, ancho, oscuro, fallas), ancho, oscuro);
      await page.context().close();
    }
  expect(fallas).toEqual([]);
}

test("urgencia: primero el paciente y un solo botón que dice qué falta", async ({ browser }) => {
  const e = await escenario();
  await enCadaTamano(browser, async (page, medir) => {
    await entrarMedico(page, e);
    await page.goto("/quirofano/urgencia");
    const boton = page.locator("[data-guardar-urgencia]");
    await expect(boton).toHaveText(/Falta: paciente$/);
    await expect(page.getByRole("group", { name: "Motivo de la urgencia" })).toBeHidden();
    await medir("urgencia-paciente", { teclado: true });
    await page.locator(`[data-paciente-censo="${e.estancia}"]`).click();
    await expect(boton).toHaveText(/Falta: cirugía y motivo$/);
    await medir("urgencia-datos", { teclado: true });
    // El botón con faltas lleva al primer campo pendiente.
    await boton.click();
    await expect(page.getByRole("combobox", { name: /código CIE-9/ })).toBeFocused();
    await page.locator("[data-cambiar-paciente]").click();
    await page.locator("[data-paciente-nuevo]").click();
    await page
      .getByRole("group", { name: "Motivo de la urgencia" })
      .getByRole("button", { name: "Otro" })
      .click();
    await page.getByRole("button", { name: "Aumentar Paquetes globulares" }).click();
    await page.getByRole("switch", { name: "Sin NSS por ahora" }).click();
    await expect(page.locator("[data-pedir-material]")).toHaveText("Elegir material");
    await medir("urgencia-nuevo", { teclado: true });
    // Regresar está siempre a la vista.
    await expect(page.getByRole("link", { name: "Mi servicio" })).toBeVisible();
  });
});

test("mis solicitudes: primero lo que necesita algo del médico", async ({ browser }) => {
  const e = await escenario();
  await enCadaTamano(browser, async (page, medir) => {
    await entrarMedico(page, e);
    await page.goto("/quirofano/mis-solicitudes");
    const grupos = page.locator("[data-mis-solicitudes] [data-grupo]");
    await expect(grupos).toHaveCount(3);
    await expect(grupos.nth(0)).toContainText("Necesita algo de ti");
    await expect(grupos.nth(0)).toContainText(e.vencida);
    await expect(grupos.nth(0).locator("[data-necesita]")).toHaveText("Laboratorios vencidos");
    await expect(grupos.nth(1)).toContainText(e.programada);
    await expect(grupos.nth(2)).toContainText(e.espera);
    await medir("mis-solicitudes");
    await grupos.nth(0).getByRole("button").click();
    await expect(page.locator("[data-detalle-solicitud]")).toContainText("Necesita algo de ti");
    await expect(page.locator('[data-estudio="laboratorios"][data-abierto]')).toContainText(
      "Venció el",
    );
    await page.waitForTimeout(400);
    await medir("mis-solicitudes-detalle", { selector: "dialog[open]" });
  });
});

test("solicitudes del servicio: los conteos filtran y el detalle pone el complemento", async ({
  browser,
}) => {
  const e = await escenario();
  await enCadaTamano(browser, async (page, medir) => {
    await entrarJefe(page, e.j);
    await page.goto("/quirofano/solicitudes");
    const tarjetas = page.locator("[data-tarjetas] [data-solicitud]");
    await expect(tarjetas).toHaveCount(3);
    await medir("solicitudes");
    const enCola = page.locator('[data-conteo="en_cola"]');
    await expect(enCola).toHaveText(/2\s*En cola/);
    await enCola.click();
    await expect(tarjetas).toHaveCount(2);
    await enCola.click();
    await expect(tarjetas).toHaveCount(3);
    await tarjetas.filter({ hasText: e.programada }).click();
    const detalle = page.locator("[data-detalle]");
    await expect(detalle.locator("[data-cirugia-telefono]")).toContainText(
      "Prótesis total de rodilla derecha estabilizada posterior",
    );
    // Nunca el nombre del catálogo (el oficial de 81.54 y de M17.1).
    await expect(detalle).not.toContainText(/reemplazo total de rodilla|primarias unilaterales/i);
    await medir("solicitudes-detalle", { selector: "[data-detalle]" });
    await detalle.getByRole("button", { name: "Cerrar" }).click();
    await page.locator("[data-abrir-filtros]").click();
    await medir("solicitudes-filtros", { selector: "[data-hoja-filtros]" });
  });
});

test("configuración: un renglón por turno y por sala que se abre al tocar", async ({ browser }) => {
  const e = await escenario();
  await enCadaTamano(browser, async (page, medir) => {
    await entrarJefe(page, e.j);
    await page.goto("/configuracion/quirofano");
    await expect(page.getByText("1 propia")).toBeVisible();
    await medir("conf");
    await page.goto("/configuracion/quirofano/salas");
    const turno = page.locator('[data-horario-hospital] [data-turno="matutino"]').first();
    await expect(turno.getByRole("combobox")).toHaveCount(0);
    await expect(page.locator("[data-ya-no-esta]")).toBeHidden();
    await medir("conf-salas");
    await turno.getByRole("button", { expanded: false }).click();
    await expect(turno.getByRole("combobox")).toHaveCount(5);
    const sala = page.locator('article[data-sala="Sala 1"]');
    await sala.locator("[data-abrir-sala]").click();
    await expect(sala.getByRole("grid")).toBeVisible();
    await medir("conf-salas-abiertas", { teclado: true });
    for (const grupo of ["servicios", "festivos", "vigencias", "colegiada"]) {
      await page.goto(`/configuracion/quirofano/${grupo}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForTimeout(300);
      await medir(`conf-${grupo}`);
    }
  });
});

test("solicitar cirugía: tres pasos, un botón que dice qué falta y «‹» regresa un paso", async ({
  browser,
}) => {
  const e = await escenario();
  await enCadaTamano(browser, async (page, medir, ancho, oscuro) => {
    await entrarMedico(page, e);
    await page.goto("/quirofano/solicitar");
    const boton = page.locator("[data-enviar]");
    await expect(boton).toHaveText(/Faltan 5 · sigue: NSS$/);
    await medir("solicitar-paciente", { teclado: true });
    await boton.click();
    await expect(page.locator('[data-campo="nss"]')).toBeFocused();
    await page.locator('[data-campo="nss"]').fill(nssFicticio());
    await page.locator('[data-campo="agregado"]').fill("1F1963OR");
    await page.locator('[data-campo="nombre"]').fill(`Paciente Celular ${ancho} ${oscuro ? 1 : 0}`);
    await expect(boton).toHaveText(/Falta: teléfono$/);
    await page.locator('[data-campo="telefono"]').fill("9990000001");
    await expect(boton).toHaveText(/Seguir$/);
    await boton.click();
    await expect(boton).toHaveText(/Faltan 6 · sigue: diagnóstico$/);
    await page
      .getByRole("radiogroup", { name: "¿Está incapacitado?" })
      .locator("label")
      .filter({ hasText: /^Sí$/ })
      .click();
    await page
      .getByRole("radiogroup", { name: "¿Requiere material de osteosíntesis?" })
      .locator("label")
      .filter({ hasText: /^Sí$/ })
      .click();
    // El panel se abre solo; al cerrarlo sin elegir se ve que falta.
    const panel = page
      .locator("dialog[open]")
      .filter({ has: page.locator("[data-panel-material]") });
    await panel.getByRole("button", { name: "Cerrar" }).click();
    await expect(panel).toHaveCount(0);
    await expect(page.locator("[data-falta-material]")).toBeVisible();
    await page.getByRole("switch", { name: "Requiere sangre" }).click();
    await medir("solicitar-cirugia", { teclado: true });
    // «‹ Paciente» regresa un paso sin perder lo escrito.
    await page.locator("header").getByRole("link", { name: "Paciente" }).click();
    await expect(page).toHaveURL(/\/quirofano\/solicitar$/);
    await expect(page.locator('[data-campo="agregado"]')).toHaveValue("1F1963OR");
    await expect(page.locator("header").getByRole("link", { name: "Mi servicio" })).toBeVisible();
    await page.locator('[data-paso="2"]').click();
    const labs = page.locator('[data-punto="laboratorios"]');
    await labs.getByRole("button", { name: "Hoy" }).click();
    await expect(labs).toContainText("vigente hasta");
    await expect(boton).toHaveText(/Falta: preoperatoria y preanestésica$/);
    await medir("solicitar-protocolo");
    for (const k of ["vpo", "vpa"])
      await page.locator(`[data-punto="${k}"]`).getByRole("button", { name: "Ayer" }).click();
    // Con el protocolo completo dice lo que se quedó atrás y, al tocarlo, lleva ahí.
    await expect(boton).toHaveText(/Faltan \d+ en Cirugía · sigue: diagnóstico$/);
    await boton.click();
    await expect(page.getByRole("combobox", { name: /código CIE-10/ })).toBeFocused();
    await expect(page.locator('[data-paso="1"]')).toHaveAttribute("aria-current", "step");
    await page.locator('[data-paso="2"]').click();
    await labs.locator("[data-adjuntar]").click();
    await page.waitForTimeout(400);
    await medir("solicitar-adjuntar", { selector: "dialog[open]" });
    await page.keyboard.press("Escape");
  });
});

/** Una cirugía de consulta externa que terminó hace una hora, con material pedido. */
async function porCerrar(e: Escenario, conCirujano = true) {
  const servicioId = uuid(e.j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  const medicoId = uuid(
    psql(
      `select id from public.personal where servicio_id = '${servicioId}' and nombre_completo = '${e.medico}'`,
    ),
  );
  const paciente = `Efraín Cetina Uc ${randomUUID().slice(0, 4)}`;
  const cirugia = uuid(
    psql(`with pa as (insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo, sexo)
                      values ('${unidadId}', '${servicioId}', '${nssFicticio()}', '1M1957OR', '${paciente}', 'M') returning id)
          insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado, modalidad, solicitante_id,
                                       cirujano_id, lado, diagnostico_cie10, diagnostico_texto,
                                       procedimiento_planeado_cie9, procedimiento_planeado_texto)
          select '${unidadId}', '${servicioId}', pa.id, 'externa', 'programada', 'hospitalizacion',
                 '${medicoId}', ${conCirujano ? `'${medicoId}'` : "null"}, 'izquierdo', 'T84.0',
                 'Aflojamiento de prótesis de cadera izquierda', '81.53', 'Revisión de cadera izquierda' from pa
          returning id`),
  );
  psql(`with i as (select date_trunc('hour', now() - interval '3 hours') as t),
             u as (select x.* from i, app.quirofano_ubicar('${unidadId}', i.t) x),
             s as (select id from public.salas where servicio_id = '${servicioId}' limit 1),
             h as (select id from public.servicios_hospital where unidad_id = '${unidadId}' and servicio_argus_id = '${servicioId}'),
             p as (insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id,
                                                                fecha, turno, inicio, fin, cirugia_id, estado)
                   select '${unidadId}', '${servicioId}', h.id, s.id, u.fecha, u.turno, i.t, i.t + interval '2 hours',
                          '${cirugia}', 'programada' from s, h, i, u returning id)
        update public.cirugias c set programacion_actual_id = p.id from p where c.id = '${cirugia}';
        insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre, estado)
        values ('${unidadId}', '${servicioId}', 'externa', '${cirugia}', 'Cadera de revisión no cementada', 'solicitado')`);
  return cirugia;
}
const pregunta = (page: Page, id: string) => page.locator(`[data-pregunta="${id}"]`);

test("cierre: «Salió como se planeó» solo pide sangrado y herida; lo demás queda a la vista", async ({
  browser,
}) => {
  const e = await escenario();
  const cirugia = await porCerrar(e);
  await enCadaTamano(browser, async (page, medir, ancho, oscuro) => {
    await entrarMedico(page, e);
    await page.goto(`/quirofano/cierre/${cirugia}`);
    const plan = page.locator("[data-como-se-planeo]");
    await expect(plan).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator(".cz-g button")).toHaveText(
      /Faltan 4 · sigue: si se hizo la planeada$/,
    );
    await medir("cierre-antes", { teclado: true });
    await page.locator(".cz-g button").click();
    await expect(pregunta(page, "planeada")).toBeInViewport({ ratio: 0.5 });
    await expect(pregunta(page, "planeada")).toHaveAttribute("data-falta", "");
    await plan.click();
    await expect(plan).toHaveAttribute("aria-pressed", "true");
    const boton = page.locator(".cz-g button");
    await expect(boton).toHaveText(/Falta: sangrado y tipo de herida$/);
    // Nunca vienen puestos.
    for (const id of ["sangrado", "herida"])
      await expect(pregunta(page, id).locator('[aria-pressed="true"]')).toHaveCount(0);
    const ya = page.locator("[data-precargado]");
    await expect(ya.locator('[data-fila="complicaciones"]')).toContainText("No");
    await expect(ya.locator('[data-fila="material"]')).toContainText("Falta anotarlo");
    await expect(ya.locator('[data-fila="cirujano"]')).toContainText(e.medico);
    await medir("cierre-plan", { teclado: true });
    // Se puede cambiar: deja de decir que salió como se planeó.
    await ya.locator('[data-fila="complicaciones"] > button').click();
    await pregunta(page, "complicaciones").getByRole("button", { name: "Sí", exact: true }).click();
    await expect(plan).toHaveAttribute("aria-pressed", "false");
    for (const fila of ["planeada", "material"])
      await ya.locator(`[data-fila="${fila}"] > button`).click();
    await medir("cierre-abierto");
    await plan.click();
    await expect(boton).toHaveText(/Falta: sangrado y tipo de herida$/);
    await pregunta(page, "realizada").getByRole("button", { name: "No se operó" }).click();
    await medir("cierre-no");
    await expect(boton).toHaveText(/Falta: qué pasó$/);
    if (ancho === 430 && oscuro) {
      await plan.click();
      await pregunta(page, "sangrado").getByRole("button", { name: "100 ml" }).click();
      await pregunta(page, "herida")
        .getByRole("button", { name: "Contaminada", exact: true })
        .click();
      await expect(boton).toHaveText(/Guardar$/);
      await expect(boton).not.toContainText("Falta");
      await boton.click();
      await expect
        .poll(() =>
          psql(`select estado || '|' || herida || '|' || fue_la_planeada || '|' || complicaciones || '|' || sangrado_ml
                  from public.cirugias where id = '${cirugia}'`),
        )
        .toBe("realizada|contaminada|true|false|100");
    }
  });
});

test("cierre en la computadora: el botón llena lo normal y, sin cirujano, lo pide", async ({
  browser,
}) => {
  // Propio: a la misma hora la sala ya está ocupada por la cirugía de la prueba anterior.
  const e = await sembrar();
  const cirugia = await porCerrar(e, false);
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await entrarMedico(page, e);
  await page.goto(`/quirofano/cierre/${cirugia}`);
  await page.locator("[data-como-se-planeo]").click();
  // En grande nada cambia de lugar: las respuestas quedan marcadas en su pregunta.
  await expect(page.locator("[data-precargado]")).toHaveCount(0);
  await expect(
    pregunta(page, "planeada").getByRole("button", { name: "Sí, esa", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    pregunta(page, "complicaciones").getByRole("button", { name: "No", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".cz-g small")).toHaveText(
    "Falta: Sangrado · Quién operó · Tipo de herida",
  );
  expect(await colisiones(page, "[data-cierre]")).toEqual([]);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/cierre-1280.png`, fullPage: true });
  await ctx.close();
});
