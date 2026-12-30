import { avisoVisto } from "./apoyo/avisos";
import { expect, test, type Page } from "@playwright/test";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { pacienteEn } from "./apoyo/salidas";

/**
 * Regresión del 5 dic (staging): el prioritario del jefe de un paciente ya egresado se quedaba en
 * la banda «Prioritarios del jefe» para siempre y «No se pudo» respondía «El paciente ya egresó
 * del censo». Decisión de Ángel esa noche: «no debería poderse sacar del censo si tiene un
 * pendiente prioritario»; «que bloquee alta y cambio de servicio, defunción no» (0593). Ángel, 6 dic
 * (0602): el candado es solo para el alta y el cambio de servicio; la defunción, el alta voluntaria
 * y el traslado a otra unidad no esperan (el prioritario se cierra con su nota y el jefe lo ve). Y
 * ningún egreso deja pendientes sin decidir. Datos ficticios; nada depende de la hora.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 120_000 });
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};
const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const resultado = (page: Page) => page.locator("[data-prueba=resultado-salida]:visible");
const estado = (id: string) =>
  psql(
    `select estado || coalesce(' · ' || cierre_nota, '') from public.pendientes where id = '${uuid(id)}'`,
  );

/** Un paciente con un solo pendiente abierto («otro», con su texto). */
async function conPendiente(s: ServicioCenso, nombre: string, texto: string, cama = "301") {
  const p = await pacienteEn(s, { nombre: `${nombre} ${s.sufijo}`, cama });
  const e = uuid(p.estanciaId);
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
         where estancia_id = '${e}' and estado = 'abierto'`);
  const d = await dispositivoDe(s.servicioId, s.residente);
  const r = await d.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: e,
    p_tipo: "otro",
    p_descripcion: texto,
  } as never);
  if (r.error) throw new Error(r.error.message);
  return { estanciaId: e, pendienteId: uuid((r.data as { id: string }).id), d };
}

/** El jefe lo marca prioritario (lo que deja app.fn_prioridad_marcar, sin su sesión). */
function marcarPrioritario(estanciaId: string, pendienteId: string): string {
  return psql(`insert into public.pendiente_prioridades (unidad_id, servicio_id, pendiente_id, estancia_id, marcada_por)
     select e.unidad_id, e.servicio_id, '${uuid(pendienteId)}', e.id,
            (select p.id from public.personal p where p.servicio_id = e.servicio_id
              order by (p.tipo = 'jefe') desc, p.id limit 1)
       from public.estancias e where e.id = '${uuid(estanciaId)}' returning id`);
}

test("con un prioritario abierto no sale del censo: lo dice antes del embudo; defunción sí y lo limpia", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const c = await conPendiente(s, "Paciente Prueba Prioritario", "Llamar a trabajo social");
  const prio = marcarPrioritario(c.estanciaId, c.pendienteId);
  expect(
    (await c.d.schema("app").rpc("fn_prioridad_tomar", { p_prioridad: prio } as never)).error,
  ).toBeNull();

  // La base: alta y cambio de servicio, rechazados (aunque digan «ya no aplican»); nada se cierra.
  for (const args of [{ p_tipo: "alta", p_medio: "propios_medios" }]) {
    const r = await c.d.schema("app").rpc("fn_egresar_censo", {
      p_estancia: c.estanciaId,
      p_pendientes: "no_aplican",
      ...args,
    } as never);
    expect(r.error?.message).toContain("No puede salir del censo");
    expect(r.error?.message).toContain("«Llamar a trabajo social»");
    expect(r.error?.hint).toBe("prioritario_abierto");
  }
  const cs = await c.d.schema("app").rpc("fn_egresar_cambio_servicio", {
    p_estancia: c.estanciaId,
    p_servicio: "Medicina Interna",
    p_pendientes: "no_aplican",
  } as never);
  expect(cs.error?.hint).toBe("prioritario_abierto");
  expect(estado(c.pendienteId)).toBe("abierto");

  // La pantalla: lo dice antes de entrar al embudo del alta y de «Pasa a su cargo», y ofrece las
  // salidas que no esperan.
  await entrarComoResidente(page, s);
  for (const q of ["", "?tipo=cambio_servicio"]) {
    await page.goto(`/censo/${c.estanciaId}/egreso${q}`);
    const aviso = page.locator("[data-bloqueo=prioritario]");
    await expect(aviso).toContainText("No puede salir del censo");
    await expect(aviso).toContainText("«Llamar a trabajo social»");
    await expect(aviso).toContainText("que el jefe le quite la prioridad");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    for (const n of ["Alta voluntaria", "Traslado a otra unidad", "Fue defunción"])
      await expect(page.getByRole("link", { name: n })).toBeVisible();
  }
  // El alta voluntaria entra directo a su embudo, sin aviso.
  await page.goto(`/censo/${c.estanciaId}/egreso?tipo=alta_voluntaria`);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator("[data-bloqueo=prioritario]")).toHaveCount(0);
  await page.goto(`/censo/${c.estanciaId}/egreso`);

  // Defunción: no espera. El prioritario no se pregunta (se cierra solo).
  await page.getByRole("link", { name: "Fue defunción" }).click();
  await expect(page).toHaveURL(/tipo=defuncion/);
  await expect(page.getByRole("dialog")).toContainText("Egreso por defunción");
  await expect(page.getByRole("dialog")).toContainText("se cierra como «ya no aplica (defunción)»");
  await page.getByRole("dialog").getByRole("button", { name: "Registrar defunción" }).click();
  await expect(resultado(page)).toHaveText("Defunción registrada");
  expect(estado(c.pendienteId)).toBe("cancelado · Al egreso: ya no aplica (defunción)");
  expect(
    psql(`select count(*) from public.pendiente_tomas where pendiente_id = '${c.pendienteId}'
           and soltada_en is null`),
  ).toBe("0");
  // Fuera de la banda: ya no hay prioritario activo de ese paciente (sin retirar y abierto).
  expect(
    psql(`select count(*) from public.pendiente_prioridades r
            join public.pendientes x on x.id = r.pendiente_id and x.estado = 'abierto'
           where r.id = '${uuid(prio)}' and r.retirada_en is null`),
  ).toBe("0");
});

test("ningún egreso deja pendientes sin decidir: lo que la pantalla no conocía se vuelve a mostrar", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const c = await conPendiente(s, "Paciente Prueba Sin Decidir", "Revisar dieta");
  // La base: sin decir qué pasa con los pendientes, no egresa (antes lo dejaba abierto para siempre).
  const sin = await c.d.schema("app").rpc("fn_egresar_censo", {
    p_estancia: c.estanciaId,
    p_tipo: "alta",
    p_medio: "propios_medios",
  } as never);
  expect(sin.error?.message).toMatch(/^Todavía tiene pendientes abiertos: Revisar dieta\./);
  expect(sin.error?.hint).toBe("pendientes_abiertos");

  // La pantalla: abre el egreso con un pendiente, «Revisar uno por uno»…
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${c.estanciaId}/egreso`);
  await expect(pregunta(page)).toHaveText("¿Cómo egresa?");
  await opcion(page, /^Alta/).click();
  await opcion(page, /^Por sus medios/).click();
  await expect(pregunta(page)).toHaveText("Tiene 1 pendiente abierto");
  // …y mientras tanto alguien agrega otro.
  // (Directo en la base, como si lo agregara otra persona desde otro dispositivo.)
  const otroId = uuid(
    psql(`insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, estado, origen)
          select e.unidad_id, e.servicio_id, e.id, 'otro', 'Pedir resumen clínico', 'abierto', 'manual'
            from public.estancias e where e.id = '${c.estanciaId}' returning id`),
  );
  await opcion(page, /^Revisar uno por uno/).click();
  await expect(pregunta(page)).toHaveText("Revisar dieta");
  await opcion(page, /^Ya no aplica/).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Egresar · Alta/ })
    .click();
  // No se guardó: dice cuál falta y lo vuelve a preguntar.
  await expect(page.getByRole("dialog")).toContainText(
    "Todavía tiene pendientes abiertos: Pedir resumen clínico",
  );
  expect(psql(`select egreso_en is null from public.estancias where id = '${c.estanciaId}'`)).toBe(
    "t",
  );
  // Se vuelve a leer: el que faltaba aparece en «Revisa y confirma», sin contestar.
  const nuevo = page.getByRole("dialog").getByRole("button", { name: /Pedir resumen clínico/ });
  await expect(nuevo).toBeVisible({ timeout: 20_000 });
  expect(estado(otroId)).toBe("abierto");
  await nuevo.click();
  await expect(pregunta(page)).toHaveText("Pedir resumen clínico");
  await avisoVisto(page);
  await opcion(page, /^Ya no aplica/).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Egresar · Alta/ })
    .click();
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  expect(estado(otroId)).toBe("cancelado · Al egreso: ya no aplica");
});

test("alta voluntaria y traslado no esperan al prioritario: se cierra con su nota; deshacer lo devuelve", async () => {
  const s = await sembrarCensoIngreso();
  const v = await conPendiente(s, "Paciente Prueba Voluntaria", "Llamar a la familia");
  const pv = marcarPrioritario(v.estanciaId, v.pendienteId);
  const t = await conPendiente(s, "Paciente Prueba Traslado", "Pedir ambulancia", "302");
  marcarPrioritario(t.estanciaId, t.pendienteId);

  const rv = await v.d.schema("app").rpc("fn_egresar_censo", {
    p_estancia: v.estanciaId,
    p_tipo: "alta_voluntaria",
    p_medio: "propios_medios",
    p_pendientes: "no_aplican",
  } as never);
  expect(rv.error).toBeNull();
  expect(estado(v.pendienteId)).toBe("cancelado · Al egreso: no se completó (alta voluntaria)");

  const rt = await t.d.schema("app").rpc("fn_egresar_censo", {
    p_estancia: t.estanciaId,
    p_tipo: "traslado",
    p_medio: "ambulancia",
    p_destino: "UMAE de prueba",
    p_pendientes: "no_aplican",
  } as never);
  expect(rt.error).toBeNull();
  expect(estado(t.pendienteId)).toBe(
    "cancelado · Al egreso: no se completó (traslado a otra unidad)",
  );

  // Deshacer la voluntaria: el pendiente vuelve abierto y sigue siendo prioritario del jefe.
  const d = await v.d
    .schema("app")
    .rpc("fn_deshacer_egreso", { p_estancia: v.estanciaId } as never);
  expect(d.error).toBeNull();
  expect(
    psql(`select count(*) from public.pendiente_prioridades r
            join public.pendientes x on x.id = r.pendiente_id and x.estado = 'abierto'
           where r.estancia_id = '${v.estanciaId}' and r.retirada_en is null`),
  ).toBe("1");
  expect(psql(`select count(*) from public.pendiente_prioridades where id = '${uuid(pv)}'`)).toBe(
    "1",
  );
});

/** El aviso de prioritarios (la hoja con «Enterado»), abierto. */
const avisoPrioritario = (page: Page) =>
  page.locator("dialog[open]:not([data-cerrando]) [data-aviso-prioritario]");
const deshacer = (page: Page) =>
  page.locator("[data-barra-sigue]").getByRole("button", { name: "Deshacer" });

/** Egresa a quien ya está listo para el alta y deja la barra con «Deshacer» a la vista. */
async function egresar(page: Page, estanciaId: string) {
  await page.goto(`/censo/${estanciaId}/egreso`);
  await expect(pregunta(page)).toHaveText("¿Cómo se va?");
  await opcion(page, /^Por sus medios/).click();
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  await expect(deshacer(page)).toBeVisible();
}

test("el aviso de prioritarios no tapa «Deshacer» del egreso: espera a la barra y luego sale", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const alta = await pacienteEn(s, {
    nombre: `Paciente Prueba Se Va ${s.sufijo}`,
    cama: "305",
    estado: "listo_para_alta",
  });
  const otro = await conPendiente(s, "Paciente Prueba Se Queda", "Llamar a trabajo social");
  await entrarComoResidente(page, s);
  // Prioritario de otro paciente, sin «Enterado».
  marcarPrioritario(otro.estanciaId, otro.pendienteId);
  await egresar(page, alta.estanciaId);

  // Sin el arreglo salía entre 0.8 y 1.7 s después.
  await page.waitForTimeout(4_000);
  await expect(avisoPrioritario(page)).toHaveCount(0);
  await deshacer(page).click();
  await expect
    .poll(() =>
      psql(`select egreso_en is null from public.estancias where id = '${uuid(alta.estanciaId)}'`),
    )
    .toBe("t");
  // Usada la barra, el aviso sale: no se pierde.
  await expect(avisoPrioritario(page)).toBeVisible({ timeout: 5_000 });
});

test("si el jefe marca el prioritario con «Deshacer» a la vista, el aviso espera a que la barra se vaya sola", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const alta = await pacienteEn(s, {
    nombre: `Paciente Prueba Se Va ${s.sufijo}`,
    cama: "306",
    estado: "listo_para_alta",
  });
  const otro = await conPendiente(s, "Paciente Prueba Se Queda", "Llamar a trabajo social");
  await entrarComoResidente(page, s);
  await egresar(page, alta.estanciaId);

  marcarPrioritario(otro.estanciaId, otro.pendienteId);
  // El sondeo pregunta al volver a la pestaña: así no se esperan sus 25 s.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  // Mientras la barra esté, el aviso no; al irse sola, sale.
  while (await deshacer(page).isVisible()) {
    expect(await avisoPrioritario(page).count()).toBe(0);
    await page.waitForTimeout(200);
  }
  await expect(avisoPrioritario(page)).toBeVisible({ timeout: 10_000 });
});
