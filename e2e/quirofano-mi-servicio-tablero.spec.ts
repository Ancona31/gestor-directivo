import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { guardarCaptura } from "./apoyo/captura";
import { colisiones } from "./apoyo/colisiones";
import { elegirOperacionEnLaHoja } from "./apoyo/mi-servicio";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import {
  clienteAnonimo,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * QY · «Mi servicio» con el tablero al frente (maqueta aprobada
 * docs/maquetas/quirofano-mi-servicio-tablero.html). El jefe, 11 dic: «el tablero de programación es
 * lo que debe mandar… "Por programar" debe ser un botón discreto… cero colisiones».
 *  1. El tablero llena el panel: una sola barra arriba; «Por programar» es un cajón que se abre, se
 *     oculta y se quita solo al sacar a un paciente; urgencias y «sin cierre», botones con su hoja.
 *  2. Programar PARA HOY desde la cola, de punta a punta (arrastre → hoja → base); un día que ya
 *     pasó se ve apagado y no recibe («Ese día ya pasó»); tocar al paciente y luego el turno.
 *  3. Cero colisiones con datos pesados (nombres y diagnósticos largos, tres cirugías en un turno,
 *     sangre, material, cambió tras publicar y festivo a la vez) a 1440, 1280, 1024, 820, 390 y 320,
 *     claro y oscuro, jefe, médico de base y residente, cajón cerrado y abierto, Semana y Día,
 *     recorriendo TODO el tablero (de lado y hacia abajo).
 * Datos ficticios. Nada depende de la hora del día: se programa en el nocturno de hoy (abierto toda
 * la tarde-noche) y lo demás mañana o en adelante.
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
const nssFicticio = () => `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

interface Escenario {
  j: Jefatura;
  servicioId: string;
  unidadId: string;
  salaId: string;
  hoy: string;
  ayer: string;
  manana: string;
  s: Parameters<typeof pacienteEn>[0];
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

/** Jefe con su servicio, el quirófano estrenado y su sala fija (tres turnos y fin de semana). */
async function sembrar(): Promise<Escenario> {
  const j = await sembrarJefatura();
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
        select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
  const salaId = uuid(
    psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                    fija_servicio_hospital_id, ofrece_huecos)
          select '${unidadId}', '${servicioId}', 'Sala 1', '{matutino,vespertino,nocturno}', true, h.id, false
            from public.servicios_hospital h
           where h.unidad_id = '${unidadId}' and h.servicio_argus_id = '${servicioId}' and h.quitado_en is null
          returning id`),
  );
  const hoy = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}')`));
  const medicos = await Promise.all(
    j.medicos.map(async (nombre) => ({ id: await idDe(servicioId, nombre), nombre })),
  );
  return {
    j,
    servicioId,
    unidadId,
    salaId,
    hoy,
    ayer: fecha(psql(`select '${hoy}'::date - 1`)),
    manana: fecha(psql(`select '${hoy}'::date + 1`)),
    s: { servicioId, unidadId, residente: j.residente, medicos, sufijo: randomUUID().slice(0, 6) },
  };
}

async function pacienteListo(e: Escenario, nombre: string, cama: string): Promise<string> {
  const { estanciaId } = await pacienteEn(e.s, {
    nombre,
    cama,
    protocolo: true,
    ingresoHaceHoras: 30,
  });
  await completarProtocolo(e.s, estanciaId);
  return uuid(estanciaId);
}

const LARGOS = [
  {
    nombre: "María de los Ángeles Concepción Hernández Villanueva",
    dx: "Fractura conminuta intraarticular de radio distal derecho con desplazamiento dorsal",
    cx: "Reducción abierta y fijación interna con placa volar bloqueada de ángulo variable",
  },
  {
    nombre: "José Guadalupe Bartolomé Chuc Canché Escalante",
    dx: "Fractura intertrocantérica inestable de cadera izquierda en paciente anticoagulado",
    cx: "Osteosíntesis con clavo cefalomedular largo y tornillo de compresión",
  },
  {
    nombre: "Ana Sofía Guadalupe Pech Tzuc de la Cruz Montalvo",
    dx: "Lesión completa del ligamento cruzado anterior con ruptura del menisco medial",
    cx: "Reconstrucción artroscópica con injerto autólogo de isquiotibiales",
  },
];

/**
 * Datos pesados: tres cirugías de consulta externa en el MISMO turno (matutino de mañana) con
 * nombres y diagnósticos largos, cada una con material pedido, incapacidad por riesgo de trabajo de
 * más de 100 días y sangre; mañana es festivo; se publica y luego se mueve una (cambió tras
 * publicar). Una más en el vespertino de hoy. En la cola, un paciente de Piso listo y otro de
 * consulta externa con nombre largo.
 */
async function sembrarPesados(e: Escenario) {
  const medico = await dispositivoDe(e.servicioId, e.j.medicos[0]);
  const jefe = await clienteJefe(e.j);
  const hace = (n: number) => fecha(psql(`select '${e.hoy}'::date - ${n}`));
  const solicitar = async (nombre: string, dx: string, cx: string) => {
    const { data, error } = await medico.schema("app").rpc("fn_solicitar_externa", {
      p_paciente: { nss: nssFicticio(), agregado: "1M1980OR", nombre, edad: 47 },
      p_cirugia: {
        diagnostico_cie10: "S52.5",
        diagnostico_texto: dx,
        procedimiento_cie9: "79.32",
        procedimiento_texto: cx,
        prioritaria: false,
        ruta: "ambulatoria",
      },
      p_protocolo: {
        laboratorios: { ok: true, fecha: hace(5) },
        vpo: { ok: true, fecha: hace(5) },
        vpa: { ok: true, fecha: hace(5) },
      },
      p_incapacidad: { tiene: true, tipo: "riesgo_trabajo", inicio: hace(140) },
      p_material: { requiere: true, texto: "Placa bloqueada de ángulo variable y tornillos" },
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
    return uuid(
      psql(`select cirugia_id from public.solicitudes_externa where id = '${uuid(String(data))}'`),
    );
  };
  const programar = async (cirugia: string, dia: string, minuto: number, duracion: number) => {
    const { data: inicio } = await jefe
      .schema("app")
      .rpc("instante_quirofano", { p_fecha: dia, p_minuto: minuto });
    const { data, error } = await jefe.schema("app").rpc("fn_programar", {
      p_cirugia: cirugia,
      p_estancia: null as unknown as string,
      p_sala: e.salaId,
      p_inicio: String(inicio),
      p_duracion_min: duracion,
      p_sangre: { paquetes: 2, tipo: "O-" } as unknown as string,
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
    return uuid(String((data as { programacion_id: string }).programacion_id));
  };
  const suf = e.s.sufijo;
  const progs: string[] = [];
  for (const [i, x] of LARGOS.entries()) {
    const c = await solicitar(`${x.nombre} ${suf}`, x.dx, x.cx);
    progs.push(await programar(c, e.manana, [480, 615, 750][i], i === 2 ? 60 : 90));
  }
  // Una de hoy, en el vespertino.
  const hoyC = await solicitar(`Paciente Prueba Tarde ${suf}`, LARGOS[0].dx, LARGOS[0].cx);
  await programar(hoyC, e.hoy, 840, 60);
  // Mañana es festivo; se publica y luego se mueve la tercera 15 min: «cambió tras publicar».
  psql(`insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
        values ('${e.unidadId}', '${e.servicioId}', '${e.manana}', 'Día de prueba con nombre largo', 'agregado')`);
  const { error: ePub } = await jefe.schema("app").rpc("fn_publicar_dia", { p_fecha: e.manana });
  expect(ePub).toBeNull();
  const { data: nuevo } = await jefe
    .schema("app")
    .rpc("instante_quirofano", { p_fecha: e.manana, p_minuto: 765 });
  const { error: eMov } = await jefe.schema("app").rpc("fn_mover_programacion", {
    p_programacion: progs[2],
    p_sala: e.salaId,
    p_inicio: String(nuevo),
    p_version: null as unknown as number,
  });
  expect(eMov).toBeNull();
  // En la cola: uno de Piso listo y uno de consulta externa con nombre largo.
  const piso = await pacienteListo(e, `Paciente Prueba Hoy Mismo ${suf}`, "421");
  await solicitar(
    `Bartolomé Eustaquio Hernández de la Concepción ${suf}`,
    LARGOS[2].dx,
    LARGOS[2].cx,
  );
  return { piso };
}

/** Datos normales: una o dos cirugías por turno, nombres comunes, sin etiquetas de más. */
async function sembrarNormales(e: Escenario) {
  const medico = await dispositivoDe(e.servicioId, e.j.medicos[0]);
  const jefe = await clienteJefe(e.j);
  const hace = (n: number) => fecha(psql(`select '${e.hoy}'::date - ${n}`));
  const nombres = ["Ana Pech", "Luis Chan", "Rosa May", "Pedro Uc", "Elena Ku", "Jorge Can"];
  let k = 0;
  for (let d = 0; d < 5; d++) {
    const dia = fecha(psql(`select '${e.hoy}'::date + ${d}`));
    for (const [minuto, dur] of d % 2
      ? [
          [480, 90],
          [840, 120],
        ]
      : [
          [480, 90],
          [630, 90],
          [900, 60],
        ]) {
      const { data, error } = await medico.schema("app").rpc("fn_solicitar_externa", {
        p_paciente: {
          nss: nssFicticio(),
          agregado: "1M1980OR",
          nombre: `${nombres[k++ % 6]} Prueba`,
          edad: 40,
        },
        p_cirugia: {
          diagnostico_cie10: "S52.5",
          diagnostico_texto: "Fractura de radio distal",
          procedimiento_cie9: "79.32",
          procedimiento_texto: "RAFI de radio",
          prioritaria: false,
          ruta: "ambulatoria",
        },
        p_protocolo: {
          laboratorios: { ok: true, fecha: hace(5) },
          vpo: { ok: true, fecha: hace(5) },
          vpa: { ok: true, fecha: hace(5) },
        },
        p_incapacidad: { tiene: false },
        p_material: { requiere: false },
        p_clave: randomUUID(),
      });
      expect(error).toBeNull();
      const cirugia = uuid(
        psql(
          `select cirugia_id from public.solicitudes_externa where id = '${uuid(String(data))}'`,
        ),
      );
      const { data: inicio } = await jefe
        .schema("app")
        .rpc("instante_quirofano", { p_fecha: dia, p_minuto: minuto });
      const { error: e2 } = await jefe.schema("app").rpc("fn_programar", {
        p_cirugia: cirugia,
        p_estancia: null as unknown as string,
        p_sala: e.salaId,
        p_inicio: String(inicio),
        p_duracion_min: dur,
        p_clave: randomUUID(),
      });
      expect(e2).toBeNull();
    }
  }
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.context().clearCookies();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

async function entrarComo(page: Page, j: Jefatura, nombre: string) {
  await page.context().clearCookies();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}

const tablero = (page: Page) => page.locator("[data-tablero]");
const cajon = (page: Page) => page.locator("[data-cajon]");
const botonCola = (page: Page) => page.locator("[data-boton-por-programar]");

/** Arrastre con ratón de `desde` a `hasta` (el destino se busca cuando el cajón ya se quitó). */
async function arrastrar(page: Page, desde: string, hasta: string) {
  // El cajón termina de entrar (se desliza 0.32 s) antes de medir el renglón.
  await page.waitForTimeout(450);
  const a = (await page.locator(desde).boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + Math.min(a.height / 2, 24));
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 14, a.y + 20, { steps: 4 });
  // Fuera del cajón: se quita solo y deja libre el tablero.
  await page.mouse.move(a.x + a.width + 80, a.y + 40, { steps: 8 });
  await expect(page.locator(".qx-copia")).toBeVisible();
  await expect(cajon(page)).not.toHaveAttribute("data-abierto", "");
  const destino = page.locator(hasta);
  // Se apunta a su primer hueco «Libre» (la celda del día puede ser más alta que la ventana).
  const blanco = (await destino.locator("[data-hueco]").count())
    ? destino.locator("[data-hueco]").first()
    : destino;
  await blanco.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
  // El centro de lo que se ve de él (lejos de los bordes, donde el tablero se desplaza solo).
  const b = (await blanco.boundingBox())!;
  const t = (await tablero(page).boundingBox())!;
  const y = Math.min(Math.max(b.y + b.height / 2, t.y + 90), t.y + t.height - 70);
  await page.mouse.move(b.x + b.width / 2, y, { steps: 14 });
  await expect(destino).toHaveAttribute("data-encima", "ok");
  await page.mouse.up();
}

test.describe("el tablero manda (computadora, el jefe)", () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test("una barra, el tablero a todo lo ancho y alto, el cajón y programar para hoy", async ({
    page,
  }) => {
    const e = await sembrar();
    const { piso } = await sembrarPesados(e);
    await entrarJefe(page, e.j);
    await page.goto("/quirofano");
    await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
    await expect(tablero(page)).toBeVisible();
    // En la computadora la colegiada está en la barra lateral: sin botón repetido.
    await expect(page.locator("[data-boton-colegiada]")).toHaveCount(0);

    // El tablero llena el panel: ocupa casi todo el alto de la ventana y la página no se desplaza.
    const caja = (await tablero(page).boundingBox())!;
    expect(caja.height).toBeGreaterThan(860 * 0.72);
    expect(caja.width).toBeGreaterThan(1280 - 252 - 60);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(
      861,
    );
    // Sin la tarjeta grande de urgencias ni los botones duplicados de la consulta externa.
    await expect(page.locator("[data-urgencias-guardia]")).toBeHidden();
    await expect(page.locator("[data-acciones-externa]")).toHaveCount(0);
    // Abre en la semana de hoy, con hoy a la vista y resaltado; ayer, apagado (si está en ella).
    const colHoy = page.locator(`[data-col-dia="${e.hoy}"]`);
    if (
      (await page.locator(`[data-col-dia]`).count()) &&
      new Date(`${e.hoy}T12:00:00Z`).getUTCDay()
    )
      await expect(colHoy).toBeInViewport();
    if (await page.locator(`[data-col-dia="${e.hoy}"]`).count())
      await expect(colHoy).toHaveAttribute("data-hoy", "");
    if (await page.locator(`[data-col-dia="${e.ayer}"]`).count())
      await expect(page.locator(`[data-col-dia="${e.ayer}"]`)).toHaveAttribute("data-pasado", "");

    // «Por programar»: cerrado de entrada; se abre, se oculta y vuelve a abrirse.
    await expect(cajon(page)).not.toHaveAttribute("data-abierto", "");
    await botonCola(page).click();
    await expect(cajon(page)).toHaveAttribute("data-abierto", "");
    await expect(cajon(page).getByRole("group", { name: "Cola", exact: true })).toBeVisible();
    await cajon(page).locator("[data-ocultar-cajon]").click();
    await expect(cajon(page)).not.toHaveAttribute("data-abierto", "");
    await botonCola(page).click();
    await expect(cajon(page).locator(`[data-fila-cola="${piso}"]`)).toBeVisible();

    // Programar PARA HOY (decisión del jefe): del cajón al nocturno de hoy, de punta a punta.
    await page.goto(`/quirofano?vista=dia&fecha=${e.hoy}`);
    await botonCola(page).click();
    await arrastrar(
      page,
      `[data-cajon] [data-fila-cola="${piso}"]`,
      `[data-celda="${e.hoy}|${e.salaId}|nocturno"]`,
    );
    const hoja = page.getByRole("dialog", { name: "Programar" });
    await expect(hoja).toBeVisible();
    // 1138: aún sin el código de su operación: la hoja lo pide antes de dar fecha.
    await elegirOperacionEnLaHoja(hoja);
    await hoja
      .getByRole("group", { name: "Tiempo de sala" })
      .getByRole("button", { name: "1 h", exact: true })
      .click();
    await hoja.getByRole("button", { name: "Programar", exact: true }).click();
    await expect(hoja).toBeHidden();
    await expect
      .poll(() =>
        psql(`select p.fecha from public.cirugias c
                join public.programaciones_quirofano p on p.id = c.programacion_actual_id
               where c.estancia_id = '${piso}'`),
      )
      .toBe(e.hoy);
    await expect(
      page.locator(`[data-celda="${e.hoy}|${e.salaId}|nocturno"] .qx-cx`, {
        hasText: "Paciente Prueba Hoy Mismo",
      }),
    ).toBeVisible();

    // Un día que ya pasó: apagado y no recibe. Tocar al paciente y luego el turno de ayer.
    await page.goto(`/quirofano?vista=dia&fecha=${e.ayer}`);
    await expect(page.locator(`[data-celda^="${e.ayer}|"]`).first()).toHaveAttribute(
      "data-pasado",
      "",
    );
    await botonCola(page).click();
    await cajon(page)
      .getByRole("button", { name: /^Externa/ })
      .click();
    await cajon(page).locator("[data-fila-cola]").first().click();
    await expect(page.getByText(/Toca un turno para/)).toBeVisible();
    await page.locator(`[data-celda="${e.ayer}|${e.salaId}|vespertino"]`).click();
    await expect(
      page.getByRole("status").getByText("Ese día ya pasó. No se programó."),
    ).toBeVisible();
    // Ningún texto de la app dice «de mañana en adelante».
    await expect(page.getByText(/de mañana en adelante/)).toHaveCount(0);
  });
});

test.describe("tocar al paciente y luego el turno (teléfono, el jefe)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("«Por programar» y «Urgencias» flotan abajo; el cajón sube; tocar y elegir el turno", async ({
    page,
  }) => {
    const e = await sembrar();
    await sembrarPesados(e);
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano?vista=dia&fecha=${e.manana}`);
    const flotantes = page.locator(".qy-flotantes");
    await expect(flotantes.locator("[data-boton-por-programar]")).toBeVisible();
    await expect(flotantes.locator("[data-boton-urgencias]")).toBeVisible();
    // El jefe llega a la colegiada desde aquí (en el teléfono no hay otra entrada), en el mismo
    // renglón que los otros dos.
    const colegiada = flotantes.locator("[data-boton-colegiada]");
    await expect(colegiada).toBeVisible();
    await expect(colegiada).toHaveAttribute("href", "/quirofano/colegiada");
    const renglones = await flotantes
      .locator(".qy-pill")
      .evaluateAll((xs) => new Set(xs.map((x) => Math.round(x.getBoundingClientRect().top))).size);
    expect(renglones).toBe(1);
    expect(await colisiones(page, ".qy-flotantes")).toEqual([]);
    // El tablero ocupa la pantalla (menos la barra de arriba y las pestañas).
    expect((await tablero(page).boundingBox())!.height).toBeGreaterThan(844 * 0.55);
    await flotantes.locator("[data-boton-por-programar]").tap();
    await expect(cajon(page)).toHaveAttribute("data-abierto", "");
    await cajon(page)
      .getByRole("button", { name: /^Externa/ })
      .tap();
    await cajon(page).locator("[data-fila-cola]").first().tap();
    await expect(cajon(page)).not.toHaveAttribute("data-abierto", "");
    await expect(page.getByText(/Toca un turno para/)).toBeVisible();
    const hueco = page.locator(`[data-celda="${e.manana}|${e.salaId}|vespertino"] [data-hueco]`);
    await hueco.first().scrollIntoViewIfNeeded();
    await hueco.first().tap();
    await expect(page.getByRole("dialog", { name: "Programar" })).toBeVisible();
    await page.goto(`/quirofano?vista=dia&fecha=${e.manana}`);
    await page.locator(".qy-flotantes [data-boton-colegiada]").tap();
    await expect(page).toHaveURL(/\/quirofano\/colegiada/);
    await expect(page.getByRole("heading", { level: 1, name: "Colegiada" })).toBeVisible();
  });
});

/* ── Cero colisiones, recorriendo TODO el tablero ─────────────────────────────────────────────── */

/** Lo que el marco recorta a propósito (es de Acceso, no de Quirófano; anotado en I4). */
async function filtroMarco(page: Page) {
  const marco =
    (await page
      .locator('nav[aria-label="Secciones"]')
      .textContent()
      .catch(() => null)) ?? "";
  const sin = (x: string) => x.replace(/[\s·]+/g, "");
  return (f: string) => {
    const t = /«(.+)»/.exec(f)?.[1];
    if (f.includes("Residente · R2 · Guardia")) return false;
    return !(t && !f.startsWith("encimados") && sin(marco).includes(sin(t)));
  };
}

/**
 * Recorre el tablero por dentro (de lado y hacia abajo, una pantalla a la vez) y en cada lugar
 * busca choques en lo que se ve. Además: la página no se desplaza de lado y ningún botón de la
 * barra se sale de la ventana.
 */
async function sinChoques(page: Page, donde: string) {
  const deja = await filtroMarco(page);
  const pasos = await tablero(page).evaluate((el) => {
    const out: [number, number][] = [];
    const dx = Math.max(80, el.clientWidth - 60);
    const dy = Math.max(80, el.clientHeight - 60);
    for (let y = 0; ; y += dy) {
      for (let x = 0; ; x += dx) {
        out.push([
          Math.min(x, el.scrollWidth - el.clientWidth),
          Math.min(y, el.scrollHeight - el.clientHeight),
        ]);
        if (x >= el.scrollWidth - el.clientWidth) break;
      }
      if (y >= el.scrollHeight - el.clientHeight) break;
    }
    return out;
  });
  for (const [x, y] of pasos) {
    await tablero(page).evaluate((el, [a, b]) => el.scrollTo(a, b), [x, y] as const);
    await page.waitForTimeout(60);
    const f = (await colisiones(page)).filter(deja);
    expect(f, `${donde} · desplazado ${x},${y}`).toEqual([]);
  }
  await tablero(page).evaluate((el) => el.scrollTo(0, 0));
  const fuera = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const malos = [...document.querySelectorAll<HTMLElement>(".qy-barra button, .qy-barra a")]
      .filter((x) => {
        const r = x.getBoundingClientRect();
        return r.width > 2 && (r.right > w + 1 || r.left < -1);
      })
      .map((x) => x.textContent?.trim().slice(0, 30));
    return { ancho: document.documentElement.scrollWidth > w + 1, malos };
  });
  expect(fuera, donde).toEqual({ ancho: false, malos: [] });
}

const ANCHOS = [1440, 1280, 1024, 820, 390, 320];

async function bateria(page: Page, e: Escenario, rol: string) {
  for (const vista of ["semana", "dia"] as const) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/quirofano?vista=${vista}&fecha=${e.manana}`);
    await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
    await expect(tablero(page)).toBeVisible();
    // La franja del día con sus avisos desplegados (festivo, material y lo que cambió).
    if (vista === "dia") {
      const av = page.locator("[data-avisos-del-dia]");
      await expect(av).toBeVisible();
      await av.click();
    }
    for (const ancho of ANCHOS)
      for (const tema of ["light", "dark"] as const) {
        await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
        await page.emulateMedia({ colorScheme: tema });
        await page.waitForTimeout(250);
        const donde = `${rol} · ${vista} · ${ancho} · ${tema}`;
        // Cajón cerrado: el tablero completo.
        await expect(cajon(page)).not.toHaveAttribute("data-abierto", "");
        await sinChoques(page, `${donde} · cajón cerrado`);
        // Cajón abierto: lo de adentro y lo que queda a la vista del tablero.
        await botonCola(page).filter({ visible: true }).first().click();
        await expect(cajon(page)).toHaveAttribute("data-abierto", "");
        await page.waitForTimeout(380);
        for (const pestana of [/^Piso/, /^Externa/, /^Suspendidas/]) {
          await cajon(page).getByRole("button", { name: pestana }).click();
          expect(await colisiones(page, "[data-cajon]"), `${donde} · cajón ${pestana}`).toEqual([]);
        }
        await sinChoques(page, `${donde} · cajón abierto`);
        await cajon(page).locator("[data-ocultar-cajon]").click();
        await expect(cajon(page)).not.toHaveAttribute("data-abierto", "");
        await page.waitForTimeout(380);
      }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
}

test.describe("cero colisiones con datos pesados", () => {
  test.setTimeout(900_000);

  test("jefe: 1440 a 320, claro y oscuro, cajón cerrado y abierto, Semana y Día", async ({
    page,
  }) => {
    const e = await sembrar();
    await sembrarPesados(e);
    await entrarJefe(page, e.j);
    await bateria(page, e, "jefe");
    // Urgencias y «sin cierre» en su hoja, sin choques.
    await page.goto(`/quirofano?vista=semana&fecha=${e.manana}`);
    await page.locator("[data-boton-urgencias]").first().click();
    await expect(page.getByRole("dialog", { name: "Urgencias de la guardia" })).toBeVisible();
    expect(await colisiones(page)).toEqual([]);
  });

  test("médico de base: lo mismo, sin publicar ni programar", async ({ page }) => {
    const e = await sembrar();
    await sembrarPesados(e);
    await entrarComo(page, e.j, e.j.medicos[0]);
    await bateria(page, e, "médico de base");
    // La colegiada es del jefe y su suplente: el médico de base no tiene su entrada.
    await expect(page.locator("[data-boton-colegiada]")).toHaveCount(0);
  });

  test("residente: lo mismo", async ({ page }) => {
    const e = await sembrar();
    await sembrarPesados(e);
    await entrarComo(page, e.j, e.j.residente);
    await bateria(page, e, "residente");
  });
});

/**
 * El detalle al tocar una cirugía, a cualquier hora del día (CI, 16-dic: la de las 14:00 abría su
 * detalle ENCIMA de la barra y dejaba asomando «Mi servicio» bajo su borde). Una cirugía por hora
 * en la vista Día de mañana (nada depende del día ni de la hora en que corre la prueba): su detalle
 * nunca sube sobre la barra del título, la franja del día ni lo fijo del tablero, y no se encima
 * nada a 1440, 1280 y 390, claro y oscuro.
 */
test.describe("el detalle de cada hora no tapa la barra", () => {
  test.setTimeout(600_000);
  const MINUTOS = [480, 720, 840, 1020, 1140, 1260, 1500];

  test("una cirugía por hora del día: el detalle queda dentro del tablero, sin choques", async ({
    page,
  }) => {
    const e = await sembrar();
    const medico = await dispositivoDe(e.servicioId, e.j.medicos[0]);
    const jefe = await clienteJefe(e.j);
    const hace = fecha(psql(`select '${e.hoy}'::date - 5`));
    const nombres = MINUTOS.map((_, k) => `Paciente Prueba Hora ${k + 1} ${e.s.sufijo}`);
    for (const [k, minuto] of MINUTOS.entries()) {
      const { data, error } = await medico.schema("app").rpc("fn_solicitar_externa", {
        p_paciente: {
          nss: nssFicticio(),
          agregado: "1M1980OR",
          nombre: nombres[k],
          edad: 40,
        },
        p_cirugia: {
          diagnostico_cie10: "S52.5",
          diagnostico_texto: "Fractura de radio distal",
          procedimiento_cie9: "79.32",
          procedimiento_texto: "RAFI de radio",
          prioritaria: false,
          ruta: "ambulatoria",
        },
        p_protocolo: {
          laboratorios: { ok: true, fecha: hace },
          vpo: { ok: true, fecha: hace },
          vpa: { ok: true, fecha: hace },
        },
        p_incapacidad: { tiene: false },
        p_material: { requiere: false },
        p_clave: randomUUID(),
      });
      expect(error).toBeNull();
      const cirugia = uuid(
        psql(
          `select cirugia_id from public.solicitudes_externa where id = '${uuid(String(data))}'`,
        ),
      );
      const { data: inicio } = await jefe
        .schema("app")
        .rpc("instante_quirofano", { p_fecha: e.manana, p_minuto: minuto });
      const { error: e2 } = await jefe.schema("app").rpc("fn_programar", {
        p_cirugia: cirugia,
        p_estancia: null as unknown as string,
        p_sala: e.salaId,
        p_inicio: String(inicio),
        p_duracion_min: 60,
        p_clave: randomUUID(),
      });
      expect(e2).toBeNull();
    }

    await entrarJefe(page, e.j);
    const deja = await filtroMarco(page);
    for (const ancho of [1440, 1280, 390]) {
      await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(`/quirofano?vista=dia&fecha=${e.manana}`);
      await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
      for (const [k, nombre] of nombres.entries()) {
        const donde = `${MINUTOS[k] / 60} h · ${ancho}`;
        await page.locator(".qx-cx[data-cirugia]", { hasText: nombre }).first().click();
        const detalle = page.locator("[data-detalle]").filter({ visible: true }).first();
        await expect(detalle, donde).toBeVisible();
        await page.waitForTimeout(320);
        if (ancho > 600) {
          // Dentro del tablero, bajo su renglón fijo: nada de la barra ni de la franja queda debajo.
          const caja = (await tablero(page).boundingBox())!;
          const d = (await page.locator(".qx-pop").boundingBox())!;
          expect(d.y, `${donde}: el detalle sube sobre la barra`).toBeGreaterThanOrEqual(
            caja.y + 52 - 1,
          );
        }
        for (const tema of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme: tema });
          await page.waitForTimeout(120);
          expect((await colisiones(page)).filter(deja), `${donde} · ${tema}`).toEqual([]);
        }
        await page.emulateMedia({ colorScheme: "light" });
        await page.keyboard.press("Escape");
        await expect(page.locator(".qx-pop, dialog[open] [data-detalle]")).toHaveCount(0);
      }
    }
  });
});

/* ── QC1 · El color del evento es el de su estado ─────────────────────────────────────────────── */

/**
 * Una cirugía en cada estado, todas de MAÑANA (nada depende del día ni de la hora): programada de
 * Piso, programada de consulta externa, operada (cerrada como realizada), suspendida y cancelada
 * (con app.fn_suspender, como el cierre). Las dos últimas liberan su programación y, por ser de un
 * día futuro, no se ven (1141: atenuadas en su lugar solo hoy y días pasados; ver abajo).
 */
async function sembrarEstados(e: Escenario) {
  const medico = await dispositivoDe(e.servicioId, e.j.medicos[0]);
  const jefe = await clienteJefe(e.j);
  const hace = fecha(psql(`select '${e.hoy}'::date - 5`));
  const suf = e.s.sufijo;
  const nombre = {
    piso: `Paciente Prueba Piso ${suf}`,
    externa: `Paciente Prueba Externa ${suf}`,
    operada: `Paciente Prueba Operada ${suf}`,
    suspendida: `Paciente Prueba Suspendida ${suf}`,
    cancelada: `Paciente Prueba Cancelada ${suf}`,
  };
  const instante = async (minuto: number) =>
    String(
      (await jefe.schema("app").rpc("instante_quirofano", { p_fecha: e.manana, p_minuto: minuto }))
        .data,
    );
  const externa = async (paciente: string, minuto: number) => {
    const { data, error } = await medico.schema("app").rpc("fn_solicitar_externa", {
      p_paciente: { nss: nssFicticio(), agregado: "1M1980OR", nombre: paciente, edad: 40 },
      p_cirugia: {
        diagnostico_cie10: "S52.5",
        diagnostico_texto: "Fractura de radio distal",
        procedimiento_cie9: "79.32",
        procedimiento_texto: "RAFI de radio",
        prioritaria: false,
        ruta: "ambulatoria",
      },
      p_protocolo: {
        laboratorios: { ok: true, fecha: hace },
        vpo: { ok: true, fecha: hace },
        vpa: { ok: true, fecha: hace },
      },
      p_incapacidad: { tiene: true, tipo: "riesgo_trabajo", inicio: hace },
      p_material: { requiere: true, texto: "Placa bloqueada" },
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
    const cirugia = uuid(
      psql(`select cirugia_id from public.solicitudes_externa where id = '${uuid(String(data))}'`),
    );
    const { error: e2 } = await jefe.schema("app").rpc("fn_programar", {
      p_cirugia: cirugia,
      p_estancia: null as unknown as string,
      p_sala: e.salaId,
      p_inicio: await instante(minuto),
      p_duracion_min: 60,
      p_sangre: { paquetes: 2, tipo: "O-" } as unknown as string,
      p_clave: randomUUID(),
    });
    expect(e2).toBeNull();
    return cirugia;
  };
  // Programada de Piso (cama, laboratorios en orden): por su estancia.
  const estancia = await pacienteListo(e, nombre.piso, "431");
  const { error: ePiso } = await jefe.schema("app").rpc("fn_programar", {
    p_cirugia: null as unknown as string,
    p_estancia: estancia,
    p_sala: e.salaId,
    p_inicio: await instante(480),
    p_duracion_min: 60,
    p_clave: randomUUID(),
    // 1138: sin código de la operación no se programa a un paciente de Piso.
    p_procedimiento_cie9: "79.35",
    p_procedimiento_texto: "RAFI de prueba con placa",
  });
  expect(ePiso).toBeNull();
  await externa(nombre.externa, 600);
  const operada = await externa(nombre.operada, 720);
  // Cerrada como realizada (lo que deja el cierre en la cirugía; su programación sigue viva).
  psql(`update public.cirugias set estado = 'realizada', cerrada_en = now(), cerrada_via = 'mano',
               entrada_quirofano = now() - interval '2 hours', salida_quirofano = now() - interval '1 hour'
         where id = '${operada}'`);
  for (const tipo of ["suspendida", "cancelada"] as const) {
    const cirugia = await externa(nombre[tipo], tipo === "suspendida" ? 900 : 1020);
    const { error } = await jefe.schema("app").rpc("fn_suspender", {
      p_cirugia: cirugia,
      p_tipo: tipo,
      p_causa: tipo === "suspendida" ? "falta_insumos" : "negativa_paciente",
    });
    expect(error).toBeNull();
  }
  return nombre;
}

/** El color que de verdad pinta la tarjeta (su `--oc`) contra el token del sistema. */
async function colorDe(tarjeta: Locator, token: string) {
  return tarjeta.evaluate(
    (el, t) => ({
      oc: getComputedStyle(el).getPropertyValue("--oc").trim(),
      token: getComputedStyle(el).getPropertyValue(t).trim(),
    }),
    token,
  );
}

test.describe("QC1 · el color del evento es el de su estado", () => {
  test.setTimeout(900_000);

  test("programada (piso y externa), operada; suspendida y cancelada de mañana no se ven; sin choques", async ({
    page,
  }) => {
    const e = await sembrar();
    const n = await sembrarEstados(e);
    await entrarJefe(page, e.j);
    for (const vista of ["semana", "dia"] as const) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(`/quirofano?vista=${vista}&fecha=${e.manana}`);
      await expect(tablero(page)).toBeVisible();
      const tarjeta = (nombre: string) =>
        tablero(page).locator(".qx-cx[data-cirugia]", { hasText: nombre });
      for (const tema of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: tema });
        for (const [k, tono] of [
          ["piso", "piso"],
          ["externa", "externa"],
          ["operada", "operada"],
        ] as const) {
          const t = tarjeta(n[k]);
          await expect(t, `${vista} · ${tema} · ${k}`).toHaveAttribute("data-tono-evento", tono);
          const c = await colorDe(t, `--color-cirugia-${tono}`);
          expect(c.oc, `${vista} · ${tema} · ${k}: --oc es el token`).toBe(c.token);
          expect(c.oc).not.toBe("");
        }
        // Piso azul y externa turquesa, como siempre; operada verde: tres colores distintos.
        const oc = await Promise.all(
          (["piso", "externa", "operada"] as const).map((k) =>
            tarjeta(n[k]).evaluate((el) => getComputedStyle(el).getPropertyValue("--oc").trim()),
          ),
        );
        expect(new Set(oc).size).toBe(3);
      }
      await page.emulateMedia({ colorScheme: "light" });
      // La operada lo dice con palabra e icono con burbuja (no solo con color), sin atenuarse.
      const op = tarjeta(n.operada);
      await expect(op).toHaveAttribute("aria-label", /\. Operada\. Ver detalle$/);
      await expect(op.locator('[data-resultado="operada"] [role="img"]')).toHaveAttribute(
        "aria-label",
        "Operada",
      );
      expect(await op.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
      // Las programadas no llevan marca de resultado; las marcas de siempre siguen (cama, RT).
      await expect(tarjeta(n.piso).locator("[data-resultado]")).toHaveCount(0);
      await expect(tarjeta(n.piso).getByRole("img", { name: /^Hospitalizado/ })).toBeVisible();
      await expect(tarjeta(n.externa).locator("[data-resultado]")).toHaveCount(0);
      // De MAÑANA, la suspendida y la cancelada no se ven (1141: solo hoy y días pasados; en un día
      // futuro su hueco queda libre para reprogramar). Ni como tarjeta ni atenuadas.
      await expect(tarjeta(n.suspendida)).toHaveCount(0);
      await expect(tarjeta(n.cancelada)).toHaveCount(0);
      await expect(tablero(page).locator('[data-tono-evento="suspendida"]')).toHaveCount(0);
      await expect(tablero(page).locator('[data-tono-evento="cancelada"]')).toHaveCount(0);
      await expect(tablero(page).locator(".qx-nr")).toHaveCount(0);
      // El detalle de la operada: «Operada» en verde.
      await op.click();
      const detalle = page.locator("[data-detalle]").filter({ visible: true }).first();
      await expect(detalle.locator('[data-estado-detalle="realizada"]')).toHaveText("Operada");
      await expect(detalle.locator('[data-estado-detalle="realizada"]')).toHaveAttribute(
        "data-tono",
        "verde",
      );
      await page.keyboard.press("Escape");
      // Cero colisiones a 1440, 1280, 820 y 390, claro y oscuro.
      for (const ancho of [1440, 1280, 820, 390])
        for (const tema of ["light", "dark"] as const) {
          await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
          await page.emulateMedia({ colorScheme: tema });
          await page.waitForTimeout(250);
          await sinChoques(page, `QC1 · ${vista} · ${ancho} · ${tema}`);
        }
    }
    // La suspendida vuelve a su pestaña de la cola, como siempre; la cancelada a ninguna.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`/quirofano?vista=semana&fecha=${e.manana}`);
    await botonCola(page).click();
    await cajon(page)
      .getByRole("button", { name: /^Suspendidas/ })
      .click();
    await expect(cajon(page).locator("[data-fila-cola]", { hasText: n.suspendida })).toBeVisible();
    await expect(cajon(page).getByText(n.cancelada)).toHaveCount(0);
    await capturasQc1(page, e, "mi-servicio");
  });
});

/* ── 1141 · Suspendidas y canceladas atenuadas en su lugar; «Libre» azul grisáceo ───────────────── */

/**
 * Hoy: una suspendida a las 08:00 con otra cirugía programada después en su MISMO lugar; una
 * cancelada a las 11:00 (su lugar queda libre); una operada y una programada en la tarde. Ayer: una
 * suspendida y una cancelada (se programan para pasado mañana, se registran y su lugar se lleva a
 * ayer, como si hubiera pasado entonces). Mañana: una suspendida (no se ve). Nada depende de la
 * hora del día: los lugares son fijos y «hoy» es el de la unidad.
 */
async function sembrarNoRealizadas(e: Escenario) {
  const medico = await dispositivoDe(e.servicioId, e.j.medicos[0]);
  const jefe = await clienteJefe(e.j);
  const hace = fecha(psql(`select '${e.hoy}'::date - 5`));
  const pasado = fecha(psql(`select '${e.hoy}'::date + 2`));
  const suf = e.s.sufijo;
  const n = {
    hoySusp: `Paciente Prueba Suspendida Hoy ${suf}`,
    enSuHueco: `Paciente Prueba En Su Hueco ${suf}`,
    hoyCanc: `Paciente Prueba Cancelada Hoy ${suf}`,
    operada: `Paciente Prueba Operada Hoy ${suf}`,
    programada: `Paciente Prueba Programada Hoy ${suf}`,
    ayerSusp: `Paciente Prueba Suspendida Ayer ${suf}`,
    ayerCanc: `Paciente Prueba Cancelada Ayer ${suf}`,
    manana: `Paciente Prueba Suspendida Mañana ${suf}`,
  };
  const externa = async (paciente: string, dia: string, minuto: number, dur = 60) => {
    const { data, error } = await medico.schema("app").rpc("fn_solicitar_externa", {
      p_paciente: { nss: nssFicticio(), agregado: "1M1980OR", nombre: paciente, edad: 40 },
      p_cirugia: {
        diagnostico_cie10: "S52.5",
        diagnostico_texto: "Fractura de radio distal",
        procedimiento_cie9: "79.32",
        procedimiento_texto: "RAFI de radio",
        prioritaria: false,
        ruta: "ambulatoria",
      },
      p_protocolo: {
        laboratorios: { ok: true, fecha: hace },
        vpo: { ok: true, fecha: hace },
        vpa: { ok: true, fecha: hace },
      },
      p_incapacidad: { tiene: false },
      p_material: { requiere: false },
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
    const cirugia = uuid(
      psql(`select cirugia_id from public.solicitudes_externa where id = '${uuid(String(data))}'`),
    );
    const { data: inicio } = await jefe
      .schema("app")
      .rpc("instante_quirofano", { p_fecha: dia, p_minuto: minuto });
    const { error: e2 } = await jefe.schema("app").rpc("fn_programar", {
      p_cirugia: cirugia,
      p_estancia: null as unknown as string,
      p_sala: e.salaId,
      p_inicio: String(inicio),
      p_duracion_min: dur,
      p_clave: randomUUID(),
    });
    expect(e2).toBeNull();
    return cirugia;
  };
  const registrar = async (cirugia: string, tipo: "suspendida" | "cancelada") => {
    const { error } = await jefe.schema("app").rpc("fn_suspender", {
      p_cirugia: cirugia,
      p_tipo: tipo,
      p_causa: tipo === "suspendida" ? "falta_insumos" : "negativa_paciente",
      ...(tipo === "suspendida" ? { p_detalle: "Sin gasas en CEyE", p_que_falta: "Gasas" } : {}),
    });
    expect(error).toBeNull();
  };
  await registrar(await externa(n.hoySusp, e.hoy, 480, 120), "suspendida");
  // En su mismo lugar se programa otra: no la estorba (no ocupa el hueco).
  await externa(n.enSuHueco, e.hoy, 480, 120);
  await registrar(await externa(n.hoyCanc, e.hoy, 660, 60), "cancelada");
  const op = await externa(n.operada, e.hoy, 840, 60);
  psql(`update public.cirugias set estado = 'realizada', cerrada_en = now(), cerrada_via = 'mano',
               entrada_quirofano = now() - interval '2 hours', salida_quirofano = now() - interval '1 hour'
         where id = '${uuid(op)}'`);
  await externa(n.programada, e.hoy, 960, 60);
  const sAyer = await externa(n.ayerSusp, pasado, 480, 90);
  const cAyer = await externa(n.ayerCanc, pasado, 660, 60);
  await registrar(sAyer, "suspendida");
  await registrar(cAyer, "cancelada");
  // Su lugar se lleva a ayer (lo que dejaría haberlas registrado ayer).
  psql(`alter table public.programaciones_quirofano disable trigger fija;
        update public.programaciones_quirofano
           set fecha = fecha - 3, inicio = inicio - interval '3 days', fin = fin - interval '3 days'
         where cirugia_id in ('${uuid(sAyer)}', '${uuid(cAyer)}') and liberada_en is not null;
        alter table public.programaciones_quirofano enable trigger fija;`);
  await registrar(await externa(n.manana, e.manana, 480, 60), "suspendida");
  return n;
}

/** El color de un token del sistema, resuelto como lo pinta el navegador. */
async function colorDelToken(page: Page, token: string) {
  return page.evaluate((t) => {
    const i = document.createElement("i");
    i.style.color = `var(${t})`;
    document.querySelector(".qx")!.append(i);
    const c = getComputedStyle(i).color;
    i.remove();
    return c;
  }, token);
}

/** Contraste WCAG del texto de un elemento sobre el fondo (opaco) de otro. */
async function contraste(texto: Locator, fondo: Locator) {
  const [a, b] = [
    await texto.evaluate((el) => getComputedStyle(el).color),
    await fondo.evaluate((el) => getComputedStyle(el).backgroundColor),
  ];
  const rgb = (c: string) => {
    // «rgb(…)», «rgba(…)» o «color(srgb r g b)» (color-mix): a 0–255.
    const m = c.match(/[\d.]+/g)!.map(Number);
    return c.startsWith("color(") ? m.slice(0, 3).map((x) => x * 255) : m.slice(0, 3);
  };
  const l = (c: number[]) => {
    const [r, g, bb] = c.map((v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bb;
  };
  const [la, lb] = [l(rgb(a)), l(rgb(b))];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

test.describe("1141 · suspendidas y canceladas atenuadas en su lugar; «Libre» azul grisáceo", () => {
  test.setTimeout(900_000);

  test("hoy y ayer se ven en su lugar (rojo; la cancelada tachada), mañana no; conviven; leyenda", async ({
    page,
  }) => {
    const e = await sembrar();
    const n = await sembrarNoRealizadas(e);
    await entrarJefe(page, e.j);
    const franja = (nombre: string) => tablero(page).locator(".qx-nr", { hasText: nombre });
    const tarjeta = (nombre: string) =>
      tablero(page).locator(".qx-cx[data-cirugia]", { hasText: nombre });
    for (const vista of ["semana", "dia"] as const) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(`/quirofano?vista=${vista}&fecha=${e.hoy}`);
      await expect(tablero(page)).toBeVisible();
      // HOY · suspendida: en su lugar, atenuada, con su palabra; la que tomó su lugar manda y se ve
      // completa (la franja va debajo, en su borde, dentro del mismo lugar).
      const s = franja(n.hoySusp);
      await expect(s, vista).toBeVisible();
      await expect(s).toHaveAttribute("data-tipo-primera", "suspendida");
      await expect(s).toHaveAttribute("aria-label", /^Suspendida: 08:00 a 10:00, /);
      await expect(s.getByRole("img", { name: "Suspendida" })).toBeVisible();
      const real = tarjeta(n.enSuHueco);
      await expect(real).toBeVisible();
      await expect(real).toHaveAttribute("data-tono-evento", "externa");
      const [rb, sb] = [(await real.boundingBox())!, (await s.boundingBox())!];
      expect(sb.y, `${vista}: la franja va debajo de la real`).toBeGreaterThanOrEqual(
        rb.y + rb.height - 1,
      );
      // Nunca se arrastra ni recibe: no es una cirugía del tablero.
      await expect(
        tablero(page).locator(".qx-nr[data-arrastre], .qx-nr[data-cirugia]"),
      ).toHaveCount(0);
      // HOY · cancelada: rojo y su nombre tachado; su lugar sigue «Libre» y se puede tocar.
      const c = franja(n.hoyCanc);
      await expect(c).toBeVisible();
      await expect(c).toHaveAttribute("data-tipo-primera", "cancelada");
      await expect(c).toHaveAttribute("aria-label", /^Cancelada: 11:00 a 12:00, /);
      expect(
        await c.locator(".qx-nr-n").evaluate((el) => getComputedStyle(el).textDecorationLine),
      ).toContain("line-through");
      // Las otras, como siempre: operada verde, programada turquesa.
      await expect(tarjeta(n.operada)).toHaveAttribute("data-tono-evento", "operada");
      await expect(tarjeta(n.programada)).toHaveAttribute("data-tono-evento", "externa");
      for (const tema of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: tema });
        // Atenuado no es ilegible: el texto de la franja es AA sobre su fondo.
        for (const f of [s, c])
          expect(await contraste(f.locator(".qx-nr-n"), f), `${vista} · ${tema}`).toBeGreaterThan(
            4.5,
          );
        // El rojo de la franja es el token de su estado.
        const rojo = await s.evaluate((el) => {
          const i = document.createElement("i");
          i.style.color = getComputedStyle(el).getPropertyValue("--nr");
          el.append(i);
          const x = getComputedStyle(i).color;
          i.remove();
          return x;
        });
        expect(rojo).toBe(await colorDelToken(page, "--color-cirugia-suspendida"));
        // «Libre» en azul grisáceo (su token), no en verde; AA.
        const libre = tablero(page).locator("button.qx-lx[data-libre]").first();
        await expect(libre).toBeVisible();
        const cl = await libre.evaluate((el) => getComputedStyle(el).color);
        expect(cl, `${vista} · ${tema}`).toBe(
          await colorDelToken(page, "--color-hueco-libre-texto"),
        );
        expect(cl).not.toBe(await colorDelToken(page, "--color-verde-texto"));
        expect(cl).not.toBe(await colorDelToken(page, "--color-cirugia-operada"));
      }
      await page.emulateMedia({ colorScheme: "light" });
      // MAÑANA: la suspendida no se ve (su hueco queda libre para reprogramar).
      await expect(franja(n.manana)).toHaveCount(0);
      // Cero colisiones a 1440, 1280, 820 y 390, claro y oscuro.
      for (const ancho of [1440, 1280, 820, 390])
        for (const tema of ["light", "dark"] as const) {
          await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
          await page.emulateMedia({ colorScheme: tema });
          await page.waitForTimeout(250);
          await sinChoques(page, `1141 · hoy · ${vista} · ${ancho} · ${tema}`);
        }
      // AYER: las dos, solas en su hora (su lugar ya no se dibuja), con su color.
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(`/quirofano?vista=${vista}&fecha=${e.ayer}`);
      await expect(franja(n.ayerSusp)).toHaveAttribute("data-tipo-primera", "suspendida");
      await expect(franja(n.ayerCanc)).toHaveAttribute("data-tipo-primera", "cancelada");
      await expect(franja(n.ayerSusp)).toHaveAttribute("data-sola", "");
      for (const ancho of [1440, 390])
        for (const tema of ["light", "dark"] as const) {
          await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
          await page.emulateMedia({ colorScheme: tema });
          await page.waitForTimeout(250);
          await sinChoques(page, `1141 · ayer · ${vista} · ${ancho} · ${tema}`);
        }
    }
    // Mañana, en Día: tampoco.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`/quirofano?vista=dia&fecha=${e.manana}`);
    await expect(tablero(page)).toBeVisible();
    await expect(franja(n.manana)).toHaveCount(0);

    // Al tocarla: su causa, qué falta, quién y cuándo; «Reprogramar» la toma para tocar el turno.
    await page.goto(`/quirofano?vista=dia&fecha=${e.hoy}`);
    await franja(n.hoySusp).click();
    const det = page.locator("[data-detalle-no-realizadas]").filter({ visible: true }).first();
    await expect(det).toContainText("Suspendida · Material · falta de insumos");
    await expect(det).toContainText("Sin gasas en CEyE. Falta: Gasas");
    await expect(det).toContainText("Lo registró");
    expect(await colisiones(page)).toEqual([]);
    await det.locator("[data-reprogramar-no-realizada]").click();
    await expect(page.getByText(/Toca un turno para/)).toBeVisible();
    await expect(page.locator(".qy-guia")).toContainText(n.hoySusp);
    await page.keyboard.press("Escape");
    // La cancelada no se reprograma.
    await franja(n.hoyCanc).click();
    const detC = page.locator("[data-detalle-no-realizadas]").filter({ visible: true }).first();
    await expect(detC).toContainText("Cancelada · Negativa del paciente");
    await expect(detC.locator("[data-reprogramar-no-realizada]")).toHaveCount(0);
    await page.keyboard.press("Escape");

    // La leyenda: «Qué significa cada color», con suspendida, cancelada y libre; sin choques.
    for (const [ancho, tema] of [
      [1440, "light"],
      [390, "dark"],
    ] as const) {
      await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
      await page.emulateMedia({ colorScheme: tema });
      await page.getByRole("button", { name: "Más opciones de Mi servicio" }).click();
      await page.getByRole("menuitem", { name: "Qué significa cada color" }).click();
      const ley = page.locator('[data-leyenda-colores="servicio"]');
      await expect(ley).toBeVisible();
      await expect(ley.locator("li")).toHaveText([
        "Programada de piso",
        "Programada de consulta externa",
        "Operada",
        "Suspendida (atenuada en su lugar)",
        "Cancelada (tachada, en su lugar)",
        "Libre",
      ]);
      await page.waitForTimeout(400);
      expect(await colisiones(page), `leyenda · ${ancho} · ${tema}`).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(ley).toBeHidden();
    }
    await capturas1141(page, e, "mi-servicio", "/quirofano");
  });
});

/**
 * Capturas para el jefe (solo con CAPTURAS_QT1=<carpeta fuera del repo>): Semana y Día de hoy (y
 * ayer), 1440 y 390, claro y oscuro, a escala 2.
 */
async function capturas1141(page: Page, e: Escenario, nombre: string, ruta: string) {
  const dir = process.env.CAPTURAS_QT1;
  if (!dir) return;
  const cookies = await page.context().cookies();
  for (const [ancho, alto] of [
    [1440, 900],
    [390, 844],
  ] as const)
    for (const tema of ["light", "dark"] as const) {
      const ctx = await page
        .context()
        .browser()!
        .newContext({
          viewport: { width: ancho, height: alto },
          deviceScaleFactor: 2,
          colorScheme: tema,
          hasTouch: ancho < 600,
          isMobile: ancho < 600,
          extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
        });
      await ctx.addCookies(cookies);
      const p = await ctx.newPage();
      const t = tema === "light" ? "claro" : "oscuro";
      for (const [dia, cual] of [
        [e.hoy, "hoy"],
        [e.ayer, "ayer"],
      ] as const)
        for (const vista of ["semana", "dia"] as const) {
          if (cual === "ayer" && vista === "semana" && ancho > 600) continue;
          await p.goto(`${ruta}?vista=${vista}&fecha=${dia}`);
          await expect(tablero(p)).toBeVisible();
          await p.waitForTimeout(600);
          // A la vista lo de las 08:00 (la franja y la que tomó su lugar).
          await tablero(p).evaluate((el) => {
            const f = el.querySelector(".qx-nr");
            if (f) f.scrollIntoView({ block: "center", inline: "center" });
          });
          await p.waitForTimeout(300);
          await p.screenshot({ path: `${dir}/${nombre}-${cual}-${vista}-${ancho}-${t}.png` });
        }
      if (ancho > 600) {
        await p.goto(`${ruta}?vista=dia&fecha=${e.hoy}`);
        await tablero(p).locator(".qx-nr").first().click();
        await p.waitForTimeout(500);
        await p.screenshot({ path: `${dir}/${nombre}-detalle-${ancho}-${t}.png` });
      }
      await ctx.close();
    }
}

/**
 * Capturas para el jefe (solo con CAPTURAS_QC1=<carpeta fuera del repo>): Semana y Día de mañana,
 * escritorio y teléfono, claro y oscuro, a escala 2.
 */
async function capturasQc1(page: Page, e: Escenario, nombre: string) {
  const dir = process.env.CAPTURAS_QC1;
  if (!dir) return;
  const cookies = await page.context().cookies();
  for (const [ancho, alto] of [
    [1440, 900],
    [390, 844],
  ] as const)
    for (const tema of ["light", "dark"] as const) {
      const ctx = await page
        .context()
        .browser()!
        .newContext({
          viewport: { width: ancho, height: alto },
          deviceScaleFactor: 2,
          colorScheme: tema,
          hasTouch: ancho < 600,
          isMobile: ancho < 600,
          extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
        });
      await ctx.addCookies(cookies);
      const p = await ctx.newPage();
      for (const vista of ["semana", "dia"] as const) {
        await p.goto(`/quirofano?vista=${vista}&fecha=${e.manana}`);
        await expect(tablero(p)).toBeVisible();
        await p.waitForTimeout(600);
        await p.screenshot({
          path: `${dir}/${nombre}-${vista}-${ancho}-${tema === "light" ? "claro" : "oscuro"}.png`,
        });
      }
      await ctx.close();
    }
}

/* ── Capturas para el jefe (solo con CAPTURAS_QY=1) ────────────────────────────────────────────── */

test.describe("capturas de QY", () => {
  test.skip(!process.env.CAPTURAS_QY, "Solo con CAPTURAS_QY=1");
  test.setTimeout(300_000);
  const RAIZ = resolve("docs/capturas/qy-mi-servicio");

  test("Semana, cajón, arrastre, Día y teléfono con datos pesados", async ({ browser }) => {
    const e = await sembrar();
    await sembrarPesados(e);
    const abrir = async (ancho: number, alto: number, tema: "light" | "dark") => {
      const ctx = await browser.newContext({
        viewport: { width: ancho, height: alto },
        deviceScaleFactor: 2,
        colorScheme: tema,
        hasTouch: ancho < 600,
        isMobile: ancho < 600,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      const page = await ctx.newPage();
      await entrarJefe(page, e.j);
      return page;
    };
    const foto = async (page: Page, nombre: string) => {
      await page.waitForTimeout(500);
      await guardarCaptura(page, `${RAIZ}/${nombre}`, { completa: false });
    };
    const ir = async (page: Page, vista: string) => {
      await page.goto(`/quirofano?vista=${vista}&fecha=${e.manana}`);
      await expect(tablero(page)).toBeVisible();
    };

    const p = await abrir(1440, 900, "dark");
    await ir(p, "semana");
    await foto(p, "1-1440-oscuro-semana");
    await botonCola(p).click();
    await foto(p, "2-1440-oscuro-cajon-abierto");
    await p.waitForTimeout(450);
    // A medio camino: el cajón ya se quitó y el fantasma va en la mano.
    const fila = cajon(p).locator("[data-fila-cola]").first();
    const a = (await fila.boundingBox())!;
    await p.mouse.move(a.x + a.width / 2, a.y + 24);
    await p.mouse.down();
    await p.mouse.move(a.x + a.width / 2 + 14, a.y + 30, { steps: 4 });
    await p.mouse.move(a.x + a.width + 120, a.y + 60, { steps: 8 });
    const t0 = (await tablero(p).boundingBox())!;
    await p.mouse.move(t0.x + t0.width * 0.62, t0.y + t0.height * 0.45, { steps: 12 });
    await expect(p.locator(".qx-copia")).toBeVisible();
    await expect(cajon(p)).not.toHaveAttribute("data-abierto", "");
    await guardarCaptura(p, `${RAIZ}/3-1440-oscuro-arrastre-a-medio-camino`, { completa: false });
    await p.keyboard.press("Escape");
    await p.mouse.move(5, 5);
    await p.mouse.up();
    await ir(p, "dia");
    await foto(p, "4-1440-oscuro-dia-con-horas");
    await p.context().close();

    const c = await abrir(1280, 860, "light");
    await ir(c, "semana");
    await foto(c, "5-1280-claro-semana");
    await c.context().close();

    const t = await abrir(390, 844, "dark");
    await ir(t, "dia");
    await foto(t, "6-390-oscuro-telefono");
    await t.context().close();
  });

  test("Semana con datos normales: los tres turnos y la colegiada sin desplazar", async ({
    browser,
  }) => {
    const e = await sembrar();
    await sembrarNormales(e);
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
      colorScheme: "dark",
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    await entrarJefe(page, e.j);
    await page.goto("/quirofano?vista=semana");
    await expect(tablero(page)).toBeVisible();
    // Sin desplazar hacia abajo: caben los tres turnos y el renglón de colegiada.
    const t = await tablero(page).evaluate((el) => [el.scrollHeight, el.clientHeight]);
    expect(t[0]).toBeLessThanOrEqual(t[1] + 1);
    await page.waitForTimeout(500);
    await guardarCaptura(page, `${RAIZ}/7-1440-oscuro-semana-datos-normales`, { completa: false });
    await ctx.close();
  });
});
