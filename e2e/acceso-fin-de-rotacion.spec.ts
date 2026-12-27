import { expect, test } from "@playwright/test";
import { abrirHospital, crearCodigo, sembrarHospital } from "./apoyo/entrada";
import { crearPin, darFoto } from "./apoyo/mi-acceso";
import {
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
  sembrarServicio,
} from "./apoyo/supabase";

// Fin de la rotación (1601; maqueta del pedido 120): quien terminó sale solo de su guardia y de la cuenta, y Jefatura lo
// reactiva con otro periodo desde la lista o desde su ficha, con «Deshacer». Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1280, height: 900 } });
test.setTimeout(120_000);

const enDias = (n: number) => psql(`select (now() at time zone 'America/Merida')::date + ${n}`);

test("quien terminó su rotación se reactiva con otro periodo, y se deshace", async ({
  page,
  context,
}) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: "Mónica Prueba Pool", grado: "R3", guardia: "B" }],
  });
  const id = await idDe(j.servicioId, "Mónica Prueba Pool");
  psql(
    `update public.residentes set rotante = true, inicio_rotacion = '${enDias(-40)}', fin_rotacion = '${enDias(-5)}' where personal_id = '${id}'`,
  );
  const enBase = () =>
    psql(
      `select r.fin_rotacion || ' ' || coalesce(app.guardia_de(r.personal_id, r.fin_rotacion), 'sin guardia') from public.residentes r where r.personal_id = '${id}'`,
    );
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);

  // Aparte y sin contarse: solo queda el otro residente en «N de M».
  await page.goto("/configuracion/personas/residentes");
  const terminaron = page.locator('[data-grupo="g-terminaron"]');
  await expect(terminaron.locator(`[data-persona="${id}"]`)).toContainText(
    "Terminó su rotación el",
  );
  await expect(page.locator("[data-contador-pin]")).toContainText("de 1");

  // Su ficha lo dice y la guardia ya no se cambia ahí.
  await terminaron.locator(`[data-persona="${id}"]`).click();
  const ficha = page.locator(`[data-ficha-persona="${id}"]`);
  await expect(ficha).toContainText("Se dio de baja al terminar su rotación.");
  await ficha.locator('[data-seccion="datos"] summary').click();
  await expect(ficha).toContainText("Salió de su guardia al terminar");

  // Reactivar: su último día y un toque en la guardia.
  await terminaron
    .getByRole("button", { name: "Reactivar rotación de Mónica Prueba Pool" })
    .click();
  const hoja = page.locator("[data-reactivar-rotacion]");
  const enA = hoja.getByRole("button", { name: /^A: reactivar a Mónica/ });
  await expect(enA).toBeDisabled();
  await hoja.getByLabel("Último día de su rotación").fill(enDias(30));
  await enA.click();
  await expect(
    page.getByText(
      /^Mónica Prueba Pool vuelve a rotar del .* Entra a la A (hoy|mañana) a las 07:00\.$/,
    ),
  ).toBeVisible();
  await expect(terminaron).toHaveCount(0);
  await expect(page.locator("[data-contador-pin]")).toContainText("de 2");
  await expect(ficha).toContainText("Rotaciones anteriores");
  expect(enBase()).toBe(`${enDias(30)} A`);

  // «Deshacer» regresa todo.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(terminaron.locator(`[data-persona="${id}"]`)).toBeVisible();
  expect(enBase()).toBe(`${enDias(-5)} B`);

  // Desde la ficha, sin guardia todavía.
  await ficha.getByRole("button", { name: "Reactivar rotación" }).click();
  await hoja.getByLabel("Último día de su rotación").fill(enDias(30));
  await hoja.getByRole("button", { name: /^Asignar después la guardia de Mónica/ }).click();
  await expect(
    page.getByText(/^Mónica Prueba Pool vuelve a rotar .* Falta su guardia\.$/),
  ).toBeVisible();
  expect(enBase()).toBe(`${enDias(30)} sin guardia`);
});

test("antes de su primer día solo crea su PIN; ese día entra", async ({ page, context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const id = await idDe(s.servicioId, s.residente);
  darFoto(id);
  psql(
    `update public.residentes set rotante = true, inicio_rotacion = '${enDias(3)}', fin_rotacion = '${enDias(30)}' where personal_id = '${id}'`,
  );

  await abrirHospital(page, hospital, { persona: id, codigo: crearCodigo(id, "alta") });
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Crea tu PIN" })).toBeVisible();
  await crearPin(page, PIN_DE_PRUEBA);
  const cuandoEntra = page.getByText(
    /^Ya tienes tu PIN\. Podrás entrar desde el \d+ \w+, tu primer día\.$/,
  );
  await expect(cuandoEntra).toBeVisible();
  // Nada más se abre con esa sesión.
  await page.goto("/hoy");
  await expect(page).toHaveURL(/\/bienvenida$/);
  await expect(cuandoEntra).toBeVisible();

  psql(`update public.residentes set inicio_rotacion = '${enDias(0)}' where personal_id = '${id}'`);
  await page.goto("/hoy");
  await expect(page).toHaveURL(/\/hoy$/);
});
