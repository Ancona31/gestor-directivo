import { expect, test, type Locator, type Page } from "@playwright/test";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import { avisoVisto, tarjetaVista } from "./apoyo/avisos";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";

/**
 * «¿Va a requerir cirugía?» e «Iniciar protocolo quirúrgico» entre dos personas (1474): la que llega después ve qué hay, quién lo
 * puso y elige. Una persona sola no ve nada nuevo. La otra persona guarda desde su equipo, sin pantalla.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const resultado = (page: Page) => page.locator("[data-prueba=resultado-salida]:visible");
const choque = (page: Page) => page.locator("[data-prueba=choque-de-guardado]");
const tarjeta = (page: Page, titulo: string) => page.getByRole("dialog", { name: titulo });
const renglon = (t: Locator, cual: "ahora" | "tuyo") =>
  t.locator(`[data-choque-renglon="${cual}"]`);
const respuestas = (id: string) =>
  psql(`select concat_ws(' ', requiere_protocolo, coalesce(requiere_material::text, 'sin contestar'))
          from public.estancias where id = '${id}'`);

const CAPTURAS = process.env.CAPTURAS_REQUIERE;
async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

async function conPregunta(encendida: boolean) {
  const s = await sembrarCensoIngreso();
  psql(`select app.proteger_guardados('${s.servicioId}', 'piso', ${encendida})`);
  const { estanciaId } = await pacienteEn(s, { nombre: `Paciente Prueba Requiere ${s.sufijo}` });
  const c = await dispositivoDe(s.servicioId, s.medicos[1].nombre);
  const otra = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await c.schema("app").rpc(fn as never, args as never);
    if (error) throw new Error(`${fn}: ${error.message}`);
  };
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_nota = 'prueba'
         where estancia_id = '${estanciaId}' and estado = 'abierto'`);
  psql(`update public.estancias set requiere_protocolo = false, requiere_material = null, estado = 'en_evolucion'
         where id = '${estanciaId}'`);
  await otra("fn_crear_pendiente", { p_estancia: estanciaId, p_tipo: "preguntar_cirugia" });
  return { s, estanciaId, otra };
}

for (const { ancho, encendida } of [
  { ancho: 390, encendida: false },
  { ancho: 1280, encendida: true },
]) {
  const viewport = { width: ancho, height: ancho < 1024 ? 844 : 900 };
  const como = `${ancho} px, protección ${encendida ? "encendida" : "apagada"}`;

  test(`¿requiere cirugía?, ${como}: sola no ve nada nuevo; si otra ya contestó, elige`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const { s, estanciaId, otra } = await conPregunta(encendida);
    await entrarComoResidente(page, s);
    await page.goto(`/censo/${estanciaId}/requiere-cirugia`);
    await expect(opcion(page, /^Sí, se va a operar/)).toBeVisible({ timeout: 20_000 });
    await otra("fn_responder_cirugia", {
      p_estancia: estanciaId,
      p_requiere: true,
      p_material: true,
    });
    await opcion(page, /^No/).click();
    const t = tarjeta(page, "Ya contestaron si requiere cirugía");
    await expect(renglon(t, "ahora")).toContainText("Sí requiere cirugía", { timeout: 20_000 });
    await expect(renglon(t, "ahora")).toContainText(/Dos · \d\d:\d\d/);
    await expect(renglon(t, "tuyo")).toContainText("No requiere cirugía");
    await foto(page, `cirugia-${ancho}`);
    expect(respuestas(estanciaId)).toBe("t true");
    await tarjetaVista(page);
    await t.getByRole("button", { name: "Poner que no" }).click();
    await expect(resultado(page)).toHaveText("Seguimiento diario", { timeout: 20_000 });
    expect(respuestas(estanciaId)).toMatch(/^f /);
  });

  test(`iniciar protocolo, ${como}: material de otra persona; «Deshacer» lo regresa`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const { s, estanciaId, otra } = await conPregunta(encendida);
    await entrarComoResidente(page, s);
    const abrir = async () => {
      await page.goto(`/censo/${estanciaId}/iniciar-protocolo`);
      const b = page.locator("#o-material-no");
      await expect(b).toBeVisible({ timeout: 20_000 });
      await b.click();
    };

    // Una persona sola: los mismos toques y ningún aviso.
    await abrir();
    await page.locator("#f-iniciar-protocolo").click();
    await expect(resultado(page)).toBeVisible({ timeout: 20_000 });
    expect(respuestas(estanciaId)).toBe("t false");
    await page.getByRole("button", { name: "Deshacer", exact: true }).click();
    await expect.poll(() => respuestas(estanciaId)).toBe("f sin contestar");
    await expect(choque(page)).toHaveCount(0);

    await abrir();
    await otra("fn_contestar_material", { p_estancia: estanciaId, p_requiere: true });
    await page.locator("#f-iniciar-protocolo").click();
    const t = tarjeta(page, "Ya contestaron si requiere material");
    // El toque que venía para el botón de abajo no contesta en la tarjeta, aunque caiga en ella.
    await t.getByRole("button", { name: /de todos modos$/ }).dispatchEvent("click");
    await expect(renglon(t, "ahora")).toContainText("Sí requiere material", { timeout: 20_000 });
    await expect(renglon(t, "ahora")).toContainText(/Dos · \d\d:\d\d/);
    await foto(page, `protocolo-${ancho}`);
    expect(respuestas(estanciaId)).toBe("f true");
    await tarjetaVista(page);
    await t.getByRole("button", { name: /de todos modos$/ }).click();
    await expect(resultado(page)).toBeVisible({ timeout: 20_000 });
    expect(respuestas(estanciaId)).toBe("t false");
    await page.getByRole("button", { name: "Deshacer", exact: true }).click();
    await expect.poll(() => respuestas(estanciaId)).toBe("f true");

    // Si otra persona lo cambió después, «Deshacer» no toca nada y lo enseña.
    await page.goto(`/censo/${estanciaId}/iniciar-protocolo`);
    await page.locator("#f-iniciar-protocolo").click();
    await expect(resultado(page)).toBeVisible({ timeout: 20_000 });
    await otra("fn_responder_cirugia", { p_estancia: estanciaId, p_requiere: false });
    await page.getByRole("button", { name: "Deshacer", exact: true }).click();
    const u = tarjeta(page, "Ya no se puede deshacer");
    await expect(renglon(u, "ahora").first()).toContainText("No requiere cirugía", {
      timeout: 20_000,
    });
    await foto(page, `deshacer-${ancho}`);
    await u.getByRole("button", { name: "Entendido" }).click();
    expect(respuestas(estanciaId)).toBe("f true");
  });
}

// ── Volver con «atrás» y retomar a medias ──
const T = { timeout: 20_000 };
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const aviso = (page: Page, dato?: string) =>
  actual(page).locator(dato ? `[data-cambio="${dato}"]` : "[data-cambio]");
const MATERIAL = "¿Requiere material de osteosíntesis?";
const YA_CIRUGIA = "Ya contestaron si requiere cirugía";

/** Dentro de la app, sin volver a cargarla. */
async function irAMas(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { next: { router: { push: (h: string) => void } } };
    w.next.router.push("/mas");
  });
  await expect(page).toHaveURL((u) => u.pathname === "/mas", T);
}
async function volver(page: Page) {
  await page.goBack();
  await expect(page).toHaveURL(/\/requiere-cirugia$/, T);
  await expect(page.locator("[data-actualizando]")).toHaveCount(0, T);
}

for (const ancho of [390, 1280]) {
  /** Abre la pregunta y, si se pide, contesta «Sí»: queda en la de material. */
  const abrir = async (page: Page, contestar: boolean) => {
    await page.setViewportSize({ width: ancho, height: ancho < 1024 ? 844 : 900 });
    const d = await conPregunta(true);
    await entrarComoResidente(page, d.s);
    await page.goto(`/censo/${d.estanciaId}/requiere-cirugia`);
    await expect(opcion(page, /^Sí, se va a operar/)).toBeVisible(T);
    await esperarHidratacion(opcion(page, /^Sí, se va a operar/));
    if (contestar) {
      await opcion(page, /^Sí, se va a operar/).click();
      await expect(pregunta(page)).toHaveText(MATERIAL);
      await page.waitForTimeout(500); // el borrador se guarda 200 ms después
    }
    return {
      ...d,
      contestaQueNo: () =>
        d.otra("fn_responder_cirugia", { p_estancia: d.estanciaId, p_requiere: false }),
    };
  };

  test(`a medias, retomar el borrador, ${ancho} px: avisa, lo contestado sigue y no se pisa sin elegir`, async ({
    page,
  }) => {
    const d = await abrir(page, true);
    await d.contestaQueNo();
    await page.reload();
    await expect(aviso(page, "cirugia")).toContainText("Ahora: No requiere cirugía", T);
    await expect(pregunta(page)).toHaveText(MATERIAL);
    await page.waitForTimeout(1_500); // aunque ya se haya visto, lo que contestó es de antes
    await opcion(page, /^No requiere material/).click();
    const t = tarjeta(page, YA_CIRUGIA);
    await expect(renglon(t, "ahora")).toContainText("No requiere cirugía", T);
    await expect(renglon(t, "ahora")).toContainText(/Dos · \d\d:\d\d/);
    await expect(renglon(t, "tuyo")).toContainText("Sí requiere cirugía");
    expect(respuestas(d.estanciaId)).toBe("f sin contestar");
    // Lo que contestó sigue: un toque más y se guarda lo suyo.
    await tarjetaVista(page);
    await t.getByRole("button", { name: "Poner que sí" }).click();
    await expect(resultado(page)).toHaveText("Entra al protocolo prequirúrgico", T);
    expect(respuestas(d.estanciaId)).toBe("t false");
  });

  test(`a medias, retomar el borrador, ${ancho} px: sin cambios guarda a la primera y sin aviso`, async ({
    page,
  }) => {
    const d = await abrir(page, true);
    await page.reload();
    await expect(pregunta(page)).toHaveText(MATERIAL, T);
    await expect(aviso(page)).toHaveCount(0);
    await opcion(page, /^No requiere material/).click();
    await expect(resultado(page)).toHaveText("Entra al protocolo prequirúrgico", T);
    await expect(choque(page)).toHaveCount(0);
    expect(respuestas(d.estanciaId)).toBe("t false");
  });

  // Con «atrás» sigue lo contestado a medias, igual que tras recargar.
  test(`a medias, volver con «atrás», ${ancho} px: avisa, lo contestado sigue y no se pisa sin elegir`, async ({
    page,
  }) => {
    const d = await abrir(page, true);
    await irAMas(page);
    await d.contestaQueNo();
    await volver(page);
    await expect(aviso(page, "cirugia")).toContainText("Ahora: No requiere cirugía", T);
    await expect(pregunta(page)).toHaveText(MATERIAL);
    expect(respuestas(d.estanciaId)).toBe("f sin contestar");
    await page.waitForTimeout(1_500); // aunque ya se haya visto, lo que contestó es de antes
    await opcion(page, /^No requiere material/).click();
    const t = tarjeta(page, YA_CIRUGIA);
    await expect(renglon(t, "ahora")).toContainText("No requiere cirugía", T);
    expect(respuestas(d.estanciaId)).toBe("f sin contestar");
    await tarjetaVista(page);
    await t.getByRole("button", { name: "Poner que sí" }).click();
    await expect(resultado(page)).toHaveText("Entra al protocolo prequirúrgico", T);
    expect(respuestas(d.estanciaId)).toBe("t false");
  });

  test(`a medias, volver con «atrás», ${ancho} px: si contesta antes de ver lo de ahora, no lo pisa y elige`, async ({
    page,
  }) => {
    const d = await abrir(page, true);
    await irAMas(page);
    await d.contestaQueNo();
    await page.route("**/*", async (ruta) => {
      const h = ruta.request().headers();
      if (h["rsc"] && !h["next-router-prefetch"]) await new Promise((ok) => setTimeout(ok, 3_000));
      await ruta.fallback();
    });
    await page.goBack();
    await expect(pregunta(page)).toHaveText(MATERIAL, T);
    await expect(aviso(page)).toHaveCount(0);
    await opcion(page, /^No requiere material/).click();
    const t = tarjeta(page, YA_CIRUGIA);
    await expect(renglon(t, "ahora")).toContainText("No requiere cirugía", T);
    expect(respuestas(d.estanciaId)).toBe("f sin contestar");
    await tarjetaVista(page);
    await t.getByRole("button", { name: "Poner que sí" }).click();
    await expect(resultado(page)).toHaveText("Entra al protocolo prequirúrgico", T);
    expect(respuestas(d.estanciaId)).toBe("t false");
  });

  test(`a medias, volver con «atrás», ${ancho} px: sin cambios guarda a la primera y sin aviso`, async ({
    page,
  }) => {
    const d = await abrir(page, true);
    await irAMas(page);
    await volver(page);
    await expect(pregunta(page)).toHaveText(MATERIAL, T);
    await expect(aviso(page)).toHaveCount(0);
    await opcion(page, /^No requiere material/).click();
    await expect(resultado(page)).toHaveText("Entra al protocolo prequirúrgico", T);
    await expect(choque(page)).toHaveCount(0);
    expect(respuestas(d.estanciaId)).toBe("t false");
  });

  test(`sin contestar nada, volver con «atrás», ${ancho} px: lo dice y, ya visto, guarda sin toques de más`, async ({
    page,
  }) => {
    const d = await abrir(page, false);
    await irAMas(page);
    await d.otra("fn_responder_cirugia", {
      p_estancia: d.estanciaId,
      p_requiere: true,
      p_material: true,
    });
    await volver(page);
    await expect(aviso(page, "cirugia")).toContainText("Ahora: Sí requiere cirugía", T);
    await expect(aviso(page, "material")).toContainText("Ahora: Sí requiere material");
    await avisoVisto(page);
    await page.waitForTimeout(1_500); // ya lo vio
    await opcion(page, /^No/).click();
    await expect(resultado(page)).toHaveText("Seguimiento diario", T);
    await expect(choque(page)).toHaveCount(0);
    expect(respuestas(d.estanciaId)).toMatch(/^f /);
  });
}
