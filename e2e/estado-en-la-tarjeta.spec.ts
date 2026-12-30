import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import {
  devices,
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { completarProtocolo, pacienteEn } from "./apoyo/salidas";
import { abrirSeccion } from "./apoyo/secciones";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";

/**
 * Pedido 99 (Ángel, 26 dic): el estado con su chip de color en la tarjeta del paciente, y el motivo
 * COMPLETO —quién y por qué— ahí, en «Sin actualizar hoy» del Resumen de piso y en la franja
 * «Sigue» del pase. Los siete estados; motivo corto, de 250 letras y sin motivo; en teléfono y
 * computadora, y con la letra al 200 %. En el pase, un motivo que cambia en vivo espera a que
 * suelten el dedo. Datos ficticios; nada depende de la hora del día.
 * Con CAPTURAS_99=<carpeta> deja capturas (claro y oscuro).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 300_000 });

const CAPTURAS = process.env.CAPTURAS_99;
const QUIEN = "Por petición del médico de base";
const LARGO =
  "para impregnación antibiótica con dos esquemas y vigilancia de la herida, en espera del cultivo de secreción y de otra cuenta de leucocitos; si baja la fiebre se retira el drenaje, se cambia a vía oral y se valora el alta con cita en siete días. FIN.";

const TAMANOS = [
  { ancho: 390, alto: 844 },
  { ancho: 1280, alto: 900 },
] as const;
const IPAD = { ancho: 820, alto: 1180 } as const;
/** Lo que la app espera tras recorrerse la lista; el mismo valor que en `_piso/recien-movido.tsx`. */
const DE_PASO_MS = 600;

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};

interface Caso {
  id: string;
  nombre: string;
  estado: string;
  etiqueta: string;
  quien?: string;
  motivo?: string | RegExp;
}
let s: ServicioCenso;
let aparato: Awaited<ReturnType<typeof dispositivoDe>> | undefined;
const casos: Record<string, Caso> = {};
const avanzan: Record<number, { id: string; nombre: string }> = {};

async function rpc(fn: string, args: Record<string, unknown>) {
  // Con quien no entra al navegador: su enlace nuevo revocaría este aparato.
  aparato ??= await dispositivoDe(s.servicioId, s.medicos[1].nombre);
  const { error } = await aparato.schema("app").rpc(fn as never, args as never);
  if (error) throw new Error(`${fn}: ${error.message}`);
}

/** La deja programada, como la base al programarla (igual que en quirofano-etapa3). */
function programar(estancia: string) {
  const [u, v] = [uuid(s.unidadId), uuid(s.servicioId)];
  psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${u}', '${v}');
        select app.quirofano_sembrar('${u}', '${v}');`);
  const sala = uuid(
    psql(`insert into public.salas (unidad_id, servicio_id, nombre, turnos, opera_fin_de_semana,
                                    fija_servicio_hospital_id, ofrece_huecos)
          select '${u}', '${v}', 'Sala 1', '{matutino,vespertino,nocturno}', true, h.id, false
            from public.servicios_hospital h
           where h.unidad_id = '${u}' and h.servicio_argus_id = '${v}' and h.quitado_en is null
          returning id`),
  );
  const cirugia = uuid(
    psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                       diagnostico_texto, procedimiento_planeado_texto, cirujano_id, modalidad)
          select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'programada', 'Fractura de prueba',
                 'Osteosíntesis de prueba', e.medico_tratante_id, 'hospitalizacion'
            from public.estancias e where e.id = '${uuid(estancia)}'
          returning id`),
  );
  const dia = psql(`with i as (select date_trunc('hour', now() + interval '1 day') as t),
               x as (select q.* from i, app.quirofano_ubicar('${u}', i.t) q),
               p as (insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id,
                                                                  sala_id, fecha, turno, inicio, fin, cirugia_id, estado)
                     select '${u}', '${v}', s.fija_servicio_hospital_id, s.id, x.fecha, x.turno,
                            i.t, i.t + interval '2 hours', '${cirugia}', 'programada'
                       from public.salas s, i, x where s.id = '${sala}'
                     returning id, fecha)
          update public.cirugias c set programacion_actual_id = p.id from p
           where c.id = '${cirugia}' returning p.fecha`);
  psql(`select app.preparar_cirugia_interna('${cirugia}', '${dia}')`);
}

test.beforeAll(async () => {
  test.setTimeout(300_000);
  expect(LARGO).toHaveLength(250);
  s = await sembrarCensoIngreso();
  let cama = 300;
  const crear = async (
    clave: string,
    c: Omit<Caso, "id" | "nombre">,
    o: Partial<Parameters<typeof pacienteEn>[1]> = {},
  ) => {
    const nombre = `Paciente Ficticio ${clave} ${s.sufijo}`;
    const { estanciaId } = await pacienteEn(s, {
      nombre,
      cama: String(++cama),
      ingresoHaceHoras: 72,
      ...o,
    });
    casos[clave] = { ...c, id: uuid(estanciaId), nombre };
    return estanciaId;
  };
  const evolucion = { estado: "en_evolucion", etiqueta: "En evolución" };
  await crear(
    "Corto",
    { ...evolucion, motivo: "Manejo médico" },
    { estado: "en_evolucion", motivo: "Manejo médico" },
  );
  const largo = await crear("Largo", { ...evolucion, quien: QUIEN, motivo: LARGO });
  await rpc("fn_cambiar_estado", {
    p_estancia: largo,
    p_estado: "en_evolucion",
    p_motivo: `${QUIEN}: ${LARGO}`,
  });
  await crear(
    "Conjunto",
    { ...evolucion, quien: "Manejo conjunto con Medicina Interna", motivo: "Descontrol de azúcar" },
    { otroServicio: { servicio: "Medicina Interna", motivo: "Descontrol de azúcar" } },
  );
  await crear(
    "Protocolo",
    { estado: "en_protocolo", etiqueta: "Completar protocolo" },
    { protocolo: true },
  );
  const listo = await crear(
    "Listo",
    { estado: "listo_para_programar", etiqueta: "Listo para programar" },
    { protocolo: true },
  );
  await completarProtocolo(s, listo);
  const programado = await crear(
    "Programado",
    { estado: "programado", etiqueta: "Programado", motivo: /\S/ },
    { protocolo: true },
  );
  await completarProtocolo(s, programado);
  programar(programado);
  const prealta = await crear(
    "Prealta",
    { estado: "prealta", etiqueta: "Prealta", motivo: /24 h/ },
    { operado: { sangradoMl: 20 } },
  );
  await rpc("fn_salida_operado", { p_estancia: prealta, p_salida: "prealta" });
  await crear(
    "Alta",
    { estado: "listo_para_alta", etiqueta: "Listo para alta", motivo: /^Ya puede irse/ },
    { estado: "listo_para_alta" },
  );
  await crear(
    "Demorada",
    { estado: "alta_demorada", etiqueta: "Alta demorada", motivo: "Sin ambulancia" },
    { estado: "alta_demorada", motivo: "Sin ambulancia" },
  );
  // Los que cambian de estado en su prueba, uno por tamaño. Aquí, y no allá: el enlace con
  // el que la persona entra al navegador revoca el de sus aparatos.
  for (const { ancho } of TAMANOS) {
    const nombre = `Paciente Ficticio Avanza${ancho} ${s.sufijo}`;
    const { estanciaId } = await pacienteEn(s, {
      nombre,
      cama: String(++cama),
      ingresoHaceHoras: 72,
      estado: "en_evolucion",
      motivo: "Manejo médico",
    });
    avanzan[ancho] = { id: uuid(estanciaId), nombre };
  }
  // En evolución desde antes de esta guardia: les falta la actualización de hoy.
  psql(`update public.estancias set estado_desde = now() - interval '30 hours'
         where servicio_id = '${uuid(s.servicioId)}' and estado = 'en_evolucion'`);
});

async function entrar(
  browser: Browser,
  quien: string,
  { ancho, alto }: { ancho: number; alto: number },
): Promise<{ ctx: BrowserContext; page: Page }> {
  const telefono = ancho < 600;
  const { userAgent } = devices["Pixel 7"];
  const ctx = await browser.newContext({
    ...(telefono ? { userAgent } : {}),
    viewport: { width: ancho, height: alto },
    hasTouch: telefono,
    isMobile: telefono,
    deviceScaleFactor: CAPTURAS ? 2 : 1,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(s.servicioId, quien)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  }
  await page.waitForLoadState("load");
  return { ctx, page };
}

/** Entero: ni «…», ni líneas escondidas, ni letras fuera de su caja o de la pantalla. */
async function entero(texto: Locator) {
  const medir = () =>
    texto.evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      const t = r.getBoundingClientRect();
      let corta = false;
      for (
        let x: Element | null = el;
        x && !x.matches("article, dialog, body");
        x = x.parentElement
      ) {
        const e = getComputedStyle(x);
        if (/auto|scroll/.test(e.overflowY)) break; // Lo de abajo se alcanza desplazando.
        if (e.webkitLineClamp !== "none" || e.textOverflow === "ellipsis") corta = true;
        const c = x.getBoundingClientRect();
        if (
          /hidden|clip/.test(e.overflow) &&
          (t.right > c.right + 1 || t.left < c.left - 1 || t.bottom > c.bottom + 1)
        )
          corta = true;
      }
      return { corta, dentro: t.left >= -0.5 && t.right <= window.innerWidth + 0.5 };
    });
  // Se vuelve a medir si la pantalla estaba cambiando de forma (el elemento ya no estaba puesto).
  await expect
    .poll(medir, { message: "el motivo se lee entero" })
    .toEqual({ corta: false, dentro: true });
}

/** El orden aprobado: chip, quién y, debajo, el motivo. */
async function comprobar(bloque: Locator, c: Caso, { chip = true } = {}) {
  const quien = bloque.locator("[data-quien-estado]");
  const motivo = bloque.locator("[data-motivo-estado]");
  if (chip) {
    const elChip = bloque.locator("[data-chip-estado]");
    await expect(elChip).toHaveAttribute("data-chip-estado", c.estado);
    await expect(elChip).toHaveText(c.etiqueta);
  }
  if (c.quien) {
    await expect(quien).toHaveText(c.quien);
    await entero(quien);
  } else await expect(quien).toHaveCount(0);
  if (c.motivo) {
    await expect(motivo).toHaveText(c.motivo);
    await entero(motivo);
  } else await expect(motivo).toHaveCount(0);
  if (c.quien && c.motivo) {
    // De una sola vez y con reintento: el pase cambia de forma al medir su ancho.
    await expect
      .poll(
        () =>
          bloque.evaluate((el) => {
            const q = el.querySelector("[data-quien-estado]")?.getBoundingClientRect();
            const m = el.querySelector("[data-motivo-estado]")?.getBoundingClientRect();
            return !!q?.height && !!m?.height && m.top >= q.bottom - 1;
          }),
        { message: "el motivo va debajo de quién" },
      )
      .toBe(true);
  }
}

const letra = (page: Page, tanto: string) =>
  page.evaluate((t) => {
    document.documentElement.style.fontSize = t;
  }, tanto);
const sinDesborde = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    "nada se sale a lo ancho",
  ).toBeLessThanOrEqual(1);

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(dirname(`${CAPTURAS}/${nombre}`), { recursive: true });
  for (const [tema, valor] of [
    ["claro", "clara"],
    ["oscuro", "oscura"],
  ]) {
    await page.evaluate((v) => (document.documentElement.dataset.apariencia = v), valor);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${CAPTURAS}/${nombre}-${tema}.png` });
  }
  await page.evaluate(() => (document.documentElement.dataset.apariencia = "clara"));
}

for (const t of TAMANOS) {
  test(`${t.ancho}: la tarjeta dice el estado con su chip y su motivo completo`, async ({
    browser,
  }) => {
    const { ctx, page } = await entrar(browser, s.residente, t);
    for (const [clave, c] of Object.entries(casos)) {
      await test.step(clave, async () => {
        await page.goto(`/censo?paciente=${c.id}`);
        const f = page.getByRole("dialog", { name: c.nombre });
        const bloque = f.locator("[data-estado-ficha]");
        await expect(bloque).toBeVisible({ timeout: 20_000 });
        await comprobar(bloque, c);
        // Dicho una sola vez: ni junto a la edad ni, cortado, en «Actualizar hoy».
        await expect(f.locator("h2 + p").first()).toHaveText(/^\d+ años · \S+ · \d+ días?$/);
        const actualizar = f.getByRole("link", { name: "Actualizar hoy", exact: true });
        if (c.estado === "en_evolucion") await expect(actualizar.first()).toBeVisible();
        await sinDesborde(page);
        if (clave === "Largo") {
          await foto(page, `tarjeta-${t.ancho}`);
          await letra(page, "200%");
          await comprobar(bloque, c);
          await sinDesborde(page);
          await letra(page, "");
        }
      });
    }
    await ctx.close();
  });

  test(`${t.ancho}: la franja «Sigue» del pase crece con el motivo y no tapa nada`, async ({
    browser,
  }) => {
    const { ctx, page } = await entrar(browser, s.medicos[0].nombre, t);
    for (const clave of ["Corto", "Conjunto", "Largo"]) {
      const c = casos[clave];
      await page.goto(`/hoy/pase?paciente=${c.id}&filtro=todos`);
      const tarjeta = page.locator(`[data-tarjeta-pase="${c.id}"][data-actual]:visible`);
      const franja = tarjeta.locator("[data-franja]");
      await expect(franja).toBeVisible({ timeout: 20_000 });
      await expect(franja).toContainText("Sigue");
      await expect(franja.locator("[data-franja-titulo]")).toHaveText("Actualizar hoy");
      await comprobar(franja, c, { chip: false });
      await sinDesborde(page);
    }
    const tarjeta = page.locator(`[data-tarjeta-pase="${casos.Largo.id}"][data-actual]:visible`);
    const franja = tarjeta.locator("[data-franja]");
    // Los bloques no se enciman y «Visto» sigue a la vista.
    const cruces = () =>
      tarjeta.evaluate((art) => {
        const b = art.querySelector("[data-franja]")!.getBoundingClientRect();
        return [...art.querySelectorAll("[data-lab], [data-chip-estado]")].filter((x) => {
          const r = x.getBoundingClientRect();
          return (
            r.top < b.bottom - 0.5 && r.bottom > b.top + 0.5 && r.left < b.right && r.right > b.left
          );
        }).length;
      });
    expect(await cruces()).toBe(0);
    await expect(page.locator("[data-visto]:visible").first()).toBeInViewport({ ratio: 1 });
    await foto(page, `sigue-${t.ancho}`);
    await letra(page, "200%");
    await comprobar(franja, casos.Largo, { chip: false });
    expect(await cruces()).toBe(0);
    await sinDesborde(page);
    await ctx.close();
  });
}

for (const t of [...TAMANOS, IPAD]) {
  test(`${t.ancho}: «Sin actualizar hoy» del Resumen de piso, con el motivo completo`, async ({
    browser,
  }) => {
    const { ctx, page } = await entrar(browser, s.residente, t);
    await page.goto("/hoy");
    await page.waitForLoadState("load");
    const cifra = page.getByRole("button", { name: /^Sin actualizar hoy: \d+/ }).first();
    if (!(await cifra.isVisible())) await abrirSeccion(page, "atencion", "pendientes");
    await cifra.click();
    const lista = page.getByRole("dialog");
    const fila = (c: Caso) => lista.locator("li").filter({ hasText: c.nombre });
    for (const clave of ["Corto", "Largo", "Conjunto"]) {
      await expect(fila(casos[clave])).toBeVisible({ timeout: 20_000 });
      await comprobar(fila(casos[clave]), casos[clave]);
      await expect(fila(casos[clave]).getByRole("button", { name: /^Sigue igual/ })).toBeVisible();
    }
    await sinDesborde(page);
    await fila(casos.Largo).scrollIntoViewIfNeeded();
    await foto(page, `resumen-${t.ancho}`);
    await letra(page, "200%");
    await comprobar(fila(casos.Largo), casos.Largo);
    await sinDesborde(page);
    await letra(page, "");
    // Tocar el motivo también abre al paciente.
    const suya = page.getByRole("dialog", { name: casos.Largo.nombre });
    const ajena = page.getByRole("dialog", { name: /^Paciente Ficticio (?!Largo )/ });
    const tocarElMotivo = async () => {
      const m = (await fila(casos.Largo).locator("[data-motivo-estado]").boundingBox())!;
      await page.mouse.click(m.x + 20, m.y + 10);
    };
    // Al volver la letra, los renglones se recorren: si ahí había otro, el toque de ese instante no
    // cuenta (`DE_PASO_MS`, 0.6 s, en `_piso/recien-movido.tsx`). Abre al suyo o a nadie.
    await tocarElMotivo();
    await page.waitForTimeout(DE_PASO_MS + 400);
    await expect(ajena).toHaveCount(0);
    // Pasado ese momento, siempre abre.
    if (!(await suya.isVisible())) await tocarElMotivo();
    await expect(suya).toBeVisible({ timeout: 20_000 });
    await expect(ajena).toHaveCount(0);
    await ctx.close();
  });
}

for (const t of TAMANOS) {
  test(`${t.ancho}: «Actualizar hoy» desde la lista abre el flujo de la ficha y el paciente avanza`, async ({
    browser,
  }) => {
    const { id, nombre } = avanzan[t.ancho];
    const estados = () =>
      psql(`select string_agg(e.id || ':' || e.estado, ',' order by e.id) from public.estancias e
             where e.servicio_id = '${uuid(s.servicioId)}' and e.id <> '${id}'`);
    const antes = estados();
    const { ctx, page } = await entrar(browser, s.residente, t);
    await page.goto("/hoy");
    await page.waitForLoadState("load");
    const cifra = page.getByRole("button", { name: /^Sin actualizar hoy: \d+/ }).first();
    if (!(await cifra.isVisible())) await abrirSeccion(page, "atencion", "pendientes");
    await cifra.click();
    const lista = page.getByRole("dialog", { name: "Sin actualizar hoy" });
    const fila = lista.locator("li").filter({ hasText: nombre });
    await expect(fila.getByRole("button", { name: /^Sigue igual/ })).toBeVisible();
    const actualizar = fila.getByRole("link", { name: `Actualizar hoy: ${nombre}` });
    await expect(actualizar).toHaveText("Actualizar hoy");
    await sinDesborde(page);
    await foto(page, `ajuste/lista-${t.ancho}`);
    await actualizar.click();
    await expect(page).toHaveURL(new RegExp(`/censo/${id}/actualizar$`));
    const flujo = page.getByRole("dialog").filter({ hasText: "¿Cómo sigue hoy?" });
    await expect(flujo).toContainText(nombre);
    await foto(page, `ajuste/flujo-${t.ancho}`);
    await flujo
      .getByRole("button", { name: /^Ya puede irse/ })
      .or(flujo.getByRole("radio", { name: /^Ya puede irse/ }))
      .first()
      .click();
    // De regreso en la lista, sin él y con los demás.
    await expect(page).toHaveURL(/\/hoy$/, { timeout: 20_000 });
    await expect(lista).toBeVisible();
    await expect(fila).toHaveCount(0, { timeout: 20_000 });
    await expect(lista.locator("li").filter({ hasText: casos.Largo.nombre })).toBeVisible();
    expect(psql(`select estado from public.estancias where id = '${id}'`)).toBe("listo_para_alta");
    expect(
      psql(
        `select valor || ':' || origen from public.pendiente_actualizaciones where estancia_id = '${id}'`,
      ),
    ).toBe("puede_irse:embudo");
    expect(estados(), "a los demás no les cambió nada").toBe(antes);
    await ctx.close();
  });
}

test("teléfono: el motivo que cambia en vivo espera a que suelten el dedo y no saca del paciente", async ({
  browser,
}) => {
  const c = casos.Corto;
  const { ctx, page } = await entrar(browser, s.medicos[0].nombre, TAMANOS[0]);
  await page.goto(`/hoy/pase?paciente=${c.id}&filtro=todos`);
  const tarjeta = page.locator(`[data-tarjeta-pase="${c.id}"][data-actual]:visible`);
  const motivo = tarjeta.locator("[data-franja] [data-motivo-estado]");
  await expect(motivo).toHaveText("Manejo médico", { timeout: 20_000 });
  await esperarHidratacion(page.locator("[data-visto]:visible").first());
  await page.waitForLoadState("networkidle");
  const pestana = tarjeta.locator('[data-pestana="resultados"]');
  const antes = (await pestana.boundingBox())!;
  const cdp = await ctx.newCDPSession(page);
  const punto = { x: antes.x + antes.width / 2, y: antes.y + antes.height / 2 };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [punto] });
  await rpc("fn_cambiar_estado", {
    p_estancia: c.id,
    p_estado: "en_evolucion",
    p_motivo: `${QUIEN}: ${LARGO}`,
  });
  // Llega (el censo leído ya trae el motivo nuevo) y, con el dedo puesto, el motivo no cambia.
  await page.waitForTimeout(6_000);
  await expect(motivo).toHaveText("Manejo médico");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  // Al soltar, el toque cae en lo que se tocó y la franja se pone al día.
  await expect(motivo).toHaveText(LARGO, { timeout: 2_000 }); // Ya había llegado.
  await entero(motivo);
  await expect(tarjeta).toBeVisible();
  // Al recargar, el mismo paciente, con su motivo.
  await page.reload();
  await expect(tarjeta).toBeVisible({ timeout: 20_000 });
  await expect(motivo).toHaveText(LARGO);
  await ctx.close();
});
