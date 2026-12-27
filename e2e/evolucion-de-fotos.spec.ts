import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { pdfDeJpegs } from "../src/lib/archivos/pdf-fotos";
import { nssFicticio } from "./apoyo/censo";
import {
  clienteDePruebas,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { dedosEn, puntoDe } from "./apoyo/dedos";
import { abrirBloque } from "./apoyo/tarjeta";

/**
 * f1 · Evolución de fotos (Ángel, 6 dic: «los pendientes que requieren una foto diaria, ¿cómo se
 * mostrará el historial de varias fotos? y con el límite de 60 MB por paciente, ¿para cuántas fotos
 * tiene espacio?» y «estas modificaciones también deberían aplicar a los pendientes que se les
 * agregue foto»). Un paciente ficticio con:
 *   - una curación diaria con foto de cinco días: día 1 y 2 con foto, día 3 sin foto (no se hizo),
 *     día 4 con dos fotos y el día 5 (hoy) aún sin foto;
 *   - un electrocardiograma suelto con dos fotos.
 * Se comprueba: la línea de la ficha («4 fotos · falta la de hoy · Ver evolución»), la serie en UN
 * renglón de los completados, la tira con su hueco, el visor (anterior/siguiente con flechas,
 * teclado y deslizando) y comparar dos; el ECG con el mismo visor; el medidor de espacio y el aviso
 * anticipado. Las «fotos» son dibujos generados aquí (no hay imágenes reales).
 *
 * Los días de la serie se generan con el generador de la base (app.series_al_dia_en) en instantes
 * siguientes y después se recorren cuatro días hacia atrás: nada depende de la hora del día.
 * Capturas a 390 px y escritorio, claro y oscuro, en docs/estado/reportes/f1-capturas/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 300_000 });

const RAIZ = resolve("docs/estado/reportes/f1-capturas");
const bd = () => clienteDePruebas();
type Dispositivo = Awaited<ReturnType<typeof dispositivoDe>>;
const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error("id inválido");
  return v;
};

function sinError<T>(r: { data: T; error: { message: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.message}`);
  return r.data;
}

/** Un dibujo de herida que cierra con los días (n = 1…6). Ficticio. */
async function fotoFicticia(page: Page, n: number): Promise<Buffer> {
  const b64 = await page.evaluate((n) => {
    const c = document.createElement("canvas");
    c.width = 900;
    c.height = 1200;
    const g = c.getContext("2d")!;
    const fondo = g.createLinearGradient(0, 0, 900, 1200);
    fondo.addColorStop(0, "#d9b9a4");
    fondo.addColorStop(1, "#c79a86");
    g.fillStyle = fondo;
    g.fillRect(0, 0, 900, 1200);
    g.save();
    g.translate(450, 600);
    g.rotate(-0.14);
    g.fillStyle = `rgba(170,60,60,${0.5 - n * 0.07})`;
    g.beginPath();
    g.ellipse(0, 0, 300, 70 - n * 8, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = `rgb(${130 + n * 9},${30 + n * 14},${40 + n * 12})`;
    g.beginPath();
    g.ellipse(0, 0, 250, 30 - n * 4, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(60,30,30,.55)";
    g.lineWidth = 5;
    for (let x = -210; x <= 210; x += 42) {
      g.beginPath();
      g.moveTo(x, -45);
      g.lineTo(x + 6, 45);
      g.stroke();
    }
    g.restore();
    g.fillStyle = "rgba(0,0,0,.55)";
    g.font = "bold 44px sans-serif";
    g.fillText(`Ficticia ${n}`, 40, 1150);
    return c.toDataURL("image/jpeg", 0.85).split(",")[1];
  }, n);
  return Buffer.from(b64, "base64");
}

/** Sube una foto ligada a un pendiente, como la semilla (la app la confirma con su hash). */
async function subirFoto(
  d: Dispositivo,
  estanciaId: string,
  pendienteId: string,
  jpeg: Buffer,
  documento?: string,
) {
  // Como la app: la foto de un pendiente de documento se guarda como PDF de una hoja.
  const archivo = documento ? Buffer.from(pdfDeJpegs([{ bytes: jpeg }])) : jpeg;
  const mime = documento ? "application/pdf" : "image/jpeg";
  const reserva = sinError(
    await d.schema("app").rpc("fn_reservar_adjunto", {
      p_estancia: estanciaId,
      p_mime: mime,
      p_bytes: archivo.length,
      p_pendiente: pendienteId,
      // El ECG va como documento con su título (0135); la curación de la serie, como estudio.
      ...(documento
        ? { p_tipo: "documento", p_titulo: documento, p_paginas: 1 }
        : { p_tipo: "estudio", p_modalidad: "otro" }),
    } as never),
    "reserva",
  ) as unknown as { archivo_id: string; bucket: string; ruta: string };
  const subida = await bd()
    .storage.from(reserva.bucket)
    .upload(reserva.ruta, archivo, { contentType: mime, upsert: true });
  if (subida.error) throw new Error(`subida: ${subida.error.message}`);
  sinError(
    await bd()
      .from("archivos")
      .update({
        subido_en: new Date().toISOString(),
        sha256: `\\x${createHash("sha256").update(archivo).digest("hex")}`,
      } as never)
      .eq("id", reserva.archivo_id)
      .select("id"),
    "confirmar",
  );
  return reserva.archivo_id;
}

interface Escena {
  j: Jefatura;
  estanciaId: string;
  paciente: string;
  serieId: string;
}

const vuelta = (serieId: string, n: number, campo = "pendiente_id") =>
  psql(
    `select ${campo} from public.pendiente_serie_vueltas where serie_id = '${uuid(serieId)}' and numero = ${n}`,
  );

async function escena(page: Page): Promise<Escena> {
  const paciente = `Paciente Prueba Fotos ${Math.random().toString(16).slice(2, 6)}`;
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const ingreso = sinError(
    await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: paciente,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1980OR",
      p_diagnostico_cie10: "S72.1",
      p_diagnostico_texto: "Fractura de prueba",
      p_lado: "izquierdo",
      p_cama: "F1-1",
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_requiere_protocolo: false,
    } as never),
    "ingreso",
  ) as unknown as { estancia_id: string };
  const estanciaId = ingreso.estancia_id;

  // La curación diaria con foto.
  const serie = sinError(
    await d.schema("app").rpc("fn_serie_crear", {
      p_estancia: estanciaId,
      p_tipo: "curacion",
      p_frecuencia: "diario",
      p_exige_foto: true,
      p_clave: randomUUID(),
    } as never),
    "serie",
  ) as unknown as { serie_id: string; pendiente_id: string };
  const serieId = serie.serie_id;
  const hecho = async (pendiente: string, nota: string) =>
    sinError(
      await d.schema("app").rpc("fn_decidir_pendiente", {
        p_pendiente: pendiente,
        p_decision: "hecho",
        p_nota: nota,
      } as never),
      "hecho",
    );
  // Día 1.
  await subirFoto(d, estanciaId, serie.pendiente_id, await fotoFicticia(page, 1));
  await hecho(serie.pendiente_id, "Eritema perilesional");
  const t0 = vuelta(serieId, 1, "periodo_hasta");
  // El generador de la base, como si ya fuera ese momento (después del fin del día 1).
  const alDia = (despues: string) =>
    psql(
      `select app.series_al_dia_en('${uuid(j.servicioId)}', '${t0}'::timestamptz + interval '${despues}')`,
    );
  // Día 2 (nace al pasar el día 1): con foto.
  alDia("5 minutes");
  const v2 = vuelta(serieId, 2);
  await subirFoto(d, estanciaId, v2, await fotoFicticia(page, 2));
  await hecho(v2, "Escasa secreción serosa");
  // Día 3: pasa sin foto (no se hizo) y nace el 4.
  alDia("1 day 5 minutes");
  alDia("2 days 5 minutes");
  // Día 4: dos fotos.
  const v4 = vuelta(serieId, 4);
  await subirFoto(d, estanciaId, v4, await fotoFicticia(page, 4));
  await subirFoto(d, estanciaId, v4, await fotoFicticia(page, 5));
  await hecho(v4, "Bordes afrontados, sin secreción");
  // Día 5: nace la vigente.
  alDia("3 days 5 minutes");

  // Cuatro días atrás: el día 5 queda hoy. Cada foto y cada cierre, a media mañana de su día.
  psql(`begin;
    set local session_replication_role = replica;
    update public.pendiente_serie_vueltas
       set periodo_desde = periodo_desde - interval '4 days',
           periodo_hasta = periodo_hasta - interval '4 days',
           creado_en = periodo_desde - interval '4 days',
           cerrada_en = case when resultado = 'no_realizada' then periodo_hasta - interval '4 days'
                             when resultado is not null then periodo_desde - interval '4 days' + interval '2 hours 12 minutes' end
     where serie_id = '${uuid(serieId)}';
    update public.pendientes p
       set creado_en = v.periodo_desde, nacio_en = v.periodo_desde, proceso_desde = v.periodo_desde,
           cerrado_en = case when p.cerrado_en is not null then v.cerrada_en end
      from public.pendiente_serie_vueltas v
     where v.serie_id = '${uuid(serieId)}' and v.pendiente_id = p.id;
    update public.archivos a
       set subido_en = v.periodo_desde + interval '2 hours' + (row_number * interval '8 minutes'),
           creado_en = v.periodo_desde + interval '2 hours'
      from (select j.archivo_id, v.periodo_desde,
                   row_number() over (partition by v.id order by j.creado_en, j.id) as row_number
              from public.adjuntos j
              join public.pendiente_serie_vueltas v on v.pendiente_id = j.pendiente_id
             where v.serie_id = '${uuid(serieId)}') v
     where a.id = v.archivo_id;
    update public.adjuntos j
       set creado_en = a.subido_en, fecha = (a.subido_en at time zone 'UTC')::date
      from public.archivos a
     where a.id = j.archivo_id and j.estancia_id = '${uuid(estanciaId)}';
    update public.pendiente_series
       set creada_en = creada_en - interval '4 days', vigente_desde = vigente_desde - interval '4 days',
           ancla = ancla - 4
     where id = '${uuid(serieId)}';
    update public.estancias set ingreso_en = ingreso_en - interval '4 days'
     where id = '${uuid(estanciaId)}';
    commit;`);

  // El ECG suelto con dos fotos (el mismo visor).
  const ecg = sinError(
    await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: "ecg",
    } as never),
    "ecg",
  ) as unknown as { id: string };
  await subirFoto(d, estanciaId, ecg.id, await fotoFicticia(page, 3), "Electrocardiograma");
  await subirFoto(d, estanciaId, ecg.id, await fotoFicticia(page, 6), "Electrocardiograma");
  sinError(
    await d.schema("app").rpc("fn_resolver_pendiente", { p_pendiente: ecg.id } as never),
    "resolver ecg",
  );
  return { j, estanciaId, paciente, serieId };
}

async function entrar(
  browser: Browser,
  j: Jefatura,
  opciones: { ancho: number; alto: number; oscuro?: boolean },
) {
  const telefono = opciones.ancho < 600;
  const ctx = await browser.newContext({
    viewport: { width: opciones.ancho, height: opciones.alto },
    deviceScaleFactor: 2,
    isMobile: telefono,
    hasTouch: telefono,
    colorScheme: opciones.oscuro ? "dark" : "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/hoy$/);
  }
  return page;
}

async function ficha(page: Page, e: Escena) {
  await page.goto(`/censo?paciente=${e.estanciaId}`);
  await page.waitForLoadState("load");
  const f = page.getByRole("dialog", { name: e.paciente, exact: true });
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

async function captura(page: Page, nombre: string) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

const visor = (page: Page) => page.locator("dialog[data-visor-fotos][open]");
const comparar = (page: Page) => page.locator("dialog[data-comparar-fotos][open]");

async function abrirCompletados(page: Page, f: Locator) {
  await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
  const lista = page.getByRole("dialog", { name: "Otros pendientes completados" });
  await expect(lista).toBeVisible();
  return lista;
}

async function abrirEstudios(f: Locator) {
  await abrirBloque(f, "estudios");
}

test("la serie con foto: ficha, un renglón en completados, tira con hueco, visor y comparar", async ({
  browser,
}) => {
  const semilla = await browser.newPage();
  const e = await escena(semilla);
  await semilla.close();
  const page = await entrar(browser, e.j, { ancho: 390, alto: 844 });
  let f = await ficha(page, e);

  // 1. Ficha: la vuelta de hoy dice cuántas fotos lleva y que falta la de hoy.
  const linea = f.locator(`[data-linea-serie="${e.serieId}"]`);
  await expect(linea).toContainText("4 fotos");
  await expect(linea.locator("[data-falta-foto]")).toHaveText(/falta la de hoy/);
  await captura(page, "01-ficha-telefono-390-claro");

  // 2. Completados: la serie es UN renglón (no uno por día), con sus miniaturas y «+1».
  const lista = await abrirCompletados(page, f);
  // (Como todo completado: una vez en «Desde el último pase», porque el día 4 se cerró ayer, y una
  // vez en su día; antes eran cuatro renglones por día más los de «Desde el último pase».)
  const fila = lista.locator(`[data-fila-serie="${e.serieId}"]`);
  await expect(fila).toHaveCount(2);
  await expect(lista.locator(`[data-desde-el-pase] [data-fila-serie="${e.serieId}"]`)).toHaveCount(
    1,
  );
  await expect(lista.getByRole("button", { name: /^Ver: .*Curación/ })).toHaveCount(0);
  const renglonSerie = lista
    .getByRole("button", { name: /^Ver la evolución: Curación.* · diaria/ })
    .last();
  await expect(renglonSerie).toContainText("3 de 4 días con foto · última ayer");
  await expect(renglonSerie.locator("[data-miniatura='lista']")).toHaveCount(3, {
    timeout: 20_000,
  });
  await expect(renglonSerie).toContainText("+1");
  await captura(page, "02-completados-telefono-390-claro");

  // 3. La evolución: en orden, «Día N», el día sin foto como hueco y la de hoy «Falta».
  await renglonSerie.click();
  const hoja = page
    .locator("dialog[open]:not([data-tarjeta-paciente])")
    .filter({ has: page.locator("[data-evolucion]") });
  await expect(hoja).toBeVisible();
  const tira = hoja.locator("[data-tira-fotos] button");
  await expect(tira).toHaveCount(6);
  await expect(tira.nth(0)).toContainText("Día 1");
  await expect(tira.nth(2).locator("[data-hueco='sin_foto']")).toHaveText("Sin foto");
  await expect(tira.nth(5).locator("[data-hueco='falta']")).toHaveText("Falta");
  await expect(tira.nth(5)).toContainText("hoy");
  // Lo elegido por omisión: la última foto, con su hora, quién y la nota.
  await expect(hoja.locator("[data-elegido-titulo]")).toContainText("Día 4");
  await expect(hoja.locator("[data-elegido-detalle]")).toContainText("«Bordes afrontados");
  // Cada miniatura se abre al verse (a 390 px la tira abre en lo último; el día 1 queda fuera).
  await expect(hoja.locator("[data-tira-fotos] [data-miniatura='lista']")).toHaveCount(3, {
    timeout: 20_000,
  });
  await captura(page, "03-evolucion-telefono-390-claro");
  await tira.nth(0).scrollIntoViewIfNeeded();
  await expect(hoja.locator("[data-tira-fotos] [data-miniatura='lista']")).toHaveCount(4, {
    timeout: 20_000,
  });
  // El hueco dice por qué no hay foto.
  await tira.nth(2).click();
  await expect(hoja.locator("[data-elegido-detalle]")).toContainText("No se hizo");

  // 4. En grande: 4 de 4; anterior y siguiente sin cerrar (botón, teclado y deslizando).
  await hoja.getByRole("button", { name: "Ver en grande" }).click();
  await expect(visor(page)).toBeVisible();
  const posicion = visor(page).locator("[data-visor-posicion]");
  await expect(posicion).toHaveText("4 de 4");
  await expect(visor(page).locator("img[data-foto-visor='lista']")).toBeVisible({
    timeout: 20_000,
  });
  await captura(page, "04-visor-telefono-390-claro");
  await visor(page).getByRole("button", { name: "Anterior" }).click();
  await expect(posicion).toHaveText("3 de 4");
  await expect(visor(page).locator("[data-visor-titulo]")).toHaveText(/^Día 4/);
  await page.keyboard.press("ArrowLeft");
  await expect(posicion).toHaveText("2 de 4");
  await expect(visor(page).locator("[data-visor-titulo]")).toHaveText(/^Día 2/);
  // Deslizar a la izquierda: la siguiente.
  const vista = visor(page).locator("[data-visor-vista]");
  const caja = (await vista.boundingBox())!;
  const y = caja.y + caja.height / 2;
  await page.mouse.move(caja.x + caja.width * 0.8, y);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(caja.x + caja.width * (0.8 - k * 0.08), y);
  await page.mouse.up();
  await expect(posicion).toHaveText("3 de 4");
  // Los puntos marcan también los días sin foto.
  await visor(page).getByRole("button", { name: "Cerrar" }).click();
  await expect(visor(page)).toHaveCount(0);

  // 5. Comparar: primera contra última; cada lado se cambia.
  await hoja.getByRole("button", { name: "Comparar dos" }).click();
  await expect(comparar(page)).toBeVisible();
  await expect(comparar(page).locator("[data-comparar-figura='izquierda']")).toContainText("Día 1");
  await expect(comparar(page).locator("[data-comparar-figura='derecha']")).toContainText("Día 4");
  await expect(comparar(page).locator("img[data-foto-comparar]")).toHaveCount(2, {
    timeout: 20_000,
  });
  await captura(page, "05-comparar-telefono-390-claro");
  await comparar(page).locator("[data-comparar-lado='izquierda']").selectOption({ index: 1 });
  await expect(comparar(page).locator("[data-comparar-figura='izquierda']")).toContainText("Día 2");
  await comparar(page).getByRole("button", { name: "Cerrar" }).click();
  await expect(comparar(page)).toHaveCount(0);
  await hoja.getByRole("button", { name: "Cerrar" }).first().click();
  await expect(hoja).toBeHidden();

  // 6. El ECG suelto con dos fotos: el mismo visor y comparar, desde su detalle.
  await lista
    .getByRole("button", { name: /^Ver: Electrocardiograma/ })
    .first()
    .click();
  const detalle = page.getByRole("dialog").filter({ hasText: "Lo pidió" }).last();
  await expect(detalle.locator("[data-foto-grande='lista']")).toBeVisible({ timeout: 20_000 });
  await expect(detalle.locator("[data-tira-fotos] button")).toHaveCount(2);
  await expect(detalle.getByRole("button", { name: "Comparar dos" })).toBeVisible();
  await captura(page, "06-suelto-telefono-390-claro");
  await detalle
    .getByRole("button", { name: /^Ver foto: / })
    .first()
    .click();
  await expect(visor(page)).toBeVisible();
  // La lista del detalle va de la más reciente a la más antigua: abre la 2 de 2.
  await expect(visor(page).locator("[data-visor-posicion]")).toHaveText("2 de 2");
  await visor(page).getByRole("button", { name: "Anterior" }).click();
  await expect(visor(page).locator("[data-visor-posicion]")).toHaveText("1 de 2");
  await page.keyboard.press("ArrowRight");
  await expect(visor(page).locator("[data-visor-posicion]")).toHaveText("2 de 2");
  await visor(page).getByRole("button", { name: "Cerrar" }).click();
  await detalle.getByRole("button", { name: "Comparar dos" }).click();
  await expect(comparar(page).locator("img[data-foto-comparar]")).toHaveCount(2, {
    timeout: 20_000,
  });
  await comparar(page).getByRole("button", { name: "Cerrar" }).click();

  // 7. Espacio: «6 de 150 archivos» y para cuántas fotos alcanza.
  f = await ficha(page, e);
  await abrirEstudios(f);
  const espacio = f.locator("[data-espacio-adjuntos]");
  await expect(espacio).toContainText("6 de 150 archivos");
  await expect(espacio.locator("[data-espacio-texto]")).toContainText(
    /de 60 MB · alcanza para unas 140 fotos más/,
  );
  await expect(espacio.locator("[data-espacio-aviso]")).toHaveCount(0);
  await espacio.scrollIntoViewIfNeeded();
  await captura(page, "07-espacio-telefono-390-claro");
  // Con 15 por internamiento quedan 9: avisa con tiempo.
  psql(`update public.configuracion_servicio
           set banderas = jsonb_set(banderas, '{censo,adjuntos_max_por_estancia}', '15')
         where servicio_id = '${uuid(e.j.servicioId)}'`);
  f = await ficha(page, e);
  await abrirEstudios(f);
  await expect(f.locator("[data-espacio-aviso]")).toContainText(
    "Quedan 9 fotos" + "Avisa al jefe: puede ampliar el espacio",
  );
  await f.locator("[data-espacio-adjuntos]").scrollIntoViewIfNeeded();
  await captura(page, "08-espacio-aviso-telefono-390-claro");
  await page.context().close();
});

const porcentaje = (capa: Locator) => capa.locator("[data-porcentaje-zoom]");
/** Dónde y de qué tamaño se ve una foto. */
const verFoto = (l: Locator) =>
  l.evaluate((i) => {
    const r = i.getBoundingClientRect();
    return { x: r.x, y: r.y, ancho: r.width, alto: r.height };
  });

/** La evolución de la serie, abierta sobre la tarjeta. */
async function abrirEvolucion(page: Page, e: Escena) {
  const f = await ficha(page, e);
  await f.locator(`[data-linea-serie="${e.serieId}"]`).getByRole("button").first().click();
  const hoja = page
    .locator("dialog[open]:not([data-tarjeta-paciente])")
    .filter({ has: page.locator("[data-evolucion]") });
  await expect(hoja).toBeVisible();
  return { f, hoja };
}

test("zoom con los dedos (pedido 91): pellizcar, doble toque, mover, pasar de foto y bajar para cerrar", async ({
  browser,
}) => {
  const semilla = await browser.newPage();
  const e = await escena(semilla);
  await semilla.close();
  const page = await entrar(browser, e.j, { ancho: 390, alto: 844 });
  const { f, hoja } = await abrirEvolucion(page, e);
  const lugarHoja = () => verFoto(hoja.locator("[data-evolucion]"));
  await hoja.getByRole("button", { name: "Ver en grande" }).click();
  const v = visor(page);
  const foto = v.locator("img[data-foto-visor='lista']");
  await expect(foto).toBeVisible({ timeout: 20_000 });
  const atras = await lugarHoja();
  const vista = v.locator("[data-visor-vista]");
  const posicion = v.locator("[data-visor-posicion]");
  const dedos = await dedosEn(page);
  const quieta = async () => {
    let antes = "";
    await expect
      .poll(async () => {
        const ahora = JSON.stringify(await verFoto(foto));
        const igual = ahora === antes;
        antes = ahora;
        return igual;
      })
      .toBe(true);
    return verFoto(foto);
  };

  await test.step("pellizcar amplía hacia los dedos", async () => {
    const antes = await quieta();
    const p = await puntoDe(vista, 0.35, 0.45);
    await dedos.pellizcar(p, 80, 200);
    await expect(porcentaje(v)).toHaveText("250 %");
    const luego = await quieta();
    // El punto entre los dedos no se mueve (salvo lo que la orilla obligue: aquí, nada a lo alto).
    expect((p.y - luego.y) / luego.alto).toBeCloseTo((p.y - antes.y) / antes.alto, 2);
    expect((p.x - luego.x) / luego.ancho).toBeCloseTo((p.x - antes.x) / antes.ancho, 2);
  });

  await test.step("ampliada, un dedo la mueve y no cambia de foto ni cierra", async () => {
    const antes = await quieta();
    const p = await puntoDe(vista, 0.6, 0.4);
    await dedos.deslizar(p, { x: p.x - 60, y: p.y + 40 }, { quieto: true });
    const luego = await quieta();
    expect(luego.x - antes.x).toBeLessThan(-35);
    expect(luego.y - antes.y).toBeGreaterThan(20);
    await expect(posicion).toHaveText("4 de 4");
    // Lanzada, se detiene en la orilla: la foto siempre llena la vista a lo ancho.
    await dedos.deslizar(p, { x: p.x + 150, y: p.y }, { pasos: 4 });
    const caja = (await vista.boundingBox())!;
    expect((await quieta()).x).toBeLessThanOrEqual(caja.x + 1);
  });

  await test.step("doble toque: regresa a 100 % y vuelve a ampliar", async () => {
    await dedos.tocarDosVeces(await puntoDe(vista));
    await expect(porcentaje(v)).toHaveText("100 %");
    await page.waitForTimeout(400);
    await dedos.tocarDosVeces(await puntoDe(vista, 0.3, 0.5));
    await expect(porcentaje(v)).toHaveText("250 %");
    await v.getByRole("button", { name: "Regresar a 100 %" }).tap();
    await expect(porcentaje(v)).toHaveText("100 %");
    await quieta();
  });

  await test.step("sin ampliar, deslizar pasa de foto; el toque que sigue cuenta", async () => {
    const p = await puntoDe(vista, 0.3, 0.5);
    await dedos.deslizar(p, { x: p.x + 200, y: p.y });
    await expect(posicion).toHaveText("3 de 4");
    await v.getByRole("button", { name: "Siguiente" }).tap();
    await expect(posicion).toHaveText("4 de 4");
    await expect(foto).toBeVisible();
    await quieta();
  });

  await test.step("bajar poco regresa; bajar cierra solo la foto", async () => {
    const p = await puntoDe(vista, 0.5, 0.3);
    await dedos.deslizar(p, { x: p.x, y: p.y + 60 }, { quieto: true, soltar: false });
    expect(await v.evaluate((d) => getComputedStyle(d).backgroundColor)).toMatch(/0\.\d+\)$/);
    expect(await lugarHoja()).toEqual(atras);
    await dedos.manda("touchEnd", []);
    const regreso = await quieta();
    const caja = (await vista.boundingBox())!;
    expect(regreso.y).toBeGreaterThanOrEqual(caja.y - 1);
    await expect(v).toBeVisible();

    await dedos.deslizar(p, { x: p.x, y: p.y + 260 });
    await expect(v).toHaveCount(0);
    await expect(hoja).toBeVisible();
    await expect(f).toBeVisible();
    expect(await lugarHoja()).toEqual(atras);
    // Al volver a abrir, el negro está entero.
    await hoja.getByRole("button", { name: "Ver en grande" }).click();
    await expect(foto).toBeVisible();
    expect(await v.evaluate((d) => getComputedStyle(d).backgroundColor)).toBe("rgb(0, 0, 0)");
    await v.getByRole("button", { name: "Cerrar" }).tap();
    await expect(v).toHaveCount(0);
    await expect(hoja).toBeVisible();
  });

  await test.step("al comparar, las dos se mueven juntas", async () => {
    await hoja.getByRole("button", { name: "Comparar dos" }).click();
    const c = comparar(page);
    await expect(c.locator("img[data-foto-comparar]")).toHaveCount(2, { timeout: 20_000 });
    const izquierda = c.locator("[data-comparar-figura='izquierda'] img");
    const derecha = c.locator("[data-comparar-figura='derecha'] img");
    await dedos.pellizcar(await puntoDe(izquierda), 60, 150);
    await expect(porcentaje(c)).toHaveText("250 %");
    const p = await puntoDe(c.locator("[data-comparar-figura='derecha']"), 0.5, 0.4);
    await dedos.deslizar(p, { x: p.x - 40, y: p.y - 30 }, { quieto: true });
    await page.waitForTimeout(600);
    const giro = (l: Locator) =>
      l.evaluate((i) => (i.parentElement as HTMLElement).style.transform);
    expect(await giro(izquierda)).toMatch(/scale\(2\.5/);
    // El mismo lugar, salvo el redondeo de cada una.
    const numeros = (t: string) => (t.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    const [izq, der] = [numeros(await giro(izquierda)), numeros(await giro(derecha))];
    expect(der).toHaveLength(izq.length);
    for (const [i, n] of izq.entries()) expect(Math.abs(der[i] - n)).toBeLessThan(0.1);
    // Cambiar una foto regresa las dos a 100 %.
    await c.locator("[data-comparar-lado='izquierda']").selectOption({ index: 1 });
    await expect(porcentaje(c)).toHaveText("100 %");
    // Bajar el dedo aquí no cierra ni mueve la hoja de atrás.
    await dedos.deslizar(p, { x: p.x, y: p.y + 250 });
    await expect(c).toBeVisible();
    expect(await lugarHoja()).toEqual(atras);
  });
  await page.context().close();
});

test("zoom en la computadora (pedido 91): rueda, doble clic, arrastrar, teclas y botones", async ({
  browser,
}) => {
  const semilla = await browser.newPage();
  const e = await escena(semilla);
  await semilla.close();
  const page = await entrar(browser, e.j, { ancho: 1280, alto: 860 });
  const { hoja } = await abrirEvolucion(page, e);
  await hoja.getByRole("button", { name: "Ver en grande" }).click();
  const v = visor(page);
  const foto = v.locator("img[data-foto-visor='lista']");
  await expect(foto).toBeVisible({ timeout: 20_000 });
  const posicion = v.locator("[data-visor-posicion]");
  const vista = v.locator("[data-visor-vista]");
  const mas = v.getByRole("button", { name: "Acercar" });
  for (const n of [150, 200, 300, 400]) {
    await mas.click();
    await expect(porcentaje(v)).toHaveText(`${n} %`);
  }
  // En el tope no pasa de 400 %.
  await expect(mas).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("+");
  await expect(porcentaje(v)).toHaveText("400 %");
  // Ampliada, las flechas mueven la foto; a 100 %, cambian de foto.
  const antes = await verFoto(foto);
  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await verFoto(foto)).y).toBeLessThan(antes.y - 60);
  await page.keyboard.press("ArrowLeft");
  await expect(posicion).toHaveText("4 de 4");
  await page.keyboard.press("0");
  await expect(porcentaje(v)).toHaveText("100 %");
  await page.keyboard.press("ArrowLeft");
  await expect(posicion).toHaveText("3 de 4");
  await page.waitForTimeout(500);
  const p = await puntoDe(vista);
  await page.mouse.move(p.x, p.y);
  await page.mouse.wheel(0, -300);
  await expect(porcentaje(v)).not.toHaveText("100 %");
  await page.mouse.dblclick(p.x, p.y);
  await expect(porcentaje(v)).toHaveText("100 %");
  await page.waitForTimeout(400);
  await page.mouse.dblclick(p.x, p.y);
  await expect(porcentaje(v)).toHaveText("250 %");
  // Pasar de foto regresa a 100 %.
  await v.getByRole("button", { name: "Siguiente" }).click();
  await expect(posicion).toHaveText("4 de 4");
  await expect(porcentaje(v)).toHaveText("100 %");
  await page.keyboard.press("Escape");
  await expect(v).toHaveCount(0);
  await expect(hoja).toBeVisible();
  await page.context().close();
});

test("capturas a 390 px y en escritorio, claro y oscuro", async ({ browser }) => {
  test.skip(!process.env.E2E_CAPTURAS, "solo con E2E_CAPTURAS=1");
  const semilla = await browser.newPage();
  const e = await escena(semilla);
  await semilla.close();
  for (const [ancho, alto, oscuro, sufijo] of [
    [390, 844, true, "telefono-390-oscuro"],
    [1280, 900, false, "escritorio-claro"],
    [1280, 900, true, "escritorio-oscuro"],
  ] as const) {
    const page = await entrar(browser, e.j, { ancho, alto, oscuro });
    const f = await ficha(page, e);
    await expect(f.locator(`[data-linea-serie="${e.serieId}"]`)).toBeVisible();
    await captura(page, `01-ficha-${sufijo}`);
    const lista = await abrirCompletados(page, f);
    const renglonSerie = lista.getByRole("button", { name: /^Ver la evolución: / }).last();
    await expect(renglonSerie.locator("[data-miniatura='lista']")).toHaveCount(3, {
      timeout: 20_000,
    });
    await captura(page, `02-completados-${sufijo}`);
    await renglonSerie.click();
    const hoja = page
      .locator("dialog[open]:not([data-tarjeta-paciente])")
      .filter({ has: page.locator("[data-evolucion]") });
    await expect(hoja.locator("[data-tira-fotos] [data-miniatura='lista']").last()).toBeVisible({
      timeout: 20_000,
    });
    await captura(page, `03-evolucion-${sufijo}`);
    await hoja.getByRole("button", { name: "Ver en grande" }).click();
    await expect(visor(page).locator("img[data-foto-visor='lista']")).toBeVisible({
      timeout: 20_000,
    });
    await captura(page, `04-visor-${sufijo}`);
    await visor(page).getByRole("button", { name: "Cerrar" }).click();
    await hoja.getByRole("button", { name: "Comparar dos" }).click();
    await expect(comparar(page).locator("img[data-foto-comparar]")).toHaveCount(2, {
      timeout: 20_000,
    });
    await captura(page, `05-comparar-${sufijo}`);
    await comparar(page).getByRole("button", { name: "Cerrar" }).click();
    await hoja.getByRole("button", { name: "Cerrar" }).first().click();
    await lista
      .getByRole("button", { name: /^Ver: Electrocardiograma/ })
      .first()
      .click();
    const detalle = page.getByRole("dialog").filter({ hasText: "Lo pidió" }).last();
    await expect(detalle.locator("[data-foto-grande='lista']")).toBeVisible({ timeout: 20_000 });
    await captura(page, `06-suelto-${sufijo}`);
    const f2 = await ficha(page, e);
    await abrirEstudios(f2);
    await f2.locator("[data-espacio-adjuntos]").scrollIntoViewIfNeeded();
    await captura(page, `07-espacio-${sufijo}`);
    await page.context().close();
  }
});
