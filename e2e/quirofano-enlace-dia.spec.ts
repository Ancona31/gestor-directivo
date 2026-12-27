import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { entrarModerador } from "./apoyo/dos-personas";
import { entrarJefe, sembrarMiServicio, type Escenario } from "./apoyo/mi-servicio-bloques";
import { perderLaSiguienteRespuesta } from "./apoyo/red";
import { conRelojDeLaOficial, ponerHora } from "./apoyo/reloj-oficial";
import {
  clienteDePruebas,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";

/**
 * La dirección pública de la programación (1394; maqueta aprobada por Ángel el 26-dic), siempre la misma:
 *  1. Quien la abre, en un celular y sin sesión, ve lo de la maqueta. NSS, agregado, diagnóstico y códigos
 *     no llegan: se revisa todo lo que manda el servidor, no solo lo que se pinta.
 *  2. Avisa que hay cambios sin decir cuáles; con la versión 2, los marca en la misma dirección.
 *  3. El moderador la apaga y la enciende (es la misma) y la cambia (es otra); apagada, cambiada e inventada se
 *     ven igual. Al terminar el día no caduca: dice que todavía no hay nada liberado.
 *  4. La del hospital de al lado enseña solo lo suyo, con su logo.
 * Cómo se ve cada estado y qué se imprime: quirofano-enlace-pantalla.spec.ts.
 * Datos ficticios. Nada depende del día ni de la hora en que corra.
 *
 * CAPTURAS_ENLACE=<carpeta> guarda las pantallas.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
const CAPTURAS = process.env.CAPTURAS_ENLACE ?? "";

/** De todos los pacientes: no debe viajar en el enlace. */
const ALERGIA = "Alergia ficticia que no sale";

let e: Escenario;
test.beforeAll(async () => {
  conRelojDeLaOficial();
  e = await sembrarMiServicio();
  soloLasDeManana(e);
  psql(
    `update public.pacientes set sin_alergias_conocidas = false, alergias = '{"${ALERGIA}"}' where unidad_id = '${e.unidadId}'`,
  );
});
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Las de hoy fuera (si faltaran, la franja las pide primero) y las demás, confirmadas. */
function soloLasDeManana(x: Escenario) {
  psql(`update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'suspendida'
         where unidad_id = '${x.unidadId}' and liberada_en is null and fecha = '${x.dia(0)}';
        update public.programaciones_quirofano set estado = 'programada'
         where unidad_id = '${x.unidadId}' and liberada_en is null`);
}
const franja = (page: Page) => page.locator("[data-franja-oficial]");
const inactivo = (page: Page) => page.getByRole("heading", { name: "Este enlace no está activo" });

async function revisar(page: Page, nombre: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(400);
    if (CAPTURAS) {
      mkdirSync(CAPTURAS, { recursive: true });
      await page.screenshot({ path: `${CAPTURAS}/base-${nombre}-${colorScheme}.png` });
    }
    expect(await colisiones(page), `${nombre} · ${colorScheme}`).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `${nombre}: sin desplazamiento lateral`,
    ).toBe(true);
  }
  await page.emulateMedia({ colorScheme: "light" });
}

/** Otra persona, sin sesión. `recibido()`: todo el texto que mandó el servidor. */
async function anonimo(browser: Browser, width = 390, height = 844) {
  const contexto = await browser.newContext({
    viewport: { width, height },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await contexto.newPage();
  const textos: Promise<string>[] = [];
  page.on("response", (r) => {
    if (/html|x-component|json/.test(r.headers()["content-type"] ?? ""))
      textos.push(r.text().catch(() => ""));
  });
  return {
    page,
    recibido: async () => (await Promise.all(textos)).join("\n"),
    cerrar: () => contexto.close(),
  };
}

/** Lo liberado que NO debe salir (NSS, agregado, diagnóstico y códigos), como está guardado. */
const excluidos = (unidad: string) =>
  psql(`select string_agg(distinct v, '|') from public.mesa_liberaciones l
          cross join lateral jsonb_array_elements(l.contenido -> 'filas') f
          cross join lateral unnest(array[f ->> 'nss', f ->> 'agregado', f ->> 'diagnostico', f ->> 'cie10', f ->> 'cie9']) v
         where l.unidad_id = '${unidad}' and length(v) > 2`)
    .split("|")
    .filter(Boolean);

async function sinExcluidos(recibido: string, unidad: string) {
  const no = excluidos(unidad);
  expect(no.length, "la prueba tiene qué buscar").toBeGreaterThan(2);
  for (const v of no) expect(recibido.includes(v), `llegó «${v}»`).toBe(false);
  expect(recibido, "llegaron las alergias").not.toContain(ALERGIA);
  for (const campo of [
    "alergias",
    "nss",
    "agregado",
    "edad",
    "sexo",
    "diagnostico",
    "cie10",
    "cie9",
  ])
    expect(recibido, `llegó el campo ${campo}`).not.toMatch(new RegExp(`\\\\?"${campo}\\\\?":`));
}

/** El teléfono de la prueba no tiene hoja de compartir: se quita para que copie. */
async function sinHojaDeCompartir(page: Page) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true }),
  );
}
const corta = (url: string) => new URL(url).pathname.slice(0, 9);
const copiado = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

test("celular: se libera, se comparte y quien lo abre ve solo lo de la maqueta", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await sinHojaDeCompartir(page);
  await entrarJefe(page, e.j);
  ponerHora(e.unidadId, e.dia(0), "14:05");
  const ruta = `/quirofano?vista=semana&fecha=${e.lunes}`;
  await page.goto(ruta);
  // Antes de liberar no hay enlace que compartir.
  await expect(franja(page).getByRole("button")).toHaveText("Liberar");
  await franja(page).getByRole("button").click();
  await page.locator("[data-franja-liberar]").click();
  await expect(page.locator(`[data-papel-oficial='${e.dia(1)}']`)).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  const hoja = page.locator("[data-hoja-compartir]");
  await expect(hoja).toContainText("Programación liberada");
  await expect(page.locator("[data-compartir-dia]")).toBeVisible();
  await revisar(page, "390-1-compartir");
  const alto = (await page.locator("dialog[open] [data-elevado]").boundingBox())!.height;
  expect(alto, "la hoja mide lo que su contenido").toBeLessThan(620);
  await page.locator("[data-compartir-dia]").click();
  await expect(hoja).toContainText("Enlace copiado");
  const url = await copiado(page);
  expect(new URL(url).pathname).toMatch(/^\/dia\/[A-Za-z0-9_-]{43}$/);
  const ruta1 = new URL(url).pathname;
  // La base no guarda el token, solo su huella.
  expect(
    psql(`select (token_hash = sha256('${ruta1.slice(5)}'::bytea))::text from privado.programacion_enlaces
           where unidad_id = '${e.unidadId}'`),
  ).toBe("true");

  // Quien lo abre: sin cuenta, solo lectura, sin rastro.
  const otro = await anonimo(browser);
  const r = await otro.page.goto(ruta1);
  expect(r!.headers()["cache-control"]).toContain("no-store");
  expect(r!.headers()["x-robots-tag"]).toContain("noindex");
  expect(r!.headers()["referrer-policy"]).toBe("no-referrer");
  // Los datos no vienen en el código de la página: se piden aparte.
  expect(await r!.text()).not.toContain("Rosa");
  const publico = otro.page.locator("[data-programacion-del-dia]");
  await expect(publico).toContainText("Rosa May");
  await expect(publico).toContainText("Versión 1 · liberada");
  await expect(publico.getByRole("heading", { level: 1 })).toContainText(
    /^Programación quirúrgica del /,
  );
  // El horario del turno, el que guardó la copia liberada.
  await expect(publico.locator("h4").first()).toContainText(/\d\d:\d\d–\d\d:\d\d/);
  await expect(publico.locator("[data-por-liberar]")).toHaveCount(0);
  await revisar(otro.page, "390-2-publica");
  // Lo que se pide aparte lleva las mismas cabeceras que la página.
  const aparte = await otro.page.request.get(`/api/quirofano${ruta1}`);
  for (const [nombre, valor] of [
    ["cache-control", "no-store"],
    ["x-robots-tag", "noindex"],
    ["referrer-policy", "no-referrer"],
    ["x-frame-options", "DENY"],
    ["content-security-policy", "frame-ancestors 'none'"],
  ])
    expect(aparte.headers()[nombre], nombre).toContain(valor);
  // Este hospital no ha puesto su logo.
  expect((await otro.page.request.get(`/api/quirofano${ruta1}/logo`)).status()).toBe(404);
  // La vista previa de los mensajes sale de aquí: ni hospital, ni día, ni pacientes.
  const cabeza = await otro.page.evaluate(() =>
    [document.title, ...[...document.querySelectorAll("meta")].map((m) => m.content)].join(" "),
  );
  expect(cabeza).toContain("Programación quirúrgica");
  expect(cabeza).not.toMatch(/Rosa|Hospital|Sala|\d{4}-\d{2}/);

  // Sin esperar al programa de la página: con sus archivos detenidos ya se ven los nombres, con una sola
  // lectura; y si se sale antes de que cargue, también se quitan.
  const pronto = await anonimo(browser);
  let lecturas = 0;
  pronto.page.on("request", (x) => x.url().includes("/api/quirofano/dia") && lecturas++);
  await pronto.page.route("**/_next/static/chunks/*.js", () => undefined);
  await pronto.page.goto(ruta1, { waitUntil: "commit" });
  const adelanto = pronto.page.locator("#dia-adelanto");
  await expect(adelanto).toContainText("Rosa May");
  expect(lecturas).toBe(1);
  await pronto.page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(adelanto).toBeEmpty();
  expect(
    await pronto.page.evaluate(async () => (await window.adelantoDelDia!.peticion) ?? null),
    "ni en la memoria de la página",
  ).toBeNull();
  await pronto.page.unrouteAll({ behavior: "ignoreErrors" });
  await pronto.cerrar();
  // Si el programa no llega a cargar, el adelanto se quita solo y se ofrece reintentar.
  const sinPrograma = await anonimo(browser);
  await sinPrograma.page.clock.install();
  await sinPrograma.page.route("**/_next/static/chunks/*.js", (x) => x.abort());
  const marco = await sinPrograma.page.goto(ruta1, { waitUntil: "commit" });
  expect(marco!.headers()["x-frame-options"]).toBe("DENY");
  expect(marco!.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  const suelto = sinPrograma.page.locator("#dia-adelanto");
  await expect(suelto).toContainText("Rosa May");
  await sinPrograma.page.clock.runFor(16_000);
  await expect(suelto).toContainText("Sin conexión");
  expect(await sinPrograma.page.content()).not.toMatch(/Rosa|Hombro/);
  await revisar(sinPrograma.page, "390-9-sin-programa");
  await sinPrograma.page.unrouteAll({ behavior: "ignoreErrors" });
  await suelto.getByRole("link", { name: "Reintentar" }).click();
  await expect(sinPrograma.page.locator("[data-programacion-del-dia]")).toContainText("Rosa May");
  await sinPrograma.cerrar();
  // Si se apaga mientras la página carga, se nota en cuanto el programa toma el control.
  const cargando = await anonimo(browser);
  let seguir = () => {};
  const detenida = new Promise<void>((x) => (seguir = x));
  await cargando.page.route("**/_next/static/chunks/*.js", async (x) => {
    await detenida;
    await x.continue();
  });
  await cargando.page.goto(ruta1, { waitUntil: "commit" });
  await expect(cargando.page.locator("#dia-adelanto")).toContainText("Rosa May");
  const ponerApagado = (valor: string) =>
    psql(
      `update privado.programacion_enlaces set apagado_en = ${valor}, apagado_por = ${valor === "null" ? "null" : "creado_por"} where unidad_id = '${e.unidadId}'`,
    );
  ponerApagado("now()");
  seguir();
  await expect(inactivo(cargando.page)).toBeVisible({ timeout: 8_000 });
  ponerApagado("null");
  await cargando.page.unrouteAll({ behavior: "ignoreErrors" });
  await cargando.cerrar();
  // Apagado y sin que el programa cargue: lo dice, en vez de quedarse en el bloque de espera.
  ponerApagado("now()");
  for (const [ancho, alto] of [
    [390, 844],
    [1280, 800],
  ] as const) {
    const muerto = await anonimo(browser, ancho, alto);
    await muerto.page.route("**/_next/static/chunks/*.js", (x) => x.abort());
    const [respuesta] = await Promise.all([
      muerto.page.waitForResponse("**/api/quirofano/dia/**"),
      muerto.page.goto(ruta1, { waitUntil: "commit" }),
    ]);
    expect(respuesta.headers()["x-frame-options"]).toBe("DENY");
    expect(respuesta.headers()["content-security-policy"]).toBe("frame-ancestors 'none'");
    await expect(inactivo(muerto.page)).toBeVisible();
    await expect(muerto.page.locator("main")).toContainText(
      "Pide el actual a quien te lo compartió",
    );
    await revisar(muerto.page, `${ancho}-10-apagado-sin-programa`);
    await muerto.page.unrouteAll({ behavior: "ignoreErrors" });
    await muerto.cerrar();
    // Y si ni siquiera se pudo leer, a los 15 segundos ofrece reintentar.
    const sinDatos = await anonimo(browser, ancho, alto);
    await sinDatos.page.clock.install();
    await sinDatos.page.route("**/_next/static/chunks/*.js", (x) => x.abort());
    await sinDatos.page.route("**/api/quirofano/dia/**", (x) => x.abort());
    await sinDatos.page.goto(ruta1, { waitUntil: "commit" });
    await sinDatos.page.waitForFunction(() => !!window.adelantoDelDia);
    await sinDatos.page.clock.runFor(16_000);
    await expect(sinDatos.page.getByRole("heading", { name: "Sin conexión" })).toBeVisible();
    await expect(sinDatos.page.getByRole("link", { name: "Reintentar" })).toBeVisible();
    await revisar(sinDatos.page, `${ancho}-11-sin-datos-ni-programa`);
    await sinDatos.page.unrouteAll({ behavior: "ignoreErrors" });
    await sinDatos.cerrar();
  }
  ponerApagado("null");
  // Sin JavaScript se dice, en vez de un bloque gris.
  const sinJs = await browser.newContext({ javaScriptEnabled: false });
  const paginaSinJs = await sinJs.newPage();
  await paginaSinJs.goto(ruta1);
  await expect(paginaSinJs.locator("noscript p")).toBeVisible();
  if (CAPTURAS) await paginaSinJs.screenshot({ path: `${CAPTURAS}/sin-javascript.png` });
  await sinJs.close();

  // El robot que arma la vista previa se queda con el título: nada de la programación, ni en el código.
  const robot = await page.request.get(ruta1, {
    headers: { "user-agent": "WhatsApp/2.24.6.77 A" },
  });
  const paraElRobot = await robot.text();
  expect(paraElRobot).toContain("Programación quirúrgica");
  for (const v of ["Rosa", "Hombro", "Sala 2", "Hospital E2E"])
    expect(paraElRobot).not.toContain(v);

  // Cambia una sin liberar: avisa, sin decir cuál ni cómo.
  const [antes, despues] = psql(
    `select to_char(inicio at time zone app.zona_horaria_unidad(unidad_id), 'HH24:MI') || '|' ||
            to_char((inicio + interval '15 minutes') at time zone app.zona_horaria_unidad(unidad_id), 'HH24:MI')
       from public.programaciones_quirofano where id = '${e.prog.rosa}'`,
  ).split("|");
  psql(`update public.programaciones_quirofano set inicio = inicio + interval '15 minutes',
               fin = fin + interval '15 minutes' where id = '${e.prog.rosa}'`);
  await otro.page.reload();
  await expect(publico.locator("[data-por-liberar]")).toContainText(
    "Hay cambios que aún no se liberan",
  );
  await expect(publico).toContainText(antes);
  await expect(publico).not.toContainText(despues);
  await revisar(otro.page, "390-3-por-liberar");

  // Sale la versión 2: el mismo enlace la enseña, con la marca.
  await page.goto(ruta);
  await franja(page).getByRole("button").click();
  await page.locator("[data-franja-liberar]").click();
  await expect(page.locator(`[data-papel-oficial='${e.dia(1)}']`)).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await expect(hoja).toContainText("Versión 2 liberada");
  await otro.page.reload();
  await expect(publico).toContainText("1 cambio contra la versión 1");
  await expect(publico).toContainText(`Antes: ${antes}`);
  // La dirección es la misma con la versión 2.
  await page.locator("[data-compartir-dia]").click();
  await expect(hoja).toContainText("Enlace copiado");
  expect(new URL(await copiado(page)).pathname).toBe(ruta1);
  await expect(publico.locator("[data-por-liberar]")).toHaveCount(0);
  await revisar(otro.page, "390-4-version-2");
  await sinExcluidos(await otro.recibido(), e.unidadId);

  // La misma en computadora.
  const ancha = await anonimo(browser, 1366, 768);
  await ancha.page.goto(ruta1);
  await expect(ancha.page.getByRole("columnheader", { name: "Sala y turno" })).toBeVisible();
  await revisar(ancha.page, "1366-5-publica");
  await sinExcluidos(await ancha.recibido(), e.unidadId);
  await ancha.cerrar();

  // Al salir de la página se vacía, y al volver comprueba antes de enseñar nada.
  await otro.page.setViewportSize({ width: 390, height: 300 });
  await otro.page.evaluate(() => window.scrollTo(0, 120));
  const lugar = () => otro.page.evaluate(() => window.scrollY);
  expect(await lugar()).toBe(120);
  await otro.page.evaluate(() => {
    const w = window as unknown as { oculta: boolean };
    w.oculta = true;
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (w.oculta ? "hidden" : "visible"),
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(publico).toHaveCount(0);
  expect(await otro.page.content(), "ni en el código").not.toMatch(/Rosa|Hombro/);
  let soltar = () => {};
  const retenida = new Promise<void>((r) => (soltar = r));
  await otro.page.route("**/api/quirofano/dia", async (r) => {
    await retenida;
    await r.continue();
  });
  await otro.page.evaluate(() => {
    (window as unknown as { oculta: boolean }).oculta = false;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(otro.page.getByRole("heading", { name: "Comprobando el enlace" })).toBeVisible();
  await expect(otro.page.locator("main")).not.toContainText("Rosa May");
  soltar();
  await expect(publico).toContainText("Rosa May");
  expect(await lugar(), "donde estaba").toBe(120);
  await otro.page.setViewportSize({ width: 390, height: 844 });
  await otro.page.unrouteAll({ behavior: "ignoreErrors" });

  // Con la página abierta y a la vista, apagarlo la vacía en 30 segundos o menos, sin recargar.
  // Apagar: deja de abrir; encender da otro; cambiar, también. El de antes no vuelve.
  await page.locator("[data-apagar-dia]").click();
  await expect(page.locator("[data-enlace-dia-apagado]")).toBeVisible();
  await expect(otro.page.locator("main")).not.toContainText("Rosa May", { timeout: 30_000 });
  await expect(inactivo(otro.page)).toBeVisible();
  expect(await otro.page.content(), "ni en el código").not.toMatch(/Rosa|Hombro/);
  await revisar(page, "390-6-apagado");
  await revisar(otro.page, "390-7-inactivo");
  const apagado = await otro.page.locator("main").innerText();
  await page.locator("[data-encender-dia]").click();
  await expect(hoja).toContainText("Es el mismo de siempre");
  await page.locator("[data-copiar-dia]").click();
  await expect(hoja).toContainText("Enlace copiado");
  expect(new URL(await copiado(page)).pathname, "encenderlo no lo cambia").toBe(ruta1);
  await otro.page.goto(ruta1);
  await expect(publico).toContainText("Rosa May");
  await page.locator("[data-cambiar-dia]").click();
  await expect(
    page.getByText("La dirección que la gente guardó y el código QR anterior"),
  ).toBeVisible();
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/base-390-6-cambiar.png` });
  await page.getByRole("button", { name: "Cambiar", exact: true }).click();
  await expect(hoja).toContainText("El anterior y su código QR ya no abren");
  await page.locator("[data-copiar-dia]").click();
  await expect(hoja).toContainText("Enlace copiado");
  const ruta3 = new URL(await copiado(page)).pathname;
  expect(ruta3).not.toBe(ruta1);
  for (const muerta of [ruta1, `/dia/${"x".repeat(43)}`, "/dia/corto"]) {
    await otro.page.goto(muerta);
    await expect(inactivo(otro.page)).toBeVisible();
    expect(await otro.page.locator("main").innerText()).toBe(apagado);
  }
  await otro.page.goto(ruta3);
  await expect(publico).toContainText("Rosa May");

  // Sin red y a la vista: a los 2 minutos de no poder comprobar se tapa; al volver la red, regresa sola.
  const sinRed = await anonimo(browser);
  await sinRed.page.clock.install();
  await sinRed.page.goto(ruta3);
  const enSinRed = sinRed.page.locator("[data-programacion-del-dia]");
  await expect(enSinRed).toContainText("Rosa May");
  await sinRed.page.waitForFunction(() => window.adelantoDelDia?.listo);
  await sinRed.page.route("**/api/quirofano/dia", (x) => x.abort());
  await sinRed.page.clock.runFor(100_000);
  await expect(enSinRed).toContainText("Rosa May");
  await sinRed.page.clock.runFor(25_000);
  await expect(sinRed.page.getByRole("heading", { name: "Sin conexión" })).toBeVisible();
  await expect(sinRed.page.getByRole("button", { name: "Reintentar" })).toBeVisible();
  expect(await sinRed.page.content()).not.toMatch(/Rosa|Hombro/);
  await revisar(sinRed.page, "390-8-sin-red");
  await sinRed.page.unrouteAll({ behavior: "ignoreErrors" });
  await sinRed.page.clock.runFor(21_000);
  await expect(enSinRed).toContainText("Rosa May");
  await sinRed.cerrar();

  // 23:59 de ese día, todavía; a la medianoche de la unidad ese día ya no sale, y la dirección sigue abriendo.
  ponerHora(e.unidadId, e.dia(1), "23:59");
  await otro.page.reload();
  await expect(publico).toContainText("Rosa May");
  // Abierta a las 23:59, sin red: a la medianoche se vacía sola.
  await otro.page.clock.install();
  await otro.page.reload();
  await expect(publico).toContainText("Rosa May");
  await otro.page.route("**/api/quirofano/dia", (r) => r.abort());
  // Se adelanta hasta que la página ya puso su cuenta (puede no haber terminado de cargar).
  await expect(async () => {
    await otro.page.clock.runFor(61_000);
    await expect(otro.page.locator("main")).not.toContainText("Rosa May", { timeout: 500 });
  }).toPass({ timeout: 20_000 });
  await expect(otro.page.getByRole("heading", { name: "Sin conexión" })).toBeVisible();
  await otro.page.unrouteAll({ behavior: "ignoreErrors" });
  ponerHora(e.unidadId, e.dia(2), "00:00");
  await otro.page.reload();
  await expect(otro.page.locator("main")).toContainText("Todavía no hay programación liberada");
  await expect(otro.page.locator("main")).not.toContainText("Rosa May");
  await revisar(otro.page, "390-10-nada-liberado");
  await otro.cerrar();
});

test("dos moderadores a la vez: repetir sin respuesta no deshace lo del otro, y se dice quién fue", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await sinHojaDeCompartir(page);
  await entrarJefe(page, e.j);
  ponerHora(e.unidadId, e.dia(1), "08:00");
  const b = await entrarModerador(browser, { width: 390, height: 844 }, e);
  await sinHojaDeCompartir(b.page);
  // La hoja de cada quien, recién abierta: enseña lo de ahora.
  const abrir = async (p: Page) => {
    const base = p === page ? "/quirofano/colegiada/oficial" : "/colegiada/tablero/oficial";
    await p.goto(`${base}?dia=${e.dia(1)}`);
    await p.locator("[data-abrir-compartir]:visible").click();
    await expect(p.locator("[data-cambiar-dia]")).toBeVisible();
  };
  const hoja = (p: Page) => p.locator("[data-hoja-compartir]");
  const encender = (p: Page) => p.locator("[data-encender-dia]");
  const apagar = (p: Page) => p.locator("[data-apagar-dia]");
  const cambiar = async (p: Page) => {
    await p.locator("[data-cambiar-dia]").click();
    await p.getByRole("button", { name: "Cambiar", exact: true }).click();
  };
  /** Llega y se cumple, pero la respuesta se pierde: la hoja sigue enseñando lo de antes. */
  const sinRespuesta = async (p: Page, accion: string, tocar: () => Promise<void>) => {
    const perdida = await perderLaSiguienteRespuesta(p, `"accion":"${accion}"`);
    await tocar();
    await perdida.ocurrio;
    await expect(hoja(p).getByRole("status")).toBeVisible();
    await p.unrouteAll({ behavior: "ignoreErrors" });
  };
  const enlaces = () =>
    psql(`select count(*), count(*) filter (where cambiado_en is null and apagado_en is null)
            from privado.programacion_enlaces where unidad_id = '${e.unidadId}'`);
  const publica = await anonimo(browser);
  const ve = publica.page.locator("[data-programacion-del-dia]");

  await abrir(page);
  await page.locator("[data-copiar-dia]").click();
  await expect(hoja(page)).toContainText("Enlace copiado");
  const primera = new URL(await copiado(page)).pathname;
  const antes = Number(enlaces().split("|")[0]);

  // 1. Apagado. El jefe lo enciende y se pierde la respuesta; la otra persona lo apaga; el jefe repite: sigue apagado.
  await apagar(page).click();
  await expect(encender(page)).toBeVisible();
  await sinRespuesta(page, "encender", () => encender(page).click());
  await abrir(b.page);
  await apagar(b.page).click();
  await expect(encender(b.page)).toBeVisible();
  await encender(page).click();
  await expect(hoja(page).getByRole("status")).toHaveText(
    /^Lo apagó .+ · \d\d:\d\d, hace .+\. Así está ahora\.$/,
  );
  await expect(encender(page)).toBeVisible();
  await revisar(page, "390-11-lo-apago-otra-persona");
  await publica.page.goto(primera);
  await expect(inactivo(publica.page)).toBeVisible();

  // 2. Al revés: encendido, la otra persona lo apaga sin recibir respuesta; el jefe lo enciende; ella repite: sigue encendido.
  await encender(page).click();
  await expect(hoja(page)).toContainText("Es el mismo de siempre");
  await abrir(b.page);
  await sinRespuesta(b.page, "apagar", () => apagar(b.page).click());
  await abrir(page);
  await encender(page).click();
  await expect(hoja(page)).toContainText("Es el mismo de siempre");
  await apagar(b.page).click();
  await expect(hoja(b.page).getByRole("status")).toHaveText(
    /^Lo encendió .+ · \d\d:\d\d, hace .+\. Así está ahora\.$/,
  );
  await expect(apagar(b.page)).toBeVisible();
  await publica.page.goto(primera);
  await expect(ve).toContainText("Rosa May");

  // 3. Si lo suyo sigue, repetir contesta como la primera vez: no fue otra persona.
  await sinRespuesta(page, "apagar", () => apagar(page).click());
  await apagar(page).click();
  await expect(hoja(page).getByRole("status")).toHaveText("Enlace apagado");

  // 4. Apagado se puede cambiar sin reabrirlo; perdida la respuesta, repetir da el mismo nuevo y no crea un tercero.
  await page.locator("[data-cambiar-dia]").click();
  await expect(page.getByText("El apagado y su código QR no vuelven a abrir")).toBeVisible();
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/base-390-12-cambiar-apagado.png` });
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await sinRespuesta(page, "cambiar", () => cambiar(page));
  await cambiar(page);
  await expect(hoja(page).getByRole("status")).toContainText("Enlace nuevo");
  expect(enlaces()).toBe(`${antes + 1}|1`);
  await page.locator("[data-copiar-dia]").click();
  await expect(hoja(page)).toContainText("Enlace copiado");
  const segunda = new URL(await copiado(page)).pathname;
  expect(segunda).not.toBe(primera);
  await publica.page.goto(primera);
  await expect(inactivo(publica.page)).toBeVisible();
  await publica.page.goto(segunda);
  await expect(ve).toContainText("Rosa May");

  // 5. La otra persona, con el de antes a la vista, no apaga el nuevo: se le enseña, con quién lo cambió.
  await apagar(b.page).click();
  await expect(hoja(b.page).getByRole("status")).toHaveText(
    /^Lo cambió por otro .+Así está ahora\.$/,
  );
  await expect(hoja(b.page)).toContainText(segunda.slice(0, 9));
  await publica.page.reload();
  await expect(ve).toContainText("Rosa May");
  await publica.cerrar();
  await b.page.context().close();
});

test("computadora: con código QR; el del hospital de al lado enseña solo lo suyo", async ({
  page,
  browser,
}) => {
  const v = await sembrarMiServicio();
  soloLasDeManana(v);
  ponerHora(v.unidadId, v.dia(0), "14:05");
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await entrarJefe(page, v.j);
  await page.goto(`/quirofano/colegiada?semana=${v.lunes}`);
  await franja(page).getByRole("button").click();
  await page.locator("[data-franja-liberar]").click();
  await expect(page.locator(`[data-papel-oficial='${v.dia(1)}']`)).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("img", { name: "Código QR del enlace" })).toBeVisible();
  await revisar(page, "1366-1-compartir");
  await page.locator("[data-compartir-dia]").click();
  await expect(page.locator("[data-hoja-compartir]")).toContainText("Enlace copiado");
  const url = await copiado(page);
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  // Al volver a abrirla desde la franja es el mismo enlace.
  await franja(page)
    .getByRole("button", { name: /Compartir/ })
    .click();
  await expect(page.locator("[data-hoja-compartir]")).toContainText(corta(url));

  // Su logo, el que puso su jefatura: sale mientras el enlace abre.
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  );
  const servicio = psql(
    `select servicio_id from privado.programacion_enlaces where unidad_id = '${v.unidadId}'`,
  );
  const archivo = `${servicio}/logo-principal-${crypto.randomUUID()}.png`;
  const subido = await clienteDePruebas()
    .storage.from("identidad")
    .upload(archivo, png, { contentType: "image/png" });
  expect(subido.error).toBeNull();
  psql(`update public.configuracion_servicio
           set membrete = coalesce(membrete, '{}') || jsonb_build_object('logo', jsonb_build_object('ruta', '${archivo}'))
         where servicio_id = '${servicio}'`);

  const otro = await anonimo(browser);
  await otro.page.goto(new URL(url).pathname);
  await expect
    .poll(() =>
      otro.page
        .getByAltText("Logo del hospital")
        .evaluate((l) => (l as HTMLImageElement).naturalWidth),
    )
    .toBe(1);
  const hospital = (u: string) => psql(`select nombre from public.unidades where id = '${u}'`);
  await expect(otro.page.locator("main")).toContainText(hospital(v.unidadId));
  const recibido = await otro.recibido();
  expect(recibido).not.toContain(e.unidadId);
  expect(recibido).not.toContain(v.unidadId);
  if (hospital(e.unidadId) !== hospital(v.unidadId))
    expect(recibido).not.toContain(hospital(e.unidadId));
  await otro.cerrar();

  // Y desde la programación oficial, para el día en curso.
  ponerHora(v.unidadId, v.dia(1), "08:00");
  await page.goto(`/quirofano/colegiada/oficial?dia=${v.dia(1)}`);
  await page.locator("[data-abrir-compartir]:visible").click();
  await expect(page.locator("[data-hoja-compartir]")).toContainText(corta(url));
});
