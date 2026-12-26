import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * «Completar ingreso» del paciente que entró solo al cerrar su cirugía de consulta externa (1260–1263,
 * 1243; decisiones de Ángel del 23-dic):
 *  1. La marca «Por completar» en el censo, el botón azul y la hoja con los seis datos; al terminar,
 *     la marca desaparece y vuelve «Actualizar hoy».
 *  2. El lado que ya dice el diagnóstico sale marcado y se confirma; «Seguir después» deja lo saltado.
 *  3. Un residente elige al tratante vacío; si otro se adelantó, se dice quién quedó.
 * Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
// Cada prueba con su dirección: los frenos de intentos no se estorban al repetirlas.
test.beforeEach(({ context }) => context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() }));

const UUID = /^[0-9a-f-]{36}$/;
const uuid = (v: string) => {
  if (!UUID.test(v)) throw new Error(`uuid inválido: ${v}`);
  return v;
};

interface Escenario {
  j: Jefatura;
  servicioId: string;
  unidadId: string;
  jefeId: string;
}

async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');
        select app.proteger_guardados('${servicioId}', 'piso', true);`);
  // La pidió y la operó el jefe, que no puede ser tratante: entra con él por elegir.
  const jefeId = uuid(
    psql(
      `select id from public.personal where servicio_id = '${servicioId}' and tipo = 'jefe' limit 1`,
    ),
  );
  return { j, servicioId, unidadId, jefeId };
}

/** Una externa «con ingreso» sin lado, ya cerrada por el residente: su ingreso y el paciente. */
async function cerrada(e: Escenario, diagnostico: string) {
  const paciente = `Paciente Prueba Completar ${randomUUID().slice(0, 6)}`;
  const nss = `90${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const cirugia = uuid(
    psql(`with pa as (insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo, sexo)
                      values ('${e.unidadId}', '${e.servicioId}', '${nss}', '1M1963OR', '${paciente}', 'M') returning id)
          insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado, modalidad, solicitante_id,
                                       cirujano_id, diagnostico_cie10, diagnostico_texto,
                                       procedimiento_planeado_cie9, procedimiento_planeado_texto)
          select '${e.unidadId}', '${e.servicioId}', pa.id, 'externa', 'programada', 'hospitalizacion',
                 '${e.jefeId}', '${e.jefeId}', 'M16.1', '${diagnostico}', '81.51',
                 'Artroplastia total de cadera no cementada' from pa
          returning id`),
  );
  const cliente = await dispositivoDe(e.servicioId, e.j.residente);
  const { error } = await cliente.schema("app").rpc("fn_cerrar_cirugia", {
    p_cirugia: cirugia,
    p_datos: {
      fue_la_planeada: true,
      complicaciones: false,
      sangrado_ml: 200,
      entrada: new Date(Date.now() - 3 * 3_600_000).toISOString(),
      salida: new Date(Date.now() - 3_600_000).toISOString(),
      mayor: true,
      herida: "limpia",
      material: [],
      cirujano_id: e.jefeId,
    },
  } as never);
  if (error) throw new Error(`cerrar la cirugía: ${error.message}`);
  const estancia = uuid(psql(`select estancia_id from public.cirugias where id = '${cirugia}'`));
  return { paciente, estancia };
}

async function comoResidente(page: Page, e: Escenario) {
  await page.goto(`/e/${await crearEnlacePersona(e.servicioId, e.j.residente)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}

const paso = (page: Page, cual: string) => page.locator(`[data-completar="${cual}"]`);

/** Toca algo de la hoja hasta que pase lo esperado (el toque puede llegar antes de hidratar). */
async function tocar(page: Page, selector: string, despues: () => Promise<void>) {
  const boton = page.locator(selector);
  await esperarHidratacion(boton);
  let tocado = false;
  await expect(async () => {
    // Al reintentar, primero se mira si el toque anterior ya hizo efecto: nunca se salta un paso.
    if (
      tocado &&
      (await despues().then(
        () => true,
        () => false,
      ))
    )
      return;
    // Desde antes de tocar: con la máquina cargada, un clic que se pasa de tiempo también llega. Si se repitiera sin
    // mirar, «Seguir después» se tocaba dos veces y se saltaba una pregunta.
    tocado = true;
    await boton.click({ timeout: 1_000 });
    await despues();
  }).toPass({ timeout: 20_000 });
}
const ver = (page: Page, cual: string) => () =>
  expect(paso(page, cual)).toBeVisible({ timeout: 3_000 });

test("de la marca a la hoja: se completa todo y la marca desaparece", async ({ page }) => {
  test.setTimeout(150_000);
  const e = await sembrar();
  const { paciente, estancia } = await cerrada(e, "Coxartrosis primaria grado 4");
  await comoResidente(page, e);

  // Resumen de piso y Pendientes lo dicen, con «Completar» a un toque.
  const enLista = page.locator(`[data-por-completar="${estancia}"]:visible`);
  await expect(enLista).toContainText("Faltan 6", { timeout: 20_000 });
  await page.goto("/pendientes");
  await expect(enLista).toContainText("médico tratante", { timeout: 20_000 });

  // Censo: la marca en su grupo de siempre y el lugar con todas sus letras.
  await page.goto("/censo");
  const fila = page.getByRole("button", { name: new RegExp(`^${paciente}`) }).first();
  await expect(fila).toContainText("Por completar · faltan 6", { timeout: 20_000 });
  await expect(fila).toContainText("Espera cama · Recuperación");
  await expect(page.getByText("Esperando cama").locator("visible=true").first()).toBeVisible();

  // Tarjeta: una acción principal y, debajo, las de siempre.
  await page.goto(`/censo?paciente=${estancia}`);
  const ficha = tarjetaPaciente(page, paciente);
  const azul = ficha.getByRole("link", { name: /Completar ingreso · faltan 6/ });
  await expect(azul).toBeVisible({ timeout: 20_000 });
  const acciones = ficha.locator("[data-acciones-ficha]");
  for (const t of ["Agregar pendiente", "Sale de la unidad", "Egresar"])
    await expect(acciones.getByText(t, { exact: true })).toBeInViewport();
  // «Actualizar hoy» sigue a la mano: un enlace discreto debajo de las acciones, no otro botón.
  const actualizar = ficha.locator("[data-enlace-actualizar]");
  await expect(actualizar).toHaveText("Actualizar hoy");
  await expect(actualizar).toHaveAttribute("href", `/censo/${estancia}/actualizar`);
  // Con la tarjeta ya quieta (entra con animación): 44 px de toque y debajo de las tres acciones.
  await expect(async () => {
    const enlace = (await actualizar.boundingBox())!;
    const grupo = (await acciones.boundingBox())!;
    expect(enlace.height).toBeGreaterThanOrEqual(44);
    expect(enlace.y + enlace.height / 2).toBeGreaterThan(grupo.y + grupo.height);
  }).toPass({ timeout: 10_000 });
  await expect(ficha.locator("[data-tarjeta-espera]")).toContainText("Asignar cama");
  await esperarHidratacion(azul);
  await azul.click();
  await expect(page).toHaveURL(new RegExp(`/censo/${estancia}/completar$`), { timeout: 20_000 });

  // El diagnóstico no dice el lado: se elige, con lo que escribió quirófano a la vista.
  await expect(paso(page, "lado")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Quirófano escribió «Coxartrosis primaria grado 4».")).toBeVisible();
  await expect(page.locator("#f-ok")).toHaveCount(0);
  // Solo la pregunta: la línea de arriba (nombre · cama · diagnóstico) se corta con «…» por diseño.
  expect(await colisiones(page, "[data-completar]")).toEqual([]);
  await tocar(page, "#o-lado-derecho", ver(page, "cronicas"));
  await tocar(page, "#o-cronicas-ninguna", ver(page, "alergias"));
  await tocar(page, "#o-alergias-ninguna", ver(page, "anticoagulante"));
  await tocar(page, "#o-anticoag-no", ver(page, "imagen"));
  await tocar(page, "#o-lesion-no-aplica", ver(page, "tratante"));
  await page.getByRole("button", { name: e.j.medicos[1] }).click();

  await expect(page.getByText("Ingreso completo")).toBeVisible({ timeout: 20_000 });
  expect(
    psql(`select x.lado || '|' || (x.medico_tratante_id = '${await idDe(e.servicioId, e.j.medicos[1])}') || '|' ||
                 cardinality(x.comorbilidades) || '|' || pa.sin_alergias_conocidas || '|' || cardinality(app.faltan_del_ingreso(x))
            from public.estancias x join public.pacientes pa on pa.id = x.paciente_id where x.id = '${estancia}'`),
  ).toBe("derecho|true|0|true|0");

  await page.goto(`/censo?paciente=${estancia}`);
  await expect(ficha.getByText("Actualizar hoy", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("[data-marca-por-completar]")).toHaveCount(0);
  // Volvió al botón azul: el enlace ya no se repite.
  await expect(ficha.locator("[data-enlace-actualizar]")).toHaveCount(0);
});

test("lado ya dicho: se confirma; «Seguir después» deja lo saltado y a la vista", async ({
  page,
}) => {
  const e = await sembrar();
  const { paciente, estancia } = await cerrada(e, "Coxartrosis primaria derecha");
  await comoResidente(page, e);
  await page.goto(`/censo/${estancia}/completar`);
  await expect(page.locator("#o-lado-derecho")).toHaveAttribute("aria-pressed", "true", {
    timeout: 20_000,
  });
  await expect(
    page.getByText("Quirófano escribió «Coxartrosis primaria derecha». Confírmalo."),
  ).toBeVisible();
  // El otro lado contradice lo escrito: no se guarda.
  await tocar(page, "#o-lado-izquierdo", () =>
    expect(page.getByText(/El diagnóstico dice «derecho»/)).toBeVisible({ timeout: 3_000 }),
  );
  await tocar(page, "#f-ok", ver(page, "cronicas"));
  expect(psql(`select lado from public.estancias where id = '${estancia}'`)).toBe("derecho");
  for (const sigue of ["alergias", "anticoagulante", "imagen", "tratante"])
    await tocar(page, "#f-despues", ver(page, sigue));
  await page.locator("#f-despues").click();
  await expect(page.getByText("Faltan 5 del ingreso")).toBeVisible({ timeout: 20_000 });
  await page.goto("/censo");
  await expect(
    page.getByRole("button", { name: new RegExp(`^${paciente}`) }).first(),
  ).toContainText("Por completar · faltan 5", { timeout: 20_000 });
});

test("tratante: el residente lo elige vacío; si otro se adelantó, se dice quién quedó", async ({
  page,
}) => {
  const e = await sembrar();
  const { paciente, estancia } = await cerrada(e, "Coxartrosis primaria grado 4");
  // Solo falta el tratante.
  psql(`update public.estancias set lado = 'derecho' where id = '${estancia}';
        update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
         where estancia_id = '${estancia}' and tipo in ('preguntar_cronicas', 'preguntar_alergias',
               'preguntar_anticoagulante', 'rx_lesion') and estado = 'abierto'`);
  const uno = await idDe(e.servicioId, e.j.medicos[0]);
  await comoResidente(page, e);
  await page.goto(`/censo?paciente=${estancia}`);
  const ficha = tarjetaPaciente(page, paciente);
  await expect(ficha.getByRole("link", { name: /Completar ingreso · falta 1/ })).toBeVisible({
    timeout: 20_000,
  });
  await page.goto(`/censo/${estancia}/completar`);
  await expect(paso(page, "tratante")).toBeVisible({ timeout: 20_000 });
  const dos = page.getByRole("button", { name: e.j.medicos[1] });
  await esperarHidratacion(dos);
  // Otra persona se adelanta con la hoja abierta.
  psql(`update public.estancias set medico_tratante_id = '${uno}' where id = '${estancia}'`);
  await dos.click();
  await expect(
    page.getByText(`Alguien más ya eligió al médico tratante: quedó ${e.j.medicos[0]}`),
  ).toBeVisible({ timeout: 20_000 });
  expect(psql(`select medico_tratante_id from public.estancias where id = '${estancia}'`)).toBe(
    uno,
  );
  // Ya puesto, cambiarlo no está al alcance del residente.
  await page.goto(`/censo?paciente=${estancia}`);
  await expect(ficha.getByText("Actualizar hoy", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(ficha.getByRole("link", { name: /Completar ingreso/ })).toHaveCount(0);
  await expect(ficha.getByRole("button", { name: /Reasignar médico tratante/ })).toHaveCount(0);
});

test("contestar no relee a todos los pacientes; al salir, el censo llega sin la marca vieja", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const e = await sembrar();
  const { paciente, estancia } = await cerrada(e, "Coxartrosis primaria grado 4");
  await comoResidente(page, e);
  await page.goto(`/censo?paciente=${estancia}`);
  const ficha = tarjetaPaciente(page, paciente);
  const azul = ficha.getByRole("link", { name: /Completar ingreso · faltan 6/ });
  await expect(azul).toBeVisible({ timeout: 20_000 });
  await esperarHidratacion(azul);
  await azul.click();
  await expect(paso(page, "lado")).toBeVisible({ timeout: 20_000 });
  let refrescaron = 0;
  page.on("response", (r) => {
    if (r.request().method() === "POST" && r.headers()["x-action-revalidated"]) refrescaron += 1;
  });
  // El lado se deja para después: contestar lo demás mueve la versión del paciente.
  await tocar(page, "#f-despues", ver(page, "cronicas"));
  await tocar(page, "#o-cronicas-ninguna", ver(page, "alergias"));
  await tocar(page, "#o-alergias-ninguna", ver(page, "anticoagulante"));
  await page
    .getByRole("button", { name: /Atrás|Regresar/ })
    .first()
    .click();
  await expect(paso(page, "lado")).toBeVisible();
  // Y se guarda con la versión de este momento, sin conflicto.
  await tocar(page, "#o-lado-derecho", ver(page, "anticoagulante"));
  expect(psql(`select lado from public.estancias where id = '${estancia}'`)).toBe("derecho");
  expect(refrescaron).toBe(0);

  for (const sigue of ["imagen", "tratante"]) await tocar(page, "#f-despues", ver(page, sigue));
  await page.locator("#f-despues").click();
  await expect(page).toHaveURL(/\/censo\?paciente=/, { timeout: 20_000 });
  await expect(ficha.getByRole("link", { name: /Completar ingreso · faltan 3/ })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText(/faltan 6/).locator("visible=true")).toHaveCount(0);
});
