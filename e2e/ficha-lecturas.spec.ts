import { expect, test, type Page, type Request } from "@playwright/test";
import { abrirBloque, tarjetaPaciente } from "./apoyo/tarjeta";
import { esAccion, esLecturaAparte } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { pacienteEn } from "./apoyo/salidas";

/**
 * Lecturas de la ficha (f1-cierre-piso, punto 2):
 *  - una sola lectura por cosa (hoy, en la tarjeta flotante del paciente): en escritorio la ficha se montaba dos veces (inspector y la hoja
 *    del teléfono oculta con CSS) y leía doble historial, fotos, laboratorios y adjuntos;
 *  - desde la lectura única (`GET /api/censo/ficha`), abrir la ficha es UNA petición;
 *  - si una lectura falla (sin red, o solo una parte), esa parte lo dice con «Reintentar» y el resto
 *    de la ficha sigue a la vista (antes se quedaba vacía o «Cargando…» para siempre);
 *  - al hojear rápido nunca se ve algo de un paciente en la ficha de otro;
 *  - leer la ficha no es uso: no pospone el bloqueo por inactividad.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(90_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const RUTA_FICHA = "/api/censo/ficha";
const esFicha = (r: Request) => new URL(r.url()).pathname === RUTA_FICHA;

/** Cuenta las lecturas de la ficha y las acciones del servidor (por id) mientras corre `hacer`. */
async function contarAcciones(page: Page, hacer: () => Promise<void>) {
  const cuenta = new Map<string, number>();
  const anotar = (r: Request) => {
    if (!esAccion(r) && !esLecturaAparte(r) && !esFicha(r)) return;
    const id = esAccion(r) ? r.headers()["next-action"] : new URL(r.url()).pathname;
    cuenta.set(id, (cuenta.get(id) ?? 0) + 1);
  };
  page.on("request", anotar);
  await hacer();
  await page.waitForLoadState("networkidle");
  // Las lecturas de la ficha salen en efectos: un respiro para que no quede ninguna en camino.
  await page.waitForTimeout(1_500);
  await page.waitForLoadState("networkidle");
  page.off("request", anotar);
  return cuenta;
}

for (const [nombreVista, viewport] of [
  ["escritorio", { width: 1440, height: 900 }],
  ["teléfono", { width: 390, height: 844 }],
] as const) {
  test.describe(nombreVista, () => {
    test.use({ viewport });

    test(`abrir la ficha lee cada cosa una sola vez (${nombreVista})`, async ({ page }) => {
      const s = await sembrarCensoIngreso();
      const nombre = `Paciente Prueba Lecturas ${s.sufijo}`;
      await pacienteEn(s, { nombre, cama: "201", pendientes: ["curacion"] });
      await entrarComoResidente(page, s);
      await page.goto("/censo");
      await page.waitForLoadState("networkidle");

      const alAbrir = await contarAcciones(page, async () => {
        if (nombreVista === "escritorio")
          await page
            .locator("tr[data-clave]", { hasText: nombre })
            .locator('td[data-columna="edad"]')
            .click();
        else await page.getByRole("button", { name: new RegExp(nombre) }).click();
        // La tarjeta abre con sus bloques: laboratorios y estudios se leen al abrir.
        const f = tarjetaPaciente(page, nombre);
        await expect(f.getByRole("button", { name: "Abrir todo" })).toBeVisible();
        await expect(f.getByRole("button", { name: "Capturar laboratorios" })).toBeVisible();
      });
      const resumen = (m: Map<string, number>) => [...m.values()].join(", ");
      console.log(`[${nombreVista}] llamadas por acción · al abrir: ${resumen(alAbrir)}`);
      expect(alAbrir.get(RUTA_FICHA), "la ficha se lee en una sola petición").toBe(1);
      // Las fotos de los pendientes las usan las placas y el bloque «Estudios»: una sola lectura.
      for (const [id, n] of alAbrir) expect(n, `acción ${id.slice(0, 8)}`).toBe(1);
      // Una sola ficha montada en el DOM.
      await expect(page.getByRole("button", { name: "Capturar laboratorios" })).toHaveCount(1);
    });
  });
}

test.describe("sin red", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("historial, laboratorios y fotos fallan solos con «Reintentar»; el resto se ve", async ({
    page,
  }) => {
    const s = await sembrarCensoIngreso();
    const nombre = `Paciente Prueba Sin Red ${s.sufijo}`;
    await pacienteEn(s, { nombre, cama: "202", pendientes: ["curacion"] });
    await entrarComoResidente(page, s);
    await page.goto("/censo");
    await page.waitForLoadState("networkidle");

    // Toda acción del servidor y la lectura de la ficha fallan como sin red.
    await page.route("**/*", (r) =>
      esAccion(r.request()) || esLecturaAparte(r.request()) || esFicha(r.request())
        ? r.abort()
        : r.continue(),
    );
    await page.getByRole("button", { name: new RegExp(nombre) }).click();
    const errores = page.locator("[data-error-lectura]:visible");
    await expect(errores.filter({ hasText: "lo ya hecho de sus pendientes" })).toBeVisible();
    // El resto de la ficha sigue: pendientes abiertos y acciones.
    await expect(page.getByRole("button", { name: /Resolver: Curación/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Abrir todo" })).toBeVisible();

    await expect(errores.filter({ hasText: "los laboratorios" })).toBeVisible();
    await expect(errores.filter({ hasText: "las fotos de valoraciones" })).toBeVisible();
    await expect(errores.filter({ hasText: "lo que se repite" })).toBeVisible();

    // Vuelve la red: «Reintentar» lee solo esa parte.
    await page.unroute("**/*");
    await errores
      .filter({ hasText: "los laboratorios" })
      .getByRole("button", { name: "Reintentar" })
      .click();
    await expect(page.getByText("Sin laboratorios capturados.")).toBeVisible();
    await expect(errores.filter({ hasText: "los laboratorios" })).toHaveCount(0);
    await errores
      .filter({ hasText: "las fotos de valoraciones" })
      .getByRole("button", { name: "Reintentar" })
      .click();
    await expect(errores.filter({ hasText: "las fotos de valoraciones" })).toHaveCount(0);

    for (const parte of ["lo que se repite", "lo ya hecho de sus pendientes"])
      await errores.filter({ hasText: parte }).getByRole("button", { name: "Reintentar" }).click();
    await expect(errores).toHaveCount(0);
  });

  test("una parte caída no tumba las demás", async ({ page }) => {
    const s = await sembrarCensoIngreso();
    const nombre = `Paciente Prueba Parte Caída ${s.sufijo}`;
    await pacienteEn(s, { nombre, cama: "203", pendientes: ["curacion"] });
    await entrarComoResidente(page, s);
    await page.goto("/censo");
    // El servidor contesta todo menos los laboratorios.
    await page.route(`**${RUTA_FICHA}?*`, async (ruta) => {
      const r = await ruta.fetch();
      const lineas = (await r.text())
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l) as { parte: string; estancia: string });
      expect(lineas).toHaveLength(6);
      await ruta.fulfill({
        response: r,
        body: lineas
          .map((l) =>
            l.parte === "laboratorios"
              ? { estancia: l.estancia, parte: l.parte, ok: false, error: "No se pudo leer." }
              : l,
          )
          .map((l) => `${JSON.stringify(l)}\n`)
          .join(""),
      });
    });
    const fila = page.getByRole("button", { name: new RegExp(nombre) });
    await esperarHidratacion(fila);
    await fila.click();
    const errores = page.locator("[data-error-lectura]:visible");
    await expect(errores).toHaveCount(1);
    await expect(errores).toContainText("los laboratorios");
    await expect(page.getByText("Sin estudios ni documentos")).toBeVisible();

    await page.unroute(`**${RUTA_FICHA}?*`);
    const otra = page.waitForRequest(esFicha);
    await errores.getByRole("button", { name: "Reintentar" }).click();
    expect(new URL((await otra).url()).searchParams.get("partes")).toBe("laboratorios");
    await expect(page.getByText("Sin laboratorios capturados.")).toBeVisible();
    await expect(errores).toHaveCount(0);
  });
});

test("no poder comprobar el acceso no es sesión cerrada ni ficha vacía", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Sin Comprobar ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "204" });
  await entrarComoResidente(page, s);
  await page.route(`**${RUTA_FICHA}?*`, (r) =>
    r.fulfill({
      status: 503,
      json: { ok: false, error: "No pudimos comprobar tu acceso. Vuelve a intentarlo." },
    }),
  );
  await page.goto(`/censo?paciente=${estanciaId}`);
  const errores = page.locator("[data-error-lectura]:visible");
  await expect(errores.first()).toContainText("No pudimos comprobar tu acceso");
  // En la ficha (la tabla del censo, detrás, dice «Sin laboratorios» con lo que sí leyó).
  const ficha = tarjetaPaciente(page, nombre);
  const vacio = ficha.getByText(/^Sin (estudios ni documentos|laboratorios)/);
  await expect(vacio).toHaveCount(0);
  await expect(page.getByText(/sesión terminó/)).toHaveCount(0);
  // Tampoco con el bloque plegado: su resumen dice que no se leyó.
  const bloque = await abrirBloque(ficha, "laboratorios");
  await bloque.locator("h3 button").click();
  await expect(bloque).toHaveAttribute("data-abierta", "no");
  const resumen = bloque.locator('[data-resumen-seccion="laboratorios"]');
  await expect(resumen).toHaveText("No se pudieron leer");
  await expect(vacio).toHaveCount(0);
  await page.unroute(`**${RUTA_FICHA}?*`);
  // Vuelve sola con la red.
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(errores).toHaveCount(0);
  await expect(ficha.getByText("Sin estudios ni documentos")).toBeVisible();
  await expect(resumen).toHaveText("Sin laboratorios");
});

type Vigia = { mezclas: string[]; cuadros: number };
const mezclas = (page: Page) => page.evaluate(() => (window as unknown as Vigia).mezclas);
const cuadros = (page: Page) => page.evaluate(() => (window as unknown as Vigia).cuadros);

/**
 * En cada cuadro, anota qué «Documento de <paciente>» hay en la tarjeta que no sea del paciente de su
 * título. Busca los nombres conocidos, no un patrón: el texto de al lado (la fecha) va pegado al título.
 */
const vigilarMezclas = (page: Page, nombres: string[]) =>
  page.evaluate((todos) => {
    const w = window as unknown as Vigia;
    w.mezclas = [];
    w.cuadros = 0;
    const mirar = () => {
      const t = document.querySelector("dialog[data-tarjeta-paciente]");
      const de = t?.querySelector("h2")?.textContent ?? "";
      const texto = t?.textContent ?? "";
      if (t && t.getAttribute("aria-label") !== de) w.mezclas.push(`título ${de}`);
      for (const n of todos)
        if (n !== de && texto.includes(`Documento de ${n}`)) w.mezclas.push(`${n} en ${de}`);
      w.cuadros += 1;
      requestAnimationFrame(mirar);
    };
    mirar();
  }, nombres);

test.describe("al pasar de un paciente a otro", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("cambiar rápido nunca mezcla datos, y leer no cuenta como uso", async ({ page }) => {
    const s = await sembrarCensoIngreso();
    const nombres = ["Uno", "Dos", "Tres"].map((n) => `Paciente Prueba ${n} ${s.sufijo}`);
    const ids: string[] = [];
    for (const [i, nombre] of nombres.entries())
      ids.push(
        (await pacienteEn(s, { nombre, cama: `21${i}`, pendientes: ["curacion"] })).estanciaId,
      );
    await entrarComoResidente(page, s);
    await page.goto("/censo");

    // El servidor contesta tarde, y cada documento lleva el nombre de su paciente.
    await page.route(`**${RUTA_FICHA}?*`, async (ruta) => {
      const id = new URL(ruta.request().url()).searchParams.get("estancia")!;
      const documento = {
        id: crypto.randomUUID(),
        archivo_id: crypto.randomUUID(),
        tipo: "documento",
        mime: "application/pdf",
        titulo: `Documento de ${nombres[ids.indexOf(id)]}`,
        bytes: 1000,
        creado_en: new Date().toISOString(),
        subido_en: new Date().toISOString(),
      };
      const linea = { estancia: id, parte: "adjuntos", ok: true, valor: [documento] };
      await new Promise((r) => setTimeout(r, 400));
      await ruta.fulfill({ body: `${JSON.stringify(linea)}\n` }).catch(() => undefined);
    });
    const actividad = () =>
      psql(`select max(a.actividad_en) from privado.actividad_sesiones a
              join public.sesiones_dispositivo d on d.id = a.sesion_id
             where d.servicio_id = '${s.servicioId}'`);

    const fila = page.getByRole("button", { name: new RegExp(nombres[0]) });
    await esperarHidratacion(fila);
    await fila.click();
    const siguiente = page.locator("[data-tarjeta-siguiente]:visible");
    await esperarHidratacion(siguiente);
    const documentos = page.getByText(/^Documento de Paciente Prueba/);
    // Lo que se vea en cada cuadro tiene que ser del paciente de la tarjeta (su título y su nombre).
    await vigilarMezclas(page, nombres);
    await expect.poll(() => cuadros(page)).toBeGreaterThan(2);
    await siguiente.click();
    await siguiente.click();
    await expect(tarjetaPaciente(page, nombres[2])).toBeVisible();
    await expect(documentos).toHaveText(`Documento de ${nombres[2]}`);
    await expect(documentos).toHaveCount(1);
    expect(await mezclas(page)).toEqual([]);

    // El vigía sí acusa: el documento de otro, un solo cuadro, bajo el nombre de este.
    await page.evaluate(async (otro) => {
      const t = document.querySelector("dialog[data-tarjeta-paciente]")!;
      const x = Object.assign(document.createElement("p"), { textContent: `Documento de ${otro}` });
      t.append(x);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      x.remove();
    }, nombres[0]);
    expect(new Set(await mezclas(page))).toEqual(new Set([`${nombres[0]} en ${nombres[2]}`]));

    await page.unroute(`**${RUTA_FICHA}?*`);
    const antes = actividad();
    const r = await page.evaluate(
      async (u) => (await fetch(u)).status,
      `${RUTA_FICHA}?estancia=${ids[0]}`,
    );
    expect(r).toBe(200);
    expect(actividad()).toBe(antes);
  });
});
