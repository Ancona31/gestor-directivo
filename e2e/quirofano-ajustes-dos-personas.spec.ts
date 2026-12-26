import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { cerrarTarjeta, entrarDosPersonas, tarjetaDeChoque, TAMANOS } from "./apoyo/dos-personas";
import { uuid, type Escenario } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Dos personas y los mismos ajustes de Quirófano (1463–1465), en computadora y a 390 px, con el interruptor encendido
 * solo en el hospital de la prueba: horario y reglas, sala (nombre, días, servicios, cierres), servicios del hospital,
 * vigencias y festivos. Lo distinto se queda de los dos; en lo mismo se dice qué hay y se elige; «Deshacer» regresa solo
 * lo propio. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });

const RUTA = "/configuracion/quirofano";
/** Con MS_CAPTURAS=<carpeta>. Estas pantallas tienen animaciones que no terminan: se espera un momento fijo. */
async function capturar(page: Page, nombre: string) {
  if (!process.env.MS_CAPTURAS) return;
  mkdirSync(process.env.MS_CAPTURAS, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${process.env.MS_CAPTURAS}/${nombre}.png` });
}
const aviso = (page: Page) => page.getByRole("status").filter({ hasText: /\S/ }).last();
const renglon = (page: Page, cual: "ahora" | "tuyo") =>
  tarjetaDeChoque(page).locator(`[data-choque-renglon=${cual}]`);
const sala = (page: Page) => page.locator('article[data-sala="Sala 3"]');
const sh = (e: Escenario, a: string) =>
  uuid(
    psql(`select id from public.servicios_hospital where unidad_id = '${e.unidadId}'
           and upper(abreviatura) = upper('${a}') and quitado_en is null`),
  );
/** El «Deshacer» de ese aviso, no el de uno anterior que siga a la vista. */
async function deshacer(page: Page, texto: string) {
  await expect(aviso(page)).toContainText(texto);
  await aviso(page).getByRole("button", { name: "Deshacer" }).click();
}
/** Sin avisos en vivo, la pantalla sigue como se abrió. */
const sinEnVivo = (page: Page) => page.routeWebSocket(/\/realtime\//, () => undefined);

async function abrirSalas(page: Page) {
  await page.goto(`${RUTA}/salas`);
  await expect(page.getByRole("heading", { name: "Horario del hospital" })).toBeVisible({
    timeout: 30_000,
  });
  const abrir = sala(page).locator("[data-abrir-sala]");
  await esperarHidratacion(sala(page).locator("button").first());
  if (await abrir.isVisible()) await abrir.click();
  return page;
}

for (const [nombre, viewport] of TAMANOS) {
  test(`${nombre}: un horario a medias, el mismo dato, reglas y nombre de la sala`, async ({
    browser,
  }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const [ana, beto] = await Promise.all(paginas.map(abrirSalas));
    const horario = (page: Page) => page.locator("[data-horario-hospital]");
    const hora = (page: Page, turno: string, cual: string) =>
      // En el teléfono solo se ve un turno a la vez; los demás conservan su valor.
      horario(page).locator(`select[aria-label="${turno}: ${cual}"]`);
    const poner = async (page: Page, turno: string, cual: string, v: string) => {
      const caja = hora(page, turno, cual);
      const fila = horario(page).locator(
        `[data-jornada="entre_semana"][data-turno="${turno.toLowerCase()}"] .cm-abrir`,
      );
      if (!(await caja.isVisible())) await fila.click();
      await caja.selectOption(v);
    };
    const guardar = (page: Page) => page.getByRole("button", { name: "Guardar horario" }).click();
    const vale = (que: string) =>
      psql(`select app.mesa_horario_vigente('${e.unidadId}', null) ->> 'entre_semana:${que}'`);

    // Beto está escribiendo cuando Ana guarda: su pantalla se pone al día y lo escrito se queda.
    await poner(beto, "Vespertino", "primera cirugía", "15:30");
    await poner(beto, "Matutino", "primera cirugía", "09:00");
    await beto.locator("h1, h2").first().click();
    await poner(ana, "Matutino", "primera cirugía", "08:30");
    await poner(ana, "Matutino", "fin aprovechable", "13:00");
    await guardar(ana);
    await expect.poll(() => vale("matutino:primera")).toBe("08:30");
    await expect(hora(beto, "Matutino", "fin aprovechable")).toHaveValue("13:00", {
      timeout: 45_000,
    });
    await expect(hora(beto, "Matutino", "primera cirugía")).toHaveValue("09:00");
    await expect(hora(beto, "Vespertino", "primera cirugía")).toHaveValue("15:30");
    // Al guardar, la misma hora choca; dejar la de Ana no tira lo demás.
    await guardar(beto);
    const t = tarjetaDeChoque(beto);
    await expect(t.getByRole("heading", { name: "Esa hora ya cambió" })).toBeVisible();
    await expect(t).toContainText("Horario del hospital · Matutino · primera cirugía");
    await expect(renglon(beto, "ahora")).toContainText("08:30");
    await expect(renglon(beto, "tuyo")).toContainText("09:00");
    await expect(renglon(beto, "tuyo")).toContainText("Al abrir decía 08:00");
    await capturar(beto, `choque-horario-${nombre}`);
    // La X deja las dos horas escritas; al guardar vuelve a preguntar.
    await cerrarTarjeta(beto);
    await expect(hora(beto, "Matutino", "primera cirugía")).toHaveValue("09:00");
    await expect(hora(beto, "Vespertino", "primera cirugía")).toHaveValue("15:30");
    await guardar(beto);
    await t.getByRole("button", { name: "Dejar 08:30" }).click();
    await expect(hora(beto, "Matutino", "primera cirugía")).toHaveValue("08:30");
    await expect(hora(beto, "Vespertino", "primera cirugía")).toHaveValue("15:30");
    expect(vale("vespertino:primera")).toBe("15:00");
    await guardar(beto);
    await expect.poll(() => vale("vespertino:primera")).toBe("15:30");
    expect([vale("matutino:primera"), vale("matutino:fin")]).toEqual(["08:30", "13:00"]);

    // Reglas y nombre, con la pantalla de Beto como se abrió.
    await sinEnVivo(beto);
    await abrirSalas(beto);
    const subir = (page: Page, regla: string) =>
      page
        .locator("[data-reglas]")
        .getByRole("button", { name: `Aumentar ${regla}` })
        .click();
    const reglas = () =>
      psql(`select espacios_por_turno || '|' || tiempo_sala_min from public.quirofano_unidad
             where unidad_id = '${e.unidadId}'`);
    await subir(ana, "Espacios por turno");
    await expect.poll(reglas).toBe("3|120");
    await subir(beto, "Tiempo de sala si la cirugía no lo trae");
    await expect.poll(reglas).toBe("3|135");
    await subir(ana, "Espacios por turno");
    await expect.poll(reglas).toBe("4|135");

    const renombrar = async (page: Page, n: string) => {
      const lapiz = page.getByRole("button", { name: "Cambiar el nombre de la Sala 3" });
      if (await lapiz.isVisible()) await lapiz.click();
      else await sala(page).locator("[data-renombrar-sala]").click();
      const hoja = page.getByRole("dialog", { name: "Nombre de la sala" });
      await hoja.getByLabel("Nombre de la sala").fill(n);
      await hoja.getByRole("button", { name: "Guardar" }).click();
      return hoja;
    };
    const seLlama = () => psql(`select nombre from public.salas where id = '${e.sala3}'`);
    await renombrar(ana, "Sala de Ana");
    await expect.poll(seLlama).toBe("Sala de Ana");
    const hoja = await renombrar(beto, "Sala de Beto");
    const n = tarjetaDeChoque(beto);
    await expect(n.getByRole("heading", { name: "El nombre ya cambió" })).toBeVisible();
    await expect(renglon(beto, "ahora")).toContainText("Sala de Ana");
    await cerrarTarjeta(beto);
    await expect(hoja.getByLabel("Nombre de la sala")).toHaveValue("Sala de Beto");
    expect(seLlama()).toBe("Sala de Ana");
    await hoja.getByRole("button", { name: "Guardar" }).click();
    await n.getByRole("button", { name: "Poner el mío" }).click();
    await expect.poll(seLlama).toBe("Sala de Beto");
    // «Deshacer» regresa al nombre que reemplazó, no al que veía al abrir.
    await deshacer(beto, "ahora se llama Sala de Beto");
    await expect.poll(seLlama).toBe("Sala de Ana");
    await cerrar();
  });

  test(`${nombre}: días, servicios y cierres de la sala, y su «Deshacer»`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    psql(`update public.salas set opera_fin_de_semana = true, admite = 'lista' where id = '${e.sala3}';
          insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
          select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', x
            from unnest(array['${sh(e, "CG")}', '${sh(e, "URO")}', '${sh(e, "GYO")}', '${e.sh}']::uuid[]) x`);
    for (const p of paginas) await sinEnVivo(p);
    const [ana, beto] = await Promise.all(paginas.map(abrirSalas));
    const turno = (page: Page, dia: number, t: string) =>
      sala(page).locator(`[data-dia="${dia}"][data-turno="${t}"]`);
    const abre = (dia: number, t: string) =>
      psql(`select coalesce((select app.mesa_casilla_abierta(s, ${dia}, '${t}', x.asignacion) from public.salas s
              left join public.sala_semana_tipo x on x.sala_id = s.id and x.dia_semana = ${dia} and x.turno = '${t}'
             where s.id = '${e.sala3}'), false)`);
    // Los días de la sala se abren antes, en la base, para tener qué cerrar.
    psql(`insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
          select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', d, t, 'colegiada'
            from generate_series(1, 7) d cross join unnest('{matutino,vespertino}'::public.turno_quirurgico[]) t
          on conflict (unidad_id, sala_id, dia_semana, turno) do update set asignacion = 'colegiada'`);
    await Promise.all([ana, beto].map(abrirSalas));

    // Beto cierra otro turno: ya no se le rechaza. El mismo que Ana ya cerró: no hay qué deshacer.
    await turno(beto, 6, "vespertino").click();
    await expect.poll(() => abre(6, "vespertino")).toBe("f");
    await expect(aviso(beto)).toContainText("se cerró el sábado");
    await turno(ana, 6, "matutino").click();
    await expect.poll(() => abre(6, "matutino")).toBe("f");
    expect(abre(6, "vespertino")).toBe("f");
    // Ana deshace: vuelve solo el suyo.
    await deshacer(ana, "se cerró el sábado");
    await expect.poll(() => abre(6, "matutino")).toBe("t");
    expect(abre(6, "vespertino")).toBe("f");
    await turno(ana, 7, "matutino").click();
    await expect.poll(() => abre(7, "matutino")).toBe("f");
    await turno(beto, 7, "matutino").click();
    await expect(aviso(beto)).toContainText("se cerró el domingo");
    await expect(aviso(beto).getByRole("button", { name: "Deshacer" })).toHaveCount(0);

    // Servicios: cada quien quita uno; Ana deshace y el que quitó Beto sigue fuera.
    const usan = () =>
      psql(`select case when s.admite = 'todos' then 'todos' else (select string_agg(upper(h.abreviatura), ' ' order by upper(h.abreviatura))
              from public.sala_servicios_permitidos p join public.servicios_hospital h on h.id = p.servicio_hospital_id
             where p.sala_id = s.id and p.anulado_en is null) end from public.salas s where s.id = '${e.sala3}'`);
    const chip = (page: Page, siglas: string) =>
      sala(page).getByRole("button", { name: new RegExp(`^${siglas} \\(`, "i") });
    const todos = usan().split(" ");
    const sin = (...x: string[]) => todos.filter((s) => !x.includes(s)).join(" ");
    await chip(beto, "GyO").click();
    await expect.poll(usan).toBe(sin("GYO"));
    await chip(ana, "CG").click();
    await expect.poll(usan).toBe(sin("GYO", "CG"));
    await deshacer(ana, "ya no usa la Sala 3");
    await expect.poll(usan).toBe(sin("GYO"));
    // «Todos» es un solo dato: Beto lo pone y Ana, que veía la lista, quita uno.
    await sala(beto).getByRole("button", { name: "Todos", exact: true }).click();
    await expect.poll(usan).toBe("todos");
    await chip(ana, "URO").click();
    const t = tarjetaDeChoque(ana);
    await expect(
      t.getByRole("heading", { name: /servicios de la sala ya cambiaron/ }),
    ).toBeVisible();
    await expect(renglon(ana, "ahora")).toContainText("Todos");
    await capturar(ana, `choque-servicios-sala-${nombre}`);
    await t.getByRole("button", { name: "Dejar lo de ahora" }).click();
    await expect(sala(ana).getByRole("button", { name: "Todos", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Cerrar la misma fecha: se dice con qué motivo quedó.
    const cerrarDia = async (page: Page, motivo: string) => {
      await sala(page).getByRole("button", { name: "Cerrar un día" }).click();
      const hoja = page.getByRole("dialog", { name: "Cerrar por fecha" });
      await hoja.getByLabel("Fecha").fill(e.dia(20));
      await hoja.getByLabel("Motivo").fill(motivo);
      await hoja.getByRole("button", { name: "Cerrar ese día" }).click();
      return hoja;
    };
    const motivos = () =>
      psql(`select coalesce(string_agg(motivo, ','), '') from public.sala_excepciones where sala_id = '${e.sala3}'
             and fecha = '${e.dia(20)}' and anulada_en is null`);
    await cerrarDia(ana, "Fumigación");
    await expect.poll(motivos).toBe("Fumigación");
    const hoja = await cerrarDia(beto, "Falla del aire");
    const c = tarjetaDeChoque(beto);
    await expect(c.getByRole("heading", { name: "Esa fecha ya estaba cerrada" })).toBeVisible();
    await expect(renglon(beto, "ahora")).toContainText("Fumigación");
    await expect(renglon(beto, "tuyo")).toContainText("Falla del aire");
    // La X conserva lo escrito; al dejar, la hoja se cierra y se ve el de Ana.
    await cerrarTarjeta(beto);
    await expect(hoja.getByLabel("Fecha")).toHaveValue(e.dia(20));
    await expect(hoja.getByLabel("Motivo")).toHaveValue("Falla del aire");
    await hoja.getByRole("button", { name: "Cerrar ese día" }).click();
    await c.getByRole("button", { name: "Dejar el de ahora" }).click();
    await expect(hoja).toBeHidden();
    const cierre = (page: Page) => sala(page).locator(`[data-cierre="${e.dia(20)}"]`);
    await expect(cierre(beto)).toContainText("Fumigación");
    // Ana lo quita y, antes de que deshaga, Beto la cierra otra vez con otro motivo: no se lo pisa.
    await cierre(ana)
      .getByRole("button", { name: /^Quitar el cierre/ })
      .click();
    await expect.poll(motivos).toBe("");
    psql(`insert into public.sala_excepciones (unidad_id, servicio_id, sala_id, fecha, asignacion, motivo)
          values ('${e.unidadId}', '${e.servicioId}', '${e.sala3}', '${e.dia(20)}', 'cerrada', 'Junta')`);
    await deshacer(ana, "abre el");
    const d = ana.getByRole("dialog", { name: "Ya no se puede deshacer" });
    await expect(d).toContainText("Junta");
    await capturar(ana, `no-se-deshace-${nombre}`);
    await d.getByRole("button", { name: "Entendido" }).click();
    expect(motivos()).toBe("Junta");
    await cerrar();
  });

  test(`${nombre}: servicios del hospital, vigencias y festivos`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    for (const p of paginas) await sinEnVivo(p);
    const [ana, beto] = paginas;
    const cg = sh(e, "CG");
    const uro = sh(e, "URO");
    const servicio = (id: string, que: string) =>
      psql(`select ${que} from public.servicios_hospital where id = '${id}'`);

    // Servicios: Ana cambia el nombre y agrega uno; Beto, con la lista de antes, quita otro.
    const editar = async (page: Page, siglas: string) => {
      // En el teléfono el editor es una hoja: si ya está abierta, se sigue en ella.
      if (!(await page.getByRole("dialog").getByLabel("Abreviatura").isVisible()))
        await page
          .getByRole("region", { name: "Especialidades que operan" })
          .getByRole("button", { name: new RegExp(`^${siglas}\\b`) })
          .click();
      return page.locator("aside.cq-sv-editor, [role=dialog], dialog").filter({
        has: page.getByRole("heading", { name: "Lo que tiene" }).or(page.getByText("Lo que tiene")),
      });
    };
    for (const p of paginas) {
      await p.goto(`${RUTA}/servicios`);
      const boton = p.getByRole("button", { name: /^CG\b/ }).first();
      await expect(boton).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(boton);
    }
    const ponerNombre = async (page: Page, n: string) => {
      const campo = (await editar(page, "CG")).last().getByLabel("Nombre");
      await campo.fill(n);
      await campo.press("Enter");
      return campo;
    };
    await ponerNombre(ana, "Cirugía de Ana");
    await expect.poll(() => servicio(cg, "nombre")).toBe("Cirugía de Ana");
    // Unas siglas que no se pueden guardar, a medias: siguen ahí después de la X y de «Dejar…».
    const siglas = (await editar(beto, "CG")).last().getByLabel("Abreviatura");
    await siglas.fill("Z");
    await siglas.press("Enter");
    await expect(beto.getByText("La abreviatura lleva de 2 a 4 letras.")).toBeVisible();
    await ponerNombre(beto, "Cirugía de Beto");
    const t = tarjetaDeChoque(beto);
    await expect(t.getByRole("heading", { name: "El nombre ya cambió" })).toBeVisible();
    await expect(renglon(beto, "ahora")).toContainText("Cirugía de Ana");
    await capturar(beto, `choque-servicio-${nombre}`);
    const elNombre = beto.getByLabel("Nombre", { exact: true }).last();
    await cerrarTarjeta(beto);
    await expect(
      beto.getByRole("heading", { name: "Cirugía de Ana", exact: true }).last(),
    ).toBeVisible();
    await expect(elNombre).toHaveValue("Cirugía de Beto");
    await expect(siglas).toHaveValue("Z");
    await elNombre.press("Enter");
    await t.getByRole("button", { name: "Dejar el de ahora" }).click();
    await expect(elNombre).toHaveValue("Cirugía de Ana");
    await expect(siglas).toHaveValue("Z");
    expect(servicio(cg, "nombre")).toBe("Cirugía de Ana");
    // Los dos quitan Urología: a Beto no se le ofrece deshacer lo de Ana.
    await ana.reload();
    await beto.reload();
    for (const p of paginas) {
      const editor = await editar(p, "URO");
      const quitar = editor.last().getByRole("button", { name: /^Quitar / });
      await esperarHidratacion(quitar);
    }
    const quitar = (page: Page) =>
      page
        .getByRole("button", { name: /^Quitar / })
        .last()
        .click();
    await quitar(ana);
    await expect.poll(() => servicio(uro, "quitado_en is null")).toBe("f");
    await quitar(beto);
    await expect(aviso(beto)).toContainText("Se quitó");
    await expect(aviso(beto).getByRole("button", { name: "Deshacer" })).toHaveCount(0);
    expect(servicio(uro, "quitado_en is null")).toBe("f");

    // Vigencias: cada una por su lado; la misma, choca.
    for (const p of paginas) {
      await p.goto(`${RUTA}/vigencias`);
      const mas = p.getByRole("button", { name: /^Aumentar/ }).first();
      await expect(mas).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(mas);
    }
    const subir = (page: Page, cual: string) =>
      page.getByRole("button", { name: `Aumentar ${cual}` }).click();
    const vigencias = () =>
      psql(`select vpo || '|' || laboratorios from app.config_externa('${e.servicioId}')`);
    await subir(ana, "Valoración preoperatoria");
    await expect.poll(vigencias).toBe("7|3");
    await subir(beto, "Laboratorios");
    await expect.poll(vigencias).toBe("7|4");
    await subir(ana, "Valoración preoperatoria");
    await expect.poll(vigencias).toBe("8|4");
    await expect(beto.locator("[data-vigencias]")).toContainText("7 meses");
    await subir(beto, "Valoración preoperatoria");
    // Beto quería 8, que es lo que ya hay: queda igual y no se le pregunta. Ahora sí, otra.
    await subir(ana, "Valoración preoperatoria");
    await subir(ana, "Valoración preoperatoria");
    await expect.poll(vigencias).toBe("10|4");
    await subir(beto, "Valoración preoperatoria");
    const v = tarjetaDeChoque(beto);
    await expect(v.getByRole("heading", { name: "Esa vigencia ya cambió" })).toBeVisible();
    await v.getByRole("button", { name: "Dejar 10 meses" }).click();
    await expect(beto.locator("[data-vigencias]")).toContainText("10 meses");
    expect(vigencias()).toBe("10|4");

    // Festivos: el mismo día.
    const dia = "2027-01-06";
    for (const p of paginas) {
      await p.goto(`${RUTA}/festivos?anio=2027`);
      const agregar = p.getByRole("button", { name: "Agregar festivo" });
      await expect(agregar).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(agregar);
      await p.getByLabel("Fecha del festivo").fill(dia);
    }
    const agregar = async (page: Page, n: string) => {
      await page.getByLabel("Nombre del festivo").fill(n);
      await page.getByRole("button", { name: "Agregar festivo" }).click();
    };
    const festivo = () =>
      psql(`select coalesce(max(nombre), '') from public.festivos where unidad_id = '${e.unidadId}'
             and fecha = '${dia}' and anulado_en is null`);
    await agregar(ana, "Fumigación");
    await expect.poll(festivo).toBe("Fumigación");
    await agregar(beto, "Aniversario");
    const f = tarjetaDeChoque(beto);
    await expect(f.getByRole("heading", { name: "Ese día ya cambió" })).toBeVisible();
    await expect(renglon(beto, "ahora")).toContainText("Festivo: Fumigación");
    await capturar(beto, `choque-festivo-${nombre}`);
    await cerrarTarjeta(beto);
    await expect(beto.getByLabel("Nombre del festivo")).toHaveValue("Aniversario");
    await beto.getByRole("button", { name: "Agregar festivo" }).click();
    await f.getByRole("button", { name: "Poner lo mío" }).click();
    await expect.poll(festivo).toBe("Aniversario");
    await cerrar();
  });
}
