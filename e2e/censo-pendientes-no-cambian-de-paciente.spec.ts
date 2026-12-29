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
import { esRelectura, seguirPeticiones } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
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
    const leyo = seguirPeticiones(page, (r) => esRelectura(r, "/pendientes"));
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
          (uno: HTMLElement, [dos, ms]) => {
            const alto = uno.offsetHeight;
            const r = [...uno.parentElement!.children].find((x) => x.textContent?.includes(dos))!;
            const c = r.getBoundingClientRect();
            const [clientX, clientY] = [c.x + 160, c.y + 14];
            const mirar = () => {
              if (uno.offsetHeight <= alto) return void requestAnimationFrame(mirar);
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
          [e.pacientes[1].nombre, ms] as const,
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

// Su tarjeta abierta crece con una foto. La de otra persona frena el toque que iba al de abajo; la propia, no.
// La propia, también si tarda en subir (con mala red) más de lo que se espera después de guardada.
for (const [aparato, viewport, quien, ms, tarda] of [
  ["computadora", COMPUTADORA],
  ["iPad", IPAD],
  ["teléfono", TELEFONO],
].flatMap(([aparato, viewport]) =>
  (
    [
      ["otra persona", 0],
      ["otra persona", 160],
      ["otra persona", 320],
      ["otra persona", 480],
      ["quien mira", 160],
      ["quien mira", 160, 14_000],
      ["otra persona, mientras la propia sube,", 160, 14_000],
      ["quien mira, a la vez que otra persona cambia al de abajo,", 160, 3_000],
    ] as const
  ).map(
    ([quien, ms, tarda = 0]) =>
      [aparato as string, viewport as typeof COMPUTADORA, quien, ms, tarda] as const,
  ),
))
  test(`Pendientes por tipo en ${aparato}: ${quien} le agrega una foto${tarda && quien === "quien mira" ? " que tarda" : ""} al abierto; el toque a los ${ms} ms ${quien === "quien mira" ? "sí" : "no"} cuenta en él`, async ({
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
    const junto = quien.startsWith("quien mira,");
    const abajo = (await visibles.nth(1).getAttribute("data-vigente"))!;
    const abre = (p: Page) =>
      p.locator(`[data-vigente="${id}"]:visible [data-abrir-pendiente]`).click();
    const dos = await porTipo(COMPUTADORA);
    await abre(dos);
    await abre(page);
    await page.waitForTimeout(3_500);
    await visibles.first().evaluate((uno, ms) => {
      const w = window as unknown as { __cayo?: string };
      const filas = [...document.querySelectorAll<HTMLElement>("[data-vigente]")].filter(
        (r) => r.offsetParent && r.querySelector("[data-circulo]"),
      );
      const alto = uno.getBoundingClientRect().height;
      // El texto del segundo: ahí quedan los botones del que creció.
      const c = filas[1].querySelector("[data-abrir-pendiente]")!.getBoundingClientRect();
      const [clientX, clientY] = [c.x + 60, c.y + c.height / 2];
      const mirar = () => {
        if (uno.getBoundingClientRect().height < alto + 40)
          return void requestAnimationFrame(mirar);
        setTimeout(() => {
          const t = document.elementFromPoint(clientX, clientY)!;
          w.__cayo = uno.contains(t)
            ? `el que creció: ${t.closest("button")?.textContent?.trim() ?? "nada"}`
            : "otro";
          t.dispatchEvent(
            new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }),
          );
        }, ms);
      };
      requestAnimationFrame(mirar);
    }, ms);
    let subio = 0;
    if (tarda) {
      // Como cuando «1 foto» pasa un nombre largo a otra línea: el renglón también crece por arriba.
      if (quien === "quien mira")
        await page.addStyleTag({
          content:
            "[data-vigente]:has([data-cuantas-fotos]) [data-abrir-pendiente] { display: inline-block; margin-bottom: 18px }",
        });
      await page.route("**/storage/v1/object/upload/**", async (ruta) => {
        await page.waitForTimeout(tarda);
        subio += 1;
        // Sin aviso en vivo: llega en la misma lectura que la propia.
        if (junto)
          psql(
            `set session_replication_role = replica;
             update public.pendientes set descripcion = 'Avisar a la familia', actualizado_en = now()
              where id = '${abajo}'`,
          );
        await ruta.continue();
      });
    }
    const primero = quien.startsWith("otra persona,");
    if (primero) await agregarFoto(page, id);
    await agregarFoto(quien.startsWith("quien mira") ? page : dos, id);
    const cayo = () => page.evaluate(() => (window as unknown as { __cayo?: string }).__cayo);
    await expect
      .poll(cayo, { ...EN_VIVO, timeout: EN_VIVO.timeout + tarda })
      .toMatch(/^el que creció: (Completar|.*galería)/);
    expect(subio).toBe(tarda && !primero ? 1 : 0);
    expect(fotosDe(id)).toBe("1");
    if (quien === "quien mira") {
      await expect
        .poll(
          async () => estadoDe(id) === "resuelto" || (await page.getByRole("dialog").count()) > 0,
        )
        .toBe(true);
      for (const p of [page, dos]) await p.context().close();
      return;
    }
    if (junto)
      await expect(page.locator(`[data-vigente="${abajo}"]:visible`)).toContainText(
        "Avisar a la familia",
      );
    await page.waitForTimeout(1_200);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(e.pacientes.map((_, n) => e.estado(n))).toEqual(Array(3).fill("abierto"));
    // Pasado el momento, a propósito sí la abre.
    await page
      .locator(`[data-vigente="${id}"]:visible [data-panel-pendiente] button`)
      .filter({ hasText: "galería" })
      .click();
    await expect(page.getByRole("dialog").first()).toBeVisible();
    if (primero) await expect.poll(() => fotosDe(id), EN_VIVO).toBe("2");
    for (const p of [page, dos]) await p.context().close();
  });
