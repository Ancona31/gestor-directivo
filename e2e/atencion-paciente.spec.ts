import { createHmac } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { fecha, uuid } from "./apoyo/mi-servicio-bloques";
import { diaCompleto } from "../src/lib/dominio/atencion";
import { digitoVerificadorCurp } from "../src/lib/dominio/curp";
import { trazoQR } from "../src/lib/pdf/trazo-qr";

/**
 * La entrada del paciente (1439, 118): con el QR de la tele saca turno; con la dirección fija escribe y lee lo que le contestó
 * el jefe, pero no saca turno. Nadie lee lo de otro.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1280, height: 860 } });

const CURP = `XAAX900101HYNXXX0${digitoVerificadorCurp("XAAX900101HYNXXX0")}`;
const EN_EL_OTRO = "Véalo en el teléfono desde el que escribió o pregunte en jefatura.";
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

const REVISE = "Revise bien el nombre y el número";

async function entrarPaciente(
  page: Page,
  ruta: string,
  nombre: string,
  afiliacion = "0000 00 0014",
) {
  await page.goto(ruta);
  await page.getByLabel("Nombre completo").fill(nombre);
  await page.getByLabel("Número de afiliación").fill(afiliacion);
  await page.getByLabel("CURP").fill(CURP);
  // Se abre ahí mismo y se cierra, sin perder lo escrito ni estorbar para entrar.
  const aviso = page.getByText("Dar sus datos es voluntario.");
  await expect(aviso).toBeHidden();
  await page.getByText("Aviso de privacidad", { exact: true }).click();
  await expect(aviso).toBeVisible();
  await page.getByText("Aviso de privacidad", { exact: true }).click();
  await expect(aviso).toBeHidden();
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "¿Qué necesita?" })).toBeVisible();
}

/** El jefe abre la tele; `tel`, el teléfono de alguien en la sala; `fija`, la dirección del paciente, y `conQr`, la de hoy. */
async function conTele(page: Page, browser: Browser) {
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
  return {
    calle,
    tel,
    origen: url.origin,
    fija,
    conQr,
    medicos: j.medicos,
    servicioId: j.servicioId,
  };
}

/** El médico lo manda a la cola desde «Solicitar cirugía», como lo captura siempre. */
async function solicitar(browser: Browser, servicioId: string, medico: string, nombre: string) {
  const suyo = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const p = await suyo.newPage();
  await p.goto(`/e/${await crearEnlacePersona(servicioId, medico)}`);
  await expect(p).toHaveURL(/\/hoy$/);
  await p.goto("/quirofano/solicitar");
  const campo = (c: string) => p.locator(`[data-campo="${c}"]`);
  const elegir = async (grupo: string, opcion: string) => {
    const g = p.getByRole("radiogroup", { name: grupo });
    await g
      .locator("label")
      .filter({ hasText: new RegExp(`^${opcion}$`) })
      .click();
    await expect(g.getByRole("radio", { name: opcion, exact: true })).toBeChecked();
  };
  await campo("nss").fill("0000000014");
  await campo("agregado").fill("1m1990or");
  await expect(campo("edad")).not.toHaveValue("");
  await campo("nombre").fill(nombre);
  await campo("telefono").fill("9990000001");
  for (const [catalogo, texto, codigo] of [
    ["CIE-10", "fractura radio", "S52"],
    ["CIE-9", "reduccion abierta radio", "79."],
  ]) {
    await p.getByRole("combobox", { name: new RegExp(`código ${catalogo}`) }).fill(texto);
    await p.getByRole("option").filter({ hasText: codigo }).first().click();
  }
  await p.locator('[data-buscador-cie="cie9"] [data-poner-lado="derecho"]').click();
  await elegir("¿Requiere material de osteosíntesis?", "No");
  await elegir("¿Está incapacitado?", "No");
  await elegir("Prioridad", "Prioritario");
  await elegir("Ruta", "Ambulatoria");
  for (const punto of ["laboratorios", "vpo", "vpa"]) {
    const fecha = p.locator(`[data-fecha="${punto}"]`);
    await fecha.fill((await fecha.getAttribute("max"))!);
  }
  await p.locator("[data-enviar]").click();
  await expect
    .poll(() =>
      psql(`select count(*) from public.pacientes where servicio_id = '${uuid(servicioId)}'`),
    )
    .toBe("1");
  await suyo.close();
}

test("con el QR saca turno; desde su casa escribe y lee la respuesta", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const { calle, tel, origen, fija, conQr } = await conTele(page, browser);

  // En el hospital: deja su teléfono una vez y saca su turno.
  await entrarPaciente(tel, conQr, "María Girasol Nube");
  expect(new URL(tel.url()).search).toBe("");
  await tel.getByRole("button", { name: /Otro asunto/ }).click();
  await tel.getByRole("button", { name: "No, es otra cosa" }).click();
  await tel.getByLabel(/Teléfono/).pressSequentially("55 0000 00a14 77");
  await expect(tel.getByLabel(/Teléfono/)).toHaveValue("5500000014");
  await tel.getByLabel(/Correo/).fill("maria@");
  await expect(tel.getByText(/Falta lo que va después del @/)).toBeVisible();
  await tel.getByLabel(/Correo/).fill("maria@ejemplo.mx");
  await tel.getByRole("button", { name: "Seguir" }).click();
  await tel.getByLabel("Escríbalo con sus palabras").fill("Quiero saber qué estudios me faltan.");
  await tel.clock.install();
  let preguntas = 0;
  tel.on("request", (q) => void (q.url().includes("/api/atencion/") && preguntas++));
  await tel.getByRole("button", { name: "Sacar turno" }).click();
  await expect(tel.getByText("Es el siguiente")).toBeVisible();
  // Recién sacado ya trae lo suyo: no pregunta otra vez, y sin internet el número se queda.
  await calle.setOffline(true);
  await tel.clock.runFor(20_000);
  await expect(tel.getByText("Es el siguiente")).toBeVisible();
  expect(preguntas).toBe(1);
  await calle.setOffline(false);
  await expect(tel.getByText(/vuelva a cargar esta página\.$/)).toBeVisible();

  // El jefe lo ve con lo que escribió. «Su turno» no pregunta sola: lo nuevo sale al recargar.
  await page.goto("/administrativo/atencion");
  await page.getByRole("button", { name: "Siguiente paciente" }).click();
  await expect(page.getByText("Quiero saber qué estudios me faltan.")).toBeVisible();
  await expect(page.getByRole("link", { name: "55 0000 0014" })).toBeVisible();
  const antes = preguntas;
  await tel.clock.runFor(120_000);
  expect(preguntas).toBe(antes);
  await expect(tel.getByText("Es el siguiente")).toBeVisible();
  // Al recargar se queda en «Su turno», con una sola pregunta.
  await tel.reload();
  await expect(tel.getByText("María G., pase con el jefe")).toBeVisible();
  expect(preguntas).toBe(antes + 1);
  await page.getByRole("button", { name: "Ya entró" }).click();
  await page.getByRole("button", { name: "Terminó" }).click();
  // Lo nuevo sale también al volver a abrirla. Ya terminado, al recargar sigue en el inicio.
  await tel.getByRole("button", { name: "Atrás" }).click();
  await tel.getByRole("button", { name: /^Ver mi turno/ }).click();
  await expect(tel.getByText("Gracias por venir.")).toBeVisible();
  await tel.reload();
  await expect(tel.getByText("Gracias por venir.")).toBeVisible();
  await tel.getByRole("button", { name: "Terminar" }).click();
  await tel.reload();
  await expect(tel.getByRole("button", { name: /Otro asunto/ })).toBeVisible();

  // Desde su casa: escribe, sin turno.
  const casa = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const otro = await casa.newPage();
  await entrarPaciente(otro, fija, "María Girasol Nube");
  await expect(otro.getByText(EN_EL_OTRO)).toBeVisible();
  await expect(otro.locator("body")).not.toContainText("0014");
  await otro.getByRole("button", { name: /Otro asunto/ }).click();
  await otro.getByRole("button", { name: "No, es otra cosa" }).click();
  await otro.getByLabel(/Teléfono/).fill("5500000099");
  await otro.getByRole("button", { name: "Seguir" }).click();
  await expect(otro.getByText(/con el QR de la pantalla/)).toBeVisible();
  await otro.getByLabel("Escríbalo con sus palabras").fill("¿Ya está mi hoja?");
  await otro.getByRole("button", { name: "Enviar" }).click();
  await expect(otro.getByText("Listo, ya se envió")).toBeVisible();

  // El jefe le contesta con una de sus respuestas.
  await page.reload();
  await expect(page.getByText("Escribieron desde su casa")).toBeVisible();
  await page.getByRole("button", { name: /^(\d+ ?)?María Girasol Nube/ }).click();
  await expect(page.getByRole("link", { name: "55 0000 0099" })).toBeVisible();
  await expect(page.getByText("Desde otro teléfono dejaron: 55 0000 0014")).toBeVisible();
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
  await expect(vuelve.getByText("Termina en 0099")).toBeVisible();
  await expect(vuelve.getByText(EN_EL_OTRO)).toHaveCount(0);
  // Otra persona, con el mismo número, y la misma en el primer teléfono: nada de lo anterior.
  const ajeno = await casa.newPage();
  await entrarPaciente(ajeno, fija, "Iván Costa Peña");
  await expect(ajeno.locator("body")).not.toContainText("Pase a consulta");
  await expect(ajeno.locator("body")).not.toContainText("0099");
  const primero = await calle.newPage();
  await entrarPaciente(primero, fija, "Nube Girasol María");
  await expect(primero.getByText("Termina en 0014")).toBeVisible();
  await expect(primero.locator("body")).not.toContainText("Pase a consulta");

  // El jefe copia esa misma dirección, la imprime sin el sello del día y la cambia: la anterior deja de abrir.
  await page.getByText("Tele", { exact: true }).click({ force: true });
  const suya = page.locator("[data-direccion=paciente]");
  await expect(suya).toHaveText(`${origen}${fija}`);
  const hojaImpresa = page.locator("[data-hoja-del-paciente]");
  await expect(hojaImpresa).toBeHidden();
  await page.emulateMedia({ media: "print" });
  await expect(hojaImpresa.getByText("Con este código no se saca turno.")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await page.getByRole("button", { name: "Renovar enlace y QR" }).click();
  await page.getByRole("button", { name: "Renovar", exact: true }).click();
  await expect(suya).not.toContainText(fija);
  await vuelve.goto(fija);
  await expect(vuelve.getByText("Esta dirección no abre")).toBeVisible();
  await entrarPaciente(vuelve, new URL((await suya.textContent())!).pathname, "María Girasol Nube");
  await expect(vuelve.getByText(/Pase a consulta con su médico/)).toBeVisible();
  await Promise.all([calle.close(), casa.close()]);
});

test("Sin expediente aquí: el jefe quita un turno, lo deshace y la persona lee que se canceló", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const { calle, tel, conQr } = await conTele(page, browser);
  const sacar = async (p: Page, nombre: string, afiliacion: string) => {
    await entrarPaciente(p, conQr, nombre, afiliacion);
    await p.getByRole("button", { name: /Otro asunto/ }).click();
    await p.getByRole("button", { name: "No, es otra cosa" }).click();
    await p.getByLabel(/Teléfono/).fill("5500000014");
    await p.getByRole("button", { name: "Seguir" }).click();
    await p.getByLabel("Escríbalo con sus palabras").fill("Es mi primera vez aquí");
    await p.getByRole("button", { name: "Sacar turno" }).click();
    await expect(p.getByText(/^(Es el siguiente|1 persona)$/)).toBeVisible();
  };
  await sacar(tel, "María Girasol Nube", "0000 00 0014");
  const segundo = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const otro = await segundo.newPage();
  await sacar(otro, "Iván Costa Peña", "0000 00 0022");

  await page.goto("/administrativo/atencion");
  const aviso = page.getByText(/^Hay .+ sin expediente aquí$/);
  await expect(aviso).toHaveText("Hay 2 turnos de personas sin expediente aquí");
  await page.getByRole("button", { name: "Revisar" }).click();
  const hoja = page.getByRole("dialog", { name: "Turnos de hoy" });
  await expect(hoja.getByText("Sin expediente aquí")).toHaveCount(2);

  // En el mismo renglón se quita y se deshace.
  const quitar = hoja.getByRole("button", { name: "Quitar, turno 2, Iván Costa Peña" });
  const deshacer = hoja.getByRole("button", { name: "Deshacer, turno 2, Iván Costa Peña" });
  await quitar.click();
  await expect(hoja.getByText("Turno quitado")).toBeVisible();
  await otro.reload();
  await expect(otro.getByText("Su turno se canceló.")).toBeVisible();
  await expect(otro.getByText("Si quiere hablar con el jefe, pregunte en jefatura.")).toBeVisible();
  await deshacer.click();
  await expect(quitar).toBeVisible();
  await otro.reload();
  await expect(otro.getByText("Su turno se canceló.")).toHaveCount(0);

  // Y también al cerrar la hoja.
  await quitar.click();
  await expect(deshacer).toBeVisible();
  await hoja.getByRole("button", { name: "Cerrar" }).click();
  await expect(hoja).toHaveCount(0);
  await expect(aviso).toHaveText("Hay 1 turno de una persona sin expediente aquí");
  await expect(page.getByText("Turno 2 quitado.")).toBeVisible();
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(aviso).toHaveText("Hay 2 turnos de personas sin expediente aquí");
  await Promise.all([calle.close(), segundo.close()]);
});

test("Incapacidad: hace su comprobante, se abre con su código y el jefe cambia lo que lee", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const { calle, tel, conQr, medicos } = await conTele(page, browser);
  await entrarPaciente(tel, conQr, "María Girasol Nube");
  await tel.getByRole("button", { name: /^Incapacidad/ }).click();
  await tel.getByRole("button", { name: "Mi incapacidad tiene un error" }).click();
  await tel.getByLabel("Su médico tratante").selectOption({ label: medicos[0] });
  await tel.getByRole("button", { name: "Hacer mi comprobante" }).click();
  await expect(tel.getByText("Escriba qué está mal y cómo debe decir.")).toBeVisible();
  await tel.getByLabel("¿Qué está mal y cómo debe decir?").fill("Dice 3 de marzo y debe decir 5");
  await tel.getByLabel("Razón social de su empresa").fill("Empresa de Prueba");
  await tel.getByRole("button", { name: "Hacer mi comprobante" }).click();
  await expect(tel.getByRole("heading", { name: "Su comprobante está listo" })).toBeVisible();
  const hoja = tel.getByRole("article", { name: "Solicitud de corrección de incapacidad" });
  await expect(hoja).toContainText(medicos[0]);
  await expect(hoja).toContainText(/INC-\d{4}-001/);

  // El código de la hoja, en otro aparato y sin cuenta; el PDF, de una hoja carta.
  const suya = (await tel.getByRole("link", { name: "Descargar" }).getAttribute("href"))!;
  const pdf = await tel.request.get(suya);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
  const farmacia = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const otro = await farmacia.newPage();
  await otro.goto(suya.replace("/api", ""));
  await expect(otro.getByRole("article")).toContainText("Dice 3 de marzo y debe decir 5");
  await otro.goto(`/atencion/documento/${"x".repeat(43)}`);
  await expect(otro.getByText(/Este código ya no abre/)).toBeVisible();

  // Se corrige con el mismo folio, y saca turno: ahí pide su teléfono.
  await tel.getByRole("button", { name: "Corregir mis datos" }).click();
  await tel.getByLabel("Razón social de su empresa").fill("Otra Empresa de Prueba");
  await tel.getByRole("button", { name: "Guardar" }).click();
  await expect(hoja).toContainText("Otra Empresa de Prueba");
  await expect(hoja).toContainText(/INC-\d{4}-001/);
  await tel.getByRole("button", { name: "Sacar turno con el jefe" }).click();
  await tel.getByLabel(/Teléfono/).fill("5500000014");
  await tel.getByRole("button", { name: "Seguir" }).click();
  await expect(tel.getByText("Es el siguiente")).toBeVisible();

  // El jefe ve a qué viene y con quién, y cambia lo que lee el paciente.
  await page.goto("/administrativo/atencion");
  await page.getByRole("button", { name: "Incapacidad 1" }).click();
  await page.getByRole("button", { name: /^(\d+ ?)?María Girasol Nube/ }).click();
  await expect(page.getByText("Su médico", { exact: true })).toBeVisible();
  await expect(page.getByText(medicos[0])).toBeVisible();
  await page.getByText("Textos", { exact: true }).click({ force: true });
  await page.getByRole("button", { name: /Mi incapacidad tiene un error/ }).click();
  const texto = page.getByRole("dialog", { name: "Mi incapacidad tiene un error" });
  await texto.getByLabel("A dónde ir").fill("Consultorio 4, con su médico");
  await texto.getByRole("button", { name: "Guardar" }).click();
  await expect(texto).toBeHidden();
  await expect(page.getByText(/Consultorio 4, con su médico · lleva 3 cosas/)).toBeVisible();

  await tel.reload();
  await tel.getByRole("button", { name: "Atrás" }).click();
  await tel.getByRole("button", { name: "Mi comprobante: error" }).click();
  await expect(tel.getByText("Consultorio 4, con su médico")).toBeVisible();
  await Promise.all([calle.close(), farmacia.close()]);
});

test("Queja: solo con el QR de hoy, una al día; pide otro médico, solo la ve el jefe y la descarta", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const { calle, tel, fija, conQr, medicos } = await conTele(page, browser);
  // Desde su casa se le dice dónde se hace, y no se toca.
  await entrarPaciente(tel, fija, "María Girasol Nube");
  await expect(tel.getByText("Se hace en el hospital, con el QR")).toBeVisible();
  await expect(tel.getByRole("button", { name: /^Tuve un problema con mi médico/ })).toHaveCount(0);

  const sala = await calle.newPage();
  await entrarPaciente(sala, conQr, "María Girasol Nube");
  await sala.getByRole("button", { name: /^Tuve un problema con mi médico/ }).click();
  await sala.getByLabel(/Teléfono/).fill("5500000014");
  await sala.getByRole("button", { name: "Seguir" }).click();
  await sala.getByLabel("¿Con qué médico?").selectOption({ label: medicos[0] });
  await sala.getByLabel("Cuéntenos qué pasó").fill("No me explicó por qué cambió mi fecha");
  await sala.getByRole("button", { name: "Enviar" }).click();
  await expect(sala.getByRole("heading", { name: "Sentimos mucho lo que le pasó" })).toBeVisible();
  await expect(sala.getByText(/folio/i)).toHaveCount(0);

  await sala.getByRole("button", { name: /^Cambiar de médico tratante/ }).click();
  await expect(sala.getByText(`Ahora lo atiende ${medicos[0]}.`)).toBeVisible();
  await sala.getByLabel("Escríbalo con sus palabras").fill("Quiero otra opinión");
  await sala.getByRole("button", { name: "Hacer mi solicitud" }).click();
  const hoja = sala.getByRole("article", { name: "Solicitud de cambio de médico tratante" });
  await expect(hoja).toContainText("Quiero otra opinión");
  await expect(hoja).toContainText(/\d{4}-1/);
  await expect(hoja).not.toContainText("No me explicó");
  await sala.getByRole("button", { name: "Terminar" }).click();

  // En otra pestaña, el mismo día: ya no recibe otra.
  const otra = await calle.newPage();
  await entrarPaciente(otra, conQr, "María Girasol Nube");
  await otra.getByRole("button", { name: /^Tuve un problema con mi médico/ }).click();
  await otra.getByLabel("¿Con qué médico?").selectOption({ label: medicos[0] });
  await otra.getByLabel("Cuéntenos qué pasó").fill("Hoy no me recibió");
  await otra.getByRole("button", { name: "Enviar" }).click();
  await expect(otra.getByText("Hoy ya recibimos una queja suya")).toBeVisible();

  // Desde otro teléfono, tampoco: es una al día.
  const segundo = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  // Con las cookies bloqueadas se termina igual, en la misma pestaña.
  await segundo.route("**/api/atencion/paciente", async (ruta) => {
    const r = await ruta.fetch();
    await segundo.clearCookies();
    const headers = r.headers();
    delete headers["set-cookie"];
    await ruta.fulfill({ response: r, headers });
  });
  const aparte = await segundo.newPage();
  await entrarPaciente(aparte, conQr, "María Girasol Nube");
  await aparte.getByRole("button", { name: /^Tuve un problema con mi médico/ }).click();
  await aparte.getByLabel(/Teléfono/).fill("5500000099");
  await aparte.getByRole("button", { name: "Seguir" }).click();
  await aparte.getByLabel("¿Con qué médico?").selectOption({ label: medicos[0] });
  await aparte.getByLabel("Cuéntenos qué pasó").fill("Tampoco me recibió");
  await aparte.getByRole("button", { name: "Enviar" }).click();
  await expect(aparte.getByText("Hoy ya recibimos una queja suya")).toBeVisible();
  await segundo.close();

  // Sin turno no está en Pacientes. Con él, sí, y no se contesta por escrito.
  await page.goto("/administrativo/atencion");
  await expect(page.getByText("Nadie por atender")).toBeVisible();
  await sala.getByRole("button", { name: /^Tuve un problema con mi médico/ }).click();
  await sala.getByRole("button", { name: /^Hablar con el jefe/ }).click();
  await expect(sala.getByText("Es el siguiente")).toBeVisible();

  await page.goto("/administrativo/atencion");
  await page.getByRole("button", { name: "Quejas 1" }).click();
  await page.getByRole("button", { name: /^(\d+ ?)?María Girasol Nube/ }).click();
  await expect(page.getByText(`Queja con ${medicos[0]}`, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Que pase" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Contestar" })).toHaveCount(0);
  await page.getByText("Quejas", { exact: true }).click({ force: true });
  await expect(page.getByText(/^queja en \d{4}/)).toBeVisible();
  // Las primeras son de hoy: no hay meses antes ni después.
  await expect(page.getByRole("button", { name: "Mes anterior" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Mes siguiente" })).toBeDisabled();
  await page.getByRole("button", { name: /pide cambiar de médico/ }).click();
  const queja = page.getByRole("dialog", { name: /^Queja \d{4}-1$/ });
  await expect(queja.getByText("No me explicó por qué cambió mi fecha")).toBeVisible();
  await expect(queja.getByText("Quiero otra opinión")).toBeVisible();
  await expect(page.getByText("Tampoco me recibió")).toHaveCount(0);
  await queja.getByRole("button", { name: "Ver solicitud" }).click();
  const vista = page.getByRole("dialog", { name: "Solicitud de cambio de médico" });
  await expect(vista.locator("canvas, img").first()).toBeVisible({ timeout: 30_000 });
  await vista.getByRole("button", { name: "Cerrar" }).click();

  // Descartar, de un toque, y deshacer.
  await queja.getByRole("button", { name: "Descartar" }).click();
  await expect(page.getByText("Queja descartada.")).toBeVisible();
  await expect(page.getByText(/^Sin quejas en/)).toBeVisible();
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(page.getByRole("button", { name: /pide cambiar de médico/ })).toBeVisible();
  await calle.close();
});

test("Apagada: nada abre sin cuenta, el jefe sigue trabajando, y al encender todo regresa", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const { calle, tel, fija, conQr, medicos } = await conTele(page, browser);
  const tele = await calle.newPage();
  await tele.goto(new URL(tel.url()).pathname);
  await expect(tele.locator(".tele-qr path")).toBeVisible();

  // Con turno, queja y solicitud; y a medio escribir otro asunto.
  await entrarPaciente(tel, conQr, "María Girasol Nube");
  await tel.getByRole("button", { name: /^Tuve un problema con mi médico/ }).click();
  await tel.getByLabel(/Teléfono/).fill("5500000014");
  await tel.getByRole("button", { name: "Seguir" }).click();
  await tel.getByLabel("¿Con qué médico?").selectOption({ label: medicos[0] });
  await tel.getByLabel("Cuéntenos qué pasó").fill("No me explicó por qué cambió mi fecha");
  await tel.getByRole("button", { name: "Enviar" }).click();
  await tel.getByRole("button", { name: /^Cambiar de médico tratante/ }).click();
  await tel.getByLabel("Escríbalo con sus palabras").fill("Quiero otra opinión");
  await tel.getByRole("button", { name: "Hacer mi solicitud" }).click();
  const descarga = await tel.getByRole("link", { name: "Descargar" }).getAttribute("href");
  const comprobante = `/atencion/documento/${descarga!.split("/").at(-1)}`;
  await tel.getByRole("button", { name: "Terminar" }).click();
  await tel.getByRole("button", { name: /^Tuve un problema con mi médico/ }).click();
  await tel.getByRole("button", { name: /^Hablar con el jefe/ }).click();
  await expect(tel.getByText("Es el siguiente")).toBeVisible();
  await tel.getByRole("button", { name: "Atrás" }).click();
  await tel.getByRole("button", { name: /Otro asunto/ }).click();
  await tel.getByRole("button", { name: "No, es otra cosa" }).click();
  await tel.getByLabel("Escríbalo con sus palabras").fill("¿Ya está mi hoja?");

  await page.goto("/administrativo/atencion");
  const boton = page.getByRole("region", { name: "Página de pacientes" });
  await expect(boton.getByText("Página de pacientes encendida")).toBeVisible();
  await boton.getByRole("button", { name: "Apagar" }).click();
  const pregunta = page.getByRole("alertdialog", { name: "¿Apagar la página de los pacientes?" });
  await pregunta.getByRole("button", { name: "Cancelar" }).click();
  await expect(boton.getByText("Página de pacientes encendida")).toBeVisible();
  await boton.getByRole("button", { name: "Apagar" }).click();
  await pregunta.getByRole("button", { name: "Apagar" }).click();
  await expect(boton.getByText("Página de pacientes apagada")).toBeVisible();
  await expect(boton.getByText(/^La apagó .+, hoy a las \d{2}:\d{2}\.$/)).toBeVisible();

  // Lo que escribía no se pierde ni se manda.
  const NO = "Por el momento esta página no está disponible";
  await tel
    .getByRole("button", { name: /^(Enviar|Sacar turno|Agregar)/ })
    .first()
    .click();
  await expect(tel.getByText(`${NO}. Pregunte en jefatura.`)).toBeVisible();
  await expect(tel.getByLabel("Escríbalo con sus palabras")).toHaveValue("¿Ya está mi hoja?");
  // Los dos caminos, el comprobante y la tele.
  const otra = await calle.newPage();
  for (const ruta of [fija, conQr]) {
    await otra.goto(ruta);
    await expect(otra.getByRole("heading", { name: NO })).toBeVisible();
    await expect(otra.getByText("Pregunte en jefatura.")).toBeVisible();
  }
  const papel = await calle.newPage();
  await papel.goto(comprobante);
  await expect(
    papel.getByRole("heading", { name: "Por el momento no se puede consultar este comprobante" }),
  ).toBeVisible();
  await expect(papel.getByText("María Girasol Nube")).toHaveCount(0);
  expect((await papel.request.get(descarga!)).status()).toBe(404);
  await tele.reload();
  await expect(tele.getByText("María G.")).toBeVisible();
  await expect(tele.locator(".tele-qr path")).toHaveCount(0);

  // El jefe llama al que ya tenía turno, abre la solicitud, y renovar no la enciende.
  await page.getByRole("button", { name: "Siguiente paciente" }).click();
  await expect(page.getByRole("button", { name: "Ya entró" })).toBeVisible();
  await page.getByText("Quejas", { exact: true }).click({ force: true });
  await page.getByRole("button", { name: /pide cambiar de médico/ }).click();
  await page.getByRole("button", { name: "Ver solicitud" }).click();
  const vista = page.getByRole("dialog", { name: "Solicitud de cambio de médico" });
  await expect(vista.locator("canvas, img").first()).toBeVisible({ timeout: 30_000 });
  await vista.getByRole("button", { name: "Cerrar" }).click();
  await expect(vista).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByText("Tele", { exact: true }).click({ force: true });
  await expect(page.getByText("Apagada. No va a abrir hasta que la enciendas.")).toBeVisible();
  await expect(page.locator("[data-direccion=paciente]")).toHaveCount(0);
  await page.getByRole("button", { name: "Renovar enlace y QR" }).click();
  await page.getByRole("button", { name: "Renovar", exact: true }).click();
  await expect(page.getByText("Dirección nueva. Imprime otra vez su QR.")).toBeVisible();
  await expect(boton.getByText("Página de pacientes apagada")).toBeVisible();

  await boton.getByRole("button", { name: "Encender" }).click();
  await expect(boton.getByText("Página de pacientes encendida")).toBeVisible();
  await papel.reload();
  await expect(papel.getByRole("article")).toContainText("Quiero otra opinión");
  await tele.reload();
  await expect(tele.locator(".tele-qr path")).toBeVisible();
  const nueva = new URL((await page.locator("[data-direccion=paciente]").textContent())!.trim())
    .pathname;
  expect(nueva).not.toBe(fija);
  await entrarPaciente(otra, nueva, "María Girasol Nube");
  await expect(otra.getByRole("button", { name: /^Ver mi turno/ })).toBeVisible();
  await calle.close();
});

test("Mi fecha: en espera la pide, el jefe la ve en «Buscan fecha», y con fecha la lee", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const { calle, tel, fija, medicos, servicioId: servicio } = await conTele(page, browser);
  const servicioId = uuid(servicio);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`select app.quirofano_sembrar('${unidadId}', '${servicioId}')`);
  const jefePersonal = uuid(
    psql(`select id from public.personal where servicio_id = '${servicioId}' and tipo = 'jefe'
           order by creado_en limit 1`),
  );
  await solicitar(browser, servicioId, medicos[0], "Girasol Nube María");
  const cirugia = uuid(
    psql(`select c.id from public.cirugias c join public.pacientes p on p.id = c.paciente_id
           where c.servicio_id = '${servicioId}' and p.nss = '0000000014'`),
  );

  // Si no es él, lo mismo que si no hubiera nada.
  const ajeno = await calle.newPage();
  await entrarPaciente(ajeno, fija, "María Costa Nube");
  await ajeno.getByRole("button", { name: /^Mi fecha de cirugía/ }).click();
  await ajeno.getByLabel(/Teléfono/).fill("5500000077");
  await ajeno.getByRole("button", { name: "Seguir" }).click();
  await expect(ajeno.getByRole("heading", { name: REVISE })).toBeVisible();
  await ajeno.close();

  await entrarPaciente(tel, fija, "maria girasol");
  await tel.getByRole("button", { name: /^Mi fecha de cirugía/ }).click();
  await tel.getByLabel(/Teléfono/).fill("5500000014");
  await tel.getByRole("button", { name: "Seguir" }).click();
  await expect(tel.getByText("Está en espera")).toBeVisible();
  await tel.getByRole("button", { name: "Quiero mi fecha" }).click();
  await expect(tel.getByText(/Jefatura ya sabe que quiere su fecha/)).toBeVisible();
  await expect(tel.getByRole("button", { name: "Quiero mi fecha" })).toHaveCount(0);

  await page.goto("/administrativo/atencion");
  await page.getByRole("button", { name: "Buscan fecha 1" }).click();
  await page.getByRole("button", { name: /maria girasol.*la pidió 1 vez/ }).click();
  await expect(page.getByRole("link", { name: "Programar" })).toHaveAttribute(
    "href",
    `/quirofano?programar=${cirugia}&regreso=${cirugia}`,
  );

  // Ya tiene fecha: la lee con su hora, sin sala, y deja de buscarla.
  const dia = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}') + 8`));
  const aLas = (h: number) =>
    `('${dia}'::timestamp + interval '${h} hours') at time zone app.zona_horaria_unidad('${unidadId}')`;
  const sala = uuid(
    psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana, ofrece_huecos)
          values ('${unidadId}', '${servicioId}', 'Sala 1', '{matutino}', true, false) returning id`),
  );
  const programacion = uuid(
    psql(`insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id,
            fecha, inicio, fin, cirugia_id, estado, origen, colocada_en, colocada_por)
          select '${unidadId}', '${servicioId}', h.id, '${sala}', '${dia}', ${aLas(8)}, ${aLas(9)}, '${cirugia}',
                 'programada', 'mi_servicio', now(), '${jefePersonal}'
            from public.servicios_hospital h
           where h.unidad_id = '${unidadId}' and h.servicio_argus_id = '${servicioId}' and h.quitado_en is null
          returning id`),
  );
  psql(`update public.cirugias set estado = 'programada', programacion_actual_id = '${programacion}'
         where id = '${cirugia}'`);
  const casa = await calle.newPage();
  await entrarPaciente(casa, fija, "Girasol María");
  await casa.getByRole("button", { name: /^Mi fecha de cirugía/ }).click();
  await expect(casa.getByText("Fecha probable")).toBeVisible();
  await expect(casa.getByText(diaCompleto(dia))).toBeVisible();
  await expect(casa.getByText("8:00 de la mañana")).toBeVisible();
  await expect(casa.getByText(/Esté atento al teléfono que le dio a su médico/)).toBeVisible();
  await expect(casa.getByRole("button", { name: "Cambiar teléfono" })).toHaveCount(0);
  await expect(casa.locator("body")).not.toContainText("Sala 1");
  await expect(casa.locator("body")).not.toContainText("Rodilla");
  await expect
    .poll(() =>
      psql(
        `select count(*) from public.atencion_fechas_vistas where servicio_id = '${servicioId}'`,
      ),
    )
    .toBe("1");
  await page.reload();
  await expect(page.getByText("Tele", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Buscan fecha 1" })).toHaveCount(0);

  // Se suspende: la causa, solo al jefe; el paciente lee lo que el jefe le escribe. «Reprogramar» lleva a Quirófano y de
  // ahí se regresa.
  psql(`insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, programacion_id, tipo, grupo, causa, detalle, registrada_por, via)
        select '${unidadId}', '${servicioId}', '${cirugia}', '${programacion}', 'suspendida', app.causa_grupo(c), c, 'No llegó la placa', '${jefePersonal}', 'mano'
          from (select (app.causas_de('suspendida'))[1] c) x`);
  psql(
    `update public.cirugias set estado = 'suspendida', programacion_actual_id = null where id = '${cirugia}'`,
  );
  await page.reload();
  await page.getByRole("button", { name: "Suspendidos 1" }).click();
  await page.getByRole("button", { name: /Girasol Nube María.*Suspendida hoy/ }).click();
  await expect(page.getByText("No llegó la placa")).toBeVisible();
  await page.getByRole("button", { name: "Contestar" }).click();
  const hoja = page.getByRole("dialog");
  await hoja.getByRole("textbox").first().fill("Le llamamos esta semana");
  await hoja.getByRole("button", { name: "Enviar" }).click();
  await expect(hoja).toBeHidden();
  const otra = await calle.newPage();
  await entrarPaciente(otra, fija, "Girasol María");
  await expect(otra.getByText("Le llamamos esta semana")).toBeVisible();
  await expect(otra.locator("body")).not.toContainText("placa");

  // Entra otra persona cuyos datos también coinciden: la ficha lo avisa y no se le escribe a nadie hasta elegir.
  const segunda = await calle.newPage();
  await entrarPaciente(segunda, fija, "María Nube");
  await segunda.getByRole("button", { name: /^Mi fecha de cirugía/ }).click();
  await segunda.getByLabel(/Teléfono/).fill("5500000077");
  await segunda.getByRole("button", { name: "Seguir" }).click();
  await expect(segunda.getByRole("button", { name: "Seguir" })).toHaveCount(0);
  await segunda.close();
  await page.reload();
  await page.getByRole("button", { name: "Suspendidos 1" }).click();
  await page.getByRole("button", { name: /Girasol Nube María.*Suspendida hoy/ }).click();
  await expect(page.getByText(/Entró más de una persona con sus datos/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Contestar" })).toHaveCount(0);
  await page.getByRole("button", { name: /María Nube.*55 0000 0077/ }).click();
  await expect(page.getByRole("button", { name: "Contestar" })).toBeVisible();
  // De una sala de la colegiada se reprograma en su mesa; de una del servicio, en «Mi servicio».
  const reprogramar = page.getByRole("link", { name: "Reprogramar" });
  await expect(reprogramar).toHaveAttribute("href", `/quirofano/colegiada?programar=${cirugia}`);
  psql(`update public.salas set admite = 'lista' where id = '${sala}'`);
  psql(`insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
        select h.unidad_id, '${servicioId}', '${sala}', h.id from public.servicios_hospital h
         where h.unidad_id = '${unidadId}' and h.servicio_argus_id = '${servicioId}' and h.quitado_en is null`);
  await page.reload();
  await page.getByRole("button", { name: "Suspendidos 1" }).click();
  await page.getByRole("button", { name: /Girasol Nube María.*Suspendida hoy/ }).click();
  await reprogramar.click();
  await expect(page).toHaveURL(/\/quirofano/);
  await page.getByRole("link", { name: "Regresar a Atención a pacientes" }).click();
  await expect(page).toHaveURL(/\/administrativo\/atencion$/);
  await calle.close();
});

test("Mi paciente está en piso: cómo va, sin cama ni diagnóstico, y su turno con el jefe", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const { calle, tel, fija, conQr, medicos, servicioId: servicio } = await conTele(page, browser);
  const servicioId = uuid(servicio);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  psql(`select app.quirofano_sembrar('${unidadId}', '${servicioId}')`);
  await solicitar(browser, servicioId, medicos[0], "Girasol Nube María");
  const cirugia = uuid(psql(`select id from public.cirugias where servicio_id = '${servicioId}'`));

  // Nadie espera: al jefe le salen los que ya se pueden programar.
  await page.goto("/administrativo/atencion");
  const listo = page.getByRole("listitem").filter({ hasText: "Girasol Nube María" });
  await expect(listo).toContainText("Consulta externa. No le falta nada.");
  await expect(listo.getByRole("link")).toHaveAttribute(
    "href",
    `/quirofano?programar=${cirugia}&regreso=${cirugia}`,
  );

  await entrarPaciente(tel, conQr, "María Girasol Nube");
  await tel.getByRole("button", { name: /^Mi paciente está en piso/ }).click();
  await tel.getByLabel(/Teléfono/).fill("5500000014");
  await tel.getByRole("button", { name: "Seguir" }).click();
  // Todavía no se interna: lo mismo que en su fecha.
  await expect(tel.getByText("Todavía no tiene fecha")).toBeVisible();
  await expect(tel.getByRole("heading", { name: REVISE })).toHaveCount(0);

  psql(`insert into public.estancias (unidad_id, servicio_id, paciente_id, clave_idempotencia, via_ingreso, edad_al_ingreso, cama,
                                      diagnostico_cie10, diagnostico_texto, requiere_protocolo)
        select c.unidad_id, c.servicio_id, c.paciente_id, gen_random_uuid(), 'urgencias', 36, '412',
               'M17.1', 'Gonartrosis derecha', true
          from public.cirugias c where c.id = '${cirugia}'`);
  // La ingresaron después de entrar: al volver a buscar ya sale, sin recargar.
  await tel.getByRole("button", { name: "Atrás" }).click();
  await tel.getByRole("button", { name: /^Mi paciente está en piso/ }).click();
  await expect(tel.getByRole("heading", { name: /^Así va María/ })).toBeVisible();

  // Recargar trae lo último, sin pedirle otra vez sus datos ni contar como otra entrada.
  const entradas = () =>
    psql(`select count(*) from public.atencion_personas where servicio_id = '${servicioId}'`);
  const antes = entradas();
  await tel.reload();
  await tel.getByRole("button", { name: /^Mi paciente está en piso/ }).click();
  await expect(tel.getByRole("heading", { name: /^Así va María/ })).toBeVisible();
  expect(entradas()).toBe(antes);

  // Un dígito mal: se corrige ahí mismo y sale, sin volver a pedirle su CURP ni su teléfono.
  const mal = await calle.newPage();
  await entrarPaciente(mal, conQr, "María Girasol Nube", "0000 00 0024");
  await mal.getByRole("button", { name: /^Mi paciente está en piso/ }).click();
  await mal.getByLabel(/Teléfono/).fill("5500000024");
  await mal.getByRole("button", { name: "Seguir" }).click();
  await expect(mal.getByRole("heading", { name: REVISE })).toBeVisible();
  await expect(mal.getByLabel("Número de afiliación")).toHaveValue("0000 00 0024");
  await expect(mal.getByLabel("CURP")).toHaveCount(0);
  await mal.getByRole("button", { name: "Buscar otra vez" }).click();
  await expect(mal.getByText(/^Tampoco hay nada que mostrar/)).toBeVisible();
  await mal.getByLabel("Número de afiliación").fill("0000 00 0014");
  await mal.getByRole("button", { name: "Buscar otra vez" }).click();
  await expect(mal.getByRole("heading", { name: /^Así va María/ })).toBeVisible();
  // Sin internet no dice que sus datos están mal ni enseña lo de antes: vuelve a intentar.
  await mal.getByRole("button", { name: "Atrás" }).click();
  await mal.route("**/api/atencion/paciente", (r) => r.abort());
  await mal.getByRole("button", { name: /^Mi paciente está en piso/ }).click();
  await expect(mal.getByRole("heading", { name: "No se pudo abrir" })).toBeVisible();
  await mal.unroute("**/api/atencion/paciente");
  await mal.getByRole("button", { name: "Volver a intentar" }).click();
  await expect(mal.getByRole("heading", { name: /^Así va María/ })).toBeVisible();
  await mal.close();

  const casa = await calle.newPage();
  await entrarPaciente(casa, fija, "María Girasol Nube");
  await casa.getByRole("button", { name: /^Mi paciente está en piso/ }).click();
  await expect(casa.getByRole("heading", { name: /^Así va María/ })).toBeVisible();
  await expect(casa.getByText(/^Actualizado hoy, /)).toBeVisible();
  await expect(casa.getByText("Radiografías")).toBeVisible();
  await expect(casa.getByText("Pregunte cómo sigue en el módulo de informes.")).toBeVisible();
  await expect(casa.locator("body")).not.toContainText("412");
  await expect(casa.locator("body")).not.toContainText("Gonartrosis");
  await expect(casa.getByRole("button", { name: "Sacar turno con el jefe" })).toHaveCount(0);

  const sala = await calle.newPage();
  await entrarPaciente(sala, conQr, "María Girasol Nube");
  await sala.getByRole("button", { name: /^Mi paciente está en piso/ }).click();
  await sala.getByRole("button", { name: "Sacar turno con el jefe" }).click();
  await expect(sala.getByText("Es el siguiente")).toBeVisible();
  await page.goto("/administrativo/atencion");
  await expect(page.getByRole("button", { name: "En piso 1" })).toBeVisible();

  // Con todo lo suyo y una interconsulta abierta: dice de qué servicio, nunca lo escrito.
  const estancia = uuid(
    psql(`select id from public.estancias where servicio_id = '${servicioId}' and cama = '412'`),
  );
  const suyo = "unidad_id, servicio_id, estancia_id";
  const deEsta = `from public.estancias e where e.id = '${estancia}'`;
  psql(`insert into public.laboratorios (${suyo}, tomado_en, contexto, hb, tp_seg, plaquetas, glucosa, tsh)
          select unidad_id, servicio_id, id, now(), 'prequirurgico', 14, 12, 250000, 90, 2 ${deEsta};
        insert into public.valoraciones (${suyo}, tipo, resultado, fecha)
          select unidad_id, servicio_id, id, t::public.tipo_valoracion, 'apto', current_date
            from unnest(array['vpo', 'vpa']) t, public.estancias e where e.id = '${estancia}';
        update public.pendientes set estado = 'resuelto', cierre_decision = 'hecho', cerrado_en = now()
         where estancia_id = '${estancia}' and estado = 'abierto' and tipo <> 'programar_cirugia';
        insert into public.pendientes (${suyo}, tipo, origen, estado, cierre_decision, cerrado_en)
          select unidad_id, servicio_id, id, t::public.tipo_pendiente, 'manual', 'resuelto', 'hecho', now()
            from unnest(array['ecg', 'rx_torax', 'rx_lesion']) t, public.estancias e where e.id = '${estancia}';
        insert into public.cat_servicios_interconsulta (unidad_id, servicio_id, nombre)
          values ('${unidadId}', '${servicioId}', 'Cardiología') on conflict do nothing;
        insert into public.pendientes (${suyo}, tipo, origen, descripcion, datos)
          select unidad_id, servicio_id, id, 'interconsulta', 'manual', 'Soplo por estudiar', '{"servicio": "Cardiología"}' ${deEsta};
        select app.recalcular_estado('${estancia}')`);
  const verla = async (cual: RegExp) => {
    await casa.reload();
    await casa.getByRole("button", { name: cual }).click();
  };
  await verla(/^Mi paciente está en piso/);
  await expect(casa.getByText("Valoración por Cardiología")).toBeVisible();
  await expect(casa.getByText(/^Listo, en espera/)).toHaveCount(0);
  await expect(casa.locator("body")).not.toContainText("Soplo");
  await verla(/^Mi fecha de cirugía/);
  await expect(casa.getByText("Valoración por Cardiología")).toBeVisible();

  // La contestan: ya solo espera fecha.
  psql(`update public.pendientes set estado = 'resuelto', cierre_decision = 'hecho', cerrado_en = now()
         where estancia_id = '${estancia}' and tipo = 'interconsulta';
        select app.recalcular_estado('${estancia}')`);
  await verla(/^Mi paciente está en piso/);
  await expect(casa.getByText("Listo, en espera de que le asignen fecha")).toBeVisible();
  await expect(casa.getByText("Valoración por Cardiología")).toHaveCount(0);

  // Apartada en la mesa: está en programación, sin el día. Confirmada: ya está programada, y la valoración que falte.
  const dia = fecha(psql(`select app.hoy_de_la_unidad('${unidadId}') + 8`));
  const aLas = (h: number) =>
    `('${dia}'::timestamp + interval '${h} hours') at time zone app.zona_horaria_unidad('${unidadId}')`;
  const programacion = uuid(
    psql(`with s as (insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana, ofrece_huecos)
                     values ('${unidadId}', '${servicioId}', 'Sala 1', '{matutino}', true, false) returning id)
          insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, inicio, fin,
                                                       cirugia_id, estado)
          select '${unidadId}', '${servicioId}', h.id, s.id, '${dia}', ${aLas(8)}, ${aLas(9)}, '${cirugia}', 'propuesta'
            from s, public.servicios_hospital h
           where h.unidad_id = '${unidadId}' and h.servicio_argus_id = '${servicioId}' and h.quitado_en is null
          returning id`),
  );
  psql(`update public.cirugias set estado = 'programada', programacion_actual_id = '${programacion}'
         where id = '${cirugia}';
        insert into public.pendientes (${suyo}, tipo, origen, descripcion, datos)
          select unidad_id, servicio_id, id, 'interconsulta', 'manual', 'Tos por estudiar', '{"servicio": "Neumología"}' ${deEsta}`);
  await verla(/^Mi paciente está en piso/);
  await expect(casa.getByText("Su cirugía está en programación.")).toBeVisible();
  await expect(casa.getByText("Falta confirmar la fecha.")).toBeVisible();
  await expect(casa.getByText(diaCompleto(dia))).toHaveCount(0);
  // «Mi fecha» dice lo mismo.
  await verla(/^Mi fecha de cirugía/);
  await expect(casa.getByText("Su cirugía está en programación.")).toBeVisible();
  await expect(casa.getByText(diaCompleto(dia))).toHaveCount(0);
  psql(
    `update public.programaciones_quirofano set estado = 'programada' where id = '${programacion}'`,
  );
  await verla(/^Mi paciente está en piso/);
  await expect(casa.getByText("Su cirugía ya está programada")).toBeVisible();
  await expect(casa.getByText(diaCompleto(dia))).toBeVisible();
  await expect(casa.getByText("8:00 de la mañana")).toBeVisible();
  await expect(casa.getByText("Valoración por Neumología")).toBeVisible();
  await expect(casa.locator("body")).not.toContainText("Sala 1");
  await verla(/^Mi fecha de cirugía/);
  await expect(casa.getByText(diaCompleto(dia))).toBeVisible();
  await expect(casa.getByText("Valoración por Neumología")).toBeVisible();
  // En piso no se le llama: no se le habla del teléfono.
  await expect(casa.getByText(/Esté atento al teléfono/)).toHaveCount(0);

  // Grave: solo que está delicado, en las dos. Al quitárselo, regresa lo de siempre.
  const grave = (si: boolean) =>
    psql(`update public.estancias set grave = ${si}, grave_motivo = ${si ? "'Reservado'" : "null"}
           where id = '${estancia}'`);
  grave(true);
  for (const cual of [/^Mi fecha de cirugía/, /^Mi paciente está en piso/]) {
    await verla(cual);
    await expect(casa.getByRole("heading", { name: "El paciente está delicado." })).toBeVisible();
    await expect(casa.getByText("Pase con su médico tratante a recibir informes.")).toBeVisible();
    await expect(casa.getByText(/programad|Neumología|Ya está|Reservado/)).toHaveCount(0);
  }
  grave(false);
  await verla(/^Mi paciente está en piso/);
  await expect(casa.getByText("Su cirugía ya está programada")).toBeVisible();

  // Se fue de alta: que ya no está y el día, en las dos.
  psql(`begin; set local session_replication_role = replica;
        update public.estancias set egreso_en = now(), egreso_tipo = 'alta' where id = '${estancia}';
        update public.cirugias set estado = 'realizada', programacion_actual_id = null where id = '${cirugia}'; commit;`);
  for (const cual of [/^Mi fecha de cirugía/, /^Mi paciente está en piso/]) {
    await verla(cual);
    await expect(
      casa.getByRole("heading", { name: "El paciente ya no está en piso." }),
    ).toBeVisible();
    await expect(casa.getByText(/^Fecha de egreso: /)).toBeVisible();
    await expect(casa.getByText(/programad/)).toHaveCount(0);
  }
  // Pasado ese tiempo se encontró, y no tiene nada pendiente.
  psql(`begin; set local session_replication_role = replica;
        update public.estancias set ingreso_en = now() - interval '50 days', egreso_en = now() - interval '40 days' where id = '${estancia}'; commit;`);
  await verla(/^Mi paciente está en piso/);
  await expect(
    casa.getByRole("heading", { name: /^En este momento no tiene una cirugía pendiente con / }),
  ).toBeVisible();
  await calle.close();
});
