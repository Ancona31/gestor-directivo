import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { escribirPin } from "./apoyo/entrada";
import {
  clienteDePruebas,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * La bandeja de solicitudes de la colegiada (pieza de Acceso, 1101) montada en /colegiada/personas,
 * la pantalla del moderador sin jefatura, arriba de la lista de personas. Las solicitudes llegan
 * como en las pruebas de Acceso: alguien abre el enlace de invitación del jefe, elige «Médico de
 * otra especialidad» y su servicio, y crea su PIN. Al autorizar, la persona aparece en la lista de
 * abajo con su servicio del hospital y sin cargo, sin recargar; al no autorizar, sale de la bandeja;
 * sin nada que mostrar la bandeja no se pinta; un médico de la colegiada que no modera no la ve.
 * Sin encimados a 1440, 1280, 820 y 390, claro y oscuro. Todo ficticio.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(300_000);

const PIN = "604827";
const CAPTURAS = process.env.E4I_CAPTURAS;

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

/** El jefe estrena el quirófano (la colegiada nace con los servicios del hospital de fábrica). */
async function estrenar(page: Page) {
  await page.goto("/quirofano/configuracion");
  await expect(page).toHaveURL(/\/servicios\?primera=1$/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page).toHaveURL(/\/servicios$/);
}

/** El código del enlace de invitación del jefe (Jefatura › Accesos). */
async function enlaceDeAccesos(page: Page): Promise<string> {
  await page.goto("/jefatura/accesos");
  const enlace = page.locator("[data-invitar] [data-enlace-invitacion]");
  await expect(enlace).toBeVisible();
  const codigo = (await enlace.innerText()).replace(/\s+/g, "").match(/r\/([a-z0-9-]+)$/)?.[1];
  if (!codigo) throw new Error("Enlace sin código");
  return codigo;
}

/**
 * Un médico de otra especialidad pide acceso con el enlace (Urología) y crea su PIN, en su propio
 * teléfono (el contexto queda abierto: ahí mismo entra cuando la autoricen).
 */
async function pedirAcceso(browser: Browser, codigo: string, nombre: string) {
  const c = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
  const t = await c.newPage();
  await t.goto(`/r/${codigo}`);
  await expect(t.getByRole("heading", { name: "Pide tu acceso" })).toBeVisible();
  await t.getByLabel("Nombre completo").fill(nombre);
  await t.getByRole("radio", { name: /^Médico de otra especialidad/ }).click();
  await t.getByRole("radio", { name: "Urología", exact: true }).click();
  await t.getByRole("button", { name: "Continuar" }).click();
  await escribirPin(t, PIN);
  await expect(t.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
  await escribirPin(t, PIN);
  await expect(t.getByRole("heading", { name: "Tu solicitud está con Jefatura" })).toBeVisible();
  return { c, t };
}

/** Un médico de base del servicio con su propia cuenta, nombrado moderador (no es jefe). */
async function sembrarModerador(j: Jefatura) {
  const medico = j.medicos[0]!;
  const correo = `moderador-${randomBytes(4).toString("hex")}@ejemplo.test`;
  const contrasena = `Prueba-${randomBytes(6).toString("hex")}`;
  const { data, error } = await clienteDePruebas().auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`cuenta del moderador: ${error?.message}`);
  const id = await idDe(j.servicioId, medico);
  psql(`update public.personal set auth_user_id = '${data.user.id}' where id = '${id}';
        insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
        select unidad_id, id, '${id}', id from public.servicios where id = '${j.servicioId}'`);
  return { correo, contrasena };
}

async function entrarConCuenta(page: Page, correo: string, contrasena: string) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill(contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/colegiada$/);
}

function estadoDe(nombre: string): string {
  return psql(`select coalesce(max(estado), '') from privado.solicitudes_acceso
                where nombre = '${nombre.replace(/'/g, "''")}'`);
}

test("el moderador sin jefatura autoriza y no autoriza desde /colegiada/personas", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  const sufijo = j.jefe.split(" ").at(-1)!;
  const ana = `Ana Prueba Chablé ${sufijo}`;
  const beto = `Beto Prueba Canul ${sufijo}`;
  const caro = `Caro Prueba Euán ${sufijo}`;

  const jefe = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
  const pj = await jefe.newPage();
  await entrarJefe(pj, j);
  await estrenar(pj);
  const codigo = await enlaceDeAccesos(pj);
  await jefe.close();

  const cuenta = await sembrarModerador(j);
  await page.setViewportSize({ width: 1280, height: 900 });
  await entrarConCuenta(page, cuenta.correo, cuenta.contrasena);

  // Sin solicitudes: la bandeja no se pinta; la lista sí.
  await page.goto("/colegiada/personas");
  const lista = page.getByRole("navigation", { name: "Personas de la colegiada" });
  await expect(lista).toBeVisible();
  const bandeja = page.locator("[data-bandeja-colegiada]");
  await expect(bandeja).toHaveCount(0);

  // Llega una: arriba de la lista, con su servicio. Autorizar (5 s para deshacer) y, sin recargar,
  // sale de la bandeja (que se va: ya no hay nada que mostrar) y entra a la lista con su servicio
  // del hospital y sin cargo.
  const telAna = await pedirAcceso(browser, codigo, ana);
  await page.reload();
  const renglonAna = bandeja.locator("[data-solicitud]").filter({ hasText: ana });
  await expect(renglonAna).toContainText("Médico · Urología");
  // Arriba de la lista de personas.
  await expect
    .poll(async () => {
      const [b, l] = await Promise.all([bandeja.boundingBox(), lista.boundingBox()]);
      return b && l ? b.y + b.height <= l.y : null;
    })
    .toBe(true);
  await expect(lista.getByText(ana)).toHaveCount(0);
  await renglonAna.getByRole("button", { name: `Autorizar a ${ana}` }).click();
  await expect.poll(() => estadoDe(ana), { timeout: 15_000 }).toBe("autorizada");
  await expect(bandeja).toHaveCount(0, { timeout: 15_000 });
  const filaAna = page.locator(".pe-renglon", { hasText: ana });
  await expect(filaAna).toBeVisible({ timeout: 15_000 });
  await expect(filaAna).toContainText("URO");
  await filaAna.click();
  const editor = page.getByRole("region", { name: `Persona: ${ana}` });
  await expect(editor.getByLabel("Cargo")).toHaveValue("");
  await expect(editor.locator("#pe-servicio option:checked")).toHaveText("URO · Urología");
  expect(
    psql(`select h.abreviatura || ':' || coalesce(f.cargo, '')
            from public.colegiada_personas f join public.personal p on p.id = f.personal_id
            join public.servicios_hospital h on h.id = f.servicio_hospital_id
           where p.nombre_completo = '${ana}'`),
  ).toBe("URO:");

  // Llegan dos más: sin encimados ni desplazamiento a lo ancho en los cuatro anchos y dos temas.
  await (await pedirAcceso(browser, codigo, beto)).c.close();
  await (await pedirAcceso(browser, codigo, caro)).c.close();
  await page.reload();
  await expect(bandeja.locator("[data-solicitud]")).toHaveCount(2);
  const fallas: string[] = [];
  for (const [ancho, alto] of [
    [1440, 900],
    [1280, 900],
    [820, 1180],
    [390, 844],
  ] as const)
    for (const tema of ["light", "dark"] as const) {
      await page.setViewportSize({ width: ancho, height: alto });
      await page.emulateMedia({ colorScheme: tema });
      await page.waitForTimeout(300);
      for (const f of await colisiones(page)) fallas.push(`${ancho} ${tema}: ${f}`);
      const lado = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (lado > 1) fallas.push(`${ancho} ${tema}: se sale ${lado} px a lo ancho`);
      if (CAPTURAS)
        await page.screenshot({ path: `${CAPTURAS}/bandeja-${ancho}-${tema}.png`, fullPage: true });
    }
  expect(fallas).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });

  // No autorizar a uno: sale de las pendientes y no entra a la lista.
  const renglonBeto = bandeja
    .getByRole("list", { name: "Solicitudes" })
    .locator("[data-solicitud]")
    .filter({ hasText: beto });
  await renglonBeto.getByRole("button", { name: "No autorizar" }).click();
  await expect.poll(() => estadoDe(beto), { timeout: 15_000 }).toBe("rechazada");
  await expect(renglonBeto).toHaveCount(0, { timeout: 15_000 });
  await expect(
    bandeja.getByRole("list", { name: "Solicitudes" }).locator("[data-solicitud]"),
  ).toHaveCount(1);
  await expect(page.locator(".pe-renglon", { hasText: beto })).toHaveCount(0);

  // Ana (médico de la colegiada, no modera) entra en su teléfono con su PIN: no ve la bandeja en
  // ningún lado.
  const t = telAna.t;
  await t.goto(`/r/${codigo}`);
  await expect(t.getByRole("heading", { name: /^Ya tienes acceso, Ana/ })).toBeVisible();
  await escribirPin(t, PIN);
  await expect(t.getByRole("heading", { name: "Listo" })).toBeVisible();
  await t.getByRole("button", { name: "Empezar" }).click();
  await expect(t).toHaveURL(/\/colegiada/);
  await expect(t.getByRole("heading", { name: /^Hola, / })).toBeVisible();
  await expect(t.locator("[data-bandeja-colegiada]")).toHaveCount(0);
  await t.goto("/colegiada/personas");
  await t.waitForLoadState("networkidle");
  await expect(t.locator("[data-bandeja-colegiada]")).toHaveCount(0);
  await expect(t.getByText(caro)).toHaveCount(0);
  await telAna.c.close();
});
