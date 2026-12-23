import { expect, test, type Locator, type Page } from "@playwright/test";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  cirugiaMayorMarcada,
  entrarComoResidente,
  estanciaDe,
  nssFicticio,
  pendientesDe,
  prepararCirugia,
  prepararRecienIngresado,
  sembrarCensoIngreso,
  irAlCensoTrasIngresar,
  estudioDeImagen,
} from "./apoyo/censo";

/**
 * Embudos de INGRESO y COMPLETAR PROTOCOLO contra el Supabase local (datos ficticios), con la
 * fricción medida: cada prueba cuenta los toques y los campos escritos del camino más corto y
 * falla si pasan del tope acordado (docs/maquetas/embudos-ingreso.REPORTE.md):
 *   urgencias 10 toques / 1 escrito con foto (el Sí/No del material, 0968) · posquirúrgico 11 · con suplencia 13 (la cirugía
 *   mayor Sí/No la marca el médico: entrevista 3) ·
 *   de otro servicio 9 / 1 escrito con "Ir al resumen" · completar protocolo 7.
 * Si quien operó no puede ser tratante (el jefe), el posquirúrgico pide elegirlo: un toque más (12).
 * El estudio de imagen (1129) es un paso obligatorio: aquí se contesta por su camino más corto
 * («No aplica», un toque; el resultado posquirúrgico «Aún no hay», otro); las fotos se prueban
 * en estudio-de-imagen.spec.ts.
 * El escrito es el complemento diagnóstico (obligatorio desde el 30-nov); si dice el lado
 * ("…derecho"), el paso del lado no se pregunta, así que los toques no suben.
 * El primer toque es el + del censo, que abre /censo/ingresar (aquí: la navegación).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 } });

const FIXTURES = "src/lib/cartilla/__fixtures__";

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

class Medidor {
  toques = 0;
  escritos = new Set<string>();
  constructor(private readonly page: Page) {}
  /** El + del censo: abre el embudo. */
  async abrir(ruta: string) {
    await this.page.goto(ruta);
    this.toques++;
  }
  async toca(l: Locator) {
    await expect(l).toBeEnabled();
    await l.click();
    this.toques++;
  }
  async escribe(l: Locator, texto: string, campo: string) {
    await l.fill(texto);
    this.escritos.add(campo);
  }
  /** 1129: el paso del estudio de imagen, con los toques que cuesta. */
  async estudio(
    como: "no_aplica" | "sin_estudio" | "en_espera" | "ap" | "ap_lateral" = "no_aplica",
    momento: "lesion" | "resultado" = "lesion",
  ) {
    await estudioDeImagen(this.page, como, momento);
    this.toques += { no_aplica: 1, sin_estudio: 2, en_espera: 1, ap: 2, ap_lateral: 3 }[como];
  }
  async foto(archivo: string) {
    const elegir = this.page.waitForEvent("filechooser");
    await this.toca(this.page.getByRole("button", { name: /Tomar foto de la cartilla/ }));
    await (await elegir).setFiles(`${FIXTURES}/${archivo}`);
  }
}

const embudo = (page: Page) => page.getByRole("dialog");
const pregunta = (page: Page) =>
  embudo(page).locator("[data-paso]:not([data-saliente]) [data-pregunta]");
const opcion = (page: Page, nombre: string | RegExp) =>
  embudo(page)
    .locator("[data-paso]:not([data-saliente])")
    .getByRole("button", { name: nombre })
    .first();

test("urgencias con foto: 10 toques y 1 escrito (complemento con el lado, Ir al resumen)", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const m = new Medidor(page);
  // El + del censo (navegación ya integrada) abre este embudo.
  await page.goto("/censo");
  await m.toca(page.getByRole("link", { name: /Ingresar/ }).first());
  await expect(page.getByRole("heading", { name: "Ingresar paciente" })).toBeVisible();
  await m.toca(page.getByRole("button", { name: /^Urgencias/ }));
  // Lo primero, el NSS (decisión del 3-dic); la foto de la cartilla, en el mismo paso.
  await expect(pregunta(page)).toHaveText("Número de seguridad social");
  await expect(embudo(page).getByLabel("NSS")).toBeVisible();
  await m.foto("cartilla-p1-limpia.jpg");
  await expect(pregunta(page)).toHaveText("Revisa lo que se leyó", { timeout: 30_000 });
  await expect(page.getByLabel("Nombre")).toHaveValue("Paciente Prueba Ficticio");
  await expect(page.getByLabel("Agregado")).toHaveValue("1M1990OR");
  await m.toca(opcion(page, "Sí, están correctos"));
  await expect(pregunta(page)).toHaveText("¿Cuál es el diagnóstico?");
  await m.toca(opcion(page, /Fractura del cuello del fémur/));
  // Complemento diagnóstico: obligatorio, sin "Ir al resumen".
  await expect(pregunta(page)).toHaveText("Complemento diagnóstico");
  await expect(embudo(page).getByRole("button", { name: /Ir al resumen/ })).toHaveCount(0);
  await expect(opcion(page, "Continuar")).toBeDisabled();
  await m.escribe(
    embudo(page).getByLabel("Complemento diagnóstico"),
    "Fractura subcapital de cadera derecha",
    "complemento",
  );
  await expect(
    embudo(page).getByText("S72.0 - Fractura subcapital de cadera derecha"),
  ).toBeVisible();
  // Dice "derecha": el lado no se pregunta.
  await m.toca(opcion(page, "Continuar"));
  // El estudio de la lesión (1129): obligatorio, sin "Ir al resumen".
  await expect(embudo(page).getByRole("button", { name: /Ir al resumen/ })).toHaveCount(0);
  await m.estudio();
  await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
  await m.toca(embudo(page).getByRole("button", { name: /Ir al resumen/ }));
  // Queda para cirugía: «Ir al resumen» pasa antes por el Sí/No del material (0968), un toque.
  await expect(pregunta(page)).toHaveText("¿Requiere material de osteosíntesis?");
  await expect(embudo(page).getByRole("button", { name: /Ir al resumen/ })).toHaveCount(0);
  await m.toca(opcion(page, /^No requiere material/));
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(embudo(page).locator("#s-material")).toContainText("No");
  await expect(embudo(page).getByText("Entrará como: Recién ingresado")).toBeVisible();
  await expect(embudo(page).getByText("Sugerido; no se confirmó")).toBeVisible();
  await expect(embudo(page).locator("#s-dx")).toContainText(
    "S72.0 - Fractura subcapital de cadera derecha",
  );
  await m.toca(opcion(page, "Ingresar al censo"));
  // La pantalla final (título y su resumen) muestra el diagnóstico como "CÓDIGO - Complemento".
  await expect(
    page.locator("[data-prueba=resultado-ingreso]").locator("xpath=../.."),
  ).toContainText("S72.0 - Fractura subcapital de cadera derecha", { timeout: 15_000 });
  await irAlCensoTrasIngresar(page);

  expect(m.toques, "toques del camino más corto").toBeLessThanOrEqual(10);
  expect(m.escritos.size, "campos escritos").toBe(1);

  const p = await estanciaDe("9900000012", s.unidadId);
  const e = p?.estancias?.[0];
  expect(e?.via_ingreso).toBe("urgencias");
  expect(e?.lado).toBe("derecho");
  expect(e?.diagnostico_cie10).toBe("S72.0");
  expect(e?.diagnostico_texto).toBe("Fractura subcapital de cadera derecha");
  expect(e?.requiere_protocolo).toBe(true);
  expect(e?.medico_tratante_id).toBe(s.medicos[0].id);
  const tipos = (await pendientesDe(e!.id)).map((x) => x.tipo).sort();
  expect(tipos).toEqual(
    expect.arrayContaining([
      "labs_prequirurgicos",
      "ecg",
      "rx_torax",
      "preguntar_cronicas",
      "preguntar_alergias",
      "preguntar_anticoagulante",
    ]),
  );
});

test("posquirúrgico de una cirugía registrada: 11 toques; cirugía mayor Sí/No; su cirujano queda de tratante", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const cx = await prepararCirugia(s);
  await entrarComoResidente(page, s);
  const m = new Medidor(page);
  await m.abrir("/censo/ingresar");
  await m.toca(page.getByRole("button", { name: /^Posquirúrgico/ }));
  await expect(pregunta(page)).toHaveText("¿De qué cirugía viene?");
  await m.toca(opcion(page, new RegExp(cx.nombre)));
  // Ya operado: el estudio de la lesión y el resultado posquirúrgico (1129).
  await m.estudio();
  await m.estudio("en_espera", "resultado");
  await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
  await expect(embudo(page).getByText(s.medicos[2].nombre, { exact: true })).toBeVisible();
  await m.toca(embudo(page).locator('[data-cama="305-A"]'));
  // Cirugía mayor: la marca el médico; la regla (fémur) solo la sugiere.
  await expect(pregunta(page)).toHaveText("¿Fue cirugía mayor?");
  await expect(opcion(page, /Sí, cirugía mayor/)).toContainText("Sugerido");
  await m.toca(opcion(page, /Sí, cirugía mayor/));
  await expect(pregunta(page)).toHaveText("Hemoglobina posquirúrgica");
  await m.toca(opcion(page, "Pedir Hb posquirúrgica"));
  await expect(pregunta(page)).toHaveText("¿Pidieron algún laboratorio especial?");
  await m.toca(opcion(page, /^Ninguno/));
  await expect(pregunta(page)).toHaveText("¿Cómo sigue?");
  await m.toca(opcion(page, /^Prealta/));
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(embudo(page).getByText("Entrará como: Prealta")).toBeVisible();
  // Nunca pregunta el protocolo prequirúrgico.
  await expect(embudo(page).getByText("Protocolo prequirúrgico")).toHaveCount(0);
  await expect(embudo(page).locator("#s-mayor")).toContainText("Sí");
  await m.toca(opcion(page, "Ingresar al censo"));
  await irAlCensoTrasIngresar(page);
  expect(m.toques).toBeLessThanOrEqual(11);
  expect(m.escritos.size).toBe(0);
  expect(await cirugiaMayorMarcada(cx.cirugiaId)).toBe(true);

  const p = await estanciaDe(cx.nss, s.unidadId);
  const e = p?.estancias?.find((x) => !x.egreso_en);
  expect(e?.via_ingreso).toBe("posquirurgico");
  expect(e?.medico_tratante_id).toBe(s.medicos[2].id);
  expect(e?.estado).toBe("prealta");
  expect(e?.requiere_protocolo).toBe(false);
  const pend = await pendientesDe(e!.id);
  const tipos = pend.map((x) => x.tipo);
  expect(tipos).toContain("hb_posquirurgica");
  // El resultado posquirúrgico en espera: su estudio de imagen sigue abierto.
  expect(pend.some((x) => x.tipo === "rx_control" && x.estado === "abierto")).toBe(true);
  // Lo que se pidió queda escrito (biometría hemática, marcada de entrada).
  expect(pend.find((x) => x.tipo === "hb_posquirurgica")?.descripcion).toBe("biometría hemática");
  expect(tipos).not.toContain("labs_prequirurgicos");
});

test("posquirúrgico operado por el jefe: pide elegir al tratante entre los médicos de base (12 toques)", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const cx = await prepararCirugia(s, s.jefe.id);
  await entrarComoResidente(page, s);
  const m = new Medidor(page);
  await m.abrir("/censo/ingresar");
  const via = page.getByRole("button", { name: /^Posquirúrgico/ });
  await esperarHidratacion(via);
  await expect(async () => {
    if (!(await pregunta(page).isVisible())) await via.click({ timeout: 2_000 });
    await expect(pregunta(page)).toHaveText("¿De qué cirugía viene?", { timeout: 2_000 });
  }).toPass();
  m.toques++;
  // Quien operó se sigue viendo como cirujano.
  await expect(opcion(page, new RegExp(cx.nombre))).toContainText(s.jefe.nombre);
  await m.toca(opcion(page, new RegExp(cx.nombre)));

  await expect(pregunta(page)).toHaveText("¿Quién es su médico tratante?");
  await expect(
    embudo(page).getByText(
      `Lo operó ${s.jefe.nombre}, que no puede ser su médico tratante. Elige a un médico de base.`,
    ),
  ).toBeVisible();
  await expect(embudo(page).getByText("tratante: falta elegirlo")).toBeVisible();
  await expect(opcion(page, s.jefe.nombre)).toHaveCount(0);
  await expect(embudo(page).getByRole("button", { name: /Ir al resumen/ })).toHaveCount(0);
  await m.toca(opcion(page, s.medicos[1].nombre));

  await m.estudio();
  await m.estudio("en_espera", "resultado");
  await m.toca(embudo(page).locator('[data-cama="305-A"]'));
  await m.toca(opcion(page, /Sí, cirugía mayor/));
  await m.toca(opcion(page, "Pedir Hb posquirúrgica"));
  await m.toca(opcion(page, /^Ninguno/));
  await m.toca(opcion(page, /^Prealta/));
  await expect(embudo(page).locator("#s-med")).toContainText(s.medicos[1].nombre);
  await expect(embudo(page).locator("#s-med")).toContainText(`Elegido; lo operó ${s.jefe.nombre}`);
  await m.toca(opcion(page, "Ingresar al censo"));
  await irAlCensoTrasIngresar(page);
  expect(m.toques).toBeLessThanOrEqual(12);
  expect(m.escritos.size).toBe(0);
  const e = (await estanciaDe(cx.nss, s.unidadId))?.estancias?.find((x) => !x.egreso_en);
  expect(e?.medico_tratante_id).toBe(s.medicos[1].id);
  expect(e?.suplente_cirujano_id).toBeNull();
});

test("urgencia sin registrar operada por el jefe: se elige en «¿Quién lo operó?» y se pide al tratante", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  await page.goto("/censo/ingresar");
  const via = page.getByRole("button", { name: /^Posquirúrgico/ });
  await esperarHidratacion(via);
  /** Toca hasta llegar a la pregunta que sigue (un toque antes de tiempo no cuenta). */
  const tocaHasta = async (de: string | null, l: Locator, a: string) =>
    expect(async () => {
      const visible = await pregunta(page).isVisible();
      const actual = visible ? await pregunta(page).textContent({ timeout: 2_000 }) : null;
      if (actual === de) await l.click({ timeout: 2_000 });
      await expect(pregunta(page)).toHaveText(a, { timeout: 2_000 });
    }).toPass();
  await tocaHasta(null, via, "¿De qué cirugía viene?");
  await tocaHasta(
    "¿De qué cirugía viene?",
    opcion(page, /^Cirugía de urgencia sin programar/),
    "¿Quién lo operó?",
  );
  const jefe = opcion(page, s.jefe.nombre);
  await expect(jefe).toContainText("Jefe de servicio · después eliges a su médico tratante");
  for (const m of s.medicos) await expect(opcion(page, m.nombre)).toBeVisible();
  await tocaHasta("¿Quién lo operó?", jefe, "Número de seguridad social");

  await embudo(page).getByLabel("NSS").fill(nssFicticio());
  await expect(embudo(page).getByText("NSS completo.")).toBeVisible();
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill("2f1980or");
  await expect(embudo(page).getByText(/Mujer · nació en 1980/)).toBeVisible();
  await opcion(page, "Continuar").click();
  await page.getByLabel("Nombre completo").fill("Paciente Prueba Urgencia");
  await opcion(page, "Continuar").click();

  await expect(pregunta(page)).toHaveText("¿Quién es su médico tratante?");
  await expect(opcion(page, s.jefe.nombre)).toHaveCount(0);
  await tocaHasta(
    "¿Quién es su médico tratante?",
    opcion(page, s.medicos[1].nombre),
    "¿Cuál es el diagnóstico?",
  );
});

test("posquirúrgico con suplencia: 13 toques; el titular queda de tratante", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  const cx = await prepararCirugia(s);
  await entrarComoResidente(page, s);
  const m = new Medidor(page);
  await m.abrir("/censo/ingresar");
  await m.toca(page.getByRole("button", { name: /^Posquirúrgico/ }));
  await m.toca(opcion(page, /El médico fue suplido/));
  await m.toca(opcion(page, new RegExp(cx.nombre)));
  await expect(pregunta(page)).toHaveText("¿Quién es su médico tratante?");
  // El cirujano no se ofrece como su propio titular.
  await expect(opcion(page, s.medicos[2].nombre)).toHaveCount(0);
  await m.toca(opcion(page, s.medicos[1].nombre));
  await m.estudio();
  await m.estudio("en_espera", "resultado");
  await m.toca(embudo(page).locator('[data-cama="305-A"]'));
  await m.toca(opcion(page, /Sí, cirugía mayor/));
  await m.toca(opcion(page, "Pedir Hb posquirúrgica"));
  await m.toca(opcion(page, /^Ninguno/));
  await m.toca(opcion(page, /^Prealta/));
  await expect(embudo(page).getByText(`Operó ${s.medicos[2].nombre} en suplencia`)).toBeVisible();
  await m.toca(opcion(page, "Ingresar al censo"));
  await irAlCensoTrasIngresar(page);
  expect(m.toques).toBeLessThanOrEqual(13);
  expect(m.escritos.size).toBe(0);
  const e = (await estanciaDe(cx.nss, s.unidadId))?.estancias?.find((x) => !x.egreso_en);
  expect(e?.medico_tratante_id).toBe(s.medicos[1].id);
  expect(e?.suplente_cirujano_id).toBe(s.medicos[2].id);
  expect(e?.suplente_de_id).toBe(s.medicos[1].id);
});

test("de otro servicio con Ir al resumen: 9 toques y 1 escrito con foto", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const m = new Medidor(page);
  await m.abrir("/censo/ingresar");
  await m.toca(page.getByRole("button", { name: /^De otro servicio/ }));
  await m.foto("cartilla-p2-limpia.jpg");
  await expect(pregunta(page)).toHaveText("Revisa lo que se leyó", { timeout: 30_000 });
  await m.toca(opcion(page, "Sí, están correctos"));
  await m.toca(opcion(page, /Fractura de la epífisis inferior del radio/));
  await m.escribe(
    embudo(page).getByLabel("Complemento diagnóstico"),
    "Fractura de radio distal izquierdo",
    "complemento",
  );
  await m.toca(opcion(page, "Continuar"));
  await m.estudio();
  // "¿En qué servicio está internado?" solo en esta vía.
  await expect(pregunta(page)).toHaveText("¿En qué servicio está internado?");
  await m.toca(embudo(page).getByRole("button", { name: /Ir al resumen/ }));
  // "¿Va a requerir cirugía?" sin contestar: queda como pregunta pendiente (0150).
  await expect(embudo(page).getByText("Queda como pregunta pendiente")).toBeVisible();
  await m.toca(opcion(page, "Ingresar al censo"));
  await irAlCensoTrasIngresar(page);
  expect(m.toques).toBeLessThanOrEqual(9);
  expect(m.escritos.size).toBe(1);
  const e = (await estanciaDe("9900000029", s.unidadId))?.estancias?.[0];
  expect(e?.via_ingreso).toBe("otro_servicio");
  expect(e?.lado).toBe("izquierdo");
  expect(e?.requiere_protocolo).toBe(false);
  expect(e?.cama).toBeNull();
  const pend = await pendientesDe(e!.id);
  // «¿Quién lo lleva?» sin contestar: queda la pregunta (0556), no un pendiente «a cargo».
  expect(pend.map((x) => x.descripcion)).toContain(
    "¿Pasa a cargo de Ortopedia o es interconsulta (manejo conjunto)?",
  );
  // Sin cama conocida del otro servicio y con la cirugía por definir: sus pendientes (0151).
  expect(pend.map((x) => x.tipo)).toEqual(
    expect.arrayContaining(["anotar_cama", "preguntar_cirugia"]),
  );
});

test("consulta externa sin protocolo: entra En evolución · manejo médico, sin pendientes de protocolo", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const m = new Medidor(page);
  const nss = nssFicticio();
  await m.abrir("/censo/ingresar?via=consulta_externa");
  await m.escribe(embudo(page).getByLabel("NSS"), nss, "nss");
  await expect(embudo(page).getByText("NSS completo.")).toBeVisible();
  await m.toca(opcion(page, "Continuar"));
  await m.escribe(embudo(page).getByLabel("Agregado"), "2f1980or", "agregado");
  await expect(embudo(page).getByText(/Mujer · nació en 1980/)).toBeVisible();
  await m.toca(opcion(page, "Continuar"));
  await m.escribe(page.getByLabel("Nombre completo"), "Paciente Prueba Consulta", "nombre");
  await m.toca(opcion(page, "Continuar"));
  await m.escribe(embudo(page).getByLabel("Buscar diagnóstico"), "gonartrosis", "dx");
  await m.toca(opcion(page, /Gonartrosis primaria, bilateral/));
  // El complemento no dice el lado: se pregunta (Derecho, Izquierdo, Bilateral, No aplica).
  await m.escribe(
    embudo(page).getByLabel("Complemento diagnóstico"),
    "Gonartrosis grado IV",
    "complemento",
  );
  await m.toca(opcion(page, "Continuar"));
  await expect(pregunta(page)).toHaveText("¿De qué lado?");
  await expect(embudo(page).getByRole("button", { name: /Ir al resumen/ })).toHaveCount(0);
  for (const lado of ["Derecho", "Izquierdo", "Bilateral", "No aplica"])
    await expect(opcion(page, lado)).toBeVisible();
  await m.toca(opcion(page, /Bilateral/));
  await m.estudio();
  await m.toca(opcion(page, /^Otra razón/));
  await m.toca(opcion(page, /^Espera cama en urgencias/));
  await m.toca(opcion(page, /^Acaba de llegar/));
  await m.toca(opcion(page, /No, ninguna/));
  await m.toca(opcion(page, /Sin alergias conocidas/));
  await m.toca(opcion(page, /No toma/));
  await expect(pregunta(page)).toHaveText("¿Requiere protocolo prequirúrgico?");
  await expect(opcion(page, /^No/)).toContainText("Sugerido");
  await m.toca(opcion(page, /^No/));
  // Sin protocolo ya no se pregunta «¿Qué estudios ya tiene?» (la lesión tiene su paso de fotos).
  await expect(embudo(page).getByText("Entrará como: En evolución · manejo médico")).toBeVisible();
  await m.toca(opcion(page, "Ingresar al censo"));
  await irAlCensoTrasIngresar(page);
  const e = (await estanciaDe(nss, s.unidadId))?.estancias?.[0];
  expect(e?.via_ingreso).toBe("consulta_externa");
  expect(e?.requiere_protocolo).toBe(false);
  expect(e?.estado).toBe("en_evolucion");
  expect(e?.via_ingreso_detalle).toBeNull();
  expect(e?.tratamiento_requerido).toBe("Otra razón (no es cirugía)");
  const tipos = (await pendientesDe(e!.id)).map((x) => x.tipo);
  expect(tipos).not.toContain("labs_prequirurgicos");
  expect(tipos).not.toContain("ecg");
  // «No aplica»: sin radiografía de la lesión pendiente.
  expect(tipos).not.toContain("rx_lesion");
  expect(m.escritos.size).toBe(5);
  expect(e?.diagnostico_texto).toBe("Gonartrosis grado IV");
  expect(e?.lado).toBe("bilateral");
});

test("completar protocolo de un recién ingresado: 8 toques (con la radiografía de la lesión)", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const { estanciaId } = await prepararRecienIngresado(s);
  await entrarComoResidente(page, s);
  const m = new Medidor(page);
  // Desde la ficha del censo: su "siguiente paso" abre este embudo (el toque cuenta).
  // La ficha abierta desde el servidor no debe fallar al renderizarse allí (antes: "document is
  // not defined" en PantallaEmpujada, que React recupera en el cliente y solo se ve en el log).
  const html = await (await page.request.get(`/censo?paciente=${estanciaId}`)).text();
  // React marca así un límite que falló en el servidor y se vuelve a pintar en el cliente.
  expect(html, "error de render en el servidor").not.toMatch(/\$RX\("|data-dgst/);
  await page.goto(`/censo?paciente=${estanciaId}`);
  await m.toca(page.getByRole("link", { name: /Completar protocolo/ }).first());
  await expect(page).toHaveURL(new RegExp(`/censo/${estanciaId}/protocolo$`));
  await expect(pregunta(page)).toHaveText(/^Faltan /);
  await m.toca(opcion(page, /Aún no se piden/));
  for (const q of [
    "¿Ya tiene electrocardiograma?",
    "¿Ya tiene radiografía de la lesión?",
    "¿Ya tiene tele de tórax?",
    "Valoración preoperatoria (VPO)",
    "Valoración preanestésica (VPA)",
  ]) {
    await expect(pregunta(page)).toHaveText(q);
    await m.toca(opcion(page, /^Aún no/));
  }
  await expect(pregunta(page)).toHaveText("Revisa y guarda");
  await m.toca(opcion(page, "Guardar protocolo"));
  await expect(page).toHaveURL(/\/censo\?paciente=[0-9a-f-]{36}$/, { timeout: 15_000 });
  expect(m.toques).toBeLessThanOrEqual(8);
  expect(m.escritos.size).toBe(0);
});
