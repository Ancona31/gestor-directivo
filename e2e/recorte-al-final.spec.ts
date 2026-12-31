import { expect, test, type Browser, type Page } from "@playwright/test";
import { exigirATiempo, medida, ponerMedidor, type Medidor } from "./apoyo/a-tiempo";
import { comoResidente, escenario, sinAvisoTardio, type Escenario } from "./apoyo/otro-paciente";
import { esperarHidratacion } from "./apoyo/reposo";
import { clienteAnonimo, haySupabase, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Con la lista bajada hasta el final, si otra persona quita el último, la página se acorta y el navegador la regresa:
 * todo baja un renglón bajo el dedo. El toque que ya venía no cae en otro paciente; pasado el momento, sí cuenta. Con
 * toque real (`click()` de Playwright desliza solo). Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const EN_VIVO = { timeout: 30_000 };
// Bajitos: que nueve pacientes no quepan.
const APARATOS = [
  ["teléfono", { width: 390, height: 640 }],
  ["iPad", { width: 820, height: 560 }],
  ["computadora", { width: 1280, height: 420 }],
] as const;
type Pantalla = { width: number; height: number };

async function pendientes(browser: Browser, e: Escenario, viewport: Pantalla) {
  // Alguien ya completó uno: «Hechos» ya está abajo y no compensa al que se va.
  await e.resolver(0);
  const page = await comoResidente(browser, e, viewport);
  await page.goto("/pendientes");
  await sinAvisoTardio(page);
  const todos = page.locator('[data-filtro="todos"]');
  await esperarHidratacion(todos);
  await todos.click();
  await page.getByRole("radio", { name: "Por tipo" }).check({ force: true });
  return page;
}
async function censo(browser: Browser, e: Escenario, viewport: Pantalla) {
  const page = await comoResidente(browser, e, viewport);
  await page.goto("/censo");
  await sinAvisoTardio(page);
  return page;
}

type ConMedidor = { sonda: Sonda; medidor: Medidor };
type Sonda = { cambio: number; toco?: { ms: number; en: string | null } };
/**
 * Al irse el último, la lista baja lo que él medía o lo que llevaba deslizado, lo que sea menos. Si con eso no queda bajo
 * el punto lo de otro renglón, el caso no prueba nada: falla como no válido antes de tocar.
 */
async function exigirQueQuedeOtro(
  page: Page,
  renglon: string,
  dentro: string | null,
  [x, y]: readonly [number, number],
) {
  const { baja, queda } = await page.evaluate(
    ([sel, dentro, x, y]) => {
      const filas = [...document.querySelectorAll<HTMLElement>(sel)].filter((f) => f.offsetParent);
      const suyo = document.elementFromPoint(x, y)?.closest<HTMLElement>(sel);
      let d: HTMLElement | null = suyo ?? null;
      while (d && d.scrollTop <= 0) d = d.parentElement;
      const baja = Math.min(d?.scrollTop ?? 0, filas.at(-1)!.offsetHeight);
      const queda = filas.some((f) => {
        const c = (dentro ? f.querySelector(dentro)! : f).getBoundingClientRect();
        return f !== suyo && c.top < y - baja && c.bottom > y - baja;
      });
      return { baja, queda };
    },
    [renglon, dentro, x, y] as const,
  );
  if (!queda)
    throw new Error(
      `Caso no válido: al irse el último la lista solo baja ${Math.round(baja)} px y bajo el punto no queda otro. No dice nada de la app.`,
    );
}
/**
 * Baja hasta el final todo lo que se desliza, apunta al penúltimo y vigila cuándo se mueve. `renglon` son los de
 * pacientes; `dentro`, a qué se le toca.
 */
async function apuntarAlFinal(
  page: Page,
  renglon: string,
  dentro: string | null,
  /** Sin bajar: al tercero, y quien se va es el primero de arriba que no es el elegido. */
  enMedio = false,
) {
  await page.waitForTimeout(2_500); // el canal ya escucha
  if (!enMedio)
    await page.evaluate((sel) => {
      const uno = [...document.querySelectorAll<HTMLElement>(sel)]
        .filter(
          (r) =>
            r.offsetParent && (!sel.startsWith("li") || r.innerText.includes("Paciente Prueba")),
        )
        .at(-1)!;
      for (let x: HTMLElement | null = uno; x; x = x.parentElement)
        if (x.scrollHeight > x.clientHeight) x.scrollTop = x.scrollHeight;
    }, renglon);
  await page.waitForTimeout(1_000);
  await ponerMedidor(page);
  const apuntado = await page.evaluate(
    ([sel, dentro, enMedio]) => {
      const w = window as unknown as ConMedidor;
      const letra = (r?: Element | null) => {
        const t = (r as HTMLElement)?.innerText ?? "";
        const cama = /\b30(\d)\b/.exec(t)?.[1];
        return (
          /Paciente Prueba ([A-Z])/.exec(t)?.[1] ??
          (cama
            ? String.fromCharCode(64 + Number(cama))
            : ("ABCDEF"[
                [
                  /curaci/i,
                  /transfu/i,
                  /ambulancia/i,
                  /electro/i,
                  /tele de/i,
                  /donador/i,
                ].findIndex((x) => x.test(t))
              ] ?? null))
        );
      };
      const filas = [...document.querySelectorAll<HTMLElement>(sel)].filter(
        (r) => r.offsetParent && letra(r),
      );
      const [r, ultimo] = enMedio ? [filas[2], filas[1]] : filas.slice(-2);
      const c = (dentro ? r.querySelector(dentro)! : r).getBoundingClientRect();
      const punto = [
        dentro ? c.x + c.width / 2 : c.x + Math.min(160, c.width / 2),
        c.y + c.height / 2,
      ] as const;
      const alto = r.getBoundingClientRect().top;
      const s: Sonda = (w.sonda = { cambio: 0 });
      const mirar = () => {
        if (Math.abs(r.getBoundingClientRect().top - alto) > 8) s.cambio = w.medidor.marcar();
        else requestAnimationFrame(mirar);
      };
      mirar();
      window.addEventListener(
        "click",
        (e) => {
          if (e.isTrusted)
            s.toco ??= {
              ms: Math.round(w.medidor.aLos(e)),
              en: letra((e.target as Element).closest(sel)),
            };
        },
        true,
      );
      return { punto, iba: letra(r)!, sale: letra(ultimo)! };
    },
    [renglon, dentro, enMedio] as const,
  );
  // En el modo la lista casi cabe: que de verdad alcance a bajar.
  if (renglon.includes("[data-tanda]"))
    await exigirQueQuedeOtro(page, renglon, dentro, apuntado.punto);
  return apuntado;
}
/** `limite`: hasta cuándo sirve el toque para lo que se mide (lo propio, menos de 300). */
async function tocarTras(
  page: Page,
  [x, y]: readonly [number, number],
  ms: number,
  dedo: boolean,
  limite?: number,
) {
  await page.waitForFunction(
    (ms) => {
      const { cambio } = (window as unknown as { sonda: Sonda }).sonda;
      return cambio && performance.now() - cambio >= ms;
    },
    ms,
    { polling: "raf", ...EN_VIVO },
  );
  if (dedo) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  const toco = () =>
    page.evaluate(() => (window as unknown as { sonda: Sonda }).sonda.toco ?? null);
  await expect.poll(toco).not.toBeNull();
  const cayo = (await toco())!;
  exigirATiempo(ms, cayo.ms, limite);
  return cayo;
}
const cual = (e: Escenario, letra: string) =>
  e.pacientes.findIndex((p) => p.nombre.startsWith(`Paciente Prueba ${letra} `));

for (const [aparato, viewport] of APARATOS)
  for (const ms of [100, 220, 400, 500, 1_000]) {
    const cuenta = ms > 600;
    medida(
      `Pendientes por tipo en ${aparato}, al final: otra persona completa el último; a los ${ms} ms el toque ${cuenta ? "sí cuenta" : "no completa a otro"}`,
      async ({ browser }) => {
        const e = await escenario("otro", "Avisar al familiar", "ABCDEFGHI");
        const page = await pendientes(browser, e, viewport);
        const { punto, iba, sale } = await apuntarAlFinal(page, "[data-vigente]", "[data-circulo]");
        const antes = e.pacientes.map((_, n) => e.estado(n));
        await e.resolver(cual(e, sale));
        const toco = await tocarTras(page, punto, ms, aparato !== "computadora");
        expect(toco.en).not.toBe(iba);
        expect(toco.en).not.toBeNull();
        await page.waitForTimeout(2_000);
        const cambiaron = e.pacientes
          .filter((_, n) => e.estado(n) !== antes[n])
          .map((p) => p.nombre);
        expect(cambiaron.map((n) => n.slice(16, 17)).sort()).toEqual(
          [sale, ...(cuenta ? [toco.en] : [])].sort(),
        );
        await page.context().close();
      },
    );

    medida(
      `Censo en ${aparato}, al final: egresan al último; a los ${ms} ms el toque ${cuenta ? "sí cuenta" : "no abre a otro"}`,
      async ({ browser }) => {
        const e = await escenario("otro", "Avisar al familiar", "ABCDEFGHI");
        const page = await censo(browser, e, viewport);
        const { punto, iba, sale } = await apuntarAlFinal(page, "li, tbody tr", null);
        await e.egresar(cual(e, sale));
        const toco = await tocarTras(page, punto, ms, aparato !== "computadora");
        expect(toco.en).not.toBe(iba);
        expect(toco.en).not.toBeNull();
        await page.waitForTimeout(1_500);
        const ficha = page.locator("[data-tarjeta-paciente]:visible");
        if (cuenta)
          await expect(ficha.first()).toHaveAttribute(
            "data-tarjeta-paciente",
            e.pacientes[cual(e, toco.en!)].id,
          );
        else await expect(ficha).toHaveCount(0);
        await page.context().close();
      },
    );
  }

// Lo que desliza la persona no espera, aunque la lista se detenga en el final y siga moviéndose sola.
for (const [aparato, viewport] of APARATOS.slice(0, 2))
  for (const como of ["con el dedo", "con inercia"] as const)
    test(`Pendientes por tipo en ${aparato}: deslizar ${como} hasta el final no frena el toque siguiente`, async ({
      browser,
    }) => {
      const e = await escenario("otro", "Avisar al familiar", "ABCDEFGHI");
      const page = await pendientes(browser, e, viewport);
      await page.waitForTimeout(2_500);
      const cdp = await page.context().newCDPSession(page);
      const x = viewport.width - 24;
      const dedo = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: y === undefined ? [] : [{ x, y }],
        });
      const [de, a, paso] = [viewport.height - 160, 90, como === "con inercia" ? 40 : 12];
      const baja = () => page.evaluate(() => document.scrollingElement!.scrollTop);
      for (let antes = -1; antes !== (await baja());) {
        antes = await baja();
        await dedo("touchStart", de);
        for (let y = de; y > a; y -= paso) await dedo("touchMove", y);
        // Sin inercia: el dedo se queda quieto antes de soltar.
        if (como === "con el dedo") {
          for (let i = 0; i < 8; i++) {
            await dedo("touchMove", a + (i % 2));
            await page.waitForTimeout(20);
          }
        }
        await dedo("touchEnd");
        if (como === "con el dedo") continue;
        // Con inercia, a que casi se detenga.
        await page.waitForFunction(
          () => {
            const w = window as unknown as { ultimo?: number };
            const y = document.scrollingElement!.scrollTop;
            const quieto = w.ultimo === y;
            w.ultimo = y;
            return quieto;
          },
          null,
          { polling: "raf" },
        );
      }
      expect(await baja()).toBeGreaterThan(100);
      const {
        x: cx,
        y: cy,
        letra,
      } = await page.evaluate(() => {
        const r = [...document.querySelectorAll<HTMLElement>("[data-vigente]")]
          .filter((r) => r.offsetParent)
          .at(-2)!;
        const c = r.querySelector("[data-circulo]")!.getBoundingClientRect();
        return {
          x: c.x + c.width / 2,
          y: c.y + c.height / 2,
          letra: /Paciente Prueba ([A-Z])/.exec(r.innerText)![1],
        };
      });
      await page.touchscreen.tap(cx, cy);
      await expect.poll(() => e.estado(cual(e, letra))).toBe("resuelto");
      await page.context().close();
    });

// Lo demás del piso que también se puede bajar hasta el final. `cual`: en quién cae; donde no viene el nombre, su cama.
const TIPOS = [
  "curacion",
  "transfundir",
  "solicitar_ambulancia",
  "ecg",
  "rx_torax",
  "donadores",
  "tomar_tsh",
  "rx_control",
  "consentimiento",
];
type Lugar = {
  donde: string;
  viewport: Pantalla;
  tipos?: string[];
  /** Cuántos pacientes. */
  son?: number;
  abrir: (page: Page) => Promise<void>;
  renglon: string;
  dentro: string | null;
  /** Qué prueba que el toque sí contó. */
  conto: (page: Page, e: Escenario, antes: string[]) => Promise<boolean>;
};
const tomo = async (_: Page, e: Escenario, antes: string[]) =>
  e.pacientes.some((_, n) => /\|0\|1$/.test(e.huella(n)) && !/\|0\|1$/.test(antes[n]));
const LUGARES: Lugar[] = [
  ...APARATOS.map(([aparato, viewport]) => ({
    donde: `modo pendientes, «Ver todos» en ${aparato}`,
    // Más baja en el teléfono: con 640 las nueve casi caben, y al irse una la lista no alcanza a bajar un renglón.
    viewport: aparato === "teléfono" ? { ...viewport, height: 520 } : viewport,
    tipos: TIPOS,
    abrir: async (page: Page) => {
      await page.goto("/pendientes?vista=modo");
      await sinAvisoTardio(page);
      const ver = page.locator("[data-ver-todos]:visible").first();
      await esperarHidratacion(ver);
      await ver.click();
    },
    renglon: "[data-hoja-todos] li[data-tanda]",
    dentro: "button",
    conto: tomo,
  })),
  {
    // Enseña seis: con más, el que se va deja su lugar a otro y no se acorta.
    donde: "modo pendientes, «Lo que sigue» en computadora",
    son: 6,
    viewport: APARATOS[2][1],
    tipos: TIPOS,
    abrir: async (page: Page) => {
      await page.goto("/pendientes?vista=modo");
      await sinAvisoTardio(page);
      await esperarHidratacion(
        page.locator("[data-modo-escritorio] [data-caja=sigue] button").first(),
      );
    },
    renglon: "[data-modo-escritorio] [data-caja=sigue] li[data-tanda]",
    dentro: "button",
    conto: tomo,
  },
];
for (const { donde, viewport, tipos, son = 9, abrir, renglon, dentro, conto } of LUGARES)
  for (const ms of [100, 500, 1_000]) {
    const cuenta = ms > 600;
    medida(
      `${donde}, al final: egresan al último; a los ${ms} ms el toque ${cuenta ? "sí cuenta" : "no cae en otro"}`,
      async ({ browser }) => {
        const e = tipos
          ? await escenario(tipos, undefined, "ABCDEFGHI".slice(0, son))
          : await escenario("otro", "Avisar al familiar", "ABCDEFGHI");
        if (tipos) await e.actualizados();
        const page = await comoResidente(browser, e, viewport);
        await abrir(page);
        const { punto, iba, sale } = await apuntarAlFinal(page, renglon, dentro);
        const antes = e.pacientes.map((_, n) => e.huella(n));
        await e.egresar(cual(e, sale));
        const toco = await tocarTras(page, punto, ms, viewport.width < 1280);
        expect(toco.en).not.toBe(iba);
        await page.waitForTimeout(1_500);
        expect(await conto(page, e, antes)).toBe(cuenta);
        await page.context().close();
      },
    );
  }

// Con su hoja abierta, el Resumen espera para ponerse al día: ahí la lista solo se acorta con lo que uno completa.
for (const [aparato, viewport] of APARATOS)
  test(`Resumen de piso, su lista en ${aparato}, al final: completar el último y tocar otra vez el mismo punto no completa a otro`, async ({
    browser,
  }) => {
    const e = await escenario("otro", "Avisar al familiar", "ABCDEFGHI");
    const page = await comoResidente(browser, e, viewport);
    await page.goto("/hoy");
    await sinAvisoTardio(page);
    const grupo = page.locator("[data-grupo=otro] button:visible, [data-grupo] button:visible");
    await esperarHidratacion(grupo.first());
    await grupo.first().click();
    const filas = page.locator("dialog[open] li[data-vigente]");
    await expect(filas).toHaveCount(9);
    await page.waitForTimeout(800);
    await filas.last().evaluate((r) => {
      for (let x = r.parentElement; x && x.tagName !== "DIALOG"; x = x.parentElement)
        x.scrollTop = x.scrollHeight;
    });
    await page.waitForTimeout(800);
    const c = (await filas.last().getByRole("button").last().boundingBox())!;
    const punto = [c.x + c.width / 2, c.y + c.height / 2] as const;
    const tocar = () =>
      viewport.width < 1280 ? page.touchscreen.tap(...punto) : page.mouse.click(...punto);
    await tocar();
    await page.waitForTimeout(120);
    await tocar();
    await expect.poll(() => e.estado(8)).toBe("resuelto");
    await page.waitForTimeout(1_500);
    expect(e.pacientes.filter((_, n) => e.estado(n) === "resuelto")).toHaveLength(1);
    await page.context().close();
  });

// El pase: los pendientes de su tarjeta, que desliza por dentro. Otra persona completa el último.
for (const [aparato, viewport] of [
  ["teléfono", { width: 390, height: 700 }],
  ["iPad", { width: 820, height: 640 }],
  ["computadora", { width: 1280, height: 620 }],
] as const)
  for (const ms of [100, 500, 1_000]) {
    const cuenta = ms > 600;
    medida(
      `Pase en ${aparato}, al final: otra persona completa el último; a los ${ms} ms el toque ${cuenta ? "sí cuenta" : "no completa otro"}`,
      async ({ browser }) => {
        const e = await escenario("otro", "Avisar 30", "AB");
        const ids: string[] = [];
        for (let i = 1; i < 9; i++)
          ids.push(((await e.agregar(0, "otro", `Avisar 30${i}`)) as { id: string }).id);
        const estado = (i: number) =>
          psql(`select estado from public.pendientes where id = '${ids[i]}'`);
        e.pacientes[0].pendiente = ids[7];
        await e.resolver(0);
        const page = await comoResidente(browser, e, viewport);
        await page.goto(`/hoy/pase?paciente=${e.pacientes[0].id}&filtro=todos`);
        await sinAvisoTardio(page);
        // Uno ya hecho y su lista plegada: el que se va no crece abajo y la tarjeta sí se acorta.
        await expect(page.locator("[data-hecho-desde-el-pase]:visible > button")).toBeVisible();
        await page.locator("[data-hecho-desde-el-pase]:visible > button").click();
        const suyos = "[data-tarjeta-pase][data-actual] [data-renglon-pase]";
        await esperarHidratacion(page.locator(`${suyos}:visible [data-circulo]`).first());
        const { punto, iba, sale } = await apuntarAlFinal(page, suyos, "[data-circulo]");
        const habia = ids.filter((_, i) => estado(i) === "resuelto").length;
        e.pacientes[0].pendiente = ids[sale.charCodeAt(0) - 65];
        await e.resolver(0);
        const toco = await tocarTras(page, punto, ms, aparato !== "computadora");
        expect(toco.en).not.toBe(iba);
        expect(toco.en).not.toBeNull();
        await page.waitForTimeout(2_000);
        expect(ids.filter((_, i) => estado(i) === "resuelto").length).toBe(
          habia + (cuenta ? 2 : 1),
        );
        await page.context().close();
      },
    );
  }

// En el teléfono, por cama: se ve al último y lo egresan; en su lugar queda el de antes.
for (const ms of [100, 220, 400, 500, 1_000]) {
  const cuenta = ms > 600;
  medida(
    `Pendientes por cama en teléfono, en el último: lo egresan; a los ${ms} ms el toque ${cuenta ? "sí cuenta" : "no completa al que queda a la vista"}`,
    async ({ browser }) => {
      const e = await escenario("otro", "Avisar al familiar", "ABCD");
      const page = await comoResidente(browser, e, APARATOS[0][1]);
      await page.goto("/pendientes");
      await sinAvisoTardio(page);
      const todos = page.locator('[data-filtro="todos"]');
      await esperarHidratacion(todos);
      await todos.click();
      for (let i = 0; i < 3; i++) await page.locator("[data-cama-siguiente]").click();
      await expect(page.locator("[data-donde]")).toContainText("4 de 4");
      await page.waitForTimeout(2_500);
      await ponerMedidor(page);
      const punto = await page.evaluate(() => {
        const w = window as unknown as ConMedidor;
        const s: Sonda = (w.sonda = { cambio: 0 });
        const r = [...document.querySelectorAll<HTMLElement>("[data-tarjeta-cama]")].at(-1)!;
        const c = r.querySelector("[data-vigente] [data-circulo]")!.getBoundingClientRect();
        const mirar = () => {
          if (!r.isConnected) s.cambio = w.medidor.marcar();
          else requestAnimationFrame(mirar);
        };
        mirar();
        window.addEventListener(
          "click",
          (e) => {
            const suyo = (e.target as Element).closest<HTMLElement>("[data-tarjeta-cama]");
            if (e.isTrusted)
              s.toco ??= {
                ms: Math.round(w.medidor.aLos(e)),
                en: /Paciente Prueba ([A-Z])/.exec(suyo?.innerText ?? "")?.[1] ?? null,
              };
          },
          true,
        );
        return [c.x + c.width / 2, c.y + c.height / 2] as const;
      });
      await e.egresar(3);
      const toco = await tocarTras(page, punto, ms, true);
      await page.waitForTimeout(1_500);
      expect([0, 1, 2].filter((n) => e.estado(n) === "resuelto")).toEqual(
        cuenta && toco.en ? [toco.en.charCodeAt(0) - 65] : [],
      );
      await page.context().close();
    },
  );
}

// Lo que mueve quien mira: al final de la lista también se acorta, y su siguiente toque no espera más que siempre.
const TECLADO = 260;
for (const [que, ms] of [
  ["cerrar el teclado", 700],
  ["girar", 700],
  ["plegar un grupo", 400],
  ["cambiar el filtro", 400],
] as const)
  // En iPad los tipos no se pliegan.
  for (const [aparato, viewport] of APARATOS.slice(0, que === "plegar un grupo" ? 1 : 2))
    medida(
      `Pendientes por tipo en ${aparato}, al final: ${que}; a los ${ms} ms el toque sí cuenta`,
      async ({ browser }) => {
        const e = await escenario("otro", "Avisar al familiar", "ABCDEFGHI");
        // Uno de otro tipo, para tener qué plegar.
        for (let n = 0; n < 9; n++) await e.agregar(n, "curacion");
        if (que === "cambiar el filtro") {
          const jefe = clienteAnonimo();
          await jefe.auth.signInWithPassword({ email: e.j.correo, password: e.j.contrasena });
          for (const p of e.pacientes) {
            const r = await jefe
              .schema("app")
              .rpc("fn_prioridad_marcar", { p_pendiente: p.pendiente });
            if (r.error) throw new Error(r.error.message);
          }
        }
        const page = await pendientes(browser, e, viewport);
        if (que === "cerrar el teclado")
          await page.setViewportSize({ ...viewport, height: viewport.height - TECLADO });
        await page.waitForTimeout(2_500);
        await page.evaluate(() => window.scrollTo(0, document.scrollingElement!.scrollHeight));
        await page.waitForTimeout(1_000);
        const abiertos = () =>
          psql(
            `select count(*) from public.pendientes where servicio_id = '${e.j.servicioId}' and estado = 'abierto'`,
          );
        const habia = Number(abiertos());
        if (que === "cerrar el teclado") await page.setViewportSize(viewport);
        else if (que === "girar")
          await page.setViewportSize({ width: viewport.height + 100, height: viewport.width });
        else {
          const b =
            que === "plegar un grupo"
              ? page.locator("[data-plegar-grupo]:visible").last()
              : page.locator("[data-filtro=prioritarios]:visible");
          await b.evaluate((x: HTMLElement) => x.click());
        }
        await page.waitForTimeout(ms);
        const punto = await page.evaluate(() => {
          for (const c of document.querySelectorAll("[data-vigente] [data-circulo]")) {
            const r = c.getBoundingClientRect();
            const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
            if (r.width && y > 0 && y < innerHeight && c.contains(document.elementFromPoint(x, y)))
              return [x, y] as const;
          }
          return null;
        });
        expect(punto).not.toBeNull();
        await page.touchscreen.tap(...punto!);
        await expect.poll(() => habia - Number(abiertos())).toBe(1);
        await page.context().close();
      },
    );

// iPad y ventana angosta en computadora: a la izquierda, la lista de camas. Elegir otra pone a la vista a otro paciente.
for (const [aparato, viewport, dedo] of [
  ["iPad", { width: 820, height: 560 }, true],
  ["computadora", { width: 1100, height: 440 }, false],
] as const) {
  const camas = async (browser: Browser, e: Escenario) => {
    // Uno ya egresó: «Egresados hoy» ya está debajo y no compensa al que se va.
    await e.egresar(0);
    const page = await comoResidente(browser, e, viewport);
    if (!dedo) {
      // Con ratón: `comoResidente` da dedo a lo angosto.
      const ctx = await browser.newContext({
        viewport,
        storageState: await page.context().storageState(),
        serviceWorkers: "block",
      });
      await page.context().close();
      const otra = await ctx.newPage();
      await otra.goto("/pendientes");
      return prepara(otra);
    }
    await page.goto("/pendientes");
    return prepara(page);
  };
  const prepara = async (page: Page) => {
    await sinAvisoTardio(page);
    const todos = page.locator('[data-filtro="todos"]');
    await esperarHidratacion(todos);
    await todos.click();
    await expect(page.locator("[data-elegir-grupo]")).toHaveCount(8);
    return page;
  };
  const elegida = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll("[data-elegir-grupo]")]
        .find((x) => x.getAttribute("aria-current") === "true")
        ?.getAttribute("aria-label"),
    );
  for (const donde of ["al final", "en medio"] as const)
    for (const ms of [100, 400, 500, 1_000]) {
      const cuenta = ms > 600;
      medida(
        `Lista de camas en ${aparato}, ${donde}: egresan a otro; a los ${ms} ms el toque ${cuenta ? "sí cuenta" : "no abre a otro"}`,
        async ({ browser }) => {
          const e = await escenario("otro", "Avisar al familiar", "ABCDEFGHI");
          const page = await camas(browser, e);
          if (donde === "en medio") await page.setViewportSize({ ...viewport, height: 700 });
          const antes = await elegida(page);
          const { punto, iba, sale } = await apuntarAlFinal(
            page,
            "[data-elegir-grupo]",
            null,
            donde === "en medio",
          );
          await e.egresar(cual(e, sale));
          const toco = await tocarTras(page, punto, ms, dedo);
          expect(toco.en).not.toBe(iba);
          expect(toco.en).not.toBeNull();
          await page.waitForTimeout(1_000);
          if (cuenta) expect(await elegida(page)).toContain(`Paciente Prueba ${toco.en}`);
          else expect(await elegida(page)).toBe(antes);
          await page.context().close();
        },
      );
    }

  test(`Lista de camas en ${aparato}: elegir una tras otra cuenta sin esperar`, async ({
    browser,
  }) => {
    const e = await escenario("otro", "Avisar al familiar", "ABCDEFGHI");
    const page = await camas(browser, e);
    // Que quepan las que se tocan, sin nada encima.
    await page.setViewportSize({ width: viewport.width, height: 900 });
    await page.waitForTimeout(1_500);
    for (const n of [1, 2, 3, 1, 2]) {
      const c = (await page.locator("[data-elegir-grupo]").nth(n).boundingBox())!;
      const punto = [c.x + c.width / 2, c.y + c.height / 2] as const;
      if (dedo) await page.touchscreen.tap(...punto);
      else await page.mouse.click(...punto);
      await page.waitForTimeout(60);
      expect(await elegida(page)).toContain(`Paciente Prueba ${"BCDEFGHI"[n]}`);
    }
    await page.context().close();
  });
}

// iPad, por cama y por tipo: cerrar «N hechos» estando hasta abajo acorta la lista. Es de quien mira: espera
// 0.3 s, y la lista de camas, que no se movió, nada. Si en ese instante se va uno que completó otra persona, 0.6 s.
for (const [por, que, en, ms, cuenta] of [
  ["cama", "cerrar «N hechos»", "panel", 400, true],
  ["cama", "cerrar «N hechos»", "panel", 700, true],
  ["cama", "cerrar «N hechos»", "camas", 100, true],
  ["cama", "cerrar «N hechos»", "camas", 400, true],
  ["tipo", "cerrar «N hechos»", "panel", 200, false],
  ["tipo", "cerrar «N hechos»", "panel", 450, true],
  ["cama", "cerrarlo justo cuando otra persona quita uno", "panel", 100, false],
  ["cama", "cerrarlo justo cuando otra persona quita uno", "panel", 400, false],
  ["cama", "cerrarlo justo cuando otra persona quita uno", "panel", 500, false],
  ["cama", "cerrarlo justo cuando otra persona quita uno", "panel", 1_000, true],
] as const)
  medida(
    `Pendientes por ${por} en iPad, al final: ${que}; a los ${ms} ms el toque en ${en === "camas" ? "otra cama" : "la lista"} ${cuenta ? "sí cuenta" : "no completa a otro"}`,
    async ({ browser }) => {
      const ajeno = que !== "cerrar «N hechos»";
      const e = await escenario("otro", "Avisar 30", "ABCD");
      const ids = [e.pacientes[0].pendiente];
      for (let i = 1; i < 16; i++)
        ids.push(((await e.agregar(0, "otro", `Avisar 3${i + 10}`)) as { id: string }).id);
      const completar = (id: string) => {
        e.pacientes[0].pendiente = id;
        return e.resolver(0);
      };
      const abiertos = () =>
        ids.filter(
          (id) => psql(`select estado from public.pendientes where id = '${id}'`) === "abierto",
        );
      for (const id of ids.slice(13)) await completar(id);
      // Por tipo, en el mismo panel están también los de los demás.
      if (por === "tipo") ids.push(...e.pacientes.slice(1).map((p) => p.pendiente));
      const page = await comoResidente(browser, e, { width: 820, height: 700 });
      await page.goto("/pendientes");
      await sinAvisoTardio(page);
      const todos = page.locator('[data-filtro="todos"]');
      await esperarHidratacion(todos);
      await todos.click();
      if (por === "tipo") {
        await page.getByRole("radio", { name: "Por tipo" }).check({ force: true });
        await expect(page.getByRole("navigation", { name: "Tipos de pendiente" })).toBeVisible();
      } else await page.locator('[data-elegir-grupo][aria-label*="Paciente Prueba A"]').click();
      await page.locator("[data-panel-detalle] [data-plegados]").click();
      await expect(page.locator("[data-panel-detalle] [data-cerrados] [data-vigente]")).toHaveCount(
        3,
      );
      await page.waitForTimeout(2_500); // el canal ya escucha
      await page.evaluate(() => window.scrollTo(0, document.scrollingElement!.scrollHeight));
      await page.waitForTimeout(1_000);
      await ponerMedidor(page);
      const { cerrar, aLaVista, primero } = await page.evaluate((ajeno) => {
        const w = window as unknown as ConMedidor;
        const s: Sonda = (w.sonda = { cambio: 0 });
        const b = document.querySelector<HTMLElement>("[data-panel-detalle] [data-plegados]")!;
        const suyo = document.querySelector<HTMLElement>(
          "[data-panel-detalle] ul:not([data-cerrados]) [data-vigente]",
        )!;
        const antes = window.scrollY;
        const mirar = () => {
          if (window.scrollY < antes - 8) s.cambio = w.medidor.marcar();
          else requestAnimationFrame(mirar);
        };
        mirar();
        // El gesto, en el mismo instante en que se va lo ajeno.
        if (ajeno) {
          const o = new MutationObserver(() => {
            if (suyo.isConnected) return;
            o.disconnect();
            b.click();
          });
          o.observe(document.body, { subtree: true, childList: true });
        }
        window.addEventListener(
          "click",
          (c) => {
            if (c.isTrusted && s.cambio)
              s.toco ??= {
                ms: Math.round(w.medidor.aLos(c)),
                en:
                  (c.target as Element).closest<HTMLElement>("[data-vigente]")?.dataset.vigente ??
                  (c.target as Element)
                    .closest("[data-elegir-grupo]")
                    ?.getAttribute("aria-label") ??
                  null,
              };
          },
          true,
        );
        const r = b.getBoundingClientRect();
        const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
        return {
          cerrar: [x, y] as const,
          aLaVista: b.contains(document.elementFromPoint(x, y)),
          primero: suyo.dataset.vigente!,
        };
      }, ajeno);
      expect(aLaVista).toBe(true);
      // Antes del gesto: preguntarlo después se come el momento que se mide.
      const habia = abiertos().filter((id) => !ajeno || id !== primero);
      if (ajeno) await completar(primero);
      else await page.touchscreen.tap(...cerrar);
      await page.waitForFunction(() => (window as unknown as { sonda: Sonda }).sonda.cambio, null, {
        polling: "raf",
        ...EN_VIVO,
      });
      const punto = await page.evaluate(
        (sel) => {
          const vistos = [...document.querySelectorAll(sel)].flatMap((c) => {
            const r = c.getBoundingClientRect();
            const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
            return r.width &&
              y > 0 &&
              y < innerHeight &&
              c.contains(document.elementFromPoint(x, y))
              ? [[x, y] as const]
              : [];
          });
          return vistos[0] ?? null;
        },
        en === "camas"
          ? "[data-elegir-grupo]:not([aria-current=true])"
          : "[data-panel-detalle] [data-vigente] [data-circulo]",
      );
      expect(punto).not.toBeNull();
      const toco = await tocarTras(page, punto!, ms, true, cuenta || ajeno ? undefined : 295);
      expect(toco.en).not.toBeNull();
      await page.waitForTimeout(2_000);
      if (en === "camas")
        await expect(page.locator("[data-elegir-grupo][aria-current=true]")).toHaveAttribute(
          "aria-label",
          toco.en!,
        );
      expect(abiertos()).toEqual(
        en === "panel" && cuenta ? habia.filter((id) => id !== toco.en) : habia,
      );
      await page.context().close();
    },
  );
