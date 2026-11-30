import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import {
  ampliarDispositivos,
  crearEnlacePersona,
  crearEnlacePiso,
  darPin,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import {
  fondoClaro,
  fondoOscuro,
  type PreferenciaApariencia,
} from "../src/lib/apariencia/apariencia";

/**
 * Tema por persona (0130, docs/decisiones/2026-11-30-tema-por-usuario.md): elegir tema,
 * intensidad y apariencia en /tema; verlos en /hoy y /censo; persistencia al recargar y en otro
 * dispositivo de la misma persona; otra persona no los ve; la computadora del piso y las
 * pantallas sin sesión usan el de fábrica; y el primer pintado ya trae el tema (sin parpadeo).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);

const DE_FABRICA: PreferenciaApariencia = {
  tema: "actual",
  intensidad: 100,
  apariencia: "automatica",
};

async function contexto(navegador: Browser, opciones: { colorScheme?: "light" | "dark" } = {}) {
  return navegador.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: opciones.colorScheme ?? "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
}

/** Lo que trae <html> (puesto por el guion del <head> o al elegir). */
async function enHtml(page: Page) {
  return page
    .evaluate(() => ({
      tema: document.documentElement.getAttribute("data-tema"),
      apariencia: document.documentElement.getAttribute("data-apariencia"),
      k: document.documentElement.style.getPropertyValue("--k"),
    }))
    .catch(() => null); // a media navegación: el sondeo vuelve a preguntar
}

/** Color de fondo de la página, pasado por un lienzo para leerlo como #rrggbb. */
async function fondo(page: Page): Promise<string> {
  return page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    const g = c.getContext("2d")!;
    g.fillStyle = getComputedStyle(document.body).backgroundColor;
    g.fillRect(0, 0, 1, 1);
    const [r, v, a] = g.getImageData(0, 0, 1, 1).data;
    return "#" + [r, v, a].map((x) => x.toString(16).padStart(2, "0")).join("");
  });
}

function cerca(a: string, b: string) {
  const n = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  return n(a).every((x, i) => Math.abs(x - n(b)[i]) <= 2);
}

async function esperarTema(page: Page, p: PreferenciaApariencia) {
  await expect
    .poll(() => enHtml(page))
    .toEqual({ tema: p.tema, apariencia: p.apariencia, k: String(p.intensidad / 100) });
  if (p.apariencia === "clara" || p.apariencia === "automatica") {
    await expect
      .poll(async () => cerca(await fondo(page).catch(() => "#ff00ff"), fondoClaro(p)))
      .toBe(true);
  }
}

async function abrirEnlace(ctx: BrowserContext, j: Jefatura, nombre: string, token?: string) {
  const page = await ctx.newPage();
  await page.goto(`/e/${token ?? (await crearEnlacePersona(j.servicioId, nombre))}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  await page.waitForLoadState("networkidle");
  return page;
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  await page.waitForLoadState("networkidle");
}

function enBase(personaId: string) {
  return psql(`select concat_ws('.', tema_claro, intensidad, apariencia)
                 from public.preferencias_apariencia where personal_id = '${personaId}'`);
}

test("cada persona elige su tema e intensidad; se ve en Hoy y Censo, persiste y la sigue", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  ampliarDispositivos(j.servicioId);
  const residenteId = await idDe(j.servicioId, j.residente);
  const elegido: PreferenciaApariencia = {
    tema: "verde",
    intensidad: 120,
    apariencia: "automatica",
  };

  // De fábrica: el "Actual" al 100 %.
  const telefono = await contexto(browser);
  // Un solo enlace para sus dos dispositivos (regenerarlo cerraría el primero).
  const enlace = await crearEnlacePersona(j.servicioId, j.residente);
  const page = await abrirEnlace(telefono, j, j.residente, enlace);
  await esperarTema(page, DE_FABRICA);

  // Mi acceso › Tema.
  await page.goto("/mi-acceso");
  await page.getByRole("link", { name: "Tema" }).click();
  await expect(page).toHaveURL(/\/tema$/);
  await expect(page.getByRole("radio", { name: /^Actual/ })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  // Un toque: el tema cambia en vivo; el deslizador también. Se guarda solo.
  await page.getByRole("radio", { name: /^Verde institucional/ }).click();
  await esperarTema(page, { ...DE_FABRICA, tema: "verde" });
  await page.getByRole("slider", { name: "Intensidad del color" }).fill("120");
  await esperarTema(page, elegido);
  await expect(page.locator("[data-estado-tema]")).toHaveAttribute("data-estado-tema", "guardado");
  expect(enBase(residenteId)).toBe("verde.120.automatica");

  // Deshacer implícito: volver a tocar el anterior y luego otra vez el elegido.
  await page.getByRole("radio", { name: /^Azul acero/ }).click();
  await esperarTema(page, { ...elegido, tema: "acero" });
  await page.getByRole("radio", { name: /^Verde institucional/ }).click();
  await esperarTema(page, elegido);
  await expect(page.locator("[data-estado-tema]")).toHaveAttribute("data-estado-tema", "guardado");
  await expect.poll(() => enBase(residenteId)).toBe("verde.120.automatica");

  // Aplicado en Hoy y Censo (navegando dentro de la app y recargando).
  for (const ruta of ["/hoy", "/censo"]) {
    await page.goto(ruta);
    await esperarTema(page, elegido);
    await page.reload();
    await esperarTema(page, elegido);
  }
  // La selección de la barra lateral toma el verde bosque (no el azul).
  // Con sondeo: justo tras recargar, la hidratación puede reemplazar la barra y el elemento leído
  // queda fuera del documento (getComputedStyle devuelve "").
  await expect
    .poll(() =>
      page
        .locator('nav a[aria-current="page"]')
        .first()
        .evaluate((a) => (a.isConnected ? getComputedStyle(a).color : "")),
    )
    .toBe("rgb(26, 84, 61)"); // #1a543d

  // Otro dispositivo de la misma persona: la sigue, sin haber elegido ahí.
  const computadora = await contexto(browser);
  const otra = await abrirEnlace(computadora, j, j.residente, enlace);
  await esperarTema(otra, elegido);
  await otra.goto("/censo");
  await esperarTema(otra, elegido);

  // Apariencia: oscuro forzado aunque el sistema esté en claro; el oscuro no cambia de aspecto.
  await page.goto("/tema");
  // El aviso de "dispositivo nuevo" (abrió el enlace en la computadora): fue él.
  await page
    .getByRole("button", { name: "Fui yo" })
    .click({ timeout: 5000 })
    .catch(() => {});
  await page.locator("label", { hasText: /^Oscuro$/ }).click();
  await esperarTema(page, { ...elegido, apariencia: "oscura" });
  // La pareja oscura del verde: casi negro teñido, con la misma intensidad.
  expect(cerca(await fondo(page), fondoOscuro({ ...elegido, apariencia: "oscura" }))).toBe(true);
  await page
    .getByRole("radiogroup", { name: "Apariencia" })
    .locator("label", { hasText: /^Automático$/ })
    .click();
  await esperarTema(page, elegido);

  // Otra persona del servicio no lo ve.
  const medico = await contexto(browser);
  const delMedico = await abrirEnlace(medico, j, j.medicos[0]);
  await esperarTema(delMedico, DE_FABRICA);
  await delMedico.goto("/censo");
  await esperarTema(delMedico, DE_FABRICA);

  // Pantallas sin sesión: de fábrica aunque el navegador tenga la cookie del residente.
  const publica = await telefono.newPage();
  await publica.goto("/entrar");
  await esperarTema(publica, DE_FABRICA);
  await publica.goto("/sin-acceso");
  await esperarTema(publica, DE_FABRICA);

  // Volver al de fábrica.
  await page.getByRole("button", { name: "Volver al de fábrica" }).click();
  await esperarTema(page, DE_FABRICA);
  await expect(page.locator("[data-estado-tema]")).toHaveAttribute("data-estado-tema", "guardado");
  await expect.poll(() => enBase(residenteId)).toBe("actual.100.automatica");
  // Su otro dispositivo (con el service worker ya activo) lo recoge en la siguiente carga.
  await otra.reload();
  await esperarTema(otra, DE_FABRICA);

  await Promise.all([telefono.close(), computadora.close(), medico.close()]);
});

test("sin parpadeo: el primer pintado ya trae el tema (HTML servido y sin JavaScript de React)", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  ampliarDispositivos(j.servicioId);
  const residenteId = await idDe(j.servicioId, j.residente);
  // La preferencia ya está en la base (la eligió en otro dispositivo).
  psql(`insert into public.preferencias_apariencia (unidad_id, servicio_id, personal_id, tema_claro, intensidad, apariencia)
        select unidad_id, servicio_id, id, 'piedra', 70, 'clara' from public.personal where id = '${residenteId}'`);
  const elegido: PreferenciaApariencia = { tema: "piedra", intensidad: 70, apariencia: "clara" };

  const ctx = await contexto(browser);
  await abrirEnlace(ctx, j, j.residente);

  // El HTML servido: el proxy manda la cookie espejo al día EN LA MISMA respuesta, y el guion
  // del <head> va antes del <body>. Se pide con la cookie vieja (de fábrica) para que la corrija.
  const cookies = await ctx.cookies();
  const cabecera = cookies
    .map((c) => `${c.name}=${c.name === "gd_apariencia" ? "actual.100.automatica" : c.value}`)
    .join("; ");
  const respuesta = await ctx.request.get("/hoy", {
    headers: { cookie: cabecera, accept: "text/html", "sec-fetch-dest": "document" },
    maxRedirects: 0,
  });
  expect(respuesta.status()).toBe(200);
  const fijar = respuesta
    .headersArray()
    .filter((h) => h.name.toLowerCase() === "set-cookie")
    .map((h) => h.value)
    .find((v) => v.startsWith("gd_apariencia="));
  expect(fijar).toMatch(/^gd_apariencia=piedra\.70\.clara;/);
  const html = await respuesta.text();
  const guion = html.indexOf('id="guion-apariencia"');
  expect(guion).toBeGreaterThan(0);
  expect(guion).toBeLessThan(html.indexOf("<body"));

  // Sin ningún JavaScript de la app (React nunca hidrata): el tema ya está puesto, porque lo
  // pone el guion en línea al analizar el HTML.
  const sinJs = await ctx.newPage();
  await sinJs.route("**/_next/static/**/*.js", (r) => r.abort());
  await sinJs.goto("/hoy", { waitUntil: "domcontentloaded" });
  await esperarTema(sinJs, elegido);
  await sinJs.goto("/censo", { waitUntil: "domcontentloaded" });
  await esperarTema(sinJs, elegido);

  // Y con React: el primer cuadro y después de hidratar coinciden (no hay salto).
  const vista = await ctx.newPage();
  const errores: string[] = [];
  vista.on("console", (m) => {
    if (m.type() === "error" && /hydrat/i.test(m.text())) errores.push(m.text());
  });
  await vista.goto("/hoy", { waitUntil: "commit" });
  await vista.waitForFunction(() => document.body !== null);
  await esperarTema(vista, elegido);
  await vista.waitForLoadState("networkidle");
  await esperarTema(vista, elegido);
  expect(errores).toEqual([]);
  await ctx.close();
});

test("la computadora compartida del piso usa el de fábrica, no el de quien desbloquea", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  ampliarDispositivos(j.servicioId);
  const residenteId = await idDe(j.servicioId, j.residente);
  psql(`insert into public.preferencias_apariencia (unidad_id, servicio_id, personal_id, tema_claro, intensidad, apariencia)
        select unidad_id, servicio_id, id, 'verde', 140, 'oscura' from public.personal where id = '${residenteId}'`);
  darPin(residenteId, "1357");

  const ctx = await contexto(browser);
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePiso(j.servicioId)}`);
  await expect(page).toHaveURL(/\/desbloquear/);
  await esperarTema(page, DE_FABRICA);
  await page.getByText(j.residente, { exact: true }).click();
  await page.getByLabel("PIN", { exact: true }).fill("1357");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  await esperarTema(page, DE_FABRICA);
  await page.goto("/censo");
  await esperarTema(page, DE_FABRICA);
  await page.reload();
  await esperarTema(page, DE_FABRICA);

  // La pantalla Tema lo dice y no deja cambiarlo; la base tampoco.
  await page.goto("/tema");
  await expect(
    page.getByText("En la computadora del piso se usa el tema de fábrica"),
  ).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Verde institucional/ })).toBeDisabled();
  expect(enBase(residenteId)).toBe("verde.140.oscura");
  await ctx.close();
});

test("el jefe elige el suyo desde Configuración", async ({ browser }) => {
  const j = await sembrarJefatura();
  const ctx = await contexto(browser);
  const page = await ctx.newPage();
  await entrarJefe(page, j);
  await esperarTema(page, DE_FABRICA);
  await page.goto("/jefatura/configuracion");
  await page.getByRole("link", { name: /^Tema/ }).click();
  await expect(page).toHaveURL(/\/tema$/);
  await page.getByRole("radio", { name: /^Azul acero/ }).click();
  await page.getByRole("slider", { name: "Intensidad del color" }).fill("60");
  const elegido: PreferenciaApariencia = {
    tema: "acero",
    intensidad: 60,
    apariencia: "automatica",
  };
  await esperarTema(page, elegido);
  await expect(page.locator("[data-estado-tema]")).toHaveAttribute("data-estado-tema", "guardado");
  await page.goto("/jefatura");
  await esperarTema(page, elegido);
  await page.goto("/hoy");
  await esperarTema(page, elegido);
  await ctx.close();
});

test("con el sistema en oscuro, el tema elegido trae su pareja oscura y la misma intensidad", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  ampliarDispositivos(j.servicioId);
  const residenteId = await idDe(j.servicioId, j.residente);
  psql(`insert into public.preferencias_apariencia (unidad_id, servicio_id, personal_id, tema_claro, intensidad, apariencia)
        select unidad_id, servicio_id, id, 'acero', 60, 'automatica' from public.personal where id = '${residenteId}'`);
  const ctx = await contexto(browser, { colorScheme: "dark" });
  const page = await abrirEnlace(ctx, j, j.residente);
  const elegido: PreferenciaApariencia = {
    tema: "acero",
    intensidad: 60,
    apariencia: "automatica",
  };
  for (const ruta of ["/hoy", "/censo"]) {
    await page.goto(ruta);
    await expect
      .poll(() => enHtml(page))
      .toEqual({ tema: "acero", apariencia: "automatica", k: "0.6" });
    await expect
      .poll(async () => cerca(await fondo(page).catch(() => "#ff00ff"), fondoOscuro(elegido)))
      .toBe(true);
  }
  // El Actual oscuro sigue en negro y no se mueve con la intensidad.
  psql(`update public.preferencias_apariencia set tema_claro = 'actual', intensidad = 140
         where personal_id = '${residenteId}'`);
  await page.reload();
  await expect.poll(async () => (await fondo(page).catch(() => "")) === "#000000").toBe(true);
  await ctx.close();
});
