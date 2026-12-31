import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  horaLocalDelServicio,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// La entrega de guardia enseña todo lo que se operó, y quien debía recibir una entrega tardía ve las
// dos (Ángel, 26 dic; 1403). Contra el Supabase local, con datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Capturas a 390 y 1280, claro y oscuro: solo con CAPTURAS_ENTREGA_75=<carpeta>. */
const CAPTURAS = process.env.CAPTURAS_ENTREGA_75;
async function fotos(page: Page, nombre: string, aLaVista: () => Promise<void>) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  const antes = page.viewportSize()!;
  for (const [ancho, alto] of [
    [390, 844],
    [1280, 860],
  ])
    for (const tema of ["light", "dark"] as const) {
      await page.setViewportSize({ width: ancho, height: alto });
      await page.emulateMedia({ colorScheme: tema });
      await aLaVista();
      await page.waitForTimeout(700);
      await page.screenshot({
        path: `${CAPTURAS}/${nombre}-${ancho}-${tema === "light" ? "claro" : "oscuro"}.png`,
      });
    }
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize(antes);
}

type Letra = "A" | "B" | "C";

/** Tres guardias, con un residente cada una. */
async function conTresGuardias() {
  const sufijo = Math.random().toString(16).slice(2, 8);
  const b = `Residente Guardia B ${sufijo}`;
  const c = `Residente Guardia C ${sufijo}`;
  const j = await sembrarJefatura({
    otrosResidentes: [
      { nombre: b, grado: "R4", guardia: "B" },
      { nombre: c, grado: "R3", guardia: "C" },
    ],
  });
  const quien: Record<Letra, string> = { A: j.residente, B: b, C: c };
  return { j, quien };
}

/** La guardia de un día respecto del de ahora (0: la que cubre hoy; −1: la que debe la entrega). */
const letra = (j: Jefatura, dias: number) =>
  psql(`select g.nombre from app.guardia_del_dia('${j.servicioId}',
          app.dia_de_guardia_de('${j.servicioId}', now()) + ${dias}) g`) as Letra;

async function entrar(page: Page, j: Jefatura, quien: string) {
  await page.context().clearCookies();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, quien)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}

/**
 * Pone el hospital a esa hora (con los minutos de ahora): a un lado y otro de las 05:00 y de las
 * 07:00. `despuesDe`: la que se puso antes, el mismo día. El minuto exacto (04:59, 05:00, 06:59,
 * 07:00 y 07:01) lo prueba supabase/tests/1403_dos_entregas.sql.
 */
const seranLas = (j: Jefatura, hora: number, despuesDe?: number) =>
  horaLocalDelServicio(j.servicioId, hora, despuesDe);

const paso = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");

/** Abre la entrega; devuelve su último paso y cuántos «Siguiente» fueron. */
async function hastaElFinal(page: Page, ruta: string | null = "/hoy/entrega") {
  if (ruta) await page.goto(ruta);
  const pregunta = paso(page).locator("[data-pregunta]");
  await expect(pregunta).toBeAttached({ timeout: 20_000 });
  await esperarHidratacion(page.getByRole("dialog").getByRole("button"));
  let toques = 0;
  for (; toques < 30; toques++) {
    if (/ entrega a Guardia /.test((await pregunta.textContent()) ?? "")) break;
    await paso(page).getByRole("button", { name: "Siguiente" }).first().click();
  }
  return { pregunta, toques };
}

/** Lo entregado: «guardia>guardia|tarde|recibió». */
const entregado = (j: Jefatura) =>
  psql(`select coalesce(string_agg(ge.nombre || '>' || gr.nombre || '|' || e.tarde || '|' ||
                                   coalesce(p.nombre_completo, '-'), ' · ' order by e.relevo), '')
          from public.entregas_guardia e
          join public.guardias ge on ge.id = e.guardia_entrega_id
          join public.guardias gr on gr.id = e.guardia_recibe_id
          left join public.acuses_entrega a on a.entrega_id = e.id and a.servicio_id = e.servicio_id
          left join public.personal p on p.id = a.recibio_por
         where e.servicio_id = '${j.servicioId}'`);

/** Una entrega ya cerrada, `minutos` antes de ahora, del relevo del día de guardia de entonces. */
async function yaEntregada(j: Jefatura, quien: string, minutos = 1) {
  const persona = await idDe(j.servicioId, quien);
  psql(`insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde,
                                             entrega_por, pacientes, entregada_en, relevo, tarde)
        select s.unidad_id, s.id, gen_random_uuid(), app.inicio_guardia_del_relevo(s.id, d.dia),
               '${persona}', 0, d.en, d.dia, true
          from public.servicios s
         cross join lateral (select now() - interval '${minutos} minutes' as en) t
         cross join lateral (select t.en, app.dia_de_guardia_de(s.id, t.en) as dia) d
         where s.id = '${j.servicioId}'`);
}

test("la tardía, antes y después de las 05:00: quien la recibe ve las dos, y entrega la suya con los mismos toques", async ({
  page,
}) => {
  const { j, quien } = await conTresGuardias();
  seranLas(j, 4);
  const debe = letra(j, -1);
  const recibe = letra(j, 0);
  const sigue = letra(j, 1);
  // Antes de las 05:00, sin entregar: una sola, la que se debe. Todavía no le toca la suya.
  await entrar(page, j, quien[recibe]);
  await expect(page.locator('[data-seccion="guardia"]')).toContainText(
    `No se ha entregado la guardia ${debe}`,
  );
  let e = await hastaElFinal(page);
  await expect(e.pregunta).toHaveText(`Guardia ${debe} entrega a Guardia ${recibe}`);
  await expect(page.locator("[data-acuse]")).toHaveCount(0);

  // Desde las 05:00, sin entregar: ya es la suya, y la que se debe se sigue diciendo.
  seranLas(j, 5, 4);
  e = await hastaElFinal(page);
  await expect(e.pregunta).toHaveText(`Guardia ${recibe} entrega a Guardia ${sigue}`);
  await expect(paso(page).getByRole("button", { name: "Entregar guardia" })).toBeVisible();
  await expect(page.locator("[data-acuse]")).toHaveCount(0);
  const toques = e.toques;

  // La que debe entrega ahora, tarde.
  await entrar(page, j, quien[debe]);
  e = await hastaElFinal(page);
  await expect(e.pregunta).toHaveText(`Guardia ${debe} entrega a Guardia ${recibe}`);
  await paso(page).getByRole("button", { name: "Entregar guardia" }).click();
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText(
    "Entrega cerrada",
  );
  expect(entregado(j)).toBe(`${debe}>${recibe}|true|-`);

  // Quien la recibe: «Ahora» sigue siendo entregar la suya; la tardía, en «Requiere atención».
  await entrar(page, j, quien[recibe]);
  await expect(page.locator("[data-ahora='entrega']")).toContainText("Toca entregar la guardia");
  const renglon = page.locator("[data-atencion='por-recibir']");
  await expect(renglon).toContainText(
    new RegExp(`La Guardia ${debe} entregó tarde, a las \\d{2}:\\d{2}`),
  );
  await expect(renglon).toContainText(`Guardia ${debe} → Guardia ${recibe} · guardia del `);
  await fotos(page, "1-hoy-dos-entregas", () => renglon.scrollIntoViewIfNeeded());

  // En la entrega: la suya, con los mismos toques de antes, y arriba la otra con su «Recibido».
  e = await hastaElFinal(page);
  await expect(e.pregunta).toHaveText(`Guardia ${recibe} entrega a Guardia ${sigue}`);
  expect(e.toques).toBe(toques);
  const otra = paso(page).locator("[data-acuse='aparte']");
  await expect(otra).toContainText(`La Guardia ${debe} entregó tarde, a las `);
  await expect(otra).toContainText(`Guardia ${debe} → Guardia ${recibe} · guardia del `);
  await expect(paso(page).getByRole("button", { name: "Entregar guardia" })).toBeVisible();
  await fotos(page, "2-entrega-propia-con-la-tardia", () => otra.scrollIntoViewIfNeeded());
  await otra.getByRole("button", { name: "Recibido" }).click();
  await expect(otra.locator("[data-acuse-entrega='recibida']")).toContainText(
    `Recibida por ${quien[recibe]}`,
  );
  // Y entrega la suya ahí mismo.
  await paso(page).getByRole("button", { name: "Entregar guardia" }).click();
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText(
    "Entrega cerrada",
  );
  expect(entregado(j)).toBe(`${debe}>${recibe}|true|${quien[recibe]} · ${recibe}>${sigue}|false|-`);
});

test("la tardía, antes y después de las 07:00: se lee y se recibe; pasadas las 07:00 ya no, y queda «Sin acuse»", async ({
  page,
}) => {
  const { j, quien } = await conTresGuardias();
  seranLas(j, 6);
  const debe = letra(j, -1);
  const recibe = letra(j, 0);
  const sigue = letra(j, 1);
  await yaEntregada(j, quien[debe]);
  expect(entregado(j)).toBe(`${debe}>${recibe}|true|-`);
  await entrar(page, j, quien[recibe]);
  const renglon = page.locator("[data-atencion='por-recibir']");
  await expect(renglon.locator("[data-recibido]")).toBeVisible();
  // «Ver la entrega»: la de la guardia que la debía, con su nombre; nada que entregar ahí.
  const verla = renglon.getByRole("link", { name: "Ver la entrega" });
  await esperarHidratacion(verla);
  await verla.click();
  await expect(page).toHaveURL(/ver=por-recibir$/);
  let e = await hastaElFinal(page, null);
  await expect(e.pregunta).toHaveText(`Guardia ${debe} entrega a Guardia ${recibe}`);
  await expect(paso(page).getByRole("button", { name: "Entregar guardia" })).toHaveCount(0);
  await expect(paso(page).locator("#f-recibido")).toBeVisible();
  await fotos(page, "3-la-tardia-completa", async () => undefined);
  // Dan las 07:00 con la pantalla abierta: la base ya no la acepta y se dice.
  seranLas(j, 7, 6);
  await paso(page).locator("#f-recibido").click();
  await expect(page.getByText("Esa entrega es de un relevo anterior").first()).toBeVisible();
  expect(entregado(j)).toBe(`${debe}>${recibe}|true|-`);
  // A la de ahora se va con un toque, sin cerrar antes el aviso.
  await paso(page).getByRole("link", { name: "Ver la entrega de ahora" }).click();
  await expect(e.pregunta).toHaveText(`Guardia ${recibe} entrega a Guardia ${sigue}`);

  await page.goto("/hoy");
  await expect(page.locator('[data-seccion="guardia"]')).toContainText(
    `No se ha entregado la guardia ${recibe}`,
  );
  await expect(page.locator("[data-recibido]")).toHaveCount(0);
  await expect(renglon).toHaveCount(0);
  // Aunque abra la dirección a mano, ve la suya.
  e = await hastaElFinal(page, "/hoy/entrega?ver=por-recibir");
  await expect(e.pregunta).toHaveText(`Guardia ${recibe} entrega a Guardia ${sigue}`);
  await expect(paso(page).getByRole("button", { name: "Entregar guardia" })).toBeVisible();
  await expect(page.locator("[data-acuse]")).toHaveCount(0);
  await page.goto("/hoy/entregas");
  await expect(page.locator("[data-entrega-anterior] [data-acuse-entrega]").first()).toHaveText(
    /Sin acuse/,
  );
});

for (const caso of ["ya no se acepta", "se recibe"] as const)
  test(`la tardía, si ${caso}: la pantalla no cambia sola y otro toque ahí mismo no entrega la guardia`, async ({
    page,
  }) => {
    const { j, quien } = await conTresGuardias();
    seranLas(j, 6);
    const debe = letra(j, -1);
    const recibe = letra(j, 0);
    const sigue = letra(j, 1);
    await yaEntregada(j, quien[debe]);
    await entrar(page, j, quien[recibe]);
    const { pregunta } = await hastaElFinal(page, "/hoy/entrega?ver=por-recibir");
    const suya = `Guardia ${debe} entrega a Guardia ${recibe}`;
    const entregar = page.getByRole("button", { name: "Entregar guardia" });
    await expect(pregunta).toHaveText(suya);
    // Su lugar, ya quieto: mientras la pantalla entra, el botón se mueve.
    await paso(page).locator("#f-recibido").click({ trial: true });
    const boton = (await paso(page).locator("#f-recibido").boundingBox())!;
    const tocar = () => page.mouse.click(boton.x + boton.width / 2, boton.y + boton.height / 2);

    if (caso === "ya no se acepta") {
      // Dan las 07:00 y nadie toca nada; se va a otra aplicación y vuelve.
      seranLas(j, 7, 6);
      await page.evaluate(() => {
        document.dispatchEvent(new Event("visibilitychange"));
        window.dispatchEvent(new Event("focus"));
      });
      await page.waitForTimeout(3_000);
      await expect(pregunta).toHaveText(suya);
      await expect(paso(page).locator("#f-recibido")).toBeVisible();
    }
    // Doble toque, y uno más cuando la respuesta ya llegó.
    await tocar();
    await page.waitForTimeout(150);
    await tocar();
    const aviso = page.locator("[data-acuse-rechazado]");
    const recibida = page.locator("[data-acuse-entrega='recibida']");
    await expect(caso === "se recibe" ? recibida : aviso).toBeVisible();
    await page.waitForTimeout(3_000);
    await tocar();
    await page.waitForTimeout(1_000);
    await expect(pregunta).toHaveText(suya);
    await expect(entregar).toHaveCount(0);
    await expect(page.locator("#f-recibido")).toHaveCount(0);
    const recibio = caso === "se recibe" ? quien[recibe] : "-";
    expect(entregado(j)).toBe(`${debe}>${recibe}|true|${recibio}`);

    if (caso === "se recibe") await expect(aviso).toHaveCount(0);
    else {
      // El aviso sigue a la vista hasta que se cierra con su botón; cerrarlo no cambia de entrega.
      await expect(aviso).toBeInViewport();
      await expect(aviso).toContainText("Esa entrega es de un relevo anterior");
      await aviso.getByRole("button", { name: "Cerrar" }).click();
      await expect(aviso).toHaveCount(0);
      await expect(pregunta).toHaveText(suya);
    }
    // A la suya va con un toque.
    await paso(page).getByRole("link", { name: "Ver la entrega de ahora" }).click();
    await expect(pregunta).toHaveText(`Guardia ${recibe} entrega a Guardia ${sigue}`);
    await expect(entregar).toBeVisible();
    expect(entregado(j)).toBe(`${debe}>${recibe}|true|${recibio}`);
  });

test("solo la ve quien la recibe; y si a él le entregan a tiempo mientras se debe otra, también la recibe", async ({
  page,
}) => {
  const { j, quien } = await conTresGuardias();
  seranLas(j, 5);
  const debe = letra(j, -1);
  const recibe = letra(j, 0);
  const sigue = letra(j, 1);
  // La que recibió entrega la suya, a tiempo; la anterior todavía se debe.
  await entrar(page, j, quien[recibe]);
  await hastaElFinal(page);
  await paso(page).getByRole("button", { name: "Entregar guardia" }).click();
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText(
    "Entrega cerrada",
  );
  // La que debe: ve la suya y nada que recibir.
  await entrar(page, j, quien[debe]);
  await expect(page.locator("[data-recibido]")).toHaveCount(0);
  // La que sigue: «Recibido» desde «Ahora», aunque la entrega que se ve sea la que se debe.
  await entrar(page, j, quien[sigue]);
  await expect(page.locator("[data-ahora='entrega']")).toContainText(
    `La Guardia ${recibe} entregó el piso a las `,
  );
  await page.locator("[data-ahora='entrega'] [data-recibido]").click();
  await expect(page.locator("[data-recibido]")).toHaveCount(0);
  expect(entregado(j)).toBe(`${recibe}>${sigue}|false|${quien[sigue]}`);
});

test("todo lo que se operó: dos del mismo paciente, quien no se internó y la que se cerró después; y las tres cuentas", async ({
  page,
}) => {
  const { j, quien } = await conTresGuardias();
  // Las 10:xx: la guardia que terminó a las 07:00 todavía debe su entrega.
  horaLocalDelServicio(j.servicioId, 10);
  const debe = letra(j, -1);
  const antes = letra(j, -2);
  const cliente = await dispositivoDe(j.servicioId, quien[debe]);
  const app = cliente.schema("app");
  /** Horas contadas desde las 07:00 de hoy. */
  const en = (horas: number) =>
    psql(`select to_json(app.inicio_de_guardia('${j.servicioId}', app.dia_de_guardia_de('${j.servicioId}', now()))
                         + interval '${Math.round(horas * 60)} minutes')#>>'{}'`);
  const cirujano = await idDe(j.servicioId, j.medicos[0]);
  let n = 0;
  async function operar(paciente: object, que: string, entro: number, cierre: object | null) {
    const { data, error } = await app.rpc("fn_solicitar_urgencia", {
      p_paciente: paciente as never,
      p_datos: {
        entrada_en: en(entro),
        diagnostico_cie10: "S82.2",
        diagnostico_texto: "Fractura expuesta de tibia",
        procedimiento_cie9: "78.17",
        procedimiento_texto: que,
        motivo: "fractura_expuesta",
        cirujano_id: cirujano,
      },
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
    if (cierre) {
      const r = await app.rpc("fn_cerrar_cirugia", {
        p_cirugia: data as string,
        p_datos: {
          fue_la_planeada: true,
          complicaciones: false,
          sangrado_ml: 50,
          entrada: en(entro),
          salida: en(entro + 1),
          mayor: true,
          herida: "limpia",
          sale: "en_evolucion",
          razon: "se_agravo",
          ...cierre,
        },
      });
      expect(r.error).toBeNull();
    }
    return data as string;
  }
  const fuera = (nombre: string) => ({
    nombre,
    edad: "46",
    sexo: "M",
    nss: `13717100${String(++n).padStart(2, "0")}`,
    agregado: "1M1980OR",
  });
  const { data: ingreso, error } = await app.rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "S82.2",
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: "Ficticio Dos Cirugías",
    p_via_ingreso: "urgencias",
    p_nss: "1371710099",
    p_agregado: "1M1980OR",
    p_diagnostico_texto: "Fractura expuesta de tibia",
    p_requiere_protocolo: false,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_lado: "derecho",
    p_ingreso_en: en(-40),
  });
  expect(error).toBeNull();
  const estancia = (ingreso as unknown as { estancia_id: string }).estancia_id;
  await operar({ estancia_id: estancia }, "Lavado de tibia", -17, {});
  await operar({ estancia_id: estancia }, "Fijación externa de tibia", -5, {
    complicaciones: true,
    complicaciones_texto: "Sangrado del trayecto",
    sangrado_ml: 90,
  });
  await operar(fuera("Ficticio Que Se Fue"), "Reducción abierta de tobillo", -8, {
    destino: "casa",
  });
  // Entró a las 06:30 del día anterior y se cerró cuando su guardia ya había entregado (07:20).
  psql(`insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, pacientes, entregada_en, relevo)
        select s.unidad_id, s.id, gen_random_uuid(), app.inicio_guardia_del_relevo(s.id, d.dia), 0,
               app.inicio_de_guardia(s.id, d.dia) + interval '20 minutes', d.dia
          from public.servicios s
         cross join lateral (select app.dia_de_guardia_de(s.id, now()) - 1 as dia) d
         where s.id = '${j.servicioId}'`);
  await operar(fuera("Ficticio Que Cruza"), "Lavado de rodilla", -24.5, { destino: "casa" });
  // De la guardia de hoy: una realizada y dos suspendidas. Solo cuenta la programada: la urgencia no (1529).
  await operar(fuera("Ficticio De Hoy"), "Lavado de codo", 0.5, { destino: "casa" });
  const urgencia = await operar(fuera("Ficticio Suspendido"), "Lavado de mano", 1, null);
  const programada = psql(`
    with sv as (select id, unidad_id from public.servicios where id = '${j.servicioId}'),
         sa as (insert into public.salas (unidad_id, servicio_id, nombre, turnos)
                select unidad_id, id, 'Sala ficticia', '{matutino}' from sv returning id),
         sh as (insert into public.servicios_hospital (unidad_id, servicio_id, servicio_argus_id, nombre, abreviatura, color, opera)
                select unidad_id, id, id, 'Servicio ficticio', 'FIC', 1, true from sv returning id),
         pa as (insert into public.pacientes (unidad_id, servicio_id, nombre_completo, nss, agregado)
                select unidad_id, id, 'Ficticio Programado', '1371710098', '1M1980OR' from sv returning id),
         ci as (insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, diagnostico_cie10, diagnostico_texto,
                                             procedimiento_planeado_cie9, procedimiento_planeado_texto, cirujano_id)
                select sv.unidad_id, sv.id, pa.id, 'externa', 'S82.6', 'Fractura de tobillo', '78.67', 'Retiro de placa', '${cirujano}'
                  from sv, pa returning id)
    insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, inicio, fin,
                                                 cirugia_id, estado)
    select sv.unidad_id, sv.id, sh.id, sa.id, app.hoy_de_la_unidad(sv.unidad_id), '${en(1)}', '${en(2)}', ci.id, 'programada'
      from sv, sh, sa, ci
    returning cirugia_id`);
  psql(`update public.cirugias c set estado = 'programada', programacion_actual_id = p.id
          from public.programaciones_quirofano p where p.cirugia_id = c.id and c.id = '${programada}'`);
  for (const cirugia of [urgencia, programada])
    expect(
      (
        await app.rpc("fn_suspender", {
          p_cirugia: cirugia,
          p_tipo: "suspendida",
          p_causa: "falta_personal",
        })
      ).error,
    ).toBeNull();

  await entrar(page, j, quien[debe]);
  // «Cómo va la guardia» enseña la que se debe: tres.
  await expect(page.locator("[data-cirugias-guardia]").first()).toHaveAttribute(
    "data-cirugias-guardia",
    "3",
  );
  await page.goto("/hoy/entrega");
  const tarjeta = paso(page).locator("[data-tarjeta-entrega]");
  await expect(tarjeta).toContainText("Ficticio Dos Cirugías");
  // Las dos, cada una con lo suyo y con la hora de su hospital.
  await expect(tarjeta).toContainText(/Se operó ayer a las 14:00: .*lavado de tibia.*\./i);
  await expect(tarjeta).toContainText("Sin complicaciones; sangró 50 ml.");
  await expect(tarjeta).toContainText(/Se operó hoy a las 02:00: .*fijación externa de tibia/i);
  await expect(tarjeta).toContainText("Con complicaciones: sangrado del trayecto; sangró 90 ml.");
  await fotos(page, "4-tarjeta-dos-cirugias", () => tarjeta.scrollIntoViewIfNeeded());
  const { toques } = await hastaElFinal(page, null);
  // Un solo paciente en tarjetas: lo demás no agrega ni un toque.
  expect(await page.locator("[data-tarjeta-entrega]:visible").count()).toBe(0);
  expect(toques).toBeLessThanOrEqual(2);
  await expect(paso(page).locator("[data-resumen-cirugias]")).toHaveAttribute(
    "data-resumen-cirugias",
    "3",
  );
  const sinInternar = paso(page).locator("[data-cirugias-aparte='sin-internar']");
  await expect(sinInternar).toContainText("Operados sin internarse · 1");
  await expect(sinInternar).toContainText("Ficticio Que Se Fue");
  await expect(sinInternar).toContainText(/reducción abierta de tobillo/i);
  await expect(sinInternar).toContainText(
    `Ayer a las 23:00 · ${j.medicos[0]} · Sin complicaciones; sangró 50 ml`,
  );
  const anterior = paso(page).locator("[data-cirugias-aparte='anterior']");
  await expect(anterior).toContainText("De guardias anteriores · 1");
  await expect(anterior).toContainText("Ficticio Que Cruza");
  await expect(anterior).toContainText(/a las 06:30/);
  await expect(anterior).toContainText(`De la guardia ${antes} del `);
  await fotos(page, "5-revision-final", () => anterior.scrollIntoViewIfNeeded());

  // «Cirugías hoy» del jefe: la de la guardia en curso, con la suspendida que cuenta aparte.
  await page.context().clearCookies();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  await expect(page.locator("[data-kpi='cirugias-hoy']")).toHaveText(
    /Cirugías hoy\s*1\s*1 realizada · 1 suspendida/,
  );
  await fotos(page, "6-cirugias-hoy", async () => undefined);
});

test("la guardia que nunca entregó: lo que cerró tarde lo enseña la siguiente entrega que se hace, con su nombre", async ({
  page,
}) => {
  const { j, quien } = await conTresGuardias();
  horaLocalDelServicio(j.servicioId, 10);
  const debe = letra(j, -1);
  const nunca = letra(j, -3);
  const app = (await dispositivoDe(j.servicioId, quien[debe])).schema("app");
  /** Horas contadas desde las 07:00 de hoy (SQL). */
  const h = (horas: number) =>
    `(app.inicio_de_guardia('${j.servicioId}', app.dia_de_guardia_de('${j.servicioId}', now())) + interval '${Math.round(horas * 60)} minutes')`;
  const en = (horas: number) => psql(`select to_json(${h(horas)})#>>'{}'`);
  // Entró a las 06:30, media hora antes de que terminara su guardia, y se cerró al mediodía.
  const { data, error } = await app.rpc("fn_solicitar_urgencia", {
    p_paciente: { nombre: "Ficticio De La Que Nunca Entregó", edad: "46", sexo: "M" },
    p_datos: {
      entrada_en: en(-48.5),
      diagnostico_cie10: "S82.2",
      diagnostico_texto: "Fractura expuesta de tibia",
      procedimiento_cie9: "78.17",
      procedimiento_texto: "Lavado de hombro",
      motivo: "fractura_expuesta",
      cirujano_id: await idDe(j.servicioId, j.medicos[0]),
    },
    p_clave: randomUUID(),
  });
  expect(error).toBeNull();
  psql(`set session_replication_role = replica;
        update public.cirugias set estado = 'realizada', entrada_quirofano = ${h(-48.5)}, salida_quirofano = ${h(-47)},
               cerrada_en = ${h(-43)}, sangrado_ml = 50, complicaciones = false where id = '${data as string}'`);
  /** Una entrega ya hecha: el corte (días desde hoy) y a qué hora. */
  const hecha = (corte: number, horas: number) =>
    psql(`set session_replication_role = replica;
          insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, pacientes, entregada_en, relevo,
                                               guardia_entrega_id, guardia_recibe_id)
          select s.unidad_id, s.id, gen_random_uuid(), app.inicio_guardia_del_relevo(s.id, d.dia), 0, ${h(horas)}, d.dia, e.guardia_id, r.guardia_id
            from public.servicios s
           cross join lateral (select app.dia_de_guardia_de(s.id, now()) + ${corte} as dia) d
           cross join lateral app.guardia_del_dia(s.id, d.dia - 1) e
           cross join lateral app.guardia_del_dia(s.id, d.dia) r
           where s.id = '${j.servicioId}'`);
  // La suya (hace dos días) no se hizo; la siguiente entregó a las 05:30, cuando aquella todavía podía.
  hecha(-1, -25.5);

  await entrar(page, j, quien[debe]);
  await hastaElFinal(page);
  const anterior = paso(page).locator("[data-cirugias-aparte='anterior']");
  await expect(anterior).toContainText("De guardias anteriores · 1");
  await expect(anterior).toContainText("Ficticio De La Que Nunca Entregó");
  await expect(anterior).toContainText(/lavado de hombro/i);
  await expect(anterior).toContainText(`De la guardia ${nunca} del `);
  // No cuenta como de esta guardia.
  await expect(paso(page).locator("[data-resumen-cirugias]")).toHaveAttribute(
    "data-resumen-cirugias",
    "0",
  );
  await fotos(page, "7-la-que-nunca-entrego", () => anterior.scrollIntoViewIfNeeded());

  // Si aquella sí entregó, tarde (05:45): ya la dijo ella y aquí no se repite.
  hecha(-2, -25.25);
  await hastaElFinal(page);
  await expect(paso(page).locator("[data-resumen-cirugias]")).toBeVisible();
  await expect(anterior).toHaveCount(0);
});

/** Para operar en cualquier guardia pasada: horas contadas desde las 07:00 de hoy del hospital. */
async function quirofanoDePrueba(j: Jefatura, residente: string) {
  const app = (await dispositivoDe(j.servicioId, residente)).schema("app");
  const cirujano = await idDe(j.servicioId, j.medicos[0]);
  const h = (horas: number) =>
    `(app.inicio_de_guardia('${j.servicioId}', app.dia_de_guardia_de('${j.servicioId}', now())) + interval '${Math.round(horas * 60)} minutes')`;
  const en = (horas: number) => psql(`select to_json(${h(horas)})#>>'{}'`);
  const cerrar = async (id: string, entro: number, mas: object = {}) => {
    const { error } = await app.rpc("fn_cerrar_cirugia", {
      p_cirugia: id,
      p_datos: {
        fue_la_planeada: true,
        complicaciones: false,
        sangrado_ml: 50,
        entrada: en(entro),
        salida: en(entro + 1),
        mayor: true,
        herida: "limpia",
        destino: "casa",
        ...mas,
      },
    });
    expect(error).toBeNull();
  };
  /**
   * Se registró a su hora: en la prueba todo se captura ahora, y la app no acepta entradas de hace más
   * de tres días. `cerrada` null: sigue abierta.
   */
  const operar = async (paciente: object, que: string, entro: number, cerrada: number | null) => {
    const capturada = Math.max(entro, -60);
    const { data, error } = await app.rpc("fn_solicitar_urgencia", {
      p_paciente: paciente as never,
      p_datos: {
        entrada_en: en(capturada),
        diagnostico_cie10: "S82.2",
        diagnostico_texto: "Fractura expuesta de tibia",
        procedimiento_cie9: "78.17",
        procedimiento_texto: que,
        motivo: "fractura_expuesta",
        cirujano_id: cirujano,
      },
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
    const id = data as string;
    if (cerrada !== null) await cerrar(id, capturada);
    psql(`set session_replication_role = replica;
          update public.cirugia_urgencias set entrada_en = ${h(entro)}, solicitada_en = ${h(entro)} where cirugia_id = '${id}';
          update public.cirugias set cerrada_en = ${h(cerrada ?? 0)}, entrada_quirofano = ${h(entro)},
                 salida_quirofano = ${h(entro + 1)} where id = '${id}' and estado = 'realizada'`);
    return id;
  };
  /** El jefe anula ese cierre. */
  const anular = (id: string) =>
    psql(`begin;
          select set_config('request.jwt.claims', json_build_object('sub', p.auth_user_id, 'session_id', gen_random_uuid())::text, true),
                 set_config('request.jwt.claim.sub', p.auth_user_id::text, true)
            from public.personal p where p.servicio_id = '${j.servicioId}' and p.tipo = 'jefe' and p.auth_user_id is not null;
          select app.fn_anular_cierre('${id}', 'Prueba de anular');
          commit`);
  /** Una entrega ya hecha: el corte (días desde hoy) y a qué hora. */
  const hecha = (corte: number, horas: number) =>
    psql(`insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, pacientes, entregada_en, relevo)
          select s.unidad_id, s.id, gen_random_uuid(), app.inicio_guardia_del_relevo(s.id, d.dia), 0, ${h(horas)}, d.dia
            from public.servicios s
           cross join lateral (select app.dia_de_guardia_de(s.id, now()) + ${corte} as dia) d
           where s.id = '${j.servicioId}'`);
  let n = 0;
  const fuera = (nombre: string) => ({
    nombre,
    edad: "46",
    sexo: "M",
    nss: `13897200${String(++n).padStart(2, "0")}`,
    agregado: "1M1980OR",
  });
  return { app, en, operar, cerrar, anular, hecha, fuera };
}

test("varias guardias seguidas sin entregar: salen todas sus cirugías, cada una con el nombre de la suya", async ({
  page,
}) => {
  const { j, quien } = await conTresGuardias();
  horaLocalDelServicio(j.servicioId, 10);
  const debe = letra(j, -1);
  const q = await quirofanoDePrueba(j, quien[debe]);
  // La última entrega fue hace tres días; las dos guardias de en medio nunca entregaron.
  await q.operar(q.fuera("Ficticio Ya Dicho"), "Lavado de codo", -90, -88);
  q.hecha(-3, -71.7);
  await q.operar(q.fuera("Ficticio Uno"), "Lavado de tobillo", -66, -64);
  await q.operar(q.fuera("Ficticio Dos"), "Lavado de rodilla", -54, -52);
  await q.operar(q.fuera("Ficticio Tres"), "Lavado de hombro", -42, -40);
  await q.operar(q.fuera("Ficticio Cuatro"), "Lavado de muñeca", -5, -4);

  await entrar(page, j, quien[debe]);
  await hastaElFinal(page);
  const anterior = paso(page).locator("[data-cirugias-aparte='anterior']");
  await expect(anterior).toContainText("De guardias anteriores · 3");
  for (const [nombre, dias] of [
    ["Ficticio Uno", -3],
    ["Ficticio Dos", -3],
    ["Ficticio Tres", -2],
  ] as const)
    await expect(anterior.locator("[id^='cx-']", { hasText: nombre })).toContainText(
      `De la guardia ${letra(j, dias)} del `,
    );
  await expect(anterior).not.toContainText("Ficticio Ya Dicho");
  await expect(anterior).not.toContainText("Ficticio Cuatro");
  await expect(paso(page).locator("[data-resumen-cirugias]")).toContainText("1 realizada");
  await fotos(page, "8-varias-sin-entregar", () => anterior.scrollIntoViewIfNeeded());
});

test("cierre anulado y vuelto a cerrar: si no cambió no sale; si cambió, corregida. Sin cerrar es «por operar» en las tres", async ({
  page,
}) => {
  const { j, quien } = await conTresGuardias();
  horaLocalDelServicio(j.servicioId, 10);
  const debe = letra(j, -1);
  const antes = letra(j, -2);
  const q = await quirofanoDePrueba(j, quien[debe]);
  // De la guardia de antes, ya entregadas ayer a las 07:20.
  const igual = await q.operar(q.fuera("Ficticio Igual"), "Lavado de codo", -29, -27);
  const cambio = await q.operar(q.fuera("Ficticio Que Cambió"), "Lavado de rodilla", -28, -26);
  q.hecha(-1, -23.7);
  q.anular(igual);
  q.anular(cambio);
  await q.cerrar(igual, -29);
  await q.cerrar(cambio, -28, { sangrado_ml: 400 });
  // De la que entrega: una realizada y dos sin cerrar, una de un internado. Y otra abierta en la de hoy.
  const { data, error } = await q.app.rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "S82.2",
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: "Ficticio Internado",
    p_via_ingreso: "urgencias",
    p_nss: "1389720099",
    p_agregado: "1M1980OR",
    p_diagnostico_texto: "Fractura expuesta de tibia",
    p_requiere_protocolo: false,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_lado: "derecho",
    p_ingreso_en: q.en(-40),
  });
  expect(error).toBeNull();
  const { estancia_id } = data as unknown as { estancia_id: string };
  await q.operar({ estancia_id }, "Fijación externa de tibia", -5, null);
  await q.operar(q.fuera("Ficticio Abierto"), "Lavado de cadera", -4, null);
  await q.operar(q.fuera("Ficticio Cerrado"), "Lavado de mano", -8, -6);
  await q.operar(q.fuera("Ficticio De Hoy"), "Lavado de pie", 1, null);

  await entrar(page, j, quien[debe]);
  const comoVa = page.locator("[data-cirugias-guardia]").first();
  await expect(comoVa).toHaveAttribute("data-cirugias-guardia", "3");
  await expect(comoVa).toContainText(/2\s*por operar/);
  await page.goto("/hoy/entrega");
  const tarjeta = paso(page).locator("[data-tarjeta-entrega]");
  await expect(tarjeta).toContainText("Ficticio Internado");
  await expect(tarjeta).toContainText("Por operar");
  await expect(tarjeta).toContainText(/Entró a quirófano hoy a las 02:00: .*fijación externa/i);
  await expect(tarjeta).not.toContainText(/posoperad|se operó|marcar su salida/i);
  await fotos(page, "9-por-operar", () => tarjeta.scrollIntoViewIfNeeded());
  await hastaElFinal(page, null);
  await expect(paso(page).locator("[data-resumen-cirugias]")).toContainText(
    "1 realizada · 2 por operar",
  );
  await expect(paso(page).locator("[data-cirugias-aparte='por-operar']")).toContainText(
    "Ficticio Abierto",
  );
  await expect(paso(page).locator("[data-cirugias-aparte='sin-internar']")).not.toContainText(
    "Ficticio Abierto",
  );
  const anterior = paso(page).locator("[data-cirugias-aparte='anterior']");
  await expect(anterior).toContainText("De guardias anteriores · 1");
  await expect(anterior).toContainText("Ficticio Que Cambió");
  await expect(anterior).toContainText(/Corregida después de entregarse · .*sangró 400 ml/);
  await expect(anterior).toContainText(`De la guardia ${antes} del `);
  await expect(
    page.locator("[data-cirugias-aparte]").filter({ hasText: "Ficticio Igual" }),
  ).toHaveCount(0);
  await fotos(page, "10-corregida", () => anterior.scrollIntoViewIfNeeded());

  await page.context().clearCookies();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  await expect(page.locator("[data-kpi='cirugias-hoy']")).toHaveText(
    /Cirugías hoy\s*1\s*ninguna realizada · 1 por operar/,
  );
  await fotos(page, "11-cirugias-hoy-por-operar", async () => undefined);
});

test("si la cuenta es mayor que los renglones, dice por qué: la programada que no ha entrado y la realizada sin hora", async ({
  page,
}) => {
  const { j, quien } = await conTresGuardias();
  horaLocalDelServicio(j.servicioId, 10);
  const debe = letra(j, -1);
  const { app, en, operar, fuera } = await quirofanoDePrueba(j, quien[debe]);
  await operar(fuera("Ficticio Con Renglón"), "Lavado de tibia", -8, -7);
  const { data: ingreso, error } = await app.rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "S82.2",
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: "Ficticio Programado",
    p_via_ingreso: "urgencias",
    p_nss: "1389720099",
    p_agregado: "1M1980OR",
    p_diagnostico_texto: "Fractura expuesta de tibia",
    p_requiere_protocolo: false,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_lado: "derecho",
    p_ingreso_en: en(-40),
  });
  expect(error).toBeNull();
  const estancia_id = (ingreso as unknown as { estancia_id: string }).estancia_id;
  const programada = await operar({ estancia_id }, "Lavado de codo", -6, null);
  const sinHora = await operar(fuera("Ficticio Sin Hora"), "Lavado de mano", -5, -4);
  await entrar(page, j, quien[debe]);
  await hastaElFinal(page);
  const cuenta = paso(page).locator("[data-resumen-cirugias]");
  await expect(cuenta).toContainText("2 realizadas · 1 por operar");
  await expect(cuenta).not.toContainText("sin renglón");

  // Las dos dejan de ser urgencias: una quedó programada para ese día; la otra, realizada sin horas.
  psql(`set session_replication_role = replica;
        delete from public.cirugia_urgencias where cirugia_id in ('${programada}', '${sinHora}');
        update public.cirugias set estado = 'programada' where id = '${programada}';
        update public.cirugias set entrada_quirofano = null, salida_quirofano = null where id = '${sinHora}';
        delete from public.cirugia_preparacion where cirugia_id = '${programada}';
        insert into public.cirugia_preparacion (unidad_id, servicio_id, cirugia_id, estancia_id, fecha_cirugia)
        select unidad_id, servicio_id, id, estancia_id, app.dia_de_guardia_de(servicio_id, now()) - 1
          from public.cirugias where id = '${programada}'`);
  await hastaElFinal(page);
  await expect(cuenta).toContainText("2 realizadas · 1 por operar");
  await expect(cuenta).toContainText("2 sin renglón: 1 programada que no ha entrado y 1 sin hora");
  await fotos(page, "12-cuenta", () => cuenta.scrollIntoViewIfNeeded());
});
