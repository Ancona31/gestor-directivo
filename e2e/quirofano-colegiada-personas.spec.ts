import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { fotoDeHoja, pasoRecorte, usarRecorte } from "./apoyo/recorte";
import {
  cancelarRecorte,
  cambiarDeModo,
  descargarArchivo,
  elegirCon,
  esLaHojaRecortada,
  recorteSinColisiones,
  tresBotonesEnOrden,
} from "./apoyo/recorte-quirofano";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  darPin,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * E4C · Personas, acta y enlace público de la colegiada, contra el Supabase local con datos
 * ficticios. Maqueta: quirofano-colegiada.html (`cfgPersonas`, `cfgPub`, `vActa`, `vPub`).
 * Cada prueba siembra su propio hospital (unidad nueva) y lo estrena; el jefe titular del servicio
 * anfitrión es moderador de fábrica. Sin depender de la hora: la junta se pone en un día distinto
 * de hoy y el ciclo se abre, inicia y cierra a mano.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);

const CAPTURAS = process.env.E4C_CAPTURAS;
/** Capturas del recorte del acta (390 y 1280), solo con QR1_CAPTURAS=<carpeta>; nunca en el repo. */
const CAPTURAS_RECORTE = process.env.QR1_CAPTURAS;
/** Un PDF mínimo (su contenido no importa: Storage lo guarda tal cual). */
const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);
/**
 * Un PDF sintético de ~2 MB (relleno en un comentario): más que el límite de 1 MB de una acción de
 * servidor, para comprobar que la subida del acta va directo a Storage.
 */
const PDF_2MB = Buffer.concat([
  Buffer.from("%PDF-1.4\n%"),
  Buffer.alloc(2 * 1024 * 1024, "x"),
  Buffer.from(
    "\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
  ),
]);
/** El archivo de la foto del acta de la unidad («» si no tiene). */
const fotoDelActa = (u: string) =>
  psql(
    `select coalesce(foto_archivo_id::text, '') from public.colegiada_actas where unidad_id = '${u}'`,
  );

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

async function estrenar(page: Page, j: Jefatura): Promise<string> {
  await page.goto("/quirofano/configuracion");
  await expect(page).toHaveURL(/\/servicios\?primera=1$/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page).toHaveURL(/\/servicios$/);
  const u = psql(`select unidad_id from public.servicios where id = '${j.servicioId}'`);
  // La junta, fuera de hoy; y el ciclo que la tarea (cada minuto) alcanzó a abrir sola con la junta
  // de fábrica (jueves de 12:00 a 15:00), fuera: con él, un jueves a mediodía la prueba nacía «en
  // sesión». Con el candado de la tarea, para que no abra otro con la junta vieja mientras tanto.
  psql(
    `select pg_advisory_xact_lock(hashtextextended('colegiada_ciclos:${u}', 0));
     update public.colegiada_juntas
        set dia_semana = (extract(isodow from app.hoy_de_la_unidad('${u}'))::int % 5) + 1,
            apertura = 'dia', apertura_hora = '08:00',
            apertura_dia = (extract(isodow from app.hoy_de_la_unidad('${u}'))::int % 5) + 1
      where unidad_id = '${u}' and quitada_en is null;
     delete from public.colegiada_ciclos
      where unidad_id = '${u}' and abierta_por is null and cerrada_en is null`,
  );
  return u;
}

/** Persona de la colegiada (alta de Acceso) en la unidad, con PIN y teléfono: «Con PIN». */
function sembrarConPin(servicioId: string, nombre: string, telefono: string): string {
  if (!/^[0-9a-f-]{36}$/.test(servicioId) || /'/.test(nombre) || !/^\d{10}$/.test(telefono))
    throw new Error("dato");
  const id = psql(`with p as (
                     insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
                     select unidad_id, id, 'colegiada_medico', '${nombre}' from public.servicios
                      where id = '${servicioId}'
                     returning id, unidad_id, servicio_id, tipo)
                   insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
                   select id, unidad_id, servicio_id, tipo, 'Urología' from p
                   returning personal_id`);
  psql(`insert into privado.telefonos_personal (personal_id, unidad_id, servicio_id, telefono, actualizado_por)
        select id, unidad_id, servicio_id, '${telefono}', id from public.personal where id = '${id}'`);
  darPin(id, "482615");
  return id;
}

const aviso = (page: Page) => page.getByRole("status").filter({ hasText: /\S/ }).last();
/** «Compartir» del enlace público: la misma hoja que la programación (1394). */
const hojaEnlace = (page: Page) => page.locator("[data-hoja-compartir]");
async function abrirEnlace(page: Page) {
  await page.locator("[data-abrir-compartir]").click();
  await expect(hojaEnlace(page).locator("[data-cambiar-dia]")).toBeVisible();
}
/** Dónde abre el enlace, según la hoja; la deja cerrada. */
async function rutaDelEnlace(page: Page) {
  await abrirEnlace(page);
  const url = (await page.locator("[data-ver-publica]").getAttribute("href"))!;
  await page.keyboard.press("Escape");
  await expect(hojaEnlace(page)).toBeHidden();
  return new URL(url).pathname;
}
const ciclo = (page: Page) => page.getByRole("region", { name: "Ciclo de la colegiada" });

/**
 * Abre la carga, siembra una cirugía propuesta de Urología en su semana, inicia y cierra.
 * `enlaceApagado`: antes de cerrar, el moderador ya apagó el enlace; el cierre lo
 * respeta (decidido por Ángel, 16-dic-2026) y el resumen se queda abierto para revisarlo.
 */
async function cerrarConUnaCirugia(page: Page, u: string, enlaceApagado = false) {
  await page.goto("/quirofano/configuracion/colegiada");
  await ciclo(page).getByRole("button", { name: "Abrir la carga ahora" }).click();
  await expect(ciclo(page).locator(".qc-fase")).toHaveText("Carga preliminar");
  // Una sala del hospital (de fábrica no hay ninguna).
  psql(`insert into public.salas (unidad_id, servicio_id, nombre, orden)
        select '${u}', servicio_id, 'Sala 1', 1 from public.colegiada_ciclos where unidad_id = '${u}' limit 1`);
  psql(`
    with c as (select id, lower(rango) + 1 as dia, servicio_id from public.colegiada_ciclos
                where unidad_id = '${u}' and cerrada_en is null),
         h as (select id from public.servicios_hospital where unidad_id = '${u}' and abreviatura = 'URO'),
         s as (select id from public.salas where unidad_id = '${u}' and quitada_en is null order by orden limit 1),
         o as (insert into public.cirugias_otros_servicios
                 (unidad_id, servicio_id, servicio_hospital_id, paciente_nombre, nss, agregado, edad,
                  diagnostico_cie10, diagnostico_texto, procedimiento_texto, cirujano_nombre,
                  sangre_paquetes, sangre_tipo)
               select '${u}', c.servicio_id, h.id, 'Rosa Prueba Canché', '12345678903', '1F1980OR', 58,
                      'N40.X', 'Hiperplasia de la próstata', 'Resección transuretral', 'Dr. Urólogo Ficticio', 2, 'O-'
                 from c, h returning id, servicio_id, servicio_hospital_id)
    insert into public.programaciones_quirofano
      (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin, cirugia_otro_id, estado)
    select '${u}', o.servicio_id, o.servicio_hospital_id, s.id, c.dia, 'matutino',
           app.instante_en_unidad('${u}', c.dia, 540), app.instante_en_unidad('${u}', c.dia, 630), o.id, 'propuesta'
      from c, o, s`);
  await page.reload();
  await ciclo(page).getByRole("button", { name: "Iniciar la junta" }).click();
  await page.getByRole("button", { name: "Sí, iniciar" }).click();
  await expect(ciclo(page).locator(".qc-fase")).toHaveText("En sesión");
  if (enlaceApagado) {
    await abrirEnlace(page);
    await page.locator("[data-apagar-dia]").click();
    await expect(page.locator("[data-encender-dia]")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-enlace-publico]")).toContainText("Apagado");
  }
  await ciclo(page).getByRole("button", { name: "Cerrar colegiada" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(ciclo(page).locator(".qc-fase")).toHaveText("Cerrada");
  // El resumen del cierre ofrece ahí mismo copiar y compartir el enlace (E4G), sin encimados.
  const resumen = page.getByRole("dialog", { name: "Colegiada cerrada" });
  await expect(resumen).toContainText("Quedó autorizada 1 cirugía.");
  if (enlaceApagado) return;
  await expect(resumen.getByRole("button", { name: "Copiar enlace" })).toBeVisible();
  await expect(resumen.getByRole("button", { name: "Compartir" })).toBeVisible();
  await page.waitForTimeout(300);
  expect(await colisiones(page)).toEqual([]);
  await resumen.getByRole("button", { name: "Listo" }).click();
  await expect(resumen).toBeHidden();
}

test.describe("escritorio 1280", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("personas: un solo panel, agregar, guardar al soltar y quitar", async ({ page }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    const u = await estrenar(page, j);
    // La ruta de antes lleva a Configuración › Personas y acceso › Colegiada (entrega 2A).
    await page.goto("/quirofano/configuracion/personas");
    await expect(page).toHaveURL(/\/configuracion\/personas\/colegiada$/);
    await expect(
      page
        .getByRole("navigation", { name: "Tipos de persona" })
        .getByRole("link", { name: "Colegiada" }),
    ).toHaveAttribute("aria-current", "page");
    const lista = page.getByRole("navigation", { name: "Personas de la colegiada" });
    // De fábrica: el jefe (moderador) ya está.
    await expect(page.locator(".pe-renglon")).toHaveCount(1);
    await expect(page.getByLabel("Resumen de personas")).toContainText("1 moderador");

    // Agregar una persona de Urología: programa; sale su código de alta en la hoja.
    await lista.getByRole("button", { name: "Agregar persona" }).click();
    const hoja = page.getByRole("dialog", { name: "Agregar persona" });
    await hoja.getByPlaceholder("Dra. Ana Chablé Pech").fill("Dra. Ana Prueba Pech");
    await hoja.getByPlaceholder("Jefa de Urología").fill("Jefa de Urología");
    await hoja.getByRole("combobox").selectOption({ label: "URO · Urología" });
    await expect(hoja).toContainText("programa por URO");
    await hoja.getByPlaceholder("nombre@ejemplo.mx").fill("ana@ejemplo.test");
    await hoja.getByRole("button", { name: "Agregar", exact: true }).click();
    await expect(hoja).toBeHidden();
    // La hoja de códigos (la de Acceso) sale sola con su código; «Listo» la cierra.
    const codigos = page.getByRole("dialog", { name: /Hoja de códigos/ });
    await expect(codigos).toContainText("1 código");
    await codigos.getByRole("button", { name: "Listo" }).click();
    await expect(codigos).toBeHidden();
    expect(
      psql(
        `select p.tipo || ' ' || f.cargo || ' ' || f.envio_enlace || ' ' || h.abreviatura
           from public.colegiada_personas f join public.personal p on p.id = f.personal_id
           join public.servicios_hospital h on h.id = f.servicio_hospital_id
          where f.unidad_id = '${u}' and p.nombre_completo = 'Dra. Ana Prueba Pech'`,
      ),
    ).toBe("colegiada_medico Jefa de Urología correo URO");

    // El editor de la persona: el cargo se guarda al soltarlo; Telegram sin usuario lo dice.
    const editor = page.getByRole("region", { name: "Persona: Dra. Ana Prueba Pech" });
    await expect(editor).toBeVisible();
    await editor.getByLabel("Cargo").fill("Jefa de programación de Urología");
    await editor.getByLabel("Cargo").press("Enter");
    await expect
      .poll(() =>
        psql(
          `select cargo from public.colegiada_personas f join public.personal p on p.id = f.personal_id
            where f.unidad_id = '${u}' and p.nombre_completo = 'Dra. Ana Prueba Pech'`,
        ),
      )
      .toBe("Jefa de programación de Urología");
    await editor.getByRole("switch", { name: "Enviar por Telegram" }).click();
    await expect(editor).toContainText("falta usuario de Telegram");
    await expect(page.getByRole("button", { name: "1 con dato faltante" })).toBeVisible();

    // Filtro por papel y buscador.
    await lista.getByLabel("Filtrar por papel").selectOption("moderador");
    await expect(lista.getByText("Dra. Ana Prueba Pech")).toHaveCount(0);
    await lista.getByLabel("Filtrar por papel").selectOption("");
    await lista.getByLabel("Buscar persona").fill("programación");
    await expect(lista.getByText("Dra. Ana Prueba Pech")).toBeVisible();
    await lista.getByLabel("Buscar persona").fill("");

    // Teléfono (pieza de Acceso): sin PIN todavía solo se ofrece el teléfono, no equipos ni espera.
    const ana = psql(
      `select id from public.personal where unidad_id = '${u}' and nombre_completo = 'Dra. Ana Prueba Pech'`,
    );
    await expect(editor.getByRole("button", { name: "Cerrar sus equipos" })).toHaveCount(0);
    await editor.getByRole("button", { name: "Agregar teléfono" }).click();
    const tel = page.getByRole("dialog", { name: "Dra. Ana Prueba Pech" });
    await tel.getByRole("textbox").fill("9995550177");
    await tel.getByRole("button", { name: "Guardar" }).click();
    await expect(tel).toBeHidden();
    await expect(editor).toContainText("0177");
    expect(
      psql(`select telefono from privado.telefonos_personal where personal_id = '${ana}'`),
    ).toBe("9995550177");

    // Con PIN y en espera por intentos fallidos: cerrar sus equipos (con confirmación) y quitar
    // la espera, las acciones de Acceso.
    darPin(ana, "482615");
    psql(`insert into privado.pin_fallos (personal_id, unidad_id, servicio_id, clase, fallos_tanda, tandas, pausado_hasta)
          select id, unidad_id, servicio_id, 'propio', 0, 1, now() + interval '10 minutes'
            from public.personal where id = '${ana}'
          on conflict (personal_id, clase) do update set pausado_hasta = excluded.pausado_hasta`);
    await page.reload();
    await lista.getByText("Dra. Ana Prueba Pech").click();
    await expect(editor).toContainText("Con PIN");
    await editor.getByRole("button", { name: "Cambiar teléfono" }).click();
    await expect(tel.getByRole("textbox")).toHaveValue(/555 0177/);
    await tel.getByRole("button", { name: "Cancelar" }).click();
    await expect(tel).toBeHidden();

    await editor.getByRole("button", { name: "Cerrar sus equipos" }).click();
    const confirmar = page.getByRole("alertdialog");
    await expect(confirmar).toContainText("Su PIN sigue sirviendo");
    await confirmar.getByRole("button", { name: "Cerrar equipos" }).click();
    await expect(aviso(page)).toContainText("Sus equipos se cerraron");

    await editor.getByRole("button", { name: "Quitar la espera del PIN" }).click();
    await expect(aviso(page)).toContainText("Ya puede volver a intentar");
    await expect
      .poll(() =>
        psql(
          `select count(*) from privado.pin_fallos where personal_id = '${ana}' and pausado_hasta is not null`,
        ),
      )
      .toBe("0");

    expect(await colisiones(page)).toEqual([]);

    // Quitar: deja de entrar. Nadie ha creado el enlace: no se ofrece cambiarlo.
    await editor.getByRole("button", { name: "Quitar de la colegiada" }).click();
    await expect(confirmar).toContainText("Ya no puede entrar a la colegiada");
    await expect(confirmar.getByRole("checkbox")).toHaveCount(0);
    await confirmar.getByRole("button", { name: "Quitar", exact: true }).click();
    await expect(lista.getByText("Dra. Ana Prueba Pech")).toHaveCount(0);
    expect(
      psql(
        `select (f.baja_en is not null) || ' ' || p.activo from public.colegiada_personas f
           join public.personal p on p.id = f.personal_id
          where f.unidad_id = '${u}' and p.nombre_completo = 'Dra. Ana Prueba Pech'`,
      ),
    ).toBe("true false");
  });

  test("al cerrar: acta guardada, enlace público con datos para copiar y nada antes", async ({
    page,
    browser,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    const u = await estrenar(page, j);
    await cerrarConUnaCirugia(page, u);

    // El acta nació sola al cerrar; el enlace quedó creado.
    await page.reload();
    await expect(page.locator("[data-acta]")).toContainText("Acta núm.");
    const enlace = page.locator("[data-enlace-publico]");
    await expect(enlace).toContainText("/programacion/");
    const ruta = await rutaDelEnlace(page);
    expect(psql(`select count(*) from public.colegiada_actas where unidad_id = '${u}'`)).toBe("1");
    if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/1280-colegiada.png`, fullPage: true });

    // El PDF del acta (estética del censo) sale con la sesión.
    const actaId = psql(`select id from public.colegiada_actas where unidad_id = '${u}'`);
    const pdf = await page.request.get(`/api/quirofano/pdf?tipo=acta&acta=${actaId}`);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toBe("application/pdf");
    expect(pdf.headers()["cache-control"]).toContain("no-store");

    // El enlace, sin sesión: solo lectura, con botón de copiar en cada dato; sin rastro.
    const anonimo = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const pub = await anonimo.newPage();
    // Las alergias no viajan en el enlace: ni en la página ni en lo que pide al abrirse.
    const alergia = "Alergia ficticia que no sale";
    psql(
      `update public.pacientes set sin_alergias_conocidas = false, alergias = '{"${alergia}"}' where unidad_id = '${u}'`,
    );
    const datos = pub.waitForResponse((x) => x.url().endsWith("/api/quirofano/programacion"));
    const r = await pub.goto(ruta);
    const recibido = await (await datos).text();
    expect(recibido).toContain("Rosa Prueba");
    for (const texto of [recibido, await r!.text()])
      expect(texto).not.toMatch(new RegExp(`${alergia}|alergias`, "i"));
    expect(r!.headers()["cache-control"]).toContain("no-store");
    expect(r!.headers()["x-robots-tag"]).toContain("noindex");
    expect(r!.headers()["referrer-policy"]).toBe("no-referrer");
    expect(r!.headers()["x-frame-options"]).toBe("DENY");
    await expect(pub.getByRole("heading", { name: "Programación quirúrgica" })).toBeVisible();
    const ficha = pub.getByRole("region", { name: "Datos de la cirugía de Rosa Prueba Canché" });
    await expect(ficha).toContainText("12345678903");
    await expect(ficha).toContainText("N40");
    await ficha.getByRole("button", { name: "Copiar NSS" }).click();
    await expect(ficha.getByRole("button", { name: "Copiar NSS" })).toContainText("Copiado");
    expect(await pub.evaluate(() => navigator.clipboard.readText())).toBe("12345678903");
    await ficha.getByRole("button", { name: "Ya lo capturé" }).click();
    await expect(pub.getByRole("status")).toContainText("1 de 1");
    expect(await colisiones(pub)).toEqual([]);
    if (CAPTURAS) await pub.screenshot({ path: `${CAPTURAS}/1280-publico.png`, fullPage: true });

    // Apagar: ya no abre para nadie (igual que uno inventado).
    await abrirEnlace(page);
    await page.locator("[data-apagar-dia]").click();
    await expect(hojaEnlace(page)).toContainText("Enlace apagado");
    await pub.reload();
    await expect(pub.getByRole("heading", { name: "Este enlace no está activo" })).toBeVisible();
    await pub.goto(`/programacion/${"x".repeat(43)}`);
    await expect(pub.getByRole("heading", { name: "Este enlace no está activo" })).toBeVisible();
    await anonimo.close();
  });
});

test.describe("foto del acta firmada · escritorio 1280", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  // Ángel, 18 dic: «quiero todo como lo tiene Piso». La foto del acta pasa por el mismo recorte:
  // abre en los cuatro puntos (es papel), se cambia al marco recto y de vuelta; foto sintética.
  test("el recorte de Piso: cuatro puntos ↔ marco, cancelar no sube, «Usar así» sube la hoja recortada y el PDF pasa directo", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    const u = await estrenar(page, j);
    await cerrarConUnaCirugia(page, u);
    await page.reload();
    const acta = page.locator("[data-acta]");
    await expect(acta).toContainText("Acta núm.");
    const grupo = acta.locator("[data-foto-acta]");
    await expect(grupo).toHaveAttribute("aria-label", "Foto del acta firmada");
    // Como en Piso: «Tomar foto» (cámara), «Galería» y «PDF», separados.
    expect(await tresBotonesEnOrden(grupo, "acta 1280")).toEqual([]);
    const foto = { name: "acta.jpg", mimeType: "image/jpeg", buffer: await fotoDeHoja(page) };

    // «Tomar foto»: al recorte; cancelar no sube nada.
    await elegirCon(grupo, "camara", foto);
    await cambiarDeModo(page, "hoja");
    await expect(pasoRecorte(page).getByRole("heading")).toHaveText("Recortar el acta");
    await cancelarRecorte(page);
    await page.waitForTimeout(1500);
    expect(fotoDelActa(u)).toBe("");

    // «Galería»: también al recorte; «Usar así» sube la hoja recortada.
    await elegirCon(grupo, "galeria", foto);
    await usarRecorte(page, { detectada: true });
    await expect(acta.getByRole("button", { name: "Ver foto" })).toBeVisible({ timeout: 20_000 });
    const id = fotoDelActa(u);
    const subida = await descargarArchivo(id);
    expect(subida.mime).toBe("image/jpeg");
    await esLaHojaRecortada(page, subida.bytes);

    // «PDF» se sube tal cual, sin recorte, aunque pase de 1 MB (va directo a Storage).
    await acta.getByRole("button", { name: "Quitar", exact: true }).click();
    await expect(grupo.locator('[data-elegir="pdf"]')).toBeVisible();
    await elegirCon(grupo, "pdf", {
      name: "acta.pdf",
      mimeType: "application/pdf",
      buffer: PDF_2MB,
    });
    await expect(pasoRecorte(page)).toHaveCount(0);
    await expect(acta.getByRole("button", { name: "Ver foto" })).toBeVisible({ timeout: 30_000 });
    const pdf = await descargarArchivo(fotoDelActa(u));
    expect(pdf.mime).toBe("application/pdf");
    expect(pdf.bytes.equals(PDF_2MB)).toBe(true);

    // Más de 20 MB: un aviso claro con el peso, y no se sube nada.
    await acta.getByRole("button", { name: "Quitar", exact: true }).click();
    await elegirCon(grupo, "pdf", {
      name: "acta-enorme.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.concat([PDF, Buffer.alloc(21 * 1024 * 1024, "x")]),
    });
    await expect(page.getByText("El PDF pesa 21 MB y el máximo es 20 MB.")).toBeVisible();
    await page.waitForTimeout(1000);
    expect(fotoDelActa(u)).toBe("");
  });
});

test("el recorte del acta sin encimados: 1440, 1280, 820 y 390, claro y oscuro", async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const j = await sembrarJefatura();
  const preparar = await contexto(browser, 1280, false);
  await entrarJefe(preparar, j);
  const u = await estrenar(preparar, j);
  await cerrarConUnaCirugia(preparar, u);
  await preparar.context().close();
  const fallas: string[] = [];
  for (const ancho of [1440, 1280, 820, 390])
    for (const oscuro of [false, true]) {
      const marca = `${ancho}${oscuro ? " oscuro" : " claro"}`;
      const page = await contexto(browser, ancho, oscuro, 2);
      await entrarJefe(page, j);
      await page.goto("/quirofano/configuracion/colegiada");
      const grupo = page.locator("[data-acta] [data-foto-acta]");
      await esperarHidratacion(grupo.locator("[data-elegir]").first());
      // Los tres botones, completos y sin encimarse, antes de elegir nada.
      fallas.push(...(await tresBotonesEnOrden(grupo, `${marca} acta`)));
      for (const f of await colisiones(page)) fallas.push(`${marca} acta: ${f}`);
      if (CAPTURAS_RECORTE && (ancho === 390 || ancho === 1280)) {
        await grupo.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: `${CAPTURAS_RECORTE}/botones-acta-${ancho}-${oscuro ? "oscuro" : "claro"}.png`,
        });
      }
      await grupo.locator('[data-entrada="camara"]').setInputFiles({
        name: "acta.jpg",
        mimeType: "image/jpeg",
        buffer: await fotoDeHoja(page),
      });
      fallas.push(...(await recorteSinColisiones(page, `${marca} acta`)));
      if (CAPTURAS_RECORTE && (ancho === 390 || ancho === 1280))
        await page.screenshot({
          path: `${CAPTURAS_RECORTE}/acta-${ancho}-${oscuro ? "oscuro" : "claro"}.png`,
        });
      // Al marco recto: también sin encimados.
      await pasoRecorte(page).locator("[data-alternar-modo]").click();
      await expect(pasoRecorte(page)).toHaveAttribute("data-modo-recorte", "marco");
      fallas.push(...(await recorteSinColisiones(page, `${marca} acta en marco`)));
      if (CAPTURAS_RECORTE && (ancho === 390 || ancho === 1280))
        await page.screenshot({
          path: `${CAPTURAS_RECORTE}/acta-marco-${ancho}-${oscuro ? "oscuro" : "claro"}.png`,
        });
      await cancelarRecorte(page);
      await page.context().close();
    }
  expect(fallas).toEqual([]);
});

test("enlace apagado antes de cerrar: sigue apagado y se enciende desde el resumen, sin encimados", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  await page.setViewportSize({ width: 1280, height: 900 });
  await entrarJefe(page, j);
  const u = await estrenar(page, j);
  await cerrarConUnaCirugia(page, u, true);
  const resumen = page.getByRole("dialog", { name: "Colegiada cerrada" });
  const vigentes = () =>
    psql(`select count(*) from privado.programacion_enlaces
           where unidad_id = '${u}' and que = 'colegiada' and cambiado_en is null and apagado_en is null`);
  // Cerrar no lo encendió: lo dice en una línea y ofrece encenderlo.
  await expect(resumen).toContainText("El enlace está apagado");
  await expect(resumen.getByRole("button", { name: "Encender enlace" })).toBeVisible();
  await expect(resumen.getByRole("button", { name: "Copiar enlace" })).toHaveCount(0);
  expect(vigentes()).toBe("0");
  const fallas: string[] = [];
  const revisar = async (que: string) => {
    for (const [ancho, alto] of [
      [1440, 900],
      [1280, 900],
      [390, 844],
    ] as const)
      for (const tema of ["light", "dark"] as const) {
        await page.setViewportSize({ width: ancho, height: alto });
        await page.emulateMedia({ colorScheme: tema });
        await page.waitForTimeout(300);
        for (const f of await colisiones(page)) fallas.push(`${ancho} ${tema} ${que}: ${f}`);
      }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ colorScheme: "light" });
  };
  await revisar("apagado");
  // «Encender enlace»: aparecen «Copiar enlace» y «Compartir».
  await resumen.getByRole("button", { name: "Encender enlace" }).click();
  await expect(resumen.getByRole("button", { name: "Copiar enlace" })).toBeVisible();
  await expect(resumen.getByRole("button", { name: "Compartir" })).toBeVisible();
  await expect(resumen.getByRole("button", { name: "Encender enlace" })).toHaveCount(0);
  expect(vigentes()).toBe("1");
  await revisar("encendido");
  expect(fallas).toEqual([]);
  await resumen.getByRole("button", { name: "Listo" }).click();
  await expect(resumen).toBeHidden();
});

/** `escala`: densidad de pantalla también en escritorio (capturas nítidas del recorte). */
async function contexto(browser: Browser, ancho: number, oscuro: boolean, escala?: number) {
  const telefono = ancho < 600;
  const { userAgent } = devices["iPhone 15"];
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: telefono ? 844 : 900 },
    colorScheme: oscuro ? "dark" : "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    ...(telefono ? { userAgent, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    ...(escala ? { deviceScaleFactor: escala } : {}),
  });
  return ctx.newPage();
}

test("sin elementos encimados en personas, colegiada y enlace: 1440, 1280, 820 y 390, claro y oscuro", async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const j = await sembrarJefatura();
  const preparar = await contexto(browser, 1280, false);
  await entrarJefe(preparar, j);
  const u = await estrenar(preparar, j);
  await cerrarConUnaCirugia(preparar, u);
  // Alguien con PIN y teléfono: su editor muestra teléfono, equipos y espera del PIN.
  sembrarConPin(j.servicioId, "Dr. Luis Prueba Canul", "9995550188");
  await preparar.reload();
  const ruta = await rutaDelEnlace(preparar);
  await preparar.context().close();
  const fallas: string[] = [];
  for (const ancho of [1440, 1280, 820, 390])
    for (const oscuro of [false, true]) {
      const marca = `${ancho}${oscuro ? " oscuro" : ""}`;
      const page = await contexto(browser, ancho, oscuro);
      await entrarJefe(page, j);
      await page.goto("/quirofano/configuracion/personas");
      await expect(page.getByLabel("Resumen de personas")).toBeVisible();
      await page.waitForTimeout(300);
      for (const f of await colisiones(page)) fallas.push(`${marca} personas: ${f}`);
      // La persona con PIN (en teléfono, su pantalla con «Atrás»): teléfono, equipos y espera.
      await page.locator(".pe-renglon", { hasText: "Dr. Luis Prueba Canul" }).click();
      const luis = page.getByRole("region", { name: "Persona: Dr. Luis Prueba Canul" });
      if (ancho < 600) await expect(page.getByRole("button", { name: "Personas" })).toBeVisible();
      await expect(luis.getByRole("button", { name: "Quitar la espera del PIN" })).toBeVisible();
      await expect(luis).toContainText("0188");
      await page.waitForTimeout(250);
      for (const f of await colisiones(page)) fallas.push(`${marca} persona: ${f}`);
      // Lo que no se deshace pide confirmación breve; también sin encimados.
      await luis.getByRole("button", { name: "Cerrar sus equipos" }).click();
      await expect(page.getByRole("alertdialog")).toBeVisible();
      await page.waitForTimeout(300);
      for (const f of await colisiones(page)) fallas.push(`${marca} cerrar equipos: ${f}`);
      await page.getByRole("alertdialog").getByRole("button", { name: "Cancelar" }).click();
      await expect(page.getByRole("alertdialog")).toBeHidden();
      await luis.getByRole("button", { name: "Cambiar teléfono" }).click();
      const hojaTel = page.getByRole("dialog", { name: "Dr. Luis Prueba Canul" });
      await expect(hojaTel.getByRole("textbox")).toHaveValue(/555 0188/);
      await page.waitForTimeout(300);
      for (const f of await colisiones(page)) fallas.push(`${marca} teléfono: ${f}`);
      await hojaTel.getByRole("button", { name: "Cancelar" }).click();
      await expect(hojaTel).toBeHidden();
      if (CAPTURAS)
        await page.screenshot({
          path: `${CAPTURAS}/${ancho}-${oscuro ? "o" : "c"}-personas.png`,
          fullPage: true,
        });
      await page.goto("/quirofano/configuracion/colegiada");
      await expect(page.locator("[data-acta]")).toBeVisible();
      await expect(
        page.locator("[data-enlace-publico]").getByRole("button", { name: "Compartir" }),
      ).toBeVisible();
      await page.waitForTimeout(300);
      for (const f of await colisiones(page)) fallas.push(`${marca} colegiada: ${f}`);
      const lado = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (lado > 1) fallas.push(`${marca}: se sale ${lado} px a lo ancho`);
      if (CAPTURAS)
        await page.screenshot({
          path: `${CAPTURAS}/${ancho}-${oscuro ? "o" : "c"}-colegiada.png`,
          fullPage: true,
        });
      // /colegiada (Acceso) del moderador: sin su lista propia, con el acceso a Personas.
      await page.goto("/colegiada");
      await expect(page.getByRole("navigation", { name: "Colegiada en Quirófano" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Personas de la colegiada" })).toHaveCount(0);
      await page.waitForTimeout(300);
      for (const f of await colisiones(page)) fallas.push(`${marca} /colegiada: ${f}`);
      const ladoAcceso = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (ladoAcceso > 1) fallas.push(`${marca} /colegiada: se sale ${ladoAcceso} px a lo ancho`);
      await page.context().close();

      const pub = await contexto(browser, ancho, oscuro);
      await pub.goto(ruta);
      await expect(pub.getByRole("heading", { name: "Programación quirúrgica" })).toBeVisible();
      if (ancho < 600) await pub.getByText("Rosa Prueba Canché").first().click();
      await expect(pub.getByRole("region", { name: /Datos de la cirugía/ })).toBeVisible();
      await pub.waitForTimeout(250);
      for (const f of await colisiones(pub)) fallas.push(`${marca} público: ${f}`);
      const ladoPub = await pub.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (ladoPub > 1) fallas.push(`${marca} público: se sale ${ladoPub} px a lo ancho`);
      if (CAPTURAS)
        await pub.screenshot({
          path: `${CAPTURAS}/${ancho}-${oscuro ? "o" : "c"}-publico.png`,
          fullPage: true,
        });
      await pub.getByRole("radio", { name: "Semana" }).click();
      await pub.waitForTimeout(150);
      for (const f of await colisiones(pub)) fallas.push(`${marca} público semana: ${f}`);
      await pub.context().close();
    }
  expect(fallas).toEqual([]);
});
