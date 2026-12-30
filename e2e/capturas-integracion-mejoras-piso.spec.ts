import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { relojALas, relojEnVentanaEntrega } from "./apoyo/entrega";
import { crearEnlacePersona, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * Capturas de la integración de la segunda tanda de Piso (e1 + e2 + e3 + e4) con la demo de
 * datos ficticios sembrada en un Supabase LOCAL (`scripts/demo.sh simular` + `sembrar`), a 390 y
 * 1280 px, en claro: Hoy en el piso (día normal y ventana de entrega, con la primera vista medida a
 * 1280 × 800), la ficha con sus acciones secundarias, el egreso de un listo para alta con
 * «Deshacer», «Sin actualizar hoy» con «Sigue igual», la entrega (grave con «Qué vigilar» y
 * «Recibido»), el censo de fábrica con «Mis pacientes», el diálogo del médico de base y el tablero
 * del jefe con el acuse. Cambia la demo (cierra la entrega, deshace lo que hace): solo en una base
 * local. Solo con CAPTURAS_INTEG=1.
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_INTEG,
  "Solo con CAPTURAS_INTEG=1 y la demo sembrada",
);
test.setTimeout(900_000);

const RAIZ = resolve("docs/capturas/integracion-mejoras-piso");
const ANCHOS = [390, 1280] as const;

function servicioDemo(): string {
  return psql(
    `select s.id from public.servicios s join public.personal p on p.servicio_id = s.id
      where p.tipo = 'jefe' and s.nombre = 'Traumatología y Ortopedia' order by s.creado_en limit 1`,
  );
}

async function contexto(navegador: Browser, ancho: number) {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function foto(page: Page, nombre: string, completa = false) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png`, fullPage: completa });
}

async function entrar(page: Page, servicio: string, nombre: string) {
  await page.goto(`/e/${await crearEnlacePersona(servicio, nombre)}`);
  await page.waitForURL(/\/(hoy|inicio)$/);
}

/** Un residente de la guardia que entrega o recibe en el relevo de ahora. */
function residenteDe(servicio: string, cual: "entrega" | "recibe") {
  return psql(`select p.nombre_completo from app.relevo_para('${servicio}', null, now()) r
      join public.guardia_asignaciones a on a.guardia_id = r.${cual} and a.anulado_en is null
       and a.hasta is null
      join public.personal p on p.id = a.residente_id and p.activo
     order by p.nombre_completo limit 1`);
}

/** El médico de base con más pacientes como tratante. */
function medicoConPacientes(servicio: string) {
  return psql(`select p.nombre_completo from public.estancias e
      join public.personal p on p.id = e.medico_tratante_id
     where e.servicio_id = '${servicio}' and e.egreso_en is null and p.tipo = 'medico_base'
     group by p.nombre_completo order by count(*) desc, 1 limit 1`);
}

const primeraVista: Record<string, Record<string, boolean>> = {};
test.afterAll(() => {
  mkdirSync(RAIZ, { recursive: true });
  writeFileSync(`${RAIZ}/primera-vista.json`, `${JSON.stringify(primeraVista, null, 2)}\n`);
});

test("integración de Piso con la demo: capturas", async ({ browser }) => {
  const servicio = servicioDemo();
  const entrega = residenteDe(servicio, "entrega");
  const recibe = residenteDe(servicio, "recibe");
  const medico = medicoConPacientes(servicio);

  // ── Hoy en el piso: día normal (14:30) y ventana de entrega (06:40) ──────────
  for (const momento of ["normal", "ventana"] as const)
    for (const ancho of ANCHOS) {
      const ctx = await contexto(browser, ancho);
      const page = await ctx.newPage();
      page.setDefaultTimeout(30_000);
      await relojALas(page, servicio, momento === "normal" ? "14:30" : "06:40");
      await entrar(page, servicio, entrega);
      await page.goto("/hoy");
      await page.locator("[data-entrada-pendientes]").waitFor();
      await foto(page, `hoy-${momento}-${ancho}`);
      if (ancho === 1280) {
        await page.evaluate(() => window.scrollTo(0, 0));
        primeraVista[`1280x800-${momento}`] = Object.fromEntries(
          await page
            .locator("section[data-seccion] h2, section[data-bloque-tablero] h2")
            .evaluateAll((hs) =>
              hs.map((h) => [
                h.closest("section")!.getAttribute("data-seccion") ?? h.textContent,
                h.getBoundingClientRect().bottom <= window.innerHeight,
              ]),
            ),
        );
        await foto(page, `hoy-${momento}-${ancho}-completa`, true);
      }
      // «Sin actualizar hoy» con «Sigue igual» (y la barra con «Deshacer» tras un toque).
      if (momento === "normal") {
        const cifra = page.getByRole("button", { name: /^Sin actualizar hoy: [1-9]/ }).first();
        if (await cifra.count()) {
          await cifra.click();
          const lista = page.getByRole("dialog");
          await lista
            .getByRole("button", { name: /^Sigue igual: / })
            .first()
            .waitFor();
          await foto(page, `sin-actualizar-sigue-igual-${ancho}`);
          await lista
            .getByRole("button", { name: /^Sigue igual: / })
            .first()
            .click();
          await page.locator("[data-barra-sigue]").waitFor();
          await foto(page, `sin-actualizar-barra-deshacer-${ancho}`);
          await page
            .locator("[data-barra-sigue]")
            .getByRole("button", { name: "Deshacer" })
            .click();
          await page.waitForTimeout(1200);
        }
      }
      await ctx.close();
    }

  // ── Ficha con las acciones secundarias ────────────────────────────────────────
  const enEvolucion = psql(`select id from public.estancias where servicio_id = '${servicio}'
      and egreso_en is null and invalidada_en is null and estado = 'en_evolucion' and cama is not null
      order by cama limit 1`);
  for (const ancho of ANCHOS) {
    const ctx = await contexto(browser, ancho);
    const page = await ctx.newPage();
    await entrar(page, servicio, entrega);
    await page.goto(`/censo?paciente=${enEvolucion}`);
    await page.locator("[data-acciones-ficha]:visible").waitFor();
    await foto(page, `ficha-acciones-${ancho}`);
    await ctx.close();
  }

  // ── Egreso de un listo para alta: una pregunta y «Deshacer» ───────────────────
  const listo = psql(`select id from public.estancias where servicio_id = '${servicio}'
      and egreso_en is null and estado = 'listo_para_alta' and invalidada_en is null order by cama limit 1`);
  if (listo) {
    const ctx = await contexto(browser, 390);
    const page = await ctx.newPage();
    await entrar(page, servicio, entrega);
    await page.goto(`/censo/${listo}/egreso`);
    await page.getByRole("dialog").locator("[data-pregunta]").first().waitFor();
    await foto(page, "egreso-listo-una-pregunta-390");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^Por sus medios/ })
      .click();
    const barra = page.locator("[data-barra-sigue]");
    await barra.waitFor();
    await foto(page, "egreso-listo-barra-deshacer-390");
    await barra.getByRole("button", { name: "Deshacer" }).click();
    await expect(barra).toContainText(/Sigue en el censo|Se deshizo/);
    await foto(page, "egreso-listo-deshecho-390");
    await ctx.close();
  }

  // ── Censo de fábrica con «Mis pacientes» (médico de base) ─────────────────────
  for (const ancho of ANCHOS) {
    const ctx = await contexto(browser, ancho);
    const page = await ctx.newPage();
    await entrar(page, servicio, medico);
    await page.goto("/hoy");
    await page.locator("[data-entrada-pendientes]").waitFor();
    await foto(page, `hoy-medico-de-base-${ancho}`);
    await page.locator("[data-ahora]").getByRole("link", { name: "Ver mis pacientes" }).click();
    await page.waitForURL(/\/censo\?mios=1$/);
    await page.locator("[data-aviso-filtro]:visible").waitFor();
    await foto(page, `censo-mis-pacientes-${ancho}`);
    if (ancho === 1280) {
      await page.goto("/censo");
      await page.getByRole("table").waitFor();
      const mios = page.getByRole("button", { name: /^Mis pacientes/ }).first();
      if ((await mios.getAttribute("aria-pressed")) === "true") await mios.click();
      await foto(page, "censo-fabrica-1280");
      // Diálogo del médico de base: «Solicitado por…» y «¿Para un residente?».
      const suyo = psql(`select e.id from public.estancias e join public.personal p
          on p.id = e.medico_tratante_id where e.servicio_id = '${servicio}' and e.egreso_en is null
          and p.nombre_completo = '${medico.replace(/'/g, "''")}' order by e.cama limit 1`);
      await page.goto(`/censo?paciente=${suyo}`);
      const ficha = page.locator("[data-acciones-ficha]:visible");
      await ficha.waitFor();
      await ficha.getByRole("button", { name: "Agregar pendiente" }).click();
      const dialogo = page.getByRole("dialog", { name: "Agregar pendiente" });
      await dialogo.waitFor();
      const radios = dialogo.getByRole("radio");
      if ((await radios.count()) > 1) await radios.nth(1).click();
      await foto(page, "pendiente-medico-de-base-dialogo-1280");
    }
    await ctx.close();
  }

  // ── Entrega: grave con «Qué vigilar», cierre y «Recibido» ─────────────────────
  {
    const ctx = await contexto(browser, 390);
    const page = await ctx.newPage();
    await relojEnVentanaEntrega(page, servicio);
    await entrar(page, servicio, entrega);
    await page.goto("/hoy/entrega");
    const actual = page.getByRole("dialog").first().locator("[data-paso]:not([data-saliente])");
    const tarjeta = actual.locator("[data-tarjeta-entrega]");
    await tarjeta.waitFor({ timeout: 30_000 });
    const abrir = tarjeta.locator("[data-vigilar-abrir]");
    if (await abrir.count()) {
      await abrir.click();
      await tarjeta.locator("[data-sugerencia-vigilar='Sangrado']").click();
      await tarjeta.locator("[data-vigilar-texto]").fill("Hb de control a las 12");
      await tarjeta.locator("[data-vigilar-texto]").blur();
      await tarjeta.locator("[data-vigilar-estado='guardado']").waitFor();
    }
    await foto(page, "entrega-grave-que-vigilar-390");
    for (let i = 0; i < 120; i++) {
      const t = (await actual.locator("[data-pregunta]").textContent()) ?? "";
      if (/ entrega a Guardia /.test(t)) break;
      await actual.getByRole("button", { name: "Siguiente" }).first().click();
      await page.waitForTimeout(120);
    }
    const cerrar = actual.getByRole("button", { name: "Entregar guardia" });
    if (await cerrar.count()) {
      await cerrar.click();
      await page.locator("[data-prueba=resultado-salida]:visible").waitFor();
    }
    await ctx.close();
  }
  for (const ancho of ANCHOS) {
    const ctx = await contexto(browser, ancho);
    const page = await ctx.newPage();
    await relojEnVentanaEntrega(page, servicio);
    await entrar(page, servicio, recibe);
    await page.goto("/hoy");
    await page.locator("[data-entrada-pendientes]").waitFor();
    await foto(page, `hoy-recibido-${ancho}`);
    if (ancho === 1280) {
      await page.goto("/hoy/entrega");
      await page.getByRole("dialog").first().locator("[data-tarjeta-entrega]").waitFor();
      await foto(page, "entrega-lectura-vigilar-1280");
      await page.goto("/hoy");
      const recibido = page.locator("[data-ahora] [data-recibido]");
      if (await recibido.count()) {
        await recibido.click();
        await expect(page.locator("[data-ahora=entrega]")).toHaveCount(0);
        await foto(page, "hoy-tras-recibido-1280");
      }
    }
    await ctx.close();
  }
});

test("integración de Piso con la demo: tablero del jefe con el acuse", async ({ browser }) => {
  // La cuenta del jefe de la demo se crea a mano en `simular` (sin contraseña y con segundo factor).
  // SOLO en esta base local: se le pone contraseña y se le quita el segundo factor para entrar.
  const servicio = servicioDemo();
  const contrasena = `Demo-${Math.random().toString(16).slice(2, 10)}`;
  const correo = psql(`
    with j as (select p.id, p.auth_user_id from public.personal p
                where p.servicio_id = '${servicio}' and p.tipo = 'jefe' limit 1),
         _p as (update public.personal set requiere_segundo_factor = false
                 where id = (select id from j) returning 1),
         u as (update auth.users set aud = 'authenticated', role = 'authenticated',
                      instance_id = '00000000-0000-0000-0000-000000000000',
                      email_confirmed_at = coalesce(email_confirmed_at, now()),
                      encrypted_password = extensions.crypt('${contrasena}', extensions.gen_salt('bf')),
                      raw_app_meta_data = '{"provider":"email","providers":["email"]}',
                      raw_user_meta_data = '{}', confirmation_token = '', recovery_token = '',
                      email_change_token_new = '', email_change = '', email_change_token_current = '',
                      phone_change = '', phone_change_token = '', reauthentication_token = '',
                      created_at = coalesce(created_at, now()), updated_at = coalesce(updated_at, now())
                where id = (select auth_user_id from j) returning id, email)
    select email from u`);
  psql(`insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
        select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email), 'email', now(), now()
          from auth.users u where u.email = '${correo}'
        on conflict do nothing`);
  for (const ancho of ANCHOS) {
    const ctx = await contexto(browser, ancho);
    const page = await ctx.newPage();
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill(correo);
    await page.getByLabel("Contraseña").fill(contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL(/\/jefatura/, { timeout: 30_000 });
    // Tablero del servicio (17 dic): el acuse de la última entrega vive en Entregas anteriores.
    await page.goto("/hoy/entregas");
    await page.locator("[data-acuse-entrega]:visible").first().waitFor({ timeout: 30_000 });
    await foto(page, `tablero-jefe-acuse-${ancho}`);
    await ctx.close();
  }
});
