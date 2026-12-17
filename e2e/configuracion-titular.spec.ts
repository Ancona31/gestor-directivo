import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  clienteDePruebas,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  nombrarSuplenteHoy,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Configuración, entrega 2B (1100; configuracion-organizacion.md §11): el logo y el membrete y el
// tipo de hospital los cambia solo el jefe titular. El titular cambia un renglón del membrete y el
// tipo; el suplente los ve con candado («Solo el jefe titular») y no puede (ni por la app ni por la
// ruta del logo), pero sí guarda los catálogos de los formatos. Sin colisiones a 390 y 1280, en
// claro y oscuro. Contra el Supabase local, con datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(300_000);

async function entrar(page: Page, correo: string, contrasena: string) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill(contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

/** Un médico de base del servicio con su propia cuenta (correo y contraseña de prueba). */
async function cuentaDe(j: Jefatura, nombre: string) {
  const correo = `cuenta-${randomBytes(4).toString("hex")}@ejemplo.test`;
  const contrasena = `Prueba-${randomBytes(6).toString("hex")}`;
  const { data, error } = await clienteDePruebas().auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`cuenta: ${error?.message}`);
  const id = await idDe(j.servicioId, nombre);
  psql(`update public.personal set auth_user_id = '${data.user.id}' where id = '${id}'`);
  return { id, correo, contrasena };
}

async function nuevaPagina(navegador: Browser, ancho: number, esquema: "light" | "dark") {
  const ctx = await navegador.newContext({
    viewport: { width: ancho, height: 860 },
    colorScheme: esquema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return { ctx, page: await ctx.newPage() };
}

async function sinColisiones(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  // La entrada de la pantalla (deslizar y aparecer) dura menos de medio segundo.
  await page.waitForTimeout(600);
  expect(await colisiones(page, "#contenido")).toEqual([]);
}

const membrete = (servicioId: string, llave: string) =>
  psql(
    `select coalesce(membrete ->> '${llave}', '') from public.configuracion_servicio where servicio_id = '${servicioId}'`,
  ).trim();
const tipo = (servicioId: string) =>
  psql(
    `select coalesce(u.tipo_hospital::text, '') from public.servicios s join public.unidades u on u.id = s.unidad_id where s.id = '${servicioId}'`,
  ).trim();

test("el titular cambia membrete y tipo; el suplente los ve con candado y sí edita los catálogos", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const s = await cuentaDe(j, j.medicos[1]);
  nombrarSuplenteHoy(s.id);

  // ── El titular ──
  const t = await nuevaPagina(browser, 1280, "light");
  await entrar(t.page, j.correo, j.contrasena);
  await t.page.goto("/configuracion/hospital/identidad");
  await expect(t.page.locator("[data-identidad-solo-lectura]")).toHaveCount(0);
  await t.page.getByLabel("Delegación").fill("Delegación Ficticia Norte");
  await t.page.locator("[data-guardar-identidad]").click();
  await expect(t.page.getByText("Identidad guardada")).toBeVisible({ timeout: 15_000 });
  expect(membrete(j.servicioId, "delegacion")).toBe("Delegación Ficticia Norte");

  await t.page.goto("/configuracion/hospital");
  await t.page.getByRole("button", { name: /Tipo de hospital/ }).click();
  await t.page.getByText("HGZ · Hospital General de Zona", { exact: true }).click();
  await expect(t.page.getByText(/^Tipo de hospital: HGZ/)).toBeVisible({ timeout: 15_000 });
  expect(tipo(j.servicioId)).toBe("hgz");
  await expect(t.page.locator("[data-candado-titular]")).toHaveCount(0);
  await t.ctx.close();

  // ── El suplente, en cada ancho y esquema ──
  let cookies: Awaited<ReturnType<BrowserContext["cookies"]>> = [];
  {
    const e = await nuevaPagina(browser, 1280, "light");
    await entrar(e.page, s.correo, s.contrasena);
    cookies = await e.ctx.cookies();

    // La ruta del logo le contesta 403 (la base y el almacén también lo impiden: prueba SQL 1100).
    const subir = await e.page.request.post("/api/identidad/logo", {
      multipart: {
        ranura: "principal",
        archivo: { name: "logo.png", mimeType: "image/png", buffer: Buffer.from([0x89, 0x50]) },
      },
    });
    expect(subir.status()).toBe(403);

    // Los catálogos de los formatos siguen siendo suyos (Piso › Impresos y formatos).
    await e.page.goto("/configuracion/piso/impresos");
    const riesgos = e.page.getByLabel("Riesgos más frecuentes");
    // Ya hidratado: abre con el texto de fábrica.
    await expect(riesgos).toHaveValue(/Infección/);
    await riesgos.click();
    await e.page.keyboard.press("ControlOrMeta+a");
    await e.page.keyboard.press("Backspace");
    await expect(riesgos).toHaveValue("");
    await e.page.keyboard.insertText("Riesgos habituales de prueba escritos por el suplente.");
    await expect(riesgos).toHaveValue("Riesgos habituales de prueba escritos por el suplente.");
    await e.page.locator("[data-guardar-catalogos]").click();
    await expect
      .poll(
        () =>
          psql(
            `select coalesce(banderas #>> '{formatos,riesgos}', '') from public.configuracion_servicio where servicio_id = '${j.servicioId}'`,
          ).trim(),
        { timeout: 15_000 },
      )
      .toBe("Riesgos habituales de prueba escritos por el suplente.");
    await e.ctx.close();
  }

  for (const esquema of ["light", "dark"] as const)
    for (const ancho of [390, 1280]) {
      const { ctx, page } = await nuevaPagina(browser, ancho, esquema);
      await ctx.addCookies(cookies);

      // Logo y membrete: solo lectura con candado; sin Guardar ni Subir.
      for (const ruta of ["/configuracion/hospital/identidad", "/jefatura/identidad"]) {
        await page.goto(ruta);
        await expect(page.locator("[data-identidad-solo-lectura]")).toBeVisible();
        await expect(
          page.locator("[data-identidad-solo-lectura] [data-candado-titular]"),
        ).toBeVisible();
        await expect(page.locator("[data-guardar-identidad]")).toHaveCount(0);
        await expect(page.locator("[data-subir-logo]")).toHaveCount(0);
        await expect(page.getByLabel("Delegación")).toHaveValue("Delegación Ficticia Norte");
        await expect(page.getByLabel("Delegación")).not.toBeEditable();
        if (ruta === "/jefatura/identidad") {
          // Los catálogos de la ruta vieja: editables para el suplente.
          await expect(page.getByLabel("Riesgos más frecuentes")).toBeEditable();
          await expect(page.locator("[data-guardar-catalogos]")).toHaveCount(1);
        }
        await sinColisiones(page);
      }

      // Tipo de hospital: con candado y sin hoja de elegir.
      await page.goto("/configuracion/hospital");
      await expect(page.getByText("HGZ", { exact: true })).toBeVisible();
      await expect(page.locator("[data-candado-titular]").first()).toBeVisible();
      await expect(page.getByRole("button", { name: /Tipo de hospital/ })).toHaveCount(0);
      await sinColisiones(page);

      // La burbuja dice quién lo cambia.
      if (ancho === 1280 && esquema === "light") {
        await page.locator("[data-candado-titular]").first().click();
        await expect(page.getByText("Tú lo ves; lo cambia el jefe titular.")).toBeVisible();
      }
      await ctx.close();
    }

  // Nada cambió por el suplente.
  expect(membrete(j.servicioId, "delegacion")).toBe("Delegación Ficticia Norte");
  expect(tipo(j.servicioId)).toBe("hgz");
});
