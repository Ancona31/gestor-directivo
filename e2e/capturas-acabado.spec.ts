import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  devices,
  expect,
  test,
  webkit,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import {
  ampliarDispositivos,
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  psql,
} from "./apoyo/supabase";

/**
 * Acabado visual (f1-acabado-visual): capturas de la app con la semilla local
 * (`npm run supabase:semilla`) junto a la escena equivalente de la maqueta aprobada.
 * Solo con CAPTURAS_ACABADO=<carpeta> (p. ej. "antes" o "despues"); la maqueta va a "maqueta".
 * Escritorio en Chromium a 1440 px; teléfono en WebKit emulando un iPhone (390 px).
 */
const ETAPA = process.env.CAPTURAS_ACABADO;
test.skip(!haySupabase || !ETAPA, "Solo con CAPTURAS_ACABADO=<carpeta> y la semilla local");
test.setTimeout(300_000);

const RAIZ = resolve("docs/capturas/f1-acabado-visual");
const SERVICIO = "5e3d0000-0000-4000-8000-000000000101"; // semilla local (supabase/seed)
const RESIDENTE = "Residente Prueba Uno";
const FICHA = "Paciente Prueba 02";
const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";

const escenas = [
  ["hoy", "/hoy", "embudos-salida"],
  ["censo", "/censo", "censo"],
  ["ficha", "", "embudos-salida"],
  ["ingreso", "/censo/ingresar", "embudos-ingreso"],
  ["jefatura", "/jefatura", "navegacion-bloques"],
] as const;

async function contexto(navegador: Browser, ancho: number, tema: "light" | "dark") {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
}

async function foto(page: Page, carpeta: string, nombre: string) {
  mkdirSync(`${RAIZ}/${carpeta}`, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${carpeta}/${nombre}.jpg`, type: "jpeg", quality: 74 });
}

/** El jefe de la semilla entra con su cuenta (se le pone una contraseña de prueba). */
async function entrarJefe(ctx: BrowserContext) {
  const correo = psql(
    `select u.email from auth.users u join public.personal p on p.auth_user_id = u.id
      where p.servicio_id = '${SERVICIO}' and p.tipo = 'jefe' limit 1`,
  );
  const contrasena = "Prueba-acabado-visual";
  // La semilla crea la cuenta sin contraseña ni los campos que Auth espera: se completan aquí
  // (solo en la base local; contraseña de prueba).
  psql(`update auth.users set
          instance_id = '00000000-0000-0000-0000-000000000000', aud = 'authenticated',
          role = 'authenticated', email_confirmed_at = coalesce(email_confirmed_at, now()),
          encrypted_password = extensions.crypt('${contrasena}', extensions.gen_salt('bf')),
          confirmation_token = coalesce(confirmation_token, ''),
          recovery_token = coalesce(recovery_token, ''),
          email_change_token_new = coalesce(email_change_token_new, ''),
          email_change = coalesce(email_change, ''),
          raw_app_meta_data = coalesce(raw_app_meta_data, '{"provider":"email","providers":["email"]}'),
          raw_user_meta_data = coalesce(raw_user_meta_data, '{}'),
          created_at = coalesce(created_at, now()), updated_at = coalesce(updated_at, now()),
          email_change_token_current = coalesce(email_change_token_current, ''),
          phone_change = coalesce(phone_change, ''),
          phone_change_token = coalesce(phone_change_token, ''),
          reauthentication_token = coalesce(reauthentication_token, '')
        where email = '${correo}'`);
  psql(`insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
        select id::text, id, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now()
          from auth.users where email = '${correo}'
        on conflict do nothing`);
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill(contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/(jefatura|proteger|hoy)/);
  return page;
}

for (const ancho of [1440, 390] as const) {
  for (const tema of ["light", "dark"] as const) {
    test(`acabado ${ancho} ${tema}`, async ({ browser }) => {
      // El proyecto fija el ejecutable de Chromium; WebKit lleva el suyo (o el de Playwright).
      const navegador =
        ancho < 600
          ? await webkit.launch({
              executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined,
            })
          : browser;
      const sufijo = `${ancho}-${tema === "light" ? "claro" : "oscuro"}`;
      ampliarDispositivos(SERVICIO);
      const idFicha = psql(
        `select e.id from public.estancias e join public.pacientes p on p.id = e.paciente_id
          where p.nombre_completo = '${FICHA}' and e.egreso_en is null limit 1`,
      );

      // App: residente con enlace personal.
      const ctx = await contexto(navegador, ancho, tema);
      const page = await ctx.newPage();
      await page.goto(`/e/${await crearEnlacePersona(SERVICIO, RESIDENTE)}`);
      await expect(page).toHaveURL(/\/(hoy|inicio)$/);
      await page.waitForLoadState("networkidle");
      for (const [n, ruta] of escenas) {
        if (n === "jefatura") continue;
        await page.goto(n === "ficha" ? `/censo?paciente=${idFicha}` : ruta);
        await page.waitForLoadState("networkidle");
        await foto(page, ETAPA!, `${sufijo}-${n}`);
      }
      await ctx.close();

      const ctxJefe = await contexto(navegador, ancho, tema);
      const jefe = await entrarJefe(ctxJefe);
      await jefe.goto("/jefatura");
      await jefe.waitForLoadState("networkidle");
      await foto(jefe, ETAPA!, `${sufijo}-jefatura`);
      await ctxJefe.close();

      // Maqueta: misma escena. Las maquetas no declaran viewport ni charset (se aprobaron en un
      // navegador de escritorio a ~400 px): se sirven como UTF-8 y sin emulación de móvil.
      const ctxM = await navegador.newContext({
        viewport: ancho < 600 ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        deviceScaleFactor: ancho < 600 ? 2 : 1,
        colorScheme: tema,
      });
      await ctxM.route("http://maqueta.test/**", (r) =>
        r.fulfill({
          contentType: "text/html; charset=utf-8",
          body:
            '<meta charset="utf-8">' +
            readFileSync(
              resolve(`docs/maquetas/${new URL(r.request().url()).pathname.slice(1)}`),
              "utf8",
            ),
        }),
      );
      const m = await ctxM.newPage();
      for (const [n, , archivo] of escenas) {
        await m.goto(`http://maqueta.test/${archivo}.html`);
        await m.waitForTimeout(500);
        if (n === "ficha") {
          await m.locator(".dc-top, .mtop, .crow").first().click();
          await m.waitForTimeout(900);
        }
        if (n === "ingreso") {
          await m
            .getByRole("button", { name: /Ingresar paciente/ })
            .last()
            .click();
          await m.waitForTimeout(900);
        }
        await foto(m, "maqueta", `${sufijo}-${n}`);
      }
      await ctxM.close();
      if (navegador !== browser) await navegador.close();
    });
  }
}

/** Preferencias del sistema: sin transparencia y con más contraste (Chromium, por CDP). */
for (const preferencia of ["prefers-reduced-transparency", "prefers-contrast"] as const) {
  test(`acabado 1440 oscuro con ${preferencia}`, async ({ browser }) => {
    ampliarDispositivos(SERVICIO);
    const ctx = await contexto(browser, 1440, "dark");
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setEmulatedMedia", {
      features: [
        { name: "prefers-color-scheme", value: "dark" },
        {
          name: preferencia,
          value: preferencia === "prefers-contrast" ? "more" : "reduce",
        },
      ],
    });
    await page.goto(`/e/${await crearEnlacePersona(SERVICIO, RESIDENTE)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
    await page.waitForLoadState("networkidle");
    await foto(page, ETAPA!, `1440-oscuro-hoy-${preferencia.replace("prefers-", "")}`);
    await ctx.close();
  });
}
