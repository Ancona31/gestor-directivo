import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { abrirSeccion } from "./apoyo/secciones";
import {
  psql,
  clienteDePruebas,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { fotoDeHoja, jpegDePdf, pdfSinMargen, usarRecorte } from "./apoyo/recorte";

// Historial de pendientes en la ficha (docs/decisiones/2026-11-30-historial-de-pendientes.md):
// el protocolo prequirúrgico siempre a la vista (pendiente o hecho con fecha y quién), los demás
// pendientes en "Otros pendientes completados" agrupados por día, el detalle de un renglón hecho
// con "Agregar foto" después y "Deshacer" con sus reglas. Hoy en el piso no cambia. Datos
// ficticios. Capturas en docs/capturas/f1-fotos-lugar-fijo/ solo con CAPTURAS_FOTOS=1.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_FOTOS === "1";
const RAIZ = resolve(process.env.CAPTURAS_DIR ?? "docs/capturas/f1-fotos-lugar-fijo");
const bd = () => clienteDePruebas();
const nss = () => String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10);

async function servicio(nombre: string) {
  const j = await sembrarJefatura();
  const dispositivo = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await dispositivo.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: nss(),
    p_agregado: "1M1950OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: "HP-1",
  });
  if (error) throw new Error(`ingreso: ${error.message}`);
  return { j, dispositivo, estanciaId: (data as { estancia_id: string }).estancia_id };
}

type Dispositivo = Awaited<ReturnType<typeof dispositivoDe>>;

async function abiertos(estanciaId: string) {
  const { data } = await bd()
    .from("pendientes")
    .select("id, tipo, estado")
    .eq("estancia_id", estanciaId)
    .eq("estado", "abierto");
  return data ?? [];
}

async function resolver(d: Dispositivo, id: string) {
  const { error } = await d
    .schema("app")
    // «Otro» se cierra diciendo cómo (0401).
    .rpc("fn_resolver_pendiente", { p_pendiente: id, p_nota: "Hecho, sin novedad" } as never);
  if (error) throw new Error(`resolver: ${error.message}`);
}

async function otro(d: Dispositivo, estanciaId: string, texto: string) {
  const { data, error } = await d.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: estanciaId,
    p_tipo: "otro",
    p_descripcion: texto,
  } as never);
  if (error) throw new Error(`otro: ${error.message}`);
  return (data as { id: string }).id;
}

async function entrar(ctx: BrowserContext, j: Jefatura) {
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|proteger)$/);
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/hoy$/);
  }
  return page;
}

async function ficha(page: Page, estanciaId: string, nombre: string) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  const f = page
    .getByRole("complementary", { name: nombre })
    .or(page.getByRole("region", { name: nombre, exact: true }));
  // La ficha (inspector en escritorio, hoja empujada en el teléfono) se pinta en el cliente, al
  // hidratar: el servidor entrega el censo y la ficha entra después. En CI, WebKit con 2 vCPU y
  // tres trabajadores puede tardar más de los 5 s por omisión en hidratar la página (la prueba
  // fallaba aquí con "element(s) not found" y pasaba al reintento). Se espera a que el documento
  // termine de cargar y se le da a la hidratación un margen propio; la aserción no cambia.
  await page.waitForLoadState("load");
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

test("protocolo siempre a la vista: palomear lo deja hecho con fecha y quién; foto después desde el renglón hecho", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Historial";
  const { j, estanciaId } = await servicio(nombre);
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await entrar(ctx, j);
  let f = await ficha(page, estanciaId, nombre);
  const protocolo = f.getByRole("region", { name: "Protocolo prequirúrgico" });
  await expect(
    protocolo.getByRole("button", { name: "Imprimir solicitud: Electrocardiograma" }),
  ).toBeVisible();

  // Se pide (sin hoja de Argus) y se recaba con «Ya está» (0401): queda en su lugar, hecho,
  // apagado y con palomita.
  await protocolo.getByRole("button", { name: "Imprimir solicitud: Electrocardiograma" }).click();
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · 4-30-200/ });
  await hoja.getByRole("button", { name: "Ya la entregué sin imprimir" }).click();
  await expect(hoja).toBeHidden({ timeout: 15_000 });
  await protocolo
    .getByRole("button", { name: "Cerrar: Recabar electrocardiograma" })
    .click({ timeout: 15_000 });
  await page
    .getByRole("dialog", { name: "Recabar electrocardiograma" })
    .getByRole("button", { name: "Ya está" })
    .click();
  const hecho = protocolo.getByRole("button", { name: "Ver: Electrocardiograma" });
  await expect(hecho).toBeVisible();
  // En la ficha solo la fecha; quién lo hizo y cuánto tardó van en el detalle.
  await expect(hecho).toContainText(/Hecho \d+ \w+/, { timeout: 15_000 });
  await expect(hecho).not.toContainText("Residente");
  await expect(hecho).not.toContainText("tardó");
  await expect(
    protocolo.getByRole("button", { name: "Cerrar: Recabar electrocardiograma" }),
  ).toHaveCount(0);

  // Otro día (recargar no lo pierde): el renglón sigue.
  f = await ficha(page, estanciaId, nombre);
  await f
    .getByRole("region", { name: "Protocolo prequirúrgico" })
    .getByRole("button", { name: "Ver: Electrocardiograma" })
    .click();
  const detalle = page.getByRole("dialog", { name: "Electrocardiograma" });
  await expect(detalle.getByText("Hecho", { exact: true })).toBeVisible();
  // Nacimiento y cierre exactos; quién lo hizo.
  await expect(detalle.getByText("Nació")).toBeVisible();
  // t1: «Lo pidió» y «Lo hizo» (antes «Quién»).
  await expect(detalle.getByText("Lo hizo")).toBeVisible();
  await expect(detalle.getByText("Sin foto")).toBeVisible();
  // Agregar la foto después: cámara → recorte → PDF ligado al pendiente.
  const espera = page.waitForEvent("filechooser");
  await detalle.getByRole("button", { name: "Agregar foto" }).click();
  await (
    await espera
  ).setFiles({ name: "ecg.jpg", mimeType: "image/jpeg", buffer: await fotoDeHoja(page) });
  await usarRecorte(page, { detectada: true });
  await expect(detalle.getByRole("button", { name: /^Ver foto: Electrocardiograma/ })).toBeVisible({
    timeout: 20_000,
  });
  await expect(detalle.getByRole("button", { name: "Agregar otra foto" })).toBeVisible();
  const { data: ecg } = await bd()
    .from("pendientes")
    .select("id, estado, cerrado_por")
    .eq("estancia_id", estanciaId)
    .eq("tipo", "ecg")
    .single();
  expect(ecg?.estado).toBe("resuelto");
  const { data: adj } = await bd()
    .from("adjuntos")
    .select("archivo_id, pendiente_id")
    .eq("estancia_id", estanciaId)
    .single();
  expect(adj?.pendiente_id).toBe(ecg?.id);
  const { data: a } = await bd()
    .from("archivos")
    .select("bucket, ruta")
    .eq("id", adj!.archivo_id)
    .single();
  const { data: blob } = await bd().storage.from(a!.bucket).download(a!.ruta);
  const pdf = Buffer.from(await blob!.arrayBuffer());
  expect(jpegDePdf(pdf).length).toBeGreaterThan(1000);
  await pdfSinMargen(page, pdf);

  // Hoy en el piso no cambia: sigue mostrando solo lo pendiente (el ECG ya no está).
  await page.goto("/hoy");
  await abrirSeccion(page, "pendientes");
  await expect(page.getByRole("button", { name: /^Electrocardiograma: / })).toHaveCount(0);
  await ctx.close();
});

test("otros pendientes: salen de la lista al resolverse, viven en su historial por día; Deshacer con sus reglas", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Otros";
  const { j, dispositivo, estanciaId } = await servicio(nombre);
  const viejo = await otro(dispositivo, estanciaId, "Llamar a familiar");
  await resolver(dispositivo, viejo);
  await otro(dispositivo, estanciaId, "Pedir cita de rehabilitación");
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await entrar(ctx, j);
  const f = await ficha(page, estanciaId, nombre);
  const lista = f.getByRole("region", { name: /^Pendientes · / });
  await expect(
    lista.getByRole("button", { name: "Resolver: Pedir cita de rehabilitación" }),
  ).toBeVisible();
  await expect(lista.getByRole("button", { name: "Resolver: Llamar a familiar" })).toHaveCount(0);
  // Se resuelve aquí diciendo cómo (0401): sale de la lista activa.
  await lista.getByRole("button", { name: "Resolver: Pedir cita de rehabilitación" }).click();
  const como = page.getByRole("dialog", { name: "¿Quedó hecho?" });
  await como.getByRole("button", { name: "Hecho, sin novedad" }).click();
  await como.getByRole("button", { name: "Hecho", exact: true }).click();
  await expect(
    lista.getByRole("button", { name: "Resolver: Pedir cita de rehabilitación" }),
  ).toHaveCount(0);
  await expect(lista.getByRole("button", { name: /^Otros pendientes completados/ })).toContainText(
    "2",
    {
      timeout: 15_000,
    },
  );
  await lista.getByRole("button", { name: /^Otros pendientes completados/ }).click();
  const historial = page.getByRole("dialog", { name: "Otros pendientes completados" });
  // t1: arriba va «Desde el último pase» con lo cerrado desde entonces; la lista por día, después.
  await expect(historial.locator("[data-desde-el-pase]")).toContainText("Llamar a familiar");
  await expect(
    historial.getByRole("button", { name: "Ver: Llamar a familiar" }).last(),
  ).toBeVisible();
  // En el historial, lo hecho dice cuánto tardó.
  await expect(
    historial.getByRole("button", { name: "Ver: Llamar a familiar" }).last(),
  ).toContainText("tardó");
  await expect(
    historial.getByRole("button", { name: "Ver: Pedir cita de rehabilitación" }).last(),
  ).toBeVisible();
  // Agrupado por día: un encabezado con la fecha de hoy.
  await expect(historial.getByRole("heading")).not.toHaveCount(0);
  // Detalle y Deshacer (quien lo cerró, dentro de 10 min): vuelve a la lista activa.
  await historial.getByRole("button", { name: "Ver: Pedir cita de rehabilitación" }).last().click();
  const detalle = page.getByRole("dialog", { name: "Pedir cita de rehabilitación" });
  // t1: «Lo pidió» y «Lo hizo» (antes «Quién»).
  await expect(detalle.getByText("Lo hizo")).toBeVisible();
  await expect(detalle.getByRole("button", { name: "Agregar foto" })).toHaveCount(0);
  await detalle.getByRole("button", { name: "Deshacer" }).click();
  await expect(detalle).toBeHidden();
  await expect
    .poll(async () => (await abiertos(estanciaId)).some((x) => x.tipo === "otro"))
    .toBe(true);
  await ctx.close();
});

test("radiografías: la de la lesión es renglón del protocolo (pendiente aunque el ingreso la anote); la de control nace al operar y se queda como resultado de la cirugía", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Radiografias";
  const { j, estanciaId } = await servicio(nombre);
  // Cirugía realizada de esta estancia (lo que registra quirófano): nace la Rx de control.
  psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id, estado,
          diagnostico_cie10, cerrada_por, entrada_quirofano, salida_quirofano, sangrado_ml)
        select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', e.medico_tratante_id, 'realizada', 'S72.0',
               e.medico_tratante_id, now() - interval '3 hours', now() - interval '2 hours', 50
          from public.estancias e where e.id = '${estanciaId}'`);
  expect(
    psql(`select count(*) from public.pendientes where estancia_id = '${estanciaId}' and tipo = 'rx_control'
                 and estado = 'abierto' and origen = 'regla'`),
  ).toBe("1");
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await entrar(ctx, j);
  const f = await ficha(page, estanciaId, nombre);
  // Radiografía de la lesión en el protocolo, entre ECG y tele de tórax, con su antigüedad.
  const protocolo = f.getByRole("region", { name: "Protocolo prequirúrgico" });
  // El orden definitivo llega con el historial (se lee después de pintar la ficha; mientras,
  // los abiertos van en el orden del censo): se espera a que el orden sea el del protocolo.
  const orden = async () => {
    const nombres = await protocolo
      .getByRole("button")
      .evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label") ?? ""));
    const i = (t: string) => nombres.findIndex((n) => n.endsWith(t));
    return [i("Electrocardiograma"), i("Radiografía de la lesión"), i("Tele de tórax")];
  };
  await expect
    .poll(async () => {
      const [ecg, rx, tele] = await orden();
      return ecg >= 0 && ecg < rx && rx < tele;
    })
    .toBe(true);
  await expect(
    protocolo.getByRole("button", { name: "Imprimir solicitud: Radiografía de la lesión" }),
  ).toContainText(/hace (un momento|\d+ (min|h))/);
  // Resultado de la cirugía: la Rx de control con su foto.
  const resultado = f.getByRole("region", { name: "Resultado de la cirugía" });
  await expect(
    resultado.getByRole("button", { name: "Imprimir solicitud: Estudio de imagen" }),
  ).toBeVisible();
  await expect(
    resultado.getByRole("button", { name: "Tomar foto: Estudio de imagen" }),
  ).toBeVisible();
  await expect(f.getByRole("region", { name: /^Pendientes · / })).not.toContainText(
    "Estudio de imagen",
  );
  await captura(page, "05-resultado-cirugia-pendiente");
  // Se pide y se recaba (0401): se queda en su bloque, hecha (no se va a "Otros pendientes
  // completados").
  await resultado.getByRole("button", { name: "Imprimir solicitud: Estudio de imagen" }).click();
  const hojaRx = page.getByRole("dialog", { name: /Imprimir solicitud · Laboratorio y rayos X/ });
  await hojaRx.getByRole("button", { name: "Ya la entregué sin imprimir" }).click();
  await expect(hojaRx).toBeHidden({ timeout: 15_000 });
  await resultado
    .getByRole("button", { name: "Cerrar: Recabar estudio de imagen" })
    .click({ timeout: 15_000 });
  await page
    .getByRole("dialog", { name: "Recabar estudio de imagen" })
    .getByRole("button", { name: "Ya está" })
    .click();
  await expect(resultado.getByRole("button", { name: "Ver: Estudio de imagen" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(f.getByRole("button", { name: /^Otros pendientes completados/ })).toHaveCount(0);
  // Foto después, desde el bloque: estudio completo, ligado.
  const foto = await fotoDeHoja(page);
  const espera = page.waitForEvent("filechooser");
  await resultado.getByRole("button", { name: "Tomar foto: Estudio de imagen" }).click();
  await (await espera).setFiles({ name: "rx.jpg", mimeType: "image/jpeg", buffer: foto });
  const tarjeta = page.getByRole("dialog", { name: "Agregar estudio" });
  await expect(tarjeta.getByText("Foto completa.", { exact: false })).toBeVisible({
    timeout: 20_000,
  });
  await tarjeta.getByRole("button", { name: "Guardar estudio" }).click();
  await expect(tarjeta).toBeHidden({ timeout: 20_000 });
  await expect(resultado.getByRole("button", { name: "Ver foto: Estudio de imagen" })).toBeVisible({
    timeout: 15_000,
  });
  await captura(page, "06-resultado-cirugia-hecha-con-foto");
  // Hoy en el piso: la de la lesión pendiente, con su antigüedad discreta.
  await page.goto("/hoy");
  await abrirSeccion(page, "pendientes");
  await page.getByRole("button", { name: /^Rayos X: \d/ }).click();
  const lista = page.getByRole("dialog", { name: /Rayos X pendientes/ });
  await expect(
    lista.locator("li", { hasText: "Radiografía de la lesión" }).locator("[data-antiguedad]"),
  ).toHaveText(/hace /);
  await ctx.close();
});

for (const ancho of [390, 1440] as const) {
  for (const tema of ["light", "dark"] as const) {
    test(`capturas del historial · ${ancho} · ${tema}`, async ({ browser }) => {
      test.skip(!CAPTURAS, "Solo con CAPTURAS_FOTOS=1");
      const nombre = `Paciente Prueba Captura ${ancho}`;
      const { j, dispositivo, estanciaId } = await servicio(nombre);
      const ctx = await browser.newContext({
        ...(ancho === 390 ? devices["iPhone 13"] : {}),
        viewport: ancho === 390 ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        colorScheme: tema,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      const sufijo = `${ancho}-${tema === "light" ? "claro" : "oscuro"}`;
      // Parcial: ECG y labs hechos; otros dos resueltos y uno abierto (antes de entrar: el
      // enlace del navegador cierra la sesión de siembra).
      const ps = await abiertos(estanciaId);
      for (const t of ["ecg", "labs_prequirurgicos"]) {
        const x = ps.find((y) => y.tipo === t);
        if (x) await resolver(dispositivo, x.id);
      }
      await resolver(dispositivo, await otro(dispositivo, estanciaId, "Llamar a familiar"));
      await resolver(
        dispositivo,
        await otro(dispositivo, estanciaId, "Solicitar interconsulta a Medicina Interna"),
      );
      await otro(dispositivo, estanciaId, "Pedir cita de rehabilitación");
      // Operado: su radiografía de control nace sola (resultado de la cirugía).
      psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id,
              estado, diagnostico_cie10, cerrada_por, entrada_quirofano, salida_quirofano, sangrado_ml)
            select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', e.medico_tratante_id, 'realizada', 'S72.0',
                   e.medico_tratante_id, now() - interval '3 hours', now() - interval '2 hours', 50
              from public.estancias e where e.id = '${estanciaId}'`);
      const page = await entrar(ctx, j);
      let f = await ficha(page, estanciaId, nombre);
      await expect(f.getByRole("button", { name: "Ver: Electrocardiograma" })).toBeVisible();
      await f.getByRole("region", { name: "Protocolo prequirúrgico" }).scrollIntoViewIfNeeded();
      await captura(page, `01-protocolo-parcial-${sufijo}`);
      await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
      await captura(page, `02-otros-completados-${sufijo}`);
      const otros = page.getByRole("dialog", { name: "Otros pendientes completados" });
      await otros.getByRole("button", { name: "Cerrar" }).click();
      await expect(otros).toBeHidden();
      await f.getByRole("button", { name: "Ver: Electrocardiograma" }).click();
      await expect(page.getByRole("dialog", { name: "Electrocardiograma" })).toBeVisible();
      await captura(page, `03-renglon-hecho-agregar-foto-${sufijo}`);
      const det = page.getByRole("dialog", { name: "Electrocardiograma" });
      await det.getByRole("button", { name: "Cerrar" }).click();
      await expect(det).toBeHidden();
      // Completo: todo el protocolo resuelto con un toque por renglón.
      const prot = f.getByRole("region", { name: "Protocolo prequirúrgico" });
      for (let i = 0; i < 10; i++) {
        const siguiente = prot.getByRole("button", { name: /^Resolver: / }).first();
        if (!(await siguiente.count())) break;
        await siguiente.click();
        await page.waitForTimeout(700);
      }
      await page.waitForTimeout(1500);
      f = await ficha(page, estanciaId, nombre);
      await expect(f.getByRole("region", { name: "Protocolo prequirúrgico" })).toContainText(
        "Completo",
      );
      await f.getByRole("region", { name: "Protocolo prequirúrgico" }).scrollIntoViewIfNeeded();
      await captura(page, `04-protocolo-completo-${sufijo}`);
      await f.getByRole("region", { name: "Resultado de la cirugía" }).scrollIntoViewIfNeeded();
      await captura(page, `05-resultado-cirugia-${sufijo}`);
      // Hoy en el piso: la antigüedad, discreta, en la línea secundaria.
      await page.goto("/hoy");
      await abrirSeccion(page, "pendientes");
      await page.getByRole("button", { name: /^Rayos X: \d/ }).click();
      await expect(page.getByRole("dialog", { name: /Rayos X pendientes/ })).toBeVisible();
      await captura(page, `06-hoy-antiguedad-${sufijo}`);
      await ctx.close();
    });
  }
}
