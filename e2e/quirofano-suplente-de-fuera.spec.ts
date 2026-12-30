import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  chip,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * El suplente de fuera se ofrece como cirujano solo los días que suple (1448): en la ficha de Mi servicio, en una
 * urgencia y al cerrar. Lo que ya estaba a su nombre no cambia. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Uno de fuera, supliendo en esas fechas (expresiones de SQL). */
function deFuera(e: Escenario, nombre: string, desde: string, hasta: string) {
  const id = randomUUID();
  const ausencia = randomUUID();
  psql(`begin; set local session_replication_role = replica;
    insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
      values ('${id}', '${e.unidadId}', '${e.servicioId}', 'medico_base', '${nombre}');
    insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, de_fuera)
      values ('${id}', '${e.unidadId}', '${e.servicioId}', '${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}', true);
    insert into public.ausentismos (id, unidad_id, servicio_id, personal_id, tipo, desde, hasta, suplente_id)
      values ('${ausencia}', '${e.unidadId}', '${e.servicioId}', '${e.jefePersonal}', 'comision', ${desde}, ${hasta}, '${id}');
    commit;`);
  return { id, ausencia };
}

test("se ofrece solo los días que suple, y lo suyo no cambia", async ({ page }) => {
  const e = await sembrarMiServicio();
  const lunes = deFuera(e, "Lunes Ficticio", `'${e.lunes}'`, `'${e.lunes}'`);
  const hoy = `app.hoy_de_la_unidad('${e.unidadId}')`;
  await entrarJefe(page, e.j);

  // La ficha: el lunes sí; el miércoles no.
  await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
  const abrir = async (k: string) => {
    // La semana se ve antes de que la página responda: ese clic se perdería.
    await esperarHidratacion(chip(page, e.prog[k]));
    await chip(page, e.prog[k]).click();
    const datos = page.locator("[data-ms-datos]:visible");
    await datos.locator("[data-ms-cambiar-datos]").click();
    return datos;
  };
  let datos = await abrir("jose");
  const cirujano = () => datos.getByRole("combobox", { name: "Cirujano" });
  await expect(cirujano().locator("option", { hasText: e.j.medicos[0] })).toHaveCount(1);
  await expect(cirujano().locator("option", { hasText: "Ficticio" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
  datos = await abrir("ana");
  await cirujano().selectOption({ label: "Lunes Ficticio" });
  await datos.locator("[data-ms-guardar-datos]").click();
  await expect(datos).toContainText("Lunes Ficticio", { timeout: 20_000 });
  // Deja de suplir: la cirugía sigue a su nombre, y él, en la lista de esa cirugía.
  psql(`update public.ausentismos set anulado_en = now() where id = '${lunes.ausencia}'`);
  await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
  datos = await abrir("ana");
  await expect(cirujano().locator("option:checked")).toHaveText("Lunes Ficticio");

  // La urgencia: hoy sí; si entró ayer, no, y se vuelve a preguntar.
  // Hasta aquí: en domingo o lunes se encimaría con la del lunes, que ya se anuló.
  deFuera(e, "Hoy Ficticio", hoy, `${hoy} + 1`);
  await page.goto("/quirofano/urgencia");
  await page
    .locator("label")
    .filter({ hasText: /^Nuevo$/ })
    .click();
  const quien = page.locator('[data-campo="cirujano"]');
  await expect(quien.locator("option", { hasText: "Lunes Ficticio" })).toHaveCount(0);
  await quien.selectOption({ label: "Hoy Ficticio" });
  await page.locator("[data-cambiar-entrada]").click();
  const entrada = page.locator('[data-campo="entrada"]');
  const ayer = psql(`select ${hoy} - 1`);
  await entrada.fill(`${ayer}T10:00`);
  await expect(quien).toHaveValue("");
  await expect(quien.locator("option", { hasText: "Hoy Ficticio" })).toHaveCount(0);

  // El cierre de una urgencia de hoy: «Lunes Ficticio» no se ofrece; quien la traía, sí.
  const cliente = await clienteJefe(e.j);
  const { data, error } = await cliente.schema("app").rpc("fn_solicitar_urgencia", {
    p_paciente: { nombre: "Urgente Ficticia", edad: 30, sexo: "F" },
    p_datos: {
      diagnostico_cie10: "S72.0",
      diagnostico_texto: "Fractura ficticia",
      procedimiento_cie9: "79.35",
      procedimiento_texto: "Clavo ficticio",
      motivo: "fractura_expuesta",
      cirujano_id: psql(
        `select id from public.personal where servicio_id = '${e.servicioId}' and nombre_completo = 'Hoy Ficticio'`,
      ),
    },
    p_clave: randomUUID(),
  } as never);
  expect(error).toBeNull();
  await page.goto(`/quirofano/cierre/${uuid(String(data))}`);
  const pregunta = page.locator('[data-pregunta="cirujano"]');
  await expect(pregunta).toContainText("Hoy Ficticio", { timeout: 20_000 });
  await pregunta.getByRole("button", { name: "Cambiar" }).click();
  const opciones = pregunta.getByRole("group", { name: "Quién operó" });
  await expect(opciones.getByRole("button", { name: "Hoy Ficticio" })).toBeVisible();
  await expect(opciones.getByRole("button", { name: "Lunes Ficticio" })).toHaveCount(0);
});
