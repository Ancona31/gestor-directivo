import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { camposTapados, toquesChicos } from "./apoyo/telefono";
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
 * del servicio, mis solicitudes y Configuración › Quirófano. A 360, 390 y 430 px, claro y oscuro: la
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
      p_paciente: { nss: nssFicticio(), agregado: "1F1963OR", nombre: paciente, edad: 63 },
      p_cirugia: {
        diagnostico_cie10: "M17.1",
        diagnostico_texto: dx,
        procedimiento_cie9: "81.54",
        procedimiento_texto: cx,
        prioritaria: false,
        ruta: "con_ingreso",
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
  psql(`begin;
        select set_config('request.jwt.claim.sub', '${jefeAuth}', true),
               set_config('request.jwt.claims', '{"sub": "${jefeAuth}"}', true);
        set local role authenticated;
        select app.fn_programar('${cirugias.get(programada)}', null, '${sala}', '${inicio}'::timestamptz, 120);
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
    await page.getByRole("switch", { name: "Requiere material" }).click();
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
    await expect(page.locator("[data-detalle-solicitud]")).toContainText("Laboratorios vencidos");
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
