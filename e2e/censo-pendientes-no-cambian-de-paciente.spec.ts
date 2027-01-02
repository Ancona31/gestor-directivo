import sharp from "sharp";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import {
  COMPUTADORA,
  IPAD,
  TELEFONO,
  comoResidente,
  contexto,
  escenario,
  sinAviso,
  type Escenario,
} from "./apoyo/otro-paciente";
import { usarRecorte } from "./apoyo/recorte";
import { seguirPeticiones, traeLaLista } from "./apoyo/red";
import { esperarHidratacion, vigilarLista } from "./apoyo/reposo";
import { haySupabase, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Pedido 115, fuera del pase: en el Censo del jefe, el modo pendientes y la lista «Pendientes», si otra
 * persona egresa al paciente que se está viendo, ni la tecla ni el toque ni lo escrito caen en otro.
 * Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const EN_VIVO = { timeout: 30_000 };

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

test("Pendientes en computadora: Espacio que no se guardó; el siguiente Espacio cae en el mismo", async ({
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
  let fallas = 0;
  await page.route("**/pendientes**", async (ruta) => {
    const p = ruta.request();
    if (p.method() !== "POST" || !p.postData()?.includes(e.pacientes[0].pendiente))
      return ruta.fallback();
    await page.waitForTimeout(4_000); // ya se fue de la lista y el foco pasó al que sigue
    await ruta.fulfill({ status: 500, body: "x" });
    fallas++;
  });
  await page.keyboard.press("Space");
  await expect.poll(donde).toBe(e.pacientes[1].pendiente);
  await expect.poll(() => fallas, EN_VIVO).toBe(1);
  await page.unroute("**/pendientes**");
  await expect.poll(donde).toBe(e.pacientes[0].pendiente);
  await page.waitForTimeout(700);
  await page.keyboard.press("Space");
  await expect.poll(() => e.estado(0)).toBe("resuelto");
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
  await expect.poll(() => e.agregados(2), { timeout: 20_000 }).toBe("Pedir placa de control");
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
    const leyo = seguirPeticiones(page, (r) =>
      traeLaLista(r, "/pendientes", "pendientesPorPaciente"),
    );
    await e.egresar(n);
    await leyo(EN_VIVO.timeout);
    await page.waitForTimeout(600);
    await dedo.mover(190, 60);
    await dedo.soltar();
    await page.waitForTimeout(1_500);
    await expect(donde).toContainText("Cama 303");
    await expect(page.locator("[data-tarjeta-cama]")).toHaveCount(4);
    await expect(page.locator("[data-tarjeta-cama]").nth(1)).toBeInViewport({ ratio: 0.8 });
    await page.context().close();
  });

/** El dedo o el cursor quietos en `punto`: el toque cae `ms` después de que `cambio` llega a la pantalla. */
async function tocaAlCambiar(page: Page, sel: string, punto: [number, number], ms: number) {
  await page.evaluate(
    ([sel, [x, y], ms]) => {
      const w = window as unknown as { __toco?: boolean };
      w.__toco = false;
      const ver = () =>
        [...document.querySelectorAll<HTMLElement>(sel)]
          .filter((n) => n.offsetParent)
          .map((n) => n.textContent)
          .join("|");
      const antes = ver();
      const mirar = () => {
        if (ver() === antes) return void requestAnimationFrame(mirar);
        setTimeout(() => {
          document
            .elementFromPoint(x, y)
            ?.dispatchEvent(
              new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y }),
            );
          w.__toco = true;
        }, ms);
      };
      requestAnimationFrame(mirar);
    },
    [sel, punto, ms] as const,
  );
  return async () => {
    await page.waitForFunction(
      () => (window as unknown as { __toco?: boolean }).__toco,
      null,
      EN_VIVO,
    );
    await page.waitForTimeout(1_500);
  };
}
const centro = async (l: Locator): Promise<[number, number]> => {
  const c = (await l.boundingBox())!;
  return [c.x + c.width / 2, c.y + c.height / 2];
};

for (const [aparato, viewport] of [
  ["computadora", COMPUTADORA],
  ["iPad", IPAD],
  ["teléfono", TELEFONO],
] as const)
  for (const ms of [0, 400])
    test(`Pendientes por tipo en ${aparato}: otra persona agrega uno en medio; el toque a los ${ms} ms no lo completa`, async ({
      browser,
    }) => {
      const e = await escenario(["otro", "solicitar_ambulancia", "otro"], "Avisar al familiar");
      const page = await aPendientes(browser, e, viewport);
      // El control encima su texto al botón: se toca donde está.
      await page.getByRole("radio", { name: "Por tipo" }).check({ force: true });
      const fila = page.locator(`[data-vigente="${e.pacientes[2].pendiente}"]`);
      const circulo = fila.locator("[data-circulo]");
      await expect(circulo).toBeVisible();
      await page.waitForTimeout(800);
      const toco = await tocaAlCambiar(page, "[data-vigente]", await centro(circulo), ms);
      await e.agregar(1, "otro", "Avisar al familiar");
      await toco();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(e.agregados(1)).toBe("Avisar al familiar");
      expect(e.estado(2)).toBe("abierto");
      // Pasado el momento, sí.
      await circulo.click();
      await expect.poll(() => e.estado(2)).toBe("resuelto");
      expect(e.agregados(1)).toBe("Avisar al familiar");
      await page.context().close();
    });

for (const [aparato, viewport] of [
  ["computadora", COMPUTADORA],
  ["teléfono", TELEFONO],
] as const) {
  for (const ms of [0, 200, 400])
    test(`Censo en ${aparato}: egresan al de arriba; el toque a los ${ms} ms no abre la ficha de otro`, async ({
      browser,
    }) => {
      const e = await escenario("otro", "Avisar al familiar");
      const page = await comoResidente(browser, e, viewport);
      await page.goto("/censo");
      const nombre = page
        .getByText(e.pacientes[1].nombre, { exact: true })
        .filter({ visible: true });
      await expect(nombre.first()).toBeVisible();
      await page.waitForTimeout(2_500);
      await sinAviso(page);
      const toco = await tocaAlCambiar(page, "tr, li", await centro(nombre.first()), ms);
      await e.egresar(0);
      await toco();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page).toHaveURL(/\/censo$/);
      await nombre.first().click();
      await expect(page.getByRole("dialog").first()).toContainText(e.pacientes[1].nombre);
      await page.context().close();
    });

  for (const ms of [0, 200, 400])
    test(`«Sin actualizar hoy» en ${aparato}: se quita el que se marcó; el toque a los ${ms} ms no dice «Sigue igual» de otro`, async ({
      browser,
    }) => {
      const e = await escenario("otro", "Avisar al familiar");
      // En evolución desde antes de esta guardia (sin disparadores: la base repone la hora).
      psql(`set session_replication_role = replica;
            update public.estancias set estado = 'en_evolucion', ingreso_en = now() - interval '3 days',
                   estado_desde = now() - interval '2 days'
             where id in (${e.pacientes.map((p) => `'${p.id}'`).join()})`);
      const page = await comoResidente(browser, e, viewport);
      await page.goto("/hoy");
      await sinAviso(page);
      const abrir = page.getByRole("button", { name: /3 sin actualizar hoy/ }).first();
      await esperarHidratacion(abrir);
      await abrir.click();
      const lista = page.getByRole("dialog");
      const botones = lista.getByRole("button", { name: /^Sigue igual: / });
      await expect(botones).toHaveCount(3);
      await page.waitForTimeout(800);
      const actualizados = () =>
        psql(`select count(*) from public.pendiente_actualizaciones
               where estancia_id in (${e.pacientes.map((p) => `'${p.id}'`).join()})`);
      // El del primero se guarda y su renglón se quita: los de abajo suben bajo el dedo.
      const toco = await tocaAlCambiar(
        page,
        "dialog[open] li:nth-child(2)",
        await centro(botones.nth(1)),
        ms,
      );
      await botones.first().click();
      await toco();
      expect(actualizados()).toBe("1");
      await botones.first().click();
      await expect.poll(actualizados).toBe("2");
      await page.context().close();
    });
}

/** El Censo en computadora, ya quieto, y su encabezado «Cama». */
async function tablaDelCenso(browser: Browser, e: Escenario) {
  const page = await comoResidente(browser, e, COMPUTADORA);
  await page.goto("/censo");
  await sinAviso(page);
  const cama = page.getByRole("columnheader", { name: /^Cama/ });
  await esperarHidratacion(cama.getByRole("button").first());
  await page.waitForTimeout(2_500);
  return { page, cama };
}

test("Censo en computadora: al cambiar de vista, el primer toque en «Cama» ordena", async ({
  browser,
}) => {
  const { page, cama } = await tablaDelCenso(browser, await escenario("otro", "Curación"));
  for (const vista of ["Mi vista", "Oficial"]) {
    // La tabla se monta de nuevo y el encabezado queda donde estaba: sin esperar.
    await page.locator("label:visible").filter({ hasText: vista }).click();
    await cama.click();
    await expect(cama, vista).toHaveAttribute("aria-sort", "ascending");
  }
  await page.context().close();
});

// Un aviso arriba recorre la tabla: el encabezado queda donde estaba un paciente, o un paciente donde estaba él.
for (const [que, baja] of [
  ["baja: el toque que iba a la 301 no ordena", true],
  ["sube: el toque que iba a «Cama» no abre a un paciente", false],
] as const)
  for (const ms of [0, 200, 400])
    test(`Censo en computadora: la tabla ${que}, a los ${ms} ms`, async ({ browser }) => {
      const e = await escenario("otro", "Curación");
      const { page, cama } = await tablaDelCenso(browser, e);
      const cayo = await cama.evaluate(
        async (th, [baja, ms]) => {
          const tabla = th.closest("table")!;
          const primero = tabla.querySelector<HTMLElement>("tbody tr")!;
          const aviso = document.createElement("div");
          aviso.style.height = `${baja ? th.clientHeight : primero.offsetHeight}px`;
          const arriba = tabla.parentElement!;
          const espera = (n: number) => new Promise((r) => setTimeout(r, n));
          if (!baja) {
            arriba.before(aviso);
            await espera(1_500);
          }
          const c = th.getBoundingClientRect();
          const x = c.x + 20;
          const y = baja ? primero.getBoundingClientRect().top + 8 : c.y + c.height / 2;
          if (baja) arriba.before(aviso);
          else aviso.remove();
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          await espera(ms);
          const t = document.elementFromPoint(x, y)!;
          t.dispatchEvent(
            new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y }),
          );
          return t.closest("thead") ? "encabezado" : t.closest("tbody tr") ? "paciente" : "nada";
        },
        [baja, ms] as const,
      );
      expect(cayo).toBe(baja ? "encabezado" : "paciente");
      await page.waitForTimeout(1_000);
      await expect(cama).not.toHaveAttribute("aria-sort", /./);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      // Pasado el momento, sí ordena.
      await cama.click();
      await expect(cama).toHaveAttribute("aria-sort", "ascending");
      await page.context().close();
    });

/**
 * Completa el primer renglón, espera a que la lista se asiente y toca «Deshacer». El toque cae `ms` después de
 * que el renglón regresa: en él, o en el punto donde estaba el segundo.
 */
async function deshacerYTocar(page: Page, ms: number, en: "el que regresó" | "el segundo") {
  const renglones = page.locator("[data-vigente]:visible").filter({
    has: page.locator("[data-circulo]:visible"),
  });
  const cuantos = await renglones.count();
  await renglones.first().locator("[data-circulo]").click();
  await expect(renglones).toHaveCount(cuantos - 1);
  await page.waitForTimeout(800);
  const boton = page.getByRole("button", { name: "Deshacer", exact: true });
  await page.evaluate(
    ([ms, regresado]) => {
      const w = window as unknown as { __toco?: string };
      const visibles = () =>
        [...document.querySelectorAll<HTMLElement>("[data-vigente]")].filter(
          (r) => r.offsetParent && r.querySelector("[data-circulo]"),
        );
      const centro = (r: HTMLElement) => {
        const c = r.querySelector("[data-circulo]")!.getBoundingClientRect();
        return [c.x + c.width / 2, c.y + c.height / 2] as const;
      };
      const antes = visibles();
      const ids = new Set(antes.map((r) => r.dataset.vigente));
      const punto = centro(antes[1]);
      const ver = () => {
        const nuevo = visibles().find((r) => !ids.has(r.dataset.vigente));
        if (!nuevo) return void requestAnimationFrame(ver);
        setTimeout(() => {
          const [clientX, clientY] = regresado ? centro(nuevo) : punto;
          const b = document.elementFromPoint(clientX, clientY);
          w.__toco = b?.closest<HTMLElement>("[data-vigente]")?.dataset.vigente ?? "nada";
          b?.dispatchEvent(
            new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }),
          );
        }, ms);
      };
      requestAnimationFrame(ver);
    },
    [ms, en === "el que regresó"] as const,
  );
  await boton.last().click();
  const tocado = () => page.evaluate(() => (window as unknown as { __toco?: string }).__toco);
  await expect.poll(tocado, EN_VIVO).toBeTruthy();
  await page.waitForTimeout(1_500);
  return (await tocado())!;
}
const estadoDe = (id: string) =>
  psql(`select estado from public.pendientes where id = '${id.replace(/[^0-9a-f-]/g, "")}'`);

for (const [aparato, viewport] of [
  ["computadora", COMPUTADORA],
  ["iPad", IPAD],
  ["teléfono", TELEFONO],
] as const)
  for (const ms of [100, 300, 500])
    test(`Pendientes en ${aparato}: «Deshacer» y, a los ${ms} ms, tocar el que regresó lo completa`, async ({
      browser,
    }) => {
      const e = await escenario("otro", "Avisar al familiar", "A");
      for (const x of ["Pedir ropa", "Recabar firma"]) await e.agregar(0, "otro", x);
      const page = await aPendientes(browser, e, viewport);
      const tocado = await deshacerYTocar(page, ms, "el que regresó");
      await expect.poll(() => estadoDe(tocado)).toBe("resuelto");
      await page.context().close();
    });

for (const ms of [100, 300])
  test(`Pendientes por tipo: tras «Deshacer», el toque que iba a otro a los ${ms} ms no cae en el que bajó`, async ({
    browser,
  }) => {
    const e = await escenario("otro", "Avisar al familiar", "ABCD");
    const page = await aPendientes(browser, e, COMPUTADORA);
    await page.getByRole("radio", { name: "Por tipo" }).check({ force: true });
    await page.waitForTimeout(800);
    const tocado = await deshacerYTocar(page, ms, "el segundo");
    expect(e.pacientes.map((p) => p.pendiente)).toContain(tocado);
    expect(estadoDe(tocado)).toBe("abierto");
    await page.context().close();
  });

// Uso real: un dato nuevo del primero le agrega una línea y su renglón tapa donde estaba el segundo.
for (const [aparato, viewport] of [
  ["computadora", COMPUTADORA],
  ["iPad", IPAD],
  ["teléfono", TELEFONO],
] as const)
  for (const pantalla of ["Censo", "Resumen de piso"] as const)
    for (const ms of [0, 200])
      test(`${pantalla} en ${aparato}: el renglón de la 301 crece; el toque que iba a la 302 a los ${ms} ms no abre la 301`, async ({
        browser,
      }) => {
        const e = await escenario(
          "otro",
          viewport === TELEFONO
            ? "Avisar al familiar"
            : "Avisar al familiar que traiga ropa para mañana",
        );
        const page = await comoResidente(browser, e, viewport);
        await page.goto(pantalla === "Censo" ? "/censo" : "/hoy");
        await sinAviso(page);
        if (pantalla === "Resumen de piso") {
          const grupo = page.locator("[data-grupo] button:visible").first();
          await esperarHidratacion(grupo);
          await grupo.click();
          await expect(page.getByRole("dialog")).toBeVisible();
        }
        const renglon = (n: number) =>
          page
            .locator("li:visible, tbody tr:visible")
            .filter({ hasText: e.pacientes[n].nombre })
            .last();
        await expect(renglon(1)).toBeVisible();
        await esperarHidratacion(renglon(1));
        await page.waitForTimeout(2_500);
        await renglon(0).evaluate(
          (uno: HTMLElement, [dos, ms, y]) => {
            const alto = uno.offsetHeight;
            const r = [...uno.parentElement!.children].find((x) => x.textContent?.includes(dos))!;
            let [clientX, clientY] = [0, 0];
            const mirar = () => {
              if (uno.offsetHeight <= alto) {
                // Donde está la 302 justo antes de que la 301 crezca: en el Resumen, quitar la 303 ya la movió.
                const c = r.getBoundingClientRect();
                [clientX, clientY] = [c.x + 160, c.y + y];
                return void requestAnimationFrame(mirar);
              }
              setTimeout(() => {
                const t = document.elementFromPoint(clientX, clientY)!;
                (window as unknown as { __cayo?: string }).__cayo = uno.contains(t)
                  ? "301"
                  : "otro";
                t.dispatchEvent(
                  new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }),
                );
              }, ms);
            };
            requestAnimationFrame(mirar);
          },
          // El Resumen va centrado: al crecer la 301, la 302 solo baja la mitad.
          [e.pacientes[1].nombre, ms, pantalla === "Censo" ? 14 : 4] as const,
        );
        if (pantalla === "Censo") await e.conjunto(0);
        else {
          // Con la lista abierta lo ajeno espera; entra junto con lo primero que la persona guarda.
          await e.asignar(0);
          await page.waitForTimeout(4_000);
          expect(await page.evaluate(() => (window as unknown as { __cayo?: string }).__cayo)).toBe(
            undefined,
          );
          await renglon(2)
            .getByRole("button", { name: /^Resolver: / })
            .click();
        }
        const cayo = () => page.evaluate(() => (window as unknown as { __cayo?: string }).__cayo);
        await expect.poll(cayo, EN_VIVO).toBe("301");
        await page.waitForTimeout(1_500);
        const ficha = page.locator("[data-tarjeta-paciente]:visible");
        await expect(ficha).toHaveCount(0);
        // Pasado el momento, la 302 sí se abre.
        await renglon(1).click({ position: { x: 160, y: 14 } });
        await expect(ficha.first()).toHaveAttribute("data-tarjeta-paciente", e.pacientes[1].id);
        await page.context().close();
      });

for (const [aparato, viewport] of [
  ["computadora", COMPUTADORA],
  ["iPad", IPAD],
  ["teléfono", TELEFONO],
] as const)
  for (const ms of [0, 420, 480, 540])
    test(`Pendientes por tipo en ${aparato}: completa uno y la lista se asienta; el toque a los ${ms} ms no completa al que subió`, async ({
      browser,
    }) => {
      const e = await escenario("otro", "Avisar al familiar");
      const page = await aPendientes(browser, e, viewport);
      await page.getByRole("radio", { name: "Por tipo" }).check({ force: true });
      await page.waitForTimeout(800);
      const filas = page.locator("[data-vigente]:visible");
      const ids = await filas.evaluateAll((l) => l.map((r) => (r as HTMLElement).dataset.vigente!));
      const n = (id: string) => e.pacientes.findIndex((p) => p.pendiente === id);
      const punto = await centro(filas.first().locator("[data-circulo]"));
      await page.evaluate(
        ([sube, [x, y], ms]) => {
          const w = window as unknown as { __cayo?: string };
          const fila = [...document.querySelectorAll<HTMLElement>(`[data-vigente="${sube}"]`)].find(
            (r) => r.offsetParent,
          )!;
          const antes = fila.offsetTop;
          const mirar = () => {
            if (fila.offsetTop > antes - 20) return void requestAnimationFrame(mirar);
            setTimeout(() => {
              const t = document.elementFromPoint(x, y)!;
              w.__cayo = t.closest<HTMLElement>("[data-vigente]")?.dataset.vigente ?? "nada";
              t.dispatchEvent(
                new MouseEvent("click", {
                  bubbles: true,
                  cancelable: true,
                  clientX: x,
                  clientY: y,
                }),
              );
            }, ms);
          };
          requestAnimationFrame(mirar);
        },
        [ids[1], punto, ms] as const,
      );
      await filas.first().locator("[data-circulo]").click();
      const cayo = () => page.evaluate(() => (window as unknown as { __cayo?: string }).__cayo);
      await expect.poll(cayo, EN_VIVO).toBe(ids[1]);
      await page.waitForTimeout(1_500);
      expect(ids.map((id) => e.estado(n(id)))).toEqual(["resuelto", "abierto", "abierto"]);
      await page.context().close();
    });

type Cruce = (era: DOMRect, ahora: readonly Element[]) => readonly [number, number];
/**
 * Deja en la página `__cruce`: de los botones de ahora, el centro de la parte que quedó donde estaba lo de otro. Con un
 * punto fijo, según en cuántas líneas cupiera el nombre, el toque caía entre dos botones o en otro.
 */
const ponerCruce = (page: Page) =>
  page.evaluate(() => {
    const cruce: Cruce = (era, ahora) => {
      let [mayor, x, y] = [0, -1, -1];
      for (const uno of ahora) {
        // En computadora el grupo se desplaza por dentro: lo que no se ve no se puede tocar.
        const visto = uno.closest("section")?.getBoundingClientRect();
        const c = uno.getBoundingClientRect();
        const [izq, der] = [Math.max(era.left, c.left), Math.min(era.right, c.right)];
        const arriba = Math.max(era.top, c.top, visto?.top ?? 0);
        const abajo = Math.min(era.bottom, c.bottom, visto?.bottom ?? innerHeight, innerHeight);
        const area = Math.max(0, der - izq) * Math.max(0, abajo - arriba);
        if (area > mayor) [mayor, x, y] = [area, (izq + der) / 2, (arriba + abajo) / 2];
      }
      return [x, y];
    };
    (window as unknown as { __cruce: Cruce }).__cruce = cruce;
  });

/** «Foto» en su tarjeta abierta. */
async function agregarFoto(page: Page, id: string) {
  const elegir = page.waitForEvent("filechooser");
  await page.locator(`[data-vigente="${id}"] [data-panel-pendiente] [data-foto]`).click();
  await (await elegir).setFiles({ name: "foto.jpg", mimeType: "image/jpeg", buffer: await foto() });
  await usarRecorte(page);
}
const foto = () =>
  sharp({ create: { width: 320, height: 240, channels: 3, background: "#7799bb" } })
    .jpeg()
    .toBuffer();
const fotosDe = (id: string) =>
  psql(
    `select count(*) from public.adjuntos j join public.archivos a on a.id = j.archivo_id where j.pendiente_id = '${id}' and a.subido_en is not null`,
  );

// La tarjeta abierta de la 301 crece con una foto, sea de quien sea. Por un momento, un toque cuenta solo si ese punto
// ya era del mismo pendiente.
const MIA = "mi foto";
const SUYA = "la de otra persona";
const LAS_DOS = "mi foto y la de otra persona";
const CANCELADA = "cancelo la mía y entra la de otra persona";
for (const [aparato, viewport] of [
  ["computadora", COMPUTADORA],
  ["iPad", IPAD],
  ["teléfono", TELEFONO],
] as const)
  for (const [caso, donde, ms, cuenta] of [
    ...[MIA, SUYA, LAS_DOS, CANCELADA].flatMap((caso) =>
      [160, 480].map((ms) => [caso, 1, ms, false] as const),
    ),
    // Donde estaba la 303 ahora queda la 302.
    [MIA, 2, 160, false],
    // Su texto no se movió.
    [MIA, 0, 160, true],
    [MIA, 1, 700, true],
  ] as const)
    test(`Pendientes por tipo en ${aparato}: ${caso} hace crecer la 301; el toque donde estaba la ${301 + donde} a los ${ms} ms ${cuenta ? "sí" : "no"} cuenta`, async ({
      browser,
    }) => {
      const e = await escenario("otro", "Avisar al familiar");
      const porTipo = async (v: typeof COMPUTADORA) => {
        const page = await aPendientes(browser, e, v);
        await page.getByRole("radio", { name: "Por tipo" }).check({ force: true });
        await page.waitForTimeout(800);
        return page;
      };
      const page = await porTipo(viewport);
      const visibles = page.locator("[data-vigente]:visible").filter({
        has: page.locator("[data-circulo]:visible"),
      });
      const id = (await visibles.first().getAttribute("data-vigente"))!;
      const abre = (p: Page) =>
        p.locator(`[data-vigente="${id}"]:visible [data-abrir-pendiente]`).click();
      const abiertas = page.locator("[data-panel-pendiente]:visible");
      const dos = caso === MIA ? null : await porTipo(COMPUTADORA);
      if (dos) await abre(dos);
      await abre(page);
      await page.waitForTimeout(3_500);
      await ponerCruce(page);
      await visibles.first().evaluate(
        (uno, [donde, ms]) => {
          const w = window as unknown as { __cayo?: number; __toco?: string; __cruce: Cruce };
          const filas = [...document.querySelectorAll<HTMLElement>("[data-vigente]")].filter(
            (r) => r.offsetParent && r.querySelector("[data-circulo]"),
          );
          const alto = uno.getBoundingClientRect().height;
          const era = filas[donde].getBoundingClientRect();
          const texto = uno.querySelector("[data-abrir-pendiente]")!.getBoundingClientRect();
          const mirar = () => {
            if (uno.getBoundingClientRect().height < alto + 40)
              return void requestAnimationFrame(mirar);
            setTimeout(() => {
              // Lo que ahora se puede tocar donde estaba ese renglón: los botones de la 301, o la 302.
              const [clientX, clientY] = donde
                ? w.__cruce(era, [
                    ...filas[donde - 1].querySelectorAll(
                      donde > 1 ? "button" : "[data-panel-pendiente] button",
                    ),
                  ])
                : [texto.x + 60, texto.y + texto.height / 2];
              const t = document.elementFromPoint(clientX, clientY)!;
              w.__cayo = filas.findIndex((r) => r.contains(t));
              const b = t.closest("button, a");
              const siguio = t.dispatchEvent(
                new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }),
              );
              // Por si no cuenta: en qué cayó y si el freno lo detuvo.
              w.__toco = `${b ? `«${b.getAttribute("aria-label") ?? b.textContent}»` : `ningún botón (${t.tagName})`}, ${siguio ? "sin detener" : "detenido"}`;
            }, ms);
          };
          requestAnimationFrame(mirar);
        },
        [donde, ms] as const,
      );
      if (caso === CANCELADA) {
        const elegir = page.waitForEvent("filechooser");
        await page.locator(`[data-vigente="${id}"] [data-panel-pendiente] [data-foto]`).click();
        await (
          await elegir
        ).setFiles({ name: "foto.jpg", mimeType: "image/jpeg", buffer: await foto() });
        const recorte = page.getByRole("dialog");
        await recorte.getByRole("button", { name: "Cancelar" }).click();
        await expect(recorte).toHaveCount(0);
      }
      await Promise.all([
        ...(caso === MIA || caso === LAS_DOS ? [agregarFoto(page, id)] : []),
        ...(dos ? [agregarFoto(dos, id)] : []),
      ]);
      const cayo = () => page.evaluate(() => (window as unknown as { __cayo?: number }).__cayo);
      // En el de arriba: los botones de la 301 donde estaba la 302, o la 302 donde estaba la 303.
      await expect.poll(cayo, EN_VIVO).toBe(Math.max(0, donde - 1));
      if (cuenta && !donde) await expect(abiertas).toHaveCount(0);
      else if (cuenta)
        await expect
          .poll(async () =>
            estadoDe(id) === "resuelto" || (await page.getByRole("dialog").count()) > 0
              ? "contó"
              : await page.evaluate(() => (window as unknown as { __toco?: string }).__toco),
          )
          .toBe("contó");
      else {
        await page.waitForTimeout(1_200);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(abiertas).toHaveCount(1);
        await expect(visibles.first().locator("[data-panel-pendiente]")).toBeVisible();
        expect(e.pacientes.map((_, n) => e.estado(n))).toEqual(Array(3).fill("abierto"));
        // Pasado el momento, a propósito sí la abre.
        await page
          .locator(`[data-vigente="${id}"]:visible [data-panel-pendiente] button`)
          .filter({ hasText: "galería" })
          .click();
        await expect(page.getByRole("dialog").first()).toBeVisible();
      }
      expect(fotosDe(id)).toBe(caso === LAS_DOS ? "2" : "1");
      for (const p of [page, dos]) await p?.context().close();
    });

const fotosVivas = (id: string) =>
  psql(
    `select count(*) from public.adjuntos j join public.archivos a on a.id = j.archivo_id where j.pendiente_id = '${id}' and a.subido_en is not null and a.anulado_en is null`,
  );
type Donde =
  | "el círculo de la 302"
  | "el texto de la 302"
  | "el último botón de la 301"
  | "el texto de la 301"
  | "la galería de la 301, ya en su lugar"
  | "lo primero que ahora es de otro";
/** Toca `ms` después de que el renglón de arriba cambia de alto o de lugar, y dice en cuál cayó. */
async function tocarAlMoverse(page: Page, donde: Donde, ms: number) {
  await ponerCruce(page);
  await page.evaluate(
    ([donde, ms]) => {
      const w = window as unknown as { __cayo?: string; __cruce: Cruce };
      const filas = [...document.querySelectorAll<HTMLElement>("[data-vigente]")].filter(
        (r) => r.offsetParent && r.querySelector("[data-circulo]"),
      );
      const medio = (n: Element) => {
        const c = n.getBoundingClientRect();
        return [c.x + Math.min(60, c.width / 2), c.y + c.height / 2] as const;
      };
      const galeria = () =>
        [...filas[0].querySelectorAll("[data-panel-pendiente] button")].find((b) =>
          b.textContent?.includes("galería"),
        )!;
      // Lo que se veía ahí, y lo que ahora se puede tocar en ese lugar.
      const abrir = "[data-abrir-pendiente]";
      const cambios: Record<string, () => [era: Element, ahora: Element[]]> = {
        "el círculo de la 302": () => [
          filas[1].querySelector("[data-circulo]")!,
          [filas[2].querySelector("[data-circulo]")!],
        ],
        // Con nombres de dos renglones, el texto de la 303 puede no verse: su círculo sí.
        "el texto de la 302": () => [
          filas[1],
          [...filas[2].querySelectorAll(`${abrir}, [data-circulo]`)],
        ],
        "el último botón de la 301": () => [galeria(), [filas[1]]],
      };
      const cambio = cambios[donde]?.();
      const era = cambio?.[0].getBoundingClientRect();
      const texto = donde === "el texto de la 301" && medio(filas[0].querySelector(abrir)!);
      const deQuien = (x: number, y: number) =>
        filas.findIndex((r) => r.contains(document.elementFromPoint(x, y)));
      // Todo lo que se puede tocar en cada renglón, y de quién era.
      const eran = filas.flatMap((r, n) =>
        [...r.querySelectorAll("[data-circulo], [data-abrir-pendiente]")].flatMap((b) => {
          const c = b.getBoundingClientRect();
          const x = c.x + Math.min(60, c.width / 2);
          return Array.from({ length: Math.floor(c.height / 4) }, (_, i) => c.y + 2 + i * 4)
            .filter((y) => deQuien(x, y) === n)
            .map((y) => ({ x, y, n }));
        }),
      );
      const caja = () => {
        const c = filas[0].getBoundingClientRect();
        return [c.y, c.height] as const;
      };
      const [y, alto] = caja();
      const mirar = () => {
        const [y2, alto2] = caja();
        if (Math.abs(y2 - y) < 12 && Math.abs(alto2 - alto) < 12)
          return void requestAnimationFrame(mirar);
        setTimeout(() => {
          const otro = eran.find(
            (p) =>
              ![-1, p.n].includes(deQuien(p.x, p.y)) &&
              document.elementFromPoint(p.x, p.y)?.closest("button, a"),
          );
          const [clientX, clientY] =
            cambio && era
              ? w.__cruce(era, cambio[1])
              : texto ||
                (donde === "lo primero que ahora es de otro"
                  ? [otro?.x ?? -1, otro?.y ?? -1]
                  : medio(galeria()));
          w.__cayo = String(301 + deQuien(clientX, clientY));
          document
            .elementFromPoint(clientX, clientY)
            ?.dispatchEvent(
              new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }),
            );
        }, ms);
      };
      requestAnimationFrame(mirar);
    },
    [donde, ms] as const,
  );
  return () => page.evaluate(() => (window as unknown as { __cayo?: string }).__cayo);
}
/** «Por tipo», con la 301 abierta. */
async function conLaPrimeraAbierta(browser: Browser, e: Escenario, viewport: typeof COMPUTADORA) {
  const page = await aPendientes(browser, e, viewport);
  await page.getByRole("radio", { name: "Por tipo" }).check({ force: true });
  await page.waitForTimeout(800);
  const primera = page
    .locator("[data-vigente]:visible")
    .filter({ has: page.locator("[data-circulo]:visible") })
    .first();
  const id = (await primera.getAttribute("data-vigente"))!;
  await primera.locator("[data-abrir-pendiente]").click();
  await expect(primera.locator("[data-panel-pendiente]")).toBeVisible();
  await page.waitForTimeout(800);
  return { page, primera, id };
}
async function nadaDeOtro(page: Page, e: Escenario, primera: Locator) {
  await page.waitForTimeout(1_500);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("[data-panel-pendiente]:visible")).toHaveCount(1);
  await expect(primera.locator("[data-panel-pendiente]")).toBeVisible();
  expect(e.pacientes.map((_, n) => e.estado(n))).toEqual(Array(3).fill("abierto"));
}

// Al quitar la foto, los cuadros se van antes de que llegue la lista nueva: el renglón se achica en dos pasos.
for (const [aparato, viewport] of [
  ["computadora", COMPUTADORA],
  ["iPad", IPAD],
  ["teléfono", TELEFONO],
] as const)
  for (const [donde, ms, cuenta] of [
    ...(
      ["el círculo de la 302", "el texto de la 302", "el último botón de la 301"] as const
    ).flatMap((donde) => [0, 160, 350].map((ms) => [donde, ms, false] as const)),
    ...(["el texto de la 301", "la galería de la 301, ya en su lugar"] as const).flatMap((donde) =>
      [0, 160, 350].map((ms) => [donde, ms, true] as const),
    ),
  ] as const)
    test(`Pendientes por tipo en ${aparato}: «Deshacer» mi foto achica la 301; el toque en ${donde} a los ${ms} ms ${cuenta ? "sí" : "no"} cuenta`, async ({
      browser,
    }) => {
      const e = await escenario("otro", "Avisar al familiar");
      const { page, primera, id } = await conLaPrimeraAbierta(browser, e, viewport);
      await agregarFoto(page, id);
      await expect.poll(() => fotosVivas(id)).toBe("1");
      await expect(primera.locator("[data-fotos-pendiente='1']")).toBeVisible();
      await page.waitForTimeout(1_000);
      const cayo = await tocarAlMoverse(page, donde, ms);
      await page.getByRole("button", { name: "Deshacer", exact: true }).last().click();
      await expect.poll(cayo, EN_VIVO).toBeTruthy();
      expect(await cayo()).toBe(
        donde === "el último botón de la 301" ? "302" : cuenta ? "301" : "303",
      );
      if (!cuenta) await nadaDeOtro(page, e, primera);
      else if (donde === "el texto de la 301")
        await expect(page.locator("[data-panel-pendiente]:visible")).toHaveCount(0);
      else await expect(page.getByRole("dialog").first()).toBeVisible();
      await expect.poll(() => fotosVivas(id)).toBe("0");
      expect(e.pacientes.map((_, n) => e.estado(n))).toEqual(Array(3).fill("abierto"));
      await page.context().close();
    });

// Lo demás que recorre la lista sin que llegue nada nuevo.
for (const [aparato, viewport] of [
  ["computadora", COMPUTADORA],
  ["iPad", IPAD],
  ["teléfono", TELEFONO],
] as const)
  for (const que of [
    "no se leen sus fotos",
    "un aviso arriba",
    "una imagen llega tarde",
    "la letra llega tarde",
  ] as const)
    // Sin sus fotos la 301 baja solo 20 px antes de los datos: en ese lapso no queda otro bajo el dedo.
    for (const ms of que === "no se leen sus fotos" ? [350] : [0, 160, 350])
      test(`Pendientes por tipo en ${aparato}: ${que} y recorre la lista; el toque a los ${ms} ms no cae en otro`, async ({
        browser,
      }) => {
        const e = await escenario("otro", "Avisar al familiar");
        const { page, primera, id } = await conLaPrimeraAbierta(browser, e, viewport);
        if (que === "no se leen sus fotos") {
          await agregarFoto(page, id);
          await expect(primera.locator("[data-fotos-pendiente='1']")).toBeVisible();
          await page.waitForTimeout(1_000);
          await page.route("**/*", (r) =>
            r.request().method() === "POST" && r.request().postData() === JSON.stringify([id])
              ? r.abort()
              : r.fallback(),
          );
        }
        const cayo = await tocarAlMoverse(page, "lo primero que ahora es de otro", ms);
        if (que === "no se leen sus fotos")
          await page.getByRole("button", { name: "Deshacer", exact: true }).last().click();
        else {
          await page.route("**/imagen-tardia.svg", async (r) => {
            await page.waitForTimeout(500);
            await r.fulfill({
              contentType: "image/svg+xml",
              body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"/>',
            });
          });
          await page.evaluate((que) => {
            // Fuera de un gesto: como llega un aviso o la letra.
            setTimeout(() => {
              if (que === "la letra llega tarde") {
                document.documentElement.style.fontSize = "112%";
                return;
              }
              const imagen = que === "una imagen llega tarde";
              const aviso = document.createElement(imagen ? "img" : "div");
              if (aviso instanceof HTMLImageElement) {
                Object.assign(aviso.style, { display: "block", alignSelf: "start" });
                aviso.src = "/imagen-tardia.svg";
              } else aviso.style.height = "64px";
              document.querySelector("[data-pendientes-de-hoy]")!.before(aviso);
            }, 100);
          }, que);
        }
        await expect.poll(cayo, EN_VIVO).toMatch(/^30[123]$/);
        await nadaDeOtro(page, e, primera);
        await page.context().close();
      });

// Abrir una tarjeta uno mismo deja sus botones donde estaba el siguiente: antes de leerlos, no cuentan.
for (const [aparato, viewport] of [
  ["computadora", COMPUTADORA],
  ["iPad", IPAD],
  ["teléfono", TELEFONO],
] as const)
  for (const [donde, ms, cuenta] of [
    [1, 0, false],
    [1, 100, false],
    [1, 200, false],
    [1, 450, true],
    [0, 0, true],
    [0, 100, true],
  ] as const)
    test(`Pendientes por tipo en ${aparato}: abro la 301 y a los ${ms} ms toco ${donde ? "«Completar», donde estaba la 302" : "su texto"}; ${cuenta ? "sí" : "no"} cuenta`, async ({
      browser,
    }) => {
      const e = await escenario("otro", "Avisar al familiar");
      const page = await aPendientes(browser, e, viewport);
      await page.getByRole("radio", { name: "Por tipo" }).check({ force: true });
      await page.waitForTimeout(1_000);
      await ponerCruce(page);
      const { cayo, id } = await page.evaluate(
        ([donde, ms]) =>
          new Promise<{ cayo: number; id: string }>((listo) => {
            const filas = [...document.querySelectorAll<HTMLElement>("[data-vigente]")].filter(
              (r) => r.offsetParent && r.querySelector("[data-circulo]"),
            );
            const { __cruce: cruce } = window as unknown as { __cruce: Cruce };
            const c = filas[0].querySelector("[data-abrir-pendiente]")!.getBoundingClientRect();
            const texto = { clientX: c.x + Math.min(60, c.width / 2), clientY: c.y + c.height / 2 };
            const era = filas[donde].getBoundingClientRect();
            /** «Completar», en lo que quedó donde estaba la 302. */
            const completar = () => {
              const [clientX, clientY] = cruce(era, [
                filas[0].querySelector("[data-panel-pendiente] [data-paso]")!,
              ]);
              return { clientX, clientY };
            };
            const tocar = (p: { clientX: number; clientY: number }) => {
              const t = document.elementFromPoint(p.clientX, p.clientY)!;
              const n = filas.findIndex((r) => r.contains(t));
              t.dispatchEvent(
                new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1, ...p }),
              );
              return n;
            };
            tocar(texto);
            requestAnimationFrame(() =>
              setTimeout(
                () =>
                  listo({
                    cayo: tocar(donde ? completar() : texto),
                    id: filas[0].dataset.vigente!,
                  }),
                ms,
              ),
            );
          }),
        [donde, ms] as const,
      );
      expect(cayo).toBe(0);
      await page.waitForTimeout(1_500);
      const abiertas = page.locator("[data-panel-pendiente]:visible");
      const estados = e.pacientes.map((_, n) => e.estado(n));
      if (!cuenta) {
        expect(estados).toEqual(Array(3).fill("abierto"));
        await expect(abiertas).toHaveCount(1);
        await expect(page.getByRole("dialog")).toHaveCount(0);
      } else if (donde)
        expect(estados).toEqual(
          e.pacientes.map((p) => (p.pendiente === id ? "resuelto" : "abierto")),
        );
      else {
        expect(estados).toEqual(Array(3).fill("abierto"));
        await expect(abiertas).toHaveCount(0);
      }
      await page.context().close();
    });

/** La lista ya se asentó y soltó el freno de lo anterior. */
async function quietos(page: Page) {
  await vigilarLista(page);
  await page.waitForFunction(
    () => (window as unknown as { listaQuieta: () => number }).listaQuieta() > 700,
  );
}
/** En cuanto algo de un renglón queda donde estaba lo de otro, toca todo lo que cambió de dueño. Dice cuánto tocó. */
async function tocarLoQueCambieDeDueno(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __tocados?: number };
    const filas = [...document.querySelectorAll<HTMLElement>("[data-vigente]")].filter(
      (r) => r.offsetParent && r.querySelector("[data-circulo]"),
    );
    const en = (x: number, y: number) => {
      const t = document.elementFromPoint(x, y);
      return { t, n: filas.findIndex((r) => r.contains(t)) };
    };
    const eran = filas.flatMap((r, n) =>
      [...r.querySelectorAll("button, a")].flatMap((b) => {
        const c = b.getBoundingClientRect();
        const x = c.x + Math.min(60, c.width / 2);
        return Array.from({ length: Math.floor(c.height / 4) }, (_, i) => c.y + 2 + i * 4)
          .filter((y) => en(x, y).n === n)
          .map((y) => ({ x, y, n }));
      }),
    );
    const mirar = () => {
      const deOtro = eran.filter(({ x, y, n }) => {
        const es = en(x, y);
        return es.n !== -1 && es.n !== n && es.t?.closest("button, a");
      });
      if (!deOtro.length) return void requestAnimationFrame(mirar);
      for (const { x, y } of deOtro)
        en(x, y).t?.dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            detail: 1,
            clientX: x,
            clientY: y,
          }),
        );
      w.__tocados = deOtro.length;
    };
    requestAnimationFrame(mirar);
  });
  return () => page.evaluate(() => (window as unknown as { __tocados?: number }).__tocados ?? 0);
}

// Los demás casos usan nombres del mismo largo. Con uno de dos renglones cambian los altos: caiga donde caiga, nunca es
// de otro. En iPad la lista es ancha y el nombre siempre cabe en uno. El largo va a la mitad de los que dan dos, con la
// letra de aquí y con la de GitHub, más angosta: de 20 a 36 en computadora y de 24 a 40 en teléfono.
for (const [aparato, viewport, largo] of [
  ["computadora", COMPUTADORA, 28],
  ["teléfono", TELEFONO, 32],
] as const)
  for (const que of ["abro la 301", "mi foto la hace crecer", "«Deshacer» la achica"] as const)
    test(`Pendientes por tipo en ${aparato}, nombres de dos renglones: ${que}; ningún toque de paso completa ni abre a otro`, async ({
      browser,
    }) => {
      const e = await escenario("otro", "Avisar al familiar", "ABC", false, false, largo);
      const { page, primera, id } = await conLaPrimeraAbierta(browser, e, viewport);
      const abrir = primera.locator("[data-abrir-pendiente]");
      const panel = primera.locator("[data-panel-pendiente]");
      const renglones = await primera
        .getByText(e.pacientes[0].nombre.slice(0, 15))
        .evaluate((n) => n.clientHeight / parseFloat(getComputedStyle(n).lineHeight));
      expect(Math.round(renglones)).toBe(2);
      if (que === "abro la 301") {
        await abrir.click();
        await expect(panel).toHaveCount(0);
      } else if (que === "«Deshacer» la achica") {
        await agregarFoto(page, id);
        await expect.poll(() => fotosVivas(id)).toBe("1");
        await expect(primera.locator("[data-fotos-pendiente='1']")).toBeVisible();
      } else await panel.locator("[data-foto]").scrollIntoViewIfNeeded();
      // Lo de antes ya se asentó: lo que se mueva es de lo que sigue.
      await quietos(page);
      const tocados = await tocarLoQueCambieDeDueno(page);
      if (que === "abro la 301") await abrir.click();
      else if (que === "mi foto la hace crecer") await agregarFoto(page, id);
      else await page.getByRole("button", { name: "Deshacer", exact: true }).last().click();
      await expect.poll(tocados, EN_VIVO).toBeGreaterThan(0);
      await nadaDeOtro(page, e, primera);
      await page.context().close();
    });

// Completar varios al hilo es lo que más se hace: con la lista desplazada, lo que se va arriba no mueve lo que se ve.
for (const [aparato, viewport] of [
  ["computadora", COMPUTADORA],
  ["iPad", IPAD],
  ["teléfono", TELEFONO],
] as const)
  test(`Pendientes por tipo en ${aparato}: ocho seguidos, uno cada 0.45 s; todos cuentan`, async ({
    browser,
  }) => {
    const e = await escenario("otro", "Avisar al familiar", "ABCDEFGH");
    const page = await aPendientes(browser, e, viewport);
    await page.getByRole("radio", { name: "Por tipo" }).check({ force: true });
    await page.waitForTimeout(1_000);
    const contaron = await page.evaluate(async () => {
      const cuales: boolean[] = [];
      for (let i = 0; i < 8; i++) {
        const b = [
          ...document.querySelectorAll<HTMLElement>("[data-vigente]:not([data-quieto])"),
        ].find((r) => r.offsetParent && r.querySelector("[data-circulo]"));
        const circulo = b?.querySelector("[data-circulo]");
        if (!circulo) break;
        // Al centro: abajo lo tapa la barra del teléfono.
        circulo.scrollIntoView({ block: "center" });
        const c = circulo.getBoundingClientRect();
        const [clientX, clientY] = [c.x + c.width / 2, c.y + c.height / 2];
        cuales.push(
          document.elementFromPoint(clientX, clientY)!.dispatchEvent(
            new MouseEvent("click", {
              bubbles: true,
              cancelable: true,
              detail: 1,
              clientX,
              clientY,
            }),
          ),
        );
        await new Promise((s) => setTimeout(s, 450));
      }
      return cuales;
    });
    expect(contaron).toEqual(Array(8).fill(true));
    await expect
      .poll(() => e.pacientes.map((_, n) => e.estado(n)), EN_VIVO)
      .toEqual(Array(8).fill("resuelto"));
    await page.context().close();
  });
