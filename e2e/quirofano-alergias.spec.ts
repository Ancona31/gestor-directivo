import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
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

const marca = (raiz: Locator) => raiz.locator(".aqx:visible");
const icono = (raiz: Locator) => marca(raiz).locator("[data-burbuja-disparador]");
const abierta = (page: Page) => page.locator("[data-burbuja]:visible");
const tocar = async (page: Page, l: Locator) => {
  const b = await cajaVisible(l);
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  if (page.viewportSize()!.width < 700) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
};

/**
 * Cada burbuja contra los textos y marcas de verdad de su tarjeta, su zona de toque, y la tarjeta con y
 * sin burbuja: ni un texto cambia de renglón y ni una tarjeta de alto.
 */
async function revisar(page: Page, donde: string, minimo: number) {
  await quieto(page);
  const r = await page.evaluate(() => {
    const CAJA = "button:not([data-burbuja-disparador]), a, header, [role='group']";
    const burbujas = [...document.querySelectorAll<HTMLElement>(".aqx")].filter(
      (x) => x.getBoundingClientRect().width > 0,
    );
    const textos = (caja: Element) => {
      const out: { t: string; r: DOMRect }[] = [];
      const w = document.createTreeWalker(caja, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (!n.nodeValue?.trim() || n.parentElement?.closest(".aqx, .sr-only")) continue;
        const g = document.createRange();
        g.selectNodeContents(n);
        for (const x of g.getClientRects()) if (x.width) out.push({ t: n.nodeValue.trim(), r: x });
      }
      return out;
    };
    const fallas: string[] = [];
    const cajas = burbujas.map((b) => b.parentElement!.closest<HTMLElement>(CAJA)!);
    burbujas.forEach((b, i) => {
      const dibujo = b.querySelector("[role='img'] > span, .aqx-d")!.getBoundingClientRect();
      if (Math.abs(dibujo.height - 18) > 0.6) fallas.push(`mide ${dibujo.height}`);
      const quien = textos(cajas[i])
        .map((x) => x.t)
        .join(" ")
        .slice(0, 40);
      const ocupa = [
        ...textos(cajas[i]),
        ...[...cajas[i].querySelectorAll("svg, .ms-tag, .qt-pil, button")]
          .filter((x) => !x.closest(".aqx"))
          .map((x) => ({ t: `marca ${x.getAttribute("class")}`, r: x.getBoundingClientRect() })),
      ];
      for (const { t, r } of ocupa) {
        const x = Math.min(r.right, dibujo.right) - Math.max(r.left, dibujo.left);
        const y = Math.min(r.bottom, dibujo.bottom) - Math.max(r.top, dibujo.top);
        if (x > 0.3 && y > 0.3)
          fallas.push(`«${quien}»: encima de «${t}» (${x.toFixed(1)}×${y.toFixed(1)})`);
      }
      const zona = getComputedStyle(b.querySelector("[data-burbuja-disparador]")!, "::after");
      if (parseFloat(zona.width) < 43.5 || parseFloat(zona.height) < 43.5)
        fallas.push(
          `«${quien}»: se toca en ${zona.width} × ${zona.height} · ${b.getAttribute("style")}`,
        );
    });
    const medir = () =>
      cajas.map((c) => ({
        alto: c.getBoundingClientRect().height,
        renglones: textos(c).map((x) => `${x.t}|${x.r.top.toFixed(1)}|${x.r.height.toFixed(1)}`),
      }));
    const con = medir();
    const oculta = document.createElement("style");
    oculta.textContent = ".aqx { display: none !important }";
    document.head.append(oculta);
    const sin = medir();
    oculta.remove();
    con.forEach((c, i) => {
      if (JSON.stringify(c) !== JSON.stringify(sin[i]))
        fallas.push(`«${cajas[i].textContent?.slice(0, 40)}»: cambia con la burbuja`);
    });
    return { n: burbujas.length, fallas };
  });
  expect.soft(r.fallas, donde).toEqual([]);
  expect.soft(r.n, donde).toBeGreaterThanOrEqual(minimo);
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
    await tocar(page, chip(page, p.sinPreguntar).locator(".ms-chip-n, .qt-tar-n").first());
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
  await expect(page.locator("[data-ms='tablero'][data-ms-vista='mes']")).toBeVisible({ timeout: 30_000 });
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
         where id in ('${e.cx.ana}', '${e.cx.luis}', '${e.cx.rosa}', '${e.cx.jose}');`);
  const { ctx, page } = await abrir(browser, PC);
  for (const ancho of [1280, 1024, 1440, 884, 390, 360]) {
    await page.setViewportSize({ width: ancho, height: 850 });
    for (const vista of ["dia", "semana", ...(ancho < 700 ? ["mes"] : [])]) {
      await page.goto(`/quirofano?vista=${vista}&fecha=${e.dia(0)}`);
      await expect(chip(page, p.tiene).first()).toBeVisible({ timeout: 30_000 });
      await revisar(page, `${ancho} · ${vista}`, 4);
      await capturar(page, `llena-${vista}-${ancho}`);
      if (vista !== "dia") continue;
      await tocar(page, chip(page, p.tiene).locator(".ms-chip-n, .qt-tar-n, .mst-chip-n").first());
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

test("otro servicio y la colegiada: sin burbuja, y el dato no viaja", async ({ browser }) => {
  const { ctx, page } = await abrir(browser, PC);
  const cuerpos: Promise<string>[] = [];
  page.on("response", (r) => {
    if (/html|x-component|json/.test(r.headers()["content-type"] ?? ""))
      cuerpos.push(r.text().catch(() => ""));
  });
  const otraVisible = page.getByText(/Hemicolectomía ajena/).first();
  for (const vista of ["semana", "dia", "todos"]) {
    await page.goto(`/quirofano/colegiada?vista=${vista}&semana=${e.lunes}&dia=${e.dia(1)}`);
    await expect(otraVisible).toBeVisible({ timeout: 30_000 });
    // Quien modera proyecta: ni las de su servicio.
    await expect(page.locator(".aqx")).toHaveCount(0);
  }
  await otraVisible.click();
  await expect(page.locator("[data-lista-detalle]")).toBeVisible();
  await expect(page.locator(".aqx")).toHaveCount(0);
  await page.goto(`/quirofano/colegiada/oficial`);
  await expect(page.locator("main")).toBeVisible();
  await expect(page.locator(".aqx")).toHaveCount(0);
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
      // Las vistas de la mesa quedan como estaban.
      await page.goto(`/quirofano/colegiada?vista=dia&semana=${e.lunes}&dia=${e.dia(1)}`);
      await expect(page.locator("main")).toContainText("Hemicolectomía ajena", { timeout: 30_000 });
      await expect(page.locator(".aqx")).toHaveCount(0);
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
    await tocar(page, chip(page, p.tiene).locator(".ms-chip-n, .qt-tar-n").first());
    await expect(page.getByRole("dialog")).toBeVisible();
    await tocar(page, icono(page.getByRole("dialog")));
    await expect(abierta(page)).toBeVisible();
    await capturar(page, `ficha-abierta-${corto}-o`);
    await ctx.close();
  }
});
