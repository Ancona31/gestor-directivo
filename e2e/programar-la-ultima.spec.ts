import { expect, test, type Page } from "@playwright/test";
import {
  chip,
  clave,
  clienteJefe,
  entrarJefe,
  NOMBRES,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { esAccion } from "./apoyo/red";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * «Programar» toma siempre a quien se eligió la última vez, aunque Mi servicio ya estuviera abierto o se hubiera
 * quedado con otra tomada: nunca se programa a alguien distinto. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const T = { timeout: 30_000 };

const toma = (page: Page) =>
  page.locator("[data-ms-toma], [data-ms-banda='tomada']").filter({ visible: true });
const enLaBarra = (page: Page) => new URL(page.url()).searchParams.has("programar");
const estado = (id: string) => psql(`select estado from public.cirugias where id = '${id}'`);

async function abrir(page: Page, ruta: string) {
  await page.locator(`a[href="${ruta}"]`).filter({ visible: true }).first().click();
  await expect.poll(() => new URL(page.url()).pathname, T).toBe(ruta);
}
/** En Solicitudes, abre a esa persona; si quedó abierta la de antes, primero la cierra. */
async function abrirSolicitud(page: Page, id: string) {
  const fila = page.locator(`[data-solicitud="${id}"]`).filter({ visible: true }).first();
  const boton = page.locator("[data-programar]").filter({ visible: true });
  await expect(fila).toBeVisible(T);
  if (await boton.count()) {
    await page.getByRole("button", { name: "Cerrar" }).filter({ visible: true }).first().click();
    await expect(boton).toHaveCount(0);
  }
  await fila.click();
  await expect(boton.first()).toHaveAttribute("href", new RegExp(`programar=${id}`));
  return boton.first();
}
/** Como un enlace a esa dirección. */
const ir = (page: Page, ruta: string) =>
  page.evaluate(
    (x) =>
      (window as unknown as { next: { router: { push(r: string): void } } }).next.router.push(x),
    ruta,
  );
const elAviso = (page: Page, texto: string | RegExp) =>
  page.getByRole("status").filter({ hasText: texto, visible: true }).first();
/** Solo a mano: MS_CAPTURAS=<carpeta>. */
async function foto(page: Page, equipo: string, nombre: string) {
  if (!process.env.MS_CAPTURAS) return;
  await page.waitForTimeout(1_000);
  await page.screenshot({ path: `${process.env.MS_CAPTURAS}/${nombre}-${equipo}.png` });
}
/** El toque a «Programar» de esa persona. */
async function programar(page: Page, id: string) {
  await (await abrirSolicitud(page, id)).click();
  await expect.poll(() => new URL(page.url()).pathname, T).toBe("/quirofano");
}
async function tomada(page: Page, quien: string) {
  await expect(toma(page)).toHaveCount(1, T);
  await expect(toma(page)).toContainText(NOMBRES[quien][0]);
  await expect.poll(() => enLaBarra(page)).toBe(false);
}
/**
 * Toca el primer lugar libre de mañana en adelante: lo programado para hoy no se puede deshacer. Tampoco el
 * festivo del escenario: ahí pide confirmar, y en viernes el teléfono llega justo a ese día.
 */
async function ponerla(page: Page, e: Escenario) {
  const hoy = new Date().toISOString().slice(0, 10); // en UTC: nunca antes que el del hospital
  const libres = page.locator('[data-ms-libre][data-ms-destino="ok"]').filter({ visible: true });
  /** Sala, día, turno y espacio del primero que sirve. */
  const primero = async () => {
    const lugares = await libres.evaluateAll((x) => x.map((l) => l.getAttribute("data-ms-libre")!));
    return lugares.find((l) => l.split("|")[1] > hoy && l.split("|")[1] !== e.dia(4));
  };
  const enTira = page.locator("[data-tira-actual] [data-dia]").filter({ visible: true });
  let lugar = await primero();
  // Siempre hacia adelante; lo que sigue puede tardar en cargar.
  for (let n = 0; n < 9 && !lugar; n++) {
    await page
      .getByRole("button", { name: /siguiente$/ })
      .filter({ visible: true })
      .first()
      .click();
    // El teléfono conserva el día de la semana, y en sábado no hay dónde operar: va al lunes.
    if (await enTira.count()) await enTira.first().click();
    for (let t = 0; t < 20 && !lugar; t++) {
      await page.waitForTimeout(300);
      lugar = await primero();
    }
  }
  expect(lugar, "ningún lugar libre de mañana en adelante").toBeTruthy();
  await page.locator(`[data-ms-libre='${lugar}']`).filter({ visible: true }).first().click();
}

/** Elige el código que faltaba y toca «Programar» (o «Guardar y seguir»); su respuesta espera hasta `soltar` (o se corta sin salir). */
async function guardarCodigoLento(page: Page, id: string, seCorta = false) {
  let soltar = () => {};
  let ocurrio = false;
  const espera = new Promise<void>((r) => (soltar = r));
  await page.route("**/quirofano*", async (ruta) => {
    const r = ruta.request();
    // La que guarda el código lleva la cirugía y el código elegido.
    if (!esAccion(r) || !r.postData()?.includes(id) || !r.postData()?.includes("79.35"))
      return ruta.fallback();
    const respuesta = seCorta ? undefined : await ruta.fetch();
    ocurrio = true;
    await espera;
    if (!respuesta) return ruta.abort().catch(() => undefined);
    await ruta.fulfill({ response: respuesta }).catch(() => undefined);
  });
  const bloque = page.locator("[data-codigo-operacion]").filter({ visible: true });
  await bloque.getByRole("combobox").fill("79.35");
  await bloque.locator('[role="option"][data-codigo="79.35"]').first().click(T);
  const complemento = bloque.getByRole("textbox").last();
  if (!(await complemento.inputValue())) await complemento.fill("Placa de prueba");
  await page
    .locator("[data-guardar-codigo], [data-ms-guardar-codigo]")
    .filter({ visible: true })
    .click();
  await expect.poll(() => ocurrio, T).toBe(true);
  return soltar;
}

/** El guardado de esa cirugía no contesta hasta `soltar`: sigue su camino o se corta sin salir. */
async function retenerGuardado(page: Page, id: string) {
  let soltar: (que: "sigue" | "se corta") => void = () => {};
  let ocurrio = false;
  const espera = new Promise<"sigue" | "se corta">((r) => (soltar = r));
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (!esAccion(r) || !r.postData()?.includes(id) || !r.postData()?.includes('"lugar"'))
      return ruta.fallback();
    ocurrio = true;
    if ((await espera) === "sigue") await ruta.continue().catch(() => undefined);
    else await ruta.abort().catch(() => undefined);
  });
  return { soltar, ocurrio: () => ocurrio };
}

/** Otra persona del servicio la programa desde su cuenta. */
async function programarPorOtra(e: Escenario, id: string) {
  const otra = await clienteJefe(e.j);
  const { error } = await otra.schema("app").rpc("fn_ms_programar", {
    p_ref_tipo: "cirugia",
    p_ref_id: id,
    p_sala: e.sala1,
    p_fecha: e.dia(1),
    p_turno: "matutino",
    p_espacio: 1,
    p_duracion_min: 60,
  } as never);
  expect(error).toBeNull();
}

for (const [equipo, viewport] of [
  ["computadora", { width: 1440, height: 900 }],
  ["iPad acostado", { width: 1180, height: 820 }],
  ["iPad de pie", { width: 820, height: 1180 }],
  ["teléfono", { width: 390, height: 844 }],
] as const)
  test.describe(equipo, () => {
    test.use({ viewport, hasTouch: equipo !== "computadora" });

    test("sin cancelar la primera, se programa la segunda", async ({ page }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await programar(page, e.cx.maria);
      await tomada(page, "maria");
      await abrir(page, "/quirofano/solicitudes");
      await programar(page, e.cx.karla);
      await tomada(page, "karla");
      await ponerla(page, e);
      await expect(toma(page)).toHaveCount(0);
      await expect.poll(() => estado(e.cx.karla), T).toBe("programada");
      expect(estado(e.cx.maria)).not.toBe("programada");
    });

    test("con Mi servicio ya abierto, y la misma después de cancelar", async ({ page }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano");
      await expect(page.locator("[data-ms]").filter({ visible: true }).first()).toBeVisible(T);
      await expect(toma(page)).toHaveCount(0);
      for (const quien of ["maria", "maria", "karla"]) {
        await abrir(page, "/quirofano/solicitudes");
        await programar(page, e.cx[quien]);
        await tomada(page, quien);
        await toma(page).getByRole("button", { name: "Cancelar" }).click();
        await expect(toma(page)).toHaveCount(0);
      }
      // Lo que se relee después no la vuelve a tomar.
      await programarPorOtra(e, e.cx.pedro);
      await page.waitForTimeout(4_000);
      await expect(toma(page)).toHaveCount(0);
      expect(enLaBarra(page)).toBe(false);
    });

    test("con «atrás» no regresa la anterior", async ({ page }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await programar(page, e.cx.maria);
      await tomada(page, "maria");
      await abrir(page, "/quirofano/solicitudes");
      await programar(page, e.cx.karla);
      await tomada(page, "karla");
      for (const ruta of ["/quirofano/solicitudes", "/quirofano"]) {
        await page.goBack();
        await expect.poll(() => new URL(page.url()).pathname, T).toBe(ruta);
        // Que lleguen las lecturas de volver: alguna podría traerla.
        await page.waitForTimeout(3_000);
      }
      await expect(toma(page).filter({ hasText: NOMBRES.maria[0] })).toHaveCount(0);
      await expect(page.locator("[data-ms]").filter({ visible: true }).first()).toBeVisible();
      expect(enLaBarra(page)).toBe(false);
    });

    test("a medio pedir el código de la primera, se programa la segunda", async ({ page }) => {
      const e = await sembrarMiServicio();
      psql(
        `update public.cirugias set procedimiento_planeado_cie9 = null where id = '${e.cx.maria}'`,
      );
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await programar(page, e.cx.maria);
      await tomada(page, "maria");
      await ponerla(page, e);
      const codigo = page.locator("[data-codigo-operacion]").filter({ visible: true });
      await expect(codigo).toBeVisible();
      while (new URL(page.url()).pathname === "/quirofano") {
        await page.goBack();
        await page.waitForTimeout(1_000);
      }
      await programar(page, e.cx.karla);
      await tomada(page, "karla");
      await expect(codigo).toHaveCount(0);
      await ponerla(page, e);
      await expect.poll(() => estado(e.cx.karla), T).toBe("programada");
      expect(estado(e.cx.maria)).not.toBe("programada");
    });

    test("mientras se guarda el código de la primera, se programa la segunda", async ({ page }) => {
      const e = await sembrarMiServicio();
      psql(
        `update public.cirugias set procedimiento_planeado_cie9 = null, diagnostico_cie10 = 'S72.0',
         diagnostico_texto = 'Fractura de prueba' where id = '${e.cx.maria}'`,
      );
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await programar(page, e.cx.maria);
      await tomada(page, "maria");
      await ponerla(page, e);
      const soltar = await guardarCodigoLento(page, e.cx.maria);
      while (new URL(page.url()).pathname === "/quirofano") {
        await page.goBack();
        await page.waitForTimeout(1_000);
      }
      await programar(page, e.cx.karla);
      await tomada(page, "karla");
      soltar();
      await page.waitForTimeout(4_000);
      // Su código sí quedó; ella no se programa, y la segunda sigue tomada.
      expect(
        psql(`select procedimiento_planeado_cie9 from public.cirugias where id = '${e.cx.maria}'`),
      ).toBe("79.35");
      expect(estado(e.cx.maria)).not.toBe("programada");
      await tomada(page, "karla");
      await ponerla(page, e);
      await expect.poll(() => estado(e.cx.karla), T).toBe("programada");
      expect(estado(e.cx.maria)).not.toBe("programada");
    });

    test("con la lectura lenta, nunca se ve tomada la anterior", async ({ page }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await programar(page, e.cx.maria);
      await tomada(page, "maria");
      await abrir(page, "/quirofano/solicitudes");
      const boton = await abrirSolicitud(page, e.cx.karla);
      await page.route(/\/quirofano\?.*programar=/, async (ruta) => {
        await new Promise((r) => setTimeout(r, 3_000));
        await ruta.continue();
      });
      // Anota si alguna vez se pintó tomada la primera.
      await page.evaluate((nombre) => {
        const w = window as unknown as { vio: number };
        w.vio = 0;
        const mirar = () => {
          for (const x of document.querySelectorAll<HTMLElement>(
            "[data-ms-toma], [data-ms-banda='tomada']",
          ))
            if (x.offsetParent && x.textContent?.includes(nombre)) w.vio += 1;
          requestAnimationFrame(mirar);
        };
        mirar();
      }, NOMBRES.maria[0]);
      await boton.click();
      await tomada(page, "karla");
      expect(await page.evaluate(() => (window as unknown as { vio: number }).vio)).toBe(0);
    });

    for (const [cuando, destino] of [
      ["al llegar", "karla"],
      ["un segundo después", "karla"],
      ["y se abre sin elegir a nadie", null],
      ["se sale con «atrás» y se abre sin elegir a nadie", null],
    ] as const)
      // En el teléfono y el iPad de pie siempre se sale con «atrás».
      if (viewport.width >= 1000 || !cuando.includes("«atrás»"))
        test(`la primera termina de cargar ya fuera de la pantalla (${cuando}): no queda tomada`, async ({
          page,
        }) => {
          const e = await sembrarMiServicio();
          await entrarJefe(page, e.j);
          await page.goto("/quirofano/solicitudes");
          await expect(
            page.locator(`[data-solicitud="${e.cx.maria}"]`).filter({ visible: true }).first(),
          ).toBeVisible(T);
          await page.waitForTimeout(1_500);
          let llego = () => {};
          const deMaria = new Promise<void>((r) => (llego = r));
          await page.route(/\/quirofano\?.*programar=/, async (ruta) => {
            // Solo tarda la carga de la página; lo que se pide después, no.
            if (ruta.request().method() !== "GET") return ruta.fallback();
            const respuesta = await ruta.fetch();
            await new Promise((r) => setTimeout(r, 4_000));
            await ruta.fulfill({ response: respuesta }).catch(() => undefined);
            if (ruta.request().url().includes(e.cx.maria)) llego();
          });
          await programar(page, e.cx.maria);
          // En el teléfono, mientras carga no hay barra: se sale con «atrás».
          if (viewport.width < 1000 || cuando.includes("«atrás»")) await page.goBack();
          else await abrir(page, "/quirofano/solicitudes");
          await expect(toma(page)).toHaveCount(0);
          const boton = await abrirSolicitud(page, e.cx.karla);
          await deMaria;
          await page.waitForTimeout(cuando === "un segundo después" ? 1_000 : 200);
          if (destino) {
            await boton.click();
            await tomada(page, destino);
            await ponerla(page, e);
            await expect.poll(() => estado(e.cx.karla), T).toBe("programada");
          } else {
            await page.evaluate(() =>
              (
                window as unknown as { next: { router: { push(r: string): void } } }
              ).next.router.push("/quirofano"),
            );
            await expect(page.locator("[data-ms]").filter({ visible: true }).first()).toBeVisible(
              T,
            );
            await page.waitForTimeout(2_000);
            await expect(toma(page)).toHaveCount(0);
          }
          expect(estado(e.cx.maria)).not.toBe("programada");
        });

    test("«atrás» mientras carga y luego «adelante»: queda tomada quien estaba", async ({
      page,
    }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await expect(
        page.locator(`[data-solicitud="${e.cx.maria}"]`).filter({ visible: true }).first(),
      ).toBeVisible(T);
      await page.waitForTimeout(1_500);
      await page.route(/\/quirofano\?.*programar=/, async (ruta) => {
        if (ruta.request().method() !== "GET") return ruta.fallback();
        const respuesta = await ruta.fetch();
        await new Promise((r) => setTimeout(r, 4_000));
        await ruta.fulfill({ response: respuesta }).catch(() => undefined);
      });
      await programar(page, e.cx.maria);
      await expect.poll(() => new URL(page.url()).pathname, T).toBe("/quirofano");
      await page.goBack();
      await page.waitForTimeout(500);
      await page.goForward();
      await tomada(page, "maria");
      await ponerla(page, e);
      await expect.poll(() => estado(e.cx.maria), T).toBe("programada");
    });

    test("mientras se guarda, «atrás» responde", async ({ page }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await programar(page, e.cx.maria);
      await tomada(page, "maria");
      const { ocurrio, soltar } = await retenerGuardado(page, e.cx.maria);
      await ponerla(page, e);
      await expect.poll(ocurrio, T).toBe(true);
      while (new URL(page.url()).pathname === "/quirofano") {
        await page.goBack();
        await page.waitForTimeout(500);
      }
      await expect(
        page.locator(`[data-solicitud="${e.cx.karla}"]`).filter({ visible: true }).first(),
      ).toBeVisible({ timeout: 5_000 });
      soltar("sigue");
      await expect.poll(() => estado(e.cx.maria), T).toBe("programada");
    });

    test("si no quedó guardada y ya hay otra tomada, el aviso dice de quién es", async ({
      page,
    }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await programar(page, e.cx.maria);
      await tomada(page, "maria");
      const { ocurrio, soltar } = await retenerGuardado(page, e.cx.maria);
      await ponerla(page, e);
      await expect.poll(ocurrio, T).toBe(true);
      await abrir(page, "/quirofano/solicitudes");
      await programar(page, e.cx.karla);
      await tomada(page, "karla");
      soltar("se corta");
      const aviso = page
        .getByRole("status")
        .filter({ hasText: "No quedó guardado", visible: true })
        .first();
      await expect(aviso).toBeVisible(T);
      await expect(aviso).toContainText(NOMBRES.maria[0]);
      await tomada(page, "karla");
      if (viewport.width < 700) {
        const dias = page.locator("[data-tira-actual] [data-dia]");
        // En fin de semana no abre ninguna sala y no hay calendario que medir: se mide en el lunes.
        await expect(dias).toHaveCount(7);
        if (!(await page.locator("[data-qt-calendario]").count())) await dias.first().click();
        const a = (await aviso.boundingBox())!;
        for (const d of await dias.filter({ visible: true }).all()) {
          const b = (await d.boundingBox())!;
          expect(b.y + b.height).toBeLessThan(a.y);
        }
        expect(await dias.filter({ visible: true }).count()).toBeGreaterThan(0);
        const calendario = (await page.locator("[data-qt-calendario]").boundingBox())!;
        expect(calendario.y + calendario.height).toBeLessThanOrEqual(a.y);
      }
      // Con el aviso a la vista, se puede colocar a la otra.
      await ponerla(page, e);
      await expect.poll(() => estado(e.cx.karla), T).toBe("programada");
      expect(estado(e.cx.maria)).not.toBe("programada");
    });

    test("si se salió con un enlace antes de que cargara, «atrás» no la toma", async ({ page }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await page.waitForTimeout(1_500);
      await page.route(/\/quirofano\?.*programar=/, async (ruta) => {
        const respuesta = await ruta.fetch();
        await new Promise((r) => setTimeout(r, 4_000));
        await ruta.fulfill({ response: respuesta }).catch(() => undefined);
      });
      await programar(page, e.cx.maria);
      await ir(page, "/hoy");
      await expect.poll(() => new URL(page.url()).pathname, T).toBe("/hoy");
      await page.waitForTimeout(1_000);
      await page.goBack();
      await expect.poll(() => new URL(page.url()).pathname, T).toBe("/quirofano");
      await expect(page.locator("[data-ms]").filter({ visible: true }).first()).toBeVisible(T);
      await page.waitForTimeout(6_000);
      await expect(toma(page)).toHaveCount(0);
    });

    test("si mientras cargaba se tocó «Mi servicio», no queda tomada", async ({ page }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await page.waitForTimeout(1_500);
      // Las dos tardan: Next alcanza a pintar la primera antes que «Mi servicio».
      await page.route(/\/quirofano(\?.*)?$/, async (ruta) => {
        // Solo las pantallas: lo demás (como pedir el canal en vivo) no se retrasa.
        if (ruta.request().method() === "POST") return ruta.fallback();
        const respuesta = await ruta.fetch();
        await new Promise((r) => setTimeout(r, 3_000));
        await ruta.fulfill({ response: respuesta }).catch(() => undefined);
      });
      await ir(page, `/quirofano?programar=${e.cx.maria}`);
      await page.waitForTimeout(300);
      await ir(page, "/quirofano");
      await expect(page.locator("[data-ms]").filter({ visible: true }).first()).toBeVisible(T);
      await page.waitForTimeout(6_000);
      await expect(toma(page)).toHaveCount(0);
      // Elegirla otra vez sí la toma.
      await ir(page, `/quirofano?programar=${e.cx.maria}`);
      await tomada(page, "maria");
    });

    test("el aviso de «Deshacer» se quita solo aunque se siga usando la pantalla", async ({
      page,
    }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await ir(page, `/quirofano?programar=${e.cx.maria}`);
      await tomada(page, "maria");
      await ponerla(page, e);
      const aviso = page.locator("[popover]:popover-open").filter({ hasText: "Deshacer" });
      await expect(aviso).toHaveCount(1, T);
      // Cambiar de día repinta la pantalla.
      for (let n = 0; n < 9; n++) {
        const paso = n % 2 ? /anterior$/ : /siguiente$/;
        await page.getByRole("button", { name: paso }).filter({ visible: true }).first().click();
        await page.waitForTimeout(1_000);
      }
      await expect(aviso).toHaveCount(0, { timeout: 100 });
    });

    test("el segundo toque a «Deshacer» del aviso no cae en lo que quedó ahí", async ({ page }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await ir(page, `/quirofano?programar=${e.cx.maria}`);
      await tomada(page, "maria");
      await ponerla(page, e);
      await expect.poll(() => estado(e.cx.maria), T).toBe("programada");
      const boton = page
        .locator("[popover]:popover-open")
        .getByRole("button", { name: "Deshacer", exact: true });
      await expect(boton).toBeVisible(T);
      await page.waitForTimeout(500); // ya se asentó
      const caja = (await boton.boundingBox())!;
      const [x, y] = [caja.x + caja.width / 2, caja.y + caja.height / 2];
      await page.mouse.click(x, y);
      // Lo que llega a cualquier cosa de la pantalla desde ahora: lo de atrás o el aviso que sigue.
      await page.evaluate(() => {
        const cayo: string[] = [];
        Object.assign(window, { cayo });
        for (const t of ["pointerdown", "click"])
          document.addEventListener(t, () => cayo.push(t), true);
      });
      const cayo = () => page.evaluate(() => (window as unknown as { cayo: string[] }).cayo);
      await page.waitForTimeout(350);
      await page.mouse.click(x + 4, y + 3);
      expect(await cayo()).toEqual([]);
      await expect.poll(() => estado(e.cx.maria), T).not.toBe("programada");
      // Después, ahí se puede tocar.
      await page.waitForTimeout(1_000);
      await page.mouse.move(x, y);
      await page.mouse.down();
      expect(await cayo()).toEqual(["pointerdown"]);
    });

    test("mover a un festivo y que llegue otra: no pregunta, y dice de quién era", async ({
      page,
    }) => {
      const e = await sembrarMiServicio();
      const donde = () =>
        psql(`select fecha || '|' || turno from public.programaciones_quirofano
               where id = '${uuid(e.prog.ana)}' and liberada_en is null`);
      const casa = donde();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      const vista = viewport.width < 700 ? "dia" : "semana";
      await ir(page, `/quirofano?vista=${vista}&fecha=${e.dia(0)}`);
      // En su orilla: al centro puede estar la marca de alergias.
      await chip(page, e.prog.ana)
        .filter({ visible: true })
        .click({ ...T, position: { x: 12, y: 8 } });
      await page.getByRole("dialog").getByRole("button", { name: "Mover", exact: true }).click();
      if (vista === "dia")
        await page
          .getByRole("group", { name: "Día de la semana" })
          .getByRole("button")
          .nth(4)
          .click();
      const { ocurrio, soltar } = await retenerGuardado(page, uuid(e.prog.ana));
      await page.locator(`[data-ms-libre='${clave(e.sala1, e.dia(4), "matutino", 1)}']`).click();
      await expect.poll(ocurrio, T).toBe(true);
      await abrir(page, "/quirofano/solicitudes");
      await programar(page, e.cx.karla);
      await tomada(page, "karla");
      soltar("sigue");
      const aviso = elAviso(page, NOMBRES.ana[0]);
      await expect(aviso).toBeVisible(T);
      await foto(page, equipo, "festivo");
      await expect(aviso).toContainText("faltó confirmarlo");
      await expect(aviso).not.toContainText("confírmalo");
      await expect(page.getByRole("alertdialog").filter({ visible: true })).toHaveCount(0);
      await tomada(page, "karla");
      expect(donde()).toBe(casa);
    });

    test("si el código de la primera no se guardó, se dice de quién es", async ({ page }) => {
      const e = await sembrarMiServicio();
      psql(
        `update public.cirugias set procedimiento_planeado_cie9 = null where id = '${e.cx.maria}'`,
      );
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await programar(page, e.cx.maria);
      await tomada(page, "maria");
      await ponerla(page, e);
      const cortar = await guardarCodigoLento(page, e.cx.maria, true);
      while (new URL(page.url()).pathname === "/quirofano") {
        await page.goBack();
        await page.waitForTimeout(500);
      }
      await programar(page, e.cx.karla);
      await tomada(page, "karla");
      cortar();
      const aviso = elAviso(page, /código/);
      await expect(aviso).toBeVisible(T);
      await expect(aviso).toContainText(NOMBRES.maria[0]);
      await tomada(page, "karla");
      expect(estado(e.cx.maria)).not.toBe("programada");
    });

    test("un doble toque a «Deshacer» deshace una sola", async ({ page }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      for (const quien of ["maria", "karla"] as const) {
        await ir(page, `/quirofano?programar=${e.cx[quien]}`);
        await tomada(page, quien);
        await ponerla(page, e);
        await expect.poll(() => estado(e.cx[quien]), T).toBe("programada");
      }
      const deshacer = page.locator("[data-ms-deshacer]").filter({ visible: true });
      await expect(deshacer).toBeEnabled(T);
      await deshacer.evaluate(async (b: HTMLButtonElement) => {
        b.click();
        await new Promise((r) => setTimeout(r, 120));
        b.click();
      });
      await expect.poll(() => estado(e.cx.karla), T).not.toBe("programada");
      await page.waitForTimeout(3_000);
      expect(estado(e.cx.maria)).toBe("programada");
    });

    test("mientras se deshace una, «Deshacer» no se puede tocar", async ({ page }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      for (const quien of ["maria", "karla"] as const) {
        await ir(page, `/quirofano?programar=${e.cx[quien]}`);
        await tomada(page, quien);
        await ponerla(page, e);
        await expect.poll(() => estado(e.cx[quien]), T).toBe("programada");
      }
      const deKarla = psql(`select id from public.programaciones_quirofano
                             where cirugia_id = '${e.cx.karla}' and liberada_en is null`);
      let soltar = () => {};
      let ocurrio = false;
      const espera = new Promise<void>((r) => (soltar = r));
      await page.route("**/*", async (ruta) => {
        const r = ruta.request();
        if (!esAccion(r) || !r.postData()?.includes(deKarla)) return ruta.fallback();
        ocurrio = true;
        await espera;
        await ruta.continue().catch(() => undefined);
      });
      const deshacer = page.locator("[data-ms-deshacer]").filter({ visible: true });
      await expect(deshacer).toBeEnabled(T);
      await deshacer.click();
      await expect.poll(() => ocurrio, T).toBe(true);
      await page.waitForTimeout(1_500);
      await foto(page, equipo, "deshacer");
      await expect(deshacer).toBeDisabled();
      soltar();
      await expect.poll(() => estado(e.cx.karla), T).not.toBe("programada");
      // Al terminar se puede otra vez, y deshace la de antes.
      await expect(deshacer).toBeEnabled(T);
      await deshacer.click();
      await expect.poll(() => estado(e.cx.maria), T).not.toBe("programada");
    });

    // En la computadora y el iPad acostado se quita sin preguntar.
    if (viewport.width < 1000)
      test("confirmar «Desprogramar» y salir enseguida: al volver no queda ninguna alerta", async ({
        page,
      }) => {
        const e = await sembrarMiServicio();
        await entrarJefe(page, e.j);
        await page.goto("/quirofano/solicitudes");
        const vista = viewport.width < 700 ? "dia" : "semana";
        await ir(page, `/quirofano?vista=${vista}&fecha=${e.dia(0)}`);
        await chip(page, e.prog.ana)
          .filter({ visible: true })
          .click({ ...T, position: { x: 12, y: 8 } });
        await page.getByRole("dialog").getByRole("button", { name: "Desprogramar" }).click();
        const alerta = page.locator('dialog[role="alertdialog"]');
        const si = alerta.getByRole("button", { name: "Desprogramar" });
        await expect(si).toBeVisible();
        // Que termine de entrar: si no, casi no tiene salida.
        await page.waitForTimeout(800);
        await si.evaluate(async (b: HTMLButtonElement) => {
          const d = b.closest("dialog")!;
          b.click();
          await new Promise((r) => setTimeout(r, 30));
          // Detenida a media salida: así siempre se sale antes de que termine de quitarse.
          for (const x of d.getAnimations({ subtree: true })) x.pause();
          history.back();
        });
        await expect.poll(() => new URL(page.url()).pathname, T).toBe("/quirofano/solicitudes");
        await expect.poll(() => estado(e.cx.ana), T).not.toBe("programada");
        await page.goForward();
        await expect.poll(() => new URL(page.url()).pathname, T).toBe("/quirofano");
        await expect(page.locator("[data-ms]").filter({ visible: true }).first()).toBeVisible(T);
        await page.waitForTimeout(1_500);
        await expect(alerta).toHaveCount(0);
      });

    test("si otra persona ya programó a la tomada, el aviso dice de quién es", async ({ page }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await programar(page, e.cx.karla);
      await tomada(page, "karla");
      await programarPorOtra(e, e.cx.karla);
      await page.waitForTimeout(4_000);
      await ponerla(page, e);
      await page.waitForTimeout(2_500);
      await foto(page, equipo, "ya-programada");
      await expect(elAviso(page, NOMBRES.karla[0])).toBeVisible(T);
    });

    test("otra persona la programa a la vez: no se programa a nadie más", async ({ page }) => {
      const e = await sembrarMiServicio();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/solicitudes");
      await programar(page, e.cx.maria);
      await tomada(page, "maria");
      await abrir(page, "/quirofano/solicitudes");
      await programar(page, e.cx.karla);
      await tomada(page, "karla");
      await programarPorOtra(e, e.cx.karla);
      const vivas = `select count(*) from public.programaciones_quirofano
                      where cirugia_id = '${e.cx.karla}' and liberada_en is null`;
      if (await toma(page).count()) await ponerla(page, e);
      await page.waitForTimeout(3_000);
      expect(psql(vivas)).toBe("1");
      expect(estado(e.cx.maria)).not.toBe("programada");
    });
  });

test("si a la primera también le falta el diagnóstico, ya no se pregunta", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const e = await sembrarMiServicio();
  psql(`update public.cirugias set procedimiento_planeado_cie9 = null, diagnostico_cie10 = null,
        diagnostico_texto = null where id = '${e.cx.maria}'`);
  await entrarJefe(page, e.j);
  await page.goto("/quirofano/solicitudes");
  await programar(page, e.cx.maria);
  await tomada(page, "maria");
  await ponerla(page, e);
  const soltar = await guardarCodigoLento(page, e.cx.maria);
  while (new URL(page.url()).pathname === "/quirofano") {
    await page.goBack();
    await page.waitForTimeout(1_000);
  }
  await programar(page, e.cx.karla);
  await tomada(page, "karla");
  soltar();
  await page.waitForTimeout(4_000);
  await expect(page.getByRole("dialog").filter({ visible: true })).toHaveCount(0);
  await tomada(page, "karla");
  expect(estado(e.cx.maria)).not.toBe("programada");
});

test("en el teléfono, cancelar mientras se guarda el código no la programa", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const e = await sembrarMiServicio();
  psql(`update public.cirugias set procedimiento_planeado_cie9 = null where id = '${e.cx.maria}'`);
  await entrarJefe(page, e.j);
  await page.goto("/quirofano/solicitudes");
  await programar(page, e.cx.maria);
  await tomada(page, "maria");
  await ponerla(page, e);
  const soltar = await guardarCodigoLento(page, e.cx.maria);
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
  await expect(page.locator("[data-codigo-operacion]").filter({ visible: true })).toHaveCount(0);
  soltar();
  await page.waitForTimeout(4_000);
  expect(estado(e.cx.maria)).not.toBe("programada");
});

test("girar el iPad no vuelve a tomar la que se canceló", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  const e = await sembrarMiServicio();
  await entrarJefe(page, e.j);
  await page.goto("/quirofano/solicitudes");
  await programar(page, e.cx.maria);
  await tomada(page, "maria");
  await toma(page).getByRole("button", { name: "Cancelar" }).click();
  await expect(toma(page)).toHaveCount(0);
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(
    page.locator("[data-boton-por-programar]").filter({ visible: true }).first(),
  ).toBeVisible(T);
  await expect(toma(page)).toHaveCount(0);
});

test("desde un enlace con día, y con el paciente de Piso", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const e = await sembrarMiServicio();
  await entrarJefe(page, e.j);
  await page.goto(`/quirofano?vista=dia&fecha=${e.dia(1)}&programar=${e.cx.maria}`);
  await tomada(page, "maria");
  // Sin salir de la pantalla: del censo o del tablero llega la estancia, no la cirugía.
  await ir(page, `/quirofano?programar=${e.piso}`);
  await expect(toma(page)).toContainText("Teodoro Balam Ek", T);
  await expect.poll(() => enLaBarra(page)).toBe(false);
  await ir(page, `/quirofano?vista=dia&fecha=${e.dia(1)}&programar=${e.cx.karla}`);
  await tomada(page, "karla");
});
