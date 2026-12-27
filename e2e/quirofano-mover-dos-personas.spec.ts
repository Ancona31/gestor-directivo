import { randomUUID } from "node:crypto";
import { expect as esperar, test, type Page } from "@playwright/test";
import { cerrarTarjeta, entrarDosPersonas, sinEnVivo, tarjetaDeChoque } from "./apoyo/dos-personas";
import {
  arrastrarRaton,
  capturar,
  chip,
  clave,
  clienteJefe,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { recortes } from "./apoyo/recortes";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Dos personas y el lugar de la misma cirugía (1451 y 1452), en computadora y a 390 px, con el interruptor encendido
 * solo en el hospital de la prueba: moverla, programarla, cambiar su tiempo, acomodar el turno y deshacer, en «Mi
 * servicio» y en la mesa. A quien llega después se le dice qué quedó y elige; «Deshacer» no pisa lo de otra persona.
 * Apagado, no hay tarjeta y tampoco se pisa. Datos ficticios; todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });
/** Con la máquina cargada, un guardado tarda más de los 5 s de fábrica. */
const expect = esperar.configure({ timeout: 20_000 });

const TAMANOS = [
  ["computadora", { width: 1280, height: 800 }],
  ["teléfono", { width: 390, height: 844 }],
] as const;
const esTelefono = (page: Page) => page.viewportSize()!.width < 700;

const donde = (cx: string) =>
  psql(`select coalesce(string_agg(sala_id || '|' || fecha || '|' || turno || '|' || espacio, ','), '')
          from public.programaciones_quirofano where cirugia_id = '${uuid(cx)}' and liberada_en is null`);
const tiempo = (prog: string) =>
  Number(
    psql(`select duracion_min from public.programaciones_quirofano where id = '${uuid(prog)}'`),
  );
const renglon = (page: Page, cual: "ahora" | "tuyo") =>
  tarjetaDeChoque(page).locator(`[data-choque-renglon=${cual}]`);
const deshecho = (page: Page) =>
  page.getByRole("dialog", { name: "Ya no se puede deshacer" }).last();
const sinTarjeta = (page: Page) =>
  expect(page.locator("[data-prueba=choque-de-guardado]")).toHaveCount(0);
/** Los avisos que tapan lo de abajo se quitan solos. */
const sinAviso = (page: Page) =>
  expect(page.locator("[role='status'].vidrio")).toBeHidden({ timeout: 15_000 });

/** «Mi servicio» en el día `n` (en la computadora, su semana). */
async function abrir(page: Page, e: Escenario, n: number, id: string) {
  await page.goto(
    `/quirofano?vista=${esTelefono(page) ? "dia" : "semana"}&fecha=${esTelefono(page) ? e.dia(n) : e.lunes}`,
  );
  await expect(chip(page, id)).toBeVisible({ timeout: 30_000 });
  await esperarHidratacion(chip(page, id));
}
/** Por la ficha, como hoy: abrirla, «Mover» y tocar el lugar. */
async function mover(page: Page, id: string, k: string) {
  await sinAviso(page);
  if (!(await page.locator("[data-ms-toma='mover']").isVisible())) {
    await chip(page, id).click();
    await page.getByRole("dialog").getByRole("button", { name: "Mover", exact: true }).click();
  }
  await page.locator(`[data-ms-libre='${k}']`).click();
}
const deshacer = (page: Page) =>
  page.locator("[data-ms-deshacer]").filter({ visible: true }).click();

for (const [nombre, viewport] of TAMANOS) {
  test(`${nombre}: la mueven dos a la vez, y deshacer regresa solo lo suyo`, async ({
    browser,
  }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const [ana, beto] = paginas;
    const id = e.prog.rosa;
    const casa = clave(e.sala2, e.dia(1), "matutino", 1);
    const deAna = clave(e.sala1, e.dia(1), "vespertino", 1);
    const deBeto = clave(e.sala1, e.dia(1), "matutino", 1);
    await sinEnVivo(beto);
    await Promise.all(paginas.map((p) => abrir(p, e, 1, id)));
    expect(donde(e.cx.rosa)).toBe(casa);

    // Sin choque: los mismos toques de hoy.
    await mover(ana, id, deAna);
    await expect.poll(() => donde(e.cx.rosa)).toBe(deAna);
    await sinTarjeta(ana);

    await mover(beto, id, deBeto);
    const t = tarjetaDeChoque(beto);
    await expect(t.getByRole("heading", { name: "Ya la cambiaron de lugar" })).toBeVisible();
    await expect(renglon(beto, "ahora")).toContainText(/Sala 1 · .* · Vespertino · espacio 1/);
    await expect(renglon(beto, "ahora")).toContainText("hace un momento");
    await expect(renglon(beto, "tuyo")).toContainText(/Sala 1 · .* · Matutino · espacio 1/);
    await expect(t).toContainText(/Al abrir estaba en Sala 2/);
    expect(await recortes(beto, "[data-prueba=choque-de-guardado]")).toEqual([]);
    await capturar(beto, `mover-choque-${nombre}`);
    // La X no guarda nada.
    await cerrarTarjeta(beto);
    expect(donde(e.cx.rosa)).toBe(deAna);
    await cerrar();

    // Otra pareja en las mismas: «Poner el mío», y luego cada quien deshace.
    const otra = await entrarDosPersonas(browser, viewport, true);
    const [eva, leo] = otra.paginas;
    const x = otra.e;
    const [kEva, kLeo] = [
      clave(x.sala1, x.dia(1), "vespertino", 1),
      clave(x.sala1, x.dia(1), "matutino", 1),
    ];
    await sinEnVivo(leo);
    await Promise.all(otra.paginas.map((p) => abrir(p, x, 1, x.prog.rosa)));
    await mover(eva, x.prog.rosa, kEva);
    await expect.poll(() => donde(x.cx.rosa)).toBe(kEva);
    await mover(leo, x.prog.rosa, kLeo);
    await tarjetaDeChoque(leo).getByRole("button", { name: "Poner el mío" }).click();
    await expect.poll(() => donde(x.cx.rosa)).toBe(kLeo);
    // La de Eva ya la cambió Leo: no se pisa ni se ofrece.
    await deshacer(eva);
    await expect(deshecho(eva)).toBeVisible();
    await expect(deshecho(eva)).toContainText("Matutino");
    await expect(deshecho(eva)).toContainText("Dr. Uno");
    await expect(deshecho(eva).getByRole("button", { name: /^Poner/ })).toHaveCount(0);
    await capturar(eva, `mover-deshacer-${nombre}`);
    await deshecho(eva).getByRole("button", { name: "Entendido" }).click();
    expect(donde(x.cx.rosa)).toBe(kLeo);
    // La de Leo sigue como la dejó: regresa a donde la había puesto Eva, no a donde él la vio.
    await deshacer(leo);
    await expect.poll(() => donde(x.cx.rosa)).toBe(kEva);
    await otra.cerrar();
  });

  test(`${nombre}: programar la que otra persona ya programó, y su tiempo de sala`, async ({
    browser,
  }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const [ana, beto] = paginas;
    const id = e.prog.rosa;
    await sinEnVivo(beto);
    await Promise.all(paginas.map((p) => abrir(p, e, 1, id)));
    const programar = async (page: Page, k: string) => {
      await sinAviso(page);
      await page.locator(`[data-ms-libre='${k}']`).click();
      if (esTelefono(page)) {
        const hoja = page.getByRole("dialog", { name: "¿A quién pones?" });
        await hoja.getByRole("tab", { name: /Externa/ }).click();
        await hoja.locator(`[data-ms-cola-item='${e.cx.maria}']`).click();
      } else await page.locator(`[data-ms-elegir='${e.cx.maria}']`).click();
    };
    const deAna = clave(e.sala1, e.dia(1), "vespertino", 1);
    await programar(ana, deAna);
    await expect.poll(() => donde(e.cx.maria)).toBe(deAna);
    await programar(beto, clave(e.sala1, e.dia(1), "matutino", 1));
    const t = tarjetaDeChoque(beto);
    await expect(t.getByRole("heading", { name: "Ya tiene lugar" })).toBeVisible();
    await expect(renglon(beto, "ahora")).toContainText("Vespertino");
    await capturar(beto, `programar-choque-${nombre}`);
    await t.getByRole("button", { name: "Dejar el de ahora" }).click();
    await expect(tarjetaDeChoque(beto)).toHaveCount(0);
    expect(donde(e.cx.maria)).toBe(deAna);

    // El tiempo de sala: no choca con que la hayan movido, sí con otro tiempo.
    const mas = async (page: Page) => {
      await sinAviso(page);
      if (!(await page.getByRole("dialog").isVisible())) await chip(page, id).click();
      await page.getByRole("button", { name: "Agregar 15 minutos" }).click();
    };
    const antes = tiempo(id);
    // Dos toques: en la computadora, seguidos y sin esperar al primero (no chocan con uno mismo); en el teléfono, el
    // segundo cuenta cuando el primero ya quedó, como siempre.
    await sinAviso(ana);
    await chip(ana, id).click();
    const boton = ana.getByRole("button", { name: "Agregar 15 minutos" });
    if (esTelefono(ana)) {
      await boton.click();
      await expect.poll(() => tiempo(id)).toBe(antes + 15);
      await expect(ana.getByRole("group", { name: "Tiempo de sala" })).toContainText("2 h 15");
      await expect(ana.locator("[aria-busy='true']")).toHaveCount(0);
      await boton.click();
    } else await boton.dblclick();
    await expect.poll(() => tiempo(id)).toBe(antes + 30);
    await sinTarjeta(ana);
    await mas(beto);
    await expect(
      tarjetaDeChoque(beto).getByRole("heading", { name: "El tiempo de sala ya cambió" }),
    ).toBeVisible();
    await expect(renglon(beto, "ahora")).toContainText("2 h 30");
    await capturar(beto, `tiempo-choque-${nombre}`);
    await tarjetaDeChoque(beto).getByRole("button", { name: "Poner el mío" }).click();
    await expect.poll(() => tiempo(id)).toBe(antes + 15);
    await cerrar();
  });

  test(`${nombre}: en la mesa la mueven dos a la vez`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const [ana, beto] = paginas;
    const telefono = viewport.width < 700;
    psql(`insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
          select '${e.unidadId}', '${e.servicioId}', id, '${e.servicioId}' from public.personal
           where servicio_id = '${e.servicioId}'
             and (tipo = 'jefe' or nombre_completo = '${e.j.medicos[0].replace(/'/g, "''")}')
          on conflict do nothing;
          insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
          select '${e.unidadId}', '${e.servicioId}', j.id, '${e.lunes}'::date,
                 daterange('${e.lunes}'::date, '${e.lunes}'::date + 7),
                 now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
            from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
          on conflict (unidad_id, junta_id, dia_junta) do update
            set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en`);
    // Una sala de la colegiada con sus turnos, y la de María apartada ahí.
    const jefa = (await clienteJefe(e.j)).schema("app");
    const s4 = await jefa.rpc("fn_guardar_sala", {
      p_sala: null,
      p_datos: { nombre: "Sala 4", turnos: ["matutino", "vespertino"] },
      p_version: null,
    } as never);
    expect(s4.error).toBeNull();
    const sala4 = uuid(String(s4.data));
    const apartada = await jefa.rpc("fn_mesa_apartar", {
      p_ref_tipo: "cirugia",
      p_ref_id: e.cx.maria,
      p_sala: sala4,
      p_fecha: e.dia(1),
      p_turno: "matutino",
      p_espacio: 1,
      p_completo: false,
      p_forzar: false,
      p_clave: randomUUID(),
    } as never);
    expect(apartada.error).toBeNull();
    const id = uuid(
      String((apartada.data as unknown as { programacion_id: string }).programacion_id),
    );
    const suya = (p: Page) =>
      p.locator(`[data-programacion='${id}']`).filter({ visible: true }).first();
    const abrirMesa = async (p: Page) => {
      await p.goto(`/quirofano/colegiada?semana=${e.lunes}&vista=dia&dia=${e.dia(1)}`);
      await expect(suya(p)).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(suya(p));
    };
    const moverMesa = async (p: Page, turno: string, n: number) => {
      await sinAviso(p);
      await suya(p).click();
      await p.getByRole("dialog").getByRole("button", { name: "Mover", exact: true }).click();
      await (
        telefono
          ? p.locator(`[data-qt-celda="${sala4}|${e.dia(1)}|${turno}"] [data-tipo="mas"]`).first()
          : p.locator(
              `[data-ms-soltar="espacio|${sala4}|${e.dia(1)}|${turno}|${n}"] button[data-libre]`,
            )
      ).click();
    };
    await sinEnVivo(beto);
    await Promise.all(paginas.map(abrirMesa));
    const casa = donde(e.cx.maria);
    await moverMesa(ana, "vespertino", 1);
    const deAna = clave(sala4, e.dia(1), "vespertino", 1);
    await expect.poll(() => donde(e.cx.maria)).toBe(deAna);
    await sinTarjeta(ana);
    await moverMesa(beto, "matutino", 2);
    const t = tarjetaDeChoque(beto);
    await expect(t.getByRole("heading", { name: "Ya la cambiaron de lugar" })).toBeVisible();
    await expect(renglon(beto, "ahora")).toContainText(/Sala 4 · .* · Vespertino · espacio 1/);
    await capturar(beto, `mesa-choque-${nombre}`);
    await t.getByRole("button", { name: "Poner el mío" }).click();
    await expect.poll(() => donde(e.cx.maria)).toContain(`${sala4}|${e.dia(1)}|matutino`);
    const deBeto = donde(e.cx.maria);
    if (telefono) {
      await ana.locator("[data-deshacer]").click();
      await expect(deshecho(ana)).toContainText("Matutino");
      await capturar(ana, `mesa-deshacer-${nombre}`);
      await deshecho(ana).getByRole("button", { name: "Entendido" }).click();
      expect(donde(e.cx.maria)).toBe(deBeto);
      await beto.locator("[data-deshacer]").click();
      await expect.poll(() => donde(e.cx.maria)).toBe(deAna);
    }
    expect(casa).not.toBe("");
    await cerrar();
  });

  test(`${nombre}: apagado no hay tarjeta y lo de la otra persona sigue`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, false);
    const [ana, beto] = paginas;
    const deAna = clave(e.sala1, e.dia(1), "vespertino", 1);
    await sinEnVivo(beto);
    await Promise.all(paginas.map((p) => abrir(p, e, 1, e.prog.rosa)));
    await mover(ana, e.prog.rosa, deAna);
    await expect.poll(() => donde(e.cx.rosa)).toBe(deAna);
    await mover(beto, e.prog.rosa, clave(e.sala1, e.dia(1), "matutino", 1));
    await expect(beto.locator("[role='status'].vidrio")).toBeVisible();
    await sinTarjeta(beto);
    expect(donde(e.cx.rosa)).toBe(deAna);
    await cerrar();
  });
}

test("computadora: acomodar el turno que otra persona ya acomodó", async ({ browser }) => {
  const { e, paginas, cerrar } = await entrarDosPersonas(browser, TAMANOS[0][1], true);
  const beto = paginas[1];
  const jefa = (await clienteJefe(e.j)).schema("app");
  // Con más de tres horas libres, el turno abre un tercer espacio.
  const corta = await jefa.rpc("fn_ms_duracion", {
    p_programacion: e.prog.luis,
    p_version: null,
    p_duracion_min: 60,
  } as never);
  expect(corta.error).toBeNull();
  for (const [id, n] of [
    [e.prog.luis, 2],
    [e.prog.rosa, 3],
  ] as const) {
    const { error } = await jefa.rpc("fn_ms_mover", {
      p_programacion: id,
      p_version: null,
      p_sala: e.sala1,
      p_fecha: e.dia(2),
      p_turno: "vespertino",
      p_espacio: n,
      p_completo: false,
      p_festivo_ok: false,
    } as never);
    expect(error).toBeNull();
  }
  await sinEnVivo(beto);
  await abrir(beto, e, 2, e.prog.jose);
  // La jefa pone a Rosa primero.
  const { error } = await jefa.rpc("fn_ms_ordenar_turno", {
    p_sala: e.sala1,
    p_fecha: e.dia(2),
    p_turno: "vespertino",
    p_orden: [e.prog.rosa, e.prog.jose, e.prog.luis],
  } as never);
  expect(error).toBeNull();
  const orden = () =>
    psql(`select string_agg(id::text, ',' order by espacio) from public.programaciones_quirofano
           where sala_id = '${e.sala1}' and fecha = '${e.dia(2)}' and turno = 'vespertino' and liberada_en is null`);
  const deLaJefa = orden();
  const a = await arrastrarRaton(beto, chip(beto, e.prog.luis), () => chip(beto, e.prog.jose));
  await a.soltar();
  await expect(
    tarjetaDeChoque(beto).getByRole("heading", { name: "El turno ya cambió de orden" }),
  ).toBeVisible();
  await capturar(beto, "ordenar-choque-computadora");
  await tarjetaDeChoque(beto)
    .getByRole("button", { name: /^Dejar/ })
    .click();
  await expect(tarjetaDeChoque(beto)).toHaveCount(0);
  expect(orden()).toBe(deLaJefa);
  await cerrar();
});
