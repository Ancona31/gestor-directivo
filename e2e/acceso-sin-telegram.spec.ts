import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  esperarResultado,
  llenarPersonas,
  simularMenuDeCompartir,
  textosCompartidos,
} from "./apoyo/agregar-personas";
import { escribirCodigo, escribirPin, sembrarHospital } from "./apoyo/entrada";
import {
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

// Invitar SIN Telegram, como se estrena la app (Ángel, 10 dic: «Telegram… tiene que quedar en
// espera todavía… debemos de poder invitar usuarios sin todavía usar esta vía»). Esta prueba corre
// contra la segunda copia de la app de playwright.config.ts, que no tiene clave de Telegram ni
// simulador: nada se envía y los códigos se comparten a mano o se imprimen. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);

const PUERTO = Number(process.env.E2E_PUERTO ?? 3100);
const SIN_TELEGRAM = `http://127.0.0.1:${Number(process.env.E2E_PUERTO_SIN_TELEGRAM ?? PUERTO + 1)}`;
test.use({ baseURL: SIN_TELEGRAM, viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

function envios(personaId: string): string {
  return psql(`select coalesce(string_agg(canal || ':' || estado, ',' order by creado_en), '')
                 from public.envios_codigo where personal_id = '${personaId}'`);
}

test("sin Telegram: agregar, compartir el código a mano, imprimir la hoja y entrar con nombre, código y PIN", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  const hospital = sembrarHospital(j.servicioId);
  const s = randomBytes(2).toString("hex");
  const ana = `Dra. Ana Sin Telegram ${s}`;
  const beto = `Dr. Beto Sin Numero ${s}`;

  await simularMenuDeCompartir(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  await page.goto("/jefatura/accesos");
  await page.locator("[data-agregar-personas]:visible").click();
  const alta = page.getByRole("dialog", { name: "Agregar personas" });
  await alta.getByRole("button", { name: "Médico de base" }).click();
  // Con teléfono y sin teléfono: las dos se agregan igual.
  await llenarPersonas(alta, [{ nombre: ana, telefono: "9995550101" }, { nombre: beto }]);
  await alta.getByRole("button", { name: "Vista previa (2)" }).click();
  const previa = page.getByRole("dialog", { name: "Revisa antes de enviar" });
  // El botón no promete un envío.
  await expect(previa.getByRole("button", { name: "Agregar y enviar códigos" })).toHaveCount(0);
  await previa.getByRole("button", { name: "Agregar", exact: true }).click();

  const resultado = await esperarResultado(page, "2 personas agregadas");
  const faltan = resultado.getByRole("region", { name: "Faltan por entregar" });
  await expect(faltan.locator("li", { hasText: ana })).toBeVisible();
  await expect(faltan.locator("li", { hasText: beto })).toBeVisible();
  await expect(resultado.getByRole("region", { name: "Entregados" })).toHaveCount(0);
  await expect(resultado.getByRole("button", { name: /por Telegram/ })).toHaveCount(0);
  await expect(resultado.getByRole("button", { name: "Imprimir hoja (2)" })).toBeVisible();

  // Compartir a mano: el mensaje completo, con la dirección y el código de 4.
  await resultado.getByRole("button", { name: `Compartir el código de ${ana}` }).click();
  const [mensaje] = await textosCompartidos(page);
  expect(mensaje).toContain(`/h/${hospital}`);
  expect(mensaje).toContain("Toca «Tengo un código» y escribe tu nombre");
  const codigo = /Tu código: (\d{4})\n/.exec(mensaje)?.[1];
  expect(codigo).toBeTruthy();
  await resultado.getByRole("button", { name: "Sí, ya lo envié" }).click();
  await expect(
    resultado.getByRole("region", { name: "Entregados" }).locator("li", { hasText: ana }),
  ).toContainText(/Lo compartiste tú/);
  await expect(resultado.getByRole("button", { name: "Imprimir hoja (1)" })).toBeVisible();

  // La bitácora: nada por Telegram.
  const idAna = await idDe(j.servicioId, ana);
  const idBeto = await idDe(j.servicioId, beto);
  expect(envios(idAna)).toBe("compartido:compartido");
  expect(envios(idBeto)).not.toContain("telegram");

  // La lista: quién falta por recibir su código.
  await resultado.getByRole("button", { name: "Listo" }).first().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const renglonBeto = page.locator("li:visible", { hasText: beto });
  await expect(renglonBeto.getByText("Falta entregar su código").first()).toBeVisible();
  await expect(
    page
      .locator("li:visible", { hasText: ana })
      .getByText(/Lo compartiste tú/)
      .first(),
  ).toBeVisible();

  // La persona, en su teléfono: dirección del hospital, nombre, código de 4 y su PIN de 6.
  const telefono = await browser.newContext({
    baseURL: SIN_TELEGRAM,
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const tel = await telefono.newPage();
  await tel.goto(`/h/${hospital}`);
  await expect(tel).toHaveURL(/\/entrada$/);
  await tel.getByRole("button", { name: "Tengo un código" }).click();
  await escribirCodigo(tel, ana, codigo!);
  await expect(tel.getByRole("heading", { name: `Hola, ${ana}` })).toBeVisible();
  await tel.getByRole("button", { name: "Continuar" }).click();
  await expect(tel).toHaveURL(/\/bienvenida$/);
  await escribirPin(tel, "482615");
  await expect(tel.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
  await escribirPin(tel, "482615");
  // La foto es opcional.
  await expect(tel.getByRole("heading", { name: "Tu foto" })).toBeVisible();
  await tel.getByRole("button", { name: "Ahora no" }).click();
  await tel.getByRole("button", { name: "Empezar" }).click();
  await expect(tel).not.toHaveURL(/\/(entrada|bienvenida)$/, { timeout: 15_000 });
  await tel.waitForLoadState("networkidle");
  // Ya tiene su PIN: en la lista de la jefatura deja de faltar.
  expect(
    psql(`select count(*) from privado.pines where personal_id = '${idAna}' and hash is not null`),
  ).toBe("1");
  await telefono.close();
});
