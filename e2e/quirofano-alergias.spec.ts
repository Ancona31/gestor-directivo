import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { abierta, icono, marca, revisar, tocar } from "./apoyo/alergias";
import { cajaVisible } from "./apoyo/caja-visible";
import {
  abrirSemana,
  capturar,
  chip,
  clave,
  clienteJefe,
  entrarJefe,
  espacio,
  nssFicticio,
  quieto,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * La burbuja de alergias en «Mi servicio» y en «Cirugías» (maqueta aprobada por Ángel, dic-2026), a 1280
 * y 390: los cuatro estados, abrir, cerrar fuera sin abrir otra cirugía, arrastrar desde ella, en vivo
 * con Piso, nada de otros servicios, y la tarjeta mide lo mismo y nada se encima. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });
test.describe.configure({ mode: "serial" });

const PC = { width: 1280, height: 800 };
const TEL = { width: 390, height: 844 };
const TODAS = ["Penicilina", "Metamizol", "Látex", "Medio de contraste yodado"];
/** La de otro servicio del mismo hospital: no debe llegar nunca al navegador. */
const AJENA = "Yodo ficticio de otro servicio";

let e: Escenario;
/** Programaciones: tiene (ana), sin dato (luis), sin alergias y sin preguntar (internados). */
let p: { tiene: string; sinDato: string; ninguna: string; sinPreguntar: string };
let sinPreguntar = "";

async function programar(ref: string, turno: string, lugar: number, minutos: number) {
  const { data, error } = await (await clienteJefe(e.j)).schema("app").rpc("fn_ms_programar", {
    p_ref_tipo: "estancia",
    p_ref_id: ref,
    p_sala: e.sala1,
    p_fecha: e.dia(0),
    p_turno: turno,
    p_espacio: lugar,
    p_duracion_min: minutos,
    p_codigos: {
      procedimiento_cie9: "81.52",
      procedimiento_texto: "Hemiartroplastia bipolar izquierda",
      diagnostico_cie10: "S72.0",
      diagnostico_texto: "Garden IV izquierda",
    },
    p_clave: randomUUID(),
  } as never);
  if (error) throw new Error(`programar: ${error.message}`);
  return uuid(String((data as { programacion_id: string }).programacion_id));
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  e = await sembrarMiServicio();
  psql(`update public.pacientes set alergias = '{${TODAS.map((x) => `"${x}"`).join(",")}}'
         where id = (select paciente_id from public.cirugias where id = '${e.cx.ana}')`);
  const s = {
    servicioId: e.servicioId,
    unidadId: e.unidadId,
    residente: e.j.residente,
    medicos: [],
    sufijo: randomUUID().slice(0, 6),
  };
  const { estanciaId } = await pacienteEn(s, {
    nombre: "Guadalupe Concepción de los Ángeles Ficticia Hernández",
    cama: "307",
    protocolo: true,
    ingresoHaceHoras: 30,
  });
  sinPreguntar = uuid(estanciaId);
  await completarProtocolo(s, sinPreguntar);
  psql(`update public.pacientes set sin_alergias_conocidas = false
         where id = (select paciente_id from public.estancias where id = '${sinPreguntar}')`);
  p = {
    tiene: e.prog.ana,
    sinDato: e.prog.luis,
    ninguna: await programar(e.piso, "vespertino", 1, 60),
    sinPreguntar: await programar(sinPreguntar, "vespertino", 2, 60),
  };
  // Otro servicio con Argus en el mismo hospital, con una cirugía en la sala de la colegiada.
  const otro = randomUUID();
  psql(`insert into public.servicios (id, unidad_id, nombre, clave)
          values ('${otro}', '${e.unidadId}', 'Servicio vecino ficticio', 'vecino-ficticio');
        update public.servicios_hospital set servicio_argus_id = '${otro}'
         where unidad_id = '${e.unidadId}' and abreviatura = 'CG' and quitado_en is null;`);
  // La Sala 3 abre para la colegiada.
  psql(`insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
        select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', d, 'matutino', 'colegiada'
          from generate_series(1, 5) d
         where not exists (select from public.sala_semana_tipo x
                            where x.sala_id = '${e.sala3}' and x.dia_semana = d and x.turno = 'matutino')`);
  const pa = uuid(
    psql(`insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo, alergias)
          values ('${e.unidadId}', '${otro}', '${nssFicticio()}', '1M1980OR', 'Vecino Ajeno Ficticio', '{"${AJENA}"}')
          returning id`),
  );
  const cx = uuid(
    psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado, procedimiento_planeado_cie9,
                                       procedimiento_planeado_texto)
          values ('${e.unidadId}', '${otro}', '${pa}', 'externa', 'programada', '45.73', 'Hemicolectomía ajena')
          returning id`),
  );
  psql(`insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha,
          turno, inicio, fin, cirugia_id, estado, espacio, origen, colocada_en)
        select '${e.unidadId}', '${otro}', h.id, '${e.sala3}', '${e.dia(1)}', 'matutino',
          ('${e.dia(1)}'::timestamp + interval '10 hours') at time zone app.zona_horaria_unidad('${e.unidadId}'),
          ('${e.dia(1)}'::timestamp + interval '11 hours') at time zone app.zona_horaria_unidad('${e.unidadId}'),
          '${cx}', 'propuesta', 2, 'apartado', now()
          from public.servicios_hospital h
         where h.unidad_id = '${e.unidadId}' and h.servicio_argus_id = '${otro}' and h.quitado_en is null`);
});

async function abrir(browser: Browser, viewport: typeof PC, esquema: "light" | "dark" = "light") {
  const ctx = await browser.newContext({
    viewport,
    hasTouch: viewport === TEL,
    isMobile: viewport === TEL,
    colorScheme: esquema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await entrarJefe(page, e.j);
  return { ctx, page };
}

async function abrirDia(page: Page) {
  await page.goto(`/quirofano?vista=dia&fecha=${e.dia(0)}`);
  await expect(chip(page, p.tiene)).toBeVisible({ timeout: 30_000 });
  await quieto(page);
}

for (const [nombre, tamano] of [
  ["computadora", PC],
  ["teléfono", TEL],
] as const) {
  const corto = tamano === PC ? "pc" : "tel";

  test(`${nombre}: los cuatro estados, abrir, cerrar fuera y el detalle`, async ({ browser }) => {
    const { ctx, page } = await abrir(browser, tamano);
    await abrirDia(page);
    for (const [id, estado, etiqueta] of [
      [p.tiene, "tiene", `Alergia: ${TODAS.join(", ")}`],
      [p.sinDato, "sin-dato", "Alergias: sin dato"],
      [p.ninguna, "ninguna", "Sin alergias conocidas"],
      [p.sinPreguntar, "sin-preguntar", "Alergias sin preguntar"],
    ]) {
      await expect(marca(chip(page, id))).toHaveAttribute("data-alergias", estado);
      await expect(chip(page, id)).toHaveAccessibleName(new RegExp(etiqueta));
    }
    await revisar(page, `${nombre} · Día`, 4);
    await capturar(page, `dia-${corto}-c`);

    // Tocarla despliega TODAS, completas y dentro de la ventana, sin abrir la cirugía.
    await tocar(page, icono(chip(page, p.tiene)));
    await expect(abierta(page)).toHaveAttribute("data-estado", "fija");
    for (const x of TODAS) await expect(abierta(page)).toContainText(x);
    await quieto(page);
    const b = await cajaVisible(abierta(page));
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(tamano.width);
    // Ningún renglón de la lista empieza con el punto de separación.
    const inicios = await abierta(page).evaluate((el) => {
      const texto = el.children[1].firstChild as Text;
      const g = document.createRange();
      const out: string[] = [];
      let antes = -1;
      for (let i = 0; i < texto.length; i++) {
        g.setStart(texto, i);
        g.setEnd(texto, i + 1);
        const r = g.getBoundingClientRect();
        if (!r.width) continue;
        if (r.top > antes + 4) out.push(texto.data.slice(i).trimStart()[0]);
        antes = r.top;
      }
      return out;
    });
    expect(inicios.length).toBeGreaterThan(1);
    expect(inicios).not.toContain("·");
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    // El aviso de la tarjeta no se le encima.
    if (tamano === PC) {
      const t = await cajaVisible(chip(page, p.tiene));
      await page.mouse.move(t.x + t.width - 20, t.y + t.height - 8);
      await page.waitForTimeout(700);
      await expect(page.locator(".mesa-pista:popover-open")).toHaveCount(0);
    }
    await capturar(page, `abierta-${corto}-c`);

    // Tocar otra cirugía SOLO la cierra; el siguiente toque ya la abre.
    const otra = chip(page, p.sinDato).locator(".ms-chip-c, .qt-tar-p").first();
    await tocar(page, otra);
    await expect(abierta(page)).toHaveCount(0);
    await page.waitForTimeout(500);
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await tocar(page, otra);
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog[open]")).toHaveCount(0);

    // Los demás dicen qué falta, nunca que no tiene.
    for (const [id, texto] of [
      [p.sinDato, "No quiere decir que no tenga"],
      [p.sinPreguntar, "Nadie lo ha contestado"],
      [p.ninguna, "Ya se preguntó"],
    ]) {
      await tocar(page, icono(chip(page, id)));
      await expect(abierta(page)).toContainText(texto);
      await page.keyboard.press("Escape");
      await expect(abierta(page)).toHaveCount(0);
    }

    // El detalle: al final del nombre; Escape cierra primero la burbuja y luego la ficha.
    await tocar(page, chip(page, p.sinPreguntar).locator(".ms-chip-c, .qt-tar-p").first());
    const ficha = page.getByRole("dialog");
    await expect(ficha).toBeVisible();
    await revisar(page, `${nombre} · detalle`, 1);
    await capturar(page, `ficha-${corto}-c`);
    await tocar(page, icono(ficha));
    await expect(abierta(page)).toContainText("Alergias sin preguntar");
    await capturar(page, `ficha-abierta-${corto}-c`);
    await page.keyboard.press("Escape");
    await expect(abierta(page)).toHaveCount(0);
    await expect(ficha).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(ficha).toHaveCount(0);
    await ctx.close();
  });

  test(`${nombre}: arrastrar desde la burbuja mueve la tarjeta y la quita`, async ({ browser }) => {
    const { ctx, page } = await abrir(browser, tamano);
    if (tamano === PC) {
      await abrirSemana(page, e);
      await quieto(page);
      await revisar(page, "computadora · Semana", 6);
      await capturar(page, "semana-pc-c");
      await tocar(page, icono(chip(page, p.sinDato)));
      await expect(abierta(page)).toBeVisible();
      const b = await cajaVisible(icono(chip(page, p.sinDato)));
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + 30, b.y + 20, { steps: 4 });
      await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
      await expect(abierta(page)).toHaveCount(0);
      const destino = await cajaVisible(espacio(page, clave(e.sala1, e.dia(1), "matutino", 1)));
      await page.mouse.move(destino.x + destino.width / 2, destino.y + destino.height / 2, {
        steps: 12,
      });
      await page.mouse.up();
      await expect
        .poll(() =>
          psql(
            `select fecha from public.programaciones_quirofano where cirugia_id = '${e.cx.luis}' and liberada_en is null`,
          ),
        )
        .toBe(e.dia(1));
      // Pintada por adelantado o ya guardada, la burbuja sigue ahí.
      await expect(marca(page.locator("[data-ms-chip]", { hasText: "Luis Chan" }))).toHaveAttribute(
        "data-alergias",
        "sin-dato",
      );
      await page.locator("[data-ms-deshacer]").click();
      await expect
        .poll(() =>
          psql(
            `select fecha from public.programaciones_quirofano where cirugia_id = '${e.cx.luis}' and liberada_en is null`,
          ),
        )
        .toBe(e.dia(0));
    } else {
      await abrirDia(page);
      await tocar(page, icono(chip(page, p.sinDato)));
      await expect(abierta(page)).toBeVisible();
      const b = await cajaVisible(icono(chip(page, p.sinDato)));
      const cdp = await ctx.newCDPSession(page);
      const dedo = (type: "touchStart" | "touchEnd") =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: type === "touchEnd" ? [] : [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }],
        });
      await dedo("touchStart");
      await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
      await expect(abierta(page)).toHaveCount(0);
      await dedo("touchEnd");
      await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(0);
      await page.waitForTimeout(500);
      await expect(abierta(page)).toHaveCount(0);
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      for (const vista of ["semana", "mes"]) {
        await page.goto(`/quirofano?vista=${vista}&fecha=${e.dia(0)}`);
        await expect(chip(page, p.tiene)).toBeVisible({ timeout: 30_000 });
        await revisar(page, `teléfono · ${vista}`, 4);
        await capturar(page, `${vista}-tel-c`);
      }
    }
    await ctx.close();
  });
}

test("el Mes de computadora solo cuenta: sin burbujas", async ({ browser }) => {
  const { ctx, page } = await abrir(browser, PC);
  await page.goto(`/quirofano?vista=mes&fecha=${e.dia(0)}`);
  await expect(page.locator("[data-ms='tablero'][data-ms-vista='mes']")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator(".aqx")).toHaveCount(0);
  await ctx.close();
});

test("nombres largos y tarjetas llenas de avisos: ni crecen ni se encima nada", async ({
  browser,
}) => {
  const larga = "María Guadalupe Concepción de los Ángeles Hernández Ficticia y Montejo";
  psql(`update public.pacientes set nombre_completo = '${larga}'
         where id in (select paciente_id from public.cirugias
                       where servicio_id = '${e.servicioId}' and estancia_id is null);
        update public.cirugias set procedimiento_planeado_cie9 = null, requiere_material = true
         where id in ('${e.cx.ana}', '${e.cx.luis}', '${e.cx.rosa}', '${e.cx.jose}');
        update public.programaciones_quirofano set turno_completo = true where id = '${e.prog.jose}'`);
  const { ctx, page } = await abrir(browser, PC);
  for (const ancho of [1280, 1024, 1440, 884, 390, 360]) {
    await page.setViewportSize({ width: ancho, height: 850 });
    for (const vista of ["dia", "semana", ...(ancho < 700 ? ["mes"] : [])]) {
      await page.goto(`/quirofano?vista=${vista}&fecha=${e.dia(0)}`);
      await expect(chip(page, p.tiene).first()).toBeVisible({ timeout: 30_000 });
      await revisar(page, `${ancho} · ${vista}`, 4);
      await capturar(page, `llena-${vista}-${ancho}`);
      if (vista !== "dia") continue;
      await chip(page, p.tiene).locator(".ms-chip-c, .qt-tar-p, .mst-chip-p").first().click();
      await expect(page.locator("dialog[open]")).toBeVisible();
      await revisar(page, `${ancho} · detalle`, 1);
      await capturar(page, `llena-ficha-${ancho}`);
    }
  }
  await ctx.close();
});

test("si Piso cambia la alergia, la burbuja cambia sola", async ({ browser }) => {
  const vistas = [await abrir(browser, PC), await abrir(browser, TEL)];
  for (const { page } of vistas) {
    await abrirDia(page);
    await expect(marca(chip(page, p.sinPreguntar))).toHaveAttribute(
      "data-alergias",
      "sin-preguntar",
    );
    await page.evaluate(() => ((window as unknown as { sinRecargar: boolean }).sinRecargar = true));
    await page.waitForTimeout(2_000);
  }
  const piso = await dispositivoDe(e.servicioId, e.j.residente);
  const { error } = await piso.schema("app").rpc("fn_contestar_antecedente", {
    p_estancia: sinPreguntar,
    p_pregunta: "alergias",
    p_respuesta: ["Látex"],
    p_visto: { alergias: null },
    p_clave: randomUUID(),
  } as never);
  expect(error).toBeNull();
  for (const { ctx, page } of vistas) {
    await expect(marca(chip(page, p.sinPreguntar))).toHaveAttribute("data-alergias", "tiene", {
      timeout: 20_000,
    });
    await expect(chip(page, p.sinPreguntar)).toHaveAccessibleName(/Alergia: Látex/);
    expect(
      await page.evaluate(() => (window as unknown as { sinRecargar?: boolean }).sinRecargar),
    ).toBe(true);
    await ctx.close();
  }
});

test("con la pregunta abierta otra vez en Piso, sale por confirmar; al confirmarla cambia sola", async ({
  browser,
}) => {
  const abrirPregunta = (estancia: string) =>
    psql(`insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, creado_por)
          select x.unidad_id, x.servicio_id, x.id, 'preguntar_alergias', 'manual', q.id
            from public.estancias x join public.personal q on q.servicio_id = x.servicio_id
             and q.nombre_completo = '${e.j.residente}' where x.id = '${estancia}'
             and not exists (select from public.pendientes y where y.estancia_id = x.id
                              and y.tipo = 'preguntar_alergias' and y.estado = 'abierto')`);
  abrirPregunta(e.piso);
  abrirPregunta(sinPreguntar);
  const { ctx, page } = await abrir(browser, PC);
  await abrirDia(page);
  await expect(marca(chip(page, p.ninguna))).toHaveAttribute("data-alergias", "por-confirmar");
  await expect(chip(page, p.ninguna)).toHaveAccessibleName(/Por confirmar: Sin alergias conocidas/);
  await tocar(page, icono(chip(page, p.ninguna)));
  await expect(abierta(page)).toContainText("Falta confirmarlo en Piso");
  await expect(abierta(page)).not.toContainText("Ya se preguntó");
  await capturar(page, "por-confirmar");
  await page.keyboard.press("Escape");
  await expect(chip(page, p.sinPreguntar)).toHaveAccessibleName(/Alergia por confirmar: Látex/);
  await page.waitForTimeout(2_000);
  const { error } = await (
    await dispositivoDe(e.servicioId, e.j.residente)
  )
    .schema("app")
    .rpc("fn_contestar_antecedente", {
      p_estancia: e.piso,
      p_pregunta: "alergias",
      p_respuesta: [],
      p_visto: { alergias: [] },
      p_clave: randomUUID(),
    } as never);
  expect(error).toBeNull();
  await expect(marca(chip(page, p.ninguna))).toHaveAttribute("data-alergias", "ninguna", {
    timeout: 20_000,
  });
  await ctx.close();
});

test("externo ya programado: «sin alergias» de antes sale por confirmar, también si se interna sin ligarse", async ({
  browser,
}) => {
  const deLuis = `(select c.paciente_id from public.programaciones_quirofano p join public.cirugias c
                    on c.id = p.cirugia_id where p.id = '${p.sinDato}')`;
  psql(`update public.pacientes set sin_alergias_conocidas = true where id = ${deLuis}`);
  const { ctx, page } = await abrir(browser, PC);
  await abrirDia(page);
  const suya = chip(page, p.sinDato);
  await expect(marca(suya)).toHaveAttribute("data-alergias", "por-confirmar");
  await tocar(page, icono(suya));
  await expect(abierta(page)).toContainText("Falta confirmarlo al internarse");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(2_000);
  const [nss, agregado, nombre] = psql(
    `select nss || '|' || agregado || '|' || nombre_completo from public.pacientes where id = ${deLuis}`,
  ).split("|");
  const { data, error } = await (
    await dispositivoDe(e.servicioId, e.j.residente)
  )
    .schema("app")
    .rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nss,
      p_agregado: agregado,
      p_diagnostico_cie10: "S52.5",
      p_diagnostico_texto: "Fractura de radio distal izquierdo",
      p_lado: "izquierdo",
      p_requiere_protocolo: false,
      p_sin_contestar: ["alergias"],
    } as never);
  expect(error).toBeNull();
  const estancia = uuid(String((data as { estancia_id: string }).estancia_id));
  expect(
    psql(`select (estancia_id is null)::text from public.cirugias
           where programacion_actual_id = '${p.sinDato}'`),
    "la cirugía sigue sin ligar",
  ).toBe("true");
  await page.reload();
  await expect(marca(suya)).toHaveAttribute("data-alergias", "por-confirmar");
  await tocar(page, icono(suya));
  await expect(abierta(page)).toContainText("Falta confirmarlo en Piso");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(2_000);
  const r = await (
    await dispositivoDe(e.servicioId, e.j.residente)
  )
    .schema("app")
    .rpc("fn_contestar_antecedente", {
      p_estancia: estancia,
      p_pregunta: "alergias",
      p_respuesta: ["Penicilina"],
      p_visto: { alergias: [] },
      p_clave: randomUUID(),
    } as never);
  expect(r.error).toBeNull();
  await expect(marca(suya)).toHaveAttribute("data-alergias", "tiene", { timeout: 20_000 });
  await ctx.close();
});

test("otro servicio y las tarjetas de quien modera: sin burbuja, y el dato ajeno no viaja", async ({
  browser,
}) => {
  const { ctx, page } = await abrir(browser, PC);
  const cuerpos: Promise<string>[] = [];
  page.on("response", (r) => {
    if (/html|x-component|json/.test(r.headers()["content-type"] ?? ""))
      // Una respuesta cortada al cambiar de página nunca termina de llegar.
      cuerpos.push(
        Promise.race([
          r.text().catch(() => ""),
          new Promise<string>((ya) => setTimeout(() => ya(""), 20_000)),
        ]),
      );
  });
  const otraVisible = page.getByText(/Hemicolectomía ajena/).first();
  for (const vista of ["semana", "dia", "todos"]) {
    await page.goto(`/quirofano/colegiada?vista=${vista}&semana=${e.lunes}&dia=${e.dia(1)}`);
    await expect(otraVisible).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1_500);
    // Quien modera proyecta: ni las de su servicio.
    await expect(page.locator(".aqx")).toHaveCount(0);
  }
  await otraVisible.click();
  await expect(page.locator("[data-lista-detalle]")).toBeVisible();
  await expect(page.locator(".aqx")).toHaveCount(0);
  // En la oficial, las de su servicio; en la de otro, nada.
  psql(`update public.programaciones_quirofano set estado = 'programada'
         where unidad_id = '${e.unidadId}' and sala_id = '${e.sala3}' and liberada_en is null`);
  await page.goto(`/quirofano/colegiada/oficial?dia=${e.dia(1)}`);
  const deOficial = page.locator("[data-fila-oficial]");
  // Por su identificador: otra prueba le cambia el nombre.
  const deLaColegiada = uuid(
    psql(`select programacion_actual_id from public.cirugias where id = '${e.cx.colegiada}'`),
  );
  await expect(deOficial.filter({ hasText: "Vecino Ajeno" })).toHaveCount(1);
  await expect(marca(deOficial.filter({ hasText: "Vecino Ajeno" }))).toHaveCount(0);
  await expect(marca(page.locator(`[data-fila-oficial='${deLaColegiada}']`))).toHaveAttribute(
    "data-alergias",
    "sin-dato",
  );
  await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
  await expect(chip(page, p.tiene)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1_000);
  const todo = (await Promise.all(cuerpos)).join("\n");
  expect(todo).toContain("Hemicolectomía ajena");
  expect(todo).toContain("Penicilina");
  expect(todo).not.toContain(AJENA);
  await ctx.close();

  // Ni pidiéndolo directo: ni la jefatura de al lado ni la de otro hospital.
  const deOtro = psql(
    `select p.id from public.programaciones_quirofano p join public.cirugias c on c.id = p.cirugia_id
      where p.unidad_id = '${e.unidadId}' and c.servicio_id <> '${e.servicioId}'`,
  );
  const vecino = await sembrarMiServicio();
  const pedir = async (j: Escenario["j"], id: string) =>
    (
      await (
        await clienteJefe(j)
      )
        .from("programaciones_quirofano")
        .select(
          "id, cirugias!programaciones_quirofano_cirugia_id_servicio_id_fkey(pacientes(alergias))",
        )
        .eq("id", id)
    ).data;
  expect(await pedir(e.j, p.tiene)).toHaveLength(1);
  expect(await pedir(e.j, uuid(deOtro))).toEqual([]);
  expect(await pedir(vecino.j, p.tiene)).toEqual([]);
});

test("«Cirugías» de un servicio: junto a la hora en computadora y al final del nombre en teléfono", async ({
  browser,
}) => {
  // El jefe deja de moderar: ve solo lo suyo.
  const anfitrion = randomUUID();
  psql(`insert into public.servicios (id, unidad_id, nombre, clave)
          values ('${anfitrion}', '${e.unidadId}', 'Anfitrión ficticio', 'anfitrion-ficticio');
        update privado.colegiada_anfitrion set servicio_id = '${anfitrion}' where unidad_id = '${e.unidadId}'`);
  for (const [corto, tamano] of [
    ["pc", PC],
    ["tel", TEL],
  ] as const)
    for (const esquema of ["light", "dark"] as const) {
      const { ctx, page } = await abrir(browser, tamano, esquema);
      await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
      await page.locator("[data-ms-cirugias]").click();
      const fila = page.locator(`[data-lista-fila='${p.tiene}']`);
      await expect(fila).toBeVisible({ timeout: 30_000 });
      await expect(marca(fila)).toHaveCount(1);
      await expect(marca(fila)).toHaveAttribute("data-alergias", "tiene");
      await expect(fila).toHaveAccessibleName(new RegExp(`Alergia: ${TODAS.join(", ")}`));
      await revisar(page, `Cirugías · ${corto}`, 6);
      await capturar(page, `lista-${corto}-${esquema}`);
      await tocar(page, icono(fila));
      await expect(abierta(page)).toContainText("Medio de contraste yodado");
      await capturar(page, `lista-abierta-${corto}-${esquema}`);
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      await tocar(page, page.locator(`[data-lista-fila='${p.sinDato}']`));
      await expect(abierta(page)).toHaveCount(0);
      await page.waitForTimeout(400);
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      await fila.click({ position: { x: 20, y: 40 } });
      const ficha = page.getByRole("dialog");
      await expect(marca(ficha)).toHaveAttribute("data-alergias", "tiene");
      await revisar(page, `Cirugías · detalle · ${corto}`, 1);
      await capturar(page, `lista-ficha-${corto}-${esquema}`);
      await ctx.close();
    }
});

test("oscuro", async ({ browser }) => {
  for (const [corto, tamano] of [
    ["pc", PC],
    ["tel", TEL],
  ] as const) {
    const { ctx, page } = await abrir(browser, tamano, "dark");
    await abrirDia(page);
    await revisar(page, `oscuro · ${corto}`, 4);
    await capturar(page, `dia-${corto}-o`);
    await tocar(page, icono(chip(page, p.tiene)));
    await expect(abierta(page)).toBeVisible();
    await capturar(page, `abierta-${corto}-o`);
    await page.keyboard.press("Escape");
    await tocar(page, chip(page, p.tiene).locator(".ms-chip-c, .qt-tar-p").first());
    await expect(page.getByRole("dialog")).toBeVisible();
    await tocar(page, icono(page.getByRole("dialog")));
    await expect(abierta(page)).toBeVisible();
    await capturar(page, `ficha-abierta-${corto}-o`);
    await ctx.close();
  }
});
