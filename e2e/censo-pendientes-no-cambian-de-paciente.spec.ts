import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  clienteAnonimo,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Pedido 115, fuera del pase: en el Censo del jefe, el modo pendientes y la lista «Pendientes», si otra
 * persona egresa al paciente que se está viendo, ni la tecla ni el toque ni lo escrito caen en otro.
 * Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const COMPUTADORA = { width: 1280, height: 860 };
const TELEFONO = { width: 390, height: 844 };
const IPAD = { width: 820, height: 1180 };
const EN_VIVO = { timeout: 30_000 };

/** Pacientes en 301, 302, 303…, cada uno con un solo pendiente abierto del mismo tipo. */
async function escenario(tipo: string | string[], texto?: string, letras = "ABC") {
  const s = Math.random().toString(16).slice(2, 8);
  const otro = `Residente Dos ${s}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: otro, grado: "R1", guardia: "A" }],
  });
  const d = await dispositivoDe(j.servicioId, j.residente);
  const otra = await dispositivoDe(j.servicioId, otro);
  const pedir = async (de: typeof d, fn: string, args: object) => {
    const r = await de.schema("app").rpc(fn as never, args as never);
    if (r.error) throw new Error(`${fn}: ${r.error.message}`);
    return r.data as unknown;
  };
  const pacientes: { id: string; nombre: string; pendiente: string }[] = [];
  for (const [n, letra] of [...letras].entries()) {
    const nombre = `Paciente Prueba ${letra} ${s}`;
    const r = await pedir(d, "fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1968OR",
      p_diagnostico_cie10: "S52.5",
      p_diagnostico_texto: "Fractura de prueba",
      p_lado: "izquierdo",
      p_cama: `30${n + 1}`,
      p_requiere_protocolo: false,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
    });
    const id = (r as { estancia_id: string }).estancia_id;
    psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
           where estancia_id = '${id}' and estado = 'abierto'`);
    const p = await pedir(d, "fn_crear_pendiente", {
      p_estancia: id,
      p_tipo: typeof tipo === "string" ? tipo : tipo[n],
      ...(texto ? { p_descripcion: texto } : {}),
    });
    pacientes.push({ id, nombre, pendiente: (p as { id: string }).id });
  }
  const egresar = (n: number) =>
    pedir(otra, "fn_egresar_censo", {
      p_estancia: pacientes[n].id,
      p_tipo: "alta",
      p_medio: "propios_medios",
      p_pendientes: "no_aplican",
    });
  const estado = (n: number) =>
    psql(`select estado from public.pendientes where id = '${pacientes[n].pendiente}'`);
  /** Su estado, cuántas veces se dejó para más tarde y cuántas lo tomó alguien. */
  const huella = (n: number) =>
    psql(`select estado || '|' || (select count(*) from public.pendiente_aplazamientos where pendiente_id = p.id)
                 || '|' || (select count(*) from public.pendiente_tomas where pendiente_id = p.id)
            from public.pendientes p where id = '${pacientes[n].pendiente}'`);
  /** Los abiertos del paciente, sin el sembrado. */
  const agregados = (n: number) =>
    psql(`select coalesce(string_agg(descripcion, ','), '') from public.pendientes
           where estancia_id = '${pacientes[n].id}' and estado = 'abierto' and id <> '${pacientes[n].pendiente}'`);
  return { j, pacientes, egresar, estado, huella, agregados };
}
type Escenario = Awaited<ReturnType<typeof escenario>>;

async function contexto(browser: Browser, viewport: { width: number; height: number }) {
  const ctx = await browser.newContext({
    viewport,
    hasTouch: viewport !== COMPUTADORA,
    isMobile: viewport === TELEFONO,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  return page;
}
async function comoResidente(browser: Browser, e: Escenario, viewport = COMPUTADORA) {
  const page = await contexto(browser, viewport);
  await page.goto(`/e/${await crearEnlacePersona(e.j.servicioId, e.j.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  return page;
}
async function sinAviso(page: Page) {
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) await enterado.click();
}

/** El modo pendientes en computadora, con la tanda de las tres ambulancias empezada. */
async function mesaConTanda(browser: Browser, e: Escenario) {
  const page = await comoResidente(browser, e);
  await page.goto("/pendientes?vista=modo");
  const mesa = page.locator("[data-modo-escritorio]");
  await expect(mesa.locator("[data-propuesta]")).toContainText("Solicitar ambulancias (3)");
  const empezar = mesa.locator("[data-caja=mio] [data-empezar]");
  await esperarHidratacion(empezar);
  await empezar.click();
  await expect(mesa.locator("[data-caja=mio]")).toContainText("Lo mío, en curso · ", EN_VIVO);
  await expect(mesa.locator("[data-hacer]")).toBeEnabled();
  await page.waitForTimeout(1_000);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  return { page, mesa };
}

for (const tecla of ["Enter", "n"])
  test(`modo pendientes: egresan al elegido; «${tecla}» no actúa sobre el que toma su lugar`, async ({
    browser,
  }) => {
    const e = await escenario("solicitar_ambulancia");
    const { page, mesa } = await mesaConTanda(browser, e);
    await e.egresar(0);
    await expect(mesa.locator("[data-caja=mio]")).toContainText("lo hizo otro", EN_VIVO);
    await page.waitForTimeout(600);
    await page.keyboard.press(tecla);
    await page.waitForTimeout(1_500);
    expect([e.estado(1), e.estado(2)]).toEqual(["abierto", "abierto"]);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(mesa).toContainText("Ese paso ya no está pendiente. Escoge otro para seguir.");
    // Al escogerlo, el teclado vuelve a servir.
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect.poll(() => e.estado(1)).toBe("resuelto");
    expect(e.estado(2)).toBe("abierto");
    await page.context().close();
  });

test("modo pendientes: dejar apretado Intro hace uno, no uno tras otro", async ({ browser }) => {
  const e = await escenario("solicitar_ambulancia");
  const { page } = await mesaConTanda(browser, e);
  for (let i = 0; i < 30; i++) {
    await page.keyboard.down("Enter"); // desde la segunda, repetida
    await page.waitForTimeout(100);
  }
  await page.keyboard.up("Enter");
  await expect.poll(() => e.estado(0)).toBe("resuelto");
  await page.waitForTimeout(1_000);
  expect([e.estado(1), e.estado(2)]).toEqual(["abierto", "abierto"]);
  await page.context().close();
});

test("modo pendientes: egresan al paciente con «No se pudo» y nota abierta; la hoja sigue en él", async ({
  browser,
}) => {
  const e = await escenario("solicitar_ambulancia");
  const { page, mesa } = await mesaConTanda(browser, e);
  await mesa.locator("[data-no-ahora]").click();
  const hoja = page.getByRole("dialog");
  await hoja.getByText("Otro", { exact: true }).click();
  const nota = hoja.getByRole("textbox");
  await nota.fill("Sin camillero");
  await e.egresar(0);
  await page.waitForTimeout(14_000); // el latido del modo ya leyó
  await expect(hoja).toContainText("la 301");
  await expect(nota).toHaveValue("Sin camillero");
  await hoja.locator("[data-seguir]").click();
  await page.waitForTimeout(1_500);
  expect(
    psql(`select count(*) from public.pendiente_tomas
           where pendiente_id in ('${e.pacientes[1].pendiente}', '${e.pacientes[2].pendiente}')
             and soltada_motivo is not null`),
  ).toBe("0");
  await page.context().close();
});

/** El modo como lo ve cada aparato, ya hidratado. */
async function modoEn(browser: Browser, e: Escenario, viewport: typeof COMPUTADORA) {
  const page = await comoResidente(browser, e, viewport);
  await page.goto("/pendientes?vista=modo");
  const zona = page.locator(
    viewport === COMPUTADORA ? "[data-caja=mio]" : "[data-modo-telefono] main",
  );
  await esperarHidratacion(zona.locator("[data-empezar]"));
  await sinAviso(page);
  return { page, zona };
}

/** El dedo o la tecla que ya venía: actúa `ms` después de que `cama` deja de ser lo que sigue. */
async function alCambiar(
  page: Page,
  zona: string,
  cama: string,
  ms: number,
  que: string,
  boton = `${zona} [data-hacer], ${zona} [data-empezar]`,
  donde = "[data-tarea], [data-propuesta], [data-caja=mio]",
) {
  await page.evaluate(
    ([cama, ms, que, boton, lugar]) => {
      const w = window as unknown as { __actuo?: boolean };
      w.__actuo = false;
      const actuar = () => {
        if (que === "clic") document.querySelector<HTMLElement>(boton)?.click();
        else {
          (document.activeElement as HTMLElement | null)?.blur();
          document.body.dispatchEvent(new KeyboardEvent("keydown", { key: que, bubbles: true }));
        }
        w.__actuo = true;
      };
      const mirar = () => {
        const el = document.querySelector(boton);
        const donde = el?.closest(lugar);
        if (!donde || donde.textContent!.includes(cama)) return void requestAnimationFrame(mirar);
        if (ms) setTimeout(actuar, ms);
        else actuar();
      };
      requestAnimationFrame(mirar);
    },
    [cama, ms, que, boton, donde] as const,
  );
  return () =>
    page.waitForFunction(() => (window as unknown as { __actuo?: boolean }).__actuo, null, EN_VIVO);
}

/** Tira el siguiente guardado de ese pendiente (la lectura del modo sigue). */
async function tirarElSiguiente(page: Page, pendiente: string) {
  let cayo = () => {};
  const listo = new Promise<void>((r) => (cayo = r));
  await page.route("**/pendientes**", async (ruta) => {
    const p = ruta.request();
    if (p.method() !== "POST" || !p.postData()?.includes(pendiente)) return ruta.fallback();
    await ruta.abort("failed");
    cayo();
  });
  return async () => {
    await listo;
    await page.unroute("**/pendientes**");
  };
}

for (const [aparato, viewport] of [
  ["teléfono", TELEFONO],
  ["iPad", IPAD],
] as const)
  for (const [caso, ms] of [
    ["«No ahora» cancelado", 0],
    ["«No ahora» cancelado", 200],
    ["un «Hecho» que falla", 200],
    ["un «Hecho» deshecho", 200],
  ] as const)
    test(`modo en ${aparato}, tras ${caso}: egresan al de «Ahora»; el toque a los ${ms} ms no completa el de otro`, async ({
      browser,
    }) => {
      const e = await escenario("solicitar_ambulancia");
      const { page, zona } = await modoEn(browser, e, viewport);
      await zona.locator("[data-empezar]").click();
      const tarea = zona.locator("[data-tarea]");
      await expect(tarea).toContainText("la 301", EN_VIVO);
      await expect(zona.locator("[data-hacer]")).toBeEnabled();
      if (caso.includes("cancelado")) {
        await zona.locator("[data-no-ahora]").click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
      } else {
        const cae = caso.includes("falla")
          ? await tirarElSiguiente(page, e.pacientes[0].pendiente)
          : null;
        await zona.locator("[data-hacer]").click();
        await cae?.();
        if (!cae) {
          await expect(tarea).toContainText("la 302");
          await page.getByRole("button", { name: "Deshacer", exact: true }).click();
        }
        await expect(tarea).toContainText("la 301", EN_VIVO);
        await page.waitForTimeout(1_000);
      }
      const huella = [e.huella(1), e.huella(2)];
      const actuo = await alCambiar(page, "[data-modo-telefono] main", "la 301", ms, "clic");
      await e.egresar(0);
      await actuo();
      await page.waitForTimeout(2_000);
      expect([e.huella(1), e.huella(2)]).toEqual(huella);
      // Pasado el momento, el mismo botón sirve.
      await zona.locator("[data-hacer]").click();
      await expect.poll(() => e.estado(1)).toBe("resuelto");
      expect(e.estado(2)).toBe("abierto");
      await page.context().close();
    });

// Dos urgentes que no se juntan: dos propuestas, de un paciente cada una.
const DOS_PROPUESTAS = ["solicitar_ambulancia", "transfundir"];
for (const [aparato, viewport, caso, que, ms] of [
  ["computadora", COMPUTADORA, "N y Escape", "Enter", 2_000],
  ["computadora", COMPUTADORA, "N y Escape", "n", 2_000],
  ["computadora", COMPUTADORA, "N y Escape", "clic", 0],
  ["computadora", COMPUTADORA, "N y Escape", "clic", 200],
  ["computadora", COMPUTADORA, "«Empezar» sin red", "Enter", 2_000],
  ["computadora", COMPUTADORA, "«Empezar» sin red", "n", 2_000],
  ["computadora", COMPUTADORA, "«Empezar» sin red", "clic", 200],
  ["iPad", IPAD, "«No ahora» cancelado", "clic", 200],
  ["iPad", IPAD, "«Empezar» sin red", "clic", 0],
  ["iPad", IPAD, "«Empezar» sin red", "clic", 200],
  ["teléfono", TELEFONO, "«No ahora» cancelado", "clic", 200],
  ["teléfono", TELEFONO, "«Empezar» sin red", "clic", 200],
] as const)
  test(`modo en ${aparato}, propuesta tras ${caso}: egresan al que sigue; «${que}» a los ${ms} ms no toma el de otro`, async ({
    browser,
  }) => {
    const e = await escenario(DOS_PROPUESTAS, undefined, "AB");
    const { page, zona } = await modoEn(browser, e, viewport);
    const propuesta = zona.locator("[data-propuesta]");
    const cama = /30[12]/.exec((await propuesta.textContent())!)![0];
    const n = Number(cama[2]) - 1;
    const otra = 1 - n;
    if (caso.includes("red")) {
      const cae = await tirarElSiguiente(page, e.pacientes[n].pendiente);
      await zona.locator("[data-empezar]").click();
      await cae();
      await expect(zona.locator("[data-empezar]")).toBeEnabled();
      await page.waitForTimeout(1_000);
    } else {
      if (viewport === COMPUTADORA) await page.keyboard.press("n");
      else await zona.locator("[data-no-ahora]").click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    const selector = viewport === COMPUTADORA ? "[data-caja=mio]" : "[data-modo-telefono] main";
    const actuo = await alCambiar(page, selector, cama, ms, que);
    await e.egresar(n);
    await actuo();
    await page.waitForTimeout(2_000);
    expect(e.huella(otra)).toBe("abierto|0|0");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(propuesta).toContainText(`30${otra + 1}`);
    // Con un toque a propósito, sí.
    await zona.locator("[data-empezar]").click();
    await expect.poll(() => e.huella(otra)).toBe("abierto|0|1");
    await page.context().close();
  });

test("modo en teléfono: egresan al del prioritario que se ve; el toque a los 200 ms no toma el prioritario de otro", async ({
  browser,
}) => {
  const e = await escenario("solicitar_ambulancia", undefined, "AB");
  const c = clienteAnonimo();
  const s = await c.auth.signInWithPassword({ email: e.j.correo, password: e.j.contrasena });
  if (s.error) throw new Error(s.error.message);
  for (const p of e.pacientes) {
    const m = await c.schema("app").rpc("fn_prioridad_marcar", { p_pendiente: p.pendiente });
    if (m.error) throw new Error(m.error.message);
  }
  const page = await comoResidente(browser, e, TELEFONO);
  await page.goto("/pendientes?vista=modo");
  const pri = page.locator("[data-modo-telefono] [data-modo-prioritario]");
  await esperarHidratacion(pri.locator("[data-voy-yo]"));
  await expect(page.getByRole("button", { name: "Enterado" })).toBeVisible();
  await sinAviso(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const cama = /30[12]/.exec((await pri.textContent())!)![0];
  const n = Number(cama[2]) - 1;
  const otra = 1 - n;
  const actuo = await alCambiar(
    page,
    "",
    cama,
    200,
    "clic",
    "[data-modo-telefono] [data-voy-yo]",
    "[data-modo-prioritario]",
  );
  await e.egresar(n);
  await actuo();
  await page.waitForTimeout(2_000);
  expect(e.huella(otra)).toBe("abierto|0|0");
  await expect(pri).toContainText(`30${otra + 1}`);
  // Con un toque a propósito, sí.
  await pri.locator("[data-voy-yo]").click();
  await expect.poll(() => e.huella(otra)).toBe("abierto|0|1");
  await page.context().close();
});

test("modo en teléfono, «Ver todos»: egresan al del segundo renglón; el toque a los 200 ms no empieza el que sube a su lugar", async ({
  browser,
}) => {
  const e = await escenario([...DOS_PROPUESTAS, "curacion"]);
  const { page, zona } = await modoEn(browser, e, TELEFONO);
  await zona.locator("[data-ver-todos]").click();
  const segundo = page.locator("[data-hoja-todos] li[data-tanda]").nth(1);
  const cama = /30[123]/.exec((await segundo.textContent())!)![0];
  const boton = "[data-hoja-todos] li[data-tanda]:nth-child(2) button";
  const actuo = await alCambiar(page, "", cama, 200, "clic", boton, "li[data-tanda]");
  await e.egresar(Number(cama[2]) - 1);
  await actuo();
  await page.waitForTimeout(2_000);
  await expect(page).toHaveURL(/\/pendientes\?vista=modo$/);
  await expect(page.locator("[data-hoja-todos]")).toBeVisible();
  for (const n of [0, 1, 2].filter((x) => x !== Number(cama[2]) - 1))
    expect(e.huella(n)).toBe("abierto|0|0");
  await page.context().close();
});

async function aPendientes(browser: Browser, e: Escenario, viewport: typeof COMPUTADORA) {
  const page = await comoResidente(browser, e, viewport);
  await page.goto("/pendientes");
  await sinAviso(page);
  const todos = page.locator('[data-filtro="todos"]');
  await esperarHidratacion(todos);
  await todos.click();
  await expect(todos).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(2_500); // el canal ya escucha
  return page;
}

test("Pendientes en computadora: egresan al del renglón con el foco; Espacio no completa el de otro", async ({
  browser,
}) => {
  const e = await escenario("otro", "Avisar al familiar");
  const page = await aPendientes(browser, e, COMPUTADORA);
  const donde = () =>
    page.evaluate(() =>
      document.activeElement?.closest("[data-vigente]")?.getAttribute("data-vigente"),
    );
  await page.locator('[data-filtro="todos"]').focus();
  for (let i = 0; i < 40 && (await donde()) !== e.pacientes[0].pendiente; i++)
    await page.keyboard.press("Tab");
  expect(await donde()).toBe(e.pacientes[0].pendiente);
  await e.egresar(0);
  await expect(page.locator(`[data-vigente="${e.pacientes[0].pendiente}"]`)).toHaveCount(
    0,
    EN_VIVO,
  );
  await page.waitForTimeout(700);
  await page.keyboard.press("Space");
  await page.waitForTimeout(1_500);
  expect([e.estado(1), e.estado(2)]).toEqual(["abierto", "abierto"]);
  await page.context().close();
});

test("Pendientes en iPad: egresan al de la cama que se ve; el panel no pasa a otra cama", async ({
  browser,
}) => {
  const e = await escenario("otro", "Avisar al familiar");
  const page = await aPendientes(browser, e, IPAD);
  const panel = page.locator("[data-panel-detalle]");
  await page.locator("[data-elegir-grupo]").nth(1).click();
  await expect(panel).toHaveAttribute("aria-label", "Cama 302");
  await e.egresar(1);
  await expect(page.locator("[data-elegir-grupo]")).toHaveCount(2, EN_VIVO);
  await expect(panel.locator("[data-circulo]")).toHaveCount(0);
  await expect(panel).toContainText("Esa cama ya no tiene pendientes aquí. Escoge otra.");
  await page.locator("[data-elegir-grupo]").first().click();
  await expect(panel).toHaveAttribute("aria-label", "Cama 301");
  await page.context().close();
});

test("Censo del jefe: egresan al paciente con «Agregar pendiente» abierta; no se guarda en el primero", async ({
  browser,
}) => {
  const e = await escenario("otro", "Avisar al familiar");
  const page = await contexto(browser, COMPUTADORA);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(e.j.correo);
  await page.getByLabel("Contraseña").fill(e.j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  await page.goto("/censo");
  await sinAviso(page);
  const agregar = (n: number) =>
    page.locator(`button[aria-label="Agregar pendiente a ${e.pacientes[n].nombre}"]:visible`);
  // «Tarea» va apagada de fábrica: el jefe la prende en «Columnas».
  const columnas = page.getByRole("button", { name: "Columnas", exact: true });
  await esperarHidratacion(columnas);
  await columnas.click();
  await page.getByRole("checkbox", { name: "Mostrar Tarea" }).check();
  await page.keyboard.press("Escape");
  await expect(agregar(2)).toBeVisible();
  // La respuesta de un guardado anterior llega con la segunda hoja abierta y trae el censo nuevo.
  let soltar = () => {};
  const espera = new Promise<void>((r) => (soltar = r));
  await page.route("**/censo**", async (ruta) => {
    if (ruta.request().method() === "POST") await espera;
    await ruta.continue();
  });
  const hoja = page.getByRole("dialog");
  const campo = hoja.getByRole("textbox").first();
  const guardar = hoja.getByRole("button", { name: /^(Agregar|Guardar)/ }).last();
  await agregar(2).click();
  await campo.fill("Pedir placa de control");
  await guardar.click();
  await expect(hoja).toHaveCount(0);
  await agregar(1).click();
  await campo.fill("Retirar sonda");
  await e.egresar(1);
  soltar();
  await expect.poll(() => e.agregados(2)).toBe("Pedir placa de control");
  await page.waitForTimeout(3_000);
  await expect(campo).toHaveValue("Retirar sonda");
  // Ya no se ofrece guardar; si se ofreciera, tampoco puede caer en el primero.
  if (await guardar.isEnabled()) await guardar.click();
  await page.waitForTimeout(2_000);
  expect(e.agregados(0)).toBe("");
  await expect(hoja).toContainText(`${e.pacientes[1].nombre} ya egresó`);
  await expect(campo).toHaveValue("Retirar sonda");
  await page.context().close();
});

/** Un dedo de verdad en el carrusel de Pendientes, a la altura `y`. */
async function dedoEn(page: Page, y: number) {
  const cdp = await page.context().newCDPSession(page);
  const mandar = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x === undefined ? [] : [{ x, y }],
    });
  return {
    poner: (x: number) => mandar("touchStart", x),
    soltar: () => mandar("touchEnd"),
    async mover(de: number, a: number) {
      for (let x = de; x >= a; x -= 15) {
        await mandar("touchMove", x);
        await page.waitForTimeout(16);
      }
    },
  };
}

for (const [quien, n] of [
  ["al de antes", 0],
  ["al que se ve", 1],
] as const)
  test(`Pendientes en teléfono: egresan ${quien} a medio deslizar; queda en el que sigue, sin saltarse a nadie`, async ({
    browser,
  }) => {
    const e = await escenario("otro", "Avisar al familiar", "ABCDE");
    const page = await aPendientes(browser, e, TELEFONO);
    const donde = page.locator("[data-donde]");
    await page.locator("[data-cama-siguiente]").click();
    await expect(donde).toContainText("Cama 302");
    await page.waitForTimeout(1_000);
    const cabecera = page.locator(`[data-tarjeta-cama]`).nth(1);
    const dedo = await dedoEn(page, (await cabecera.boundingBox())!.y + 24);
    await dedo.poner(340);
    await dedo.mover(330, 200);
    const leyo = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/pendientes" && !!r.request().headers()["rsc"],
      EN_VIVO,
    );
    await e.egresar(n);
    await (await leyo).finished();
    await page.waitForTimeout(600);
    await dedo.mover(190, 60);
    await dedo.soltar();
    await page.waitForTimeout(1_500);
    await expect(donde).toContainText("Cama 303");
    await expect(page.locator("[data-tarjeta-cama]")).toHaveCount(4);
    await expect(page.locator("[data-tarjeta-cama]").nth(1)).toBeInViewport({ ratio: 0.8 });
    await page.context().close();
  });
