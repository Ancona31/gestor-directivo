import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { abrirSeccion } from "./apoyo/secciones";
import {
  clienteDePruebas,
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

// La antigüedad no se puede falsear; anular en vez de borrar; alerta de pendientes antiguos
// (docs/decisiones/2026-11-30-historial-de-pendientes.md, última sección). Contra el Supabase
// local, con datos ficticios. Lo "viejo" se fabrica con fechas relativas a now() en la base: no
// depende de la hora del día. Capturas en docs/capturas/f1-antiguedad-alerta/ solo con
// CAPTURAS_ANTIGUEDAD=1.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_ANTIGUEDAD === "1";
const RAIZ = resolve("docs/capturas/f1-antiguedad-alerta");
const bd = () => clienteDePruebas();
const nss = () => String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10);

interface Escenario {
  j: Jefatura;
  estanciaId: string;
  nombre: string;
  viejoId: string;
  viejo: string;
  /** Dispositivo del residente (API), ya con su sesión. */
  d: Awaited<ReturnType<typeof dispositivoDe>>;
}

/** Servicio con un paciente y una interconsulta pedida hace 4 días por el residente. */
async function escenario(nombre: string): Promise<Escenario> {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: nss(),
    p_agregado: "1M1950OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: "AA-7",
  });
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  const residente = await idDe(j.servicioId, j.residente);
  const viejo = "Interconsulta a Cardiología";
  // Como si se hubiera pedido hace 4 días (la base pone el nacimiento = creado_en). Escrito a
  // mano («escrito», como lo deja «Agregar pendiente»; 0606: anular depende del origen real).
  const viejoId =
    psql(`insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen,
                                                        datos, creado_en, actualizado_en, creado_por)
                        select e.unidad_id, e.servicio_id, e.id, 'otro', '${viejo}', 'manual',
                               '{"escrito": true}', now() - interval '4 days 2 hours',
                               now() - interval '4 days 2 hours', '${residente}'
                          from public.estancias e where e.id = '${estanciaId}'
                        returning id`);
  return { j, estanciaId, nombre, viejoId, viejo, d };
}

async function entrarResidente(page: Page, j: Jefatura) {
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

async function ficha(page: Page, ruta: string, nombre: string) {
  await page.goto(ruta);
  const f = page
    .getByRole("complementary", { name: nombre })
    .or(page.getByRole("region", { name: nombre, exact: true }));
  // La ficha se pinta en el cliente al hidratar (portal): se espera la carga y su aparición.
  await page.waitForLoadState("load");
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

async function estado(id: string) {
  const { data } = await bd()
    .from("pendientes")
    .select("estado, cierre_decision, cierre_nota, cerrado_por, nacio_en, creado_en, nacio_de")
    .eq("id", id)
    .single();
  return data!;
}

async function abiertoDe(estanciaId: string, descripcion: string) {
  const { data } = await bd()
    .from("pendientes")
    .select("id, nacio_en, nacio_de, creado_en")
    .eq("estancia_id", estanciaId)
    .eq("estado", "abierto")
    .ilike("descripcion", descripcion)
    .maybeSingle();
  return data;
}

function preferir(j: Jefatura, nombre: string, tema: string, apariencia: "clara" | "oscura") {
  psql(`insert into public.preferencias_apariencia (unidad_id, servicio_id, personal_id, tema_claro, intensidad, apariencia)
        select unidad_id, servicio_id, id, '${tema}', 100, '${apariencia}'
          from public.personal where servicio_id = '${j.servicioId}' and nombre_completo = '${nombre}'
        on conflict (personal_id) do update set tema_claro = excluded.tema_claro,
          intensidad = excluded.intensidad, apariencia = excluded.apariencia`);
}

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

test.describe("residente", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.beforeEach(async ({ context }) => {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  });

  test("lo viejo se resalta en la ficha y en Hoy; deshacer no reinicia el contador", async ({
    page,
  }) => {
    const e = await escenario("Paciente Prueba Antigüedad");
    await entrarResidente(page, e.j);

    // Hoy en el piso: la antigüedad desde el nacimiento, resaltada (pasa de 72 h).
    await page.goto("/hoy");
    await page.waitForLoadState("load");
    await abrirSeccion(page, "pendientes");
    await page
      .getByRole("button", { name: /^Otros: / })
      .first()
      .click();
    const enHoy = page.locator("[data-antiguedad]", { hasText: "hace 4 días" });
    await expect(enHoy.first()).toBeVisible({ timeout: 15_000 });
    await expect(enHoy.first()).toHaveAttribute("data-alerta", "");
    // Lo recién pedido no se resalta.
    await expect(page.locator("[data-antiguedad][data-alerta]")).toHaveCount(1);

    const f = await ficha(page, `/censo?paciente=${e.estanciaId}`, e.nombre);
    const renglon = f.getByRole("button", { name: `Resolver: ${e.viejo}` });
    await expect(renglon).toContainText("hace 4 días");
    await expect(renglon.locator("[data-alerta]")).toHaveText("hace 4 días");
    // El residente no lo anula: ya pasaron sus 10 minutos (no se le ofrece). Lo escribió él: sí
    // puede decir «No aplica» con motivo (0606).
    await f.getByRole("button", { name: `Opciones: ${e.viejo}` }).click();
    const opciones = page.getByRole("dialog", { name: e.viejo });
    await expect(opciones.getByRole("button", { name: "No aplica", exact: true })).toBeVisible();
    await expect(opciones.getByRole("button", { name: /^Anular pendiente/ })).toHaveCount(0);
    await opciones.getByRole("button", { name: "Cerrar", exact: true }).click();
    await expect(opciones).toBeHidden();

    // Lo marca hecho y lo deshace: vuelve con sus 4 días (antes volvía a "hace un momento").
    // «Otro» se cierra diciendo cómo (0401): una frase de un toque y «Hecho».
    await renglon.click();
    const como = page.getByRole("dialog", { name: "¿Quedó hecho?" });
    await como.getByRole("button", { name: "Hecho, sin novedad" }).click();
    await como.getByRole("button", { name: "Hecho", exact: true }).click();
    const aviso = page.getByRole("status").filter({ hasText: "Hecho, sin novedad" });
    await aviso.getByRole("button", { name: "Deshacer" }).click();
    await expect(f.getByRole("button", { name: `Resolver: ${e.viejo}` })).toContainText(
      "hace 4 días",
      { timeout: 15_000 },
    );
    const reabierto = await abiertoDe(e.estanciaId, e.viejo);
    expect(reabierto?.nacio_de).toBe(e.viejoId);
    expect(reabierto?.nacio_en).toBe((await estado(e.viejoId)).nacio_en);
  });

  test("anular lo agregado por error: motivo de un toque, en sus primeros 10 minutos", async ({
    page,
  }) => {
    const e = await escenario("Paciente Prueba Anular");
    const { data, error } = await e.d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: e.estanciaId,
      p_tipo: "otro",
      p_descripcion: "Pedir silla de ruedas",
      p_datos: { escrito: true },
    } as never);
    if (error) throw new Error(error.message);
    const id = (data as { id: string }).id;
    await entrarResidente(page, e.j);

    const f = await ficha(page, `/censo?paciente=${e.estanciaId}`, e.nombre);
    // El ⋯ aparece al hidratar (lleva el reloj del plazo): solo en el que agregó él y es reciente.
    await f.getByRole("button", { name: "Opciones: Pedir silla de ruedas" }).click();
    const hoja = page.getByRole("dialog", { name: "Pedir silla de ruedas" });
    await expect(hoja.getByText("Nació")).toBeVisible();
    await hoja.getByRole("button", { name: /^Anular pendiente · quedan? / }).click();
    const motivo = page.getByRole("dialog", { name: "¿Por qué se anula?" });
    for (const m of ["Repetido", "Paciente equivocado", "No se pidió", "Otro"])
      await expect(motivo.getByRole("button", { name: m, exact: true })).toBeVisible();
    await motivo.getByRole("button", { name: "Repetido", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Pendiente anulado" })).toBeVisible();
    await expect(f.getByRole("button", { name: "Resolver: Pedir silla de ruedas" })).toHaveCount(
      0,
      { timeout: 15_000 },
    );
    const x = await estado(id);
    expect(x).toMatchObject({
      estado: "cancelado",
      cierre_decision: "anulado",
      cierre_nota: "Repetido",
    });
    expect(x.cerrado_por).toBe(await idDe(e.j.servicioId, e.j.residente));
    // El residente no ve la lista de anulados (es del jefe).
    await expect(f.getByRole("button", { name: /^Anulados/ })).toHaveCount(0);
    // Desde el 2 dic (punto 31; 0370) sí ve «Pendientes más antiguos» de su servicio, en Resumen de
    // piso; la ruta anterior del jefe lo lleva ahí.
    await page.goto("/jefatura/pendientes");
    await expect(page).toHaveURL(/\/hoy\/pendientes$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Pendientes más antiguos" }),
    ).toBeVisible();
  });
});

test.describe("jefe", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.beforeEach(async ({ context }) => {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  });

  test("Resumen de piso: los más antiguos con su alerta; la ficha en ese pendiente; vista completa y anulación", async ({
    page,
  }) => {
    const e = await escenario("Paciente Prueba Tablero");
    await entrarJefe(page, e.j);
    // El tablero ya no los enlista (2 dic, puntos 28–31): se mudaron a Resumen de piso.
    await expect(page.locator("[data-pendiente-antiguo]")).toHaveCount(0);
    await page.goto("/hoy");
    await abrirSeccion(page, "pendientes");
    const renglon = page.locator("[data-renglon-antiguos]");
    await expect(renglon.locator("[data-conteo-alerta]")).toHaveText("1 con más de 72 h");
    await expect(renglon).toContainText("El más viejo, hace 4 días");
    await renglon.click();
    await expect(page).toHaveURL(/\/hoy\/pendientes$/);
    const primero = page
      .locator("[data-pendiente-antiguo]")
      .getByRole("link")
      .filter({ hasText: e.viejo });
    await expect(primero).toContainText("hace 4 días");
    await expect(primero).toContainText(`Lo pidió ${e.j.residente}`);
    await expect(primero.locator("[data-alerta]")).toBeVisible();
    // Del más viejo al más nuevo: la interconsulta va primero.
    await expect(page.locator("[data-pendiente-antiguo]").first()).toContainText(e.viejo);

    // Cada renglón abre la ficha en ese pendiente.
    await primero.click();
    await expect(page).toHaveURL(
      new RegExp(`/censo\\?paciente=${e.estanciaId}&pendiente=${e.viejoId}`),
    );
    const f = page
      .getByRole("complementary", { name: e.nombre })
      .or(page.getByRole("region", { name: e.nombre, exact: true }));
    await expect(f).toBeVisible({ timeout: 20_000 });
    // Para el jefe, el toque del renglón es «Asignar» (0401: asignar y dirigir).
    await expect(f.getByRole("button", { name: `Asignar: ${e.viejo}` })).toBeFocused({
      timeout: 10_000,
    });

    // El jefe anula sin plazo, con "Otro" y su motivo.
    await f.getByRole("button", { name: `Opciones: ${e.viejo}` }).click();
    await page
      .getByRole("dialog", { name: e.viejo })
      .getByRole("button", { name: "Anular pendiente", exact: true })
      .click();
    const motivo = page.getByRole("dialog", { name: "¿Por qué se anula?" });
    await motivo.getByRole("button", { name: "Otro", exact: true }).click();
    await motivo.getByLabel("Motivo").fill("Lo pidió otro servicio");
    await motivo.getByRole("button", { name: "Anular", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Pendiente anulado" })).toBeVisible();
    // Lo ve apagado en el historial: "Anulado · motivo · quién".
    const anulados = f.getByRole("button", { name: /^Anulados/ });
    await expect(anulados).toBeVisible({ timeout: 15_000 });
    await anulados.click();
    const hoja = page.getByRole("dialog", { name: "Anulados" });
    await expect(hoja.getByRole("button", { name: `Ver: ${e.viejo}` })).toContainText(
      `Lo pidió otro servicio · ${e.j.jefe}`,
    );
    await captura(page, "05-ficha-anulado-1440-claro");
    const x = await estado(e.viejoId);
    expect(x).toMatchObject({ cierre_decision: "anulado", cierre_nota: "Lo pidió otro servicio" });

    // Si se vuelve a pedir enseguida, hereda el nacimiento (rastro: nacio_de).
    await e.d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: e.estanciaId,
      p_tipo: "otro",
      p_descripcion: e.viejo,
    } as never);
    const otra = await abiertoDe(e.estanciaId, e.viejo);
    expect(otra?.nacio_de).toBe(e.viejoId);

    // Vista completa, filtrable por tipo (la ruta anterior del jefe redirige aquí).
    await page.goto("/jefatura/pendientes");
    await expect(page).toHaveURL(/\/hoy\/pendientes$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Pendientes más antiguos" }),
    ).toBeVisible();
    await expect(page.locator("[data-pendiente-antiguo]").first()).toContainText(e.viejo);
    // «‹ Resumen» vuelve a Resumen de piso.
    await expect(
      page.getByRole("link", { name: "Resumen", exact: true }).filter({ visible: true }),
    ).toHaveCount(1);
    const filtro = page.getByRole("navigation", { name: "Filtrar por tipo" });
    await filtro.getByRole("link", { name: /^Laboratorios/ }).click();
    await expect(page).toHaveURL(/grupo=laboratorios/);
    await expect(page.locator("[data-pendiente-antiguo]").filter({ hasText: e.viejo })).toHaveCount(
      0,
    );
    await expect(page.locator("[data-pendiente-antiguo]").first()).toBeVisible();
  });

  test("Configuración › Servicio: el umbral lo pone el jefe", async ({ page }) => {
    const e = await escenario("Paciente Prueba Umbral");
    await entrarJefe(page, e.j);
    await page.goto("/jefatura/servicio");
    const lista = page
      .getByRole("region", { name: "Pendientes antiguos" })
      .or(page.locator("section", { hasText: "Pendientes antiguos" }));
    const de96 = page.getByRole("button", { name: /Más de 4 días/ });
    // La fila responde cuando el cliente ya hidrató: se reintenta hasta ver el aviso.
    await expect(async () => {
      await de96.click();
      await expect(page.getByText("Pendientes antiguos: más de 4 días.")).toBeVisible({
        timeout: 2_000,
      });
    }).toPass({ timeout: 20_000 });
    expect(psql(`select app.config_censo('${e.j.servicioId}') ->> 'alerta_pendiente_horas'`)).toBe(
      "96",
    );
    await expect(lista.first()).toBeVisible();
    // Con 4 días de umbral, la interconsulta (4 días 2 h) sigue en alerta; con 7 días, no.
    await page.goto("/hoy");
    await expect(page.locator("[data-renglon-antiguos] [data-conteo-alerta]")).toHaveText(
      "1 con más de 4 días",
    );
    psql(`update public.configuracion_servicio
             set banderas = jsonb_set(banderas, '{censo}', coalesce(banderas -> 'censo', '{}') || '{"alerta_pendiente_horas": 168}')
           where servicio_id = '${e.j.servicioId}'`);
    await page.reload();
    await expect(page.locator("[data-renglon-antiguos] [data-conteo-alerta]")).toHaveText(
      "Ninguno con más de 7 días",
    );
  });
});

test.describe("teléfono del residente", () => {
  test("el renglón de pendientes antiguos de Resumen de piso lleva a la vista completa", async ({
    browser,
  }) => {
    const ctx = await contexto(browser, 390, false);
    const page = await ctx.newPage();
    const e = await escenario("Paciente Prueba Telefono");
    await entrarResidente(page, e.j);
    await abrirSeccion(page, "pendientes");
    const renglon = page.getByRole("link", { name: /Pendientes más antiguos/ });
    await expect(renglon).toContainText("1 con más de 72 h");
    await renglon.click();
    await expect(page).toHaveURL(/\/hoy\/pendientes$/);
    await expect(page.locator("[data-pendiente-antiguo]").first()).toContainText(e.viejo);
    await ctx.close();
  });
});

// ── Capturas (solo con CAPTURAS_ANTIGUEDAD=1) ────────────────────────────────────
async function contexto(navegador: Browser, ancho: number, oscuro: boolean) {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: oscuro ? "dark" : "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
}

test("capturas: tablero, vista completa, ficha con más de 72 h y anulado", async ({ browser }) => {
  test.skip(!CAPTURAS, "Solo con CAPTURAS_ANTIGUEDAD=1");
  test.setTimeout(600_000);
  const e = await escenario("Paciente Prueba Capturas");
  const residente = await idDe(e.j.servicioId, e.j.residente);
  // Más contenido: otro paciente con labs de hace 3 días y medio y uno de hace 5 h; y un anulado.
  const { data } = await e.d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: "Paciente Prueba Dos",
    p_via_ingreso: "urgencias",
    p_nss: nss(),
    p_agregado: "1F1971OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: "AA-9",
  });
  const otra = (data as { estancia_id: string }).estancia_id;
  psql(`insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, creado_en, actualizado_en, creado_por)
        select e.unidad_id, e.servicio_id, e.id, 'actualizar_labs', 'manual', now() - interval '3 days 14 hours',
               now() - interval '3 days 14 hours', '${residente}'
          from public.estancias e where e.id = '${otra}';
        insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, creado_en,
                                       actualizado_en, creado_por)
        select e.unidad_id, e.servicio_id, e.id, 'otro', 'Valoración por Medicina Interna', 'manual',
               now() - interval '5 hours', now() - interval '5 hours', '${residente}'
          from public.estancias e where e.id = '${otra}';
        insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, creado_en,
                                       actualizado_en, creado_por, estado, cerrado_en, cerrado_por, cierre_decision,
                                       cierre_nota)
        select e.unidad_id, e.servicio_id, e.id, 'otro', 'Pedir silla de ruedas', 'manual', now() - interval '2 days',
               now() - interval '2 days', '${residente}', 'cancelado', now() - interval '2 days',
               '${residente}', 'anulado', 'Repetido'
          from public.estancias e where e.id = '${e.estanciaId}'`);
  const ficha1 = `/censo?paciente=${e.estanciaId}&pendiente=${e.viejoId}`;
  for (const tema of ["actual", "verde"]) {
    for (const oscuro of [false, true]) {
      preferir(e.j, e.j.jefe, tema, oscuro ? "oscura" : "clara");
      for (const ancho of [1440, 390]) {
        const ctx = await contexto(browser, ancho, oscuro);
        const page = await ctx.newPage();
        await entrarJefe(page, e.j);
        const sufijo = `${ancho}-${oscuro ? "oscuro" : "claro"}-${tema}`;
        await captura(page, `01-tablero-${sufijo}`);
        if (ancho === 1440) {
          await page
            .getByRole("region", { name: "Pendientes más antiguos" })
            .scrollIntoViewIfNeeded();
          await captura(page, `01b-tablero-tarjeta-${sufijo}`);
        }
        await page.goto("/jefatura/pendientes");
        await page.waitForLoadState("load");
        await captura(page, `02-vista-completa-${sufijo}`);
        const f = await ficha(page, ficha1, e.nombre);
        // Abierta "en ese pendiente": el renglón queda a la vista y con el foco.
        // Para el jefe, el toque del renglón es «Asignar» (0401: asignar y dirigir).
        await expect(f.getByRole("button", { name: `Asignar: ${e.viejo}` })).toBeFocused({
          timeout: 10_000,
        });
        await captura(page, `03-ficha-mas-de-72h-${sufijo}`);
        await f.getByRole("button", { name: /^Anulados/ }).click();
        await captura(page, `04-ficha-anulados-${sufijo}`);
        await page
          .getByRole("dialog", { name: "Anulados" })
          .getByRole("button", { name: /^Ver: / })
          .click();
        await captura(page, `05-anulado-detalle-${sufijo}`);
        await ctx.close();
      }
    }
  }
  // Hoy en el piso del residente, con el resaltado.
  for (const oscuro of [false, true]) {
    preferir(e.j, e.j.residente, "actual", oscuro ? "oscura" : "clara");
    const ctx = await contexto(browser, 1440, oscuro);
    const page = await ctx.newPage();
    await entrarResidente(page, e.j);
    await page.waitForLoadState("load");
    await page
      .getByRole("button", { name: /^Otros: / })
      .first()
      .click();
    await captura(page, `06-hoy-antiguedad-1440-${oscuro ? "oscuro" : "claro"}-actual`);
    await ctx.close();
  }
});
