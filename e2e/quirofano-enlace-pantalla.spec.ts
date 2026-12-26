import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";

/**
 * La página pública de la programación (1486; maqueta aprobada por Ángel el 26-dic), con los mismos datos
 * ficticios de la maqueta y sin base: cómo se ve en teléfono, tableta y computadora, los días, los filtros, los
 * cambios, la versión que sale mientras se mira, nada liberado y las hojas que se imprimen. Lo que manda la base y
 * quién puede compartirla: quirofano-enlace-dia.spec.ts.
 *
 * CAPTURAS_ENLACE=<carpeta> guarda las pantallas y los PDF.
 */
const CAPTURAS = process.env.CAPTURAS_ENLACE ?? "";
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });

type Marca = { tipo: "cambio" | "nueva" | "quitada"; antes?: string } | null;
const HORARIO = {
  matutino: "07:30–14:00",
  vespertino: "14:00–20:30",
  nocturno: "20:30–07:00",
} as const;
const f = (
  sala: string,
  turno: keyof typeof HORARIO,
  inicio: string,
  fin: string,
  servicio: string,
  procedencia: string | null,
  paciente: string,
  procedimiento: string,
  cirujano: string | null,
  anestesiologo: string | null,
  marca: Marca = null,
) => ({
  sala,
  turno,
  horario: HORARIO[turno],
  inicio,
  fin,
  servicio,
  procedencia,
  paciente,
  procedimiento,
  cirujano,
  anestesiologo,
  marca,
});
const M = "matutino";
const V = "vespertino";
const N = "nocturno";
const EXT = "Externo";
const PF = "Dra. Paula Ficticia Mora";
const RE = "Dr. Raúl Ejemplo Tun";
const MM = "Dra. Marcela Muestra Cob";
const LUIS = "Dr. Luis Muestra Arce";
const ANA = "Dra. Ana Prueba Rosas";
const IVAN = "Dr. Iván Prueba Solís";
const NORA = "Dra. Nora Modelo Gil";
const ELSA = "Dra. Elsa Modelo Vera";
const HUGO = "Dr. Hugo Ficticio León";
const IRMA = "Dra. Irma Prueba Salas";
const SAUL = "Dr. Saúl Muestra Vela";
const JOEL = "Dr. Joel Ficticio Ruz";
const AMB = "Quirófano de Cirugía Ambulatoria y Endoscopia";
const LARGO = "Guadalupe Concepción Prueba de la Fuente y Montes de Oca";
const PXL =
  "Reducción cerrada, probable abierta, y fijación interna con clavo cefalomedular largo de fémur derecho, bloqueo distal doble, cerclaje subtrocantérico según hallazgos y toma de biopsia ósea transoperatoria";

const VIERNES = [
  f(
    "Sala 1",
    M,
    "08:00",
    "09:59",
    "URO",
    "Cama 218",
    "Silvia Modelo Ávila",
    "Nefrolitotomía",
    LUIS,
    PF,
  ),
  f("Sala 2", M, "10:00", "12:59", "TyO", "Cama 305", LARGO, PXL, IVAN, MM),
  f(
    "Sala 4",
    N,
    "21:00",
    "22:29",
    "TyO",
    null,
    "Damián Muestra Koh",
    "Aseo quirúrgico",
    null,
    null,
  ),
];
const SABADO = [
  f(
    "Sala 1",
    M,
    "08:00",
    "09:59",
    "CG",
    "Cama 122",
    "Alma Prueba Tejeda",
    "Colecistectomía",
    HUGO,
    PF,
  ),
  f(
    "Sala 2",
    V,
    "14:00",
    "15:29",
    "TyO",
    "Cama 314",
    "Leticia Muestra Pool",
    "Retiro de material",
    NORA,
    null,
  ),
];
const lunes = (v2: boolean) => {
  const si = (m: Marca) => (v2 ? m : null);
  const CAMBIO: Marca = { tipo: "cambio", antes: "09:30" };
  const NUEVA: Marca = { tipo: "nueva" };
  const [a, b] = v2 ? ["11:00", "12:59"] : ["09:30", "11:29"];
  const deSala: Marca = { tipo: "cambio", antes: "Sala 3, matutino, 08:00–09:59" };
  const ojo = "Facoemulsificación con lente intraocular, ojo derecho";
  return [
    f(
      "Sala 1",
      M,
      "07:30",
      "08:59",
      "URO",
      "Cama 221",
      "Octavio Prueba Can",
      "Resección transuretral de próstata",
      LUIS,
      PF,
    ),
    f(
      "Sala 1",
      M,
      a,
      b,
      "URO",
      EXT,
      "Lidia Modelo Farfán",
      "Nefrectomía simple izquierda",
      LUIS,
      PF,
      si(CAMBIO),
    ),
    f(
      "Sala 1",
      V,
      "14:00",
      "15:59",
      "CG",
      "Cama 101",
      "Humberto Ficticio Mex",
      "Plastia umbilical con malla",
      ANA,
      RE,
    ),
    f("Sala 2", M, "07:30", "10:29", "TyO", "Cama 306", LARGO, PXL, IVAN, MM),
    f(
      "Sala 2",
      M,
      "11:00",
      "12:59",
      "TyO",
      "Cama 311",
      "Ramiro Muestra Chan",
      "Artroplastia parcial de cadera derecha",
      IVAN,
      MM,
      si({ tipo: "quitada" }),
    ),
    f(
      "Sala 2",
      V,
      "14:30",
      "16:29",
      "TyO",
      "Cama 320",
      "Estela Ejemplo Batún",
      "Artroscopia de rodilla derecha",
      NORA,
      null,
    ),
    f(
      "Sala 3",
      M,
      "10:30",
      "11:59",
      "GIN",
      EXT,
      "Yolanda Prueba May",
      "Salpingectomía bilateral laparoscópica",
      ELSA,
      RE,
    ),
    f(
      "Sala 3",
      V,
      "15:00",
      "17:29",
      "CG",
      "Cama 118",
      "Sebastián Ficticio Arana",
      "Funduplicatura laparoscópica",
      HUGO,
      PF,
    ),
    f(
      "Sala 3",
      V,
      "18:00",
      "19:29",
      "CG",
      "Cama AISLADO3",
      "Irene Ejemplo Góngora",
      "Apendicectomía de intervalo",
      HUGO,
      null,
      NUEVA,
    ),
    f(
      "Sala 4",
      M,
      "08:00",
      "09:59",
      "GIN",
      "Cama S 6",
      "Patricia Modelo Ceh",
      "Miomectomía abdominal",
      ELSA,
      RE,
      si(deSala),
    ),
    f(
      "Sala 4",
      M,
      "10:30",
      "12:59",
      "NCX",
      "Cama 1204-B",
      "Valentín Muestra Ojeda",
      "Laminectomía lumbar descompresiva",
      "Dr. Óscar Modelo Pinto",
      MM,
    ),
    f("Sala 5", M, "07:30", "08:59", "OFT", EXT, "Rosa Ficticia Medina", ojo, IRMA, null),
    f(
      "Sala 5",
      M,
      "11:00",
      "12:29",
      "ORL",
      EXT,
      "Abril Ejemplo Cetina",
      "Amigdalectomía",
      SAUL,
      PF,
    ),
    f(
      "Sala 5",
      V,
      "14:30",
      "16:29",
      "ORL",
      EXT,
      "Emilio Prueba Naal",
      "Septoplastia funcional",
      SAUL,
      PF,
    ),
    f(
      "Sala 6",
      M,
      "08:30",
      "12:29",
      "CV",
      "Cama UCI 3",
      "Fernando Ficticio Baeza",
      "Derivación femoropoplítea derecha con injerto",
      "Dra. Celia Ejemplo Mora",
      RE,
    ),
    f(
      "Sala 6",
      N,
      "20:30",
      "22:29",
      "TyO",
      null,
      "Nicolás Modelo Ek",
      "Fijación interna de radio distal izquierdo",
      null,
      null,
    ),
    f(
      AMB,
      M,
      "08:00",
      "09:29",
      "CPR",
      EXT,
      "Marisol Prueba Aké",
      "Colonoscopia con polipectomía",
      JOEL,
      MM,
    ),
    f(AMB, M, "10:00", "11:29", "CPR", EXT, "Gabriel Muestra Tuz", "Hemorroidectomía", JOEL, MM),
  ].filter((x) => v2 || x.marca !== NUEVA);
};
/** Una sala que no cabe en una hoja. */
const CATARATAS = Array.from({ length: 24 }, (_, i) => {
  const hora = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const a = 450 + i * 30;
  const px = `Facoemulsificación con lente intraocular, ojo ${i % 2 ? "izquierdo" : "derecho"}`;
  return f(
    "Sala 5",
    a < 840 ? M : V,
    hora(a),
    hora(a + 29),
    "OFT",
    EXT,
    `Paciente Ficticio ${i + 1}`,
    px,
    IRMA,
    PF,
  );
});

const dia = (fecha: string, filas: object[], version = 1, extra: object = {}) => ({
  fecha,
  festivo: null,
  version,
  liberadaEn: version > 1 ? "2027-01-15T23:40:00Z" : "2027-01-14T20:04:00Z",
  porLiberar: false,
  filas,
  ...extra,
});
const VIE = dia("2027-01-15", VIERNES);
const SAB = dia("2027-01-16", SABADO);
const DOM = dia("2027-01-17", []);
const CUATRO = [VIE, SAB, DOM, dia("2027-01-18", lunes(false))];
const CON_CAMBIOS = [VIE, SAB, DOM, dia("2027-01-18", lunes(true), 2)];
const programacion = (dias: { fecha: string; version: number }[], extra: object = {}) => ({
  estado: "publicada",
  hospital: "Hospital General Monte Alborada",
  logo: true,
  zona: "America/Mexico_City",
  hoy: "2027-01-15",
  fijo: true,
  huella: dias.map((d) => `${d.fecha}v${d.version}`).join(),
  faltanMs: 5 * 3_600_000,
  dias,
  ...extra,
});

/** Un logo inventado. */
const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 64 64">' +
  '<circle cx="32" cy="32" r="30" fill="#fff" stroke="#12525e" stroke-width="3"/>' +
  '<path d="M21 34a11 11 0 0 1 22 0z" fill="#e0912f"/>' +
  '<path d="M5.5 41C13 33 19 31 26 37s13 5 32.500 1.500A27.500 27.500 0 0 1 5.500 41z" fill="#12525e"/>' +
  '<path d="M29.500 43h5v4h4v5h-4v4h-5v-4h-4v-5h4z" fill="#fff"/></svg>';

const RUTA = `/dia/${"M".repeat(43)}`;
/** Abre la página con esos datos; lo que devuelve pone otros, como si la base ya los tuviera. */
async function abrir(page: Page, dias: { fecha: string; version: number }[], extra: object = {}) {
  let ahora = programacion(dias, extra);
  await page.route("**/api/quirofano/dia/**", (r) =>
    r.request().url().endsWith("/logo")
      ? r.fulfill({ contentType: "image/svg+xml", body: LOGO })
      : r.fulfill({ json: { programacion: ahora } }),
  );
  await page.route("**/api/quirofano/dia", (r) =>
    r.fulfill({
      json:
        r.request().postDataJSON().que === "huella"
          ? { huella: ahora.huella }
          : { programacion: ahora },
    }),
  );
  await page.addInitScript(() => {
    const w = window as unknown as { impresas: number };
    w.impresas = 0;
    window.print = () => void w.impresas++;
  });
  await page.goto(RUTA);
  await page.waitForFunction(() => window.adelantoDelDia?.listo);
  return (otros: { fecha: string; version: number }[]) => {
    ahora = programacion(otros, extra);
  };
}

async function revisar(page: Page, nombre: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(300);
    if (CAPTURAS)
      await page.screenshot({ path: `${CAPTURAS}/${nombre}-${colorScheme}.png`, fullPage: true });
    expect(await colisiones(page), `${nombre} · ${colorScheme}`).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `${nombre}: sin desplazamiento lateral`,
    ).toBe(true);
  }
  await page.emulateMedia({ colorScheme: "light" });
}
/** En cuántos renglones quedó un texto. */
const renglones = (l: Locator) =>
  l.evaluate((e) => {
    const r = document.createRange();
    r.selectNodeContents(e);
    return new Set([...r.getClientRects()].map((c) => Math.round(c.top))).size;
  });
const elegirDia = (page: Page, fecha: string) => page.locator(`[data-fecha='${fecha}']`).click();

for (const [ancho, alto] of [
  [390, 844],
  [768, 1024],
  [1280, 900],
] as const)
  test(`a ${ancho}: los días, los cambios y los filtros`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: alto });
    await abrir(page, CON_CAMBIOS);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Programación quirúrgica del viernes 15 al lunes 18 de enero",
    );
    await expect(page.locator(".dp-hos")).toHaveText("Hospital General Monte Alborada");
    await expect(page.getByAltText("Logo del hospital")).toBeVisible();
    expect(await page.locator(".dp-cab").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(
      "rgb(31, 78, 61)",
    );
    // Abre en hoy, sin «Ver solo los cambios»: ese día no cambió.
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("Viernes 15 de enero");
    await expect(page.locator("[data-solo-cambios]")).toHaveCount(0);
    await revisar(page, `${ancho}-1-hoy`);

    await elegirDia(page, "2027-01-17");
    await expect(page.locator(".dp-nada")).toContainText(
      "El domingo 17 de enero ya está liberado y no tiene cirugías.",
    );
    await elegirDia(page, "2027-01-18");
    await expect(page.locator(".dp-dia p")).toHaveText(
      "17 cirugías · Versión 2 · liberada vie 15 ene, 17:40",
    );
    await expect(page.locator("[data-cambios-version]")).toContainText(
      "4 cambios contra la versión 1",
    );
    await revisar(page, `${ancho}-2-cambios`);

    const tabla = page.locator(".dp-tb");
    const tarjetas = page.locator(".dp-tj");
    const visible = ancho < 768 ? tarjetas : tabla;
    if (ancho < 768) {
      await expect(tabla).toBeHidden();
      await expect(tarjetas.locator("h3")).toHaveCount(7);
      const datos = (quien: string) =>
        tarjetas.locator(`[data-lugar*='${quien}'] .dp-2`).first().innerText();
      expect(await datos("Octavio")).toContain("URO · Cama 221 · Dr. Luis");
      expect(await datos("Lidia")).toContain("URO · EXT");
      expect(await datos("Nicolás")).toContain("TyO · Cama –");
      // Ir a la sala, sin ensuciar la dirección que la gente guarda.
      await tarjetas.getByRole("link", { name: "Sala 6" }).click();
      await expect(tarjetas.getByRole("heading", { name: "Sala 6" })).toBeInViewport();
      expect(new URL(page.url()).hash).toBe("");
    } else {
      await expect(tarjetas).toBeHidden();
      const columnas = page.locator(".dp-tb thead th").filter({ visible: true });
      expect(await columnas.evaluateAll((l) => l.map((e) => (e as HTMLElement).innerText))).toEqual(
        ancho < 1200
          ? ["Sala y turno", "Hora", "Paciente", "Cama", "Cirugía", "Cirujano y anestesiólogo"]
          : [
              "Sala y turno",
              "Hora",
              "Paciente",
              "Cama",
              "Cirugía",
              "Serv.",
              "Cirujano",
              "Anestesiólogo",
            ],
      );
      for (const c of await columnas.all()) await expect(c).toHaveAttribute("scope", "col");
      // De la cama, solo el número; lo que se escucha lo dice completo.
      const cama = (quien: string) => tabla.locator(`[data-lugar*='${quien}'] .dp-cama`);
      await expect(cama("Octavio")).toHaveText("221");
      // Las claves de verdad («1204-B», «UCI 3», «S 6», «AISLADO3»): enteras y en un renglón.
      for (const quien of ["Octavio", "Valentín", "Fernando", "Patricia", "Irene"])
        expect(await renglones(cama(quien).locator("span")), quien).toBe(1);
      await expect(cama("Lidia")).toHaveText("EXTexterno");
      await expect(cama("Nicolás")).toHaveText("–sin cama asignada");
      // El nombre de la sala se ve una vez, pero cada bloque se anuncia con su sala y su turno.
      const bloques = page.locator(".dp-sala");
      await expect(bloques.nth(0)).toHaveAttribute("scope", "rowgroup");
      await expect(bloques.nth(0)).toHaveAttribute("rowspan", "3");
      await expect(bloques.nth(0)).toContainText(/Sala 1.*Matutino.*07:30–14:00/);
      await expect(bloques.nth(1)).toContainText(/Sala 1.*Vespertino.*14:00–20:30/);
      const nombres = await bloques
        .locator("b")
        .evaluateAll((l) =>
          l.filter((e) => e.getBoundingClientRect().height > 4).map((e) => e.textContent),
        );
      expect(nombres).toEqual(["Sala 1", "Sala 2", "Sala 3", "Sala 4", "Sala 5", "Sala 6", AMB]);
      // El encabezado de la tabla se queda arriba al bajar.
      await page.evaluate(() => window.scrollTo(0, 700));
      expect((await columnas.first().boundingBox())!.y).toBe(0);
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    await expect(visible.locator("[data-quitada] del").first()).toBeAttached();
    for (const palabra of ["CAMBIÓ", "NUEVA", "YA NO VA"])
      await expect(visible.getByText(palabra, { exact: true }).first()).toBeVisible();

    await page.locator("[data-solo-cambios]").click();
    await expect(visible.locator("[data-lugar]")).toHaveCount(4);
    await expect(page.locator("[data-solo-cambios]")).toHaveText("Ver todas");
    await revisar(page, `${ancho}-3-solo-cambios`);
    await page.locator("[data-solo-cambios]").click();
    await page.getByLabel("Servicio").selectOption("CG");
    await expect(visible.locator("[data-lugar]")).toHaveCount(3);
    if (ancho >= 768) {
      await page.getByLabel("Sala", { exact: true }).selectOption("Sala 3");
      await expect(visible.locator("[data-lugar]")).toHaveCount(2);
      // Un solo turno: su nombre sale con él.
      await expect(page.locator(".dp-sala")).toHaveCount(1);
    }
  });

for (const ancho of [390, 1280])
  test(`a ${ancho}, sale otra versión mientras se mira: lo dice y no mueve lo que se lee`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: 700 });
    await page.clock.install();
    const cambiar = await abrir(page, CUATRO);
    await elegirDia(page, "2027-01-18");
    const leyendo = page.locator("[data-lugar*='Valentín']").filter({ visible: true });
    await leyendo.evaluate((e) =>
      window.scrollTo(0, window.scrollY + e.getBoundingClientRect().top - 90),
    );
    const antes = (await leyendo.boundingBox())!.y;
    cambiar(CON_CAMBIOS);
    await page.clock.runFor(21_000);
    const aviso = page.locator("[data-version-nueva]");
    await expect(aviso).toContainText("Acaba de salir la versión 2 del lunes 18");
    await expect(aviso).toContainText("Ya es la que estás viendo.");
    await expect(aviso).toBeInViewport();
    expect(Math.abs((await leyendo.boundingBox())!.y - antes)).toBeLessThan(2);
    if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/${ancho}-4-version-nueva.png` });
    await aviso.getByRole("button", { name: "Entendido" }).click();
    await expect(aviso).toHaveCount(0);
    expect(Math.abs((await leyendo.boundingBox())!.y - antes)).toBeLessThan(2);
  });

test("un solo día, nada liberado, sin logo y un enlace de antes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrir(page, [dia("2027-01-15", VIERNES, 1, { porLiberar: true })], { logo: false });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Programación quirúrgica del viernes 15 de enero",
  );
  await expect(page.locator(".dp-dias")).toHaveCount(0);
  await expect(page.getByAltText("Logo del hospital")).toHaveCount(0);
  await expect(page.locator("[data-por-liberar]")).toBeVisible();
  await revisar(page, "390-5-un-dia-sin-logo");
  await page.setViewportSize({ width: 1280, height: 800 });
  await revisar(page, "1280-5-un-dia-sin-logo");
  await page.unrouteAll({ behavior: "ignoreErrors" });

  await abrir(page, []);
  await expect(page.locator(".dp-nada")).toContainText("Todavía no hay programación liberada");
  await expect(page.locator(".dp-nada")).toContainText(
    "Guarda esta dirección: siempre es la misma",
  );
  await expect(page.getByText("Imprimir")).toHaveCount(0);
  await revisar(page, "1280-6-nada");
  await page.setViewportSize({ width: 390, height: 844 });
  await revisar(page, "390-6-nada");
  await page.unrouteAll({ behavior: "ignoreErrors" });

  await abrir(page, [VIE], { fijo: false });
  await expect(page.locator(".dp-fin")).toContainText("Pide el nuevo a quien te lo compartió");
});

/** Cada hoja como quedó repartida, y si todo cabe en ella. */
const hojas = (page: Page) =>
  page.locator(".dp-hojas .dp-h").evaluateAll((l) =>
    l.map((h) => {
      const cuerpo = h.querySelector(".dp-h-cu")!;
      return {
        dia: (h as HTMLElement).dataset.hoja,
        pie: h.querySelector(".dp-h-pie b")!.textContent,
        nombres: [...h.querySelectorAll("[data-nombre]")].map((e) => e.textContent),
        cirugias: h.querySelectorAll(".dp-h-f").length,
        cabe:
          cuerpo.lastElementChild!.getBoundingClientRect().bottom <=
          cuerpo.getBoundingClientRect().bottom + 1,
      };
    }),
  );
const impresas = (page: Page) =>
  page.evaluate(() => (window as unknown as { impresas: number }).impresas);
async function pdf(page: Page, nombre: string) {
  // Sin «imprimir fondos»: el verde y las franjas tienen que salir igual.
  const b = await page.pdf({ preferCSSPageSize: true, printBackground: false });
  if (CAPTURAS) writeFileSync(`${CAPTURAS}/${nombre}.pdf`, b);
  const t = b.toString("latin1");
  expect(t, "carta horizontal").toMatch(/\/MediaBox\s*\[\s*0 0 79[12](\.\d+)? 61[12](\.\d+)?\s*\]/);
  return (t.match(/\/Type\s*\/Page\b/g) ?? []).length;
}

for (const [aparato, ancho] of [
  ["computadora", 1280],
  ["telefono", 390],
] as const)
  test(`imprimir desde ${aparato}: hojas armadas y siempre claras`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 844 });
    // Aunque el aparato esté en oscuro.
    await page.emulateMedia({ colorScheme: "dark" });
    await abrir(page, CON_CAMBIOS);
    await elegirDia(page, "2027-01-18");
    // Los filtros de la pantalla no recortan lo impreso.
    await page.locator("[data-solo-cambios]").click();
    await page.getByText("Imprimir", { exact: true }).click();
    if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/${ancho}-7-menu-imprimir.png` });
    await page.locator("[data-imprimir='dia']").click();
    await expect.poll(() => impresas(page)).toBe(1);
    const uno = await hojas(page);
    expect(uno.map((h) => h.pie)).toEqual(uno.map((_, i) => `Hoja ${i + 1} de ${uno.length}`));
    expect(
      uno.every((h) => h.dia === "2027-01-18" && h.cabe),
      JSON.stringify(uno),
    ).toBe(true);
    expect(uno.reduce((n, h) => n + h.cirugias, 0)).toBe(18);
    // Cada sala, su nombre una sola vez: todas caben completas.
    expect(uno.flatMap((h) => h.nombres)).toEqual([
      ...["Sala 1", "Sala 2", "Sala 3", "Sala 4", "Sala 5", "Sala 6"],
      AMB,
    ]);
    const camas = page.locator(".dp-hojas .dp-h-f > div > span:nth-of-type(2)");
    for (const clave of ["221", "1204-B", "UCI 3", "S 6", "AISLADO3"])
      expect(await renglones(camas.getByText(clave, { exact: true })), clave).toBe(1);
    const primera = page.locator(".dp-h").first();
    await expect(primera.locator(".dp-h-col")).toHaveText(
      "Sala y turnoHoraPacienteCamaCirugíaServ.CirujanoAnestesiólogo",
    );
    expect(
      await primera.evaluate((h) => {
        const de = (s: string) => getComputedStyle(h.querySelector(s)!).backgroundColor;
        const { backgroundColor, color } = getComputedStyle(h);
        return [backgroundColor, color, de(".dp-h-col"), de(".dp-h-sala")];
      }),
    ).toEqual(["rgb(255, 255, 255)", "rgb(0, 0, 0)", "rgb(31, 78, 61)", "rgb(228, 234, 232)"]);
    expect(await pdf(page, `impresa-${aparato}-cambios`)).toBe(uno.length);
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await expect(page.locator(".dp-hojas")).toHaveCount(0);
    await page.unrouteAll({ behavior: "ignoreErrors" });

    // Todos los días, cada uno en hoja nueva; la sala que no cabe sigue en la otra y repite su nombre.
    const resto = lunes(false).filter((x) => x.sala !== "Sala 5");
    const conLarga = [VIE, SAB, DOM, dia("2027-01-18", [...resto, ...CATARATAS])];
    await abrir(page, conLarga);
    await page.getByText("Imprimir", { exact: true }).click();
    await page.locator("[data-imprimir='todo']").click();
    await expect.poll(() => impresas(page)).toBe(1);
    const todas = await hojas(page);
    expect([...new Set(todas.map((h) => h.dia))]).toEqual(conLarga.map((d) => d.fecha));
    expect(
      todas.every((h) => h.cabe),
      JSON.stringify(todas),
    ).toBe(true);
    expect(todas.flatMap((h) => h.nombres)).toContain("Sala 5, continúa");
    expect(todas.reduce((n, h) => n + h.cirugias, 0)).toBe(
      conLarga.reduce((n, d) => n + d.filas.length, 0),
    );
    await expect(page.locator(".dp-h-nada")).toHaveText("Sin cirugías programadas");
    expect(await pdf(page, `impresa-${aparato}-todo`)).toBe(todas.length);
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

    // Con el teclado o el menú del navegador: también las hojas, con todos los días.
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    await expect(page.locator(".dp-hojas .dp-h")).toHaveCount(todas.length);
  });

test("mientras se imprime no se vacía; al terminar, si ya no está a la vista, sí", async ({
  page,
}) => {
  await abrir(page, CUATRO);
  await page.getByText("Imprimir", { exact: true }).click();
  await page.locator("[data-imprimir='dia']").click();
  await expect.poll(() => impresas(page)).toBe(1);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.locator(".dp-hojas")).toContainText("Silvia Modelo");
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(page.locator("main")).not.toContainText("Silvia Modelo");
});
