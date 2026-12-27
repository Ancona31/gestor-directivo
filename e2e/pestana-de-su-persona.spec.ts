import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlace,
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
  psql,
  revocarSesion,
  sembrarJefatura,
  sesionesDe,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * La regla (src/lib/navegacion/pestana.ts): al salir o cambiar de persona, la pestaña no conserva nada
 * de la cuenta anterior, ni a la vista ni guardado ni en pantallas ocultas; al bloquearse o terminar la
 * sesión sola, quien vuelve retoma lo suyo y mientras tanto nada lo enseña. Dos hospitales en la misma
 * pestaña, y todo otra vez tras recargar. Datos ficticios.
 *
 * Lo de «lo escrito» corre en teléfono; con ANCHO=1280, en escritorio.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);

interface Hospital {
  j: Jefatura;
  estanciaId: string;
  /** Lo que solo es de este hospital y no debe quedar en la pestaña: nombres e id. */
  marcas: string[];
}

/** Con `zona`, el hospital nace con ella: con pacientes ya no se cambia (1392). */
async function hospital(cama: string, apellido: string, zona?: string): Promise<Hospital> {
  const j = await sembrarJefatura();
  if (zona)
    psql(`update public.unidades set zona_horaria = '${zona}'
           where id = (select unidad_id from public.servicios where id = '${j.servicioId}')`);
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

/** Puede seguir guardado para ella, pero nada lo pinta. */
async function nadaALaVistaDe(page: Page, h: Hospital) {
  await expect(pastilla(page)).toHaveCount(0);
  const documento = await page.evaluate(() => document.documentElement.outerHTML);
  for (const m of h.marcas) expect(documento).not.toContain(m);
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

for (const ruta of ["/censo", "/pendientes"])
  test(`${ruta} abierta directo lleva la zona de su hospital, y la nueva si en otra pestaña entra alguien de otro`, async ({
    browser,
  }) => {
    const zonas = { a: "America/Tijuana", b: "America/Cancun" };
    const a = await hospital("977", "Muestrauno", zonas.a);
    const b = await hospital("302", "Muestrados", zonas.b);
    const una = await telefono(browser);
    await entrarConEnlace(una, a.j, a.j.residente);
    // La que mande el navegador no cuenta.
    await una.setExtraHTTPHeaders({ "x-zona-de-la-unidad": "Europe/Madrid" });
    /** La zona que el servidor puso en el marco de este documento. */
    const zona = () =>
      una.evaluate(
        () =>
          document.documentElement.innerHTML.match(
            /America\/(?:Tijuana|Cancun)|Europe\/Madrid/,
          )?.[0],
      );
    await una.goto(`${ruta}/a.b`);
    expect(await zona()).not.toBe("Europe/Madrid");
    await una.goto(ruta);
    await expect.poll(zona).toBe(zonas.a);
    await una.evaluate(() => {
      (window as unknown as { __deAntes?: boolean }).__deAntes = true;
    });

    const otra = await una.context().newPage();
    await entrarConEnlace(otra, b.j, b.j.residente);
    await expect.poll(() => esDeAntes(una), { timeout: 20_000 }).toBe(false);
    await expect(una).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
    await ir(una, ruta);
    await expect.poll(zona).toBe(zonas.b);
    await nadaALaVistaDe(una, a);
  });

test("sesión revocada: la entrada llega sola, sin nada de antes a la vista; si entra otra persona, se borra", async ({
  browser,
}) => {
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
  await nadaALaVistaDe(page, a);
  await entrarConEnlace(page, a.j, a.j.medicos[0]);
  await expect(conSuPiso(page)).toBeVisible();
  await expect(pastilla(page)).toHaveCount(0);
  const { sesion, local } = await guardado(page);
  expect([sesion["argus.pase.retorno"], local[REPROGRAMAR + a.estanciaId]]).toEqual([
    undefined,
    undefined,
  ]);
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

// ── Lo escrito a medias ──────────────────────────────────────────────────────────────────────────

const ANCHO = process.env.ANCHO === "1280" ? 1280 : 390;

/** Sin service worker, la red que la prueba retiene es la de verdad. */
async function navegador(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: ANCHO, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  return ctx.newPage();
}

const todoLoGuardado = async (page: Page) => JSON.stringify(await guardado(page));
const aMedias = (page: Page) => page.getByText("Ingreso a medias").filter({ visible: true });

async function escribirAlta(page: Page) {
  await page.goto("/jefatura/plantilla/alta");
  await esperarHidratacion(nombreDelAlta(page));
  await nombreDelAlta(page).fill(ESCRITO);
  await expect.poll(() => todoLoGuardado(page)).toContain(ESCRITO);
}

/** «Resumen de piso» con lo suyo ya leído: lo que no está, no va a salir después. */
async function hoyCompleto(page: Page) {
  await expect(page.getByText("Resumen de piso").filter({ visible: true }).first()).toBeVisible();
  await page.waitForLoadState("networkidle");
}

/** Un ingreso con su NSS y sin terminar; «Hoy» ofrece seguirlo. */
async function escribirIngreso(page: Page): Promise<string> {
  const nss = nssFicticio();
  await page.goto("/censo/ingresar?via=urgencias");
  const hoja = page.getByRole("dialog");
  await hoja.getByLabel("NSS").fill(nss);
  await hoja.getByRole("button", { name: "Continuar" }).first().click();
  await expect.poll(() => todoLoGuardado(page)).toContain(nss);
  await page.goto("/hoy");
  await expect(aMedias(page).first()).toBeVisible();
  return nss;
}

async function revocarTodas(j: Jefatura) {
  for (const s of await sesionesDe(j.servicioId)) if (!s.revocada_en) await revocarSesion(s.id);
}
async function vencerTodas(j: Jefatura) {
  for (const s of await sesionesDe(j.servicioId)) if (!s.revocada_en) envejecerSesion(s.id, 16);
}

/** Computadora del piso, con el PIN de las dos personas. */
async function piso(page: Page, j: Jefatura) {
  for (const n of [j.residente, j.medicos[0]]) darPin(await idDe(j.servicioId, n), PIN_DE_PRUEBA);
  await page.goto(`/e/${await crearEnlacePiso(j.servicioId)}`);
  await enElPiso(page, j.residente);
}

/** Pone su PIN: el servidor lo recibe y la respuesta no llega. */
async function pinSinRespuesta(page: Page, nombre: string) {
  let veces = 0;
  await page.route("**/desbloquear*", async (ruta) => {
    const suyo =
      ruta.request().method() === "POST" && ruta.request().postData()?.includes(PIN_DE_PRUEBA);
    if (!suyo || veces++) return ruta.continue();
    await ruta.fetch();
    await ruta.abort();
  });
  const campo = page.getByLabel("Escribe tu nombre");
  await esperarHidratacion(campo);
  await campo.fill(nombre);
  await page.getByRole("button", { name: new RegExp(nombre) }).click();
  await page.getByLabel("Tu PIN").fill(PIN_DE_PRUEBA);
  await expect(page.getByText("No llegó la respuesta", { exact: false })).toBeVisible();
}

test("la sesión del jefe termina sola: lo escrito espera, oculto, a que vuelva a entrar", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const page = await navegador(browser);
  await entrarJefe(page, j);
  await escribirAlta(page);
  await page.context().clearCookies({ name: /^sb-/ });
  await page.reload();
  await expect(page).toHaveURL(/\/entrar/);
  expect(await page.evaluate(() => document.documentElement.outerHTML)).not.toContain(ESCRITO);
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/jefatura/, { timeout: 20_000 });
  await page.goto("/jefatura/plantilla/alta");
  await expect(nombreDelAlta(page)).toHaveValue(ESCRITO);
});

test("le revocan la sesión: su ingreso a medias es para ella; si entra otra persona, se borra", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const page = await navegador(browser);
  await entrarConEnlace(page, j, j.residente);
  const nss = await escribirIngreso(page);
  const sacar = async () => {
    await revocarTodas(j);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page).toHaveURL(/\/sin-acceso/, { timeout: 30_000 });
    await expect(aMedias(page)).toHaveCount(0);
  };
  await sacar();
  await entrarConEnlace(page, j, j.residente);
  await expect(aMedias(page).first()).toBeVisible();

  await sacar();
  await entrarConEnlace(page, j, j.medicos[0]);
  await hoyCompleto(page);
  await expect(aMedias(page)).toHaveCount(0);
  expect(await todoLoGuardado(page)).not.toContain(nss);
});

for (const [boton, compartida] of [
  ["Cerrar sesión", false],
  ["Terminar", true],
] as const)
  test(`«${boton}» no borra nada si no se pudo bloquear, y lo dice`, async ({ browser }) => {
    const j = await sembrarJefatura();
    const page = await navegador(browser);
    if (compartida) await piso(page, j);
    else await entrarConEnlace(page, j, j.residente);
    const nss = await escribirIngreso(page);
    if (!compartida) await page.goto("/mas");
    const [suya] = (await sesionesDe(j.servicioId)).filter((s) => !s.revocada_en);
    const regla = `prueba_sin_bloqueo_${randomUUID().replaceAll("-", "")}`;
    // Solo a esta sesión: las demás pruebas usan la misma base.
    psql(`create function privado.${regla}() returns trigger language plpgsql as
            $$ begin raise exception 'prueba'; end $$;
          create trigger ${regla} before insert or update on privado.actividad_sesiones
            for each row when (new.sesion_id = '${suya.id}' and new.bloqueada_en is not null)
            execute function privado.${regla}()`);
    const aviso = page.locator(`[data-sin-respuesta="${boton}"]`);
    try {
      await page.getByRole("button", { name: new RegExp(`^${boton}`) }).click();
      await expect(aviso).toBeVisible();
      expect(await todoLoGuardado(page)).toContain(nss);
      expect(page.url()).not.toMatch(/desbloquear/);
    } finally {
      psql(`drop function privado.${regla}() cascade`);
    }
    await aviso.getByRole("button", { name: "Reintentar" }).click();
    await expect(page).toHaveURL(/\/desbloquear/);
    expect(await todoLoGuardado(page)).not.toContain(nss);
  });

test("computadora del piso: sin respuesta del PIN, la misma persona recarga y sigue su ingreso", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const page = await navegador(browser);
  await piso(page, j);
  await escribirIngreso(page);
  await page.goto("about:blank");
  await vencerTodas(j);
  await page.goto("/hoy");
  await expect(page).toHaveURL(/\/desbloquear/);
  await pinSinRespuesta(page, j.residente);
  await page.goto("/hoy");
  await expect(page).toHaveURL(/\/hoy$/);
  await expect(aMedias(page).first()).toBeVisible();
});

test("computadora del piso: si cambia la persona sin que llegue la respuesta, no ve ni queda nada de la anterior", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const page = await navegador(browser);
  await piso(page, j);
  const nss = await escribirIngreso(page);
  await vencerTodas(j);
  // Sin recargar: es el mismo documento.
  await page.evaluate(() => {
    (window as unknown as { __deAntes: boolean }).__deAntes = true;
    (window as unknown as { next: { router: { push(x: string): void } } }).next.router.push(
      "/censo",
    );
  });
  await expect(page).toHaveURL(/\/desbloquear/);
  await pinSinRespuesta(page, j.medicos[0]);
  // Desde aquí, cada cuadro que se pinta.
  let pintado = false;
  await page.exposeFunction("sePinto", () => void (pintado = true));
  await page.evaluate(() => {
    const mirar = () => {
      const x = document.evaluate(
        "//*[text()='Ingreso a medias']",
        document,
        null,
        XPathResult.FIRST_ORDERED_NODE_TYPE,
      ).singleNodeValue as HTMLElement | null;
      if (x?.checkVisibility()) (window as unknown as { sePinto(): void }).sePinto();
      requestAnimationFrame(mirar);
    };
    requestAnimationFrame(mirar);
  });
  await page.goBack();
  await expect.poll(() => esDeAntes(page)).toBe(false);
  await expect(page).toHaveURL(/\/hoy$/);
  await hoyCompleto(page);
  await expect(aMedias(page)).toHaveCount(0);
  expect(pintado).toBe(false);
  expect(await todoLoGuardado(page)).not.toContain(nss);
});

test("con la sesión terminada, abrir el inicio no enseña lo guardado; se borra si entra otra persona", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const page = await navegador(browser);
  await entrarConEnlace(page, j, j.residente);
  const nss = await escribirIngreso(page);
  // Fuera de la app: si no, ella misma se va al enterarse y choca con lo que sigue.
  await page.goto("about:blank");
  await revocarTodas(j);
  await page.goto("/");
  await expect(page).toHaveURL(/\/entrar/);
  // No hay nadie: ningún código lo lee.
  expect((await page.context().cookies()).filter((c) => c.name === "gd_persona")).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.outerHTML)).not.toContain(nss);
  await entrarConEnlace(page, j, j.medicos[0]);
  await hoyCompleto(page);
  await expect(aMedias(page)).toHaveCount(0);
  expect(await todoLoGuardado(page)).not.toContain(nss);
});

test("si la cuenta deja de ser de una persona, tampoco se enseña; se borra si entra otra", async ({
  browser,
}) => {
  const [j, otro] = [await sembrarJefatura(), await sembrarJefatura()];
  const page = await navegador(browser);
  await entrarJefe(page, j);
  await escribirAlta(page);
  await page.goto("about:blank");
  psql(
    `update public.personal set auth_user_id = null where servicio_id = '${j.servicioId}' and tipo = 'jefe'`,
  );
  for (const [ruta, entrada] of [
    ["/jefatura/plantilla", /\/entrar/],
    ["/hoy", /\/sin-acceso/],
  ] as const) {
    await page.goto(ruta);
    await expect(page).toHaveURL(entrada);
    expect((await page.context().cookies()).filter((c) => c.name === "gd_persona")).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.outerHTML)).not.toContain(ESCRITO);
  }
  await page.goto("/entrar");
  await entrarJefe(page, otro);
  expect(await todoLoGuardado(page)).not.toContain(ESCRITO);
  await page.goto("/jefatura/plantilla/alta");
  await expect(nombreDelAlta(page)).toHaveValue("");
});

test("dos pestañas: salir en una borra lo escrito en la otra, y se lo dice", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const una = await navegador(browser);
  await entrarJefe(una, j);
  await escribirAlta(una);
  const otra = await una.context().newPage();
  await otra.goto("/mas");
  await otra.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(otra).toHaveURL(/\/entrar$/);
  await expect(una).toHaveURL(/\/entrar/, { timeout: 20_000 });
  const aviso = una.locator("[data-se-borro]");
  await expect(aviso).toContainText("Lo que tenías a medias en esta se borró.");
  expect(await todoLoGuardado(una)).not.toContain(ESCRITO);
  await expect(otra.locator("[data-se-borro]")).toHaveCount(0);
  await aviso.getByRole("button", { name: "Entendido" }).click();
  await una.reload();
  await esperarHidratacion(una.getByLabel("Correo"));
  await expect(aviso).toHaveCount(0);
});

test("abrir la página de sin acceso con la sesión viva no borra nada", async ({ browser }) => {
  const j = await sembrarJefatura();
  const page = await navegador(browser);
  await entrarJefe(page, j);
  await escribirAlta(page);
  const otra = await page.context().newPage();
  await otra.goto("/sin-acceso?sin-sesion=1");
  await expect(otra).toHaveURL(/\/sin-acceso$/);
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page).toHaveURL(/\/jefatura\/plantilla\/alta$/);
  await expect(nombreDelAlta(page)).toHaveValue(ESCRITO);
  await page.reload();
  await expect(nombreDelAlta(page)).toHaveValue(ESCRITO);
});

test("computadora del piso: lo que no terminó de guardarse se le dice a su persona, a nadie más", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const page = await navegador(browser);
  await piso(page, j);
  const dicho = page.locator('[data-subida="sin-terminar"]');
  const quedaUna = async () => {
    await page.evaluate(() => sessionStorage.setItem("gd_foto_sin_terminar", "1"));
    await page.goto("about:blank");
    await vencerTodas(j);
    await page.goto("/hoy");
    await expect(page).toHaveURL(/\/desbloquear/);
  };
  await quedaUna();
  await enElPiso(page, j.residente);
  await expect(dicho).toBeVisible();

  await quedaUna();
  await enElPiso(page, j.medicos[0]);
  await hoyCompleto(page);
  await expect(dicho).toHaveCount(0);
  expect(await todoLoGuardado(page)).not.toContain("gd_foto_sin_terminar");
});

test("con la sesión terminada, la página que la persona pide es la que llega", async ({
  browser,
}) => {
  const page = await navegador(browser);
  await entrarJefe(page, await sembrarJefatura());
  await page.waitForLoadState("networkidle");
  // La entrada tarda en contestar; mientras, el documento de antes nota que ya no hay nadie.
  await page.evaluate(() =>
    addEventListener("beforeunload", () =>
      setTimeout(() => dispatchEvent(new Event("focus")), 500),
    ),
  );
  await page.route("**/entrar", async (ruta) => {
    await page.context().clearCookies({ name: /^(sb-|gd_persona)/ });
    await new Promise((listo) => setTimeout(listo, 1_500));
    await ruta.continue().catch(() => undefined);
  });
  await page.goto("/entrar");
  await expect(page).toHaveURL(/\/entrar$/);
  await expect(page.getByLabel("Correo")).toBeVisible();
});

test("jefe: tras «Cerrar sesión», «Atrás» siempre responde y no vuelve a lo de antes", async ({
  browser,
}) => {
  const h = await hospital("977", "Muestrauno");
  const lugar = (page: Page) =>
    page.evaluate(
      () =>
        (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation
          .currentEntry.index,
    );
  for (const cuando of ["cargando", "ya en la entrada"]) {
    const page = await telefono(browser);
    await entrarJefe(page, h.j);
    await dejarAMedias(page, h);
    await ir(page, "/mas");
    await page.waitForLoadState("networkidle");
    if (cuando === "cargando") {
      // El toque llega con la entrada pedida y sin contestar.
      await page.route("**/entrar", async (ruta) => {
        if (ruta.request().isNavigationRequest())
          await new Promise((listo) => setTimeout(listo, 1_500));
        await ruta.continue().catch(() => undefined);
      });
      await page.evaluate(() =>
        addEventListener("beforeunload", () => setTimeout(() => history.back(), 300), {
          once: true,
        }),
      );
    }
    await page.getByRole("button", { name: "Cerrar sesión" }).tap();
    await expect.poll(() => esDeAntes(page)).toBe(false);
    await expect(page).toHaveURL(/\/entrar$/);
    await nadaDe(page, h);
    // Cada «Atrás» lleva a una entrada; ninguno enseña lo de antes.
    for (let i = 0; i < 2; i++) {
      const antes = await lugar(page);
      await page.evaluate(() => void setTimeout(() => history.back()));
      await expect.poll(() => lugar(page).catch(() => antes)).toBe(antes - 1);
      await expect(page).toHaveURL(/\/(entrar|sin-acceso)(\?siguiente=[^&]*)?$/);
      await nadaDe(page, h);
    }
    // Y se vuelve a entrar como siempre.
    await page.unroute("**/entrar");
    await page.goto("/entrar");
    await entrarJefe(page, h.j);
    await ir(page, "/hoy");
    await expect(conSuPiso(page)).toBeVisible();
    await page.context().close();
  }
});

test("abrir «Elige tu nombre» no borra el ingreso a medias; elegir otro nombre sí", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  // En su teléfono, su nombre ya es el suyo: lo regresa a su pantalla.
  const suyo = await navegador(browser);
  await entrarConEnlace(suyo, j, j.residente);
  const nss = await escribirIngreso(suyo);
  await suyo.goto("/elige-nombre");
  await expect(suyo).toHaveURL(/\/hoy$/);
  await expect(aMedias(suyo).first()).toBeVisible();
  expect(await todoLoGuardado(suyo)).toContain(nss);

  // En la computadora del piso, con la lista a la vista.
  const page = await navegador(browser);
  await piso(page, j);
  const otro = await escribirIngreso(page);
  await page.goto("/elige-nombre");
  await expect(page.getByRole("group", { name: "¿Quién eres?" })).toBeVisible();
  expect(await todoLoGuardado(page)).toContain(otro);
  await page.goto("/hoy");
  await expect(aMedias(page).first()).toBeVisible();

  // Donde sí se elige (quirófano): el mismo nombre conserva lo suyo; otro lo borra.
  const compartida = await navegador(browser);
  await compartida.goto(`/e/${await crearEnlace(j.servicioId, "quirofano")}`);
  const elegir = async (nombre: string) => {
    const opcion = compartida.getByText(nombre, { exact: true });
    await expect(opcion).toBeVisible();
    await compartida.waitForLoadState("networkidle");
    await opcion.click();
    await expect(compartida.getByRole("heading", { level: 1 })).toHaveText(`Hola, ${nombre}`);
  };
  await elegir(j.residente);
  await compartida.evaluate((texto) => sessionStorage.setItem("embudo:prueba", texto), ESCRITO);
  await compartida.goto("/elige-nombre");
  await elegir(j.residente);
  expect(await todoLoGuardado(compartida)).toContain(ESCRITO);
  await compartida.getByRole("link", { name: "No soy yo" }).click();
  await elegir(j.medicos[0]);
  await expect.poll(() => todoLoGuardado(compartida)).not.toContain(ESCRITO);
});

test("donde se elige el nombre: sin respuesta, lo de la anterior se borra al cargar; lo de la misma persona no, tampoco sin red", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  for (const seguir of ["recargar", "inicio", "misma"] as const) {
    const page = await navegador(browser);
    await page.goto(`/e/${await crearEnlace(j.servicioId, "quirofano")}`);
    const nombre = (n: string) => page.getByText(n, { exact: true });
    const saludo = page.getByRole("heading", { level: 1 });
    const lista = page.getByRole("group", { name: "¿Quién eres?" });
    const sinRespuesta = page.getByText("No llegó la respuesta", { exact: false });
    const abrirLista = async () => {
      await page.goto("/elige-nombre");
      await expect(lista).toBeVisible();
      await page.waitForLoadState("networkidle");
    };
    await expect(lista).toBeVisible();
    await page.waitForLoadState("networkidle");
    await nombre(j.residente).click();
    await expect(saludo).toHaveText(`Hola, ${j.residente}`);
    await page.evaluate((texto) => sessionStorage.setItem("embudo:prueba", texto), ESCRITO);

    // Sin red, elegir otro nombre no llega: sigue siendo de quien lo escribió.
    await abrirLista();
    await page.context().setOffline(true);
    await nombre(j.medicos[0]).click();
    await expect(sinRespuesta).toBeVisible();
    expect(await todoLoGuardado(page)).toContain(ESCRITO);
    await page.context().setOffline(false);
    await page.goto("/inicio");
    await expect(saludo).toHaveText(`Hola, ${j.residente}`);
    expect(await todoLoGuardado(page)).toContain(ESCRITO);

    // El servidor lo recibe y la respuesta no llega.
    await abrirLista();
    await page.route(
      "**/elige-nombre*",
      async (ruta) => {
        // `fetch` deja puestas las cookies de esa respuesta: si no llega, tampoco llegan.
        const antes = await page.context().cookies();
        await ruta.fetch({ maxRedirects: 0 });
        await page.context().addCookies(antes);
        await ruta.abort();
      },
      { times: 1 },
    );
    const elegido = seguir === "misma" ? j.residente : j.medicos[0];
    await nombre(elegido).click();
    await expect(sinRespuesta).toBeVisible();
    if (seguir === "recargar") {
      await page.reload();
      await expect(lista).toBeVisible();
    } else await page.goto("/inicio");
    if (seguir !== "recargar") await expect(saludo).toHaveText(`Hola, ${elegido}`);
    if (seguir === "misma") expect(await todoLoGuardado(page)).toContain(ESCRITO);
    else await expect.poll(() => todoLoGuardado(page)).not.toContain(ESCRITO);
    await page.context().close();
  }
});
