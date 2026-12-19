import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { guardarCaptura } from "./apoyo/captura";
import { colisiones } from "./apoyo/colisiones";
import { abrirHospital, elegirNombre, escribirPin, sembrarHospital } from "./apoyo/entrada";
import {
  clienteAnonimo,
  darPin,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * E4K · Las cirugías pendientes del médico de la colegiada (maqueta aceptada por Ángel el
 * 17-dic-2026, «Mis cirugías, colegiada»; base 1121).
 *  1. Inicio vacío con la guía; «Anotar cirugía» dos veces seguidas con «Anotar otra» (NSS de 10 y
 *     agregado que se rechazan; la edad sale sola); verlas; editar; quitar y «Deshacer».
 *  2. Tablero: arrastrar una a su tramo (programada) y otra a «Disponible» (propuesta); rechazos en
 *     tramo ajeno y donde no alcanza; «Regresar a mis pendientes».
 *  3. Teléfono: tocar una, «Elegir hueco» y tocar el hueco.
 *  4. Otro médico del mismo servicio ve la misma lista; uno de otro servicio no; el moderador las
 *     ve sin poder editar.
 *  5. Cero colisiones en 390, 820, 1280 y 1440, claro y oscuro, en las tres pantallas, con datos
 *     pesados.
 * Datos ficticios. Nada depende de la hora: todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(300_000);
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
const sql = (v: string) => v.replace(/'/g, "''");
const nssFicticio = () => `98${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

interface Escenario {
  j: Jefatura;
  unidadId: string;
  anfitrion: string;
  lunes: string;
  hoy: string;
  /** Sala 1 fija de Ortopedia (anfitrión), Sala 2 fija de Urología (el tramo propio), Sala 3
   *  colegiada, Sala 4 fija de Ginecología que ofrece sus huecos, Sala 5 fija de Cirugía general
   *  que no se ofrece. */
  salas: string[];
  uro: string;
  cg: string;
}

async function clienteJefe(j: Jefatura) {
  const cliente = clienteAnonimo();
  const { error } = await cliente.auth.signInWithPassword({
    email: j.correo,
    password: j.contrasena,
  });
  if (error) throw new Error(`entrar como jefe: ${error.message}`);
  return cliente;
}

async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const anfitrion = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${anfitrion}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${anfitrion}');
        select app.quirofano_sembrar('${unidadId}', '${anfitrion}');`);
  const sh = (abreviatura: string) =>
    uuid(
      psql(`select id from public.servicios_hospital where unidad_id = '${unidadId}'
             and abreviatura = '${abreviatura}' and quitado_en is null`),
    );
  const ort = uuid(
    psql(`select id from public.servicios_hospital where unidad_id = '${unidadId}'
           and servicio_argus_id = '${anfitrion}'`),
  );
  const uro = sh("URO");
  const cg = sh("CG");
  const gin = sh("GIN");
  const jefe = await clienteJefe(j);
  const salas: string[] = [];
  for (const [nombre, extra] of [
    ["Sala 1", { fija: ort }],
    ["Sala 2", { fija: uro }],
    ["Sala 3", {}],
    ["Sala 4", { fija: gin, ofrece_huecos: true }],
    ["Sala 5", { fija: cg }],
  ] as const) {
    const { data, error } = await jefe.schema("app").rpc("fn_guardar_sala", {
      p_sala: null as unknown as string,
      p_datos: { nombre, turnos: ["matutino", "vespertino"], ...extra },
      p_version: null as unknown as number,
    });
    expect(error).toBeNull();
    salas.push(uuid(String(data)));
  }
  const hoy = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}')`));
  const lunes = fecha(psql(`select app.lunes_de('${hoy}'::date) + 7`));
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${unidadId}', '${anfitrion}', j.id, '${lunes}'::date, daterange('${lunes}'::date, '${lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, semana) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en;`);
  return { j, unidadId, anfitrion, lunes, hoy, salas, uro, cg };
}

/** Un médico de la colegiada de ese servicio del hospital, con su PIN. */
function medico(e: Escenario, servicio: "Urología" | "Cirugía general", nombre: string) {
  const id = uuid(
    psql(`with p as (
            insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
            values ('${e.unidadId}', '${e.anfitrion}', 'colegiada_medico', '${sql(nombre)}')
            returning id, unidad_id, servicio_id, tipo)
          insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
          select id, unidad_id, servicio_id, tipo, '${servicio}' from p returning personal_id`),
  );
  darPin(id, PIN_DE_PRUEBA);
  return id;
}

async function entrarConPin(browser: Browser, e: Escenario, nombre: string, ancho = 1440) {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: ancho < 600 ? 844 : 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await abrirHospital(page, sembrarHospital(e.anfitrion));
  await elegirNombre(page, nombre, nombre.split(" ").slice(-2).join(" "));
  await escribirPin(page, PIN_DE_PRUEBA);
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/colegiada$/);
  return { ctx, page };
}

const OPERACIONES = [
  "Nefrolitotomía percutánea derecha con fragmentación por láser y colocación de catéter doble J",
  "Prostatectomía radical abierta",
  "Ureteroscopia con láser",
];
const NOMBRES = [
  "María de los Ángeles Concepción Hernández Villanueva",
  "José Guadalupe Bartolomé Chuc Canché Escalante",
  "Luis Chan",
];

/** Pendientes de un servicio sembradas directo (datos ficticios), con días de espera. */
function sembrarPendientes(
  e: Escenario,
  servicio: string,
  anotadaPor: string,
  cuantas: number,
  duracion = 90,
): string[] {
  const ids: string[] = [];
  for (let i = 0; i < cuantas; i++)
    ids.push(
      uuid(
        psql(`insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por,
                paciente_nombre, nss, agregado, edad, diagnostico_cie10, diagnostico_texto, procedimiento_cie9,
                procedimiento_texto, cirujano_nombre, duracion_min, requiere_material, material_texto,
                sangre_paquetes, sangre_tipo, creado_en)
              values ('${e.unidadId}', '${e.anfitrion}', '${servicio}', '${anotadaPor}',
                '${sql(`${NOMBRES[i % NOMBRES.length]} ${i + 1}`)}', '${nssFicticio()}', '1F1970OR', 56, 'N20.0',
                'Litiasis coraliforme derecha con hidronefrosis grado III y función renal conservada', '55.04',
                '${sql(OPERACIONES[i % OPERACIONES.length])}', 'Dr. Cirujano de Prueba Con Nombre Largo',
                ${duracion}, ${i % 2 === 0}, ${i % 2 === 0 ? "'Nefroscopio, litotriptor y fibra láser 365 µm'" : "null"},
                ${i % 3 === 0 ? 2 : "null"}, ${i % 3 === 0 ? "'O-'" : "null"}, now() - interval '${i * 9} days')
              returning id`),
      ),
    );
  return ids;
}

const pendientes = (page: Page) => page.locator("[data-pendientes]");
const cajonP = (page: Page) => page.locator("[data-seccion-pendientes]");

/**
 * Espera a que ya no se anime nada que mueva al elemento (él o un contenedor suyo: el cajón que
 * entra o sale de lado). Medirlo antes da una caja a medio camino: con el cajón recién abierto
 * (0.32 s de deslizamiento), `boundingBox()` llegó a dar x = −108 en vez de 202 y el ratón se
 * apretaba fuera del renglón: el arrastre no empezaba (la falla intermitente de la CI, 18-dic).
 */
async function quieto(el: Locator) {
  await expect
    .poll(() =>
      el.evaluate(
        (x) =>
          document
            .getAnimations()
            .filter(
              (a) =>
                a.playState !== "finished" &&
                a.effect instanceof KeyframeEffect &&
                a.effect.target instanceof Element &&
                a.effect.target.contains(x),
            ).length,
      ),
    )
    .toBe(0);
}

/** Arrastra con el ratón de un elemento a otro (el arrastre de siempre: la copia en la mano). */
async function arrastrar(page: Page, desde: Locator, hasta: Locator) {
  await desde.scrollIntoViewIfNeeded();
  await quieto(desde);
  const a = (await desde.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + 16);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 14, a.y + 30, { steps: 4 });
  await expect(page.locator(".qx-copia")).toBeVisible();
  await hasta.scrollIntoViewIfNeeded();
  const b = (await hasta.boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + Math.min(40, b.height / 2);
  await page.mouse.move(x, y, { steps: 14 });
  // El cajón se quita al sacar la tarjeta y puede estar encima del destino: se espera a que
  // termine de irse.
  await expect(cajonP(page)).not.toHaveAttribute("data-abierto", "");
  await quieto(cajonP(page));
  await page.mouse.move(x + 2, y + 2, { steps: 2 });
  await page.mouse.up();
}

test.describe("el médico de la colegiada anota sus cirugías sin fecha", () => {
  test("inicio vacío, anotar dos seguidas, editar, quitar y deshacer", async ({ browser }) => {
    const e = await sembrar();
    const nombre = `Dr. Urólogo Anota ${randomUUID().slice(0, 6)}`;
    medico(e, "Urología", nombre);
    const { ctx, page } = await entrarConPin(browser, e, nombre, 1280);
    // Vacío: la guía de tres pasos y «Anotar cirugía».
    await expect(page.locator("[data-vacio-pendientes]")).toBeVisible();
    await expect(page.locator("[data-inicio-colegiada]")).toContainText("Abrir tablero colegiado");
    expect(await colisiones(page)).toEqual([]);

    await page.locator("[data-anotar-cirugia]").first().click();
    await expect(page).toHaveURL(/\/colegiada\/anotar$/);
    const emb = page.locator("[data-embudo-pendiente]");
    const siguiente = emb.locator("[data-siguiente]");
    // Paso 1: el NSS son 10 números; el 11.º (verificador) es opcional y se comprueba; el agregado
    // mal se rechaza.
    await emb.getByLabel("Nombre completo").fill("Paciente Prueba Anotada Uno");
    await emb.getByLabel(/^NSS/).fill("980012");
    await expect(emb.locator("#qp-nss-pista")).toHaveText("6 de 10 dígitos");
    await emb.getByLabel(/^NSS/).fill("9800123456");
    await expect(emb.locator("#qp-nss-pista")).toHaveText("NSS completo");
    // 9800123456 lleva verificador 0: con un 7 no cuadra y no deja seguir.
    await emb.getByLabel(/^NSS/).fill("98001234567");
    await expect(emb.locator("#qp-nss-pista")).toHaveText(
      "El dígito verificador no coincide; revisa el número.",
    );
    await expect(siguiente).toBeDisabled();
    await expect(emb.locator("[data-falta]")).toHaveText(
      "El dígito verificador no coincide; revisa el número.",
    );
    await emb.getByLabel(/^NSS/).fill("98001234560");
    await expect(emb.locator("#qp-nss-pista")).toHaveText("Verificador correcto");
    await emb.getByLabel("Agregado").fill("1X1990");
    await expect(emb.locator("[data-pista-agregado]")).toHaveText(
      "No coincide con el formato 1M1990OR.",
    );
    await expect(siguiente).toBeDisabled();
    await expect(emb.locator("[data-falta]")).toHaveText("Falta el agregado");
    await emb.getByLabel("Agregado").fill("1F1980OR");
    const edad = Number(e.hoy.slice(0, 4)) - 1980;
    await expect(emb.getByLabel(/^Edad/)).toHaveValue(String(edad));
    await expect(emb.locator("[data-pista-agregado]")).toContainText(`${edad} años aprox.`);
    await siguiente.click();
    // Paso 2: diagnóstico y operación con los buscadores de siempre.
    await emb.locator('[data-buscador-cie="cie10"] input[role="combobox"]').fill("N20");
    await page
      .getByRole("listbox", { name: "Opciones CIE-10" })
      .getByRole("option")
      .first()
      .click();
    await emb.locator('[data-buscador-cie="cie9"] input[role="combobox"]').fill("55.04");
    await page
      .getByRole("listbox", { name: "Opciones CIE-9" })
      .locator('[data-codigo="55.04"]')
      .click({ timeout: 15_000 });
    // 1136: sin complemento no sigue; con él, sí.
    await expect(siguiente).toBeDisabled();
    await expect(emb.locator("[data-falta]")).toContainText("Falta el complemento del diagnóstico");
    await emb
      .locator('[data-buscador-cie="cie10"]')
      .getByLabel("Complemento")
      .fill("Lito renal izquierdo de prueba");
    await emb
      .locator('[data-buscador-cie="cie9"]')
      .getByLabel("Complemento")
      .fill("NLPC izquierda");
    await siguiente.click();
    // Paso 3: el cirujano es él; duración, material y sangre.
    await expect(emb.getByLabel("Cirujano")).toHaveValue(nombre);
    await emb
      .getByRole("group", { name: "Tiempo de sala" })
      .getByRole("button", { name: "1 h 30" })
      .click();
    await emb.getByText("Requiere sangre").click();
    await expect(siguiente).toBeDisabled();
    await emb
      .getByRole("group", { name: "Tipo de sangre" })
      .getByRole("button", { name: "O−" })
      .click();
    await siguiente.click();
    await expect(page.locator("[data-embudo-listo]")).toContainText("Anotada");
    await expect(page.locator("[data-embudo-listo]")).toContainText(
      "Después le asignas día y hora en el tablero colegiado",
    );
    expect(await colisiones(page)).toEqual([]);
    // Con el verificador bueno se guardan solo los 10; código y complemento (1136: obligatorio).
    expect(
      psql(`select nss || '|' || procedimiento_cie9 || '|' || coalesce(diagnostico_texto, '∅') || '|'
                   || coalesce(procedimiento_texto, '∅')
              from public.colegiada_pendientes
             where unidad_id = '${e.unidadId}' and paciente_nombre = 'Paciente Prueba Anotada Uno'`),
    ).toBe("9800123456|55.04|Lito renal izquierdo de prueba|NLPC izquierda");
    // «Anotar otra»: conserva al cirujano y cuenta las de hoy.
    await page.locator("[data-anotar-otra]").click();
    await expect(emb.locator("[data-anotadas-hoy]")).toHaveText("Llevas 1 anotada hoy");
    await emb.getByLabel("Nombre completo").fill("Paciente Prueba Anotada Dos");
    await emb.getByLabel(/^NSS/).fill(nssFicticio());
    await emb.getByLabel("Agregado").fill("2M1990ES");
    await siguiente.click();
    await emb.locator('[data-buscador-cie="cie10"] input[role="combobox"]').fill("N20");
    await page
      .getByRole("listbox", { name: "Opciones CIE-10" })
      .getByRole("option")
      .first()
      .click();
    await emb.locator('[data-buscador-cie="cie9"] input[role="combobox"]').fill("56.0");
    await page.getByRole("listbox", { name: "Opciones CIE-9" }).getByRole("option").first().click({
      timeout: 15_000,
    });
    await emb
      .locator('[data-buscador-cie="cie10"]')
      .getByLabel("Complemento")
      .fill("Lito renal derecho de prueba");
    await emb
      .locator('[data-buscador-cie="cie9"]')
      .getByLabel("Complemento")
      .fill("Ureterolitotomía de prueba");
    await siguiente.click();
    await expect(emb.getByLabel("Cirujano")).toHaveValue(nombre);
    await emb
      .getByRole("group", { name: "Tiempo de sala" })
      .getByRole("button", { name: "1 h", exact: true })
      .click();
    await siguiente.click();
    await expect(page.locator("[data-total-pendientes]")).toHaveAttribute(
      "data-total-pendientes",
      "2",
    );
    await page.getByRole("link", { name: "Volver al inicio" }).click();
    await expect(page).toHaveURL(/\/colegiada$/);
    await expect(pendientes(page).locator("[data-cuenta-pendientes]")).toHaveText("2");
    const uno = pendientes(page).locator("[data-pendiente]").filter({ hasText: "Anotada Uno" });
    await expect(uno).toContainText("2 · O−");
    expect(await colisiones(page)).toEqual([]);

    // Editar desde su detalle.
    await uno.getByRole("button", { name: /^Ver / }).click();
    await page.locator("[data-editar-pendiente]").click();
    await expect(page).toHaveURL(/editar=/);
    await page.getByLabel("Nombre completo").fill("Paciente Prueba Anotada Uno Editada");
    await page.locator("[data-siguiente]").click();
    await page.locator("[data-siguiente]").click();
    await page.locator("[data-siguiente]").click();
    await expect(page).toHaveURL(/\/colegiada$/);
    await expect(pendientes(page)).toContainText("Anotada Uno Editada");

    // Quitar con confirmación y «Deshacer».
    const dos = pendientes(page).locator("[data-pendiente]").filter({ hasText: "Anotada Dos" });
    await dos.getByRole("button", { name: /^Quitar/ }).click();
    await page.getByRole("button", { name: "Quitar", exact: true }).click();
    await expect(pendientes(page).locator("[data-cuenta-pendientes]")).toHaveText("1");
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect(pendientes(page).locator("[data-cuenta-pendientes]")).toHaveText("2");
    await ctx.close();
  });
});

test.describe("el tablero: arrastrar las pendientes", () => {
  test("su tramo (programada), disponible (propuesta), ajeno y no alcanza, regresar", async ({
    browser,
  }) => {
    const e = await sembrar();
    const nombre = `Dr. Urólogo Arrastra ${randomUUID().slice(0, 6)}`;
    const yo = medico(e, "Urología", nombre);
    const [a, b, c] = sembrarPendientes(e, e.uro, yo, 3, 90);
    // La Sala 3 (colegiada) del lunes, llena toda la mañana: ahí no alcanza.
    const jefe = await clienteJefe(e.j);
    const { data: inicio } = await jefe
      .schema("app")
      .rpc("instante_quirofano", { p_fecha: e.lunes, p_minuto: 480 });
    const { error } = await jefe.schema("app").rpc("fn_cargar_colegiada", {
      p_cirugia: {
        servicio_hospital_id: e.cg,
        paciente: "Paciente Prueba Llena La Mañana",
        nss: nssFicticio(),
        agregado: "1F1980OR",
        diagnostico_cie10: "K80.2",
        diagnostico: "Colecistitis",
        procedimiento_cie9: "51.23",
        procedimiento: "Colecistectomía",
        cirujano: "Dr. Prueba",
        duracion_min: 360,
      },
      p_sala: e.salas[2],
      p_inicio: String(inicio),
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
    const { ctx, page } = await entrarConPin(browser, e, nombre, 1440);
    await page.goto(`/colegiada/tablero?vista=semana&fecha=${e.lunes}&pendientes=1`);
    await expect(cajonP(page)).toHaveAttribute("data-abierto", "");
    await expect(page.locator("[data-boton-pendientes]")).toContainText("3");
    expect(await colisiones(page, "[data-seccion-pendientes]")).toEqual([]);
    const celda = (sala: number, turno = "matutino") =>
      page.locator(`[data-celda="${e.lunes}|${e.salas[sala]}|${turno}"]`);
    const fila = (id: string) => page.locator(`[data-pendiente-cajon="${id}"]`);
    const estado = (id: string) =>
      psql(`select c.estado || coalesce(':' || p.estado, '') from public.colegiada_pendientes c
              left join public.programaciones_quirofano p on p.id = c.programacion_id where c.id = '${id}'`);

    // A su tramo (Sala 2, fija de Urología): la hoja corta y queda programada.
    await arrastrar(page, fila(a), celda(1));
    const hoja = page.locator("[data-hoja-programar-pendiente]");
    await expect(hoja).toBeVisible();
    await expect(hoja).toContainText("Es tu tramo: queda programada sin pasar por la junta.");
    expect(await colisiones(page)).toEqual([]);
    await hoja.locator("[data-confirmar-programar]").click();
    await expect.poll(() => estado(a)).toBe("programada:programada");
    await expect(page.locator("[data-boton-pendientes]")).toContainText("2");

    // Al hueco disponible de Ginecología (Sala 4): propuesta.
    await page.locator("[data-boton-pendientes]").click();
    await expect(cajonP(page)).toHaveAttribute("data-abierto", "");
    await arrastrar(page, fila(b), celda(3));
    await expect(hoja).toContainText("queda propuesta");
    await hoja.locator("[data-confirmar-programar]").click();
    await expect.poll(() => estado(b)).toBe("programada:propuesta");

    // Al tramo de Cirugía general (no se ofrece): no.
    await page.locator("[data-boton-pendientes]").click();
    await arrastrar(page, fila(c), celda(4));
    await expect(page.getByText(/Ese tramo es de otro servicio \(Cirugía general\)/)).toBeVisible();
    await expect.poll(() => estado(c)).toBe("pendiente");
    // La mañana de la Sala 3 ya está llena: no alcanza (nada se encima).
    await expect(cajonP(page)).toHaveAttribute("data-abierto", "");
    await arrastrar(page, fila(c), celda(2));
    await expect(
      page.getByText("No alcanza el tiempo quirúrgico para esta cirugía").first(),
    ).toBeVisible();
    await expect.poll(() => estado(c)).toBe("pendiente");

    // «Regresar a mis pendientes» desde la cirugía ya acomodada.
    const prog = uuid(
      psql(`select programacion_id from public.colegiada_pendientes where id = '${a}'`),
    );
    await page.goto(`/colegiada/tablero?vista=dia&fecha=${e.lunes}`);
    await page.locator(`[data-cirugia="${prog}"]`).click();
    await page.locator("[data-regresar-pendientes]").click();
    await expect.poll(() => estado(a)).toBe("pendiente");
    await ctx.close();
  });

  test("teléfono: tocar, «Elegir hueco» y tocar el hueco", async ({ browser }) => {
    const e = await sembrar();
    const nombre = `Dra. Uróloga Toca ${randomUUID().slice(0, 6)}`;
    const yo = medico(e, "Urología", nombre);
    const [a] = sembrarPendientes(e, e.uro, yo, 1, 60);
    const { ctx, page } = await entrarConPin(browser, e, nombre, 390);
    await page.goto(`/colegiada/tablero?vista=dia&fecha=${e.lunes}`);
    await page.locator("[data-boton-pendientes]").filter({ visible: true }).click();
    await expect(cajonP(page)).toHaveAttribute("data-abierto", "");
    await page.locator(`[data-pendiente-cajon="${a}"]`).click();
    await page.locator("[data-elegir-hueco]").click();
    await expect(page.locator("[data-guia-pendiente]")).toBeVisible();
    await expect(cajonP(page)).not.toHaveAttribute("data-abierto", "");
    const hueco = page.locator(`[data-celda="${e.lunes}|${e.salas[1]}|matutino"]`);
    await hueco.scrollIntoViewIfNeeded();
    await hueco.click();
    const hoja = page.locator("[data-hoja-programar-pendiente]");
    await expect(hoja).toBeVisible();
    expect(await colisiones(page)).toEqual([]);
    await hoja.locator("[data-confirmar-programar]").click();
    await expect
      .poll(() => psql(`select estado from public.colegiada_pendientes where id = '${a}'`))
      .toBe("programada");
    await ctx.close();
  });
});

test.describe("quién ve qué", () => {
  test("mismo servicio sí, otro servicio no, el moderador consulta", async ({ browser }) => {
    const e = await sembrar();
    const n1 = `Dr. Urólogo Uno ${randomUUID().slice(0, 6)}`;
    const n2 = `Dra. Uróloga Dos ${randomUUID().slice(0, 6)}`;
    const n3 = `Dr. Cirujano General ${randomUUID().slice(0, 6)}`;
    const uno = medico(e, "Urología", n1);
    medico(e, "Urología", n2);
    medico(e, "Cirugía general", n3);
    sembrarPendientes(e, e.uro, uno, 2);
    // El otro médico de Urología ve las mismas.
    const s2 = await entrarConPin(browser, e, n2, 1280);
    await expect(pendientes(s2.page).locator("[data-cuenta-pendientes]")).toHaveText("2");
    await expect(
      s2.page
        .locator("[data-pendiente]")
        .first()
        .getByRole("link", { name: /^Editar/ }),
    ).toBeVisible();
    await s2.ctx.close();
    // El de Cirugía general no.
    const s3 = await entrarConPin(browser, e, n3, 1280);
    await expect(s3.page.locator("[data-vacio-pendientes]")).toBeVisible();
    await s3.ctx.close();
    // El moderador (el jefe del anfitrión) las ve en su tablero, sin editar ni arrastrar.
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill(e.j.correo);
    await page.getByLabel("Contraseña").fill(e.j.contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
    await page.goto(`/quirofano/colegiada?vista=semana&fecha=${e.lunes}`);
    await page.locator("[data-boton-pendientes]").click();
    await expect(cajonP(page)).toHaveAttribute("data-abierto", "");
    await expect(cajonP(page)).toContainText("Urología · 2");
    await expect(cajonP(page).locator("[data-arrastre]")).toHaveCount(0);
    await cajonP(page).locator("[data-pendiente-cajon]").first().click();
    await expect(page.locator("[data-detalle-pendiente]")).toBeVisible();
    await expect(page.locator("[data-editar-pendiente]")).toHaveCount(0);
    await expect(page.locator("[data-quitar-pendiente]")).toHaveCount(0);
    expect(await colisiones(page)).toEqual([]);
    await ctx.close();
  });
});

test.describe("cero colisiones con datos pesados", () => {
  test.setTimeout(900_000);

  test("inicio, embudo y tablero: 390, 820, 1280 y 1440, claro y oscuro", async ({ browser }) => {
    const e = await sembrar();
    const nombre = `Dr. Bartolomé Eustaquio Hernández de la Concepción ${randomUUID().slice(0, 4)}`;
    const yo = medico(e, "Urología", nombre);
    sembrarPendientes(e, e.uro, yo, 9);
    const { ctx, page } = await entrarConPin(browser, e, nombre, 1440);
    // Algo de Urología ya en el tablero (su tramo y una propuesta), cargado por el moderador.
    const jefe = await clienteJefe(e.j);
    for (const [sala, minuto, paciente] of [
      [e.salas[1], 480, NOMBRES[0]],
      [e.salas[2], 600, NOMBRES[1]],
    ] as const) {
      const { data: inicio } = await jefe
        .schema("app")
        .rpc("instante_quirofano", { p_fecha: e.lunes, p_minuto: minuto });
      const { error } = await jefe.schema("app").rpc("fn_cargar_colegiada", {
        p_cirugia: {
          servicio_hospital_id: e.uro,
          paciente,
          nss: nssFicticio(),
          agregado: "1F1980OR",
          diagnostico_cie10: "N20.0",
          diagnostico: "Litiasis renal",
          procedimiento_cie9: "55.04",
          procedimiento: OPERACIONES[0],
          cirujano: "Dr. Prueba",
          duracion_min: 120,
        },
        p_sala: sala,
        p_inicio: String(inicio),
        p_clave: randomUUID(),
      });
      expect(error).toBeNull();
    }
    for (const ancho of [390, 820, 1280, 1440])
      for (const tema of ["light", "dark"] as const) {
        await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
        await page.emulateMedia({ colorScheme: tema });
        const donde = `${ancho} · ${tema}`;
        await page.goto("/colegiada");
        await expect(pendientes(page)).toBeVisible();
        expect(await colisiones(page), `inicio · ${donde}`).toEqual([]);
        const ancha = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        );
        expect(ancha, `inicio a lo ancho · ${donde}`).toBe(false);
        await page.goto("/colegiada/anotar");
        await expect(page.locator("[data-embudo-pendiente]")).toBeVisible();
        await page.getByLabel("Nombre completo").fill(NOMBRES[0]);
        await page.getByLabel(/^NSS/).fill("9800123456");
        await page.getByLabel("Agregado").fill("1F19");
        expect(await colisiones(page), `embudo · ${donde}`).toEqual([]);
        await page.goto(`/colegiada/tablero?vista=semana&fecha=${e.lunes}&pendientes=1`);
        await expect(cajonP(page)).toHaveAttribute("data-abierto", "");
        await page.waitForTimeout(380);
        expect(await colisiones(page, "[data-seccion-pendientes]"), `cajón · ${donde}`).toEqual([]);
        const barra = await page.evaluate(() => {
          const w = document.documentElement.clientWidth;
          return [...document.querySelectorAll<HTMLElement>(".qy-barra button, .qy-barra a")]
            .filter((x) => {
              const r = x.getBoundingClientRect();
              return r.width > 2 && (r.right > w + 1 || r.left < -1);
            })
            .map((x) => x.textContent?.trim().slice(0, 30));
        });
        expect(barra, `barra · ${donde}`).toEqual([]);
      }
    await ctx.close();
  });
});

// Acceso: «Mi acceso» en una sola fila al final de /colegiada (sin el saludo ni las listas), y lo
// que abre. Capturas a 390 y 1280, claro y oscuro, solo con CAPTURAS_ACCESO=1.
test.describe("la fila «Mi acceso» de la colegiada", () => {
  test.skip(!process.env.CAPTURAS_ACCESO, "Solo con CAPTURAS_ACCESO=1");

  test("capturas de /colegiada a 390 y 1280, claro y oscuro", async ({ browser }) => {
    const raiz = resolve("docs/especificacion/origen/capturas/acceso-registro");
    const e = await sembrar();
    const nombre = `Dra. Ximena Chablé Uicab ${randomUUID().slice(0, 4)}`;
    const yo = medico(e, "Urología", nombre);
    sembrarPendientes(e, e.uro, yo, 2);
    const { ctx, page } = await entrarConPin(browser, e, nombre, 390);
    for (const ancho of [390, 1280])
      for (const tema of ["light", "dark"] as const) {
        await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 860 });
        await page.emulateMedia({ colorScheme: tema });
        const donde = `${ancho} · ${tema}`;
        await page.goto("/colegiada");
        await expect(pendientes(page)).toBeVisible();
        await expect(page.getByRole("heading", { name: /^Hola, / })).toHaveCount(0);
        // Una sola «Mi acceso»: la del inicio del médico (Quirófano); la de Acceso no se pinta.
        const fila = page.getByRole("link", { name: /^Mi acceso/ });
        await expect(fila).toHaveCount(1);
        await expect(fila).toHaveAttribute("data-mi-acceso", "");
        await expect(fila).toHaveAttribute("href", "/colegiada/mi-acceso");
        expect((await fila.boundingBox())!.height, donde).toBeGreaterThanOrEqual(44);
        expect(await colisiones(page), donde).toEqual([]);
        await page.waitForTimeout(400);
        await guardarCaptura(
          page,
          `${raiz}/app3-colegiada-${ancho}-${tema === "light" ? "claro" : "oscuro"}`,
        );
      }
    // Lleva al detalle y se puede volver.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/colegiada");
    await page.getByRole("link", { name: /^Mi acceso/ }).click();
    await expect(page).toHaveURL(/\/colegiada\/mi-acceso$/);
    await expect(page.getByRole("button", { name: "Cambiar mi PIN" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /^Mis equipos · / })).toBeVisible();
    expect(await colisiones(page), "detalle").toEqual([]);
    await page.waitForTimeout(400);
    await guardarCaptura(page, `${raiz}/app3-colegiada-detalle-390-claro`);
    await page.getByRole("link", { name: "Colegiada", exact: true }).click();
    await expect(page).toHaveURL(/\/colegiada$/);
    await expect(pendientes(page)).toBeVisible();
    await ctx.close();
  });
});
