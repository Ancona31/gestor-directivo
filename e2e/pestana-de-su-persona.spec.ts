import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  crearEnlacePiso,
  darPin,
  dispositivoDe,
  envejecerSesion,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  revocarSesion,
  sembrarJefatura,
  sesionesDe,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * La regla (src/lib/navegacion/pestana.ts): al salir o cambiar de persona, la pestaña no conserva nada
 * de la cuenta anterior, ni a la vista ni guardado ni en pantallas ocultas; al bloquearse, quien vuelve
 * retoma lo suyo. Dos hospitales en la misma pestaña, y todo otra vez tras recargar. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);

interface Hospital {
  j: Jefatura;
  estanciaId: string;
  /** Lo que solo es de este hospital y no debe quedar en la pestaña: nombres e id. */
  marcas: string[];
}

async function hospital(cama: string, apellido: string): Promise<Hospital> {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const paciente = `Zenaida ${apellido} Ficticia`;
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: paciente,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1F1980OR",
    p_diagnostico_cie10: "S82.6",
    p_diagnostico_texto: "Fractura de tobillo, Weber B",
    p_lado: "izquierdo",
    p_cama: cama,
    p_requiere_protocolo: false,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_tratamiento_requerido: "Reducción abierta y fijación con placa",
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const { estancia_id: estanciaId } = data as { estancia_id: string };
  return { j, estanciaId, marcas: [paciente, estanciaId, ESCRITO] };
}

const ESCRITO = "Dra. Borrador A Medias";
const REPROGRAMAR = "argus:reprogramar-cerrada:";
const DEL_EQUIPO = "gd_efectos";

async function telefono(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return ctx.newPage();
}

async function entrarJefe(page: Page, j: Jefatura) {
  if (!/\/entrar$/.test(page.url())) await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

async function entrarConEnlace(page: Page, j: Jefatura, nombre: string) {
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
}

async function enElPiso(page: Page, nombre: string) {
  await expect(page.getByRole("heading", { name: "¿Quién eres?" })).toBeVisible();
  const campo = page.getByLabel("Escribe tu nombre");
  await esperarHidratacion(campo);
  await campo.fill(nombre);
  await page.getByRole("button", { name: new RegExp(nombre) }).click();
  await page.getByLabel("Tu PIN").fill(PIN_DE_PRUEBA);
  await expect(page).toHaveURL(/\/hoy$/, { timeout: 20_000 });
}

/** Va a otra pantalla sin recargar, como un enlace de la app. */
async function ir(page: Page, ruta: string) {
  await page.waitForFunction(() => "next" in window);
  await page.evaluate(
    (r) =>
      (window as unknown as { next: { router: { push(x: string): void } } }).next.router.push(r),
    ruta,
  );
  await page.waitForURL((u) => u.pathname === ruta);
}

const pastilla = (page: Page) => page.locator("[data-pastilla-pase]").filter({ visible: true });
/** Resumen de piso ya con lo suyo: cada hospital de estas pruebas tiene un paciente. */
const conSuPiso = (page: Page) =>
  page
    .getByText(/· 1 paciente$/)
    .filter({ visible: true })
    .first();
const nombreDelAlta = (page: Page) => page.getByRole("textbox").filter({ visible: true }).first();
const guardado = (page: Page) =>
  page.evaluate(() => ({ sesion: { ...sessionStorage }, local: { ...localStorage } }));

/** Deja lo que una guardia deja a medias: el pase, un embudo y un aviso cerrado. */
async function dejarAMedias(page: Page, h: Hospital, { conAlta = false } = {}) {
  if (conAlta) {
    await ir(page, "/jefatura/plantilla/alta");
    await esperarHidratacion(nombreDelAlta(page));
    await nombreDelAlta(page).fill(ESCRITO);
    await expect.poll(async () => JSON.stringify(await guardado(page))).toContain(ESCRITO);
  }
  await ir(page, "/hoy/pase");
  await expect(page.locator("[data-tarjeta-pase][data-actual]:visible")).toBeVisible();
  await expect.poll(async () => (await guardado(page)).sesion["argus.pase.retorno"]).toBeTruthy();
  await ir(page, "/hoy");
  await expect(pastilla(page)).toBeVisible();
  await page.evaluate(
    ([k, equipo]) => {
      localStorage.setItem(k, "motivo");
      localStorage.setItem(equipo, "ligero");
      (window as unknown as { __deAntes: boolean }).__deAntes = true;
    },
    [REPROGRAMAR + h.estanciaId, DEL_EQUIPO],
  );
}

const esDeAntes = (page: Page) =>
  page.evaluate(() => "__deAntes" in window).catch(() => true as const);

/** Nada de la anterior: ni guardado, ni en el documento (también lo oculto). Lo del equipo sigue. */
async function nadaDe(page: Page, h: Hospital) {
  expect(await esDeAntes(page)).toBe(false);
  const { sesion, local } = await guardado(page);
  const todo = JSON.stringify([sesion, local]);
  for (const m of h.marcas) expect(todo).not.toContain(m);
  expect(local[DEL_EQUIPO]).toBe("ligero");
  const documento = await page.evaluate(() => document.documentElement.outerHTML);
  for (const m of [...h.marcas, h.j.jefe]) expect(documento).not.toContain(m);
}

/** Lo mismo, y otra vez tras recargar. */
async function nadaDeNiAlRecargar(page: Page, h: Hospital) {
  await nadaDe(page, h);
  await expect(pastilla(page)).toHaveCount(0);
  await page.reload();
  await nadaDe(page, h);
  await expect(pastilla(page)).toHaveCount(0);
}

test("jefe a jefe: al salir queda la entrada sola, y el otro empieza en blanco", async ({
  browser,
}) => {
  const [a, b] = [await hospital("977", "Muestrauno"), await hospital("302", "Muestrados")];
  const page = await telefono(browser);
  await entrarJefe(page, a.j);
  await dejarAMedias(page, a, { conAlta: true });
  await ir(page, "/mas");
  await page.getByRole("button", { name: "Cerrar sesión" }).tap();
  await expect.poll(() => esDeAntes(page)).toBe(false);
  await expect(page).toHaveURL(/\/entrar$/);
  await nadaDe(page, a);
  expect((await guardado(page)).sesion).toEqual({});

  await entrarJefe(page, b.j);
  await nadaDe(page, a);
  await ir(page, "/hoy");
  await expect(conSuPiso(page)).toBeVisible();
  await nadaDeNiAlRecargar(page, a);
  await ir(page, "/jefatura/plantilla/alta");
  await expect(nombreDelAlta(page)).toHaveValue("");
  await page.reload();
  await expect(nombreDelAlta(page)).toHaveValue("");
});

test("jefe a residente de otro hospital, sin que el jefe salga antes", async ({ browser }) => {
  const [a, b] = [await hospital("977", "Muestrauno"), await hospital("302", "Muestrados")];
  const page = await telefono(browser);
  await entrarJefe(page, a.j);
  await dejarAMedias(page, a, { conAlta: true });
  await entrarConEnlace(page, b.j, b.j.residente);
  await nadaDeNiAlRecargar(page, a);
});

test("personal a personal de otro hospital, en el mismo teléfono", async ({ browser }) => {
  const [a, b] = [await hospital("977", "Muestrauno"), await hospital("302", "Muestrados")];
  const page = await telefono(browser);
  await entrarConEnlace(page, a.j, a.j.residente);
  await dejarAMedias(page, a);
  await entrarConEnlace(page, b.j, b.j.residente);
  await nadaDeNiAlRecargar(page, a);
});

for (const recarga of [false, true])
  test(`computadora del piso${recarga ? ", recargando" : ""}: quien vuelve retoma lo suyo; quien sigue, nada`, async ({
    browser,
  }) => {
    const a = await hospital("977", "Muestrauno");
    const [uno, dos] = [a.j.residente, a.j.medicos[0]];
    for (const n of [uno, dos]) darPin(await idDe(a.j.servicioId, n), PIN_DE_PRUEBA);
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 860 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    await page.goto(`/e/${await crearEnlacePiso(a.j.servicioId)}`);
    await enElPiso(page, uno);
    await dejarAMedias(page, a);

    const bloquear = async () => {
      for (const s of await sesionesDe(a.j.servicioId))
        if (!s.revocada_en) envejecerSesion(s.id, 16);
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await expect(page).toHaveURL(/\/desbloquear/);
      if (recarga) await page.reload();
    };
    const loDeUno = async () => {
      const { sesion, local } = await guardado(page);
      return [sesion["argus.pase.retorno"], local[REPROGRAMAR + a.estanciaId]].filter(Boolean)
        .length;
    };

    await bloquear();
    expect(await loDeUno()).toBe(2);
    // Un PIN equivocado no cuenta como otra persona.
    const campo = page.getByLabel("Escribe tu nombre");
    await esperarHidratacion(campo);
    await campo.fill(dos);
    await page.getByRole("button", { name: new RegExp(dos) }).click();
    await page.getByLabel("Tu PIN").fill("000111");
    await expect(page.getByText("Nombre o PIN incorrectos.")).toBeVisible();
    expect(await loDeUno()).toBe(2);
    await page.getByRole("button", { name: "No soy yo" }).click();
    await enElPiso(page, uno);
    await expect(pastilla(page)).toBeVisible();
    expect(await loDeUno()).toBe(2);

    await bloquear();
    await enElPiso(page, dos);
    await expect(conSuPiso(page)).toBeVisible();
    await expect(pastilla(page)).toHaveCount(0);
    expect(await loDeUno()).toBe(0);
    if (recarga) await page.reload();
    await expect(pastilla(page)).toHaveCount(0);

    // «Terminar» es salir: tampoco queda para quien termina.
    await dejarAMedias(page, a);
    await page.getByRole("button", { name: "Terminar" }).click();
    await expect.poll(() => esDeAntes(page)).toBe(false);
    await expect(page).toHaveURL(/\/desbloquear/);
    expect(await loDeUno()).toBe(0);
  });

test("bloqueo en su teléfono: la misma persona retoma lo que dejó, también recargando", async ({
  browser,
}) => {
  const a = await hospital("977", "Muestrauno");
  const page = await telefono(browser);
  await entrarConEnlace(page, a.j, a.j.residente);
  await dejarAMedias(page, a);
  for (const recarga of [false, true]) {
    for (const s of await sesionesDe(a.j.servicioId)) if (!s.revocada_en) envejecerSesion(s.id, 16);
    await page.goto("/hoy");
    await expect(page).toHaveURL(/\/desbloquear/);
    if (recarga) await page.reload();
    await page.getByLabel("Tu PIN").fill(PIN_DE_PRUEBA);
    await expect(page).toHaveURL(/\/hoy$/, { timeout: 20_000 });
    await expect(pastilla(page)).toBeVisible();
    expect((await guardado(page)).local[REPROGRAMAR + a.estanciaId]).toBe("motivo");
  }
  // «Cerrar sesión» sí es salir.
  await ir(page, "/mas");
  await page.getByRole("button", { name: /Cerrar sesión/ }).tap();
  await expect(page).toHaveURL(/\/desbloquear/);
  await expect.poll(() => esDeAntes(page)).toBe(false);
  await nadaDe(page, a);
});

test("dos pestañas: salir en una vacía la otra, y la otra termina en la entrada", async ({
  browser,
}) => {
  const a = await hospital("977", "Muestrauno");
  const una = await telefono(browser);
  await entrarJefe(una, a.j);
  await dejarAMedias(una, a);
  const otra = await una.context().newPage();
  await otra.goto("/hoy");
  await dejarAMedias(otra, a);
  // Abrir otra pestaña no le quita nada a la primera.
  await expect(pastilla(una)).toBeVisible();
  await ir(otra, "/mas");
  await otra.getByRole("button", { name: "Cerrar sesión" }).tap();
  await expect(otra).toHaveURL(/\/entrar$/);
  await expect(una).toHaveURL(/\/entrar/, { timeout: 20_000 });
  for (const p of [una, otra]) {
    await expect.poll(() => esDeAntes(p)).toBe(false);
    await nadaDe(p, a);
  }
});

test("dos pestañas: si en una entra otra persona, la otra deja de ser de la anterior", async ({
  browser,
}) => {
  const [a, b] = [await hospital("977", "Muestrauno"), await hospital("302", "Muestrados")];
  const una = await telefono(browser);
  await entrarJefe(una, a.j);
  await dejarAMedias(una, a);
  const otra = await una.context().newPage();
  await entrarConEnlace(otra, b.j, b.j.residente);
  await expect.poll(() => esDeAntes(una), { timeout: 20_000 }).toBe(false);
  await expect(una).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await nadaDe(una, a);
  await nadaDe(otra, a);
});

test("sesión revocada: la entrada llega sola, sin nada de antes", async ({ browser }) => {
  const a = await hospital("977", "Muestrauno");
  const page = await telefono(browser);
  await entrarConEnlace(page, a.j, a.j.residente);
  await dejarAMedias(page, a);
  for (const s of await sesionesDe(a.j.servicioId)) if (!s.revocada_en) await revocarSesion(s.id);
  // Sigue tocando la app: el servidor lo lleva a la entrada.
  await page.evaluate(() =>
    (window as unknown as { next: { router: { push(x: string): void } } }).next.router.push(
      "/censo",
    ),
  );
  await expect(page).toHaveURL(/\/sin-acceso$/, { timeout: 20_000 });
  await expect.poll(() => esDeAntes(page)).toBe(false);
  await nadaDe(page, a);
});

test("un enlace que no sirve no le quita nada a quien sigue con su sesión", async ({ browser }) => {
  const a = await hospital("977", "Muestrauno");
  const page = await telefono(browser);
  await entrarConEnlace(page, a.j, a.j.residente);
  await dejarAMedias(page, a);
  await page.goto("/e/no-es-un-enlace");
  await expect(page).toHaveURL(/\/sin-acceso$/);
  await page.goto("/hoy");
  await expect(pastilla(page)).toBeVisible();
});
