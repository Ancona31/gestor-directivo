import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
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

// La matrícula de quien lleva la jefatura (1480), en «Mi cuenta»: opcional, una sola vez. La del suplente es la
// misma de su ficha de médico de base. Contra el Supabase local, con datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);

const numero = () => String(10_000_000 + (randomBytes(4).readUInt32BE() % 89_999_999));

async function entrar(navegador: Browser, ancho: number, correo: string, contrasena: string) {
  const ctx = await navegador.newContext({
    viewport: { width: ancho, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill(contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  await page.goto("/configuracion/cuenta");
  return page;
}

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

const fila = (page: Page) => page.getByRole("button", { name: /Matrícula/ });

async function escribir(page: Page, valor: string) {
  await fila(page).click();
  const hoja = page.getByRole("dialog", { name: "Matrícula" });
  await hoja.getByRole("textbox").fill(valor);
  await hoja.getByRole("button", { name: "Guardar" }).click();
}

test("el jefe escribe su matrícula, la deshace y la puede dejar vacía", async ({ browser }) => {
  const j = await sembrarJefatura();
  const page = await entrar(browser, 390, j.correo, j.contrasena);
  await expect(fila(page)).toContainText("Sin matrícula");

  const mia = numero();
  await escribir(page, mia);
  await expect(fila(page)).toContainText(mia);
  await page.waitForTimeout(600);
  expect(await colisiones(page, "#contenido")).toEqual([]);
  await page.reload();
  await expect(fila(page)).toContainText(mia);

  await escribir(page, "");
  await expect(fila(page)).toContainText("Sin matrícula");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(fila(page)).toContainText(mia);

  // Una matrícula es de una sola persona en el hospital: la de un médico de base no se acepta.
  const deOtro = numero();
  const otro = await idDe(j.servicioId, j.medicos[0]);
  psql(`update public.medicos_base set matricula = '${deOtro}' where personal_id = '${otro}'`);
  await escribir(page, deOtro);
  await expect(
    page
      .getByRole("dialog", { name: "Matrícula" })
      .getByText("Ya hay alguien con esa matrícula en la unidad."),
  ).toBeVisible();
});

test("la del suplente es la de su ficha de médico de base", async ({ browser }) => {
  const j = await sembrarJefatura();
  const s = await cuentaDe(j, j.medicos[1]);
  nombrarSuplenteHoy(s.id);
  const suya = numero();
  psql(`update public.medicos_base set matricula = '${suya}' where personal_id = '${s.id}'`);

  const page = await entrar(browser, 1280, s.correo, s.contrasena);
  await expect(page.getByText("Suplente de jefatura")).toBeVisible();
  await expect(fila(page)).toContainText(suya);

  const nueva = numero();
  await escribir(page, nueva);
  await expect(fila(page)).toContainText(nueva);
  expect(
    psql(
      `select (select matricula from public.medicos_base where personal_id = '${s.id}')
           || (select count(*) from public.jefes where personal_id = '${s.id}')`,
    ).trim(),
  ).toBe(`${nueva}0`);
});
