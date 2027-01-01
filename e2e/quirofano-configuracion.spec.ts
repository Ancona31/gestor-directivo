import { resolve } from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { guardarCaptura } from "./apoyo/captura";
import { nssFicticio } from "./apoyo/censo";
import { colisiones } from "./apoyo/colisiones";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Q1P · Configuración del quirófano del hospital (Salas y horario —S5, una sola configuración de
 * salas—, Servicios y Festivos), contra el Supabase local con datos ficticios. Lo de la pantalla
 * de Salas y horario con más detalle (chips, cerrar por fecha, horario único, moderador) está en
 * quirofano-salas-y-horario.spec.ts. Maquetas: quirofano-colegiada.html (Configuración) y
 * quirofano-dia-y-hojas.html (Festivos). Cada prueba siembra su propio hospital (unidad nueva).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);

const RUTA = "/quirofano/configuracion";
const UUID = /^[0-9a-f-]{36}$/;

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

/** La primera visita estrena el quirófano y lleva a elegir los servicios. */
async function estrenar(page: Page) {
  await page.goto(RUTA);
  await expect(page).toHaveURL(/\/servicios\?primera=1$/, { timeout: 30_000 });
  await expect(
    page.getByRole("heading", { name: "Elige los servicios de tu hospital" }),
  ).toBeVisible();
}

async function listo(page: Page) {
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page).toHaveURL(/\/servicios$/);
}

const salas = (page: Page) => page.locator("article[data-sala]");
const sala = (page: Page, nombre: string) => page.locator(`article[data-sala="${nombre}"]`);
const aviso = (page: Page) => page.getByRole("status").filter({ hasText: /\S/ }).last();

/** «Agregar sala» en Salas y horario (S5): aparece una tarjeta más. */
async function agregarSala(page: Page) {
  const antes = await salas(page).count();
  await page.getByRole("button", { name: "Agregar sala" }).click();
  await expect(salas(page)).toHaveCount(antes + 1);
}

/** Cambia el nombre de una sala con el lápiz (hoja «Nombre de la sala»). */
async function renombrar(page: Page, de: string, a: string) {
  await sala(page, de)
    .getByRole("button", { name: `Cambiar el nombre de la ${de}` })
    .click();
  const hoja = page.getByRole("dialog", { name: "Nombre de la sala" });
  await hoja.getByLabel("Nombre de la sala").fill(a);
  await hoja.getByRole("button", { name: "Guardar" }).click();
}

/** Toca los chips «Servicios que pueden usarla» de una sala (desde «Todos»). */
async function soloEstos(page: Page, nombre: string, siglas: string[]) {
  for (const s of siglas) {
    const chip = sala(page, nombre).getByRole("button", { name: new RegExp(`^${s} \\(`) });
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
  }
}

/** Lo de la unidad del servicio sembrado. */
function unidadDe(servicioId: string): string {
  return psql(`select unidad_id from public.servicios where id = '${servicioId}'`);
}

/**
 * Hospital listo para mirar (S5): estrenado, tres salas —propia de TyO (con un cierre por fecha),
 * de GyO y OFT, y de todos—.
 */
async function prepararHospital(page: Page, alEstrenar?: () => Promise<void>) {
  await estrenar(page);
  await alEstrenar?.();
  await listo(page);
  await page.goto(RUTA);
  await agregarSala(page);
  await soloEstos(page, "Sala 1", ["TyO"]);
  await expect(sala(page, "Sala 1").locator("[data-etiqueta-sala]")).toContainText(
    "Sala propia de TyO",
  );
  await agregarSala(page);
  await soloEstos(page, "Sala 2", ["GyO", "OFT"]);
  await agregarSala(page);
  await expect(salas(page)).toHaveCount(3);
  await sala(page, "Sala 1").getByRole("button", { name: "Cerrar un día" }).click();
  const hoja = page.getByRole("dialog", { name: "Cerrar por fecha" });
  await hoja.getByLabel("Fecha").fill(psql("select (current_date + 30)::text"));
  await hoja.getByLabel("Motivo").fill("Mantenimiento");
  await hoja.getByRole("button", { name: "Cerrar ese día" }).click();
  await expect(sala(page, "Sala 1").locator("[data-cierre]")).toHaveCount(1);
}

test.describe("escritorio 1280", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("primera vez: estrena con lo de fábrica, desmarca, «Agregar otro» con abreviatura repetida y «Listo»", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await estrenar(page);
    // Lo dice en llano y lo de fábrica quedó sembrado: turnos y preparación de 45 min.
    await expect(
      page.getByText("El quirófano de tu hospital ya está listo con lo de fábrica."),
    ).toBeVisible();
    const u = unidadDe(j.servicioId);
    expect(
      psql(`select preparacion_min from public.quirofano_unidad where unidad_id = '${u}'`),
    ).toBe("45");
    expect(
      psql(
        `select string_agg(turno || ' ' || to_char(inicio, 'HH24:MI') || '-' || to_char(fin, 'HH24:MI'), ', ' order by turno)
           from public.quirofano_turnos where unidad_id = '${u}'`,
      ),
    ).toBe("matutino 08:00-14:00, vespertino 14:00-20:30, nocturno 20:30-07:00");
    // Casillas compactas en dos grupos, todo marcado de fábrica.
    const operan = page.getByRole("region", { name: "Especialidades que operan" });
    const asisten = page.getByRole("region", { name: "Servicios de apoyo que asisten" });
    await expect(operan.getByRole("checkbox", { checked: false })).toHaveCount(0);
    await expect(asisten.getByRole("checkbox")).toHaveCount(12);
    // El dueño de la plataforma no se desmarca.
    const ort = operan.getByRole("checkbox", { name: /Traumatología y Ortopedia/ });
    await expect(ort).toHaveAttribute("aria-disabled", "true");
    await ort.click({ force: true });
    await expect(ort).toBeChecked();
    // Desmarcar lo que el hospital no tiene.
    await operan.getByRole("checkbox", { name: /Urología/ }).click();
    await asisten.getByRole("checkbox", { name: /Farmacia/ }).click();
    await expect(page.locator(".cq-barra-listo")).toContainText("14 especialidades · 11 de apoyo");
    // Agregar otro: la abreviatura se sugiere; una repetida no se deja.
    await operan.getByRole("button", { name: "Agregar otro" }).click();
    await operan.getByLabel("Nombre del servicio").fill("Cirugía de mano");
    await expect(operan.getByLabel("Abreviatura (2 a 4 letras)")).toHaveValue("CM");
    await operan.getByLabel("Abreviatura (2 a 4 letras)").fill("tyo");
    await operan.getByRole("button", { name: "Agregar", exact: true }).click();
    await expect(operan.getByRole("alert")).toHaveText(
      "La abreviatura Tyo ya es de Traumatología y Ortopedia.",
    );
    await operan.getByLabel("Abreviatura (2 a 4 letras)").fill("MANO");
    await operan.getByRole("button", { name: "Agregar", exact: true }).click();
    await expect(operan.getByRole("checkbox", { name: /MANO Cirugía de mano/ })).toBeChecked();
    await listo(page);
    // Después: el desmarcado queda en «Disponibles para agregar».
    await page.getByText("Disponibles para agregar").click();
    await expect(page.getByRole("checkbox", { name: "Agregar Urología" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Agregar Farmacia" })).toBeVisible();
    expect(
      psql(
        `select count(*) from public.servicios_hospital where unidad_id = '${u}' and quitado_en is not null`,
      ),
    ).toBe("2");
  });

  test("servicios después: editor a un lado, abreviatura única, color, opera; quitar con deshacer; el dueño no se quita", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await estrenar(page);
    await listo(page);
    const editor = page.getByRole("complementary", { name: "Servicio elegido" });
    // De entrada, el dueño de la plataforma: no se quita ni deja de operar.
    await expect(editor.getByRole("heading", { name: "Traumatología y Ortopedia" })).toBeVisible();
    await expect(editor.getByRole("button", { name: /^Quitar/ })).toBeDisabled();
    await expect(editor.getByRole("radio", { name: "Solo asiste" })).toBeDisabled();
    // Tocar una casilla abre su editor a un lado.
    await page.getByRole("button", { name: "OFT Oftalmología" }).click();
    await expect(editor.getByRole("heading", { name: "Oftalmología" })).toBeVisible();
    const abrev = editor.getByLabel(/Abreviatura/);
    await abrev.fill("gyo");
    await abrev.press("Enter");
    await expect(editor.getByRole("alert")).toContainText(
      "La abreviatura Gyo ya es de Ginecología",
    );
    await abrev.fill("OFTA");
    await abrev.press("Enter");
    await expect(page.getByRole("button", { name: "OFTA Oftalmología" })).toBeVisible();
    // Color de la paleta de 12.
    await editor.getByRole("radio", { name: "Rojo" }).click();
    await expect(editor.getByRole("radio", { name: "Rojo" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    // Pasa a solo asistir: se va al grupo de apoyo.
    await editor.getByRole("radio", { name: "Solo asiste" }).click();
    await expect(
      page
        .getByRole("region", { name: "Servicios de apoyo que asisten" })
        .getByRole("button", { name: "OFTA Oftalmología" }),
    ).toBeVisible();
    await editor.getByRole("radio", { name: "Opera" }).click();
    await expect(
      page
        .getByRole("region", { name: "Especialidades que operan" })
        .getByRole("button", { name: "OFTA Oftalmología" }),
    ).toBeVisible();
    // Quitar (sin personas, salas ni cirugías) y deshacer.
    await editor.getByRole("button", { name: "Quitar Oftalmología" }).click();
    await expect(aviso(page)).toContainText("Se quitó Oftalmología.");
    await expect(page.getByRole("button", { name: "OFTA Oftalmología" })).toHaveCount(0);
    await aviso(page).getByRole("button", { name: "Deshacer" }).click();
    await expect(page.getByRole("button", { name: "OFTA Oftalmología" })).toBeVisible();
    // Con una sala no se puede: dice qué tiene.
    await page.goto(RUTA);
    await agregarSala(page);
    await soloEstos(page, "Sala 1", ["OFTA"]);
    await expect(sala(page, "Sala 1").locator("[data-etiqueta-sala]")).toContainText(
      "Sala propia de OFTA",
    );
    await page.goto(`${RUTA}/servicios`);
    await page.getByRole("button", { name: "OFTA Oftalmología" }).click();
    await expect(editor.getByText("Sala 1", { exact: true })).toBeVisible();
    await editor.getByRole("button", { name: "Quitar Oftalmología" }).click();
    const alerta = page.getByRole("alertdialog");
    await expect(alerta).toContainText("No se puede quitar");
    await expect(alerta).toContainText("Sala 1");
    await alerta.getByRole("button", { name: "Entendido" }).click();
    await expect(page.getByRole("button", { name: "OFTA Oftalmología" })).toBeVisible();
  });

  test("salas (S5): agregar, renombrar (y repetido), quitar con «Deshacer» y negado con cirugías futuras", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await estrenar(page);
    await listo(page);
    await page.goto(RUTA);
    await expect(page).toHaveURL(/\/configuracion\/quirofano\/salas$/);
    await expect(page.getByRole("heading", { level: 1, name: "Salas y horario" })).toBeVisible();
    await expect(page.getByText("Aún no hay salas.")).toBeVisible();
    // Lo de la pantalla vieja ya no está.
    await expect(page.getByText("De quién es en «Mi servicio»")).toHaveCount(0);
    await expect(
      page.getByRole("radiogroup", { name: "¿Esta sala es fija de un solo servicio?" }),
    ).toHaveCount(0);
    await agregarSala(page);
    await renombrar(page, "Sala 1", "Sala Trauma");
    await expect(sala(page, "Sala Trauma")).toBeVisible();
    // Nueva: de todos los servicios (sala de la colegiada).
    await expect(sala(page, "Sala Trauma").locator("[data-etiqueta-sala]")).toContainText(
      "Sala de la colegiada",
    );
    // Segunda sala: el nombre repetido no se deja (lo dice en la hoja).
    await agregarSala(page);
    await sala(page, "Sala 2")
      .getByRole("button", { name: "Cambiar el nombre de la Sala 2" })
      .click();
    const hoja = page.getByRole("dialog", { name: "Nombre de la sala" });
    await hoja.getByLabel("Nombre de la sala").fill("sala trauma");
    await hoja.getByRole("button", { name: "Guardar" }).click();
    await expect(hoja).toContainText("Ya hay una sala que se llama así");
    await hoja.getByRole("button", { name: "Cancelar" }).click();
    await expect(sala(page, "Sala 2")).toBeVisible();

    // Quitar una sala sin cirugías: desaparece (se desactiva) y «Deshacer» la regresa.
    await sala(page, "Sala 2").getByRole("button", { name: "Quitar la sala" }).click();
    await expect(aviso(page)).toContainText("Se quitó la Sala 2");
    await expect(salas(page)).toHaveCount(1);
    await aviso(page).getByRole("button", { name: "Deshacer" }).click();
    await expect(sala(page, "Sala 2")).toBeVisible();
    const u = unidadDe(j.servicioId);
    expect(
      psql(`select count(*) from public.salas where unidad_id = '${u}' and quitada_en is null`),
    ).toBe("2");

    // Con una cirugía programada a futuro no se puede, y dice cuántas. Se siembra en la tabla real
    // de la programación (Q2A, 0900): paciente y cirugía de consulta externa con su programación.
    const salaId = psql(
      `select id from public.salas where unidad_id = '${u}' and nombre = 'Sala Trauma' and quitada_en is null`,
    );
    expect(salaId).toMatch(UUID);
    const nss = nssFicticio();
    const prog = psql(`with pa as (
                         insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
                         values ('${u}', '${j.servicioId}', '${nss}', '1M1990OR', 'Paciente Sala')
                         returning id),
                       cx as (
                         insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado)
                         select '${u}', '${j.servicioId}', pa.id, 'externa', 'programada' from pa
                         returning id)
                       insert into public.programaciones_quirofano
                         (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
                          cirugia_id, estado)
                       select '${u}', '${j.servicioId}',
                              (select min(h.id::text)::uuid from public.servicios_hospital h
                                where h.unidad_id = '${u}'),
                              '${salaId}', current_date + 3, 'matutino', now() + interval '3 days',
                              now() + interval '3 days 2 hours', cx.id, 'programada'
                         from cx
                       returning id`);
    expect(prog).toMatch(UUID);
    try {
      await sala(page, "Sala Trauma").getByRole("button", { name: "Quitar la sala" }).click();
      await expect(aviso(page)).toContainText("No se puede quitar la sala");
      await expect(aviso(page)).toContainText(
        "La Sala Trauma tiene 1 cirugía programada; muévela o cancélala primero.",
      );
      await expect(sala(page, "Sala Trauma")).toBeVisible();
    } finally {
      // Nada se borra: se libera (como desprogramar).
      psql(`update public.programaciones_quirofano
               set liberada_en = now(), liberada_motivo = 'desprogramada' where id = '${prog}'`);
    }
  });

  test("festivos: los del Seguro con su fecha, interruptor por festivo y «Agregar festivo»", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await estrenar(page);
    await listo(page);
    // El año que entra, sin depender de cuándo corra; al final, el que está en curso.
    const u = unidadDe(j.servicioId);
    const esteAnio = Number(psql(`select extract(year from app.hoy_de_la_unidad('${u}'))::int`));
    const anio = esteAnio + 1;
    const diaDeSemana = (f: string) =>
      new Date(`${f}T12:00Z`).toLocaleDateString("es-MX", { weekday: "long", timeZone: "UTC" });
    /** El Jueves santo cambia de fecha cada año: cae en jueves, entre el 19 de marzo y el 22 de abril. */
    const juevesSanto = async (a: number) => {
      const fila = page.locator(`[data-festivo^="${a}-"]`).filter({ hasText: "Jueves santo" });
      await expect(fila).toHaveCount(1);
      const f = (await fila.getAttribute("data-festivo"))!;
      expect(diaDeSemana(f)).toBe("jueves");
      expect(f >= `${a}-03-19` && f <= `${a}-04-22`, f).toBe(true);
    };
    await page.goto(`${RUTA}/festivos?anio=${anio}`);
    await expect(page.getByText("Un festivo no bloquea programar.")).toBeVisible();
    const madres = page.locator(`[data-festivo="${anio}-05-10"]`);
    await expect(madres).toContainText("Día de las Madres");
    await expect(madres).toContainText(
      new RegExp(`${diaDeSemana(`${anio}-05-10`)} 10 de mayo`, "i"),
    );
    await juevesSanto(anio);
    // Quitar uno de fábrica y volver a lo de fábrica.
    await madres.getByRole("switch").click();
    await expect(madres).toHaveAttribute("data-apagado", "");
    await expect(madres.getByRole("switch")).not.toBeChecked();
    expect(
      psql(
        `select cambio from public.festivos where unidad_id = '${u}' and fecha = '${anio}-05-10' and anulado_en is null`,
      ),
    ).toBe("quitado");
    await madres.getByRole("switch").click();
    await expect(madres).not.toHaveAttribute("data-apagado", "");
    await expect(madres.getByRole("switch")).toBeChecked();
    // Agregar uno del hospital; se apaga con su interruptor.
    const nuevo = page.getByRole("group", { name: "Agregar festivo" });
    await nuevo.getByLabel("Fecha del festivo").fill(`${anio}-01-06`);
    await nuevo.getByLabel("Nombre del festivo").fill("Fumigación de quirófanos");
    await nuevo.getByRole("button", { name: "Agregar festivo" }).click();
    const fumigacion = page.locator(`[data-festivo="${anio}-01-06"]`);
    await expect(fumigacion).toContainText("Fumigación de quirófanos");
    await expect(fumigacion.getByRole("switch")).toBeChecked();
    await fumigacion.getByRole("switch").click();
    await expect(fumigacion).toHaveAttribute("data-apagado", "");
    // El año se cambia arriba.
    await page
      .getByRole("radiogroup", { name: "Año" })
      .getByRole("radio", { name: String(esteAnio) })
      .click();
    await juevesSanto(esteAnio);
  });

  test("un médico de base no entra ni ve la sección", async ({ page }) => {
    const j = await sembrarJefatura();
    await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
    await expect(page).toHaveURL(/\/hoy$/);
    await page.goto(RUTA);
    await expect(page).toHaveURL(/\/quirofano$/);
    await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
    await expect(
      page
        .getByRole("navigation", { name: "Secciones" })
        .getByRole("link", { name: /Configuración|Ajustes de quirófano/ }),
    ).toHaveCount(0);
    await page.goto(`${RUTA}/festivos`);
    await expect(page).toHaveURL(/\/quirofano$/);
  });

  test("los cambios se ven en vivo en otra sesión abierta", async ({ page, browser }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await estrenar(page);
    await listo(page);
    await page.goto(RUTA);
    await agregarSala(page);
    const otro = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const b = await otro.newPage();
    await entrarJefe(b, j);
    await b.goto(RUTA);
    await expect(sala(b, "Sala 1")).toBeVisible();
    // Se nota que la otra sesión ya oye el canal antes de cambiar nada.
    await b.waitForTimeout(1500);
    await renombrar(page, "Sala 1", "Sala Híbrida");
    await expect(sala(b, "Sala Híbrida")).toBeVisible({ timeout: 15_000 });
    await soloEstos(page, "Sala Híbrida", ["GyO"]);
    await expect(sala(b, "Sala Híbrida").locator("[data-etiqueta-sala]")).toContainText(
      "Sala propia de GyO",
      { timeout: 15_000 },
    );
    await otro.close();
  });
});

// ── Sin elementos encimados a 1440, 1280, 820, 390 y 320; claro y oscuro ──────────────────────

async function contexto(browser: Browser, ancho: number, oscuro: boolean) {
  const telefono = ancho < 600;
  const { userAgent } = devices["iPhone 15"];
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 },
    colorScheme: oscuro ? "dark" : "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    ...(telefono ? { userAgent, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
  });
  return ctx.newPage();
}

test("sin elementos encimados ni recortados en ningún tamaño, claro y oscuro", async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const j = await sembrarJefatura();
  const preparar = await contexto(browser, 1280, false);
  await entrarJefe(preparar, j);
  await prepararHospital(preparar);
  await preparar.context().close();
  const fallas: string[] = [];
  for (const ancho of [1440, 1280, 820, 390, 320])
    for (const oscuro of [false, true]) {
      const page = await contexto(browser, ancho, oscuro);
      await entrarJefe(page, j);
      const revisar = async (donde: string) => {
        await page.waitForTimeout(350);
        for (const f of await colisiones(page))
          fallas.push(`${ancho}${oscuro ? " oscuro" : ""} ${donde}: ${f}`);
      };
      await page.goto(RUTA);
      await expect(salas(page)).toHaveCount(3);
      await expect(sala(page, "Sala 2").locator("[data-etiqueta-sala]")).toContainText(
        "Sala de la colegiada",
      );
      await revisar("salas y horario");
      // En el teléfono cada sala es un renglón que se abre al tocarlo.
      if (ancho < 600)
        for (const n of ["Sala 2", "Sala 3"])
          await sala(page, n).locator("[data-abrir-sala]").click();
      // Horario propio de la Sala 2 (el editor de seis horarios dentro de la tarjeta).
      await sala(page, "Sala 2")
        .getByRole("radio", { name: "Horario propio" })
        .check({ force: true });
      await expect(
        sala(page, "Sala 2").getByRole("button", { name: "Guardar horario propio" }),
      ).toBeVisible();
      await revisar("sala 2 con horario propio");
      // La hoja de «Cerrar por fecha».
      await sala(page, "Sala 3").getByRole("button", { name: "Cerrar un día" }).click();
      await expect(page.getByRole("dialog", { name: "Cerrar por fecha" })).toBeVisible();
      await revisar("cerrar por fecha");
      await page.keyboard.press("Escape");
      await page.goto(`${RUTA}/servicios`);
      await expect(page.getByRole("region", { name: "Especialidades que operan" })).toBeVisible();
      await revisar("servicios");
      await page.goto(`${RUTA}/festivos?anio=2027`);
      await expect(page.locator('[data-festivo="2027-05-10"]')).toBeVisible();
      await revisar("festivos");
      await page.context().close();
    }
  expect(fallas).toEqual([]);
});

// ── Capturas (solo con CAPTURAS_Q1P=1) ────────────────────────────────────────────────────────

test("capturas 1280 y 390, claro y oscuro", async ({ browser }) => {
  test.skip(!process.env.CAPTURAS_Q1P, "Solo con CAPTURAS_Q1P=1");
  test.setTimeout(420_000);
  const raiz = resolve("docs/capturas/q1p-configuracion");
  const j = await sembrarJefatura();
  const preparar = await contexto(browser, 1280, false);
  await entrarJefe(preparar, j);
  await prepararHospital(preparar, async () => {
    await preparar.waitForTimeout(500);
    await guardarCaptura(preparar, `${raiz}/servicios-primera-vez-1280-claro`, { completa: true });
  });
  await preparar.context().close();
  for (const ancho of [1280, 390])
    for (const oscuro of [false, true]) {
      const tema = oscuro ? "oscuro" : "claro";
      const page = await contexto(browser, ancho, oscuro);
      await entrarJefe(page, j);
      const foto = async (nombre: string) => {
        await page.waitForTimeout(500);
        await guardarCaptura(page, `${raiz}/${nombre}-${ancho}-${tema}`, { completa: true });
      };
      await page.goto(RUTA);
      await expect(salas(page)).toHaveCount(3);
      await foto("salas");
      if (ancho < 600) await sala(page, "Sala 1").locator("[data-abrir-sala]").click();
      await sala(page, "Sala 1").getByRole("button", { name: "Cerrar un día" }).click();
      await foto("salas-cerrar-por-fecha");
      await page.keyboard.press("Escape");
      await page.goto(`${RUTA}/servicios`);
      await page.getByRole("button", { name: "GyO Ginecología y obstetricia" }).click();
      await foto("servicios");
      await page.goto(`${RUTA}/festivos?anio=2027`);
      await foto("festivos");
      await page.context().close();
    }
});
