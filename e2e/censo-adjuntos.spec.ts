import { dedosEn, puntoDe } from "./apoyo/dedos";
import { deflateSync } from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type Page } from "@playwright/test";
import type { Database } from "../src/tipos/bd";
import {
  crearEnlacePersona,
  dispositivoDe,
  envejecerSesion,
  sesionesDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
  clienteDePruebas,
} from "./apoyo/supabase";
import { usarRecorte } from "./apoyo/recorte";
import { abrirBloque } from "./apoyo/tarjeta";

// Ficha, ronda 3 (docs/decisiones/2026-11-30-salidas-labs-adjuntos.md): laboratorios
// personalizados y estudios/documentos contra el Storage REAL del Supabase local. Las imágenes
// son sintéticas (degradado generado aquí), nunca fotos reales.
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 120_000 });

function bd() {
  return clienteDePruebas();
}

/** PNG RGB sintético (degradado con rayas): suficiente para comprimir a JPEG en el navegador. */
function pngSintetico(ancho: number, alto: number, semilla = 0): Buffer {
  const crc = (b: Buffer) => {
    let c = ~0;
    for (const x of b) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const bloque = (tipo: string, datos: Buffer) => {
    const t = Buffer.concat([Buffer.from(tipo, "latin1"), datos]);
    const largo = Buffer.alloc(4);
    largo.writeUInt32BE(datos.length);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(t));
    return Buffer.concat([largo, t, c]);
  };
  const crudo = Buffer.alloc((ancho * 3 + 1) * alto);
  for (let y = 0; y < alto; y++) {
    const fila = y * (ancho * 3 + 1);
    for (let x = 0; x < ancho; x++) {
      const i = fila + 1 + x * 3;
      const raya = ((x + y + semilla * 37) >> 4) & 1 ? 40 : 0;
      crudo[i] = (x * 255) / ancho;
      crudo[i + 1] = (y * 255) / alto;
      crudo[i + 2] = 120 + raya;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0);
  ihdr.writeUInt32BE(alto, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloque("IHDR", ihdr),
    bloque("IDAT", deflateSync(crudo)),
    bloque("IEND", Buffer.alloc(0)),
  ]);
}

const nss = () => String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10);
const PACIENTE = "Paciente Prueba Adjuntos";

async function servicio() {
  const j = await sembrarJefatura();
  const dispositivo = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await dispositivo.schema("app").rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "T14.2",
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: PACIENTE,
    p_via_ingreso: "urgencias",
    p_nss: nss(),
    p_agregado: "1M1980OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: "AD-1",
  });
  if (error) throw new Error(`ingreso: ${error.message}`);
  return { j, dispositivo, estanciaId: (data as { estancia_id: string }).estancia_id };
}

async function residenteEn(browser: Browser, j: Jefatura) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    acceptDownloads: true,
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  return { ctx, page };
}

async function abrirEstudios(page: Page) {
  await page.goto("/censo");
  await page
    .getByRole("region", { name: "Pacientes del censo (datos de prueba)" })
    .locator("tr[data-clave]", { hasText: PACIENTE })
    .locator('td[data-columna="edad"]')
    .click();
  const ficha = page.getByRole("dialog", { name: PACIENTE, exact: true });
  await expect(ficha).toBeVisible();
  // El bloque «Estudios y documentos» de la tarjeta.
  await abrirBloque(ficha, "estudios");
  return ficha;
}

async function adjuntosDe(estanciaId: string) {
  const { data } = await bd()
    .from("adjuntos")
    .select("id, tipo, modalidad, descripcion, titulo, paginas, archivo_id")
    .eq("estancia_id", estanciaId);
  return data ?? [];
}

test("laboratorios: los cinco fijos siempre; agregar, corregir y anular uno personalizado", async ({
  browser,
}) => {
  const { j, estanciaId } = await servicio();
  const { ctx, page } = await residenteEn(browser, j);
  const ficha = await abrirEstudios(page);
  const labs = ficha.getByRole("region", { name: "Laboratorios" });
  for (const n of ["Hb", "TP", "Plaquetas", "Glucosa", "TSH"]) {
    await expect(labs.getByText(n, { exact: true })).toBeVisible();
  }
  await expect(labs.getByText("Sin dato")).toHaveCount(5);
  await expect(labs.getByText("Sin laboratorios capturados.")).toBeVisible();

  // Un laboratorio suelto es una batería de un renglón: la fecha la elige quien captura.
  await labs.getByRole("button", { name: "Capturar laboratorios" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Capturar laboratorios" });
  await expect(tarjeta.getByRole("radio", { checked: true })).toHaveCount(0);
  await tarjeta.getByRole("button", { name: "Agregar otro" }).click();
  await tarjeta.getByLabel("Nombre del laboratorio").fill("Troponina I");
  await tarjeta.getByLabel("Valor").fill("< 0.01");
  await tarjeta.getByLabel("Unidad").fill("ng/mL");
  await tarjeta.getByRole("radio", { name: "Hoy", exact: true }).click();
  await tarjeta.getByRole("button", { name: "Agregar hora" }).click();
  await tarjeta.getByLabel("Hora de la toma (opcional)").fill("00:00");
  await tarjeta.getByRole("button", { name: "Guardar" }).click();
  await expect(tarjeta).toBeHidden({ timeout: 20_000 });
  const fila = labs.getByRole("button", { name: /^Troponina I: < 0\.01 ng\/mL/ });
  await expect(fila).toBeVisible();
  // Se guardó la hora real dada (00:00 de Mérida, UTC−6).
  const toma = (
    await bd().from("laboratorios_personalizados").select("tomado_en").eq("estancia_id", estanciaId)
  ).data![0].tomado_en;
  expect(new Date(toma).toISOString()).toMatch(/T06:00:00\.000Z$/);

  // Corregir el valor.
  await fila.click();
  const corregir = page.getByRole("dialog", { name: "Corregir laboratorio" });
  await corregir.getByRole("textbox", { name: "Valor" }).fill("0.04");
  await corregir.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(labs.getByRole("button", { name: /^Troponina I: 0\.04 ng\/mL/ })).toBeVisible();

  // 1430: el nombre de un estudio con renglón no se guarda aparte; lo escrito se queda y se puede arreglar.
  await labs.getByRole("button", { name: /^Troponina I: 0\.04/ }).click();
  const nombreDelLab = corregir.getByRole("textbox", { name: "Laboratorio" });
  await nombreDelLab.fill("Glucemia");
  await corregir.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(corregir.getByText(/^Glucemia ya tiene su renglón/)).toBeVisible();
  await expect(nombreDelLab).toHaveValue("Glucemia");
  await expect(corregir.getByRole("textbox", { name: "Valor" })).toHaveValue("0.04");
  await nombreDelLab.fill("Troponina I");
  await corregir.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(corregir).toBeHidden();
  await expect(labs.getByRole("button", { name: /^Troponina I: 0\.04 ng\/mL/ })).toBeVisible();

  // Anular con motivo: sale de la ficha, la fila sigue en la base.
  await labs.getByRole("button", { name: /^Troponina I: 0\.04/ }).click();
  await page
    .getByRole("dialog", { name: "Corregir laboratorio" })
    .getByRole("button", { name: "Anular…" })
    .click();
  const anular = page.getByRole("dialog", { name: "Anular laboratorio" });
  await anular.getByRole("textbox", { name: "Motivo" }).fill("Se capturó en otro paciente");
  await anular.getByRole("button", { name: "Anular", exact: true }).click();
  await expect(labs.getByRole("button", { name: /^Troponina I/ })).toHaveCount(0);
  const { data } = await bd()
    .from("laboratorios_personalizados")
    .select("valor, anulado_en, corregido_en")
    .eq("estancia_id", estanciaId);
  expect(data).toHaveLength(1);
  expect(data![0].valor).toBe("0.04");
  expect(data![0].anulado_en).not.toBeNull();
  await ctx.close();
});

test("estudio: foto comprimida, vista previa, subida con corte y reintento, visor y descarga con aviso", async ({
  browser,
}) => {
  const { j, estanciaId } = await servicio();
  const { ctx, page } = await residenteEn(browser, j);
  const ficha = await abrirEstudios(page);
  const seccion = ficha.getByRole("region", { name: "Estudios y documentos" });
  await seccion.getByRole("button", { name: "Agregar estudio" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar estudio" });
  await tarjeta.locator('input[data-entrada="galeria"]').setInputFiles({
    name: "foto.png",
    mimeType: "image/png",
    buffer: pngSintetico(1200, 900),
  });
  // Estudio: foto completa por omisión (sin paso de recorte).
  await expect(tarjeta.getByRole("img", { name: "Vista previa del estudio" })).toBeVisible();
  // El radio del segmentado está oculto a la vista (lo cubre su etiqueta): se activa directo.
  await tarjeta.getByRole("radio", { name: "TAC" }).evaluate((r: HTMLInputElement) => r.click());
  await expect(tarjeta.getByRole("radio", { name: "TAC" })).toBeChecked();
  await tarjeta.getByRole("textbox", { name: "Descripción (opcional)" }).fill("Cráneo simple");

  // La primera subida se corta: lo capturado se conserva y se reintenta.
  let cortes = 0;
  await page.route("**/storage/v1/object/upload/sign/**", async (ruta) => {
    if (cortes++ === 0) return ruta.abort("connectionreset");
    return ruta.continue();
  });
  await tarjeta.getByRole("button", { name: "Guardar estudio" }).click();
  await expect(tarjeta.getByText(/Se interrumpió la subida/)).toBeVisible();
  await tarjeta.getByRole("button", { name: "Reintentar" }).click();
  await expect(tarjeta).toBeHidden({ timeout: 20_000 });
  await page.unroute("**/storage/v1/object/upload/sign/**");

  await expect.poll(async () => (await adjuntosDe(estanciaId)).length).toBe(1);
  expect((await adjuntosDe(estanciaId))[0]).toMatchObject({
    tipo: "estudio",
    modalidad: "tac",
    descripcion: "Cráneo simple",
  });
  const { data: archivo } = await bd()
    .from("archivos")
    .select("mime, bytes, sha256")
    .eq("id", (await adjuntosDe(estanciaId))[0].archivo_id)
    .single();
  expect(archivo?.mime).toBe("image/jpeg");
  expect(archivo?.sha256).not.toBeNull();

  // Ver: imagen desde memoria, con zoom.
  await seccion.getByRole("button", { name: /^Abrir TAC · Cráneo simple/ }).click();
  const visor = page.getByRole("dialog", { name: "TAC · Cráneo simple" });
  const imagen = visor.getByRole("img", { name: "TAC · Cráneo simple" });
  await expect(imagen).toBeVisible();
  await expect
    .poll(() => imagen.evaluate((i: HTMLImageElement) => i.naturalWidth))
    .toBeGreaterThan(0);
  await visor.getByRole("button", { name: "Acercar" }).click();
  await expect(visor.locator("[data-porcentaje-zoom]")).toHaveText("150 %");
  // Con los dedos: pellizcar amplía sin mover el visor; sin ampliar, bajar el dedo cierra SOLO la
  // foto (la ficha de atrás se queda en su lugar).
  const dedos = await dedosEn(page);
  const foto = visor.locator("[data-visor-adjunto]");
  const lugar = await visor.locator("h2").boundingBox();
  await dedos.pellizcar(await puntoDe(foto), 70, 160);
  await expect(visor.locator("[data-porcentaje-zoom]")).toHaveText(/^3\d\d %$/);
  expect(await visor.locator("h2").boundingBox()).toEqual(lugar);
  await visor.getByRole("button", { name: "Regresar a 100 %" }).click();
  await expect(visor.locator("[data-porcentaje-zoom]")).toHaveText("100 %");
  await page.waitForTimeout(500);
  const p = await puntoDe(foto, 0.5, 0.3);
  await dedos.deslizar(p, { x: p.x, y: p.y + 220 });
  await expect(visor).toBeHidden();
  await expect(seccion.first()).toBeVisible();
  await seccion.getByRole("button", { name: /^Abrir TAC · Cráneo simple/ }).click();
  await expect(imagen).toBeVisible();

  // Cerrar y volver a abrir: el mismo visor, sin volver a descargar nada.
  await visor.getByRole("button", { name: "Cerrar" }).first().click();
  await expect(visor).toBeHidden();
  await seccion.getByRole("button", { name: /^Abrir TAC · Cráneo simple/ }).click();
  await expect(visor.getByRole("img", { name: "TAC · Cráneo simple" })).toBeVisible();

  // Descargar (escritorio): aviso de privacidad con un solo botón; nombre neutro.
  await visor.getByRole("button", { name: "Descargar" }).click();
  const aviso = page.getByRole("alertdialog", { name: "Datos sensibles de un paciente" });
  await expect(aviso).toBeVisible();
  const [descarga] = await Promise.all([
    page.waitForEvent("download"),
    aviso.getByRole("button", { name: "Continuar" }).click(),
  ]);
  expect(descarga.suggestedFilename()).toMatch(/^estudio-tac-\d{4}-\d{2}-\d{2}\.jpg$/);
  expect(descarga.suggestedFilename()).not.toContain("Paciente");
  await ctx.close();
});

test("documento: dos fotos se convierten en UN PDF en el navegador y se sube", async ({
  browser,
}) => {
  const { j, estanciaId } = await servicio();
  const { ctx, page } = await residenteEn(browser, j);
  const ficha = await abrirEstudios(page);
  await ficha.getByRole("button", { name: "Agregar documento" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar documento" });
  await tarjeta.locator('input[data-entrada="galeria"]').setInputFiles([
    { name: "p1.png", mimeType: "image/png", buffer: pngSintetico(900, 1200, 1) },
    { name: "p2.png", mimeType: "image/png", buffer: pngSintetico(900, 1200, 2) },
  ]);
  await usarRecorte(page, { siguiente: "Recortar la página 2" });
  await usarRecorte(page);
  const paginas = tarjeta.getByRole("list", { name: "Páginas" });
  await expect(paginas.getByText(/^Página \d$/)).toHaveCount(2);
  await tarjeta.getByRole("button", { name: "Bajar la página 1" }).click();
  await tarjeta.getByRole("textbox", { name: "Título" }).fill("Valoración de Medicina Interna");
  await tarjeta.getByRole("button", { name: "Guardar documento" }).click();
  await expect(tarjeta).toBeHidden({ timeout: 20_000 });

  await expect.poll(async () => (await adjuntosDe(estanciaId)).length).toBe(1);
  const doc = (await adjuntosDe(estanciaId))[0];
  expect(doc).toMatchObject({
    tipo: "documento",
    titulo: "Valoración de Medicina Interna",
    paginas: 2,
  });
  const { data: archivo } = await bd()
    .from("archivos")
    .select("bucket, ruta, mime")
    .eq("id", doc.archivo_id)
    .single();
  expect(archivo?.mime).toBe("application/pdf");
  const { data: objeto } = await bd().storage.from(archivo!.bucket).download(archivo!.ruta);
  const pdf = Buffer.from(await objeto!.arrayBuffer()).toString("latin1");
  expect(pdf.startsWith("%PDF-1.4")).toBe(true);
  expect(pdf).toContain("/Type /Pages /Count 2");
  expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);
  await ctx.close();
});

test("guardar con la sesión ya bloqueada: lo dice y conserva la foto (sin pantalla rota)", async ({
  browser,
}) => {
  // Antes, el proxy redirigía la acción del servidor (303 a /desbloquear) y la acción recibía
  // otra página: "no pasaba nada" o "no se pudo cargar".
  const { j } = await servicio();
  const { ctx, page } = await residenteEn(browser, j);
  const ficha = await abrirEstudios(page);
  await ficha
    .getByRole("region", { name: "Estudios y documentos" })
    .getByRole("button", { name: "Agregar estudio" })
    .click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar estudio" });
  await tarjeta.locator('input[data-entrada="galeria"]').setInputFiles({
    name: "foto.png",
    mimeType: "image/png",
    buffer: pngSintetico(800, 600),
  });
  // Estudio: foto completa por omisión (sin paso de recorte).
  await expect(tarjeta.getByRole("img", { name: "Vista previa del estudio" })).toBeVisible();
  // 16 minutos sin uso mientras se tomaba la foto: la base ya no reconoce la sesión.
  for (const s of await sesionesDe(j.servicioId)) if (!s.revocada_en) envejecerSesion(s.id, 16);
  await tarjeta.getByRole("button", { name: "Guardar estudio" }).click();
  await expect(
    tarjeta.getByText("Tu sesión terminó. Vuelve a entrar para seguir.").first(),
  ).toBeInViewport();
  await expect(tarjeta.getByRole("img", { name: "Vista previa del estudio" })).toBeAttached();
  await expect(page.getByText("This page couldn’t load")).toHaveCount(0);
  await ctx.close();
});

test("el tope de archivos en 24 horas: lo dice, conserva la foto y «Reintentar» la guarda después", async ({
  browser,
}) => {
  const { j, dispositivo, estanciaId } = await servicio();
  // La misma persona dejó 60 sin terminar de subir (1548).
  const reservas = await Promise.all(
    Array.from({ length: 60 }, () =>
      dispositivo.schema("app").rpc("fn_reservar_adjunto", {
        p_estancia: estanciaId,
        p_tipo: "estudio",
        p_mime: "image/jpeg",
        p_bytes: 1000,
        p_modalidad: "rx",
      }),
    ),
  );
  expect(reservas.filter((r) => r.error)).toEqual([]);

  const { ctx, page } = await residenteEn(browser, j);
  const ficha = await abrirEstudios(page);
  await ficha.getByRole("button", { name: "Agregar estudio" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar estudio" });
  await tarjeta.locator('input[data-entrada="galeria"]').setInputFiles({
    name: "foto.png",
    mimeType: "image/png",
    buffer: pngSintetico(800, 600),
  });
  await tarjeta.getByRole("textbox", { name: "Descripción (opcional)" }).fill("Tobillo");
  await tarjeta.getByRole("button", { name: "Guardar estudio" }).click();
  await expect(tarjeta.getByText(/vuelve a intentarlo\. \(ref\.: reserva · 54000\)/)).toBeVisible();
  // Sigue ahí, con lo escrito.
  await expect(tarjeta.getByRole("img", { name: "Vista previa del estudio" })).toBeVisible();
  await expect(tarjeta.getByRole("textbox", { name: "Descripción (opcional)" })).toHaveValue(
    "Tobillo",
  );

  // Pasa el tiempo: se guarda la misma, sin volver a tomarla.
  // (La fecha de un archivo no se cambia: solo la prueba, sin los disparadores.)
  psql(`begin; set local session_replication_role = replica;
        update public.archivos set creado_en = creado_en - interval '25 hours' where servicio_id = '${j.servicioId}'; commit;`);
  await tarjeta.getByRole("button", { name: "Reintentar" }).click();
  await expect(tarjeta).toBeHidden({ timeout: 20_000 });
  expect(
    psql(
      `select count(*) from public.adjuntos a join public.archivos f on f.id = a.archivo_id
        where a.estancia_id = '${estanciaId}' and a.descripcion = 'Tobillo' and f.subido_en is not null`,
    ),
  ).toBe("1");
  await ctx.close();
});

test("cuota de la estancia y rechazo entre servicios", async ({ browser }) => {
  const { j, estanciaId } = await servicio();
  // Cuota de 1 adjunto para este servicio.
  const { data: cfg } = await bd()
    .from("configuracion_servicio")
    .select("banderas")
    .eq("servicio_id", j.servicioId)
    .single();
  const banderas = (cfg?.banderas ?? {}) as Record<string, Record<string, unknown>>;
  await bd()
    .from("configuracion_servicio")
    .update({
      banderas: { ...banderas, censo: { ...(banderas.censo ?? {}), adjuntos_max_por_estancia: 1 } },
    })
    .eq("servicio_id", j.servicioId);

  const { ctx, page } = await residenteEn(browser, j);
  let ficha = await abrirEstudios(page);
  await ficha.getByRole("button", { name: "Agregar estudio" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar estudio" });
  await tarjeta.locator('input[data-entrada="galeria"]').setInputFiles({
    name: "foto.png",
    mimeType: "image/png",
    buffer: pngSintetico(800, 600),
  });
  await tarjeta.getByRole("button", { name: "Guardar estudio" }).click();
  await expect(tarjeta).toBeHidden({ timeout: 20_000 });

  // Llena: la ficha lo dice y no ofrece agregar más.
  ficha = await abrirEstudios(page);
  // f1: el medidor «Espacio del internamiento» lo dice (antes, una nota al pie).
  await expect(ficha.locator("[data-espacio-aviso]")).toContainText("Ya no hay espacio");
  await expect(ficha.getByRole("button", { name: "Agregar documento" })).toBeDisabled();
  // Y la base lo rechaza aunque se intente directo (con la cuenta del jefe: el enlace del
  // residente se regeneró al entrar en el navegador).
  const jefe = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  await jefe.auth.signInWithPassword({ email: j.correo, password: j.contrasena });
  const { error: cuota } = await jefe.schema("app").rpc("fn_reservar_adjunto", {
    p_estancia: estanciaId,
    p_tipo: "estudio",
    p_mime: "image/jpeg",
    p_bytes: 1000,
    p_modalidad: "rx",
  });
  expect(cuota?.hint).toBe("cuota_adjuntos");

  // Otro servicio: no reserva, no lista y no abre.
  const otro = await sembrarJefatura();
  const ajeno = await dispositivoDe(otro.servicioId, otro.residente);
  const { error: reserva } = await ajeno.schema("app").rpc("fn_reservar_adjunto", {
    p_estancia: estanciaId,
    p_tipo: "estudio",
    p_mime: "image/jpeg",
    p_bytes: 1000,
    p_modalidad: "rx",
  });
  expect(reserva).not.toBeNull();
  const { data: lista } = await ajeno
    .schema("app")
    .rpc("adjuntos_de_estancia", { p_estancia: estanciaId });
  expect(lista ?? []).toHaveLength(0);
  const archivoId = (await adjuntosDe(estanciaId))[0].archivo_id;
  const { error: abrir } = await ajeno
    .schema("app")
    .rpc("fn_abrir_archivo", { p_archivo: archivoId });
  expect(abrir).not.toBeNull();
  await ctx.close();
});
