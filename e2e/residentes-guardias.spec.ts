import { expect, test, type Page } from "@playwright/test";
import { diaDeGuardia, diaDelRelevo, diasEntre, sumarDias } from "../src/lib/dominio/guardias";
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

// Residentes aparte y guardias (0171–0175) contra el Supabase local, con datos ficticios: dos
// plantillas separadas, alta de residente con su guardia, pantalla de Guardias, la propuesta del
// rol en la entrega de guardia y "R2 · Guardia A" donde se elige un nombre.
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

/** Qué guardia recibe en el relevo más cercano (mismo cálculo que app.guardia_en). */
function guardiaQueRecibe(): "A" | "B" {
  const ahora = new Date();
  const arranque = sumarDias(diaDeGuardia(ahora), -12);
  return diasEntre(arranque, diaDelRelevo(ahora)) % 2 === 0 ? "A" : "B";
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
    await page.goto("/jefatura/guardias");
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
  });
});

test("entrega de guardia: el sistema propone a la guardia que recibe según el rol", async ({
  page,
}) => {
  const { j, residenteB } = await conDosGuardias();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
  await expect(page).toHaveURL(/\/hoy$/);
  // Hoy en el piso dice, sobrio, qué guardia cubre hoy y quiénes.
  await expect(page.locator("[data-guardia-hoy='A']").first()).toContainText(j.residente);

  await page.goto("/hoy/entrega");
  const actual = page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
  const pregunta = actual.locator("[data-pregunta]");
  await esperarHidratacion(actual.getByRole("button", { name: "Siguiente" }));
  for (let i = 0; i < 20; i++) {
    if ((await pregunta.textContent()) === "¿Quién recibe la guardia?") break;
    await actual.getByRole("button", { name: "Siguiente" }).first().click();
  }
  await expect(pregunta).toHaveText("¿Quién recibe la guardia?");
  const recibe = guardiaQueRecibe();
  const entrega = recibe === "A" ? "B" : "A";
  await expect(actual.getByText(`Guardia ${entrega} entrega a Guardia ${recibe}`)).toBeVisible();
  const propuesta = actual.locator("[data-propuesta-relevo]");
  await expect(propuesta).toContainText(`Recibe la Guardia ${recibe} (según el rol)`);
  const quien = recibe === "A" ? j.residente : residenteB;
  await expect(propuesta.getByRole("button", { name: new RegExp(quien) })).toBeVisible();
  await expect(propuesta).toContainText(`Guardia ${recibe}`);
  // Corregible de un toque: cualquiera de la lista cierra la entrega.
  await actual.getByRole("button", { name: new RegExp(j.medicos[1]) }).click();
  await expect(page.getByText(`la recibe ${j.medicos[1]}`).first()).toBeVisible();
  // Queda registrado qué guardia entregó y cuál recibió (lo que proponía el rol; 0177).
  await expect
    .poll(() =>
      psql(`select coalesce(ge.nombre, '-') || '>' || coalesce(gr.nombre, '-')
              from public.entregas_guardia e
              left join public.guardias ge on ge.id = e.guardia_entrega_id
              left join public.guardias gr on gr.id = e.guardia_recibe_id
             where e.servicio_id = '${j.servicioId}'`),
    )
    .toBe(`${entrega}>${recibe}`);
});

test("computadora del piso: al elegir nombre se ve «R2 · Guardia A»", async ({ page }) => {
  const { j } = await conDosGuardias();
  await page.goto(`/e/${await crearEnlacePiso(j.servicioId)}`);
  await expect(page).toHaveURL(/\/desbloquear/);
  await expect(page.getByText("Residente · R2 · Guardia A")).toBeVisible();
  await expect(page.getByText("Residente · R4 · Guardia B")).toBeVisible();
});

test("un residente de vacaciones no figura cubriendo su guardia: se ve que falta", async ({
  page,
}) => {
  const { j } = await conDosGuardias();
  const id = await idDe(j.servicioId, j.residente);
  psql(`insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
        select unidad_id, servicio_id, id, 'vacaciones', app.dia_de_guardia(now()) - 1,
               app.dia_de_guardia(now()) + 3
          from public.personal where id = '${id}'`);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
  await expect(page).toHaveURL(/\/hoy$/);
  const linea = page.locator("[data-guardia-hoy='A']").first();
  await expect(linea).toContainText("nadie la cubre");
  await expect(linea).toContainText(`Falta: ${j.residente} (vacaciones)`);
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
