import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { devices, expect, test, type Locator, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { elegirCon } from "./apoyo/recorte-quirofano";
import { toquesChicos } from "./apoyo/telefono";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  sinFestivosDeFabrica,
  type Jefatura,
} from "./apoyo/supabase";
import { quitarSesion } from "./apoyo/sesion";

/**
 * «Actualizar estudios» (1416): desde «Mis solicitudes» quien la mandó pone la fecha de uno o varios
 * estudios nuevos y, si los tiene, sus archivos, en un solo «Guardar»; la jefatura, igual, desde
 * «Solicitudes». Lo que la suspensión marcó como faltante, su aviso a la jefatura, dos personas a la
 * vez y la internada, que se lee de Piso. A 390 y 1280, midiendo también 360 y 430, en claro y
 * oscuro. Datos ficticios. Con CAPTURAS_TEL=<carpeta>: capturas.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);

const CAPTURAS = process.env.CAPTURAS_TEL;
const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);
const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};

/** Una solicitud del médico cuyos laboratorios (hace 140 días) ya vencieron. */
async function sembrar() {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const medico = j.medicos[0];
  const hoy = psql(
    `select app.hoy_de_la_unidad(unidad_id) from public.servicios where id = '${servicioId}'`,
  );
  const menos = (n: number) => {
    const d = new Date(`${hoy}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
  };
  const paciente = `Leticia Pech Moo ${randomUUID().slice(0, 4)}`;
  const cliente = await dispositivoDe(servicioId, medico);
  const { data, error } = await cliente.schema("app").rpc("fn_solicitar_externa", {
    p_paciente: {
      nss: `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
      agregado: "1F1963OR",
      nombre: paciente,
      edad: 63,
      telefono: "9990000001",
    },
    p_cirugia: {
      diagnostico_cie10: "M17.1",
      diagnostico_texto: "Gonartrosis derecha",
      procedimiento_cie9: "81.54",
      procedimiento_texto: "Prótesis total de rodilla derecha",
      prioritaria: false,
      ruta: "con_ingreso",
      lado: "derecho",
    },
    p_protocolo: {
      laboratorios: { ok: true, fecha: menos(20) },
      vpo: { ok: true, fecha: menos(20) },
      vpa: { ok: true, fecha: menos(20) },
    },
    p_incapacidad: { tiene: false },
    p_material: { requiere: false },
    p_clave: randomUUID(),
  });
  expect(error).toBeNull();
  const solicitud = uuid(data as string);
  psql(
    `update public.solicitudes_externa set labs_fecha = labs_fecha - 120 where id = '${solicitud}'`,
  );
  const cirugia = uuid(
    psql(`select cirugia_id from public.solicitudes_externa where id = '${solicitud}'`),
  );
  const labs = () =>
    psql(`select labs_fecha from public.solicitudes_externa where id = '${solicitud}'`);
  const vpo = () =>
    psql(`select vpo_fecha from public.solicitudes_externa where id = '${solicitud}'`);
  return { j, medico, hoy, menos, solicitud, cirugia, labs, vpo, servicioId, paciente };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

async function entrarMedico(page: Page, j: Jefatura, medico: string) {
  await quitarSesion(page);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, medico)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/quirofano/mis-solicitudes");
}

const fila = (page: Page, cirugia: string) =>
  page.locator(`[data-solicitud="${cirugia}"]:visible`).first();

/** Sobre el nombre: en el centro del renglón puede haber una burbuja, que no abre el detalle. */
const abrir = (page: Page, cirugia: string) =>
  fila(page, cirugia).click({ position: { x: 24, y: 18 } });

const estudio = (dentro: Locator, punto: string) => dentro.locator(`[data-estudio="${punto}"]`);
const guardar = (page: Page) => page.locator("[data-guardar]:visible");
const pdf = (name: string) => ({ name, mimeType: "application/pdf", buffer: PDF });

for (const t of [
  { nombre: "teléfono 390", ancho: 390, alto: 844, telefono: true, medir: [360, 390, 430] },
  { nombre: "escritorio 1280", ancho: 1280, alto: 800, telefono: false, medir: [1280] },
]) {
  test.describe(t.nombre, () => {
    const { userAgent, isMobile, hasTouch } = devices["iPhone 15"];
    test.use({
      viewport: { width: t.ancho, height: t.alto },
      reducedMotion: "reduce",
      ...(t.telefono ? { userAgent, isMobile, hasTouch } : {}),
    } as Parameters<typeof test.use>[0]);

    test("varios estudios en un guardado, con archivo; los de antes quedan aparte", async ({
      page,
      context,
    }) => {
      await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
      const e = await sembrar();
      // El detalle: una hoja en el teléfono; en la computadora, el panel de «Solicitudes».
      const encima = t.telefono ? "dialog[open]" : "[data-detalle]";
      const medir = async (nombre: string) => {
        for (const ancho of t.medir)
          for (const colorScheme of ["light", "dark"] as const) {
            await page.setViewportSize({ width: ancho, height: t.alto });
            await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
            await page.waitForTimeout(300);
            const donde = `${nombre} ${ancho} ${colorScheme}`;
            if (CAPTURAS) {
              mkdirSync(CAPTURAS, { recursive: true });
              await page.screenshot({
                path: `${CAPTURAS}/renovar-${nombre}-${ancho}-${colorScheme}.png`,
              });
            }
            expect(await colisiones(page, encima), donde).toEqual([]);
            if (t.telefono)
              expect(await toquesChicos(page, "dialog[open]"), `${donde}: toques`).toEqual([]);
          }
        await page.setViewportSize({ width: t.ancho, height: t.alto });
        await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
      };

      await entrarMedico(page, e.j, e.medico);
      if (t.telefono)
        await expect(fila(page, e.cirugia).locator("[data-necesita]")).toContainText([
          /Laboratorios/,
        ]);
      else await expect(fila(page, e.cirugia).locator("[data-actualizar-renglon]")).toBeVisible();
      await abrir(page, e.cirugia);
      const detalle = page.locator("[data-detalle-solicitud]");
      const labs = estudio(detalle, "laboratorios");
      const vpo = estudio(detalle, "vpo");
      // Solo el vencido llega abierto; los otros, con «Actualizar».
      await expect(detalle.locator("[data-estudio][data-abierto]")).toHaveCount(1);
      await expect(labs).toContainText("Venció el");
      await expect(guardar(page)).toBeDisabled();
      await medir("vencido");

      // Una fecha que también venció no se puede guardar; ayer sí.
      await labs.locator('[data-fecha="laboratorios"]').fill(e.menos(120));
      await expect(guardar(page)).toBeDisabled();
      await expect(page.locator("[data-barra]:visible")).toContainText("Revisa la fecha de");
      await labs.getByRole("button", { name: "Ayer", exact: true }).click();
      await expect(labs).toContainText("Vigente hasta el");
      await elegirCon(labs.locator('[data-subir="laboratorios"]'), "pdf", pdf("labs-nuevos.pdf"));
      await expect(labs).toContainText("labs-nuevos.pdf");

      // La valoración, de una vez: con archivo y sin fecha, la pide.
      await vpo.locator('[data-actualizar="vpo"]').click();
      await elegirCon(vpo.locator('[data-subir="vpo"]'), "pdf", pdf("vpo-nueva.pdf"));
      await expect(page.locator("[data-barra]:visible")).toContainText("Falta la fecha de");
      await expect(guardar(page)).toBeDisabled();
      await vpo.getByRole("button", { name: "Hoy", exact: true }).click();
      await expect(guardar(page)).toHaveText("Guardar los 2");
      await medir("elegida");
      await guardar(page).click();

      await expect(detalle.getByRole("status").first()).toContainText("actualizados");
      await expect(detalle.locator("[data-estudio][data-abierto]")).toHaveCount(0);
      for (const x of [labs, vpo])
        await expect(x.getByRole("button", { name: /^Ver archivo 1/ })).toBeVisible({
          timeout: 20_000,
        });
      expect(e.labs()).toBe(e.menos(1));
      expect(e.vpo()).toBe(e.hoy);
      await medir("guardado");

      // Unos más nuevos: los de ayer pasan a «Anteriores» con su fecha.
      await labs.locator('[data-actualizar="laboratorios"]').click();
      await labs.getByRole("button", { name: "Hoy", exact: true }).click();
      await guardar(page).click();
      const anteriores = labs.getByRole("button", { name: "Anteriores (1)" });
      await expect(anteriores).toBeVisible({ timeout: 20_000 });
      await anteriores.click();
      await expect(labs.locator(`[data-anteriores="${e.menos(1)}"]`)).toContainText("Ver");
      await medir("anteriores");
      await page.keyboard.press("Escape");
      await expect(detalle).toHaveCount(0);
      await expect(page.locator("[data-necesita]")).toHaveCount(0);
      await expect(page.locator("[data-actualizar-renglon]")).toHaveCount(0);

      // El jefe los ve vigentes en «Solicitudes».
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await abrir(page, e.cirugia);
      await expect(estudio(page.locator("[data-detalle]"), "laboratorios")).toContainText(
        "Vigente hasta el",
      );
    });

    test("internada con protocolo: se lee de Piso y aquí no se captura", async ({
      page,
      context,
    }) => {
      await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
      const e = await sembrar();
      psql(`insert into public.estancias (unidad_id, servicio_id, paciente_id, clave_idempotencia, via_ingreso, edad_al_ingreso, cama,
                                          diagnostico_cie10, diagnostico_texto, requiere_protocolo)
            select c.unidad_id, c.servicio_id, c.paciente_id, gen_random_uuid(), 'urgencias', 63, '412',
                   'M17.1', 'Gonartrosis derecha', true
              from public.cirugias c where c.id = '${e.cirugia}'`);
      await entrarMedico(page, e.j, e.medico);
      await expect(page.locator("[data-actualizar-renglon]")).toHaveCount(0);
      await abrir(page, e.cirugia);
      const detalle = page.locator("[data-detalle-solicitud]");
      await expect(detalle).toContainText("Está en la cama 412. Se leen de Piso");
      await expect(estudio(detalle, "laboratorios")).toContainText("Aún no está en Piso");
      await expect(detalle.locator("[data-actualizar], [data-abierto]")).toHaveCount(0);
      expect(await colisiones(page, t.telefono ? "dialog[open]" : "[data-detalle]")).toEqual([]);
    });
  });
}

test.describe("con la jefatura, a 1280 px", () => {
  test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" } as Parameters<
    typeof test.use
  >[0]);

  test("se suspende marcando lo que falta; al completarlo se le avisa y la abre para reprogramar", async ({
    page,
    context,
  }) => {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
    const e = await sembrar();
    const unidad = uuid(
      psql(`select unidad_id from public.servicios where id = '${e.servicioId}'`),
    );
    psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidad}', '${e.servicioId}');
          select app.quirofano_sembrar('${unidad}', '${e.servicioId}');`);
    sinFestivosDeFabrica(unidad, e.servicioId);
    psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                    fija_servicio_hospital_id, ofrece_huecos)
          select '${unidad}', '${e.servicioId}', 'Sala 1', '{matutino,vespertino,nocturno}', true, h.id, false
            from public.servicios_hospital h
           where h.unidad_id = '${unidad}' and h.servicio_argus_id = '${e.servicioId}' and h.quitado_en is null`);
    psql(`select app.ms_convertir_fijas('${unidad}')`);
    // Los laboratorios vigentes otra vez: lo que falta es lo que se marque.
    psql(
      `update public.solicitudes_externa set labs_fecha = labs_fecha + 120 where id = '${e.solicitud}'`,
    );
    psql(`with i as (select date_trunc('hour', now() - interval '3 hours') as t),
               u as (select x.* from i, app.quirofano_ubicar('${unidad}', i.t) x),
               p as (insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id,
                                                                  sala_id, fecha, turno, inicio, fin, cirugia_id, estado)
                     select '${unidad}', '${e.servicioId}', h.id, s.id, u.fecha, u.turno,
                            i.t, i.t + interval '2 hours', '${e.cirugia}', 'programada'
                       from public.salas s, public.servicios_hospital h, i, u
                      where s.servicio_id = '${e.servicioId}' and h.unidad_id = '${unidad}'
                        and h.servicio_argus_id = '${e.servicioId}' and h.quitado_en is null
                     returning id)
          update public.cirugias c set programacion_actual_id = p.id, estado = 'programada' from p
           where c.id = '${e.cirugia}'`);

    await entrarJefe(page, e.j);
    await page.goto(`/quirofano/cierre/${e.cirugia}`);
    await page.getByRole("button", { name: "No se operó", exact: true }).click();
    await expect(page.locator("[data-falta-estudio]")).toHaveCount(0);
    await page.getByRole("button", { name: /^Se suspendió/ }).click();
    await page.getByRole("button", { name: "Recursos del hospital" }).click();
    await page.getByRole("button", { name: "Falta de tiempo quirúrgico" }).click();
    for (const k of ["laboratorios", "vpa"])
      await page.locator(`[data-falta-estudio="${k}"]`).click();
    if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/suspender-que-falta.png` });
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("heading", { name: "Suspendida" })).toBeVisible();

    // Quien la mandó: los dos marcados llegan abiertos. Con uno solo, todavía falta el otro.
    await entrarMedico(page, e.j, e.medico);
    await abrir(page, e.cirugia);
    const detalle = page.locator("[data-detalle-solicitud]");
    await expect(detalle.locator("[data-estudio][data-abierto]")).toHaveCount(2);
    await expect(estudio(detalle, "vpa")).toContainText("Falta el nuevo");
    await estudio(detalle, "laboratorios")
      .getByRole("button", { name: "Hoy", exact: true })
      .click();
    await guardar(page).click();
    await expect(detalle.getByRole("status").first()).toContainText(/Todavía falta/);
    await estudio(detalle, "vpa").getByRole("button", { name: "Ayer", exact: true }).click();
    await guardar(page).click();
    await expect(detalle.getByRole("status").first()).toContainText("Ya no falta nada");
    if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/ya-no-falta.png` });

    // La jefatura: el aviso en su tablero la abre tomada para reprogramar.
    await entrarJefe(page, e.j);
    const aviso = page.locator('[data-decision="externa-completa"]');
    await expect(aviso).toContainText(`Ya no le falta nada: ${e.paciente}`);
    if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/aviso-tablero.png`, fullPage: true });
    await aviso.getByRole("link", { name: "Reprogramar" }).click();
    await expect(page).toHaveURL(/\/quirofano/, { timeout: 30_000 });
    await expect(page.locator("body")).toContainText(e.paciente, { timeout: 30_000 });
  });

  test("dos personas: la jefatura también actualiza; si ya había otra fecha, se elige cuál queda", async ({
    page,
    context,
    browser,
  }) => {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
    const e = await sembrar();
    psql(`insert into public.proteccion_guardados (unidad_id, servicio_id, modulo, activo)
          select unidad_id, id, 'quirofano', true from public.servicios where id = '${e.servicioId}'
          on conflict (servicio_id, modulo) do update set activo = true`);
    await entrarMedico(page, e.j, e.medico);
    await abrir(page, e.cirugia);
    const detalle = page.locator("[data-detalle-solicitud]");
    await estudio(detalle, "laboratorios")
      .getByRole("button", { name: "Hoy", exact: true })
      .click();

    const otro = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const jefe = await otro.newPage();
    await entrarJefe(jefe, e.j);
    await jefe.goto("/quirofano/solicitudes");
    await abrir(jefe, e.cirugia);
    const suDetalle = jefe.locator("[data-detalle]");
    await suDetalle.locator('[data-actualizar="laboratorios"]').click();
    await estudio(suDetalle, "laboratorios")
      .getByRole("button", { name: "Ayer", exact: true })
      .click();
    await guardar(jefe).click();
    await expect(suDetalle.locator("[data-abierto]")).toHaveCount(0);
    await otro.close();
    expect(e.labs()).toBe(e.menos(1));

    await guardar(page).click();
    const choque = page.getByRole("dialog", { name: "Ya pusieron otra fecha" });
    await expect(choque).toBeVisible();
    expect(e.labs()).toBe(e.menos(1));
    if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/choque.png` });
    await choque.getByRole("button", { name: /^Poner / }).click();
    await expect(choque).toHaveCount(0);
    await expect.poll(() => e.labs()).toBe(e.hoy);
    await expect(estudio(detalle, "laboratorios")).not.toHaveAttribute("data-abierto", "");
  });

  test("otra persona puso una más nueva: se queda, se ve arriba, y se dice que falta guardar lo demás", async ({
    page,
    context,
    browser,
  }) => {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
    const e = await sembrar();
    psql(`insert into public.proteccion_guardados (unidad_id, servicio_id, modulo, activo)
          select unidad_id, id, 'quirofano', true from public.servicios where id = '${e.servicioId}'
          on conflict (servicio_id, modulo) do update set activo = true`);
    await entrarMedico(page, e.j, e.medico);
    await abrir(page, e.cirugia);
    const detalle = page.locator("[data-detalle-solicitud]");
    const elegir = (dentro: Locator, punto: string, dia: string) =>
      estudio(dentro, punto).getByRole("button", { name: dia, exact: true }).click();
    await elegir(detalle, "laboratorios", "Ayer");
    await detalle.locator('[data-actualizar="vpo"]').click();
    await elegir(detalle, "vpo", "Hoy");

    const otro = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const jefe = await otro.newPage();
    await entrarJefe(jefe, e.j);
    await jefe.goto("/quirofano/solicitudes");
    await abrir(jefe, e.cirugia);
    const suDetalle = jefe.locator("[data-detalle]");
    await suDetalle.locator('[data-actualizar="laboratorios"]').click();
    await elegir(suDetalle, "laboratorios", "Hoy");
    await guardar(jefe).click();
    await expect(suDetalle.locator("[data-abierto]")).toHaveCount(0);
    await otro.close();

    await guardar(page).click();
    await expect(detalle).toContainText(
      /fecha más nueva de laboratorios.*Falta guardar lo demás\./,
    );
    await expect(estudio(detalle, "laboratorios")).not.toHaveAttribute("data-abierto", "");
    await expect(estudio(detalle, "laboratorios")).not.toContainText("Venció");
    expect(e.vpo()).toBe(e.menos(20));
    await guardar(page).click();
    await expect.poll(() => e.vpo()).toBe(e.hoy);
    expect(e.labs()).toBe(e.hoy);
  });
});
