import { expect, test, type Page } from "@playwright/test";
import {
  abrirHospital,
  elegirNombre,
  equipoNuevo,
  escribirPin,
  sembrarHospital,
} from "./apoyo/entrada";
import { darFoto } from "./apoyo/mi-acceso";
import {
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Registro con un enlace o un QR y bandeja de autorización (1003–1004; maqueta
// acceso-registro.html): el jefe ve su enlace → una persona se registra como residente con su
// PIN → el jefe la ve en el tablero y la autoriza con un toque → la persona entra con nombre + PIN
// en un equipo nuevo. Y «No autorizar». Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1280, height: 900 } });

const PIN = "604827";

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

/** El código del enlace que la jefatura ve en Accesos (se lee de la pantalla, no de la base). */
async function enlaceDeAccesos(page: Page): Promise<string> {
  await page.goto("/jefatura/accesos");
  const enlace = page.locator("[data-invitar] [data-enlace-invitacion]");
  await expect(enlace).toBeVisible();
  const texto = (await enlace.innerText()).replace(/\s+/g, "");
  const codigo = texto.match(/r\/([a-z0-9-]+)$/)?.[1];
  if (!codigo) throw new Error(`Enlace sin código: ${texto}`);
  await expect(page.getByRole("switch", { name: "Recibir solicitudes" })).toBeChecked();
  return codigo;
}

/** La persona abre el enlace, llena el formulario y crea su PIN (3 toques + nombre + PIN ×2). */
async function pedirAcceso(
  page: Page,
  codigo: string,
  nombre: string,
  categoria: { residente: string } | "base",
) {
  await page.goto(`/r/${codigo}`);
  await expect(page).toHaveURL(/\/registro$/);
  await expect(page.getByRole("heading", { name: "Pide tu acceso" })).toBeVisible();
  // Nunca dice el código en la barra.
  expect(page.url()).not.toContain(codigo);
  await page.getByLabel("Nombre completo").fill(nombre);
  if (categoria === "base") {
    await page.getByRole("radio", { name: /^Médico de base de/ }).click();
  } else {
    await page.getByRole("radio", { name: /^Residente/ }).click();
    await page.getByRole("button", { name: categoria.residente, exact: true }).click();
  }
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: /^Crea tu PIN,/ })).toBeVisible();
  await expect(page.getByText("PIN nuevo", { exact: true })).toBeVisible();
  await escribirPin(page, PIN);
  await expect(page.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
  await escribirPin(page, PIN);
  await expect(page.getByRole("heading", { name: "Tu solicitud está con Jefatura" })).toBeVisible();
}

function estadoDe(nombre: string): string {
  return psql(`select coalesce(max(estado), '') from privado.solicitudes_acceso
                where nombre = '${nombre.replace(/'/g, "''")}'`);
}

test("enlace → registro con PIN → aviso del tablero → autorizar → entra con nombre + PIN", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  const hospital = sembrarHospital(j.servicioId);
  const sufijo = j.jefe.split(" ").at(-1)!;
  const nombre = `Mariana Euán Pech ${sufijo}`;
  await entrarJefe(page, j);
  const codigo = await enlaceDeAccesos(page);
  // Sin nadie esperando, la bandeja no se muestra.
  await expect(page.locator("[data-bandeja-solicitudes]")).toHaveCount(0);

  // La persona, en su teléfono.
  const telefono = await equipoNuevo(browser);
  await pedirAcceso(telefono.page, codigo, nombre, { residente: "R2" });
  expect(estadoDe(nombre)).toBe("pendiente");
  // Su PIN pendiente no entra a nada: no hay persona con ese nombre todavía.
  expect(psql(`select count(*) from public.personal where nombre_completo = '${nombre}'`)).toBe(
    "0",
  );

  // El jefe: el aviso en el tablero y «Revisar» (1 toque) lleva a la bandeja.
  await page.goto("/jefatura");
  const aviso = page.locator('[data-celda-jefe="solicitudes"]');
  await expect(aviso).toContainText(`${nombre} espera tu autorización`);
  await expect(aviso).toContainText("Residente R2");
  await aviso.click();
  // Lleva a Configuración › Personas y acceso › Solicitudes (entrega 2A).
  await expect(page).toHaveURL(/\/configuracion\/personas$/);
  const bandeja = page.locator("[data-bandeja-solicitudes]");
  await expect(bandeja.getByText(nombre)).toBeVisible();
  // «Autorizar» (1 toque); 5 s para deshacer y se manda.
  await bandeja.getByRole("button", { name: `Autorizar a ${nombre}` }).click();
  await expect(page.getByText(`${nombre} autorizada`)).toBeVisible();
  await expect.poll(() => estadoDe(nombre), { timeout: 15_000 }).toBe("autorizada");
  await page.reload();
  await expect(page.getByText("Nadie espera autorización")).toBeVisible();
  // Ya está entre los residentes (y en Jefatura › Accesos, como siempre).
  await page.goto("/configuracion/personas/residentes");
  await expect(page.locator("[data-persona]").filter({ hasText: nombre })).toBeVisible();
  await page.goto("/jefatura/accesos");
  await expect(page.locator("[data-bandeja-solicitudes]")).toHaveCount(0);
  await expect(page.locator("[data-persona]").filter({ hasText: nombre })).toBeVisible();

  // Con foto: «Tu foto» se prueba en acceso-mi-acceso.spec.ts.
  const persona = psql(`select id from public.personal where nombre_completo = '${nombre}'`);
  darFoto(persona);

  // En su teléfono, al volver a abrir el enlace: «Ya tienes acceso».
  await telefono.page.goto(`/r/${codigo}`);
  await expect(
    telefono.page.getByRole("heading", { name: "Ya tienes acceso, Mariana" }),
  ).toBeVisible();
  await telefono.contexto.close();

  // En un equipo nuevo, por el flujo de siempre: dirección del hospital, su nombre y su PIN.
  const otro = await equipoNuevo(browser);
  await abrirHospital(otro.page, hospital);
  await elegirNombre(otro.page, nombre, "Mariana Euán");
  await escribirPin(otro.page, PIN);
  await expect(otro.page.getByRole("heading", { name: "Listo" })).toBeVisible();
  await otro.page.getByRole("button", { name: "Empezar" }).click();
  await expect(otro.page).toHaveURL(/\/hoy$/);
  await otro.contexto.close();
});

test("«No autorizar»: la persona lo ve al volver y su PIN se borra", async ({ page, browser }) => {
  const j = await sembrarJefatura();
  const sufijo = j.jefe.split(" ").at(-1)!;
  const nombre = `Jorge Canché Dzul ${sufijo}`;
  await entrarJefe(page, j);
  const codigo = await enlaceDeAccesos(page);

  const telefono = await equipoNuevo(browser);
  await pedirAcceso(telefono.page, codigo, nombre, "base");

  // Accesos ya estaba abierta: se vuelve a leer.
  await page.reload();
  const bandeja = page.locator("[data-bandeja-solicitudes]");
  const renglon = bandeja.locator("[data-solicitud]").filter({ hasText: nombre });
  await expect(renglon).toContainText("Médico de base de");
  await renglon.getByRole("button", { name: "No autorizar" }).click();
  await expect.poll(() => estadoDe(nombre), { timeout: 15_000 }).toBe("rechazada");
  expect(
    psql(
      `select (pin_hash is null)::text from privado.solicitudes_acceso where nombre = '${nombre}'`,
    ),
  ).toBe("true");
  expect(psql(`select count(*) from public.personal where nombre_completo = '${nombre}'`)).toBe(
    "0",
  );

  await telefono.page.goto(`/r/${codigo}`);
  await expect(
    telefono.page.getByRole("heading", { name: "Jefatura no autorizó esta solicitud" }),
  ).toBeVisible();
  await telefono.contexto.close();
});
