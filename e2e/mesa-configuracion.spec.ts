import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * P5 · Configuración de la colegiada contra el Supabase local con datos ficticios. Desde S5 el
 * horario del hospital, las reglas y las salas viven en Configuración › Quirófano › Salas y horario;
 * los iconos y los servicios de apoyo, en › Colegiada (/configuracion/quirofano/mesa redirige ahí). El jefe titular del anfitrión es moderador de fábrica. Cada
 * prueba siembra su propio hospital. Sin depender de la hora: las fechas que se revisan son de la
 * semana siguiente.
 *  - Cambiar «2.º no antes de» del hospital (Salas y horario) cambia el horario con que la mesa
 *    calcula los espacios.
 *  - Una sala con horario propio (y «Restablecer al del hospital»); abrir y cerrar días × turnos.
 *  - El icono elegido aparece en el chip del servicio; servicios de apoyo nuevos y quitados.
 *  - Reglas: espacios por turno.
 *  - 1280 y 390 px, claro y oscuro, sin desplazamiento de lado ni textos encimados.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const RUTA = "/configuracion/quirofano/mesa";
const RUTA_SALAS = "/configuracion/quirofano/salas";
const CAPTURAS = process.env.MESA_CAPTURAS;

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};

interface Escenario {
  j: Jefatura;
  unidadId: string;
  salaId: string;
  lunes: string;
}

/** Jefe (moderador de fábrica), el quirófano estrenado y una sala de la colegiada (tres turnos). */
async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  const salaId = uuid(
    psql(`with s as (
            insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana)
            values ('${unidadId}', '${servicioId}', 'Sala 1', '{matutino,vespertino,nocturno}', true)
            returning id)
          insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
          select '${unidadId}', '${servicioId}', s.id, d, t, 'colegiada'
            from s, generate_series(1, 7) d, unnest(enum_range(null::public.turno_quirurgico)) t
          returning sala_id`).split("\n")[0],
  );
  const lunes = psql(
    `select app.hoy_de_la_unidad('${unidadId}') + (8 - extract(isodow from app.hoy_de_la_unidad('${unidadId}'))::int)`,
  );
  return { j, unidadId, salaId, lunes };
}

async function entrar(page: Page, j: Jefatura, ruta = RUTA) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  await page.goto(ruta);
  await expect(
    page.getByRole("heading", {
      name: ruta === RUTA_SALAS ? "Horario del hospital" : "Servicios de apoyo",
    }),
  ).toBeVisible({ timeout: 30_000 });
}

/**
 * Se retiene la unión al canal de Quirófano en `ruta` (y se calla todo aviso) hasta que el cambio ya está
 * en la base: solo comparar al conectar puede enseñarlo. El orden no depende de tiempos.
 */
async function retenerCanal(page: Page, ruta: string) {
  let retener = true;
  const retenidos: (() => void)[] = [];
  let unida!: () => void;
  const union = new Promise<void>((r) => (unida = r));
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
    const servidor = ws.connectToServer();
    ws.onMessage((m) => {
      if (!retener || !String(m).includes("quirofano:")) return servidor.send(m);
      retenidos.push(() => servidor.send(m));
      if (String(m).includes("phx_join") && page.url().includes(ruta)) unida();
    });
    servidor.onMessage((m) => {
      if (!String(m).includes('"cambio"')) ws.send(m);
    });
  });
  return {
    /** La pantalla ya pidió unirse: sus datos están leídos. */
    union,
    soltar: () => {
      retener = false;
      for (const enviar of retenidos.splice(0)) enviar();
    },
  };
}

async function sinDesplazamientoLateral(page: Page) {
  const ancho = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    vista: document.documentElement.clientWidth,
  }));
  expect(ancho.doc).toBeLessThanOrEqual(ancho.vista);
}

async function capturar(page: Page, nombre: string, completa = true) {
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/${nombre}.png`, fullPage: completa });
}

test.describe("escritorio 1280", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("horario del hospital, sala con horario propio, días y reglas", async ({ page }) => {
    const e = await sembrar();
    await entrar(page, e.j, RUTA_SALAS);
    await sinDesplazamientoLateral(page);
    await capturar(page, "configuracion-1280-claro");

    // «2.º no antes de» del matutino entre semana: 10:00 → 09:30.
    await page
      .getByRole("combobox", { name: "Matutino: 2.º no antes de", exact: true })
      .selectOption("09:30");
    await page.getByRole("button", { name: "Guardar horario" }).click();
    await expect(page.getByText("Horario del hospital guardado")).toBeVisible();
    await expect(page.getByRole("button", { name: "Guardar horario" })).toHaveCount(0);
    // La mesa ya calcula con él: el espacio 2 del matutino de un martes empieza a las 09:30.
    expect(
      psql(
        `select s from app.mesa_horario('${e.unidadId}', '${e.salaId}', '${e.lunes}'::date + 1, 'matutino')`,
      ),
    ).toBe("570");
    // Un horario que no vale no se guarda: dice por qué.
    await page
      .getByRole("combobox", { name: "Vespertino: fin aprovechable", exact: true })
      .selectOption("15:30");
    await expect(
      page.getByRole("alert").filter({ hasText: "va después de la primera cirugía" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Guardar horario" })).toBeVisible();
    await page.getByRole("button", { name: "Descartar" }).click();

    // Sala 1 con horario propio: primera cirugía a las 07:30 (al abrir el turno en papel).
    const sala = page.getByRole("article", { name: "Sala 1" });
    // El radio va bajo su etiqueta (control segmentado): se marca directo.
    await sala.getByRole("radio", { name: "Horario propio" }).check({ force: true });
    await sala
      .getByRole("combobox", { name: "Sala 1 · Matutino: primera cirugía" })
      .selectOption("07:30");
    await sala
      .getByRole("combobox", { name: "Sala 1 · Matutino: 2.º no antes de" })
      .selectOption("09:00");
    await sala.getByRole("button", { name: "Guardar horario propio" }).click();
    await expect(sala.getByRole("button", { name: "Restablecer al del hospital" })).toBeVisible();
    expect(
      psql(
        `select p || ':' || s from app.mesa_horario('${e.unidadId}', '${e.salaId}', '${e.lunes}'::date + 1, 'matutino')`,
      ),
    ).toBe("450:540");
    await capturar(page, "configuracion-sala-propia");
    await sala.getByRole("button", { name: "Restablecer al del hospital" }).click();
    await expect(sala.getByRole("radio", { name: "Igual que el hospital" })).toBeChecked();
    await expect(sala.getByRole("button", { name: "Restablecer al del hospital" })).toHaveCount(0);
    expect(
      psql(
        `select count(*) from public.mesa_horarios where sala_id = '${e.salaId}' and anulado_en is null`,
      ),
    ).toBe("0");

    // Cerrar el lunes nocturno y volverlo a abrir.
    const lunNoche = sala.getByRole("button", { name: /^lunes nocturno: abierto/ });
    await lunNoche.click();
    await expect(sala.getByRole("button", { name: /^lunes nocturno: cerrado/ })).toBeVisible();
    expect(
      psql(`select asignacion from app.tramos_de_la_unidad('${e.unidadId}', '${e.lunes}', '${e.lunes}', '${e.salaId}')
             where turno = 'nocturno'`),
    ).toBe("sin_turno");
    // «Deshacer» del aviso lo vuelve a abrir.
    const aviso = page.getByRole("status").filter({ hasText: "se cerró el lunes nocturno" });
    await aviso.getByRole("button", { name: "Deshacer" }).click();
    await expect(sala.getByRole("button", { name: /^lunes nocturno: abierto/ })).toBeVisible();
    expect(
      psql(`select asignacion from app.tramos_de_la_unidad('${e.unidadId}', '${e.lunes}', '${e.lunes}', '${e.salaId}')
             where turno = 'nocturno'`),
    ).not.toBe("sin_turno");

    // Solo un servicio puede usarla: queda sala propia de URO (la etiqueta lo dice); «Todos» la
    // regresa a la colegiada.
    await sala.getByRole("button", { name: /^URO \(/ }).click();
    await expect(sala.locator("[data-etiqueta-sala]")).toContainText("Sala propia de URO");
    await expect(sala.getByRole("button", { name: /^URO \(/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(sala.getByRole("button", { name: "Todos" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await sala.getByRole("button", { name: "Todos" }).click();
    await expect(sala.getByRole("button", { name: "Todos" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(sala.locator("[data-etiqueta-sala]")).toContainText("Sala de la colegiada");

    // Reglas: 3 espacios por turno.
    await page.getByRole("button", { name: "Aumentar Espacios por turno" }).click();
    await expect
      .poll(() =>
        psql(
          `select espacios_por_turno from public.quirofano_unidad where unidad_id = '${e.unidadId}'`,
        ),
      )
      .toBe("3");
  });

  test("lo que llega en vivo no borra el horario a medias ni regresa lo recién cambiado", async ({
    page,
  }) => {
    const e = await sembrar();
    await entrar(page, e.j, RUTA_SALAS);
    /** Otra sesión toca algo del quirófano: esta pantalla se vuelve a pedir sola. */
    const otraSesion = () =>
      psql(`update public.servicios_hospital set nombre = nombre
              where unidad_id = '${e.unidadId}' and abreviatura = 'URO'`);
    // Lo que pide el en vivo llega por partes, como de verdad, pero la parte de las salas (ya leída en
    // el servidor) se retiene hasta que la prueba la suelta.
    await page.evaluate((salaId) => {
      const w = window as unknown as { retenidas: number; soltar: () => void };
      const original = window.fetch;
      let suelta: Promise<void>;
      const retener = () => {
        w.retenidas = 0;
        suelta = new Promise<void>((r) => (w.soltar = () => (r(), retener())));
      };
      retener();
      window.fetch = async (...a) => {
        const r = await original(...a);
        if (!new Headers(a[1]?.headers).has("rsc") || a[1]?.method === "POST" || !r.body) return r;
        const texto = await r.text();
        const corte = texto.lastIndexOf("\n", texto.indexOf(salaId)) + 1;
        if (!texto.includes(salaId)) return new Response(texto, r);
        const espera = suelta;
        const datos = new TextEncoder();
        const cuerpo = new ReadableStream({
          async start(c) {
            c.enqueue(datos.encode(texto.slice(0, corte)));
            w.retenidas++;
            await espera;
            c.enqueue(datos.encode(texto.slice(corte)));
            c.close();
          },
        });
        const nueva = new Response(cuerpo, { status: r.status, headers: r.headers });
        Object.defineProperty(nueva, "url", { value: r.url });
        return nueva;
      };
    }, e.salaId);
    const enCamino = () =>
      page.waitForFunction(() => (window as unknown as { retenidas: number }).retenidas > 0);
    const soltar = () => page.evaluate(() => (window as unknown as { soltar(): void }).soltar());

    // 1. Un horario a medias: llega lo de otra sesión, con el mismo horario, y sigue ahí.
    const fin = page.getByRole("combobox", { name: "Vespertino: fin aprovechable", exact: true });
    await fin.selectOption("19:30");
    await fin.blur();
    otraSesion();
    await enCamino();
    await soltar();
    await page.waitForTimeout(1_500);
    await expect(fin).toHaveValue("19:30");
    await page.getByRole("button", { name: "Descartar" }).click();

    // 2. Una página leída antes de cerrar un turno y que llega después: el turno sigue cerrado.
    otraSesion();
    await enCamino();
    const sala = page.getByRole("article", { name: "Sala 1" });
    const cerrado = sala.getByRole("button", { name: /^lunes nocturno: cerrado/ });
    await sala.getByRole("button", { name: /^lunes nocturno: abierto/ }).click();
    await expect(cerrado).toBeVisible();
    await soltar();
    await page.waitForTimeout(1_500);
    await expect(cerrado).toBeVisible();
  });

  test("lo que cambia justo antes de quedar conectada en vivo se ve sin recargar ni perder lo escrito", async ({
    page,
  }) => {
    const e = await sembrar();
    const canal = await retenerCanal(page, RUTA_SALAS);
    await entrar(page, e.j, RUTA_SALAS);
    const sala = page.getByRole("article", { name: "Sala 1" });
    await expect(sala).toBeVisible();
    await canal.union;
    // Un horario a medias, y otra sesión cambia el nombre de la sala.
    const fin = page.getByRole("combobox", { name: "Vespertino: fin aprovechable", exact: true });
    await fin.selectOption("19:30");
    await fin.blur();
    psql(`update public.salas set nombre = 'Sala Híbrida' where id = '${e.salaId}'`);
    canal.soltar();
    await expect(page.getByRole("article", { name: "Sala Híbrida" })).toBeVisible();
    await expect(fin).toHaveValue("19:30");
  });

  for (const [grupo, cambio] of [
    [
      "servicios",
      (e: Escenario) => `update public.servicios_hospital set nombre = 'Cambio de otra persona'
                          where unidad_id = '${e.unidadId}' and abreviatura = 'URO'`,
    ],
    [
      "colegiada",
      (e: Escenario) => `update public.servicios_hospital set nombre = 'Cambio de otra persona'
                          where unidad_id = '${e.unidadId}' and abreviatura = 'URO'`,
    ],
    [
      "festivos",
      (e: Escenario) => `insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
                         values ('${e.unidadId}', '${e.j.servicioId}', make_date(extract(year from app.hoy_de_la_unidad('${e.unidadId}'))::int, 8, 14), 'Cambio de otra persona', 'agregado')`,
    ],
  ] as const)
    test(`${grupo}: lo que cambia justo antes de quedar conectada en vivo se ve sin recargar`, async ({
      page,
    }) => {
      const e = await sembrar();
      const ruta = `/configuracion/quirofano/${grupo}`;
      const canal = await retenerCanal(page, ruta);
      await entrar(page, e.j);
      await page.goto(ruta);
      await canal.union;
      const nuevo = page.getByText("Cambio de otra persona").filter({ visible: true });
      await expect(nuevo).toHaveCount(0);
      psql(cambio(e));
      canal.soltar();
      await expect(nuevo.first()).toBeVisible();
    });

  test("iconos y servicios de apoyo", async ({ page }) => {
    const e = await sembrar();
    await entrar(page, e.j);
    // TyO nace con el hueso roto; se cambia por la llama buscando «quemados» sin acentos.
    const ort = page.locator('[data-servicio-icono="TyO"]');
    await expect(ort.locator('svg[data-icono="fractura"]')).toBeVisible();
    await ort.click();
    const hoja = page.getByRole("dialog", { name: /Icono de Traumatología/ });
    await expect(hoja).toBeVisible();
    await hoja.getByRole("searchbox", { name: "Buscar icono" }).fill("QUEMADOS");
    await expect(hoja.locator("[data-icono-opcion]")).toHaveCount(1);
    await capturar(page, "selector-icono-busqueda", false);
    await hoja.getByRole("button", { name: "Llama (quemados)" }).click();
    await expect(ort.locator('svg[data-icono="llama"]')).toBeVisible();
    expect(
      psql(
        `select icono from public.servicios_hospital where unidad_id = '${e.unidadId}' and abreviatura = 'TyO'`,
      ),
    ).toBe("llama");
    // «Sin icono»: quedan las siglas.
    await ort.click();
    await page
      .getByRole("dialog", { name: /Icono de Traumatología/ })
      .getByRole("button", { name: /Sin icono/ })
      .click();
    await expect(ort.locator("svg[data-icono]")).toHaveCount(0);

    // Servicio de apoyo nuevo y quitarlo (no se borra: deja de responder compromisos).
    const nombre = `Lavandería ${randomBytes(2).toString("hex")}`;
    await page.getByRole("button", { name: "Agregar servicio de apoyo" }).click();
    const agregar = page.getByRole("dialog", { name: "Agregar servicio de apoyo" });
    await agregar.getByLabel("Nombre").fill(nombre);
    await agregar.getByLabel("Siglas (opcional)").fill("Lav");
    await agregar.getByRole("button", { name: `Agregar ${nombre}` }).click();
    const fila = page.locator('[data-apoyo="Lav"]');
    await expect(fila).toContainText(nombre);
    // Quitar avisa con «Deshacer»; deshacer lo regresa.
    await fila.getByRole("button", { name: "Quitar" }).click();
    await expect(fila).toHaveCount(0);
    await page
      .getByRole("status")
      .filter({ hasText: "ya no responde compromisos" })
      .getByRole("button", { name: "Deshacer" })
      .click();
    await expect(fila).toContainText(nombre);
    await fila.getByRole("button", { name: "Quitar" }).click();
    await expect(fila).toHaveCount(0);
    expect(
      psql(`select responde_compromisos::text || (quitado_en is null)::text from public.servicios_hospital
             where unidad_id = '${e.unidadId}' and abreviatura = 'Lav'`),
    ).toBe("falsetrue");
  });
});

for (const tema of ["light", "dark"] as const) {
  test.describe(`teléfono 390 · ${tema === "light" ? "claro" : "oscuro"}`, () => {
    test.use({ viewport: { width: 390, height: 844 }, colorScheme: tema });

    test("sin desplazamiento de lado ni encimados", async ({ page }) => {
      const e = await sembrar();
      await entrar(page, e.j);
      await sinDesplazamientoLateral(page);
      expect(await colisiones(page, "[data-configuracion-mesa]")).toEqual([]);
      await page.goto(RUTA_SALAS);
      await expect(page.getByRole("heading", { name: "Horario del hospital" })).toBeVisible();
      await sinDesplazamientoLateral(page);
      expect(await colisiones(page, "[data-salas-y-horario]")).toEqual([]);
      await page.goto(RUTA);
      await expect(page.getByRole("heading", { name: "Servicios de apoyo" })).toBeVisible();
      await capturar(page, `configuracion-390-${tema === "light" ? "claro" : "oscuro"}`);
      await page.locator('[data-servicio-icono="TyO"]').click();
      const hoja = page.getByRole("dialog", { name: /Icono de Traumatología/ });
      await expect(hoja).toBeVisible();
      await sinDesplazamientoLateral(page);
      expect(await colisiones(page)).toEqual([]);
      await capturar(page, `selector-icono-390-${tema === "light" ? "claro" : "oscuro"}`, false);
    });
  });
}
