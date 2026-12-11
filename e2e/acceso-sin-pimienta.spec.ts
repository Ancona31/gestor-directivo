import { expect, test } from "@playwright/test";
import {
  abrirHospital,
  crearCodigo,
  elegirNombre,
  escribirCodigo,
  escribirPin,
  sembrarHospital,
} from "./apoyo/entrada";
import {
  darPin,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

// Un despliegue donde se olvidó ACCESO_PIMIENTA (auditoría de arranque, G2 y «salud»; Ángel:
// «¿Qué tal si alguien no lo pone?»). Corre contra la tercera copia de la app de
// playwright.config.ts, sin la clave: /api/salud falla y dice qué falta, la jefatura ve el aviso
// rojo con lo que falta y qué hacer, y la persona ve un mensaje claro (nunca «Vuelve a
// intentarlo»). Ningún intento cuenta como fallo de nadie. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);

const PUERTO = Number(process.env.E2E_PUERTO ?? 3100);
const SIN_PIMIENTA = `http://127.0.0.1:${Number(process.env.E2E_PUERTO_SIN_PIMIENTA ?? PUERTO + 2)}`;
test.use({ baseURL: SIN_PIMIENTA, viewport: { width: 390, height: 844 } });

const PIN_NO_DISPONIBLE =
  "La entrada con PIN no está disponible por un problema del servidor. Avisa a tu jefatura.";

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

test("/api/salud falla y dice que falta la clave de los PIN (sin el secreto)", async ({
  request,
}) => {
  const r = await request.get("/api/salud");
  expect(r.status()).toBe(503);
  const cuerpo = await r.json();
  expect(cuerpo).toMatchObject({ estado: "fallo", supabase: "ok", acceso: "fallo" });
  expect(cuerpo.acceso_faltan).toContain("pimienta_falta");
  expect(JSON.stringify(cuerpo)).not.toContain(process.env.ACCESO_PIMIENTA ?? "sin-pimienta");
});

test("la jefatura ve qué falta; la persona, un mensaje claro; y nadie suma fallos", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  const hospital = sembrarHospital(j.servicioId);
  const residente = await idDe(j.servicioId, j.residente);
  darPin(residente, PIN_DE_PRUEBA);
  const codigo = crearCodigo(await idDe(j.servicioId, j.medicos[0]), "alta");

  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  await page.goto("/jefatura/accesos");
  await expect(page.getByRole("heading", { level: 1, name: "Accesos" })).toBeVisible();
  const faltas = page.locator("[data-faltas-del-acceso]");
  await expect(faltas).toBeVisible();
  await expect(faltas.locator('[data-falta="pimienta_falta"]')).toHaveText(
    "Falta la clave de los PIN en el servidor (ACCESO_PIMIENTA). Nadie puede crear ni usar su PIN hasta que se ponga en Vercel.",
  );
  // Crear un código tampoco se puede: lo dice tal cual.
  await page.getByRole("button", { name: `Acciones para ${j.medicos[1]}` }).click();
  await page.getByRole("menuitem", { name: "Mandar otro código de alta" }).click();
  const ficha = page.getByRole("dialog", { name: j.medicos[1] });
  await ficha.getByRole("button", { name: "Crear código" }).click();
  await expect(
    ficha.getByText(
      "No se pudo crear el código: la clave de los PIN del servidor (ACCESO_PIMIENTA) falta o está mal escrita. Revísala en Vercel.",
    ),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  // La persona, en un equipo nuevo: nombre + PIN.
  const otro = await browser.newContext({
    baseURL: SIN_PIMIENTA,
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const tel = await otro.newPage();
  await abrirHospital(tel, hospital);
  await elegirNombre(tel, j.residente, j.residente.split(" ")[1]);
  for (let i = 0; i < 6; i++) {
    await escribirPin(tel, PIN_DE_PRUEBA);
    await expect(tel.getByRole("alert").filter({ hasText: PIN_NO_DISPONIBLE })).toBeVisible();
    await escribirPin(tel, "");
  }
  await expect(tel.getByText("Vuelve a intentarlo")).toHaveCount(0);
  // Con su código: lo mismo.
  await tel.goto(`/h/${hospital}`);
  await tel.getByRole("button", { name: "Tengo un código" }).click();
  await escribirCodigo(tel, j.medicos[0], codigo, j.medicos[0].split(" ")[1]);
  await expect(tel.getByText(PIN_NO_DISPONIBLE)).toBeVisible();
  await otro.close();

  // Nada contó: ni fallos, ni pausas, ni PIN apagado, ni códigos tocados.
  expect(
    psql(
      `select coalesce(sum(fallos_desde_ok), 0) from privado.pin_fallos where personal_id = '${residente}'`,
    ),
  ).toBe("0");
  expect(
    psql(`select count(*) from public.eventos_acceso
           where servicio_id = '${j.servicioId}' and tipo in ('pin_fallido', 'codigo_fallido', 'pin_apagado')`),
  ).toBe("0");
  expect(
    psql(
      `select count(*) from privado.pines where personal_id = '${residente}' and apagado_en is null`,
    ),
  ).toBe("1");
});
