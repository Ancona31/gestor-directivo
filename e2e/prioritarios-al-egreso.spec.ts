import { expect, test, type Page } from "@playwright/test";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { pacienteEn } from "./apoyo/salidas";

/**
 * Regresión del 5 dic (staging): el prioritario del jefe de un paciente ya egresado se quedaba en
 * la banda «Prioritarios del jefe» para siempre y «No se pudo» respondía «El paciente ya egresó
 * del censo». Decisión de Ángel esa noche: «no debería poderse sacar del censo si tiene un
 * pendiente prioritario»; «que bloquee alta y cambio de servicio, defunción no» (0593). Y ningún
 * egreso deja pendientes sin decidir. Datos ficticios; nada depende de la hora.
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
async function conPendiente(s: ServicioCenso, nombre: string, texto: string) {
  const p = await pacienteEn(s, { nombre: `${nombre} ${s.sufijo}`, cama: "301" });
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

  // La base: alta, traslado, alta voluntaria y cambio de servicio, rechazados (aunque digan «ya no
  // aplican»); nada se cierra.
  for (const args of [
    { p_tipo: "alta", p_medio: "propios_medios" },
    { p_tipo: "traslado", p_medio: "propios_medios", p_destino: "UMAE de prueba" },
    { p_tipo: "alta_voluntaria", p_medio: "propios_medios" },
  ]) {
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

  // La pantalla: lo dice antes de entrar al embudo (también «Alta voluntaria» y «Pasa a su cargo»).
  await entrarComoResidente(page, s);
  for (const q of ["", "?tipo=alta_voluntaria", "?tipo=cambio_servicio"]) {
    await page.goto(`/censo/${c.estanciaId}/egreso${q}`);
    const aviso = page.locator("[data-bloqueo=prioritario]");
    await expect(aviso).toContainText("No puede salir del censo");
    await expect(aviso).toContainText("«Llamar a trabajo social»");
    await expect(aviso).toContainText("que el jefe le quite la prioridad");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }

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
  await opcion(page, /^Ya no aplica/).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Egresar · Alta/ })
    .click();
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  expect(estado(otroId)).toBe("cancelado · Al egreso: ya no aplica");
});
