import { releeLaPagina, rutaAparte, seguirPeticiones } from "./apoyo/red";
import { expect, test, type Page } from "@playwright/test";
import { oirAvisos } from "./apoyo/avisos-del-canal";
import {
  abrirSemana,
  chip,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { pacienteEn } from "./apoyo/salidas";
import { haySupabase, idDe, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * «Mi servicio» se abre en una semana y se pasa a otra sin volver a cargar la página: lo que cambia en
 * Piso de alguien que SOLO está en la semana a la vista (un operado: ya no puede salir en otra) se
 * pinta; y si solo está en una semana adelantada, esa se tira de la memoria. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/**
 * Un internado operado el lunes de la semana anterior a la que se abre. Con sus códigos: si faltaran,
 * saldría además en los pendientes de la barra, en cualquier semana.
 */
async function operado(e: Escenario) {
  const medicos = await Promise.all(
    e.j.medicos.map(async (nombre) => ({ id: await idDe(e.servicioId, nombre), nombre })),
  );
  const { estanciaId } = await pacienteEn(
    {
      servicioId: e.servicioId,
      unidadId: e.unidadId,
      residente: e.j.residente,
      medicos,
      sufijo: Math.random().toString(16).slice(2, 8),
    },
    { nombre: "Wilberth Operado Tun", cama: "341", protocolo: false, ingresoHaceHoras: 300 },
  );
  const cx = uuid(
    psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen,
            procedimiento_planeado_cie9, procedimiento_planeado_texto, diagnostico_cie10,
            diagnostico_texto)
          select unidad_id, servicio_id, paciente_id, id, 'piso', '81.54', 'Rodilla der.', 'S82.6',
              'Fractura de tobillo, Weber B'
            from public.estancias where id = '${uuid(estanciaId)}' returning id`),
  );
  const min = (n: number) =>
    `(('${e.lunes}'::date - 7)::timestamp + interval '${n} minutes') at time zone app.zona_horaria_unidad('${e.unidadId}')`;
  const prog = uuid(
    psql(`insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id,
            fecha, turno, inicio, fin, cirugia_id, estado, espacio, origen, colocada_en, colocada_por)
          values ('${e.unidadId}', '${e.servicioId}', '${e.sh}', '${e.sala1}', '${e.lunes}'::date - 7,
            'vespertino', ${min(900)}, ${min(990)}, '${cx}', 'programada', 1, 'mi_servicio',
            now() - interval '9 days', '${e.jefePersonal}') returning id`),
  );
  psql(
    `update public.cirugias set estado = 'realizada', programacion_actual_id = '${prog}' where id = '${cx}'`,
  );
  return { estanciaId, prog };
}

async function preparar(page: Page, tamano: { width: number; height: number }) {
  const e = await sembrarMiServicio();
  const o = await operado(e);
  const jefe = await clienteJefe(e.j);
  const avisos = oirAvisos(page);
  await page.setViewportSize(tamano);
  await entrarJefe(page, e.j);
  /** Otra sesión lo cambia de cama, y el aviso llega a esta pantalla. */
  const cambiarCama = async (cama: string) => {
    avisos.length = 0;
    const { error } = await jefe
      .schema("app")
      .rpc("fn_cambiar_cama", { p_estancia: o.estanciaId, p_cama: cama } as never);
    expect(error).toBeNull();
    await expect(() =>
      expect(avisos).toContainEqual(expect.objectContaining({ estancia: o.estanciaId })),
    ).toPass({ timeout: 10_000 });
  };
  return { e, ...o, cambiarCama };
}

const SEMANA_ANTERIOR = { name: "Semana anterior", exact: true } as const;

for (const p of [
  { nombre: "computadora", tamano: { width: 1440, height: 900 } },
  { nombre: "teléfono", tamano: { width: 390, height: 844 } },
])
  test(`${p.nombre}: lo de Piso de quien solo está en la semana a la que se pasó se pinta`, async ({
    page,
  }) => {
    const { e, prog, cambiarCama } = await preparar(page, p.tamano);
    if (p.nombre === "computadora") await abrirSemana(page, e);
    else {
      await page.goto(`/quirofano?vista=dia&fecha=${e.dia(0)}`);
      await expect(chip(page, e.prog.ana)).toBeVisible({ timeout: 30_000 });
    }
    // Pasado el rato en que la entrada se compara sola.
    await page.waitForTimeout(3_000);
    await page.getByRole("button", SEMANA_ANTERIOR).click();
    await expect(chip(page, prog)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-ms-de-memoria]")).toHaveCount(0);
    await page.waitForTimeout(3_000);
    await cambiarCama("343");
    await page.waitForTimeout(4_000);
    await expect(chip(page, prog)).toBeVisible();
    await chip(page, prog).click();
    await expect(page.locator("dialog[open]")).toContainText(/cama 343/i);
  });

test("lo de Piso de quien solo está en una semana adelantada la tira de la memoria, sin releer la página", async ({
  page,
}) => {
  const vecinas: string[] = [];
  let paginas = 0;
  page.on("response", async (r) => {
    if (releeLaPagina(r, "/quirofano")) paginas += 1;
    if (r.url().includes("/mi-servicio/vecinas")) vecinas.push(await r.text().catch(() => ""));
  });
  const { e, cambiarCama } = await preparar(page, { width: 1440, height: 900 });
  // Lo que la tarea de cada minuto deja hecho una vez en un hospital recién sembrado: si le toca con la pantalla abierta,
  // avisa a Quirófano, que relee la página.
  psql(`select app.colegiada_al_dia('${uuid(e.unidadId)}', now())`);
  // Al quedar en vivo, Quirófano y el marco de Piso comparan una vez con la base. Si lo hacen después del cambio, releen
  // y está bien: aquí se mide lo que hace el aviso, así que se espera a que las dos hayan contestado.
  const comparadas = (
    [
      ["versionDeQuirofano", "cambiosDesde"],
      ["versionDelPiso", "cambiosDesde"],
    ] as const
  ).map((nombres) =>
    seguirPeticiones(page, (r) => nombres.some((x) => rutaAparte(x).test(r.url()))),
  );
  await abrirSemana(page, e);
  const camaEnMemoria = (cama: string) =>
    expect(() => expect(vecinas.at(-1) ?? "").toContain(`"cama":"${cama}"`)).toPass({
      timeout: 15_000,
    });
  await camaEnMemoria("341");
  for (const comparada of comparadas) await comparada();
  await page.waitForTimeout(1_000);
  paginas = 0;
  await cambiarCama("343");
  await camaEnMemoria("343");
  expect(paginas).toBe(0);
});
