import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { textoDePdf } from "./apoyo/impresion";
import {
  clienteAnonimo,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Día de quirófano (Q3A): publicar la programación de mañana y sus impresos, con datos reales.
 * El jefe abre «Mañana» (un toque), ve la banda «Tentativa», publica (un toque) y queda «Publicada»;
 * la hoja del día y las hojas quirúrgicas salen en PDF sin caché (`no-store`), con la estética del
 * censo y SIN el recuadro «Anotaciones en quirófano»; arrastra una cirugía a otro turno (el tablero
 * con arrastre sigue ahí) y queda marcada «cambió después de publicar» con «Reimprimir su hoja»;
 * publicar los cambios da la versión 2 (publicar otra vez sin cambios, no). El QR abre la cirugía
 * con la sesión del servicio y no con la de la unidad vecina. El médico de base ve, no publica.
 * Sin colisiones a 1440, 1280, 820, 390 y 320, claro y oscuro.
 *
 * CAPTURAS_Q3A=1 guarda capturas de pantalla y de los PDF (PNG) en
 * docs/capturas/q3a-publicar-y-hojas/ para compararlas con la maqueta.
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
const CAPTURAS = process.env.CAPTURAS_Q3A
  ? path.resolve("docs/capturas/q3a-publicar-y-hojas")
  : null;

interface Escenario {
  j: Jefatura;
  unidadId: string;
  salaId: string;
  hoy: string;
  manana: string;
  pacientes: string[];
  programaciones: string[];
}

const menosDias = (f: string, n: number) => {
  const d = new Date(`${f}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
const nssFicticio = () => `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

/** El jefe con su cuenta, sin navegador (la base decide que es jefe por su sesión). */
async function clienteJefe(j: Jefatura) {
  const cliente = clienteAnonimo();
  const { error } = await cliente.auth.signInWithPassword({
    email: j.correo,
    password: j.contrasena,
  });
  if (error) throw new Error(`entrar como jefe: ${error.message}`);
  return cliente;
}

/**
 * Jefe con su servicio, el quirófano de la unidad estrenado y su sala fija; dos cirugías de
 * consulta externa (mandadas por el médico de base) programadas MAÑANA a las 08:00 y 11:00.
 */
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
  const manana = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}') + 1`));
  const medico = await dispositivoDe(j.servicioId, j.medicos[0]);
  const jefe = await clienteJefe(j);
  const sufijo = randomUUID().slice(0, 5);
  const pacientes = [
    `Paciente Prueba Publicar Uno ${sufijo}`,
    `Paciente Prueba Publicar Dos ${sufijo}`,
  ];
  const programaciones: string[] = [];
  for (const [i, nombre] of pacientes.entries()) {
    const { data: solicitud, error } = await medico.schema("app").rpc("fn_solicitar_externa", {
      p_paciente: { nss: nssFicticio(), agregado: "1M1985OR", nombre, edad: 41 + i },
      p_cirugia: {
        diagnostico_cie10: "S52.3",
        diagnostico_texto: "Fractura de radio derecho",
        procedimiento_cie9: "79.32",
        procedimiento_texto: "RAFI de radio",
        prioritaria: false,
        ruta: "ambulatoria",
      },
      p_protocolo: {
        laboratorios: { ok: true, fecha: menosDias(hoy, 5) },
        vpo: { ok: true, fecha: menosDias(hoy, 5) },
        vpa: { ok: true, fecha: menosDias(hoy, 5) },
      },
      p_incapacidad: { tiene: false },
      p_material: { requiere: false },
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
    const cirugiaId = uuid(
      psql(
        `select cirugia_id from public.solicitudes_externa where id = '${uuid(String(solicitud))}'`,
      ),
    );
    const { data: inicio } = await jefe
      .schema("app")
      .rpc("instante_quirofano", { p_fecha: manana, p_minuto: i ? 660 : 480 });
    const { data: r, error: e2 } = await jefe.schema("app").rpc("fn_programar", {
      p_cirugia: cirugiaId,
      p_estancia: null as unknown as string,
      p_sala: salaId,
      p_inicio: String(inicio),
      p_duracion_min: i ? 90 : 120,
      p_clave: randomUUID(),
    });
    expect(e2).toBeNull();
    programaciones.push(uuid(String((r as { programacion_id: string }).programacion_id)));
  }
  return { j, unidadId, salaId, hoy, manana, pacientes, programaciones };
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

const centro = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 30) };
};
async function arrastrar(page: Page, desde: Locator, hasta: Locator) {
  await desde.scrollIntoViewIfNeeded();
  const a = await centro(desde);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 12, a.y + 8, { steps: 3 });
  await hasta.scrollIntoViewIfNeeded().catch(() => {});
  const b = await centro(hasta);
  await page.mouse.move(b.x, b.y, { steps: 12 });
  await page.mouse.up();
}

const banda = (page: Page) => page.locator("[data-banda-del-dia]");
const versiones = (e: Escenario) =>
  psql(`select coalesce(string_agg(version::text, ',' order by version), '')
          from public.publicaciones_dia where servicio_id = '${e.j.servicioId}' and fecha = '${e.manana}'`);
const hojasImpresas = (e: Escenario) =>
  psql(`select count(*) from public.impresos_quirofano
         where servicio_id = '${e.j.servicioId}' and tipo = 'hoja_quirurgica'`);

/** PDF de la ruta con la sesión de la página; comprueba que no se guarda en caché. */
async function pdfDe(page: Page, consulta: Record<string, string>) {
  const r = await page.request.get(`/api/quirofano/pdf?${new URLSearchParams(consulta)}`);
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toBe("application/pdf");
  expect(r.headers()["cache-control"]).toContain("no-store");
  return Buffer.from(await r.body());
}

/** Las hojas de un PDF como PNG (pdftoppm) para comparar con la maqueta. */
function guardarPdf(nombre: string, pdf: Buffer) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  const dir = mkdtempSync(path.join(tmpdir(), "q3a-"));
  try {
    const archivo = path.join(dir, "x.pdf");
    writeFileSync(archivo, pdf);
    execFileSync("pdftoppm", [
      "-r",
      "110",
      "-png",
      "-f",
      "1",
      "-l",
      "2",
      archivo,
      path.join(CAPTURAS, nombre),
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) });
}

/** Colisiones de la pantalla a varios anchos, claro y oscuro (regla del jefe). */
async function sinColisiones(page: Page, nombre: string, anchos = [1440, 1280, 820, 390, 320]) {
  for (const ancho of anchos)
    for (const tema of ["light", "dark"] as const) {
      await page.setViewportSize({ width: ancho, height: ancho < 600 ? 844 : 900 });
      await page.emulateMedia({ colorScheme: tema });
      // Al cruzar a teléfono el tablero cambia de forma (cola y tablero en pestañas): se espera.
      await page.waitForTimeout(300);
      await expect(banda(page)).toBeVisible();
      await banda(page).evaluate((el) => el.scrollIntoView({ block: "start" }));
      await page.waitForTimeout(250);
      if (ancho === 1280 || ancho === 390)
        await foto(page, `${nombre}-${ancho}-${tema === "light" ? "claro" : "oscuro"}`);
      expect(await colisiones(page), `${nombre} · ${ancho} · ${tema}`).toEqual([]);
    }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
}

test.describe("Publicar mañana y sus hojas (1280)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("tentativa → publicar → hojas → mover → reimprimir → versión 2; QR y vecina", async ({
    page,
    browser,
  }) => {
    const e = await sembrar();
    await entrarJefe(page, e.j);
    await page.goto("/quirofano");
    await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();

    // «Ver mañana» desde el menú de la barra: la vista Día con su franja, tentativa.
    await page.getByRole("button", { name: "Más opciones de Mi servicio" }).click();
    await page.getByRole("menuitem", { name: "Ver mañana" }).click();
    await expect(banda(page)).toHaveAttribute("data-banda-del-dia", e.manana);
    await expect(banda(page)).toContainText("Tentativa");
    await expect(banda(page)).toContainText("Programación de mañana");
    for (const p of e.pacientes)
      await expect(page.locator(".qx-cx[data-cirugia]", { hasText: p })).toBeVisible();
    await sinColisiones(page, "tentativa");

    // La hoja del día tentativa (vista previa): lo dice en su cabecera.
    const tentativa = await pdfDe(page, { tipo: "hoja_dia", fecha: e.manana });
    expect(await textoDePdf(tentativa)).toContain("Tentativa");

    // Publicar: un toque.
    await banda(page).getByRole("button", { name: "Publicar programación de mañana" }).click();
    await expect(banda(page)).toContainText("Publicada", { timeout: 15_000 });
    await expect(banda(page).locator(".qx-pl")).toHaveText("Publicada");
    expect(versiones(e)).toBe("1");
    await sinColisiones(page, "publicada");

    // 0972: su hoja aún no se imprime: el detalle de la cirugía dice «Imprimir hoja».
    await page.locator(".qx-cx[data-cirugia]", { hasText: e.pacientes[0] }).first().click();
    await expect(page.locator("[data-reimprimir-hoja]")).toHaveText("Imprimir hoja");
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-reimprimir-hoja]")).toHaveCount(0);

    // Hoja del día: PDF sin caché, carta horizontal, publicada, con sus pacientes.
    const hojaDia = await pdfDe(page, { tipo: "hoja_dia", fecha: e.manana, clave: randomUUID() });
    const tDia = await textoDePdf(hojaDia);
    for (const x of ["Hoja del día", "Publicada · v1", "Sala 1 · Turno matutino", ...e.pacientes])
      expect(tDia).toContain(x);
    guardarPdf("pdf-hoja-del-dia", hojaDia);
    // Y desde la pantalla: la vista previa de siempre con «Imprimir».
    await banda(page).locator("[data-hoja-dia]").click();
    const vista = page.getByRole("dialog", { name: "Hoja del día" });
    await expect(vista.locator("[data-imprimir-hoja-dia]")).toBeEnabled({ timeout: 30_000 });
    await vista
      .getByRole("button", { name: "Cerrar" })
      .first()
      .click()
      .catch(() => page.keyboard.press("Escape"));
    await expect(vista).toBeHidden();

    // Hojas quirúrgicas: una por cirugía, carta vertical, SIN «Anotaciones en quirófano».
    const hq = await pdfDe(page, { tipo: "hoja_quirurgica", fecha: e.manana });
    const tHq = await textoDePdf(hq);
    for (const x of [
      "Hoja quirúrgica",
      "Escanea para registrar cómo terminó la cirugía",
      "Hoja de consumo de enfermería",
      "Argus · Hoja 2 de 2",
      ...e.pacientes,
    ])
      expect(tHq).toContain(x);
    expect(tHq).not.toMatch(/Anotaciones/i);
    // Folio: sigla del servicio + número. La sigla sigue la regla de 1150 (servicios_hospital:
    // ^[A-Z][A-Za-z]{1,3}$), no solo mayúsculas: la de fábrica de Ortopedia es «TyO» (1185).
    expect(tHq).toMatch(/Folio [A-Z][A-Za-z]{1,3}-0000\d\d/);
    guardarPdf("pdf-hojas-quirurgicas", hq);

    // El QR: con la sesión del servicio abre su cirugía; con la de la unidad vecina, no.
    const jefe = await clienteJefe(e.j);
    const { data: emitidas } = await jefe.schema("app").rpc("fn_emitir_hojas_quirurgicas", {
      p_fecha: e.manana,
      p_programaciones: [e.programaciones[0]],
    });
    const token = String((emitidas as { hojas: { token: string }[] }).hojas[0].token);
    // 0966: el QR de la cirugía, el mismo en cada impresión.
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    // Un solo camino para el QR (I4): `/q/<token>` de Q3B abre el cierre de su cirugía.
    await page.goto(`/q/${token}`);
    await expect(page).toHaveURL(/\/quirofano\/cierre\/[0-9a-f-]{36}\?via=qr$/);
    const vecina = await sembrarJefatura();
    const otra = await browser.newContext({
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const suya = await otra.newPage();
    await suya.goto(`/e/${await crearEnlacePersona(vecina.servicioId, vecina.medicos[0])}`);
    await expect(suya).toHaveURL(/\/hoy$/);
    await suya.goto(`/q/${token}`);
    await expect(suya).toHaveURL(/\/q\/entrar\?r=no_sirve/);
    await expect(suya.getByText(/no es de tu servicio/i)).toBeVisible();
    await otra.close();

    // Mover después de publicar (el arrastre sigue): 11:00 → turno vespertino.
    await page.goto(`/quirofano?vista=dia&fecha=${e.manana}`);
    await expect(banda(page)).toContainText("Publicada");
    const dos = page.locator(".qx-cx[data-cirugia]", { hasText: e.pacientes[1] });
    await arrastrar(page, dos, page.locator(`[data-celda="${e.manana}|${e.salaId}|vespertino"]`));
    await expect(page.locator(`[data-celda="${e.manana}|${e.salaId}|vespertino"]`)).toContainText(
      e.pacientes[1],
    );
    // Los avisos del día se despliegan desde la franja (QY).
    await banda(page).locator("[data-avisos-del-dia]").click();
    await expect(page.locator(`[data-cambio-publicado="${e.programaciones[1]}"]`)).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.locator(".qx-cx[data-cambio-publicado]", { hasText: e.pacientes[1] }),
    ).toBeVisible();
    await expect(banda(page)).toContainText(`Cambió después de publicar: ${e.pacientes[1]}`);
    await expect(banda(page)).toContainText("(antes 11:00)");
    await sinColisiones(page, "cambio");

    // Reimprimir solo su hoja: lleva la marca «Reimpresa».
    const reimpresa = await pdfDe(page, {
      tipo: "hoja_quirurgica",
      fecha: e.manana,
      programaciones: e.programaciones[1],
    });
    const tRe = await textoDePdf(reimpresa);
    expect(tRe).toContain("Reimpresa · cambió después de publicar (antes 11:00)");
    expect(tRe).toContain("Argus · Hoja 1 de 1");
    guardarPdf("pdf-hoja-reimpresa", reimpresa);
    await page.reload();
    await expect(banda(page)).not.toContainText("Reimprimir su hoja");
    // Ya impresa: el detalle dice «Reimprimir hoja».
    await page.locator(".qx-cx[data-cirugia]", { hasText: e.pacientes[0] }).first().click();
    await expect(page.locator("[data-reimprimir-hoja]")).toHaveText("Reimprimir hoja");
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-reimprimir-hoja]")).toHaveCount(0);

    // Publicar los cambios: versión 2; otra vez sin cambios no crea la 3.
    await banda(page).getByRole("button", { name: "Publicar los cambios" }).click();
    await expect(banda(page)).toContainText("versión 2", { timeout: 15_000 });
    expect(versiones(e)).toBe("1,2");
    await expect(banda(page).getByRole("button", { name: "Publicar los cambios" })).toHaveCount(0);
    const { data: otraVez } = await jefe
      .schema("app")
      .rpc("fn_publicar_dia", { p_fecha: e.manana });
    expect((otraVez as { version: number; nueva: boolean }).nueva).toBe(false);
    expect(versiones(e)).toBe("1,2");
  });
});

test.describe("El médico de base ve, no publica (390)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("banda publicada, hoja del día sí, la hoja de una cirugía sí; todas y publicar no", async ({
    page,
  }) => {
    const e = await sembrar();
    const jefe = await clienteJefe(e.j);
    const { error } = await jefe.schema("app").rpc("fn_publicar_dia", { p_fecha: e.manana });
    expect(error).toBeNull();
    await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.j.medicos[0])}`);
    await expect(page).toHaveURL(/\/hoy$/);
    await page.goto("/quirofano");
    await page.getByRole("button", { name: "Más opciones de Mi servicio" }).click();
    await page.getByRole("menuitem", { name: "Ver mañana" }).click();
    await expect(banda(page)).toContainText("Publicada");
    await expect(banda(page).getByRole("button", { name: /Publicar/ })).toHaveCount(0);
    await expect(banda(page).locator("[data-hoja-dia]")).toBeVisible();
    await expect(banda(page).locator("[data-hojas-quirurgicas]")).toHaveCount(0);
    await sinColisiones(page, "medico", [390, 320]);
    // La ruta tampoco se las da (lo decide la base).
    const r = await page.request.get(`/api/quirofano/pdf?tipo=hoja_quirurgica&fecha=${e.manana}`);
    expect(r.status()).toBe(403);
    expect(r.headers()["cache-control"]).toContain("no-store");
    // Varias a la vez, tampoco.
    const varias = await page.request.get(
      `/api/quirofano/pdf?${new URLSearchParams({
        tipo: "hoja_quirurgica",
        fecha: e.manana,
        programaciones: e.programaciones.slice(0, 2).join(","),
      })}`,
    );
    expect(varias.status()).toBe(403);
    await pdfDe(page, { tipo: "hoja_dia", fecha: e.manana });
    // 0972: la hoja de UNA cirugía sí, aunque nunca se haya impreso.
    expect(hojasImpresas(e)).toBe("0");
    const una = await pdfDe(page, {
      tipo: "hoja_quirurgica",
      fecha: e.manana,
      programaciones: e.programaciones[0],
    });
    expect(await textoDePdf(una)).toContain("Hoja quirúrgica");
    expect(hojasImpresas(e)).toBe("1");
  });
});
