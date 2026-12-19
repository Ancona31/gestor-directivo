import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  clienteAnonimo,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * «Mi servicio» (tablero por horas del jefe): soltar una cirugía encima de otra de su sala ofrece
 * «Recorrer las siguientes» (el mismo control de siempre). Venía en la prueba del tablero colegiado
 * por horas, que se retiró con la mesa de la colegiada; «Mi servicio» sigue igual. Datos
 * ficticios; todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
const fecha = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`fecha inválida: ${v}`);
  return v;
};
const nssFicticio = () => `98${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

async function clienteJefe(j: Jefatura) {
  const cliente = clienteAnonimo();
  const { error } = await cliente.auth.signInWithPassword({
    email: j.correo,
    password: j.contrasena,
  });
  if (error) throw new Error(`entrar como jefe: ${error.message}`);
  return cliente;
}

/** El jefe (Ortopedia) estrena el quirófano con su Sala 1 fija. */
async function sembrar() {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  const jefe = await clienteJefe(j);
  const { data, error } = await jefe.schema("app").rpc("fn_guardar_sala", {
    p_sala: null as unknown as string,
    p_datos: {
      nombre: "Sala 1",
      turnos: ["matutino", "vespertino"],
      fija: psql(`select id from public.servicios_hospital
                   where unidad_id = '${unidadId}' and servicio_argus_id = '${servicioId}'`),
    },
    p_version: null as unknown as number,
  });
  expect(error).toBeNull();
  const hoy = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}')`));
  const lunes = fecha(psql(`select app.lunes_de('${hoy}'::date) + 7`));
  return { j, unidadId, lunes, salas: [uuid(String(data))] };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.context().clearCookies();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

const tablero = (page: Page) => page.locator("[data-tablero]");

test.describe("«Mi servicio»: el mismo control para el jefe", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("soltar encima de otra en su sala: «Recorrer las siguientes»", async ({ page }) => {
    const e = await sembrar();
    const jefe = await clienteJefe(e.j);
    const servicioId = uuid(e.j.servicioId);
    // Dos cirugías de consulta externa en cola, programadas en su Sala 1 (fija) el lunes.
    const programar = async (minuto: number, paciente: string) => {
      const pa = uuid(
        psql(`insert into public.pacientes (unidad_id, servicio_id, nombre_completo, nss, agregado)
              values ('${e.unidadId}', '${servicioId}', '${paciente}', '${nssFicticio()}', '1M1980OR') returning id`),
      );
      const c = uuid(
        psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado, diagnostico_texto,
                                           procedimiento_planeado_texto, requiere_material)
              values ('${e.unidadId}', '${servicioId}', '${pa}', 'externa', 'en_cola', 'Fractura', 'RAFI', false)
              returning id`),
      );
      const { data: inicio } = await jefe
        .schema("app")
        .rpc("instante_quirofano", { p_fecha: e.lunes, p_minuto: minuto });
      const { data, error } = await jefe.schema("app").rpc("fn_programar", {
        p_cirugia: c,
        p_estancia: null as unknown as string,
        p_sala: e.salas[0],
        p_inicio: String(inicio),
        p_duracion_min: 90,
        p_clave: randomUUID(),
      });
      expect(error).toBeNull();
      return uuid(String((data as { programacion_id: string }).programacion_id));
    };
    const a = await programar(480, "Paciente Prueba Primera");
    const b = await programar(720, "Paciente Prueba Segunda");
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano?vista=dia&fecha=${e.lunes}`);
    await expect(tablero(page)).toBeVisible();
    // La de las 12:00 encima de la de las 08:00: toma su lugar y la otra se recorre.
    const desde = page.locator(`[data-cirugia="${b}"]`);
    const hasta = page.locator(`[data-cirugia="${a}"]`);
    await desde.scrollIntoViewIfNeeded();
    const p0 = (await desde.boundingBox())!;
    await page.mouse.move(p0.x + p0.width / 2, p0.y + 20);
    await page.mouse.down();
    await page.mouse.move(p0.x + p0.width / 2 + 14, p0.y + 30, { steps: 4 });
    await expect(page.locator(".qx-copia")).toBeVisible();
    await hasta.scrollIntoViewIfNeeded();
    const p1 = (await hasta.boundingBox())!;
    await page.mouse.move(p1.x + p1.width / 2, p1.y + p1.height / 2, { steps: 14 });
    await page.mouse.up();
    await page.getByRole("button", { name: "Recorrer las siguientes" }).click();
    await expect
      .poll(() =>
        psql(`select string_agg(to_char(inicio at time zone app.zona_horaria_unidad(unidad_id), 'HH24:MI'), ' ' order by id = '${b}' desc)
                from public.programaciones_quirofano where id in ('${a}', '${b}')`),
      )
      .toBe("08:00 09:30");
  });
});
