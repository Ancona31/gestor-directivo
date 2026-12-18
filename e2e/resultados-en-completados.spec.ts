import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { fotoDeHoja } from "./apoyo/recorte";
import {
  clienteDePruebas,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  marcarOperado,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * t1 · Resultados en los completados (Ángel, 6 dic): todo pendiente completado muestra su
 * resultado ahí mismo, sin salir de la pantalla. Un paciente ficticio con:
 *   - Hb posquirúrgica capturada con su pendiente (9.1, baja: en rojo) → «Hb 9.1 g/dL» en el
 *     renglón y en el detalle;
 *   - una curación de serie con foto en cada vuelta → miniatura en el renglón y foto grande;
 *   - una radiografía de control cerrada con «Ya está», sin foto → «Completado sin resultado
 *     capturado» (antes era un laboratorio especial; desde 0650, u1, ese pide su resultado);
 *   - un «No aplica» con su motivo, distinto del sin resultado;
 *   - el bloque «Desde el último pase» (sin pase anterior: desde el ingreso, que es de hoy).
 * Capturas a 390 px y escritorio, claro y oscuro, deviceScaleFactor 2, en
 * docs/estado/reportes/t1-capturas/. Nada depende de la hora del día.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 240_000 });

const RAIZ = resolve("docs/estado/reportes/t1-capturas");
const bd = () => clienteDePruebas();
type Dispositivo = Awaited<ReturnType<typeof dispositivoDe>>;

function sinError<T>(r: { data: T; error: { message: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.message}`);
  return r.data;
}

async function crear(d: Dispositivo, estanciaId: string, tipo: string, descripcion?: string) {
  const p = sinError(
    await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: tipo,
      ...(descripcion ? { p_descripcion: descripcion } : {}),
    } as never),
    `pendiente ${tipo}`,
  ) as unknown as { id: string };
  return p.id;
}

interface Escena {
  j: Jefatura;
  estanciaId: string;
  paciente: string;
}

/** El paciente con sus cuatro completados, cerrados por las mismas funciones que usa la app. */
async function escena(page: Page): Promise<Escena> {
  const paciente = `Paciente Prueba Resultados ${Math.random().toString(16).slice(2, 6)}`;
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
      p_cama: "T1-1",
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_requiere_protocolo: false,
    } as never),
    "ingreso",
  ) as unknown as { estancia_id: string };
  const estanciaId = ingreso.estancia_id;
  // r1 (0640): la Hb posquirúrgica solo nace en un operado; se le registra su cirugía realizada.
  marcarOperado(estanciaId);

  // 1. Hb posquirúrgica: se pide y se captura CON su pendiente (lo que hace «Capturar resultados»).
  const hb = await crear(d, estanciaId, "hb_posquirurgica");
  sinError(
    await d
      .schema("app")
      .rpc("fn_pendiente_solicitar", { p_pendiente: hb, p_clave: randomUUID() } as never),
    "solicitar hb",
  );
  sinError(
    await d.schema("app").rpc("fn_capturar_bateria", {
      p_estancia: estanciaId,
      p_tomado_en: new Date(Date.now() - 10 * 60_000).toISOString(),
      p_clave_idempotencia: randomUUID(),
      p_fijos: { hb: 9.1 },
      p_con_hora: true,
      p_pendiente: hb,
    } as never),
    "capturar hb",
  );

  // 2. Curación de una serie con foto en cada vuelta: la foto queda en ESA vuelta.
  const serie = sinError(
    await d.schema("app").rpc("fn_serie_crear", {
      p_estancia: estanciaId,
      p_tipo: "curacion",
      p_frecuencia: "diario",
      p_exige_foto: true,
      p_clave: randomUUID(),
    } as never),
    "serie",
  ) as unknown as { pendiente_id: string };
  const jpeg = await fotoDeHoja(page);
  const reserva = sinError(
    await d.schema("app").rpc("fn_reservar_adjunto", {
      p_estancia: estanciaId,
      p_tipo: "estudio",
      p_mime: "image/jpeg",
      p_bytes: jpeg.length,
      p_modalidad: "otro",
      p_pendiente: serie.pendiente_id,
    } as never),
    "reserva",
  ) as unknown as { archivo_id: string; bucket: string; ruta: string };
  // Subida y confirmación como la semilla (en la app las hace el servidor con su hash).
  const subida = await bd()
    .storage.from(reserva.bucket)
    .upload(reserva.ruta, jpeg, { contentType: "image/jpeg", upsert: true });
  if (subida.error) throw new Error(`subida: ${subida.error.message}`);
  sinError(
    await bd()
      .from("archivos")
      .update({
        subido_en: new Date().toISOString(),
        sha256: `\\x${createHash("sha256").update(jpeg).digest("hex")}`,
      } as never)
      .eq("id", reserva.archivo_id)
      .select("id"),
    "confirmar",
  );
  sinError(
    await d
      .schema("app")
      .rpc("fn_resolver_pendiente", { p_pendiente: serie.pendiente_id } as never),
    "resolver curación",
  );

  // 3. Radiografía de control cerrada con «Ya está», sin foto: sin resultado capturado. (El
  // laboratorio especial ya no se cierra así: pide su resultado desde 0650, u1.)
  const especial = await crear(d, estanciaId, "rx_control", "Rx de control de cadera");
  sinError(
    await d
      .schema("app")
      .rpc("fn_pendiente_solicitar", { p_pendiente: especial, p_clave: randomUUID() } as never),
    "solicitar rx de control",
  );
  sinError(
    await d.schema("app").rpc("fn_resolver_pendiente", { p_pendiente: especial } as never),
    "resolver rx de control",
  );

  // 4. «No aplica», con su motivo.
  const otro = await crear(d, estanciaId, "otro", "Llamar a trabajo social");
  sinError(
    await d.schema("app").rpc("fn_decidir_pendiente", {
      p_pendiente: otro,
      p_decision: "no_aplica",
      p_nota: "La familia ya lo resolvió",
    } as never),
    "no aplica",
  );
  return { j, estanciaId, paciente };
}

async function entrar(
  browser: Browser,
  j: Jefatura,
  opciones: { ancho: number; alto: number; oscuro?: boolean },
) {
  const ctx = await browser.newContext({
    viewport: { width: opciones.ancho, height: opciones.alto },
    deviceScaleFactor: 2,
    isMobile: opciones.ancho < 600,
    hasTouch: opciones.ancho < 600,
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

/** Cierra el detalle con su «Cerrar» (Escape cerraría también la ficha) y vuelve a la lista. */
async function volverALista(page: Page, f: Locator, lista: Locator) {
  const detalle = page.getByRole("dialog").filter({ hasText: "Lo pidió" }).last();
  await detalle.getByRole("button", { name: "Cerrar" }).first().click();
  await expect(detalle).toBeHidden();
  if (!(await lista.isVisible())) {
    await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
  }
  await expect(lista).toBeVisible();
}

async function captura(page: Page, nombre: string) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

test("cada completado dice su resultado: Hb en rojo, foto, sin resultado y «Desde el último pase»", async ({
  browser,
}) => {
  const semilla = await browser.newPage();
  const e = await escena(semilla);
  await semilla.close();

  const page = await entrar(browser, e.j, { ancho: 1280, alto: 900 });
  const f = await ficha(page, e);

  // En la ficha, la fila «Desde el último pase» cuenta lo cerrado desde entonces (aquí, el ingreso).
  await expect(f.getByRole("button", { name: /^Desde el último pase/ })).toBeVisible({
    timeout: 20_000,
  });
  await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
  const lista = page.getByRole("dialog", { name: "Otros pendientes completados" });

  // Arriba, «Desde el último pase», con lo cerrado y su resultado.
  const bloque = lista.locator("[data-desde-el-pase]");
  await expect(bloque).toBeVisible();
  await expect(bloque).toContainText("Hb 9.1 g/dL");

  // Hb posquirúrgica: el valor, en rojo (bajo según la configuración del servicio).
  const hb = lista.getByRole("button", { name: /^Ver: .*Hb posquirúrgica/ }).last();
  await expect(hb).toContainText("Hb 9.1 g/dL");
  await expect(hb.locator("[data-fuera]")).toContainText("Hb 9.1 g/dL");

  // Curación de una serie con foto: un solo renglón con su miniatura (f1: abre la evolución).
  const curacion = lista.getByRole("button", { name: /^Ver la evolución: .*Curación/ }).last();
  await expect(curacion.locator("[data-miniatura='lista']")).toBeVisible({ timeout: 20_000 });

  // Radiografía de control cerrada sin foto: lo dice.
  const especial = lista.getByRole("button", { name: /^Ver: .*Rx de control de cadera/ }).last();
  await expect(especial.locator("[data-sin-resultado]")).toHaveText(
    "Completado sin resultado capturado",
  );

  // «No aplica» con su motivo, distinto del sin resultado.
  const noAplica = lista.getByRole("button", { name: /^Ver: .*trabajo social/ }).last();
  await expect(noAplica).toContainText("No aplica");
  await expect(noAplica).toContainText("La familia ya lo resolvió");
  await expect(noAplica.locator("[data-sin-resultado]")).toHaveCount(0);

  // Detalle de la Hb: quién lo pidió, quién lo hizo, el valor fuera de rango y la pestaña de labs.
  await hb.click();
  const detalle = page.getByRole("dialog").filter({ hasText: "Lo pidió" }).last();
  await expect(detalle).toContainText("Hb 9.1 g/dL");
  await expect(detalle.locator("[data-fuera]")).toContainText("Fuera de rango");
  await expect(detalle).toContainText("Lo hizo");
  await expect(detalle.locator("[data-ver-estudios]")).toBeVisible();
  await volverALista(page, f, lista);

  // La curación de la serie: su evolución y la foto en grande (URL firmada de vida corta, sin
  // caché) en el visor de fotos (f1).
  await curacion.click();
  const evolucion = page
    .locator("dialog[open]:not([data-tarjeta-paciente])")
    .filter({ has: page.locator("[data-evolucion]") });
  await evolucion.getByRole("button", { name: "Ver en grande" }).click();
  const visorFoto = page.locator("dialog[data-visor-fotos][open]");
  await expect(visorFoto.locator("img[data-foto-visor='lista']")).toBeVisible({ timeout: 20_000 });
  await visorFoto.getByRole("button", { name: "Cerrar" }).click();
  await evolucion.getByRole("button", { name: "Cerrar" }).first().click();
  await expect(evolucion).toBeHidden();

  // Detalle del sin resultado: lo dice también.
  await especial.click();
  const detalleNada = page.getByRole("dialog").filter({ hasText: "Lo pidió" }).last();
  await expect(detalleNada).toContainText("Completado sin resultado capturado");
  await page.context().close();
});

for (const { nombre, ancho, alto } of [
  { nombre: "telefono-390", ancho: 390, alto: 844 },
  { nombre: "escritorio", ancho: 1280, alto: 900 },
]) {
  for (const oscuro of [false, true]) {
    test(`capturas · ${nombre} · ${oscuro ? "oscuro" : "claro"}`, async ({ browser }) => {
      const semilla = await browser.newPage();
      const e = await escena(semilla);
      await semilla.close();
      const page = await entrar(browser, e.j, { ancho, alto, oscuro });
      const f = await ficha(page, e);
      const sufijo = `${nombre}-${oscuro ? "oscuro" : "claro"}`;
      await expect(f.getByRole("button", { name: /^Desde el último pase/ })).toBeVisible({
        timeout: 20_000,
      });
      await f
        .getByRole("button", { name: /^Otros pendientes completados/ })
        .scrollIntoViewIfNeeded();
      await captura(page, `01-ficha-${sufijo}`);
      await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
      const lista = page.getByRole("dialog", { name: "Otros pendientes completados" });
      await expect(lista.locator("[data-miniatura='lista']").first()).toBeVisible({
        timeout: 20_000,
      });
      await captura(page, `02-completados-${sufijo}`);
      await lista
        .getByRole("button", { name: /^Ver: .*Hb posquirúrgica/ })
        .last()
        .click();
      await expect(page.getByRole("dialog").filter({ hasText: "Lo pidió" }).last()).toBeVisible();
      await captura(page, `03-detalle-hb-${sufijo}`);
      await volverALista(page, f, lista);
      await lista
        .getByRole("button", { name: /^Ver la evolución: .*Curación/ })
        .last()
        .click();
      // f1: la serie con foto abre su evolución (la foto en grande, en el visor de fotos).
      const foto = page
        .locator("dialog[open]:not([data-tarjeta-paciente])")
        .filter({ has: page.locator("[data-evolucion]") });
      await expect(foto.locator("[data-tira-fotos] [data-miniatura='lista']").first()).toBeVisible({
        timeout: 20_000,
      });
      await captura(page, `04-detalle-foto-${sufijo}`);
      await page.context().close();
    });
  }
}
