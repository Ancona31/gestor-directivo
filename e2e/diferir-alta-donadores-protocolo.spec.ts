import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { imprimirFormato } from "./apoyo/impresion";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// t5 (Ángel, 4 dic; docs/especificacion/origen/dar-de-alta-al-corriente.md e
// iniciar-protocolo-y-material.md):
//  · Diferir alta (0550): al agregar un pendiente a un paciente de alta, «¿Se difiere el alta?» →
//    «¿Está grave?» → en evolución (y grave, con su motivo). En la ficha, «Diferir alta».
//  · Donadores (0551): con la solicitud de hemoderivados; se imprime y después «Confirmar donadores».
//    Desde u2 (0566) llevan su propia «Solicitud de donación»: ya no comparten la de «Transfundir».
//  · «Iniciar protocolo» en la tarjeta del pase, junto a «Dar de alta»; al volver, el mismo paciente.
// No depende de la hora del día. Con CAPTURAS_T5=1 deja capturas a 390 y 1280. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_T5 === "1";
const RAIZ = resolve("docs/capturas/t5-diferir-alta-donadores-protocolo");

interface Paciente {
  j: Jefatura;
  estanciaId: string;
  paciente: string;
}

/** Fractura de C6 estable, sin protocolo, en evolución y sin nada abierto: al corriente. */
async function paciente(j: Jefatura, nombre: string, cama?: string): Promise<Paciente> {
  const s = Math.random().toString(16).slice(2, 6);
  const nombreCompleto = `${nombre} ${s}`;
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombreCompleto,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1968OR",
    p_diagnostico_cie10: "S12.2",
    p_diagnostico_texto: "Fractura de C6 estable, manejo con collarín",
    p_cama: cama ?? `C-${s.slice(0, 3)}`,
    p_ingreso_en: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    p_requiere_protocolo: false,
    p_comorbilidades: ["hipertension"],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = (data as { estancia_id: string }).estancia_id;
  psql(`update public.pendientes set estado = 'resuelto', cerrado_en = now(), cierre_decision = 'hecho'
         where estancia_id = '${estanciaId}' and estado = 'abierto'`);
  const p = { j, estanciaId, paciente: nombreCompleto };
  expect(estado(p)).toBe("en_evolucion");
  return p;
}

/** «Dar de alta» por la base (como el botón): hoy → listo para alta; otro día → prealta. */
async function darDeAlta(p: Paciente, dias: number) {
  const d = await dispositivoDe(p.j.servicioId, p.j.residente);
  const { error } = await d
    .schema("app")
    .rpc("fn_dar_de_alta", { p_estancia: p.estanciaId, p_dias: dias } as never);
  if (error) throw new Error(`alta: ${error.message}`);
  expect(estado(p)).toBe(dias === 0 ? "listo_para_alta" : "prealta");
}

/** Con el dispositivo de la prueba (sacado antes de entrar en el navegador: el enlace es uno). */
async function crearPendiente(
  d: Awaited<ReturnType<typeof dispositivoDe>>,
  p: Paciente,
  tipo: string,
): Promise<string> {
  const { data, error } = await d
    .schema("app")
    .rpc("fn_crear_pendiente", { p_estancia: p.estanciaId, p_tipo: tipo } as never);
  if (error) throw new Error(`pendiente: ${error.message}`);
  return (data as { id: string }).id;
}

async function contexto(
  browser: Browser,
  viewport: { width: number; height: number } = { width: 1280, height: 860 },
): Promise<BrowserContext> {
  const telefono = viewport.width < 900;
  return browser.newContext({
    viewport,
    hasTouch: telefono,
    isMobile: telefono,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function entrar(ctx: BrowserContext, j: Jefatura, nombre = j.residente): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  }
  await page.waitForLoadState("load");
  return page;
}

async function ficha(page: Page, p: Paciente): Promise<Locator> {
  await page.goto(`/censo?paciente=${p.estanciaId}`);
  const f = page.getByRole("dialog", { name: p.paciente, exact: true });
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

const estado = (p: Paciente) =>
  psql(`select estado from public.estancias where id = '${p.estanciaId}'`);
const grave = (p: Paciente) =>
  psql(
    `select grave || ' · ' || coalesce(grave_motivo, '') from public.estancias where id = '${p.estanciaId}'`,
  );
const abiertos = (p: Paciente, tipo: string) =>
  psql(`select count(*) from public.pendientes
         where estancia_id = '${p.estanciaId}' and tipo = '${tipo}' and estado = 'abierto'`);
const tarjetaActual = (page: Page) => page.locator("[data-tarjeta-pase][data-actual]:visible");

// ── Diferir alta ──────────────────────────────────────────────────────────────────
test("390 pase: «＋ Pendiente» a un paciente listo para alta → «Sí, diferir» → «Sí, está grave» → motivo: en evolución y grave", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await paciente(j, "Paciente Prueba Difiere");
  await darDeAlta(p, 0);
  const ctx = await contexto(browser, { width: 390, height: 844 });
  const page = await entrar(ctx, j);
  const errores: string[] = [];
  page.on("pageerror", (x) => errores.push(x.message));
  await page.goto(`/hoy/pase?paciente=${p.estanciaId}&filtro=todos`);
  const pase = page.locator("[data-pase-telefono]");
  const agregar = pase.locator("[data-agregar-pase]");
  await esperarHidratacion(agregar);
  await agregar.tap();
  const modal = page.getByRole("dialog", { name: "Agregar pendiente" });
  await agregarPendiente(modal, { texto: "Rx de control de cadera", tipo: "imagen", toque: true });
  // El pendiente ya quedó; la pregunta, en seguida.
  const difiere = page.getByRole("dialog", { name: "¿Se difiere el alta?" });
  await expect(difiere).toBeVisible({ timeout: 20_000 });
  expect(abiertos(p, "rx_control")).toBe("1");
  await expect(difiere.locator("[data-diferir]")).toHaveText([
    /^No, sigue de alta/,
    /^Sí, diferir/,
  ]);
  await foto(page, "390-1-se-difiere");
  await difiere.locator('[data-diferir="si"]').tap();
  const esGrave = page.getByRole("dialog", { name: "¿Está grave?" });
  await expect(esGrave).toBeVisible();
  await foto(page, "390-2-esta-grave");
  await esGrave.locator('[data-grave="si"]').tap();
  const motivo = page.getByRole("dialog", { name: "¿Por qué está grave?" });
  await expect(motivo).toBeVisible();
  await foto(page, "390-3-motivo-grave");
  await motivo.locator('[data-motivo-grave="Derrame pleural"]').tap();
  await expect(motivo).toBeHidden({ timeout: 20_000 });
  await expect.poll(() => estado(p), { timeout: 15_000 }).toBe("en_evolucion");
  expect(grave(p)).toBe("true · Derrame pleural");
  // Quién y cuándo (0550), y el alta iniciada cancelada por quien difirió.
  expect(
    psql(`select d.grave || ' ' || (d.diferida_por = per.id) || ' ' || (d.pendiente_id is not null)
            || ' ' || (a.cancelada_por = per.id)
            from public.altas_diferidas d
            join public.altas_iniciadas a on a.id = d.alta_iniciada_id
            join public.personal per on per.servicio_id = d.servicio_id and per.nombre_completo = '${j.residente}'
           where d.estancia_id = '${p.estanciaId}'`),
  ).toBe("true true true true");
  expect(abiertos(p, "rx_control")).toBe("1");
  await expect(page.getByText("Alta diferida")).toBeVisible();
  await foto(page, "390-4-diferida");
  expect(errores).toEqual([]);
  await ctx.close();
});

test("1280 ficha: con un pendiente nuevo «No, sigue de alta» no cambia nada; «Diferir alta» → «No» y «Deshacer»", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await paciente(j, "Paciente Prueba Prealta");
  await darDeAlta(p, 2);
  const ctx = await contexto(browser);
  const page = await entrar(ctx, j);
  const f = await ficha(page, p);
  const tarjeta = f.locator("[data-de-alta]");
  await expect(tarjeta).toContainText("Alta en 2 días");
  await foto(page, "1280-1-ficha-de-alta");
  const agregar = f.getByRole("button", { name: "Agregar pendiente", exact: true });
  await esperarHidratacion(agregar);
  await agregar.click();
  await agregarPendiente(page.getByRole("dialog", { name: "Agregar pendiente" }), {
    texto: "Biometría hemática de control",
    tipo: "laboratorio",
  });
  const difiere = page.getByRole("dialog", { name: "¿Se difiere el alta?" });
  await expect(difiere).toBeVisible({ timeout: 20_000 });
  await difiere.locator('[data-diferir="no"]').click();
  await expect(difiere).toBeHidden();
  // El pendiente no impide el alta: sigue en prealta, con su pendiente.
  expect(estado(p)).toBe("prealta");
  expect(abiertos(p, "lab_especial")).toBe("1");
  expect(
    psql(`select count(*) from public.altas_diferidas where estancia_id = '${p.estanciaId}'`),
  ).toBe("0");

  // Se complica: «Diferir alta» en la tarjeta → «¿Está grave?» → «No».
  const diferir = tarjeta.locator("[data-diferir-alta]");
  await diferir.click();
  const esGrave = page.getByRole("dialog", { name: "¿Está grave?" });
  await expect(esGrave).toBeVisible();
  await foto(page, "1280-2-diferir-esta-grave");
  await esGrave.locator('[data-grave="no"]').click();
  await expect.poll(() => estado(p), { timeout: 15_000 }).toBe("en_evolucion");
  expect(grave(p)).toMatch(/^false ·/);
  await expect(f.locator("[data-de-alta]")).toHaveCount(0, { timeout: 15_000 });
  await foto(page, "1280-3-diferida");

  // «Deshacer»: regresa a prealta, con el mismo día.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(() => estado(p), { timeout: 15_000 }).toBe("prealta");
  expect(
    psql(`select a.fecha - (now() at time zone app.zona_horaria_servicio(a.servicio_id))::date
            from public.altas_iniciadas a
           where a.estancia_id = '${p.estanciaId}' and a.cancelada_en is null and a.terminada_en is null`),
  ).toBe("2");
  await expect(f.locator("[data-de-alta]")).toBeVisible({ timeout: 15_000 });
  await ctx.close();
});

// 1521: lo que otra persona hizo con el grave después de diferir se queda, y el aviso lo dice. En teléfono y computadora.
for (const ancho of [390, 1280])
  for (const c of [
    {
      hace: "lo marca grave",
      antes: null,
      pone: "Choque séptico",
      dice: "Sigue grave",
      foto: "sigue-grave",
    },
    {
      hace: "le quita el grave",
      antes: "Posinfartado",
      pone: null,
      dice: "Ya no está grave",
      foto: "ya-no-grave",
    },
  ])
    test(`${ancho} ficha: otra persona ${c.hace} después de diferir; «Deshacer» le regresa el alta y dice «${c.dice}»`, async ({
      browser,
    }) => {
      const j = await sembrarJefatura();
      const p = await paciente(j, "Paciente Prueba Deshace");
      const otra = await dispositivoDe(j.servicioId, j.medicos[0]);
      const marcar = async (motivo: string | null) => {
        const { error } = await otra.schema("app").rpc("fn_marcar_grave", {
          p_estancia: p.estanciaId,
          p_grave: motivo !== null,
          p_motivo: motivo ?? undefined,
        } as never);
        expect(error).toBeNull();
      };
      if (c.antes) await marcar(c.antes);
      await darDeAlta(p, 2);
      const ctx = await contexto(browser, { width: ancho, height: ancho < 900 ? 844 : 860 });
      const page = await entrar(ctx, j);
      const f = await ficha(page, p);
      const diferir = f.locator("[data-de-alta] [data-diferir-alta]");
      await esperarHidratacion(diferir);
      await diferir.click();
      await page.getByRole("dialog", { name: "¿Está grave?" }).locator('[data-grave="no"]').click();
      await expect(page.getByText("Alta diferida")).toBeVisible({ timeout: 20_000 });
      await marcar(c.pone);
      await page.getByRole("button", { name: "Deshacer" }).click();
      await expect(page.getByText(`Sigue de alta · ${c.dice} · ${p.paciente}`)).toBeVisible({
        timeout: 20_000,
      });
      await foto(page, `${ancho}-4-${c.foto}`);
      expect(estado(p)).toBe("prealta");
      expect(grave(p)).toBe(c.pone ? `true · ${c.pone}` : "false ·");
      await ctx.close();
    });

// ── Donadores con la solicitud de hemoderivados ──────────────────────────────────
test("1280 donadores: «Imprimir solicitud» (hemoderivados) → «Confirmar donadores» → cuántos llegaron", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const p = await paciente(j, "Paciente Prueba Donadores");
  const p2 = await paciente(j, "Paciente Prueba Hoja Compartida");
  // Todo lo de la base antes de entrar: el enlace del navegador cierra esta sesión del residente.
  const dsp = await dispositivoDe(j.servicioId, j.residente);
  const id = await crearPendiente(dsp, p, "donadores");
  // Desde u2 (0566): con la hoja de «Transfundir» ya impresa, los donadores nuevos NO la
  // comparten; nacen en «pedir» con su Solicitud de donación.
  const t = await crearPendiente(dsp, p2, "transfundir");
  const emitida = await dsp.schema("app").rpc("fn_emitir_formato", {
    p_estancia: p2.estanciaId,
    p_formato: "transfusion",
    p_contenido: { producto: "concentrado", prioridad: "urgente", paquetes: 2 },
    p_pendiente: t,
    p_clave: randomUUID(),
    p_marcar_solicitud: false,
  } as never);
  if (emitida.error) throw new Error(`emitir: ${emitida.error.message}`);
  const hojaT = (emitida.data as { id: string }).id;
  const impresa = await dsp
    .schema("app")
    .rpc("fn_marcar_solicitud_impresa", { p_formato_emitido: hojaT } as never);
  if (impresa.error) throw new Error(`impresa: ${impresa.error.message}`);
  const otro = await crearPendiente(dsp, p2, "donadores");
  expect(
    psql(`select count(*) from public.pendiente_solicitudes
           where pendiente_id = '${otro}' and deshecha_en is null`),
  ).toBe("0");
  const ctx = await contexto(browser);
  const page = await entrar(ctx, j);
  const f = await ficha(page, p);
  const r = f.locator(`[id="pendiente-${id}"] > button`);
  await expect(r).toHaveAccessibleName(/^Imprimir solicitud: Donadores de sangre/, {
    timeout: 20_000,
  });
  await esperarHidratacion(r);
  await r.click();
  const hoja = page.getByRole("dialog", { name: /Imprimir solicitud · Hemoderivados/ });
  await expect(hoja).toBeVisible({ timeout: 20_000 });
  await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
    "aria-busy",
    "true",
    { timeout: 45_000 },
  );
  await foto(page, "1280-4-solicitud-donadores");
  const pdf = await imprimirFormato(page, hoja);
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(
    psql(`select f.formato || ' ' || (s.folio = f.folio)
            from public.pendiente_solicitudes s join public.formatos_emitidos f on f.id = s.formato_emitido_id
           where s.pendiente_id = '${id}' and s.deshecha_en is null`),
  ).toBe("transfusion true");
  await expect(f.locator(`[id="pendiente-${id}"]`)).toContainText("Confirmar donadores", {
    timeout: 20_000,
  });
  await r.click();
  // Recién impresa: primero pregunta si la hoja salió.
  await page.locator("[data-ya-lo-recabe]").click();
  const cierre = page.getByRole("dialog", { name: "¿Cuántos paquetes llegaron?" });
  await expect(cierre).toBeVisible();
  await foto(page, "1280-5-confirmar-donadores");
  await cierre.getByRole("radio", { name: "2", exact: true }).click();
  await cierre.getByRole("button", { name: "Guardar 2" }).click();
  await expect
    .poll(
      () =>
        psql(
          `select estado || ' · ' || coalesce(cierre_nota, '') from public.pendientes where id = '${id}'`,
        ),
      { timeout: 15_000 },
    )
    .toBe("resuelto ·");
  await expect(f.locator("[data-donadores-ficha]")).toHaveText("Donadores: 2");

  // Preparado antes de entrar: con la hoja de «Transfundir» ya impresa, los donadores nuevos
  // piden su propia solicitud (0566).
  await ficha(page, p2);
  await expect(page.locator(`[id="pendiente-${otro}"] > button`)).toHaveAccessibleName(
    /^Imprimir solicitud: Donadores de sangre/,
    { timeout: 20_000 },
  );
  await ctx.close();
});

// ── «Iniciar protocolo» en la tarjeta del pase ────────────────────────────────────
test("390 pase: «Dar de alta» e «Iniciar protocolo» en un renglón; el protocolo regresa al mismo paciente", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  // Dos pacientes: se abre el segundo para que «el mismo» no sea el primero por casualidad.
  await paciente(j, "Paciente Prueba Uno", "301");
  const p = await paciente(j, "Paciente Prueba Dos", "302");
  const ctx = await contexto(browser, { width: 390, height: 844 });
  const page = await entrar(ctx, j);
  await page.goto(`/hoy/pase?paciente=${p.estanciaId}&filtro=todos`);
  const pase = page.locator("[data-pase-telefono]");
  const protocolo = pase.locator("[data-protocolo-pase]");
  await esperarHidratacion(protocolo);
  await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", p.estanciaId);
  await expect(protocolo).toHaveAccessibleName("Iniciar protocolo quirúrgico");
  // Mismo renglón, mitad y mitad.
  const [a, b] = [
    (await pase.locator("[data-dar-de-alta]").boundingBox())!,
    (await protocolo.boundingBox())!,
  ];
  expect(Math.abs(a.y - b.y)).toBeLessThan(1);
  expect(Math.abs(a.width - b.width)).toBeLessThan(2);
  await foto(page, "390-5-pase-alta-y-protocolo");
  await protocolo.tap();
  const d = page.getByRole("dialog", { name: "Iniciar protocolo quirúrgico" });
  await expect(d).toBeVisible({ timeout: 20_000 });
  await foto(page, "390-6-protocolo-desde-el-pase");
  // «¿Requiere material de osteosíntesis?» es obligatoria y sin valor por omisión (0968).
  await d.locator("#o-material-no").tap();
  await d.locator("#f-iniciar-protocolo").tap();
  await expect(d).toBeHidden({ timeout: 20_000 });
  // De vuelta en el pase, en el mismo paciente.
  await expect(page).toHaveURL(/\/hoy\/pase/, { timeout: 20_000 });
  await expect(tarjetaActual(page)).toHaveAttribute("data-tarjeta-pase", p.estanciaId, {
    timeout: 20_000,
  });
  expect(estado(p)).toBe("recien_ingresado");
  // Ya en protocolo: ni «Iniciar protocolo» ni «Dar de alta».
  await expect(pase.locator("[data-protocolo-pase]")).toHaveCount(0, { timeout: 15_000 });
  await expect(pase.locator("[data-dar-de-alta]")).toHaveCount(0);
  await foto(page, "390-7-de-vuelta-en-el-pase");
  await ctx.close();
});

for (const [ancho, alto] of [
  [390, 560],
  [320, 568],
  [844, 390],
] as const) {
  test(`${ancho}×${alto}: «Dar de alta», «Iniciar protocolo», «＋ Pendiente» y «Visto» caben sin encimarse`, async ({
    browser,
  }) => {
    const j = await sembrarJefatura();
    const p = await paciente(j, "Paciente Prueba Medidas");
    const ctx = await contexto(browser, { width: ancho, height: alto });
    const page = await entrar(ctx, j);
    await page.goto(`/hoy/pase?paciente=${p.estanciaId}&filtro=todos`);
    const pase = page.locator("[data-pase-telefono]");
    await esperarHidratacion(pase.locator("[data-protocolo-pase]"));
    const selectores = [
      "[data-dar-de-alta]",
      "[data-protocolo-pase]",
      "[data-agregar-pase]",
      "[data-visto]",
    ];
    const cajas = [];
    for (const s of selectores) {
      const l = pase.locator(s);
      // Ya en reposo (la tarjeta se vuelve a pintar al hidratar).
      await expect(l).toBeVisible({ timeout: 20_000 });
      await expect.poll(async () => (await l.boundingBox())?.width ?? 0).toBeGreaterThan(0);
      const r = (await l.boundingBox())!;
      expect(r, s).not.toBeNull();
      // Dentro de la pantalla, tocable (el centro es suyo) y sin texto cortado.
      expect(r.x, s).toBeGreaterThanOrEqual(0);
      expect(r.y, s).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width, s).toBeLessThanOrEqual(ancho + 0.5);
      expect(r.y + r.height, s).toBeLessThanOrEqual(alto + 0.5);
      const medida = await l.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return {
          propio: !!x && (x === el || el.contains(x)),
          desborda: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
        };
      });
      expect(medida.propio, `${s} tocable`).toBe(true);
      expect(medida.desborda, `${s} sin texto cortado`).toBe(false);
      await l.click({ trial: true, timeout: 5_000 });
      cajas.push(r);
    }
    for (let i = 0; i < cajas.length; i++)
      for (let k = i + 1; k < cajas.length; k++) {
        const [a, b] = [cajas[i], cajas[k]];
        const encima =
          a.x < b.x + b.width - 0.5 &&
          b.x < a.x + a.width - 0.5 &&
          a.y < b.y + b.height - 0.5 &&
          b.y < a.y + a.height - 0.5;
        expect(encima, `${selectores[i]} y ${selectores[k]}`).toBe(false);
      }
    // La tarjeta termina sobre el renglón de acciones y conserva alto útil.
    const t = (await tarjetaActual(page).boundingBox())!;
    expect(t.y + t.height).toBeLessThanOrEqual(cajas[0].y + 0.5);
    expect(t.height, "la tarjeta conserva alto útil").toBeGreaterThanOrEqual(120);
    await foto(page, `${ancho}x${alto}-pase-alta-y-protocolo`);
    await ctx.close();
  });
}
