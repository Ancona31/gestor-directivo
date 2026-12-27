import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { digitoVerificadorCurp } from "../src/lib/dominio/curp";
import { trazoQR } from "../src/lib/pdf/trazo-qr";

/**
 * La entrada del paciente (1621, 118): con el QR de la tele saca turno; con la dirección fija escribe y lee lo que le contestó
 * el jefe, pero no saca turno. Nadie lee lo de otro.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1280, height: 860 } });

const CURP = `XAAX900101HYNXXX0${digitoVerificadorCurp("XAAX900101HYNXXX0")}`;
const firma = (texto: string) =>
  createHmac("sha256", Buffer.from(process.env.ACCESO_PIMIENTA!, "base64"))
    .update(texto)
    .digest("base64url");

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

async function entrarPaciente(page: Page, ruta: string, nombre: string) {
  await page.goto(ruta);
  await page.getByLabel("Nombre completo").fill(nombre);
  await page.getByLabel("Número de afiliación").fill("0000 00 0014");
  await page.getByLabel("CURP").fill(CURP);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "¿Qué necesita?" })).toBeVisible();
}

test("con el QR saca turno; desde su casa escribe y lee la respuesta", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  const j = await sembrarJefatura();
  psql(`update public.configuracion_servicio
           set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":20}'
         where servicio_id = '${j.servicioId}'`);
  await entrarJefe(page, j);
  await page.goto("/administrativo/atencion");
  // La página llega por partes: hasta que se ve, el toque se pierde.
  await expect(page.getByText("Tele", { exact: true })).toBeVisible();
  await page.getByText("Tele", { exact: true }).click({ force: true });
  await page.getByRole("button", { name: "Crear la dirección" }).first().click();
  const direccion = page.locator("[data-direccion=tele]");
  await expect(direccion).toContainText("/tele/");
  const url = new URL((await direccion.textContent())!.trim());

  // La tele enseña el QR de hoy: la dirección fija del paciente con el sello del día.
  const calle = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const tel = await calle.newPage();
  await tel.goto(url.pathname);
  await expect(tel.getByText("Saque su turno aquí")).toBeVisible();
  const [canal, hoy] =
    psql(`select e.id || '|' || (app.turnos_del_servicio(e.servicio_id) ->> 'hoy')
    from privado.atencion_enlaces e where e.servicio_id = '${j.servicioId}'`)
      .trim()
      .split("|");
  const fija = `/atencion/${firma(`argus:atencion:${canal}`)}`;
  const conQr = `${fija}?t=${firma(`argus:atencion-dia:${canal}:${hoy}`).slice(0, 22)}`;
  const trazo = await tel.locator(".tele-qr path").getAttribute("d");
  expect(trazo).toBe(trazoQR(`${url.origin}${conQr}`, "L").d);

  // En el hospital: deja su teléfono una vez y saca su turno.
  await entrarPaciente(tel, conQr, "María Girasol Nube");
  expect(new URL(tel.url()).search).toBe("");
  await tel.getByRole("button", { name: /Otro asunto/ }).click();
  await tel.getByLabel(/Teléfono/).pressSequentially("55 0000 00a14 77");
  await expect(tel.getByLabel(/Teléfono/)).toHaveValue("5500000014");
  await tel.getByLabel(/Correo/).fill("maria@");
  await expect(tel.getByText(/Falta lo que va después del @/)).toBeVisible();
  await tel.getByLabel(/Correo/).fill("maria@ejemplo.mx");
  await tel.getByRole("button", { name: "Seguir" }).click();
  await tel.getByLabel("Escríbalo con sus palabras").fill("Quiero saber qué estudios me faltan.");
  await tel.getByRole("button", { name: "Sacar turno" }).click();
  await expect(tel.getByText("Es el siguiente")).toBeVisible();

  // El jefe lo ve con lo que escribió, y al llamarlo el teléfono lo dice.
  await page.goto("/administrativo/atencion");
  await page.getByRole("button", { name: "Siguiente paciente" }).click();
  await expect(page.getByText("Quiero saber qué estudios me faltan.")).toBeVisible();
  await expect(page.getByRole("link", { name: "55 0000 0014" })).toBeVisible();
  await expect(tel.getByText("María G., pase con el jefe")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Terminar" }).click();
  await expect(tel.getByText("Gracias por venir.")).toBeVisible({ timeout: 20_000 });

  // Desde su casa: escribe, sin turno.
  const casa = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const otro = await casa.newPage();
  await entrarPaciente(otro, fija, "María Girasol Nube");
  await expect(otro.getByText("Termina en 0014")).toBeVisible();
  await expect(otro.locator("body")).not.toContainText("5500000014");
  await otro.getByRole("button", { name: /Otro asunto/ }).click();
  await expect(otro.getByText(/con el QR de la pantalla/)).toBeVisible();
  await otro.getByLabel("Escríbalo con sus palabras").fill("¿Ya está mi hoja?");
  await otro.getByRole("button", { name: "Enviar" }).click();
  await expect(otro.getByText("Listo, ya se envió")).toBeVisible();

  // El jefe le contesta con una de sus respuestas.
  await page.reload();
  await expect(page.getByText("Escribieron desde su casa")).toBeVisible();
  await page.getByRole("button", { name: /María Girasol Nube/ }).click();
  await page.getByRole("button", { name: "Contestar" }).click();
  const hoja = page.getByRole("dialog", { name: "Contestar a María G." });
  await hoja.getByRole("button", { name: /Pase a consulta con su médico/ }).click();
  await hoja.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByText("Respuesta enviada a María G.")).toBeVisible();
  await expect(page.getByText("Escribieron desde su casa")).toHaveCount(0);

  await otro.close();
  const vuelve = await casa.newPage();
  await entrarPaciente(vuelve, fija, "María Girasol Nube");
  await expect(vuelve.getByText(/Pase a consulta con su médico/)).toBeVisible();
  // Otra persona, con el mismo número: nada de lo anterior.
  const ajeno = await casa.newPage();
  await entrarPaciente(ajeno, fija, "Iván Costa Peña");
  await expect(ajeno.locator("body")).not.toContainText("Pase a consulta");
  await expect(ajeno.locator("body")).not.toContainText("0014");

  // El jefe copia esa misma dirección, la imprime sin el sello del día y la cambia: la anterior deja de abrir.
  await page.getByText("Tele", { exact: true }).click({ force: true });
  const suya = page.locator("[data-direccion=paciente]");
  await expect(suya).toHaveText(`${url.origin}${fija}`);
  const hojaImpresa = page.locator("[data-hoja-del-paciente]");
  await expect(hojaImpresa).toBeHidden();
  await page.emulateMedia({ media: "print" });
  await expect(hojaImpresa.getByText("Con este código no se saca turno.")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await page.getByRole("button", { name: "Cambiar dirección" }).last().click();
  await page.getByRole("button", { name: "Cambiar", exact: true }).click();
  await expect(suya).not.toContainText(fija);
  await vuelve.goto(fija);
  await expect(vuelve.getByText("Esta dirección no abre")).toBeVisible();
  await entrarPaciente(vuelve, new URL((await suya.textContent())!).pathname, "María Girasol Nube");
  await expect(vuelve.getByText(/Pase a consulta con su médico/)).toBeVisible();
  await Promise.all([calle.close(), casa.close()]);
});
