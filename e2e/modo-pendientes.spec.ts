import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { recibeToques } from "./apoyo/reposo";
import {
  clienteAnonimo,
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
 * Modo pendientes (q1; Pieza 2; 0490–0491): la tanda de punta a punta en el teléfono, «No se
 * pudo» con motivo, la interrupción por un prioritario del jefe, dos residentes a la vez (lo del
 * compañero llega por sondeo) y volver a entrar navegando sin recargar. Solo residentes. Datos
 * ficticios; nada depende de la hora del día.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1280, height: 860 };

const nss = () => `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};

interface Piso {
  j: Jefatura;
  dos: string;
  estancias: Record<string, string>;
}

/** Servicio nuevo, dos residentes de guardia y pacientes en las camas dadas, sin pendientes. */
async function piso(camas: string[]): Promise<Piso> {
  const sufijo = Math.random().toString(16).slice(2, 8);
  const dos = `Residente Dos ${sufijo}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: dos, grado: "R1", guardia: "A" }],
  });
  const d = await dispositivoDe(j.servicioId, j.residente);
  const estancias: Record<string, string> = {};
  for (const cama of camas) {
    const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `Paciente Prueba ${cama} ${sufijo}`,
      p_via_ingreso: "urgencias",
      p_nss: nss(),
      p_agregado: "1M1960OR",
      p_diagnostico_cie10: "S52.5",
      p_diagnostico_texto: "Fractura de prueba",
      p_lado: "izquierdo",
      p_cama: cama,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_requiere_protocolo: true,
    } as never);
    if (error) throw new Error(`ingreso: ${error.message}`);
    estancias[cama] = (data as { estancia_id: string }).estancia_id;
  }
  // Lo que el ingreso deja solo (preguntas, protocolo…) se cierra: el piso arranca limpio.
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(),
               cierre_decision = 'no_aplica'
         where servicio_id = '${uuid(j.servicioId)}' and estado = 'abierto'`);
  return { j, dos, estancias };
}

// El trámite de un toque que se junta por clase es «Solicitar ambulancia»: hasta t5 era «Donadores
// de sangre», que desde 0551 lleva la solicitud de hemoderivados (dos tiempos).
async function pendiente(p: Piso, cama: string, tipo: string, descripcion?: string) {
  const d = await dispositivoDe(p.j.servicioId, p.j.residente);
  const { data, error } = await d.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: p.estancias[cama],
    p_tipo: tipo,
    ...(descripcion ? { p_descripcion: descripcion } : {}),
  } as never);
  if (error) throw new Error(`pendiente: ${error.message}`);
  return (data as { id: string }).id;
}

async function entrar(
  browser: Browser,
  p: Piso,
  nombre: string,
  viewport = TELEFONO,
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(p.j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  return page;
}

const telefono = (page: Page) => page.locator("[data-modo-telefono]");
const escritorio = (page: Page) => page.locator("[data-modo-escritorio]");

/** El aviso del marco («Enterado») no tapa la pantalla. */
async function sinAviso(page: Page) {
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) {
    await enterado.click();
    await expect(enterado).toBeHidden();
  }
}

async function tocar(l: Locator) {
  await expect(l).toBeVisible();
  await expect(l).toBeEnabled();
  await l.click();
}

test("tanda de punta a punta en el teléfono: Empezar, Hecho, Hecho, Hecho, al corriente", async ({
  browser,
}) => {
  const p = await piso(["305", "301", "302"]);
  for (const c of ["305", "301", "302"]) await pendiente(p, c, "solicitar_ambulancia");
  const page = await entrar(browser, p, p.j.residente);
  await page.goto("/pendientes?vista=modo");
  const t = telefono(page);
  // Pantalla completa: sin pestañas.
  await expect(page.getByRole("link", { name: "Censo", exact: true }).first()).toBeHidden();
  const propuesta = t.locator("[data-propuesta]");
  await expect(propuesta).toContainText("Solicitar ambulancias (3)");
  await expect(propuesta).toContainText("Camas 301, 302 y 305");
  await expect(propuesta.locator("[data-porque] li")).not.toHaveCount(0);
  await tocar(t.locator("[data-empezar]"));
  for (const cama of ["301", "302", "305"]) {
    const tarea = t.locator("[data-tarea]");
    await expect(tarea).toContainText(`la ${cama}`, { timeout: 20_000 });
    await expect(t.locator("[data-cuenta-modo]")).toContainText("ambulancia");
    await recibeToques(page);
    await tocar(t.locator("[data-hacer]"));
  }
  await expect(t.locator("[data-al-corriente]")).toBeVisible({ timeout: 20_000 });
  await expect(t.locator("[data-cuenta-modo]")).toContainText("3 hechos hoy", { timeout: 20_000 });
  const hechas = psql(`select count(*) from public.pendiente_tomas
                        where servicio_id = '${uuid(p.j.servicioId)}' and origen = 'modo' and soltada_motivo = 'hecho'`);
  expect(hechas).toBe("3");
});

test("«No se pudo» con motivo: se anota con mi nombre y lo dice al corriente", async ({
  browser,
}) => {
  const p = await piso(["307"]);
  const id = await pendiente(p, "307", "curacion");
  const page = await entrar(browser, p, p.j.residente);
  await page.goto("/pendientes?vista=modo");
  const t = telefono(page);
  await tocar(t.locator("[data-empezar]"));
  await expect(t.locator("[data-tarea]")).toContainText("la 307");
  await recibeToques(page);
  await tocar(t.locator("[data-no-ahora]"));
  const hoja = page.locator("[data-hoja-no-ahora]");
  await expect(hoja).toBeVisible();
  await expect(hoja.getByRole("radio")).toHaveCount(7);
  await hoja.getByRole("radio", { name: "Sin acceso venoso" }).click();
  await tocar(page.locator("[data-seguir]"));
  await expect(t.locator("[data-al-corriente]")).toContainText(
    "no se pudo hoy: 307, sin acceso venoso",
    {
      timeout: 20_000,
    },
  );
  expect(
    psql(
      `select clase || ':' || motivo from public.pendiente_aplazamientos where pendiente_id = '${uuid(id)}'`,
    ),
  ).toBe("no_se_pudo:sin_acceso_venoso");
  // La antigüedad no cambia y el pendiente sigue abierto.
  expect(psql(`select estado from public.pendientes where id = '${uuid(id)}'`)).toBe("abierto");
});

test("un prioritario del jefe interrumpe el modo en el acto; la tanda queda en pausa", async ({
  browser,
}) => {
  const p = await piso(["301", "302", "308"]);
  await pendiente(p, "301", "solicitar_ambulancia");
  await pendiente(p, "302", "solicitar_ambulancia");
  const otro = await pendiente(p, "308", "otro", "Interconsulta a Hematología");
  const page = await entrar(browser, p, p.j.residente);
  await page.goto("/pendientes?vista=modo");
  const t = telefono(page);
  await expect(t.locator("[data-propuesta]")).toContainText("Solicitar ambulancias (2)");
  await tocar(t.locator("[data-empezar]"));
  await expect(t.locator("[data-tarea]")).toContainText("la 301");
  // El jefe marca (con su cuenta); el modo lo ve en el siguiente sondeo (unos 8 s).
  const c = clienteAnonimo();
  const s = await c.auth.signInWithPassword({ email: p.j.correo, password: p.j.contrasena });
  if (s.error) throw new Error(s.error.message);
  const m = await c.schema("app").rpc("fn_prioridad_marcar", { p_pendiente: otro });
  if (m.error) throw new Error(m.error.message);
  const pri = t.locator("[data-modo-prioritario]");
  await expect(pri).toBeVisible({ timeout: 25_000 });
  await sinAviso(page);
  await expect(pri).toContainText("Interconsulta a Hematología");
  await expect(pri).toContainText("No se puede dejar para más tarde");
  await expect(pri.locator("[data-en-pausa]")).toContainText("Solicitar ambulancias (2) · 1 de 2");
  // Entró solo: primero lo escoge (el toque que ya venía no lo toma).
  await tocar(pri.locator("[data-seguir-con]"));
  await page.waitForTimeout(900);
  // Solo «Voy yo» (y, ya mío, «Hecho» y «No se pudo»): nada de «No ahora».
  await expect(pri.locator("[data-no-ahora]")).toHaveCount(0);
  await tocar(pri.locator("[data-voy-yo]"));
  await expect(pri.locator("[data-hecho-prioritario]")).toBeVisible({ timeout: 20_000 });
  await expect(pri.getByRole("button", { name: "No se pudo" })).toBeVisible();
});

test("dos residentes a la vez: lo que toma uno sale de la propuesta del otro", async ({
  browser,
}) => {
  const p = await piso(["301", "302", "310"]);
  await pendiente(p, "301", "solicitar_ambulancia");
  await pendiente(p, "302", "solicitar_ambulancia");
  await pendiente(p, "310", "curacion");
  const uno = await entrar(browser, p, p.j.residente, ESCRITORIO);
  const dos = await entrar(browser, p, p.dos, ESCRITORIO);
  await uno.goto("/pendientes?vista=modo");
  await dos.goto("/pendientes?vista=modo");
  const e1 = escritorio(uno);
  const e2 = escritorio(dos);
  await expect(e1.locator("[data-caja=mio] [data-propuesta]")).toContainText(
    "Solicitar ambulancias (2)",
  );
  await expect(e2.locator("[data-caja=mio] [data-propuesta]")).toContainText(
    "Solicitar ambulancias (2)",
  );
  await tocar(e1.locator("[data-caja=mio] [data-empezar]"));
  await expect(e1.locator("[data-caja=mio]")).toContainText(
    "Lo mío, en curso · Solicitar ambulancias (2) 1 de 2",
    {
      timeout: 20_000,
    },
  );
  // El otro lo ve con unos segundos de retraso (sondeo), sin recargar.
  await expect(e2.locator("[data-caja=mio] [data-propuesta]")).toContainText("Curación · la 310", {
    timeout: 25_000,
  });
  await expect(e2.locator("[data-caja=equipo]")).toContainText(p.j.residente, { timeout: 25_000 });
  await expect(e2.locator("[data-caja=equipo]")).toContainText(
    "Solicitar ambulancias (2) · 0 de 2",
  );
  // El otro empieza lo suyo: cada quien con su tanda.
  // Cambió sola: primero la escoge (pedido 115).
  await expect(e2.locator("[data-seguir-con]")).toBeVisible();
  await dos.waitForTimeout(900); // recién salido no recibe el toque que ya venía
  await e2.locator("[data-seguir-con]").click();
  await dos.waitForTimeout(900);
  await e2.locator("[data-caja=mio] [data-empezar]").click();
  await expect(e2.locator("[data-caja=mio]")).toContainText("Lo mío, en curso", {
    timeout: 20_000,
  });
  // «Lo mío, en curso» sale en cuanto se toca (optimista): la toma del otro puede guardarse un poco
  // después. Se espera a que quede en la base, en vez de leerla una sola vez.
  await expect
    .poll(
      () =>
        psql(`select count(distinct persona_id) from public.pendiente_tomas
               where servicio_id = '${uuid(p.j.servicioId)}' and soltada_en is null and origen = 'modo'`),
      { timeout: 15_000 },
    )
    .toBe("2");
});

/**
 * De Resumen de piso al modo, navegando. Fuera de la ventana de entrega la puerta es la tarjeta
 * «Ahora» (y dice lo mismo que el modo); dentro, la tarjeta es la entrega (gana por escalón) y se
 * entra por «Más» → «Modo pendientes». Así la prueba no depende de la hora.
 */
async function alModo(page: Page, dice: string, boton: string) {
  const tarjeta = page.locator("[data-ahora]").first();
  await expect(tarjeta).toBeVisible({ timeout: 20_000 });
  if ((await tarjeta.getAttribute("data-ahora")) === "entrega") {
    await tocar(page.getByRole("link", { name: "Más", exact: true }).first());
    await tocar(page.getByRole("link", { name: /Modo pendientes/ }).first());
  } else {
    await expect(tarjeta).toHaveAttribute("data-ahora", "sugerencia");
    await expect(tarjeta).toContainText(dice, { timeout: 20_000 });
    await tocar(tarjeta.getByRole("link", { name: boton }));
  }
  await expect(page).toHaveURL(/\/pendientes\?vista=modo$/);
}

test("volver a entrar navegando, sin recargar: retoma donde iba", async ({ browser }) => {
  const p = await piso(["301", "302"]);
  await pendiente(p, "301", "solicitar_ambulancia");
  await pendiente(p, "302", "solicitar_ambulancia");
  const page = await entrar(browser, p, p.j.residente);
  await page.goto("/hoy");
  await page.evaluate(() => ((window as unknown as { __sinRecargar: number }).__sinRecargar = 1));
  // La tarjeta «Ahora» es la puerta: el mismo cálculo que el modo.
  await alModo(page, "Solicitar ambulancias (2)", "Entrar a modo pendientes");
  const t = telefono(page);
  await tocar(t.locator("[data-empezar]"));
  await expect(t.locator("[data-tarea]")).toContainText("la 301");
  await recibeToques(page);
  await tocar(t.locator("[data-hacer]"));
  // El aviso («Resuelto · Deshacer») sale encima de la barra de acciones: no tapa «Salir» (se
  // puede tocar de inmediato) ni «Hecho» / «No ahora».
  const aviso = page.getByRole("status").filter({ hasText: "Resuelto" });
  await expect(aviso).toBeVisible();
  await t.locator("[data-salir-modo]").click({ trial: true, timeout: 2_000 });
  // (Con sondeo: mientras entra, el resorte aún lo trae desde abajo.)
  await expect
    .poll(async () => {
      const caja = await aviso.boundingBox();
      const hacer = await t.locator("[data-hacer]").boundingBox();
      return caja && hacer ? hacer.y - (caja.y + caja.height) : -1;
    })
    .toBeGreaterThanOrEqual(0);
  await expect(t.locator("[data-tarea]")).toContainText("la 302", { timeout: 20_000 });
  await tocar(t.locator("[data-salir-modo]"));
  await expect(page).toHaveURL(/\/hoy$/);
  await alModo(page, "2 de 2", "Volver al modo");
  await expect(t.locator("[data-tarea]")).toContainText("la 302");
  await recibeToques(page);
  await tocar(t.locator("[data-hacer]"));
  await expect(t.locator("[data-al-corriente]")).toBeVisible({ timeout: 20_000 });
  // Todo fue navegación del cliente: la página nunca se recargó.
  expect(
    await page.evaluate(() => (window as unknown as { __sinRecargar?: number }).__sinRecargar),
  ).toBe(1);
});

test("solo residentes: el médico de base no entra ni lo ve en el menú", async ({ browser }) => {
  const p = await piso([]);
  const base = await entrar(browser, p, p.j.medicos[0], ESCRITORIO);
  await expect(base.getByRole("link", { name: "Modo pendientes" })).toHaveCount(0);
  // p3: la lista de pendientes es de todos; el modo «uno por uno», solo de residentes.
  await base.goto("/pendientes?vista=modo");
  // El modo es de residentes; el médico de base ve la lista «Pendientes» (sin el modo).
  await expect(base.getByRole("heading", { name: "Pendientes", exact: true })).toBeVisible();
  await expect(base.locator("[data-tarea]")).toHaveCount(0);
  await expect(base.locator("[data-volver-modo]")).toHaveCount(0);
  const r = await entrar(browser, p, p.j.residente, ESCRITORIO);
  await expect(r.getByRole("link", { name: "Pendientes", exact: true }).first()).toBeVisible();
  await r.goto("/pendientes");
  await expect(r.locator("[data-volver-modo]")).toBeVisible({ timeout: 20_000 });
});
