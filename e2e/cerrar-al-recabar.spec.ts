import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { recibeToques } from "./apoyo/reposo";
import { randomUUID } from "node:crypto";
import { nssFicticio } from "./apoyo/censo";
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

/**
 * Regresión del 5 dic (staging, Ángel): en /pendientes, residente en computadora, «Lo mío, en
 * curso · Recabar Hb posquirúrgica 1 de 1» de un operado de urgencia sin registro que espera cama;
 * «Capturar resultados [Enter]», todos los valores, «Guardar»… «Laboratorios guardados» en verde y
 * la tarjeta se quedaba. Causa: la captura no mandaba el pendiente y la base dedujo
 * «prequirúrgico» (sin fila en cirugias). Arreglo (0593): la captura manda el pendiente y la base
 * cierra ESE; la vía posquirúrgica cuenta como posquirúrgica; si algo sigue abierto, la pantalla
 * dice qué falta.
 *
 * Aquí, un caso por cada tipo que se cierra en el segundo tiempo del modo pendientes (escritorio,
 * con el teclado): ninguno se guarda «en verde» y se queda abierto en silencio. Datos ficticios;
 * nada depende de la hora (las tomas son «Hoy» y los pendientes nacen al momento).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const ESCRITORIO = { width: 1280, height: 860 };
const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};

interface Caso {
  j: Jefatura;
  estanciaId: string;
  pendienteId: string;
  paciente: string;
}

/** Un paciente con un solo pendiente abierto, ya en su segundo tiempo si tiene ciclo. */
async function caso(
  tipo: string,
  opciones: {
    cama?: string;
    cirugia?: boolean;
    /** Ingreso posquirúrgico con «cirugía de urgencia» (sin registro: solo el cirujano). */
    urgenciaSinRegistro?: boolean;
    descripcion?: string;
    /** Sin primer tiempo (pendientes de un paso). */
    sinCiclo?: boolean;
  } = {},
): Promise<Caso> {
  const s = Math.random().toString(16).slice(2, 6);
  const paciente = `Paciente Prueba Cierre ${s}`;
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const cirujano = opciones.urgenciaSinRegistro
    ? psql(`select id from public.personal where servicio_id = '${uuid(j.servicioId)}'
             and nombre_completo = '${j.medicos[0]}'`)
    : null;
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: paciente,
    p_via_ingreso: opciones.urgenciaSinRegistro ? "posquirurgico" : "urgencias",
    ...(cirujano ? { p_cirujano_id: cirujano } : {}),
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S72.1",
    p_diagnostico_texto: "Fractura de prueba",
    p_lado: "izquierdo",
    ...(opciones.cama ? { p_cama: opciones.cama } : {}),
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_requiere_protocolo: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const estanciaId = uuid((data as { estancia_id: string }).estancia_id);
  if (opciones.cirugia) {
    // Cirugía realizada de esta estancia, con salida hace 3 h (lo que dejaría la programación).
    psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                       entrada_quirofano, salida_quirofano)
          select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'realizada',
                 now() - interval '5 hours', now() - interval '3 hours'
            from public.estancias e where e.id = '${estanciaId}'`);
  }
  // Ya actualizado hoy: el modo no propone «Actualizar hoy» antes del pendiente bajo prueba.
  const act = await d.schema("app").rpc("fn_actualizacion_diaria", {
    p_estancia: estanciaId,
    p_valor: "sigue_igual",
  } as never);
  if (act.error) throw new Error(`actualizar hoy: ${act.error.message}`);
  // Piso limpio: solo el pendiente bajo prueba.
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
         where estancia_id = '${estanciaId}' and estado = 'abierto'`);
  const p = await d.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: estanciaId,
    p_tipo: tipo,
    ...(opciones.descripcion ? { p_descripcion: opciones.descripcion } : {}),
  } as never);
  if (p.error) throw new Error(`pendiente ${tipo}: ${p.error.message}`);
  const pendienteId = uuid((p.data as { id: string }).id);
  if (!opciones.sinCiclo) {
    const sol = await d.schema("app").rpc("fn_pendiente_solicitar", {
      p_pendiente: pendienteId,
      p_clave: randomUUID(),
    } as never);
    if (sol.error) throw new Error(`solicitar ${tipo}: ${sol.error.message}`);
  }
  return { j, estanciaId, pendienteId, paciente };
}

async function entrar(browser: Browser, c: Caso): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: ESCRITORIO,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(c.j.servicioId, c.j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  return page;
}

const estado = (id: string) =>
  psql(
    `select estado || coalesce(' · ' || cierre_nota, '') from public.pendientes where id = '${id}'`,
  );
const contextoUltimaBateria = (e: string) =>
  psql(`select contexto from public.baterias_laboratorio where estancia_id = '${e}'
         order by creado_en desc limit 1`);

/** Escritorio: Empezar (Enter) → la acción del segundo tiempo (Enter). Devuelve «Lo mío». */
async function abrirDesdeElModo(page: Page, accion: string | RegExp): Promise<Locator> {
  await page.goto("/pendientes?vista=modo");
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) await enterado.click();
  const mesa = page.locator("[data-modo-escritorio]");
  await page.getByRole("radio", { name: "Escritorio" }).click();
  await expect(mesa.locator("[data-propuesta]")).toBeVisible({ timeout: 20_000 });
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Enter");
  const mio = mesa.locator('[data-caja="mio"]');
  await expect(mio).toContainText(/Lo mío, en curso/i, { timeout: 20_000 });
  await expect(mio.locator("[data-hacer]")).toContainText(accion);
  await recibeToques(page);
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Enter");
  return mio;
}

/** El modal «Capturar laboratorios»: «Hoy», los valores dados y «Guardar». */
async function capturar(page: Page, valores: Partial<Record<string, string>>) {
  const modal = page.getByRole("dialog", { name: "Capturar laboratorios" });
  await expect(modal).toBeVisible();
  await modal.getByRole("radio", { name: "Hoy", exact: true }).click();
  for (const [k, v] of Object.entries(valores)) {
    if (v) await modal.locator(`input[data-bateria-campo="${k}"]`).fill(v);
  }
  await modal.getByRole("button", { name: "Guardar" }).click();
  await expect(modal).toBeHidden({ timeout: 30_000 });
}

const TODOS = { hb: "11.2", tp: "12.5", plaquetas: "250", glucosa: "98", tsh: "2.1" };

/** Se cerró: en la base y la tarjeta se fue de «Lo mío» (también tras el sondeo de 8 s). */
async function seCerro(page: Page, mio: Locator, c: Caso, texto: string | RegExp) {
  await expect.poll(() => estado(c.pendienteId), { timeout: 15_000 }).toMatch(/^resuelto/);
  await page.waitForTimeout(9_000);
  await expect(mio).not.toContainText(texto);
}

// ── Laboratorios ─────────────────────────────────────────────────────────────
test.describe("se cierran capturando laboratorios", () => {
  test("Hb posquirúrgica, el caso de Ángel: operado de urgencia sin registro, esperando cama", async ({
    browser,
  }) => {
    const c = await caso("hb_posquirurgica", { urgenciaSinRegistro: true });
    expect(
      psql(`select via_ingreso || ' · ' || coalesce(cama, 'sin cama') || ' · cirugías: ' ||
                   (select count(*) from public.cirugias x where x.estancia_id = e.id)
              from public.estancias e where e.id = '${c.estanciaId}'`),
    ).toBe("posquirurgico · sin cama · cirugías: 0");
    const page = await entrar(browser, c);
    const mio = await abrirDesdeElModo(page, "Capturar resultados");
    await capturar(page, TODOS);
    await expect(page.getByText("Laboratorios guardados")).toBeVisible();
    await expect(page.getByText(/Recabar Hb posquirúrgica quedó resuelto/)).toBeVisible();
    expect(contextoUltimaBateria(c.estanciaId)).toBe("posquirurgico");
    await seCerro(page, mio, c, "Recabar Hb posquirúrgica");
    expect(estado(c.pendienteId)).toBe("resuelto · Resultados capturados");
    // Ni recargando vuelve.
    await page.reload();
    await expect(page.locator('[data-modo-escritorio] [data-caja="mio"]')).not.toContainText(
      "Recabar Hb posquirúrgica",
    );
  });

  test("Hb posquirúrgica de urgencias sin operar: no nace (0640, «No está operado»)", async () => {
    // Antes nacía en cualquier paciente; desde 0640 solo en un operado (cirugía realizada o
    // ingreso posquirúrgico). La base la rechaza con el mismo porqué que muestra la lista.
    await expect(caso("hb_posquirurgica")).rejects.toThrow(/No está operado/);
  });

  test("Hb posquirúrgica con cama y cirugía realizada (lo que ya funcionaba)", async ({
    browser,
  }) => {
    const c = await caso("hb_posquirurgica", { cama: "305", cirugia: true });
    const page = await entrar(browser, c);
    const mio = await abrirDesdeElModo(page, "Capturar resultados");
    await capturar(page, TODOS);
    expect(contextoUltimaBateria(c.estanciaId)).toBe("posquirurgico");
    await seCerro(page, mio, c, "Recabar Hb posquirúrgica");
  });

  test("Hb posquirúrgica sin Hb: se guarda, pero dice que falta la Hb y la tarjeta se queda", async ({
    browser,
  }) => {
    const c = await caso("hb_posquirurgica", { cama: "306", cirugia: true });
    const page = await entrar(browser, c);
    const mio = await abrirDesdeElModo(page, "Capturar resultados");
    await capturar(page, { glucosa: "120" });
    await expect(page.getByText("Guardados, pero sigue pendiente")).toBeVisible();
    await expect(page.getByText(/Recabar Hb posquirúrgica: falta Hb/)).toBeVisible();
    await expect(page.getByText("Laboratorios guardados")).toHaveCount(0);
    expect(estado(c.pendienteId)).toBe("abierto");
    await page.waitForTimeout(9_000);
    await expect(mio).toContainText("Recabar Hb posquirúrgica");
  });

  test("laboratorios prequirúrgicos completos (Hb, TP y plaquetas)", async ({ browser }) => {
    const c = await caso("labs_prequirurgicos");
    const page = await entrar(browser, c);
    const mio = await abrirDesdeElModo(page, "Capturar resultados");
    await capturar(page, { hb: "13", tp: "12", plaquetas: "250" });
    await expect(page.getByText(/Laboratorios prequirúrgicos quedó resuelto/)).toBeVisible();
    await seCerro(page, mio, c, "Recabar laboratorios");
  });

  test("laboratorios prequirúrgicos con solo la Hb: dice que faltan TP y plaquetas", async ({
    browser,
  }) => {
    const c = await caso("labs_prequirurgicos");
    const page = await entrar(browser, c);
    const mio = await abrirDesdeElModo(page, "Capturar resultados");
    await capturar(page, { hb: "13" });
    await expect(page.getByText("Guardados, pero sigue pendiente")).toBeVisible();
    await expect(page.getByText(/Laboratorios prequirúrgicos: falta TP y plaquetas/)).toBeVisible();
    expect(estado(c.pendienteId)).toBe("abierto");
    await page.waitForTimeout(9_000);
    await expect(mio).toContainText("Recabar laboratorios");
  });

  test("actualizar laboratorios: cualquier valor lo cierra", async ({ browser }) => {
    const c = await caso("actualizar_labs");
    const page = await entrar(browser, c);
    const mio = await abrirDesdeElModo(page, "Capturar resultados");
    await capturar(page, { glucosa: "105" });
    await seCerro(page, mio, c, "Recabar laboratorios");
  });

  test("tomar TSH: la TSH lo cierra", async ({ browser }) => {
    const c = await caso("tomar_tsh");
    const page = await entrar(browser, c);
    const mio = await abrirDesdeElModo(page, "Capturar resultados");
    await capturar(page, { tsh: "2.4" });
    await expect(page.getByText(/Recabar TSH quedó resuelto/)).toBeVisible();
    await seCerro(page, mio, c, "Recabar TSH");
  });
});

// VPO y VPA en su segundo tiempo no son tarea del modo: la pelota es del valorador (hilo de la
// valoración viva, 0462); se cierran desde su embudo o la ficha. Su cierre con la valoración lo
// cubren supabase/tests/467 y 591; «No apto» deja el pendiente abierto a propósito (hay que
// revalorar) y ahora lo dice en naranja (CicloPendiente).

// ── «Ya está», transfusión y pendiente simple ─────────────────────────────────
// Una imagen abre su hoja de fotos (Ángel, 26 dic): aquí, su salida sin foto; lo demás, en foto-al-recabar.spec.ts.
const IMAGENES: { tipo: string; descripcion?: string }[] = [
  { tipo: "rx_lesion" },
  { tipo: "rx_torax" },
  { tipo: "rx_control", descripcion: "Radiografía de control de cadera" },
  { tipo: "ecg" },
  { tipo: "estudio_gabinete", descripcion: "Ecocardiograma" },
];

const YA_ESTA: { tipo: string; descripcion?: string }[] = [
  { tipo: "interconsulta", descripcion: "Cardiología" },
  { tipo: "otra_unidad", descripcion: "UMAE de prueba" },
  { tipo: "hoja_quirurgica" },
  { tipo: "consentimiento" },
  // El material ya no tiene segundo tiempo: termina al imprimir o entregar (0642; ver
  // iniciar-protocolo.spec.ts).
];

test.describe("se cierran con «Ya está»", () => {
  for (const t of YA_ESTA)
    test(`${t.tipo}`, async ({ browser }) => {
      const c = await caso(t.tipo, { descripcion: t.descripcion });
      const page = await entrar(browser, c);
      const mio = await abrirDesdeElModo(page, "Ya está");
      const hoja = page.getByRole("dialog");
      await expect(hoja.locator("[data-cerrar-ciclo]")).toHaveText("Ya está");
      await hoja.locator("[data-cerrar-ciclo]").click();
      await expect(hoja).toBeHidden({ timeout: 20_000 });
      await expect.poll(() => estado(c.pendienteId), { timeout: 15_000 }).toMatch(/^resuelto/);
      await page.waitForTimeout(9_000);
      await expect(mio.locator("[data-hacer]")).toHaveCount(0);
    });

  test("donadores: «Decir cuántos llegaron»", async ({ browser }) => {
    const c = await caso("donadores");
    const page = await entrar(browser, c);
    const mio = await abrirDesdeElModo(page, "Decir cuántos llegaron");
    const hoja = page.getByRole("dialog", { name: "¿Cuántos paquetes llegaron?" });
    await hoja.getByRole("radio", { name: "1", exact: true }).click();
    await hoja.locator("[data-guardar-donadores]").click();
    await expect(hoja).toBeHidden({ timeout: 20_000 });
    await expect.poll(() => estado(c.pendienteId), { timeout: 15_000 }).toBe("resuelto");
    await page.waitForTimeout(9_000);
    await expect(mio.locator("[data-hacer]")).toHaveCount(0);
  });

  for (const t of IMAGENES)
    test(`${t.tipo}: «Ya está, sin foto»`, async ({ browser }) => {
      const c = await caso(t.tipo, { descripcion: t.descripcion });
      const page = await entrar(browser, c);
      const mio = await abrirDesdeElModo(page, "Tomar foto");
      const hoja = page.getByRole("dialog");
      await hoja.getByRole("button", { name: "Ya está, sin foto" }).click();
      await expect(hoja).toBeHidden({ timeout: 20_000 });
      await expect.poll(() => estado(c.pendienteId), { timeout: 15_000 }).toBe("resuelto");
      await page.waitForTimeout(9_000);
      await expect(mio.locator("[data-hacer]")).toHaveCount(0);
    });

  // u1 (0650; Ángel, 6 dic): «Sí, laboratorio especial debe pedir resultado»; desde el pedido 98 (26 dic), como
  // laboratorio y con el día de la toma.
  test("lab_especial: «Capturar resultado» lo guarda como laboratorio", async ({ browser }) => {
    const c = await caso("lab_especial", { descripcion: "Ferritina" });
    const page = await entrar(browser, c);
    const mio = await abrirDesdeElModo(page, "Capturar resultado");
    const hoja = page.getByRole("dialog", { name: "Capturar laboratorios" });
    const suyo = hoja.getByRole("group", { name: "Resultado de Ferritina" });
    await expect(suyo.getByLabel("Unidad")).toHaveValue("ng/mL");
    await suyo.getByLabel("Valor").fill("480");
    await hoja.getByRole("radio", { name: "Hoy", exact: true }).click();
    await hoja.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(hoja).toBeHidden({ timeout: 20_000 });
    await seCerro(page, mio, c, "Ferritina");
  });

  test("transfundir: «Ya se transfundió»", async ({ browser }) => {
    const c = await caso("transfundir");
    const page = await entrar(browser, c);
    const mio = await abrirDesdeElModo(page, "Hecho: transfundido");
    const hoja = page.getByRole("dialog");
    await hoja.getByRole("button", { name: "Ya se transfundió" }).click();
    await expect(hoja).toBeHidden({ timeout: 20_000 });
    await seCerro(page, mio, c, "Transfundir");
  });

  test("pendiente simple: un toque, sin «¿Quedó hecho?» (p9)", async ({ browser }) => {
    const c = await caso("otro", { descripcion: "Hablar con la familia", sinCiclo: true });
    const page = await entrar(browser, c);
    const mio = await abrirDesdeElModo(page, "Hecho");
    await expect(page.getByRole("dialog", { name: "¿Quedó hecho?" })).toHaveCount(0);
    await seCerro(page, mio, c, "Hablar con la familia");
  });
});
