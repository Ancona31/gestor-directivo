import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { devices, test, type Browser, type Page } from "@playwright/test";
import { relojALas, relojEnVentanaEntrega } from "./apoyo/entrega";
import { crearEnlacePersona, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * Capturas de g2 (tablero del servicio v2 y Resumen de piso) con la demo de datos ficticios
 * sembrada en un Supabase LOCAL (`scripts/demo.sh simular` + `sembrar`): el tablero del jefe a 1280
 * y 390 (claro; 390 también oscuro), con un evento del calendario abierto; Resumen de
 * piso como residente a 1280 y 390 (claro; 390 también oscuro), con «Les falta algo» desplegada y
 * la primera vista medida a 1280 × 800; la lista de pendientes más antiguos y las entregas
 * anteriores. Reloj del navegador fijo a las 14:30 del relevo (fuera de la ventana de la entrega).
 * Solo con CAPTURAS_G2=1: le pone contraseña al jefe de la demo (solo en una base local).
 */
test.skip(!haySupabase || !process.env.CAPTURAS_G2, "Solo con CAPTURAS_G2=1 y la demo sembrada");
test.setTimeout(600_000);

const RAIZ = resolve("docs/capturas/g2-tablero-y-resumen-de-piso");

function servicioDemo(): string {
  return psql(
    `select s.id from public.servicios s join public.personal p on p.servicio_id = s.id
      where p.tipo = 'jefe' and s.nombre = 'Traumatología y Ortopedia' order by s.creado_en limit 1`,
  );
}

async function contexto(navegador: Browser, ancho: number, oscuro = false) {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: telefono ? { width: 390, height: 844 } : { width: ancho, height: 800 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: oscuro ? "dark" : "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function foto(page: Page, nombre: string, completa = false) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png`, fullPage: completa });
}

/** Contraseña al jefe de la demo y sin segundo factor (como capturas-integracion-mejoras-piso). */
function cuentaDelJefe(servicio: string) {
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
  return { correo, contrasena };
}

function residente(servicio: string) {
  return psql(`select p.nombre_completo from public.personal p
     where p.servicio_id = '${servicio}' and p.tipo = 'residente' and p.activo
     order by p.nombre_completo limit 1`);
}

const primeraVista: Record<string, Record<string, boolean | number | string>> = {};

/** Encabezado de Resumen de piso: renglones del subtítulo y la ayuda del buscador (y si cabe). */
async function medirEncabezado(page: Page) {
  return page.evaluate(() => {
    const h1 = document.querySelector("h1");
    const sub = h1?.nextElementSibling as HTMLElement | null;
    const campo = document.querySelector<HTMLInputElement>("[data-buscador-paciente] input");
    const lh = sub ? parseFloat(getComputedStyle(sub).lineHeight) : 0;
    let cabe = true;
    if (campo) {
      const c = document.createElement("canvas").getContext("2d")!;
      const st = getComputedStyle(campo);
      c.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
      const libre = campo.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
      cabe = c.measureText(campo.placeholder).width <= libre;
    }
    return {
      renglonesSubtitulo: sub && lh ? Math.round(sub.getBoundingClientRect().height / lh) : 0,
      subtituloTruncado: sub ? sub.scrollWidth > sub.clientWidth : false,
      ayudaBuscador: campo?.placeholder ?? "",
      ayudaCabe: cabe,
      anchoCampo: campo?.clientWidth ?? 0,
      anchoAyudaLarga: (() => {
        if (!campo) return 0;
        const c = document.createElement("canvas").getContext("2d")!;
        const st = getComputedStyle(campo);
        c.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
        return Math.round(c.measureText("Buscar paciente: nombre, NSS o cama").width);
      })(),
    };
  });
}
test.afterAll(() => {
  mkdirSync(RAIZ, { recursive: true });
  writeFileSync(`${RAIZ}/primera-vista.json`, `${JSON.stringify(primeraVista, null, 2)}\n`);
});

test("tablero del servicio (jefe): 1280 y 390, claro y oscuro", async ({ browser }) => {
  const servicio = servicioDemo();
  const { correo, contrasena } = cuentaDelJefe(servicio);
  for (const [ancho, oscuro] of [
    [1280, false],
    [390, false],
    [390, true],
  ] as const) {
    const ctx = await contexto(browser, ancho, oscuro);
    const page = await ctx.newPage();
    page.setDefaultTimeout(30_000);
    await relojALas(page, servicio, "14:30");
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill(correo);
    await page.getByLabel("Contraseña").fill(contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL(/\/jefatura/, { timeout: 30_000 });
    await page.goto("/jefatura");
    await page.locator("[data-bloque='piso']").waitFor();
    const sufijo = `${ancho}${oscuro ? "-oscuro" : ""}`;
    await foto(page, `tablero-${sufijo}`);
    if (!oscuro) {
      await foto(page, `tablero-${sufijo}-completa`, true);
      const pastilla = page.locator("[data-evento]:visible").first();
      if (await pastilla.count()) {
        await pastilla.click();
        await page.locator("[data-burbuja-evento]:visible").first().waitFor();
        await foto(page, `tablero-${sufijo}-evento-abierto`);
      }
    }
    await ctx.close();
  }
});

test("Resumen de piso (residente): 1280 y 390, claro y oscuro; primera vista a 1280 × 800", async ({
  browser,
}) => {
  const servicio = servicioDemo();
  const nombre = residente(servicio);
  for (const [ancho, oscuro] of [
    [1280, false],
    [390, false],
    [390, true],
  ] as const) {
    const ctx = await contexto(browser, ancho, oscuro);
    const page = await ctx.newPage();
    page.setDefaultTimeout(30_000);
    await relojALas(page, servicio, "14:30");
    await page.goto(`/e/${await crearEnlacePersona(servicio, nombre)}`);
    await page.waitForURL(/\/(hoy|inicio)$/);
    await page.goto("/hoy");
    await page.locator("[data-entrada-pendientes]").waitFor();
    const sufijo = `${ancho}${oscuro ? "-oscuro" : ""}`;
    await foto(page, `resumen-${sufijo}`);
    if (ancho === 1280) {
      await page.evaluate(() => window.scrollTo(0, 0));
      primeraVista["resumen-1280-encabezado"] = await medirEncabezado(page);
      primeraVista["resumen-1280x800"] = Object.fromEntries(
        await page
          .locator("section[data-seccion] h2, section[data-bloque-tablero] h2")
          .evaluateAll((hs) =>
            hs.map((h) => [
              h.closest("section")!.getAttribute("data-seccion") ?? h.textContent,
              h.getBoundingClientRect().bottom <= window.innerHeight,
            ]),
          ),
      );
      await foto(page, `resumen-${sufijo}-completa`, true);
      const plegar = page.locator("[data-les-falta-plegar]");
      if (await plegar.count()) {
        await plegar.click();
        await page.locator("section[data-seccion='les-falta']").scrollIntoViewIfNeeded();
        await foto(page, `resumen-${sufijo}-les-falta-abierta`);
      }
    } else if (!oscuro) {
      await foto(page, `resumen-${sufijo}-completa`, true);
    }
    if (ancho === 1280) {
      // En la ventana de la entrega el encabezado lleva además «Entrega de guardia».
      const v = await ctx.newPage();
      await relojEnVentanaEntrega(v, servicio);
      await v.goto("/hoy");
      await v.locator("[data-entrada-pendientes]").waitFor();
      await v.locator("[data-acceso-entrega]").first().waitFor();
      primeraVista["resumen-1280-ventana-encabezado"] = await medirEncabezado(v);
      await foto(v, "resumen-1280-ventana");
      await v.close();
    }
    if (!oscuro) {
      await page.goto("/hoy/pendientes");
      await page.locator("[data-pendiente-antiguo]").first().waitFor();
      await foto(page, `pendientes-antiguos-${sufijo}`);
      await page.goto("/hoy/entregas");
      await page.getByRole("heading", { level: 1, name: "Entregas anteriores" }).waitFor();
      await foto(page, `entregas-anteriores-${sufijo}`);
    }
    await ctx.close();
  }
});
