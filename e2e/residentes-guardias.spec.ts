import { expect, test, type Page } from "@playwright/test";
import { diaDeGuardia, sumarDias } from "../src/lib/dominio/guardias";
import {
  crearEnlacePersona,
  crearEnlacePiso,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  CLAVE_VISPERA,
  cierreAbiertoEnBD,
  relojEnVentanaEntrega,
  saldarLaVispera,
} from "./apoyo/entrega";

// Residentes aparte y guardias (0171–0175) contra el Supabase local, con datos ficticios: dos
// plantillas separadas, alta de residente con su guardia, pantalla de Guardias, la entrega de
// guardia a guardia (0185) y "R2 · Guardia A" donde se elige un nombre.
test.skip(!haySupabase, motivoSinSupabase);

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

/** Dos guardias (A y B); la rotación de la semilla arrancó hace 12 días: hoy cubre la A. */
async function conDosGuardias() {
  const sufijo = Math.random().toString(16).slice(2, 8);
  const residenteB = `Residente Guardia B ${sufijo}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: residenteB, grado: "R4", guardia: "B" }],
  });
  return { j, residenteB };
}

/**
 * Qué guardia recibe en el relevo de ahora, según la base (0592: el que se debe; sin entrega, el
 * de hoy hasta las 07:00 siguientes).
 */
function guardiaQueRecibe(servicioId: string): "A" | "B" {
  if (!/^[0-9a-f-]{36}$/.test(servicioId)) throw new Error("id inválido");
  const g = psql(`select g.nombre from app.guardia_del_dia('${servicioId}',
                    (select r.corte from app.relevo_para('${servicioId}', null, now()) r)) g`);
  if (g !== "A" && g !== "B") throw new Error(`guardia inesperada: ${g}`);
  return g;
}

test.describe("escritorio", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("médicos de base y residentes en plantillas separadas, cada una con sus columnas", async ({
    page,
  }) => {
    const { j, residenteB } = await conDosGuardias();
    await entrarJefe(page, j);

    await page.goto("/jefatura/plantilla");
    const base = page.locator("[data-reserva-inspector]:visible");
    await expect(base.locator("tr[data-clave]")).toHaveCount(3);
    for (const m of j.medicos) await expect(base.getByText(m, { exact: true })).toBeVisible();
    await expect(base.getByText(j.residente)).toHaveCount(0);
    await expect(base.getByRole("columnheader", { name: /Turno/ })).toBeVisible();
    await expect(base.getByRole("columnheader", { name: /Rol de tratante/ })).toBeVisible();
    await expect(base.getByRole("columnheader", { name: /Grado|Guardia/ })).toHaveCount(0);

    await page.goto("/jefatura/residentes");
    const res = page.locator("[data-reserva-inspector]:visible");
    const grupoA = res.locator("section[aria-label='Guardia A']");
    await expect(grupoA.getByText(j.residente, { exact: true })).toBeVisible();
    await expect(
      res.locator("section[aria-label='Guardia B']").getByText(residenteB, { exact: true }),
    ).toBeVisible();
    await expect(res.getByRole("columnheader", { name: /Grado/ }).first()).toBeVisible();
    await expect(res.getByRole("columnheader", { name: /Turno|Rol de tratante/ })).toHaveCount(0);
    for (const m of j.medicos) await expect(res.getByText(m)).toHaveCount(0);
  });

  test("alta de un residente: grado, guardia y rotante con fecha de fin", async ({ page }) => {
    const { j } = await conDosGuardias();
    await entrarJefe(page, j);
    await page.goto("/jefatura/residentes");
    await page.getByRole("link", { name: "Alta", exact: true }).click();
    await expect(page).toHaveURL(/\/jefatura\/residentes\/alta$/);
    const textbox = page.getByRole("textbox");
    await esperarHidratacion(textbox);
    await textbox.fill("Dra. Residente Rotante Ficticia");
    await page.getByRole("button", { name: "Siguiente" }).click();
    const alta = page.getByRole("form", { name: "Alta de residente" });
    await alta.getByText("R3", { exact: true }).click();
    await alta.getByText("Guardia B", { exact: true }).click();
    // Matrícula opcional: se deja en blanco.
    await expect(alta.getByRole("heading", { name: "¿Cuál es su matrícula?" })).toBeVisible();
    await alta.getByRole("button", { name: "Siguiente" }).click();
    await expect(alta.getByRole("heading", { name: "¿Es rotante?" })).toBeVisible();
    await alta.getByText("Sí, rota aquí", { exact: true }).click();
    const fin = sumarDias(diaDeGuardia(new Date()), 40);
    await page.getByLabel("¿Hasta cuándo rota?").fill(fin);
    await page.getByRole("button", { name: "Revisar" }).click();
    await page.getByRole("button", { name: "Dar de alta" }).click();
    await expect(page.getByRole("heading", { name: "Alta guardada" })).toBeVisible();

    const id = await idDe(j.servicioId, "Dra. Residente Rotante Ficticia");
    expect(
      psql(`select grado || '|' || rotante || '|' || fin_rotacion from public.residentes
             where personal_id = '${id}'`),
    ).toBe(`R3|true|${fin}`);
    expect(
      psql(`select g.nombre from public.guardia_asignaciones a join public.guardias g on g.id = a.guardia_id
             where a.residente_id = '${id}' and a.anulado_en is null and a.hasta is null`),
    ).toBe("B");
    expect(psql(`select count(*) from public.medicos_base where personal_id = '${id}'`)).toBe("0");

    await page.getByRole("link", { name: "Ver residentes" }).click();
    await expect(
      page
        .locator("[data-reserva-inspector]:visible section[aria-label='Guardia B']")
        .getByText("Dra. Residente Rotante Ficticia", { exact: true }),
    ).toBeVisible();
  });

  test("guardias: hoy, calendario y agregar una guardia sin borrar nada", async ({ page }) => {
    const { j, residenteB } = await conDosGuardias();
    await entrarJefe(page, j);
    // Las direcciones de antes llevan a la nueva (pedido 120).
    for (const antes of ["/configuracion/piso/guardias/residentes", "/jefatura/guardias"]) {
      await page.goto(antes);
      await expect(page).toHaveURL(/\/configuracion\/personas\/residentes\/guardias$/);
    }
    await expect(page.getByText("Guardia de hoy: A")).toBeVisible();
    await expect(page.getByText(`Cubren: ${j.residente} (R2)`)).toBeVisible();
    const calendario = page.locator("[data-calendario-guardias]");
    await expect(calendario.locator("[data-dia]")).toHaveCount(28);
    // Mañana cubre la B: su residente aparece en esa celda.
    const manana = sumarDias(diaDeGuardia(new Date()), 1);
    await expect(calendario.locator(`[data-dia='${manana}']`)).toContainText(residenteB);

    const agregar = page.getByRole("button", { name: "Agregar guardia C" });
    await esperarHidratacion(agregar);
    await agregar.click();
    await expect(page.getByText(/Guardia C creada/)).toBeVisible();
    expect(
      psql(`select string_agg(nombre, ',' order by nombre) from public.guardias
             where servicio_id = '${j.servicioId}' and activa`),
    ).toBe("A,B,C");

    // Tocar una guardia lleva a sus integrantes, en Residentes.
    await page.getByRole("link", { name: /^Guardia B · 1 residente/ }).click();
    await expect(page).toHaveURL(/\/configuracion\/personas\/residentes\?guardia=/);
    const grupo = page.getByRole("region", { name: "Guardia B" });
    await expect(grupo).toBeInViewport();
    await expect(grupo.getByText(residenteB, { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Guardia A" })).toContainText(
      "Hoy · 1 residente",
    );
  });
});

/** El embudo de la entrega: paso actual, su pregunta y "Siguiente" hasta el último paso. */
function embudoEntrega(page: Page) {
  const actual = page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
  const pregunta = actual.locator("[data-pregunta]");
  return {
    actual,
    pregunta,
    /** Toca "Siguiente" hasta el último paso; devuelve cuántos toques fueron. */
    async hastaElFinal() {
      // Sin portadas (2 dic): sin pacientes, la entrega abre ya en la revisión final.
      await expect(pregunta).toBeVisible({ timeout: 20_000 });
      await esperarHidratacion(page.getByRole("dialog").getByRole("button"));
      let toques = 0;
      for (let i = 0; i < 20; i++) {
        const t = (await pregunta.textContent()) ?? "";
        if (/ entrega a Guardia |^Faltan las guardias$/.test(t)) break;
        await actual.getByRole("button", { name: "Siguiente" }).first().click();
        toques++;
      }
      return toques;
    },
  };
}

test("entrega de guardia a guardia: un residente de la guardia que entrega la cierra con un toque", async ({
  page,
}) => {
  const { j, residenteB } = await conDosGuardias();
  saldarLaVispera(j.servicioId);
  // La base solo acepta el cierre de las 05:00 a las 07:00 siguientes (0330, 0592).
  test.skip(!cierreAbiertoEnBD(j.servicioId), "La base está fuera del horario de la entrega");
  // El acceso a la entrega solo se ve de las 05:00 a las 07:00 siguientes (2 dic, punto 3; 0592).
  await relojEnVentanaEntrega(page, j.servicioId);
  const recibe = guardiaQueRecibe(j.servicioId);
  const entrega = recibe === "A" ? "B" : "A";
  const deLaQueRecibe = recibe === "A" ? j.residente : residenteB;
  // Solo la guardia que entrega la cierra (0187): entra un residente de ella.
  const quienCierra = entrega === "A" ? j.residente : residenteB;
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, quienCierra)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  // Hoy en el piso dice, sobrio, qué guardia cubre hoy (tablero, 16 dic: la letra; un toque, los
  // nombres) y que la entrega está pendiente.
  await expect(page.locator("[data-chip-guardia]")).toContainText("Guardia A");
  await esperarHidratacion(page.locator("[data-chip-guardia]"));
  await page.locator("[data-chip-guardia]").click();
  await expect(page.locator("[data-guardia-hoy='A']").first()).toContainText(j.residente);
  await expect(page.locator("[data-entrega-estado='pendiente']").first()).toHaveText(
    // En «Cómo va la guardia»: el estado y, enseguida, quién la cierra.
    new RegExp(
      `^Entrega (?:de (?:hoy|mañana)|del \\d{1,2} [a-zñ]{3}): pendienteLa cierra la Guardia ${entrega}\\b`,
    ),
  );

  // Toques desde Hoy: "Entregar guardia" + "Siguiente" por pantalla + "Entregar guardia".
  const enlace = page.getByRole("link", { name: /Entregar/ }).first();
  await esperarHidratacion(enlace);
  await enlace.click();
  let toques = 1;
  const e = embudoEntrega(page);
  toques += await e.hastaElFinal();
  // Lo decide la rotación: la que entrega y la que recibe, con su gente como dato.
  await expect(e.pregunta).toHaveText(`Guardia ${entrega} entrega a Guardia ${recibe}`);
  // Con la hora de corte del servicio (0219; en las pruebas, todo el relevo: 19:00). La base va
  // con la hora real: pasada la hora de corte, la entrega todavía se cierra, como tardía (0592).
  await expect(
    e.actual.getByText(
      /^(Entrega toda la guardia, a tiempo hasta las 19:00|Entrega tardía: la hora de corte era las 19:00) · /,
    ),
  ).toBeVisible();
  const deA = e.actual.locator("[data-guardia='A'] [data-integrante]");
  const deB = e.actual.locator("[data-guardia='B'] [data-integrante]");
  await expect(deA).toHaveText([/R2\s*Residente E2E/]);
  await expect(deB).toHaveText([new RegExp(`R4\\s*${residenteB}`)]);
  // No hay a quién tocar: ni personas, ni "Otra persona", ni corrección de la guardia.
  await expect(e.actual.getByRole("button", { name: new RegExp(j.medicos[0]) })).toHaveCount(0);
  await expect(e.actual.getByRole("button", { name: new RegExp(residenteB) })).toHaveCount(0);
  await expect(e.actual.getByText("Otra persona")).toHaveCount(0);
  await e.actual.getByRole("button", { name: "Entregar guardia" }).click();
  toques++;
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText(
    "Entrega cerrada",
  );
  await expect(
    page.getByText(
      new RegExp(
        `^Guardia ${entrega} → Guardia ${recibe} · \\d{1,2} \\w{3} \\d{2}:\\d{2} · 0 pacientes$`,
      ),
    ),
  ).toBeVisible();
  // Sin pacientes y sin portadas (2 dic): abrir y «Entregar guardia». Antes, 6 portadas: 8.
  expect(toques).toBe(1 + 1);

  // Queda de guardia a guardia; quién tocó el botón es solo auditoría (de la guardia que entrega).
  await expect
    .poll(() =>
      psql(`select coalesce(ge.nombre, '-') || '>' || coalesce(gr.nombre, '-') || '|' ||
                   (e.recibe_id is null) || '|' || p.nombre_completo || '|' || e.cierre_fuera_del_relevo
              from public.entregas_guardia e
              left join public.guardias ge on ge.id = e.guardia_entrega_id
              left join public.guardias gr on gr.id = e.guardia_recibe_id
              join public.personal p on p.id = e.entrega_por
             where e.servicio_id = '${j.servicioId}' and e.clave_idempotencia <> '${CLAVE_VISPERA}'`),
    )
    .toBe(`${entrega}>${recibe}|true|${quienCierra}|false`);

  // «Recibido» (0330): alguien de la guardia que entra lo confirma con un toque; no cierra nada.
  const quienRecibe = await page
    .context()
    .browser()!
    .newPage({
      viewport: { width: 390, height: 844 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
  await relojEnVentanaEntrega(quienRecibe, j.servicioId);
  await quienRecibe.goto(`/e/${await crearEnlacePersona(j.servicioId, deLaQueRecibe)}`);
  await expect(quienRecibe).toHaveURL(/\/hoy$/);
  await quienRecibe.goto("/hoy/entrega");
  const recibido = quienRecibe.locator("[data-recibido]:visible");
  await esperarHidratacion(recibido);
  await recibido.click();
  await expect(
    quienRecibe.locator("[data-acuse-entrega='recibida']:visible").first(),
  ).toContainText(new RegExp(`Recibida por ${deLaQueRecibe} a las \\d{2}:\\d{2}`));
  await expect(quienRecibe.locator("[data-recibido]")).toHaveCount(0);
  await expect
    .poll(() =>
      psql(`select p.nombre_completo from public.acuses_entrega a
              join public.personal p on p.id = a.recibio_por
             where a.servicio_id = '${j.servicioId}'`),
    )
    .toBe(deLaQueRecibe);
  await quienRecibe.close();

  // Entregas anteriores (antes en el tablero del jefe; 2 dic, puntos 28–31): "Guardia X → Guardia
  // Y", no una persona, y quién la recibió y a qué hora (0330). Se llega desde Resumen de piso.
  const jefe = await page
    .context()
    .browser()!
    .newPage({
      viewport: { width: 1440, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
  await entrarJefe(jefe, j);
  await jefe.goto("/hoy");
  const celda = jefe.locator("[data-entrega-estado='cerrada']").first();
  await expect(celda).toContainText(
    new RegExp(`Guardia ${entrega} → Guardia ${recibe} · \\d{2}:\\d{2}`),
  );
  await celda.locator("[data-entregas-anteriores]").click();
  await expect(jefe).toHaveURL(/\/hoy\/entregas$/);
  const ultima = jefe.locator("[data-entrega-anterior]").first();
  await expect(ultima).toContainText(`Guardia ${entrega} → Guardia ${recibe}`);
  await expect(ultima.locator("[data-acuse-entrega]")).toHaveText(
    new RegExp(`Recibida por ${deLaQueRecibe} a las \\d{2}:\\d{2}$`),
  );
  await jefe.close();
});

test("la guardia que recibe, los médicos de base y el jefe la recorren en lectura: «La cierra la Guardia A»", async ({
  page,
}) => {
  const { j, residenteB } = await conDosGuardias();
  saldarLaVispera(j.servicioId);
  // El acceso a la entrega solo se ve de las 05:00 a las 07:00 siguientes (2 dic, punto 3; 0592).
  await relojEnVentanaEntrega(page, j.servicioId);
  const recibe = guardiaQueRecibe(j.servicioId);
  const entrega = recibe === "A" ? "B" : "A";
  const deLaQueRecibe = recibe === "A" ? j.residente : residenteB;
  const e = embudoEntrega(page);
  const enLectura = async () => {
    await e.hastaElFinal();
    await expect(e.pregunta).toHaveText(`Guardia ${entrega} entrega a Guardia ${recibe}`);
    // Lo que dice depende de la ventana de cierre que la base calcula con SU hora (no la del
    // navegador): de las 05:00 a las 07:00 siguientes, «La cierra la Guardia X · …»; fuera, la
    // base marca «antes de hora» y la entrega dice «Se entrega desde las 05:00, a tiempo hasta las
    // HH:MM · la cierra la Guardia X · …». Se afirma
    // el texto del estado que la base reporta en este momento: igual de estricto a cualquier hora.
    const texto = cierreAbiertoEnBD(j.servicioId)
      ? `^La cierra la Guardia ${entrega} · `
      : `^Se entrega desde las 05:00, a tiempo hasta las \\d{2}:\\d{2} · la cierra la Guardia ${entrega} · `;
    await expect(e.actual.getByText(new RegExp(texto))).toBeVisible();
    await expect(e.actual.locator("[data-equipo]")).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Entregar guardia" })).toHaveCount(0);
  };

  // Un residente de la guardia que recibe: desde Hoy abre la entrega (sin «Entregar») y la lee.
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, deLaQueRecibe)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  const enlace = page
    .getByRole("link", { name: /Entrega/ })
    .filter({ hasNotText: "Entregas anteriores" })
    .first();
  await expect(enlace).not.toHaveText(/Entregar/);
  await esperarHidratacion(enlace);
  await enlace.click();
  await enLectura();
  // Aunque la llamara a mano, la base la rechaza.
  const deB = await idDe(j.servicioId, deLaQueRecibe);
  expect(
    psql(`select app.es_de_la_guardia(s.id, '${deB}', r.entrega, app.dia_de_guardia(now()))
            from public.servicios s, app.relevo_para(s.id, null, now()) r where s.id = '${j.servicioId}'`),
  ).toBe("f");

  await page.context().clearCookies();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/hoy/entrega");
  await enLectura();

  await page.context().clearCookies();
  await entrarJefe(page, j);
  // El tablero ya no enseña la entrega (2 dic, puntos 28–31): Resumen de piso dice que está
  // pendiente y a qué guardia le toca; el jefe no tiene atajo para cerrarla.
  // Desde Resumen de piso: el botón no dice «Entregar» y lleva a la lectura.
  await page.goto("/hoy");
  await expect(page.locator("[data-entrega-estado='pendiente']").first()).toContainText(
    new RegExp(`pendiente.*La cierra la Guardia ${entrega}`),
  );
  const desdeHoy = page
    .getByRole("link", { name: /Entrega/ })
    .filter({ hasNotText: "Entregas anteriores" })
    .first();
  await expect(desdeHoy).not.toHaveText(/Entregar/);
  await esperarHidratacion(desdeHoy);
  await desdeHoy.click();
  await enLectura();
  expect(
    psql(`select count(*) from public.entregas_guardia
             where servicio_id = '${j.servicioId}' and clave_idempotencia <> '${CLAVE_VISPERA}'`),
  ).toBe("0");
});

test("una sola entrega por relevo: ya cerrada, el botón desaparece y dice «Ya se entregó a las HH:MM»", async ({
  page,
}) => {
  const { j, residenteB } = await conDosGuardias();
  saldarLaVispera(j.servicioId);
  const recibe = guardiaQueRecibe(j.servicioId);
  const entrega = recibe === "A" ? "B" : "A";
  const quienCierra = entrega === "A" ? j.residente : residenteB;
  // Alguien de la guardia ya la cerró en este relevo (la fila la completa el disparador: guardias
  // y día del relevo, como al cerrarla con el botón).
  psql(`insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde,
                                             entrega_por, pacientes, entregada_en, relevo)
        select s.unidad_id, s.id, gen_random_uuid(), app.guardia_desde(), p.id, 0, now(),
               (select r.corte from app.relevo_para(s.id, p.id, now()) r)
          from public.servicios s join public.personal p on p.servicio_id = s.id
         where s.id = '${j.servicioId}' and p.nombre_completo = '${quienCierra}'`);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, quienCierra)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await expect(page.locator("[data-entrega-estado='cerrada']").first()).toHaveText(
    new RegExp(
      `^Entrega (?:de (?:hoy|mañana)|del \\d{1,2} [a-zñ]{3})Guardia ${entrega} → Guardia ${recibe} · \\d{2}:\\d{2}Entregas anteriores$`,
    ),
  );
  await page.goto("/hoy/entrega");
  const e = embudoEntrega(page);
  await e.hastaElFinal();
  await expect(
    e.actual.getByText(
      new RegExp(`^Ya se entregó a las \\d{2}:\\d{2} · Guardia ${entrega} → Guardia ${recibe} · `),
    ),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Entregar guardia" })).toHaveCount(0);
  // Sigue habiendo una sola (la base rechaza otra del mismo relevo: 219_entrega_unica_corte.sql).
  expect(
    psql(`select count(*) from public.entregas_guardia
             where servicio_id = '${j.servicioId}' and clave_idempotencia <> '${CLAVE_VISPERA}'`),
  ).toBe("1");
});

test("«Recibido» desde la tarjeta «Ahora» de Hoy: un toque, sin abrir la entrega (e1 + e2)", async ({
  page,
}) => {
  const { j, residenteB } = await conDosGuardias();
  saldarLaVispera(j.servicioId);
  const recibe = guardiaQueRecibe(j.servicioId);
  const entrega = recibe === "A" ? "B" : "A";
  const quienCierra = entrega === "A" ? j.residente : residenteB;
  const deLaQueRecibe = recibe === "A" ? j.residente : residenteB;
  // Ya cerrada por la guardia que entrega (como en la prueba anterior, sin depender de la hora).
  psql(`insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde,
                                             entrega_por, pacientes, entregada_en, relevo)
        select s.unidad_id, s.id, gen_random_uuid(), app.guardia_desde(), p.id, 0, now(),
               (select r.corte from app.relevo_para(s.id, p.id, now()) r)
          from public.servicios s join public.personal p on p.servicio_id = s.id
         where s.id = '${j.servicioId}' and p.nombre_completo = '${quienCierra}'`);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, deLaQueRecibe)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  // La tarjeta «Ahora» (escalón de la entrega) ofrece «Recibido» como su único botón relleno.
  const ahora = page.locator("[data-ahora]");
  await expect(ahora).toHaveAttribute("data-ahora", "entrega");
  await expect(ahora).toContainText(
    new RegExp(`La Guardia ${entrega} entregó el piso a las \\d{2}:\\d{2}`),
  );
  await expect(page.locator("#contenido .bg-acento-solido:visible")).toHaveCount(1);
  const recibido = ahora.locator("[data-recibido]");
  await esperarHidratacion(recibido);
  await recibido.click();
  await expect
    .poll(() =>
      psql(`select p.nombre_completo from public.acuses_entrega a
              join public.personal p on p.id = a.recibio_por
             where a.servicio_id = '${j.servicioId}'`),
    )
    .toBe(deLaQueRecibe);
  // Dado el acuse, la tarjeta pasa al siguiente escalón y la entrega lo dice.
  await expect(page.locator("[data-recibido]")).toHaveCount(0);
  await expect(page.locator("[data-ahora=entrega]")).toHaveCount(0);
  await page.goto("/hoy/entrega");
  await expect(page.locator("[data-acuse-entrega='recibida']:visible").first()).toContainText(
    new RegExp(`Recibida por ${deLaQueRecibe} a las \\d{2}:\\d{2}`),
  );
  // La guardia que entrega no ve «Recibido» (es de la que entra).
  const otra = await page
    .context()
    .browser()!
    .newPage({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
  await otra.goto(`/e/${await crearEnlacePersona(j.servicioId, quienCierra)}`);
  await expect(otra).toHaveURL(/\/hoy$/);
  await expect(otra.locator("[data-entrada-pendientes]")).toBeVisible();
  await expect(otra.locator("[data-recibido]")).toHaveCount(0);
  await otra.close();
});

test("si toda la guardia que entrega faltó, la cierra la guardia que recibe y queda anotado", async ({
  page,
}) => {
  const { j, residenteB } = await conDosGuardias();
  saldarLaVispera(j.servicioId);
  const recibe = guardiaQueRecibe(j.servicioId);
  const entrega = recibe === "A" ? "B" : "A";
  const deLaQueEntrega = entrega === "A" ? j.residente : residenteB;
  const deLaQueRecibe = recibe === "A" ? j.residente : residenteB;
  test.skip(!cierreAbiertoEnBD(j.servicioId), "La base está fuera del horario de la entrega");
  await relojEnVentanaEntrega(page, j.servicioId);
  // Su único residente faltó su día de guardia (el anterior al corte de las 07:00).
  psql(`insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
        select s.unidad_id, s.id, p.id, 'vacaciones', r.corte - 3, r.corte + 3
          from public.servicios s join public.personal p on p.servicio_id = s.id,
               app.relevo_para(s.id, null, now()) r
         where s.id = '${j.servicioId}' and p.nombre_completo = '${deLaQueEntrega}'`);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, deLaQueRecibe)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await expect(page.locator("[data-entrega-estado='pendiente']").first()).toHaveText(
    new RegExp(
      `^Entrega (?:de (?:hoy|mañana)|del \\d{1,2} [a-zñ]{3}): pendienteLa cierra la Guardia ${recibe}\\b`,
    ),
  );
  await page.goto("/hoy/entrega");
  const e = embudoEntrega(page);
  await e.hastaElFinal();
  await expect(e.pregunta).toHaveText(`Guardia ${entrega} entrega a Guardia ${recibe}`);
  await expect(
    e.actual.getByText(
      `Nadie de la Guardia ${entrega} estuvo: la cierra la Guardia ${recibe} y queda anotado · 0 pacientes`,
    ),
  ).toBeVisible();
  await e.actual.getByRole("button", { name: "Entregar guardia" }).click();
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText(
    "Entrega cerrada",
  );
  await expect
    .poll(() =>
      psql(`select e.cerro_quien_recibe || '|' || p.nombre_completo
              from public.entregas_guardia e join public.personal p on p.id = e.entrega_por
             where e.servicio_id = '${j.servicioId}' and e.clave_idempotencia <> '${CLAVE_VISPERA}'`),
    )
    .toBe(`true|${deLaQueRecibe}`);
  // Su cierre es el acuse (0330): queda «recibida» por quien cerró, sin otro toque.
  expect(
    psql(`select a.automatico || '|' || p.nombre_completo from public.acuses_entrega a
            join public.personal p on p.id = a.recibio_por where a.servicio_id = '${j.servicioId}'`),
  ).toBe(`true|${deLaQueRecibe}`);
  // Hoy lo dice, sobrio.
  await page.goto("/hoy");
  await expect(page.locator("[data-entrega-estado='cerrada']").first()).toContainText(
    "la cerró quien recibía",
  );
});

test("arranque en Argus: «arrancan hoy con la Guardia B» en dos toques, y ese mismo día se cierra la entrega", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { j, residenteB } = await conDosGuardias();
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrarJefe(page, j);
  await page.goto("/configuracion/personas/residentes/guardias");
  const fila = page.getByRole("button", { name: /Arranque en Argus/ });
  await esperarHidratacion(fila);
  await fila.click();
  const dialogo = page.getByRole("dialog");
  // Toque 1: la fecha (por omisión, hoy).
  await expect(dialogo.locator("input[type=date]")).toHaveValue(diaDeGuardia(new Date()));
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  // Toque 2: la guardia.
  await expect(
    dialogo.getByRole("heading", { name: /^¿Con qué guardia arrancan el / }),
  ).toBeVisible();
  // Un toque en la opción guarda (como en el resto de Configuración).
  await dialogo.getByText("Guardia B", { exact: true }).click();
  await expect(
    page.getByText("Hoy cubre la Guardia B; mañana a las 07:00 entrega a la Guardia A").first(),
  ).toBeVisible();
  expect(
    psql(
      `select g.nombre from app.guardia_del_dia('${j.servicioId}', app.dia_de_guardia(now())) g`,
    ),
  ).toBe("B");
  // Hacia atrás: ayer cubría la A, así que hoy a las 07:00 la A entregó a la B.
  expect(
    psql(
      `select g.nombre from app.guardia_del_dia('${j.servicioId}', app.dia_de_guardia(now()) - 1) g`,
    ),
  ).toBe("A");

  // Ese mismo día la entrega se cierra (de las 05:00 a las 07:00 siguientes; pasada la hora de
  // corte, como tardía: 0592). Hasta que la A entregue, la debe ella, también de noche.
  test.skip(!cierreAbiertoEnBD(j.servicioId), "La base está fuera del horario de la entrega");
  const recibe = guardiaQueRecibe(j.servicioId);
  const quien = recibe === "B" ? j.residente : residenteB;
  await page.context().clearCookies();
  await relojEnVentanaEntrega(page, j.servicioId);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, quien)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/hoy/entrega");
  const e = embudoEntrega(page);
  await e.hastaElFinal();
  await expect(e.pregunta).toHaveText(
    recibe === "B" ? "Guardia A entrega a Guardia B" : "Guardia B entrega a Guardia A",
  );
  await e.actual.getByRole("button", { name: "Entregar guardia" }).click();
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText(
    "Entrega cerrada",
  );
});

test("sin rotación de guardias la entrega se recorre, pero no se cierra ni inventa equipos", async ({
  page,
}) => {
  const { j } = await conDosGuardias();
  psql(
    `update public.guardia_rotaciones set anulado_en = now() where servicio_id = '${j.servicioId}'`,
  );

  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/hoy/entrega");
  const e = embudoEntrega(page);
  await e.hastaElFinal();
  await expect(e.pregunta).toHaveText("Faltan las guardias");
  const aviso = e.actual.locator("[data-sin-guardias]");
  await expect(aviso).toContainText("Faltan las guardias del servicio");
  await expect(aviso).toContainText("el jefe de servicio configura las guardias");
  await expect(aviso.getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Entregar guardia" })).toHaveCount(0);

  // El jefe ve el enlace a «Guardias y rotación».
  await page.context().clearCookies();
  await entrarJefe(page, j);
  await page.goto("/hoy/entrega");
  await e.hastaElFinal();
  await expect(e.pregunta).toHaveText("Faltan las guardias");
  await expect(
    e.actual.locator("[data-sin-guardias]").getByRole("link", { name: "Configurar guardias" }),
  ).toHaveAttribute("href", "/configuracion/personas/residentes/guardias");
});

test("computadora del piso: al elegir nombre se ve «R2 · Guardia A»", async ({ page }) => {
  const { j } = await conDosGuardias();
  await page.goto(`/e/${await crearEnlacePiso(j.servicioId)}`);
  await expect(page).toHaveURL(/\/desbloquear/);
  // 0802: sin lista completa; las coincidencias salen al escribir.
  await page.getByLabel("Escribe tu nombre").fill("residente");
  await expect(page.getByText("Residente · R2 · Guardia A")).toBeVisible();
  await expect(page.getByText("Residente · R4 · Guardia B")).toBeVisible();
});

test("un residente de vacaciones no figura cubriendo su guardia: los demás leen «ausente»; él y el jefe, el motivo", async ({
  page,
  browser,
}) => {
  const { j } = await conDosGuardias();
  const id = await idDe(j.servicioId, j.residente);
  psql(`insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
        select unidad_id, servicio_id, id, 'vacaciones', app.dia_de_guardia(now()) - 1,
               app.dia_de_guardia(now()) + 3
          from public.personal where id = '${id}'`);
  // Un médico de base: sabe que falta, no por qué (0270).
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
  await expect(page).toHaveURL(/\/hoy$/);
  // Hoy en el piso (tablero, 16 dic): la letra de la guardia despliega quién la cubre; quien falta,
  // en «Requiere atención».
  await esperarHidratacion(page.locator("[data-chip-guardia]"));
  await page.locator("[data-chip-guardia]").click();
  const linea = page.locator("[data-guardia-hoy='A']").first();
  await expect(linea).toContainText(/nadie la cubre/i);
  const falta = page.locator("[data-atencion='falta']").first();
  await expect(falta).toContainText("Falta en la Guardia A");
  await expect(falta).toContainText(new RegExp(`${j.residente}( \\(R\\d\\))? · ausente`));
  await expect(falta).not.toContainText("vacaciones");

  // El propio residente, en su teléfono: el motivo de la suya.
  const contexto = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const suyo = await contexto.newPage();
  await suyo.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(suyo).toHaveURL(/\/hoy$/);
  await expect(suyo.locator("[data-atencion='falta']").first()).toContainText(
    new RegExp(`${j.residente}( \\(R\\d\\))? · vacaciones`),
  );
  await contexto.close();

  // El jefe, en su tablero: el motivo.
  const jefe = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  await entrarJefe(jefe, j);
  await expect(jefe.locator("[data-guardia-hoy='A']:visible").first()).toContainText(
    // Bloque Administrativo del tablero: «Falta: Nombre (R2) · vacaciones».
    new RegExp(`Falta: ${j.residente}( \\(R\\d\\))? · vacaciones`),
  );
  await jefe.close();
});

test.describe("baja", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("dar de baja a un médico de base le quita el acceso al instante y no lo borra", async ({
    page,
    browser,
  }) => {
    const { j } = await conDosGuardias();
    const contexto = await browser.newContext({
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const suyo = await contexto.newPage();
    await suyo.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[2])}`);
    await expect(suyo).toHaveURL(/\/hoy$/);

    await entrarJefe(page, j);
    await page.goto("/jefatura/plantilla");
    const fila = page.locator("tr[data-clave]", { hasText: j.medicos[2] });
    await esperarHidratacion(fila);
    await fila.locator("td").nth(3).click();
    await page
      .getByRole("complementary", { name: j.medicos[2] })
      .getByRole("button", { name: "Dar de baja…" })
      .click();
    await page.getByRole("button", { name: "Dar de baja", exact: true }).click();
    await expect(page.getByText(`${j.medicos[2]} quedó inactivo.`).first()).toBeVisible();

    await suyo.goto("/hoy");
    await expect(suyo).toHaveURL(/\/sin-acceso$/);
    const id = await idDe(j.servicioId, j.medicos[2]);
    expect(
      psql(`select activo || '|' || (select count(*) from privado.enlaces_acceso
                                      where personal_id = p.id and revocado_en is null)
              from public.personal p where p.id = '${id}'`),
    ).toBe("false|0");
    await contexto.close();
  });
});
