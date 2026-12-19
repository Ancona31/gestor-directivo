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
 * Q1P · Configuración del quirófano del hospital (Salas y turnos, Servicios y Festivos), contra el
 * Supabase local con datos ficticios. Maquetas: quirofano-colegiada.html (Configuración) y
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

const listaSalas = (page: Page) => page.getByRole("navigation", { name: "Salas del hospital" });
const casilla = (page: Page, dia: number, turno: string) =>
  page.locator(`[data-casilla="${dia}-${turno}"]`);
const aviso = (page: Page) => page.getByRole("status").filter({ hasText: /\S/ }).last();

async function agregarSala(page: Page) {
  const antes = await listaSalas(page).locator(".cq-sala").count();
  await page.getByRole("button", { name: "Agregar sala" }).click();
  await expect(listaSalas(page).locator(".cq-sala")).toHaveCount(antes + 1);
}

async function renombrar(page: Page, nombre: string) {
  const campo = page.getByLabel("Nombre de la sala");
  await campo.fill(nombre);
  await campo.press("Enter");
}

async function fijar(page: Page, busqueda: string) {
  await page
    .getByRole("radiogroup", { name: "¿Esta sala es fija de un solo servicio?" })
    .getByRole("radio", { name: "Sí" })
    .click();
  const buscador = page.getByLabel("Busca el servicio: orto, gine, ORL…");
  await buscador.fill(busqueda);
  await buscador.press("Enter");
}

/**
 * «Solo estos» servicios en la sala que se está editando: desde 1186 se eligen con los chips de
 * Configuración › Quirófano › Colegiada (la única regla); Salas y turnos solo los enseña.
 */
async function soloEstos(page: Page, siglas: string[]) {
  const nombre = await page.getByLabel("Nombre de la sala").inputValue();
  await page.goto("/configuracion/quirofano/colegiada");
  const sala = page.locator(`[data-sala="${nombre}"]`);
  for (const s of siglas) {
    const chip = sala.getByRole("button", { name: new RegExp(`^${s} \\(`) });
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
  }
  await page.goto(RUTA);
  await listaSalas(page)
    .getByRole("button", { name: new RegExp(nombre) })
    .click();
  await expect(page.locator("[data-usan-mesa]")).toContainText(siglas.join(" · "));
}

async function elegirCasilla(page: Page, dia: number, turno: string, opcion: string) {
  // Mientras se guarda el cambio anterior la casilla no se toca (no es botón): se espera.
  await page.locator(`button[data-casilla="${dia}-${turno}"]`).click();
  await page.getByRole("menu").getByRole("menuitemradio", { name: opcion }).click();
}

/** Lo de la unidad del servicio sembrado. */
function unidadDe(servicioId: string): string {
  return psql(`select unidad_id from public.servicios where id = '${servicioId}'`);
}

/** Hospital listo para mirar: estrenado, tres salas (fija, de lista y colegiada), una excepción. */
async function prepararHospital(page: Page, alEstrenar?: () => Promise<void>) {
  await estrenar(page);
  await alEstrenar?.();
  await listo(page);
  await page.goto(RUTA);
  await agregarSala(page);
  await fijar(page, "orto");
  await expect(casilla(page, 7, "matutino")).toContainText("TyO");
  await agregarSala(page);
  await soloEstos(page, ["GyO", "OFT"]);
  await elegirCasilla(page, 1, "matutino", "Ginecología y obstetricia");
  await expect(casilla(page, 1, "matutino")).toContainText("GyO");
  await page.getByRole("button", { name: "Toda la semana igual" }).click();
  await expect(casilla(page, 5, "matutino")).toContainText("GyO");
  await elegirCasilla(page, 2, "vespertino", "Oftalmología");
  await expect(casilla(page, 2, "vespertino")).toContainText("OFT");
  await agregarSala(page);
  await expect(listaSalas(page).locator(".cq-sala")).toHaveCount(3);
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
    await fijar(page, "oftal");
    await expect(casilla(page, 1, "matutino")).toContainText("OFTA");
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

  test("salas: agregar, renombrar (y repetido), fija con toda su semana, de varios con su lista, semana tipo, quitar de la lista con deshacer", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await estrenar(page);
    await listo(page);
    await page.goto(RUTA);
    await expect(page.getByText("No hay salas")).toBeVisible();
    await agregarSala(page);
    await renombrar(page, "Sala Trauma");
    await expect(listaSalas(page).getByRole("button", { name: /Sala Trauma/ })).toBeVisible();
    // Fija de un solo servicio: toda la semana tipo suya, sábado y domingo incluidos, y sus
    // huecos libres no se ofrecen (se pueden ofrecer).
    await fijar(page, "orto");
    await expect(aviso(page)).toContainText("queda fija de Traumatología y Ortopedia");
    for (const [d, t] of [
      [1, "matutino"],
      [6, "matutino"],
      [7, "vespertino"],
    ] as const)
      await expect(casilla(page, d, t)).toContainText("TyO");
    await expect(casilla(page, 1, "nocturno")).toContainText("Sin turno");
    const ofrecer = page.getByRole("switch", {
      name: "Ofrecer los huecos libres a otros servicios",
    });
    await expect(ofrecer).not.toBeChecked();
    await ofrecer.click();
    await expect(ofrecer).toBeChecked();
    await expect(listaSalas(page).getByRole("button", { name: /Sala Trauma/ })).toContainText(
      "Fija · TyO · ofrece huecos",
    );
    // Segunda sala: el nombre repetido no se deja.
    await agregarSala(page);
    await renombrar(page, "sala trauma");
    await expect(page.locator("#cq-nombre-error")).toHaveText(
      "Ya hay una sala que se llama «sala trauma».",
    );
    await expect(page.getByLabel("Nombre de la sala")).toHaveValue("Sala 2");
    // De varios servicios: «Solo estos» (chips de la colegiada). La casilla solo ofrece los elegidos.
    await soloEstos(page, ["GyO", "OFT"]);
    await page.locator('button[data-casilla="1-matutino"]').click();
    // Sin «Sin turno»: abrir o cerrar un turno es de Colegiada (un solo lugar).
    await expect(page.getByRole("menu").getByRole("menuitemradio")).toHaveText([
      "ColColegiada",
      "GyOGinecología y obstetricia",
      "OFTOftalmología",
    ]);
    await page
      .getByRole("menu")
      .getByRole("menuitemradio", { name: "Ginecología y obstetricia" })
      .click();
    await expect(casilla(page, 1, "matutino")).toContainText("GyO");
    // Toda la semana igual: el lunes a los demás días, sábado y domingo incluidos.
    await page.getByRole("button", { name: "Toda la semana igual" }).click();
    for (const d of [2, 5, 6, 7]) await expect(casilla(page, d, "matutino")).toContainText("GyO");
    // Quitar de los chips un servicio con casillas: sus casillas pasan a colegiada, con
    // «Deshacer» (regresa la lista y sus casillas).
    await page.goto("/configuracion/quirofano/colegiada");
    const chipGyO = page.locator('[data-sala="Sala 2"]').getByRole("button", { name: /^GyO \(/ });
    await chipGyO.click();
    await expect(chipGyO).toHaveAttribute("aria-pressed", "false");
    await expect(aviso(page)).toContainText("GyO ya no usa la Sala 2");
    await expect(aviso(page)).toContainText("pasaron a «Colegiada»");
    await aviso(page).getByRole("button", { name: "Deshacer" }).click();
    await expect(chipGyO).toHaveAttribute("aria-pressed", "true");
    await page.goto(RUTA);
    await listaSalas(page)
      .getByRole("button", { name: /Sala 2/ })
      .click();
    await expect(casilla(page, 3, "matutino")).toContainText("GyO");
    await page.goto("/configuracion/quirofano/colegiada");
    await chipGyO.click();
    await expect(chipGyO).toHaveAttribute("aria-pressed", "false");
    await page.goto(RUTA);
    await listaSalas(page)
      .getByRole("button", { name: /Sala 2/ })
      .click();
    await expect(casilla(page, 3, "matutino")).toContainText("Colegiada");
    await expect(page.locator("[data-usan-mesa]")).toContainText("OFT");
    await elegirCasilla(page, 1, "matutino", "Oftalmología");
    await expect(casilla(page, 1, "matutino")).toContainText("OFT");
    // Abrir un turno se hace en un solo lugar, la rejilla de Colegiada: aquí se ve en lectura.
    await expect(page.getByText("Turnos que opera")).toHaveCount(0);
    await expect(page.getByRole("switch", { name: /opera el turno/ })).toHaveCount(0);
    await expect(casilla(page, 4, "nocturno")).toHaveJSProperty("tagName", "DIV");
    const abre = page.locator("[data-abre-sala]");
    await expect(abre).toContainText("Abre 14 de 21 turnos de la semana");
    await abre.getByRole("link", { name: /Se cambia en Colegiada/ }).click();
    await expect(page).toHaveURL(/\/configuracion\/quirofano\/colegiada#salas$/);
    const sala2 = page.locator('[data-sala="Sala 2"]');
    await sala2.getByRole("button", { name: /^jueves nocturno: cerrado/ }).click();
    await expect(sala2.getByRole("button", { name: /^jueves nocturno: abierto/ })).toBeVisible();
    await page.goto(RUTA);
    await listaSalas(page)
      .getByRole("button", { name: /Sala 2/ })
      .click();
    await expect(page.locator("[data-abre-sala]")).toContainText("Abre 15 de 21 turnos");
    await expect(casilla(page, 4, "nocturno")).toHaveJSProperty("tagName", "BUTTON");
    await elegirCasilla(page, 4, "nocturno", "Oftalmología");
    await expect(casilla(page, 4, "nocturno")).toContainText("OFT");
    // La base guardó lo mismo que se ve: GyO salió de la sala y OFT tiene sus dos casillas.
    const u = unidadDe(j.servicioId);
    const casillasDe = (ab: string) =>
      psql(
        `select count(*) from public.sala_semana_tipo t join public.servicios_hospital h on h.id = t.servicio_hospital_id
          where t.unidad_id = '${u}' and h.abreviatura = '${ab}'`,
      );
    expect(casillasDe("GyO")).toBe("0");
    expect(casillasDe("OFT")).toBe("2");
  });

  test("turnos y preparación en 0, excepción por fecha, quitar sala sin y con cirugías futuras", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await estrenar(page);
    await listo(page);
    await page.goto(RUTA);
    const turnos = page.getByRole("region", { name: "Turnos del hospital" });
    await turnos.getByRole("button", { name: "Cambiar" }).click();
    await turnos.getByLabel("Matutino: empieza").fill("07:00");
    await turnos.getByLabel("Preparación de sala").selectOption("0");
    await expect(turnos.getByText("No se recomienda dejarlo en 0.")).toBeVisible();
    await turnos.getByRole("button", { name: "Guardar turnos" }).click();
    await expect(turnos).toContainText("Matutino 07:00–14:00");
    await expect(turnos).toContainText("Preparación 0 min");
    await expect(turnos).toContainText("No se recomienda dejarlo en 0");
    // Encimados no se dejan.
    await turnos.getByRole("button", { name: "Cambiar" }).click();
    await turnos.getByLabel("Vespertino: empieza").fill("13:00");
    await turnos.getByRole("button", { name: "Guardar turnos" }).click();
    await expect(turnos.getByRole("alert")).toContainText("Los turnos se enciman");
    await turnos.getByRole("button", { name: "Cancelar" }).click();

    // Excepción por fecha: cerrada por mantenimiento; se quita.
    await agregarSala(page);
    const nueva = page.getByRole("group", { name: "Agregar una excepción" });
    await nueva.getByLabel("Motivo").fill("Mantenimiento");
    await nueva.getByRole("button", { name: "Agregar" }).click();
    const fila = page.locator("[data-excepcion]", { hasText: "Mantenimiento" });
    await expect(fila).toContainText("todo el día");
    await expect(fila).toContainText("Cerrada");
    await fila.getByRole("button", { name: /Quitar la excepción/ }).click();
    await expect(fila).toHaveCount(0);

    // Quitar una sala sin cirugías: desaparece.
    await agregarSala(page);
    await expect(page.getByLabel("Nombre de la sala")).toHaveValue("Sala 2");
    await page.getByRole("button", { name: "Quitar Sala 2" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Quitar sala" }).click();
    await expect(listaSalas(page).getByRole("button", { name: /Sala 2/ })).toHaveCount(0);
    await expect(listaSalas(page).locator(".cq-sala")).toHaveCount(1);

    // Con una cirugía programada a futuro no se puede, y dice cuántas. Se siembra en la tabla real
    // de la programación (Q2A, 0900): paciente y cirugía de consulta externa con su programación.
    const u = unidadDe(j.servicioId);
    const sala = psql(
      `select id from public.salas where unidad_id = '${u}' and quitada_en is null`,
    );
    expect(sala).toMatch(UUID);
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
                              '${sala}', current_date + 3, 'matutino', now() + interval '3 days',
                              now() + interval '3 days 2 hours', cx.id, 'programada'
                         from cx
                       returning id`);
    expect(prog).toMatch(UUID);
    try {
      await page.getByRole("button", { name: "Quitar Sala 1" }).click();
      const alerta = page.getByRole("alertdialog");
      await expect(alerta).toContainText("No se puede quitar");
      await expect(alerta).toContainText(
        "La Sala 1 tiene 1 cirugía programada; muévela o cancélala primero.",
      );
      await alerta.getByRole("button", { name: "Entendido" }).click();
      await expect(listaSalas(page).getByRole("button", { name: /Sala 1/ })).toBeVisible();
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
    await page.goto(`${RUTA}/festivos?anio=2027`);
    await expect(page.getByText("Un festivo no bloquea programar.")).toBeVisible();
    const madres = page.locator('[data-festivo="2027-05-10"]');
    await expect(madres).toContainText("Día de las Madres");
    await expect(madres).toContainText("Lunes 10 de mayo");
    await expect(page.locator('[data-festivo="2027-03-25"]')).toContainText("Jueves santo");
    // Quitar uno de fábrica y volver a lo de fábrica.
    await madres.getByRole("switch").click();
    await expect(madres).toHaveAttribute("data-apagado", "");
    await expect(madres.getByRole("switch")).not.toBeChecked();
    const u = unidadDe(j.servicioId);
    expect(
      psql(
        `select cambio from public.festivos where unidad_id = '${u}' and fecha = '2027-05-10' and anulado_en is null`,
      ),
    ).toBe("quitado");
    await madres.getByRole("switch").click();
    await expect(madres).not.toHaveAttribute("data-apagado", "");
    await expect(madres.getByRole("switch")).toBeChecked();
    // Agregar uno del hospital; se apaga con su interruptor.
    const nuevo = page.getByRole("group", { name: "Agregar festivo" });
    await nuevo.getByLabel("Fecha del festivo").fill("2027-01-06");
    await nuevo.getByLabel("Nombre del festivo").fill("Fumigación de quirófanos");
    await nuevo.getByRole("button", { name: "Agregar festivo" }).click();
    const fumigacion = page.locator('[data-festivo="2027-01-06"]');
    await expect(fumigacion).toContainText("Fumigación de quirófanos");
    await expect(fumigacion.getByRole("switch")).toBeChecked();
    await fumigacion.getByRole("switch").click();
    await expect(fumigacion).toHaveAttribute("data-apagado", "");
    // El año se cambia arriba.
    await page
      .getByRole("radiogroup", { name: "Año" })
      .getByRole("radio", { name: "2026" })
      .click();
    await expect(page.locator('[data-festivo="2026-04-02"]')).toContainText("Jueves santo");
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
    await expect(listaSalas(b).getByRole("button", { name: /Sala 1/ })).toBeVisible();
    // Se nota que la otra sesión ya oye el canal antes de cambiar nada.
    await b.waitForTimeout(1500);
    await renombrar(page, "Sala Híbrida");
    await expect(listaSalas(b).getByRole("button", { name: /Sala Híbrida/ })).toBeVisible({
      timeout: 15_000,
    });
    await fijar(page, "gine");
    await expect(casilla(b, 1, "matutino")).toContainText("GyO", { timeout: 15_000 });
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
      await expect(listaSalas(page).locator(".cq-sala")).toHaveCount(3);
      await revisar("salas");
      // La sala de lista (en angosto, tocar la sala abre su pantalla con «Atrás»).
      await listaSalas(page)
        .getByRole("button", { name: /Sala 2/ })
        .click();
      await expect(casilla(page, 1, "matutino")).toContainText("GyO");
      if (ancho < 900) {
        await expect(listaSalas(page)).toBeHidden();
        await expect(page.getByRole("button", { name: "Salas", exact: true })).toBeVisible();
      }
      await revisar("sala 2");
      await page
        .getByRole("region", { name: "Turnos del hospital" })
        .getByRole("button", { name: "Cambiar" })
        .click();
      await revisar("turnos");
      if (ancho < 900) {
        await page.getByRole("button", { name: "Salas", exact: true }).click();
        await expect(listaSalas(page)).toBeVisible();
      }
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
      await expect(listaSalas(page).locator(".cq-sala")).toHaveCount(3);
      await listaSalas(page)
        .getByRole("button", { name: /Sala 2/ })
        .click();
      await expect(casilla(page, 1, "matutino")).toContainText("GyO");
      if (ancho < 600) {
        await page.getByRole("button", { name: "Salas", exact: true }).click();
        await foto("salas-lista");
        await listaSalas(page)
          .getByRole("button", { name: /Sala 2/ })
          .click();
      }
      await foto("salas");
      await casilla(page, 3, "vespertino").click();
      await foto("salas-casilla");
      await page.keyboard.press("Escape");
      await page.goto(`${RUTA}/servicios`);
      await page.getByRole("button", { name: "GyO Ginecología y obstetricia" }).click();
      await foto("servicios");
      await page.goto(`${RUTA}/festivos?anio=2027`);
      await foto("festivos");
      await page.context().close();
    }
});
