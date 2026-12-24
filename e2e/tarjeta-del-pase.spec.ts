import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { pdfDeJpegs } from "../src/lib/archivos/pdf-fotos";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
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

/**
 * n2 · La tarjeta del pase (Ángel, 8 dic; maqueta aprobada
 * docs/especificacion/origen/maquetas/tarjeta-del-pase.html; origen en
 * docs/especificacion/origen/tarjeta-del-pase.md):
 *   A. «Evidencia reciente»: Rx de la lesión, solo la Rx de control más reciente, una por serie
 *      activa (con «falta la de hoy») y lo subido desde el último pase de CUALQUIERA del servicio
 *      (punto de «nuevo»); hasta 4 a la vista y «+N»; un toque abre el visor único de f1 y, en
 *      series, «Ver evolución», sin salir del pase. Solo la tarjeta visible abre sus fotos (y cada
 *      apertura queda en la bitácora de lecturas). Sin fotos, sin tira. Una foto nueva llega sola.
 *   B. Pendientes completos (sin «y N más · abrir ficha»): prioritarios arriba y luego lo más
 *      reciente. p16: en la pestaña «Pendientes» del teléfono (la tarjeta se desplaza por dentro y
 *      las pestañas se quedan arriba); «Lo último» pasó a ser el historial completo del
 *      internamiento (pestaña «Historial» en el teléfono, panel fijo en la computadora).
 * Las «fotos» son dibujos generados aquí. Las fechas se recorren con intervalos relativos a now():
 * nada depende de la hora del día. Con CAPTURAS_N2=1 deja capturas en
 * docs/estado/reportes/n2-capturas/ (teléfono e iPad, claro y oscuro).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 300_000 });

const CAPTURAS = process.env.CAPTURAS_N2 === "1";
const RAIZ = resolve("docs/estado/reportes/n2-capturas");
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

/** Un dibujo ficticio (herida, radiografía o trazo): nunca una imagen real. */
async function dibujo(page: Page, clase: "herida" | "rx" | "ecg", n: number): Promise<Buffer> {
  const b64 = await page.evaluate(
    ({ clase, n }) => {
      const c = document.createElement("canvas");
      c.width = 600;
      c.height = 800;
      const g = c.getContext("2d")!;
      if (clase === "rx") {
        g.fillStyle = "#0a0b0d";
        g.fillRect(0, 0, 600, 800);
        g.fillStyle = "rgba(200,206,214,.85)";
        g.fillRect(240, 0, 90, 380);
        g.fillRect(250, 420, 90, 380);
        g.fillStyle = "#f4f6f8";
        if (n > 1) g.fillRect(150, 60, 30, 680);
      } else if (clase === "ecg") {
        g.fillStyle = "#fbecec";
        g.fillRect(0, 0, 600, 800);
        g.strokeStyle = "#2b2b2e";
        g.lineWidth = 4;
        g.beginPath();
        for (let x = 0; x <= 600; x += 10)
          g.lineTo(x, 400 + (x % 120 === 60 ? -160 : x % 120 === 70 ? 90 : 0));
        g.stroke();
      } else {
        g.fillStyle = "#d4ae98";
        g.fillRect(0, 0, 600, 800);
        g.fillStyle = `rgb(${130 + n * 12},${40 + n * 14},${50 + n * 10})`;
        g.beginPath();
        g.ellipse(300, 400, 220, 40 - n * 6, -0.14, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = "rgba(255,255,255,.7)";
      g.font = "bold 40px sans-serif";
      g.fillText(`Ficticia ${n}`, 30, 770);
      return c.toDataURL("image/jpeg", 0.8).split(",")[1];
    },
    { clase, n },
  );
  return Buffer.from(b64, "base64");
}

/** Sube un archivo como lo hace la app (reserva, Storage, confirmación con su hash). */
async function subir(
  d: Dispositivo,
  estanciaId: string,
  jpeg: Buffer,
  o: { pendiente?: string; documento?: string; modalidad?: "rx" | "tac" | "otro" } = {},
) {
  const archivo = o.documento ? Buffer.from(pdfDeJpegs([{ bytes: jpeg }])) : jpeg;
  const mime = o.documento ? "application/pdf" : "image/jpeg";
  const reserva = sinError(
    await d.schema("app").rpc("fn_reservar_adjunto", {
      p_estancia: estanciaId,
      p_mime: mime,
      p_bytes: archivo.length,
      ...(o.pendiente ? { p_pendiente: o.pendiente } : {}),
      ...(o.documento
        ? { p_tipo: "documento", p_titulo: o.documento, p_paginas: 1 }
        : { p_tipo: "estudio", p_modalidad: o.modalidad ?? "rx" }),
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
  return uuid(reserva.archivo_id);
}

/** El archivo (y su adjunto) se subió hace `hace` (intervalo de Postgres). */
function subidoHace(archivoId: string, hace: string) {
  psql(`begin;
    set local session_replication_role = replica;
    update public.archivos set subido_en = now() - interval '${hace}', creado_en = now() - interval '${hace}'
     where id = '${uuid(archivoId)}';
    update public.adjuntos set creado_en = now() - interval '${hace}',
                               fecha = ((now() - interval '${hace}') at time zone 'UTC')::date
     where archivo_id = '${uuid(archivoId)}';
    commit;`);
}

/** Cuántas veces se vio el archivo, en miniatura o completo (bitácora de lecturas). */
const aperturas = (archivoId: string) =>
  Number(psql(`select count(*) from auditoria.lecturas where objeto_id = '${uuid(archivoId)}'`));

interface Escena {
  j: Jefatura;
  d: Dispositivo;
  a: string;
  b: string;
  c: string;
  nombreA: string;
  nombreB: string;
  archivos: { lesion: string; control: string; ecg: string; tele: string; lejana: string };
}

async function escena(page: Page): Promise<Escena> {
  const s = Math.random().toString(16).slice(2, 6);
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const ingresar = async (nombre: string, cama: string) =>
    uuid(
      (
        sinError(
          await d.schema("app").rpc("fn_ingresar_paciente", {
            p_clave_idempotencia: randomUUID(),
            p_nombre_completo: nombre,
            p_via_ingreso: "urgencias",
            p_nss: nssFicticio(),
            p_agregado: "1M1980OR",
            p_diagnostico_cie10: "S72.1",
            p_diagnostico_texto: "Fractura transtrocantérica de cadera derecha",
            p_lado: "derecho",
            p_cama: cama,
            p_comorbilidades: [],
            p_sin_alergias_conocidas: true,
            p_anticoagulante: false,
            p_requiere_protocolo: false,
            p_tratamiento_requerido: "Reducción abierta y fijación con DHS",
          } as never),
          "ingreso",
        ) as unknown as { estancia_id: string }
      ).estancia_id,
    );
  const crear = async (estancia: string, tipo: string, texto?: string) =>
    uuid(
      (
        sinError(
          await d.schema("app").rpc("fn_crear_pendiente", {
            p_estancia: estancia,
            p_tipo: tipo,
            ...(texto ? { p_descripcion: texto } : {}),
          } as never),
          `pendiente ${tipo}`,
        ) as unknown as { id: string }
      ).id,
    );
  const resolver = async (pendiente: string) =>
    sinError(
      await d.schema("app").rpc("fn_resolver_pendiente", { p_pendiente: pendiente } as never),
      "resolver",
    );
  const nombreA = `Paciente Prueba Evidencia ${s}`;
  const nombreB = `Paciente Prueba Sin Fotos ${s}`;
  const a = await ingresar(nombreA, "N2-1");
  const b = await ingresar(nombreB, "N2-2");
  const c = await ingresar(`Paciente Prueba Lejana ${s}`, "N2-9");

  // ── A. Radiografías: la de la lesión y dos de control (solo sale la más reciente). ──
  const rxLesion = await crear(a, "rx_lesion");
  const lesion = await subir(d, a, await dibujo(page, "rx", 1), { pendiente: rxLesion });
  await resolver(rxLesion);
  const rxControl = await crear(a, "rx_control");
  const controlViejo = await subir(d, a, await dibujo(page, "rx", 2), { pendiente: rxControl });
  const control = await subir(d, a, await dibujo(page, "rx", 3), { pendiente: rxControl });
  await resolver(rxControl);

  // ── La curación diaria con foto: ayer con foto; hoy, aún sin foto («falta la de hoy»). ──
  const serie = sinError(
    await d.schema("app").rpc("fn_serie_crear", {
      p_estancia: a,
      p_tipo: "curacion",
      p_frecuencia: "diario",
      p_exige_foto: true,
      p_clave: randomUUID(),
    } as never),
    "serie",
  ) as unknown as { serie_id: string; pendiente_id: string };
  await subir(d, a, await dibujo(page, "herida", 2), {
    pendiente: serie.pendiente_id,
    modalidad: "otro",
  });
  sinError(
    await d.schema("app").rpc("fn_decidir_pendiente", {
      p_pendiente: serie.pendiente_id,
      p_decision: "hecho",
      p_nota: "Bordes afrontados, sin secreción",
    } as never),
    "hecho",
  );
  const t0 = psql(
    `select periodo_hasta from public.pendiente_serie_vueltas where serie_id = '${uuid(serie.serie_id)}' and numero = 1`,
  );
  psql(
    `select app.series_al_dia_en('${uuid(j.servicioId)}', '${t0}'::timestamptz + interval '5 minutes')`,
  );
  // Un día atrás: la vuelta 2 queda hoy (abierta y sin foto).
  psql(`begin;
    set local session_replication_role = replica;
    update public.pendiente_serie_vueltas
       set periodo_desde = periodo_desde - interval '1 day', periodo_hasta = periodo_hasta - interval '1 day',
           creado_en = periodo_desde - interval '1 day',
           cerrada_en = case when resultado is not null then periodo_desde - interval '1 day' + interval '2 hours 5 minutes' end
     where serie_id = '${uuid(serie.serie_id)}';
    update public.pendientes p
       set creado_en = v.periodo_desde, nacio_en = v.periodo_desde, proceso_desde = v.periodo_desde,
           cerrado_en = case when p.cerrado_en is not null then v.cerrada_en end
      from public.pendiente_serie_vueltas v
     where v.serie_id = '${uuid(serie.serie_id)}' and v.pendiente_id = p.id;
    update public.archivos a set subido_en = v.periodo_desde + interval '2 hours', creado_en = v.periodo_desde + interval '2 hours'
      from public.adjuntos j join public.pendiente_serie_vueltas v on v.pendiente_id = j.pendiente_id
     where v.serie_id = '${uuid(serie.serie_id)}' and a.id = j.archivo_id;
    update public.adjuntos j set creado_en = a.subido_en, fecha = (a.subido_en at time zone 'UTC')::date
      from public.archivos a
     where a.id = j.archivo_id and j.estancia_id = '${uuid(a)}';
    update public.pendiente_series
       set creada_en = creada_en - interval '1 day', vigente_desde = vigente_desde - interval '1 day', ancla = ancla - 1
     where id = '${uuid(serie.serie_id)}';
    commit;`);

  // ── Lo de después del último pase: el ECG (ahora) y la tele (hace 60 h). Antes: una TAC. ──
  const ecgP = await crear(a, "ecg");
  const ecg = await subir(d, a, await dibujo(page, "ecg", 1), {
    pendiente: ecgP,
    documento: "Electrocardiograma",
  });
  await resolver(ecgP);
  const teleP = await crear(a, "rx_torax");
  const tele = await subir(d, a, await dibujo(page, "rx", 4), { pendiente: teleP });
  await resolver(teleP);
  const tac = await subir(d, a, await dibujo(page, "rx", 5), { modalidad: "tac" });

  // ── Pendientes abiertos de A: un prioritario viejo, uno nuevo y cuatro de antes. ──
  const prio = await crear(a, "otro", "Prioritario viejo del jefe");
  const viejos = [
    await crear(a, "otro", "Pendiente de hace seis días"),
    await crear(a, "otro", "Pendiente de hace cuatro horas"),
    await crear(a, "otro", "Pendiente de hace tres horas"),
    await crear(a, "otro", "Pendiente de hace dos horas"),
  ];
  // Hechos de más para el historial (más de cinco).
  for (const t of ["Hablar con el familiar", "Pedir hoja de alta voluntaria"])
    await resolver(await crear(a, "otro", t));
  await crear(a, "otro", "Pendiente más reciente");

  // ── C (lejos de A en el carril): una foto que NO se abre mientras se ve A. ──
  const lejana = await subir(d, c, await dibujo(page, "rx", 6));

  // ── Tiempos, relativos a now() ──
  subidoHace(lesion, "4 days 12 hours");
  subidoHace(controlViejo, "4 days");
  subidoHace(control, "3 days 12 hours");
  subidoHace(tac, "80 hours");
  subidoHace(tele, "60 hours");
  psql(`begin;
    set local session_replication_role = replica;
    update public.pendientes set nacio_en = now() - interval '5 days', creado_en = now() - interval '5 days',
           proceso_desde = now() - interval '5 days'
     where id = '${prio}';
    update public.pendientes x set nacio_en = now() - v.h, creado_en = now() - v.h, proceso_desde = now() - v.h
      from (values ('${viejos[0]}'::uuid, interval '6 days'), ('${viejos[1]}'::uuid, interval '4 hours'),
                   ('${viejos[2]}'::uuid, interval '3 hours'), ('${viejos[3]}'::uuid, interval '2 hours')) v (id, h)
     where x.id = v.id;
    update public.estancias set ingreso_en = now() - interval '5 days' where id in ('${a}', '${b}', '${c}');
    commit;`);
  // El jefe lo marca prioritario (lo que deja app.fn_prioridad_marcar).
  psql(`insert into public.pendiente_prioridades (unidad_id, servicio_id, pendiente_id, estancia_id, marcada_por)
     select e.unidad_id, e.servicio_id, '${prio}', e.id,
            (select p.id from public.personal p where p.servicio_id = e.servicio_id and p.tipo = 'jefe' limit 1)
       from public.estancias e where e.id = '${a}'`);
  // El último pase de A lo hizo OTRA persona (un médico de base) hace tres días: cuenta desde ahí
  // para todos (sin él, contaría desde ayer a las 07:00 y la tele de hace 60 h no sería «nueva»).
  psql(`insert into public.pase_vistos (unidad_id, servicio_id, estancia_id, persona_id, fecha, visto_en,
                                        pendientes_abiertos, aparato)
     select e.unidad_id, e.servicio_id, e.id,
            (select p.id from public.personal p where p.servicio_id = e.servicio_id and p.nombre_completo = '${j.medicos[0]}'),
            app.dia_de_guardia_de(e.servicio_id, now()) - 3, now() - interval '72 hours', 3, 'computadora'
       from public.estancias e where e.id = '${a}'`);
  return {
    j,
    d,
    a,
    b,
    c,
    nombreA,
    nombreB,
    archivos: { lesion, control, ecg, tele, lejana },
  };
}

async function entrar(
  browser: Browser,
  j: Jefatura,
  o: { ancho: number; alto: number; oscuro?: boolean; tactil?: boolean },
) {
  const tactil = o.tactil ?? o.ancho < 768;
  const ctx = await browser.newContext({
    viewport: { width: o.ancho, height: o.alto },
    deviceScaleFactor: 2,
    isMobile: tactil,
    hasTouch: tactil,
    colorScheme: o.oscuro ? "dark" : "light",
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
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  }
  return { ctx, page };
}

const tarjetaActual = (page: Page) => page.locator("[data-tarjeta-pase][data-actual]:visible");

async function alPase(page: Page, estancia: string) {
  await page.goto(`/hoy/pase?paciente=${estancia}&filtro=todos`);
  const t = tarjetaActual(page);
  await expect(t).toHaveAttribute("data-tarjeta-pase", estancia, { timeout: 20_000 });
  await esperarHidratacion(page.locator("[data-visto]:visible"));
  // El aviso del prioritario nuevo (Prioritarios.tsx) sale una vez a quien entra: «Enterado».
  const enterado = page.locator("[data-enterado]:visible");
  await enterado
    .waitFor({ state: "visible", timeout: 2500 })
    .then(async () => {
      await enterado.click();
      await expect(enterado).toBeHidden();
    })
    .catch(() => undefined);
  return t;
}

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

const visor = (page: Page) => page.locator("dialog[data-visor-fotos][open]");

/** Los renglones (hijos) del recuadro y cuántos se ven enteros. */
async function caja(l: Locator) {
  return l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hijos = [...el.children] as HTMLElement[];
    return {
      total: hijos.length,
      enteros: hijos.filter((h) => {
        const x = h.getBoundingClientRect();
        return x.top >= r.top - 0.5 && x.bottom <= r.bottom + 0.5;
      }).length,
      desplaza: el.scrollHeight > el.clientHeight + 1,
      textos: hijos.map((h) => h.querySelector("b")?.textContent ?? h.textContent ?? ""),
      abajo: el.hasAttribute("data-mas-abajo"),
      arriba: el.hasAttribute("data-mas-arriba"),
    };
  });
}

let e: Escena;
test.beforeAll(async ({ browser }) => {
  const ctx = await browser.newContext();
  e = await escena(await ctx.newPage());
  await ctx.close();
});

test("390: evidencia en orden, tope de 4 y «+N», falta la de hoy, nuevo desde el pase de otro, visor y evolución sin salir", async ({
  browser,
}) => {
  const { ctx, page } = await entrar(browser, e.j, { ancho: 390, alto: 844 });
  const errores: string[] = [];
  page.on("pageerror", (x) => errores.push(x.message));
  const antes = aperturas(e.archivos.lejana);
  const t = await alPase(page, e.a);
  const tira = t.locator("[data-evidencia]");
  await expect(tira).toBeVisible();
  await expect(tira).toContainText("Evidencia reciente · 5");
  // Orden: Rx de la lesión, la Rx de control más reciente, la serie, lo nuevo (ECG); «+1» (la tele).
  const minis = tira.locator("[data-evidencia-mini]");
  await expect(minis).toHaveCount(4);
  await expect(minis.nth(0)).toHaveAttribute("data-evidencia-mini", "rx");
  await expect(minis.nth(0)).toContainText("Rx lesión");
  await expect(minis.nth(1)).toContainText("Rx control");
  await expect(minis.nth(2)).toHaveAttribute("data-evidencia-mini", "serie");
  await expect(minis.nth(2)).toContainText("Curación");
  await expect(minis.nth(3)).toContainText("ECG");
  await expect(minis.nth(3)).toContainText(/hoy \d\d:\d\d/);
  await expect(tira.locator("[data-evidencia-todas]")).toContainText("+1");
  // «Falta la de hoy» en la serie; el punto de nuevo en lo subido desde el último pase (de otro).
  await expect(minis.nth(2)).toHaveAttribute("data-falta", "");
  await expect(minis.nth(2)).toContainText("falta hoy");
  await expect(minis.nth(3).locator("[data-punto-nuevo]")).toBeVisible();
  await expect(minis.nth(0).locator("[data-punto-nuevo]")).toHaveCount(0);
  await expect(minis.nth(1).locator("[data-punto-nuevo]")).toHaveCount(0);
  // Las miniaturas de la tarjeta visible se abren, y cada apertura queda registrada.
  await expect(minis.nth(0).locator('[data-miniatura="lista"]')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => aperturas(e.archivos.lesion)).toBeGreaterThan(0);
  // Nunca las de todo el piso: la foto de otro paciente (lejos en el carril) no se abrió.
  expect(aperturas(e.archivos.lejana)).toBe(antes);
  await captura(page, "01-telefono-claro");

  // «+1»: todo, agrupado; la tele está en «Desde el último pase» con su punto de nuevo.
  await t.locator("[data-evidencia-todas]").click();
  const hoja = page.locator("[data-hoja-evidencia]");
  await expect(hoja).toBeVisible();
  await expect(hoja.locator("[data-grupo-evidencia]")).toHaveCount(3);
  await expect(hoja.locator('[data-grupo-evidencia="rx"] [data-evidencia-mini]')).toHaveCount(2);
  const nuevos = hoja.locator('[data-grupo-evidencia="nuevo"] [data-evidencia-mini]');
  await expect(nuevos).toHaveCount(2);
  await expect(nuevos.nth(1)).toContainText("Tele tórax");
  await expect(nuevos.nth(1).locator("[data-punto-nuevo]")).toBeVisible();
  await captura(page, "02-telefono-todo");
  await page.keyboard.press("Escape");
  await expect(hoja).toBeHidden();

  // Un toque: el visor único; se desliza (flecha) a la anterior: la curación, con «Ver evolución».
  await minis.nth(3).click();
  await expect(visor(page)).toBeVisible();
  await expect(visor(page).locator("[data-visor-titulo]")).toContainText("Electrocardiograma");
  await expect(visor(page).locator("[data-visor-posicion]")).toHaveText("4 de 5");
  await expect(visor(page).locator("[data-foto-visor]")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => aperturas(e.archivos.ecg)).toBe(1);
  await captura(page, "03-telefono-visor");
  await visor(page).locator("[data-visor-anterior]").click();
  await expect(visor(page).locator("[data-visor-titulo]")).toContainText("Curación");
  await visor(page).locator("[data-ver-evolucion-pase]").click();
  await expect(visor(page)).toHaveCount(0);
  const evolucion = page.locator("[data-evolucion]");
  await expect(evolucion).toBeVisible();
  await expect(evolucion.locator('[data-hueco="falta"]')).toHaveCount(1);
  await captura(page, "04-telefono-evolucion");
  await expect(page).toHaveURL(/\/hoy\/pase\?/);
  await page.keyboard.press("Escape");
  await expect(evolucion).toBeHidden();
  // Seguimos en el pase, en el mismo paciente; el ECG no se volvió a abrir.
  await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", e.a);
  expect(aperturas(e.archivos.ecg)).toBe(1);
  expect(errores).toEqual([]);
  await ctx.close();
});

test("390: pendientes completos en su pestaña; prioritario arriba y luego lo reciente; el historial en la suya", async ({
  browser,
}) => {
  const { ctx, page } = await entrar(browser, e.j, { ancho: 390, alto: 844 });
  const t = await alPase(page, e.a);
  await expect(t.locator("[data-mas-pendientes]")).toHaveCount(0);
  await expect(t).not.toContainText("abrir ficha");
  // «Ficha» sigue a la vista, junto a las pestañas.
  await expect(t.getByRole("button", { name: "Ficha" })).toBeVisible();
  await expect(t.locator('[data-pestana="pendientes"]')).toHaveAttribute("aria-selected", "true");
  const recuadro = t.locator("[data-caja-pendientes]");
  await expect(t.locator("[data-sigue-igual]")).toBeVisible();
  await t.getByRole("button", { name: /^Sigue igual:/ }).click();
  await expect(t.locator("[data-sigue-igual]")).toHaveCount(0, { timeout: 10_000 });
  const m = await caja(recuadro);
  expect(m.total).toBe(7);
  expect(m.textos[0]).toBe("Prioritario viejo del jefe");
  expect(m.textos[1]).toBe("Pendiente más reciente");
  expect(m.textos.at(-1)).toBe("Pendiente de hace seis días");
  expect(m.textos.indexOf("Pendiente de hace dos horas")).toBeLessThan(
    m.textos.indexOf("Pendiente de hace tres horas"),
  );
  // El residente completa cada uno con un toque (el círculo).
  await expect(recuadro.locator("[data-completar]")).toHaveCount(7);
  // La tarjeta se desplaza por dentro; las pestañas se quedan arriba y la página no se mueve.
  await t.evaluate((el) => el.scrollTo({ top: el.scrollHeight, behavior: "instant" }));
  const [rt, rp] = [
    (await t.boundingBox())!,
    (await t.locator("[data-pestanas-pase]").boundingBox())!,
  ];
  expect(rp.y).toBeGreaterThanOrEqual(rt.y - 0.5);
  expect(rp.y + rp.height).toBeLessThanOrEqual(rt.y + rt.height + 0.5);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).toBe(
    "hidden",
  );
  // «Historial»: todo el internamiento por día; lo hecho se abre con quién y cuándo.
  await t.locator('[data-pestana="historial"]').click();
  const historial = t.locator("[data-historial-pase]");
  await expect(historial).toBeVisible({ timeout: 20_000 });
  const hecho = historial
    .locator("[data-entrada-historial]")
    .filter({ hasText: "Pedir hoja de alta voluntaria" });
  await expect(hecho).toBeVisible();
  await expect(historial.locator("[data-entrada-historial]")).not.toHaveCount(0);
  await hecho.click();
  const detalle = page.getByRole("dialog", { name: "Pedir hoja de alta voluntaria" });
  await expect(detalle).toBeVisible();
  await expect(detalle).toContainText("Lo hizo");
  await page.keyboard.press("Escape");
  await expect(detalle).toBeHidden();
  // Los filtros cuentan y filtran (Imagen y fotos: la Rx de la lesión y la TAC, sueltas).
  await historial.locator('[data-filtro-historial="img"]').click();
  await expect(hecho).toHaveCount(0);
  await expect(historial.locator('[data-entrada-historial="img"]').first()).toBeVisible();
  await ctx.close();
});

test("1280: pendientes completos, la tira bajo los laboratorios, el historial completo en el panel; teclado", async ({
  browser,
}) => {
  const { ctx, page } = await entrar(browser, e.j, { ancho: 1280, alto: 860 });
  const t = await alPase(page, e.a);
  const recuadro = t.locator("[data-caja-pendientes]");
  const m = await caja(recuadro);
  expect(m.total).toBe(7);
  // Variante 1: el historial va en el panel de la derecha, completo y con desplazamiento.
  const panel = page.locator("[data-panel-historial]");
  await expect(panel).toBeVisible();
  const entradas = panel.locator("[data-entrada-historial]");
  await expect.poll(() => entradas.count(), { timeout: 20_000 }).toBeGreaterThan(5);
  await expect(panel).toContainText("Pedir hoja de alta voluntaria");
  // La tira, bajo los laboratorios; los pendientes, a su derecha o debajo (nunca encima).
  const [labs, tira, pend] = await Promise.all([
    t.locator("[data-lab]").first().boundingBox(),
    t.locator("[data-evidencia]").boundingBox(),
    t.locator("[data-bloque-pendientes]").boundingBox(),
  ]);
  expect(tira!.y).toBeGreaterThan(labs!.y + labs!.height - 0.5);
  const aparte = (r: { x: number; y: number; width: number; height: number }) =>
    r.x + r.width <= pend!.x + 0.5 || r.y + r.height <= pend!.y + 0.5;
  expect(aparte(tira!)).toBe(true);
  // Ninguna miniatura (ni «+N») se encima con los pendientes.
  for (const l of await t.locator("[data-evidencia-mini], [data-evidencia-todas]").all())
    expect(aparte((await l.boundingBox())!)).toBe(true);
  await captura(page, "05-computadora-claro");
  // H enfoca el historial y ↓ lo desplaza (no cambia de paciente).
  const desplaza = panel.locator("[data-desplaza-historial]");
  await page.locator("body").press("h");
  await expect(desplaza).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => desplaza.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", e.a);
  await ctx.close();
});

test("en vivo: el paciente sin fotos no tiene tira y la foto que se sube durante el pase aparece sola", async ({
  browser,
}) => {
  const { ctx, page } = await entrar(browser, e.j, { ancho: 390, alto: 844 });
  const t = await alPase(page, e.b);
  await expect(t).toContainText(e.nombreB);
  // Le da tiempo a la lectura de la tarjeta visible: sin fotos, sin tira.
  await page.waitForTimeout(1500);
  await expect(t.locator("[data-evidencia]")).toHaveCount(0);
  // Otra persona sube una radiografía de este paciente durante el pase.
  const otra = await dispositivoDe(e.j.servicioId, e.j.medicos[1]);
  const nueva = await subir(otra, e.b, Buffer.from(await dibujoEn(page)));
  await expect(t.locator("[data-evidencia]")).toBeVisible({ timeout: 20_000 });
  await expect(t.locator("[data-evidencia-mini]")).toHaveCount(1);
  await expect(t.locator("[data-punto-nuevo]")).toBeVisible();
  // Sigue en el mismo paciente y en el mismo lugar de la tarjeta (no salta); la tira cabe a lo
  // ancho.
  await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", e.b);
  expect(await t.evaluate((el) => el.scrollTop)).toBe(0);
  expect(await t.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await expect.poll(() => aperturas(nueva)).toBeGreaterThan(0);
  await ctx.close();
});

/** Un dibujo pequeño desde la página ya abierta (ficticio). */
async function dibujoEn(page: Page) {
  return dibujo(page, "rx", 7);
}

test("capturas: teléfono e iPad, claro y oscuro", async ({ browser }) => {
  test.skip(!CAPTURAS, "solo con CAPTURAS_N2=1");
  for (const oscuro of [false, true]) {
    const sufijo = oscuro ? "oscuro" : "claro";
    for (const [nombre, ancho, alto] of [
      ["telefono", 390, 844],
      ["ipad", 820, 1180],
      ["ipad-horizontal", 1180, 820],
    ] as const) {
      const { ctx, page } = await entrar(browser, e.j, {
        ancho,
        alto,
        oscuro,
        tactil: true,
      });
      await alPase(page, e.a);
      await expect(tarjetaActual(page).locator('[data-miniatura="lista"]').first()).toBeVisible({
        timeout: 20_000,
      });
      await captura(page, `10-${nombre}-${sufijo}`);
      await ctx.close();
    }
  }
});
