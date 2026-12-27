import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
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
import { cajaVisible } from "./apoyo/caja-visible";

/**
 * E4K · Las cirugías pendientes del médico de la colegiada (maqueta aceptada por Ángel el
 * 17-dic-2026, «Mis cirugías, colegiada»; base 1121).
 *  1. Inicio vacío con la guía; «Anotar cirugía» dos veces seguidas con «Anotar otra» (NSS de 10 y
 *     agregado que se rechazan; la edad sale sola); verlas; editar; quitar y «Deshacer».
 *  2. La mesa de la colegiada (sustituye al tablero por horas): tocar un «+» de su sala y elegir la
 *     pendiente la aparta; en la sala de otro servicio no hay «+»; sin protocolo no se aparta;
 *     «Liberar espacio» la regresa a sus pendientes.
 *  3. Teléfono: «+» → su cola → tocarla la aparta.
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
  const gin = sh("GyO");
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
  // Desde 1186 la sala fija ya no cierra la mesa a los demás: la Sala 5 es solo de Cirugía general
  // por sus chips («Servicios que pueden usarla»), como la guardaría la configuración.
  psql(`update public.salas set admite = 'lista' where id = '${salas[4]}';
        insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
        values ('${unidadId}', '${anfitrion}', '${salas[4]}', '${cg}');`);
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
  // En el teléfono el médico entra directo a la mesa (e2e/mesa-telefono); aquí se empieza en su inicio.
  await ctx.addInitScript(() => {
    if (location.origin !== "null") sessionStorage.setItem("colegiada:mesa-abierta", "1");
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

test.describe("el médico de la colegiada anota sus cirugías sin fecha", () => {
  test("inicio vacío, anotar dos seguidas, editar, quitar y deshacer", async ({ browser }) => {
    const e = await sembrar();
    const nombre = `Dr. Urólogo Anota ${randomUUID().slice(0, 6)}`;
    medico(e, "Urología", nombre);
    const { ctx, page } = await entrarConPin(browser, e, nombre, 1280);
    // Vacío: la guía de tres pasos y «Anotar cirugía».
    await expect(page.locator("[data-vacio-pendientes]")).toBeVisible();
    await expect(page.locator("[data-inicio-colegiada]")).toContainText(
      "Abrir la mesa de la colegiada",
    );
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
    // 1244: de dónde sale el paciente (un toque; en cama, además su número).
    await expect(emb.locator("[data-falta]")).toHaveText("Falta cama o externo");
    await emb.getByRole("button", { name: "En cama" }).click();
    await expect(emb.locator("[data-falta]")).toHaveText("Falta la cama");
    await emb.getByLabel("Número de cama").fill("218");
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
      "Después le apartas un espacio en la mesa de la colegiada",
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
    // El foco llega un momento después: escribir antes mandaba el NSS al nombre.
    await expect(emb.getByLabel("Nombre completo")).toBeFocused();
    await emb.getByLabel("Nombre completo").fill("Paciente Prueba Anotada Dos");
    await emb.getByLabel(/^NSS/).fill(nssFicticio());
    await emb.getByLabel("Agregado").fill("2M1990ES");
    await emb.getByRole("button", { name: "Externo" }).click();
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
      .fill("Lito renal de prueba");
    await emb
      .locator('[data-buscador-cie="cie9"]')
      .getByLabel("Complemento")
      .fill("Ureterolitotomía de prueba");
    // El lado: se avisa, sin detener, y escrito en cualquiera de los dos ya no falta.
    await expect(emb.locator('[data-aviso-lado="falta"]')).toBeVisible();
    await expect(siguiente).toBeEnabled();
    await emb
      .locator('[data-buscador-cie="cie10"]')
      .getByLabel("Complemento")
      .fill("Lito renal derecho de prueba");
    await expect(emb.locator("[data-aviso-lado]")).toHaveCount(0);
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

/** Protocolo palomeado (servicio sin Piso): sin él, la pendiente no se aparta. */
function protocoloListo(e: Escenario, ids: string[], servicio: string) {
  for (const id of ids)
    psql(`insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, vpo, vpa, labs)
          values ('${e.unidadId}', '${e.anfitrion}', 'pendiente', '${id}', '${servicio}', true, true, true)`);
}

const estadoPendiente = (id: string) =>
  psql(`select c.estado || coalesce(':' || p.estado, '') from public.colegiada_pendientes c
          left join public.programaciones_quirofano p on p.id = c.programacion_id and p.liberada_en is null
         where c.id = '${id}'`);

test.describe("la mesa: apartar las pendientes", () => {
  test("su sala (un toque), sala de otro servicio sin «+», sin protocolo no, liberar", async ({
    browser,
  }) => {
    const e = await sembrar();
    const nombre = `Dr. Urólogo Aparta ${randomUUID().slice(0, 6)}`;
    const yo = medico(e, "Urología", nombre);
    const [a, b, c] = sembrarPendientes(e, e.uro, yo, 3, 90);
    protocoloListo(e, [a, b], e.uro);
    const { ctx, page } = await entrarConPin(browser, e, nombre, 1440);
    await page.goto(`/colegiada/tablero?vista=dia&dia=${e.lunes}`);
    // A 1440 «Mi cola» va en la tira: se abre encima de la mesa.
    await page.locator("[data-mesa-abrir-cola]").click();
    await expect(page.getByRole("heading", { name: "Mi cola" })).toBeVisible();
    // Sin protocolo: en su cola dice qué falta.
    await expect(page.locator(".mesa-izq [data-falta]").first()).toContainText("Falta:");
    expect(await colisiones(page, "[data-mesa]")).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-mesa-cajon][data-abierto]")).toHaveCount(0);
    const mas = (sala: string) =>
      page.locator(`button[data-libre][aria-label^="${sala}, "]`).first();
    // La Sala 5 solo la usa Cirugía general (sus chips): no hay «+» que tocar.
    await expect(
      page.locator(`[data-libre][data-tenue][aria-label^="Sala 5, "]`).first(),
    ).toBeVisible();
    // Su Sala 2 (fija de Urología): tocar el «+» y la pendiente, un paso.
    await mas("Sala 2").click();
    const hoja = page.getByRole("dialog");
    await expect(hoja.getByText(/Protocolo incompleto: falta/)).toBeVisible();
    await hoja.locator("li[data-tono='ok'] button.mesa-eli-t").first().click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator('[data-chip][data-servicio="URO"]')).toHaveCount(1);
    // La que eligió (la primera lista de su cola) queda con lugar; la sin protocolo, no.
    const apartadas = () =>
      [a, b].filter((x) => estadoPendiente(x).startsWith("programada:")).join(",");
    await expect.poll(apartadas).not.toBe("");
    const elegida = apartadas();
    expect(elegida.split(",")).toHaveLength(1);
    expect(estadoPendiente(c)).toBe("pendiente");
    // «Liberar espacio» desde su ficha: regresa a sus pendientes.
    await page.locator('[data-chip][data-servicio="URO"]').first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Liberar espacio" }).click();
    await page.getByRole("button", { name: "Liberar", exact: true }).click();
    await expect.poll(() => estadoPendiente(elegida)).toBe("pendiente");
    await expect(page.locator('[data-chip][data-servicio="URO"]')).toHaveCount(0);
    await ctx.close();
  });

  test("teléfono: tocar el «+» y la pendiente", async ({ browser }) => {
    const e = await sembrar();
    const nombre = `Dra. Uróloga Toca ${randomUUID().slice(0, 6)}`;
    const yo = medico(e, "Urología", nombre);
    const [a] = sembrarPendientes(e, e.uro, yo, 1, 60);
    protocoloListo(e, [a], e.uro);
    const { ctx, page } = await entrarConPin(browser, e, nombre, 390);
    await page.goto(`/colegiada/tablero?semana=${e.lunes}`);
    await page
      .locator(`[data-qt-celda="${e.salas[1]}|${e.lunes}|matutino"] [data-tipo="mas"]`)
      .click();
    const hoja = page.locator("[data-hoja-cola]");
    await expect(hoja).toBeVisible();
    expect(await colisiones(page)).toEqual([]);
    await hoja.locator(`[data-item-cola="${a}"]`).click();
    await expect(hoja).toBeHidden();
    await expect.poll(() => estadoPendiente(a)).toMatch(/^programada:/);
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
    // El moderador (el jefe del anfitrión) las ve en la cola de Urología de la mesa, sin editar.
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
    await page.goto(`/quirofano/colegiada?vista=semana&semana=${e.lunes}`);
    await page.getByRole("button", { name: "Urología: 2 en cola" }).click();
    await expect(page.locator(".mesa-izq .mesa-qi")).toHaveCount(2);
    await page.getByRole("button", { name: "Detalle y requisitos" }).first().click();
    await expect(page.locator("[data-mesa-hoja='detalle']")).toBeVisible();
    await expect(page.locator("[data-editar-pendiente]")).toHaveCount(0);
    await expect(page.locator("[data-quitar-pendiente]")).toHaveCount(0);
    expect(await colisiones(page)).toEqual([]);
    await ctx.close();
  });
});

test.describe("cero colisiones con datos pesados", () => {
  test.setTimeout(900_000);

  test("inicio, embudo y mesa: 390, 820, 1280 y 1440, claro y oscuro", async ({ browser }) => {
    const e = await sembrar();
    const nombre = `Dr. Bartolomé Eustaquio Hernández de la Concepción ${randomUUID().slice(0, 4)}`;
    const yo = medico(e, "Urología", nombre);
    sembrarPendientes(e, e.uro, yo, 9);
    const { ctx, page } = await entrarConPin(browser, e, nombre, 1440);
    // Algo de Urología ya en la mesa (su sala y una colegiada), cargado por el moderador.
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
        await page.goto(`/colegiada/tablero?semana=${e.lunes}`);
        await expect(page.locator("[data-mesa], [data-mesa-telefono]").first()).toBeVisible();
        await page.waitForTimeout(380);
        expect(await colisiones(page), `mesa · ${donde}`).toEqual([]);
        const lado = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        );
        expect(lado, `mesa a lo ancho · ${donde}`).toBe(false);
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
        expect((await cajaVisible(fila)).height, donde).toBeGreaterThanOrEqual(44);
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
