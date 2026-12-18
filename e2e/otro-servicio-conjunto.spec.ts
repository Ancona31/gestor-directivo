import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import {
  materialSiLoPide,
  entrarComoResidente,
  estanciaDe,
  irAlCensoTrasIngresar,
  nssFicticio,
  sembrarCensoIngreso,
  type ServicioCenso,
  estudioDeImagen,
} from "./apoyo/censo";
import { camasDelCatalogo, estancia, pacienteEn, pendientesAbiertos } from "./apoyo/salidas";

/**
 * Otro servicio: ¿manejo conjunto o pasa a su cargo? (Ángel, 4 dic; 0555–0559) contra el Supabase
 * local, con datos ficticios. No depende de la hora: nada aquí mira el corte ni la entrega.
 *   · La marca «Manejo conjunto · X» en la ficha (no es un pendiente; no impide «Dar de alta»).
 *   · «Ya no hay manejo conjunto» (1 toque) con «Deshacer».
 *   · «Ortopedia termina: pasa a cargo de X»: egreso por cambio de servicio con el servicio ya
 *     elegido; «Se queda en su cama» (4 toques desde la fila).
 *   · «Otro servicio» → «Pasa a su cargo» lleva al mismo egreso.
 *   · Ingreso «De otro servicio»: «Pasa a cargo de Ortopedia» y «Se queda en su cama».
 *   · Quien pasó a otro servicio y vuelve: reingreso con su servicio y su cama precargados.
 * Con CAPTURAS_T6=1 deja las capturas de docs/capturas/t6-otro-servicio-conjunto-e-ingreso/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);

const DIR = resolve("docs/capturas/t6-otro-servicio-conjunto-e-ingreso");
const CAPTURAS = Boolean(process.env.CAPTURAS_T6);

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const resultado = (page: Page) => page.locator("[data-prueba=resultado-salida]:visible");
const masDeLaFicha = (page: Page) => page.getByRole("button", { name: /^Más/ }).first();
/** Lo demás del ingreso (crónicas, alergias…) se deja para el resumen: «Ir al resumen». */
async function alResumen(page: Page, anterior: string) {
  await expect(pregunta(page)).not.toHaveText(anterior);
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await materialSiLoPide(page);
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
}

class Medidor {
  toques = 0;
  constructor(private readonly page: Page) {}
  async fila(estanciaId: string, nombre: string) {
    await this.page.goto(`/censo?paciente=${estanciaId}`);
    await this.page.waitForLoadState("load");
    await expect(ficha(this.page, nombre)).toBeVisible({ timeout: 20_000 });
    this.toques++;
  }
  async toca(l: Locator) {
    await expect(l).toBeEnabled();
    await l.click();
    this.toques++;
  }
}

const ficha = (page: Page, nombre: string) =>
  page
    .getByRole("complementary", { name: nombre })
    .or(page.getByRole("region", { name: nombre, exact: true }));

async function telefonoO(browser: Browser, ancho: 390 | 1280) {
  const ctx = await browser.newContext({
    viewport: ancho === 390 ? { width: 390, height: 844 } : { width: 1280, height: 900 },
    isMobile: ancho === 390,
    hasTouch: ancho === 390,
    deviceScaleFactor: ancho === 390 ? 2 : 1,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return { page: await ctx.newPage(), cerrar: () => ctx.close() };
}

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(DIR, { recursive: true });
  await page.waitForTimeout(650);
  await page.screenshot({ path: `${DIR}/${nombre}.png` });
}

async function rpc(s: ServicioCenso, nombre: string, args: Record<string, unknown>) {
  const c = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
  const { data, error } = await c.schema("app").rpc(nombre as never, args as never);
  if (error) throw new Error(`${nombre}: ${error.message}`);
  return data as unknown;
}

function uuid(v: string) {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error("id inválido");
  return v;
}

/** La marca más reciente de la estancia: servicio y cómo terminó (null: vigente). */
function marca(estanciaId: string) {
  const [servicio, conclusion] = psql(
    `select servicio_conjunto || '|' || coalesce(conclusion, '') from public.manejos_conjuntos
      where estancia_id = '${uuid(estanciaId)}' order by iniciado_en desc, creado_en desc limit 1`,
  ).split("|");
  return { servicio, conclusion: conclusion || null };
}

function camaDestino(estanciaId: string) {
  return psql(
    `select coalesce(egreso_cama_destino, '') from public.estancias where id = '${uuid(estanciaId)}'`,
  );
}

/** Paciente en su cama de Ortopedia con manejo conjunto («Pasa a otro servicio», conserva). */
async function enManejoConjunto(s: ServicioCenso, nombre: string, cama: string) {
  const { estanciaId, nss } = await pacienteEn(s, { nombre, cama });
  await rpc(s, "fn_pasa_a_otro_servicio", {
    p_estancia: estanciaId,
    p_servicio: "Medicina Interna",
    p_motivo: "Neumonía",
    p_conserva: true,
  });
  return { estanciaId, nss };
}

for (const ancho of [390, 1280] as const) {
  test(`${ancho} · la marca en la ficha; «Ya no hay manejo conjunto» con Deshacer; no es un pendiente`, async ({
    browser,
  }) => {
    const { page, cerrar } = await telefonoO(browser, ancho);
    try {
      const s = await sembrarCensoIngreso();
      await camasDelCatalogo(s, ["101"]);
      const nombre = `Paciente Prueba Conjunto ${s.sufijo}`;
      const { estanciaId } = await enManejoConjunto(s, nombre, "101");
      expect((await pendientesAbiertos(estanciaId)).map((p) => p.tipo)).not.toContain(
        "a_cargo_otro_servicio",
      );
      await entrarComoResidente(page, s);
      const m = new Medidor(page);
      await m.fila(estanciaId, nombre);
      const tarjeta = page.locator("[data-tarjeta-conjunto]:visible");
      await expect(tarjeta).toContainText("Manejo conjunto · Medicina Interna");
      await expect(tarjeta).toContainText("Neumonía");
      await expect(tarjeta.getByRole("link")).toHaveText(
        "Ortopedia termina: pasa a cargo de Medicina Interna",
      );
      await captura(page, `01-ficha-manejo-conjunto-${ancho}`);
      if (ancho === 1280) {
        // En la tabla del censo, la marca bajo el nombre.
        await expect(
          page.locator(`[data-manejo-conjunto="Medicina Interna"]:visible`).first(),
        ).toBeVisible();
      }
      await m.toca(tarjeta.getByRole("button", { name: "Ya no hay manejo conjunto" }));
      const aviso = page.getByText("Ya no hay manejo conjunto", { exact: true }).last();
      await expect(aviso).toBeVisible();
      await expect.poll(() => marca(estanciaId).conclusion).toBe("sin_manejo_conjunto");
      expect(m.toques).toBeLessThanOrEqual(2);
      await captura(page, `02-sin-manejo-conjunto-${ancho}`);
      await page.getByRole("button", { name: "Deshacer" }).last().click();
      await expect.poll(() => marca(estanciaId).conclusion).toBeNull();
      await expect(page.locator("[data-tarjeta-conjunto]:visible")).toBeVisible();
      expect((await estancia(estanciaId))?.egreso_en).toBeNull();
    } finally {
      await cerrar();
    }
  });

  test(`${ancho} · «Ortopedia termina: pasa a cargo de X»: egreso por cambio de servicio en su cama (4 toques)`, async ({
    browser,
  }) => {
    const { page, cerrar } = await telefonoO(browser, ancho);
    try {
      const s = await sembrarCensoIngreso();
      await camasDelCatalogo(s, ["102"]);
      const nombre = `Paciente Prueba Pasa ${s.sufijo}`;
      const { estanciaId } = await enManejoConjunto(s, nombre, "102");
      await entrarComoResidente(page, s);
      const m = new Medidor(page);
      await m.fila(estanciaId, nombre);
      await m.toca(page.locator("[data-pasa-a-su-cargo]:visible"));
      await expect(page).toHaveURL(/\/egreso\?tipo=cambio_servicio&servicio=Medicina\+Interna$/);
      // El servicio ya viene del manejo conjunto: solo pregunta la cama; sin «¿Cómo se va?».
      await expect(pregunta(page)).toHaveText("¿Y su cama?");
      await expect(opcion(page, /^Se queda en su cama/)).toContainText("Sigue en la 102");
      await expect(page.getByRole("link", { name: "¿No puede irse aún?" })).toHaveCount(0);
      await captura(page, `03-egreso-cambio-servicio-cama-${ancho}`);
      await m.toca(opcion(page, /^Se queda en su cama/));
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
      await captura(page, `04-egreso-cambio-servicio-resumen-${ancho}`);
      await m.toca(opcion(page, "Egresar · pasa a Medicina Interna"));
      await expect(resultado(page)).toHaveText("Egresado · Pasa a Medicina Interna · cama 102");
      expect(m.toques, "pasa a su cargo desde la marca").toBeLessThanOrEqual(4);
      await captura(page, `05-egresado-cambio-servicio-${ancho}`);
      expect(await estancia(estanciaId)).toMatchObject({
        egreso_tipo: "cambio_servicio",
        egreso_medio: null,
        egreso_destino: "Medicina Interna",
      });
      expect((await estancia(estanciaId))?.egreso_en).not.toBeNull();
      expect(camaDestino(estanciaId)).toBe("102");
      // La marca termina sola con el egreso.
      expect(marca(estanciaId).conclusion).toBe("pasa_a_cargo");
    } finally {
      await cerrar();
    }
  });
}

test("«Otro servicio» → «Pasa a su cargo» lleva al egreso por cambio de servicio", async ({
  browser,
}) => {
  const { page, cerrar } = await telefonoO(browser, 390);
  try {
    const s = await sembrarCensoIngreso();
    await camasDelCatalogo(s, ["103"]);
    const nombre = `Paciente Prueba Cargo ${s.sufijo}`;
    const { estanciaId } = await pacienteEn(s, { nombre, cama: "103" });
    await entrarComoResidente(page, s);
    const m = new Medidor(page);
    await m.fila(estanciaId, nombre);
    await m.toca(masDeLaFicha(page));
    await m.toca(page.getByRole("link", { name: /^Otro servicio/ }).first());
    await expect(pregunta(page)).toHaveText("¿Manejo conjunto o pasa a su cargo?");
    await captura(page, "06-otro-servicio-cargo-390");
    await m.toca(opcion(page, /^Pasa a su cargo/));
    await expect(page).toHaveURL(/\/egreso\?tipo=cambio_servicio$/);
    await expect(pregunta(page)).toHaveText("¿A qué servicio pasa?");
    await m.toca(opcion(page, /^Cardiología/));
    await expect(pregunta(page)).toHaveText("¿Y su cama?");
    await m.toca(opcion(page, /^Otra cama de Cardiología/));
    await embudo(page).getByLabel("Cama", { exact: true }).fill("uc-3");
    await m.toca(opcion(page, "Continuar"));
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await m.toca(opcion(page, "Egresar · pasa a Cardiología"));
    await expect(resultado(page)).toHaveText("Egresado · Pasa a Cardiología · cama UC-3");
    expect(m.toques).toBeLessThanOrEqual(8);
    expect(await estancia(estanciaId)).toMatchObject({
      egreso_tipo: "cambio_servicio",
      egreso_destino: "Cardiología",
    });
    expect(camaDestino(estanciaId)).toBe("UC-3");
  } finally {
    await cerrar();
  }
});

/** Ingreso «De otro servicio» hasta «¿Quién lo lleva?» (NSS nuevo escrito a mano). */
async function ingresoDeOtroServicioHastaCargo(page: Page, nss: string, nombre: string) {
  await page.goto("/censo/ingresar?via=otro_servicio");
  await embudo(page).getByLabel("NSS").fill(nss);
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill("1M1970OR");
  await opcion(page, "Continuar").click();
  await page.getByLabel("Nombre completo").fill(nombre);
  await opcion(page, "Continuar").click();
  await opcion(page, /Fractura de la epífisis inferior del radio/).click();
  await embudo(page)
    .getByLabel("Complemento diagnóstico")
    .fill("Fractura de radio distal izquierdo");
  await opcion(page, "Continuar").click();
  await estudioDeImagen(page);
  await expect(pregunta(page)).toHaveText("¿En qué servicio está internado?");
  await opcion(page, /^Medicina Interna/).click();
  await embudo(page).getByLabel("Cama del otro servicio").fill("mi-214");
  await opcion(page, "Continuar").click();
  await expect(pregunta(page)).toHaveText("¿Quién lo lleva?");
}

for (const ancho of [390, 1280] as const) {
  test(`${ancho} · ingreso de otro servicio: pasa a cargo de Ortopedia y se queda en su cama`, async ({
    browser,
  }) => {
    const { page, cerrar } = await telefonoO(browser, ancho);
    try {
      const s = await sembrarCensoIngreso();
      await entrarComoResidente(page, s);
      const nss = nssFicticio();
      await ingresoDeOtroServicioHastaCargo(page, nss, `Paciente Prueba Ingreso ${s.sufijo}`);
      await captura(page, `07-ingreso-quien-lo-lleva-${ancho}`);
      await opcion(page, /^Pasa a cargo de Ortopedia/).click();
      await expect(pregunta(page)).toHaveText("¿Se queda en su cama o cama nueva?");
      await expect(opcion(page, /^Se queda en su cama/)).toContainText(
        "Sigue en la MI-214 de Medicina Interna",
      );
      await captura(page, `08-ingreso-se-queda-en-su-cama-${ancho}`);
      await opcion(page, /^Se queda en su cama/).click();
      await expect(pregunta(page)).toHaveText("¿Va a requerir cirugía?");
      await opcion(page, /^No Seguimiento/).click();
      await alResumen(page, "¿Va a requerir cirugía?");
      await expect(actual(page).locator("#s-cargo")).toContainText("Ortopedia");
      await expect(actual(page).locator("#s-camaqueda")).toContainText("Se queda en su cama");
      await captura(page, `09-ingreso-resumen-${ancho}`);
      await opcion(page, "Ingresar al censo").click();
      await irAlCensoTrasIngresar(page);
      const e = (await estanciaDe(nss, s.unidadId))?.estancias?.find((x) => !x.egreso_en);
      expect(e?.via_ingreso).toBe("otro_servicio");
      expect(e?.cama).toBe("MI-214");
      const x = await estancia(e!.id);
      // Pasa a cargo de Ortopedia: es nuestro (sin marca de conjunto); se queda en la cama de
      // Medicina Interna, que sigue siendo de ellos (cama prestada; «Regresa a Ortopedia» le da una).
      expect(x?.cama_ajena).toBe(true);
      expect(
        psql(`select count(*) from public.manejos_conjuntos where estancia_id = '${uuid(e!.id)}'`),
      ).toBe("0");
    } finally {
      await cerrar();
    }
  });
}

test("ingreso de otro servicio como interconsulta: entra con la marca de manejo conjunto", async ({
  browser,
}) => {
  const { page, cerrar } = await telefonoO(browser, 390);
  try {
    const s = await sembrarCensoIngreso();
    await entrarComoResidente(page, s);
    const nss = nssFicticio();
    await ingresoDeOtroServicioHastaCargo(page, nss, `Paciente Prueba Inter ${s.sufijo}`);
    await opcion(page, /^Interconsulta/).click();
    await expect(pregunta(page)).toHaveText("¿Va a requerir cirugía?");
    await opcion(page, /^No Seguimiento/).click();
    await expect(pregunta(page)).toHaveText("¿Por qué está con ese servicio?");
    await opcion(page, /^Infarto/).click();
    await alResumen(page, "¿Por qué está con ese servicio?");
    await expect(actual(page).locator("#s-cargo")).toContainText(
      "Manejo conjunto con Medicina Interna",
    );
    await opcion(page, "Ingresar al censo").click();
    await irAlCensoTrasIngresar(page);
    const e = (await estanciaDe(nss, s.unidadId))?.estancias?.find((x) => !x.egreso_en);
    expect(e?.cama).toBe("MI-214");
    expect((await estancia(e!.id))?.cama_ajena).toBe(true);
    await expect
      .poll(() => marca(e!.id))
      .toEqual({
        servicio: "Medicina Interna",
        conclusion: null,
      });
    await expect(page.locator("[data-tarjeta-conjunto]:visible")).toContainText(
      "Manejo conjunto · Medicina Interna",
    );
  } finally {
    await cerrar();
  }
});

for (const ancho of [390, 1280] as const) {
  test(`${ancho} · pasó a otro servicio y vuelve: reingreso con su servicio y su cama precargados`, async ({
    browser,
  }) => {
    const { page, cerrar } = await telefonoO(browser, ancho);
    try {
      const s = await sembrarCensoIngreso();
      await camasDelCatalogo(s, ["104"]);
      const nombre = `Paciente Prueba Vuelve ${s.sufijo}`;
      const { estanciaId, nss } = await pacienteEn(s, { nombre, cama: "104" });
      await rpc(s, "fn_egresar_cambio_servicio", {
        p_estancia: estanciaId,
        p_servicio: "Medicina Interna",
        p_cama: "mi-7",
        p_pendientes: "no_aplican", // 0593: ningún egreso deja pendientes sin decidir.
      });
      await entrarComoResidente(page, s);
      await page.goto("/censo/ingresar?via=otro_servicio");
      await embudo(page).getByLabel("NSS").fill(nss);
      const conocido = opcion(page, new RegExp(nombre));
      await expect(conocido).toContainText("Reingreso");
      await expect(conocido).toContainText("pasó a Medicina Interna");
      await captura(page, `10-reingreso-conocido-${ancho}`);
      await conocido.click();
      await expect(pregunta(page)).toHaveText("¿Cuál es el diagnóstico?");
      await opcion(page, /Fractura de la epífisis inferior del radio/).click();
      await embudo(page)
        .getByLabel("Complemento diagnóstico")
        .fill("Fractura de radio distal izquierdo");
      await opcion(page, "Continuar").click();
      await estudioDeImagen(page);
      // Servicio y cama ya están: la siguiente pregunta es quién lo lleva.
      await expect(pregunta(page)).toHaveText("¿Quién lo lleva?");
      await opcion(page, /^Pasa a cargo de Ortopedia/).click();
      await opcion(page, /^Se queda en su cama/).click();
      await opcion(page, /^No Seguimiento/).click();
      await alResumen(page, "¿Va a requerir cirugía?");
      await expect(actual(page).locator("#s-camaotro")).toContainText("MI-7");
      await captura(page, `11-reingreso-resumen-${ancho}`);
      await opcion(page, "Ingresar al censo").click();
      await irAlCensoTrasIngresar(page);
      const p = await estanciaDe(nss, s.unidadId);
      const activa = p?.estancias?.find((x) => !x.egreso_en);
      expect(p?.estancias).toHaveLength(2);
      expect(activa?.via_ingreso_detalle).toBe("Medicina Interna");
      expect(activa?.cama).toBe("MI-7");
      expect(
        psql(`select reingreso_de_id from public.estancias where id = '${uuid(activa!.id)}'`),
      ).toBe(estanciaId);
    } finally {
      await cerrar();
    }
  });
}
