import { expect, test, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { entrarJefe } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import {
  dispositivoDe,
  envejecerSesion,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  sesionesDe,
} from "./apoyo/supabase";

/**
 * Sin nada de red y con el service worker puesto, la app se queda donde está: la hoja abierta y lo
 * escrito siguen ahí, lo dice, y al volver la red todo sigue. Abrirla de cero sin red sí enseña
 * «Sin conexión». Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const ESCRITO = "Texto a medias";
const T = { timeout: 15_000 };

/** La hoja «Agregar pendiente» abierta y escrita, desde la ficha del censo o desde el pase. */
async function hojaEscrita(page: Page, desde: "ficha" | "pase") {
  // El reloj del aparato se puede adelantar (saltar) sin adelantar los temporizadores.
  await page.addInitScript(() => {
    const w = window as unknown as { __salto: number };
    const ahora = Date.now.bind(Date);
    w.__salto = 0;
    Date.now = () => ahora() + w.__salto;
  });
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Red ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "231", ingresoHaceHoras: 72 });
  await entrarComoResidente(page, s);
  await page.goto(
    desde === "ficha"
      ? `/censo?paciente=${estanciaId}`
      : // Sin su filtro: el pase lo agrega en la barra y Next sigue teniendo por suya esta otra.
        `/hoy/pase?paciente=${estanciaId}`,
  );
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const abrir =
    desde === "ficha"
      ? page.getByRole("button", { name: /Agregar pendiente/ }).locator("visible=true")
      : page.locator("[data-agregar-pase]:visible");
  await esperarHidratacion(abrir.first());
  await abrir.first().click();
  const campo = page
    .locator("dialog[open]")
    .last()
    .getByRole("textbox", { name: "Pendiente", exact: true });
  await campo.fill(ESCRITO);
  await campo.evaluate((x) => {
    (window as unknown as { __campo: Element }).__campo = x;
  });
  // Lo que la pantalla pide al abrir ya terminó, y el canal ya escucha.
  await page.waitForTimeout(2_500);
  const red = (si: boolean) => page.context().setOffline(!si);
  const direccion = page.url();
  /** Mismo documento, misma dirección, la misma hoja con lo mismo escrito. */
  const sigue = async () => {
    await expect(campo).toHaveValue(ESCRITO);
    expect(
      await campo.evaluate((x) => x === (window as unknown as { __campo: Element }).__campo),
    ).toBe(true);
    expect(page.url()).toBe(direccion);
  };
  const agregarAjeno = async (texto: string) => {
    const otro = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
    const { error } = await otro.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: "otro",
      p_descripcion: texto,
    } as never);
    expect(error).toBeNull();
  };
  return { s, nombre, estanciaId, campo, red, sigue, agregarAjeno };
}

const ruta = (page: Page, que: "push" | "refresh" | "prefetch", a = "") =>
  page.evaluate(
    ([q, h]) => {
      const r = (window as unknown as { next: { router: Record<string, (h: string) => void> } })
        .next.router;
      r[q](h);
    },
    [que, a],
  );
const aviso = (page: Page) => page.locator("[data-sin-red]:visible");
const cubierta = (page: Page) => page.locator("[data-cubierta-sesion]");

for (const [vista, viewport] of [
  ["teléfono", { width: 390, height: 844 }],
  ["escritorio", { width: 1440, height: 900 }],
] as const)
  test.describe(vista, () => {
    test.use({ viewport });

    test("ir a otra pantalla sin red: se queda, lo dice, y con red ya abre", async ({ page }) => {
      const { red, sigue, estanciaId } = await hojaEscrita(page, "ficha");
      await red(false);
      for (const a of ["/quirofano", `/censo/${estanciaId}/grave`]) {
        await ruta(page, "push", a);
        await expect(aviso(page)).toContainText("Sin conexión");
        await page.waitForTimeout(1_000);
        await sigue();
      }
      await red(true);
      await expect(aviso(page)).toHaveCount(0, T);
      // El toque de antes no abre nada solo.
      await page.waitForTimeout(1_500);
      await sigue();
      await ruta(page, "push", "/quirofano");
      await expect(page).toHaveURL(/\/quirofano/, T);
    });

    test("el corte tarda y la otra pantalla ya decía «Cargando»: se regresa a la hoja", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        const original = window.fetch;
        window.fetch = async (...a) => {
          const h = new Headers(a[1]?.headers);
          const lento = (window as unknown as { __lento?: boolean }).__lento;
          if (!lento || !h.has("rsc") || h.has("next-router-prefetch")) return original(...a);
          await new Promise((seguir) => setTimeout(seguir, 1_500));
          throw new TypeError("Failed to fetch");
        };
      });
      const { sigue, campo } = await hojaEscrita(page, "ficha");
      const lento = (si: boolean) =>
        page.evaluate((x) => {
          (window as unknown as { __lento: boolean }).__lento = x;
        }, si);
      // Precargada, como la que ya tuvo su enlace a la vista: por eso se pone antes de contestar.
      await ruta(page, "prefetch", "/quirofano");
      await page.waitForTimeout(1_500);
      await lento(true);
      await ruta(page, "push", "/quirofano");
      await expect(page).toHaveURL(/\/quirofano/);
      await expect(page).toHaveURL(/\/censo\?paciente=/);
      await expect(campo).toBeVisible();
      await sigue();
      // La otra pantalla no se queda a medias: al pedirla de nuevo, abre.
      await lento(false);
      await ruta(page, "push", "/quirofano");
      await expect(page).toHaveURL(/\/quirofano/, T);
      await expect(page.getByText("Cargando Mi servicio").filter({ visible: true })).toHaveCount(
        0,
        T,
      );
    });

    test("el en vivo relee justo al irse la red: el pase sigue y lo nuevo llega al volver", async ({
      page,
    }) => {
      let cortar = false;
      page.on("websocket", (ws) =>
        ws.on("framereceived", ({ payload }) => {
          if (!cortar || !payload.toString().includes("cambio")) return;
          cortar = false;
          void page.context().setOffline(true);
        }),
      );
      const { red, sigue, agregarAjeno } = await hojaEscrita(page, "pase");
      cortar = true;
      await agregarAjeno("Avisar al familiar");
      await expect(aviso(page)).toContainText("Sin conexión", T);
      await sigue();
      const tarjeta = page.locator("[data-tarjeta-pase][data-actual]:visible");
      await expect(tarjeta).not.toContainText("Avisar al familiar");
      await red(true);
      await expect(tarjeta).toContainText("Avisar al familiar", { timeout: 20_000 });
      await expect(aviso(page)).toHaveCount(0);
      await sigue();
    });

    test("en el pase, un toque cancelado no deja a Next con otra dirección: dos lecturas encimadas no recargan", async ({
      page,
    }) => {
      const { red, sigue } = await hojaEscrita(page, "pase");
      expect(page.url()).toContain("filtro=");
      await red(false);
      await ruta(page, "push", "/quirofano");
      await expect(aviso(page)).toContainText("Sin conexión");
      await page.waitForTimeout(500);
      await sigue();
      await red(true);
      await expect(aviso(page)).toHaveCount(0, T);
      const pedidas: string[] = [];
      await page.route("**/*", async (r) => {
        const h = r.request().headers();
        if (h["rsc"] && !h["next-router-prefetch"]) {
          pedidas.push(new URL(r.request().url()).search);
          await new Promise((ok) => setTimeout(ok, 700));
        }
        await r.fallback();
      });
      for (let i = 0; i < 3; i++) {
        await ruta(page, "refresh");
        await page.waitForTimeout(200);
      }
      await page.waitForTimeout(3_500);
      await sigue();
      // Con la dirección que Next armó, que no lleva el filtro; y sin reintentos.
      expect(pedidas).toHaveLength(3);
      expect(pedidas.filter((x) => x.includes("filtro="))).toEqual([]);
    });

    test("un toque cancelado no detiene el en vivo", async ({ page }) => {
      const { agregarAjeno } = await hojaEscrita(page, "ficha");
      await page.goto("/hoy");
      const abiertos = (n: number) =>
        page.getByRole("button", { name: `Pendientes abiertos: ${n}` }).locator("visible=true");
      await expect(abiertos(0).first()).toBeVisible(T);
      await page.waitForTimeout(3_000);
      await page.route(/\/quirofano/, (r) => r.abort());
      await ruta(page, "push", "/quirofano");
      await page.waitForTimeout(300);
      await expect(page).toHaveURL(/\/hoy$/);
      await agregarAjeno("Avisar al familiar");
      await expect(abiertos(1).first()).toBeVisible({ timeout: 5_000 });
    });

    for (const guardada of [true, false])
      test(`«atrás» sin red a una pantalla que Next ${guardada ? "tiene" : "ya no tiene"} guardada: un aviso y una lectura`, async ({
        page,
      }) => {
        const { red, estanciaId } = await hojaEscrita(page, "ficha");
        const donde = `/censo/${estanciaId}/grave`;
        await page.goto(donde);
        const pantalla = page.locator("main").locator("visible=true").first();
        await esperarHidratacion(pantalla.getByRole("button").first());
        await ruta(page, "push", "/mas");
        await expect(page).toHaveURL(/\/mas$/, T);
        // `refresh` olvida lo que Next guarda para «atrás».
        if (!guardada) await ruta(page, "refresh");
        await page.waitForTimeout(1_500);
        const documento = await page.evaluate(() => performance.timeOrigin);
        await red(false);
        await page.goBack();
        const actualizando = page.locator("[data-actualizando]:visible");
        await expect(guardada ? actualizando : aviso(page)).toBeVisible(T);
        await page.waitForTimeout(4_000);
        expect((await actualizando.count()) + (await aviso(page).count())).toBe(1);
        let leidas = 0;
        page.on("response", (r) => {
          const h = r.request().headers();
          if (!h["rsc"] || h["next-router-prefetch"]) return;
          if (new URL(r.url()).pathname === donde) leidas += 1;
        });
        await red(true);
        await expect(aviso(page)).toHaveCount(0, T);
        await expect(actualizando).toHaveCount(0, T);
        await expect(pantalla).toContainText("231", T);
        await page.waitForTimeout(3_000);
        expect(leidas).toBe(1);
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(documento);
      });

    test("la red se corta a media lectura de la pantalla: se vuelve a leer", async ({ page }) => {
      await page.addInitScript(() => {
        const w = window as unknown as { __cortar?: boolean };
        const original = window.fetch;
        window.fetch = async (...a) => {
          const r = await original(...a);
          const h = new Headers(a[1]?.headers);
          if (!w.__cortar || !h.has("rsc") || h.has("next-router-prefetch") || !r.body) return r;
          w.__cortar = false;
          const lector = r.body.getReader();
          const { value } = await lector.read();
          const media = new ReadableStream({
            start: (c) => c.enqueue(value!.slice(0, 2_000)),
            pull: (c) => c.error(new TypeError("network error")),
          });
          const rota = new Response(media, { status: r.status, headers: r.headers });
          Object.defineProperty(rota, "url", { value: r.url });
          return rota;
        };
      });
      const { sigue } = await hojaEscrita(page, "ficha");
      await page.evaluate(() => {
        (window as unknown as { __cortar: boolean }).__cortar = true;
      });
      await ruta(page, "refresh");
      await page.waitForFunction(
        () => !(window as unknown as { __cortar: boolean }).__cortar,
        null,
        T,
      );
      await page.waitForTimeout(2_000);
      await sigue();
    });

    test("el reloj del aparato salta sin red: se tapa sin perder nada y se destapa sola", async ({
      page,
    }) => {
      const { red, sigue, nombre, campo } = await hojaEscrita(page, "ficha");
      await red(false);
      await page.evaluate(() => {
        (window as unknown as { __salto: number }).__salto = 130 * 60_000;
      });
      await expect(cubierta(page)).toContainText("sin conexión", { timeout: 45_000 });
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(cubierta(page)).toBeVisible();
      await expect(page.getByText(nombre).filter({ visible: true })).toHaveCount(0);
      await expect(campo).toBeHidden();
      await red(true);
      await expect(cubierta(page)).toHaveCount(0, T);
      await expect(campo).toBeVisible();
      await sigue();
    });

    test("bloqueada de verdad y sin red: tapada, y al volver la red pide el PIN", async ({
      page,
    }) => {
      const { red, s, nombre } = await hojaEscrita(page, "ficha");
      await red(false);
      for (const x of await sesionesDe(s.servicioId)) envejecerSesion(x.id, 16);
      await page.evaluate(() => {
        (window as unknown as { __salto: number }).__salto = 16 * 60_000;
      });
      await expect(cubierta(page)).toContainText("sin conexión", { timeout: 45_000 });
      await expect(page.getByText(nombre).filter({ visible: true })).toHaveCount(0);
      await red(true);
      await expect(page).toHaveURL(/\/desbloquear\?siguiente=%2Fcenso/, { timeout: 20_000 });
    });

    test("abrir la app de cero, o recargarla, sin red: «Sin conexión», como siempre", async ({
      page,
    }) => {
      const { red } = await hojaEscrita(page, "ficha");
      await red(false);
      await page.reload();
      await expect(page).toHaveTitle(/^Sin conexión/);
      const otra = await page.context().newPage();
      await otra.goto("/hoy");
      await expect(otra).toHaveTitle(/^Sin conexión/);
    });
  });

// Médicos de base: en el teléfono no tiene buscador donde escribir.
test("«atrás» con algo escrito, y la red falla justo al releer: lo escrito sigue y se vuelve a leer", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  await entrarJefe(page, j);
  const donde = "/configuracion/personas/medicos";
  await page.goto(donde);
  const campo = page.getByRole("searchbox").locator("visible=true").first();
  await esperarHidratacion(campo);
  await campo.fill(ESCRITO);
  await ruta(page, "push", "/mas");
  await expect(page).toHaveURL(/\/mas$/, T);
  await page.waitForTimeout(1_500);
  const documento = await page.evaluate(() => performance.timeOrigin);
  // El servidor contesta /api/version: solo falla la lectura, las dos primeras veces.
  let falladas = 0;
  let leidas = 0;
  await page.route(
    (u) => u.pathname === donde,
    (r) => {
      const h = r.request().headers();
      if (!h["rsc"] || h["next-router-prefetch"]) return r.continue();
      if (falladas < 2) {
        falladas += 1;
        return r.abort();
      }
      leidas += 1;
      return r.continue();
    },
  );
  await page.goBack();
  await expect.poll(() => leidas, T).toBe(1);
  expect(falladas).toBe(2);
  await expect(page.locator("[data-actualizando]:visible")).toHaveCount(0, T);
  await expect(aviso(page)).toHaveCount(0, T);
  await expect(campo).toHaveValue(ESCRITO);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documento);
});
