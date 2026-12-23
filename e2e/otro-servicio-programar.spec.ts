import { expect, test, type Locator, type Page } from "@playwright/test";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import {
  entrarComoResidente,
  materialSiLoPide,
  sembrarCensoIngreso,
  type ServicioCenso,
} from "./apoyo/censo";
import {
  camasDelCatalogo,
  completarProtocolo,
  estancia,
  pacienteEn,
  pendientesAbiertos,
} from "./apoyo/salidas";

/**
 * Otro servicio y "Programar" (decisiones del 30 nov, §1, §3, §4 y §5) contra el Supabase local,
 * con la fricción medida desde la ficha ("Fila" = abrir al paciente en el censo = 1 toque):
 *   manejo conjunto en una cama de otro servicio 9 (1 escrito: la cama) · regresa a Ortopedia con cama 4 ·
 *   desde "Actualizar hoy" 4 · "¿Va a requerir cirugía?" pendiente 3 · ver que está listo 2 ·
 *   «Algo lo detiene» material 4 · piel con su texto 3 (desde la pantalla de Programar).
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 } });
test.setTimeout(120_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

class Medidor {
  toques = 0;
  escritos = new Set<string>();
  constructor(private readonly page: Page) {}
  /** Abrir la ficha del paciente (la "Fila"): espera a que hidrate antes de actuar. */
  async fila(estanciaId: string, nombre: string) {
    await this.page.goto(`/censo?paciente=${estanciaId}`);
    await this.page.waitForLoadState("load");
    await expect(this.page.getByRole("dialog", { name: nombre, exact: true })).toBeVisible({
      timeout: 20_000,
    });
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
}

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const resultado = (page: Page) => page.locator("[data-prueba=resultado-salida]:visible");
const masDeLaFicha = (page: Page) => page.getByRole("button", { name: "Abrir todo" }).first();

function ocupacion(servicioId: string) {
  if (!/^[0-9a-f-]{36}$/.test(servicioId)) throw new Error("id inválido");
  const [ocupan, ajenas] = psql(
    `select estancias_activas || ',' || en_cama_ajena from app.ocupacion_servicio('${servicioId}')`,
  ).split(",");
  return { ocupan: Number(ocupan), ajenas: Number(ajenas) };
}

/**
 * Operación por la base con el teléfono de un médico de base (el enlace del residente ya lo usa
 * la página: abrir otro dispositivo con él después de entrar lo invalidaría).
 */
async function rpc(s: ServicioCenso, nombre: string, args: Record<string, unknown>) {
  const c = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
  const { data, error } = await c.schema("app").rpc(nombre as never, args as never);
  if (error) throw new Error(`${nombre}: ${error.message}`);
  return data as unknown;
}

test("censo: la cama real de otro servicio (o «Sin cama» y su pendiente) y fuera de la ocupación", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const conCama = await pacienteEn(s, {
    nombre: `Paciente Prueba Interna ${s.sufijo}`,
    cama: "mi-214",
    otroServicio: { servicio: "Medicina interna", motivo: "Manejo conjunto" },
  });
  const sinCama = await pacienteEn(s, {
    nombre: `Paciente Prueba Cardio ${s.sufijo}`,
    otroServicio: { servicio: "Cardiología", motivo: "Infarto" },
  });
  await pacienteEn(s, { nombre: `Paciente Prueba Piso ${s.sufijo}`, cama: "101" });
  expect(await estancia(conCama.estanciaId)).toMatchObject({ cama: "mi-214", cama_ajena: true });
  expect((await pendientesAbiertos(sinCama.estanciaId)).map((p) => p.tipo)).toContain(
    "anotar_cama",
  );
  expect(ocupacion(s.servicioId)).toEqual({ ocupan: 1, ajenas: 2 });

  await entrarComoResidente(page, s);
  await page.goto("/censo");
  await page.waitForLoadState("load");
  // En la lista: la cama real escrita (no "Otro") y "Sin cama", con su texto para leer.
  await expect(
    page.getByRole("button", {
      name: new RegExp(`Interna ${s.sufijo}, mi-214 \\(otro servicio\\)`),
    }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByRole("button", {
      name: new RegExp(`Cardio ${s.sufijo}, sin cama \\(otro servicio\\)`, "i"),
    }),
  ).toBeVisible();
  // Anotar la cama: su renglón lleva al cambio de cama (texto libre de ese servicio).
  const m = new Medidor(page);
  await m.fila(sinCama.estanciaId, `Paciente Prueba Cardio ${s.sufijo}`);
  await m.toca(page.getByRole("link", { name: /^Anotar: Anotar la cama del otro servicio/ }));
  await expect(pregunta(page)).toHaveText("¿En qué cama del otro servicio está?");
  await m.toca(opcion(page, /^Escribir la cama/));
  await m.escribe(embudo(page).getByLabel("Cama", { exact: true }), "uci-2", "cama");
  await m.toca(opcion(page, "Guardar"));
  await expect(resultado(page)).toHaveText("Cama UCI-2");
  expect(await estancia(sinCama.estanciaId)).toMatchObject({ cama: "UCI-2", cama_ajena: true });
  expect((await pendientesAbiertos(sinCama.estanciaId)).map((p) => p.tipo)).not.toContain(
    "anotar_cama",
  );
  expect(ocupacion(s.servicioId)).toEqual({ ocupan: 1, ajenas: 2 });
});

test("manejo conjunto en una cama de otro servicio: libera la suya (9 toques, 1 escrito), Deshacer y regresa con cama (4)", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["101", "102", "103", "104"]);
  const nombre = `Paciente Prueba Pasa ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "101" });
  await entrarComoResidente(page, s);
  const m = new Medidor(page);
  await m.fila(estanciaId, nombre);
  await m.toca(masDeLaFicha(page));
  await m.toca(page.getByRole("link", { name: /^Otro servicio/ }).first());
  await expect(pregunta(page)).toHaveText("¿Manejo conjunto o pasa a su cargo?");
  await m.toca(opcion(page, /^Manejo conjunto/));
  await expect(pregunta(page)).toHaveText("¿Con qué servicio?");
  await m.toca(opcion(page, /^Cardiología/));
  await m.toca(opcion(page, /^Infarto/));
  await expect(pregunta(page)).toHaveText("¿Y su cama?");
  await m.toca(opcion(page, /^Pasa a una cama de Cardiología/));
  await m.escribe(embudo(page).getByLabel("Cama", { exact: true }), "uc-3", "cama");
  await m.toca(opcion(page, "Continuar"));
  await expect(embudo(page).getByText("La cama 101 de Ortopedia queda libre")).toBeVisible();
  await m.toca(opcion(page, "Guardar manejo conjunto"));
  await expect(resultado(page)).toHaveText("Manejo conjunto · Cardiología");
  expect(m.toques, "manejo conjunto con cama nueva").toBeLessThanOrEqual(9);
  expect(m.escritos.size).toBe(1);
  expect(await estancia(estanciaId)).toMatchObject({
    cama: "UC-3",
    cama_ajena: true,
    estado: "en_evolucion",
  });
  expect(ocupacion(s.servicioId)).toEqual({ ocupan: 0, ajenas: 1 });
  // Deshacer en su plazo: regresa a la 101.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(resultado(page)).toHaveText("Sigue en la cama 101");
  expect(await estancia(estanciaId)).toMatchObject({ cama: "101", cama_ajena: false });
  expect((await pendientesAbiertos(estanciaId)).map((p) => p.tipo)).not.toContain(
    "a_cargo_otro_servicio",
  );

  // Otra vez a Cardiología (por la base) y otro paciente ocupa la 101.
  await rpc(s, "fn_pasa_a_otro_servicio", {
    p_estancia: estanciaId,
    p_servicio: "Cardiología",
    p_motivo: "Infarto",
    p_conserva: false,
    p_cama: "UC-3",
  });
  await pacienteEn(s, {
    nombre: `Paciente Prueba Nuevo ${s.sufijo}`,
    cama: "101",
    quien: s.medicos[0].nombre,
  });
  // Regresa a Ortopedia: elige una cama libre en un toque (la 101 ya no se ofrece).
  const r = new Medidor(page);
  await r.fila(estanciaId, nombre);
  // «Abrir todo» quedó recordado en este aparato desde la primera vez (u1): ya no hay que tocarlo.
  // (Antes era el desplegable «Más» con aria-expanded; en la tarjeta es «Abrir todo», que no se
  // queda «presionado»: lo que se recuerda son los bloques abiertos, también los que de fábrica
  // vienen plegados.)
  const bloque = (s: string) => page.locator(`[data-ficha-tarjeta] [data-seccion-ficha="${s}"]`);
  await expect(bloque("acciones")).toHaveAttribute("data-abierta", "si");
  await expect(bloque("datos")).toHaveAttribute("data-abierta", "si");
  await r.toca(page.getByRole("link", { name: /^Regresa a Ortopedia/ }).first());
  await expect(pregunta(page)).toHaveText("¿A qué cama regresa?");
  await expect(actual(page).getByRole("button", { name: "101", exact: true })).toHaveCount(0);
  await r.toca(actual(page).getByRole("button", { name: "102", exact: true }));
  await expect(resultado(page)).toHaveText("Regresa a Ortopedia");
  expect(r.toques, "regresa a Ortopedia con cama").toBeLessThanOrEqual(4);
  expect(await estancia(estanciaId)).toMatchObject({ cama: "102", cama_ajena: false });
  expect((await pendientesAbiertos(estanciaId)).map((p) => p.tipo)).not.toContain(
    "a_cargo_otro_servicio",
  );
  expect(ocupacion(s.servicioId)).toEqual({ ocupan: 2, ajenas: 0 });
});

test("«Actualizar hoy» → Regresa a Ortopedia pide la cama: se queda en la misma (4 toques)", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Conjunto ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "103" });
  await rpc(s, "fn_pasa_a_otro_servicio", {
    p_estancia: estanciaId,
    p_servicio: "Medicina interna",
    p_motivo: "Sepsis",
    p_conserva: true,
  });
  await entrarComoResidente(page, s);
  const m = new Medidor(page);
  await m.fila(estanciaId, nombre);
  await m.toca(page.getByRole("link", { name: /^Actualizar hoy/ }).first());
  await expect(pregunta(page)).toHaveText("¿En qué va hoy?");
  await m.toca(opcion(page, /^Regresa a Ortopedia/));
  await expect(pregunta(page)).toHaveText("¿A qué cama regresa?");
  await m.toca(opcion(page, "Se queda en la 103"));
  await expect(resultado(page)).toHaveText("Regresa a Ortopedia");
  expect(m.toques).toBeLessThanOrEqual(4);
  expect(await estancia(estanciaId)).toMatchObject({
    cama: "103",
    cama_ajena: false,
    estado_motivo: "Regresó a Ortopedia",
  });
});

test("«¿Va a requerir cirugía?» pendiente: Sí en 3 toques y entra al protocolo", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Pregunta ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, {
    nombre,
    cama: "CG-7",
    otroServicio: { servicio: "Cirugía general", motivo: "Manejo conjunto", porDefinir: true },
  });
  await entrarComoResidente(page, s);
  const m = new Medidor(page);
  await m.fila(estanciaId, nombre);
  await m.toca(page.getByRole("link", { name: /^Responder: ¿Va a requerir cirugía\?/ }));
  await expect(pregunta(page)).toHaveText("¿Va a requerir cirugía?");
  await m.toca(opcion(page, /^Sí, se va a operar/));
  // Queda para cirugía: «¿Requiere material de osteosíntesis?» (0968), un toque más.
  await materialSiLoPide(page);
  await expect(resultado(page)).toHaveText("Entra al protocolo prequirúrgico");
  expect(m.toques).toBeLessThanOrEqual(3);
  expect(psql(`select requiere_material from public.estancias where id = '${estanciaId}'`)).toBe(
    "f",
  );
  expect(await estancia(estanciaId)).toMatchObject({
    requiere_protocolo: true,
    estado: "recien_ingresado",
    cama_ajena: true,
  });
  const tipos = (await pendientesAbiertos(estanciaId)).map((p) => p.tipo);
  expect(tipos).toEqual(expect.arrayContaining(["ecg", "rx_lesion", "rx_torax"]));
  expect(tipos).not.toContain("preguntar_cirugia");
  expect(tipos).not.toContain("a_cargo_otro_servicio");
});

test("Programar sin pregunta: nace solo y se ve listo; «Algo lo detiene» material lo deja en Listos y piel lo saca hasta resolverse", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const a = { nombre: `Paciente Prueba Listo ${s.sufijo}` };
  const b = { nombre: `Paciente Prueba Detiene ${s.sufijo}` };
  const pa = await pacienteEn(s, { nombre: a.nombre, cama: "105", protocolo: true });
  const pb = await pacienteEn(s, { nombre: b.nombre, cama: "106", protocolo: true });
  expect((await pendientesAbiertos(pa.estanciaId)).map((p) => p.tipo)).not.toContain(
    "programar_cirugia",
  );
  await completarProtocolo(s, pa.estanciaId);
  await completarProtocolo(s, pb.estanciaId);
  const programarDe = async (id: string) =>
    (await pendientesAbiertos(id)).find((p) => p.tipo === "programar_cirugia");
  expect((await programarDe(pa.estanciaId))?.datos).toMatchObject({ condicion: "listo" });

  // Sin pregunta: la pantalla dice que está listo y por qué.
  await entrarComoResidente(page, s);
  const m = new Medidor(page);
  await m.fila(pa.estanciaId, a.nombre);
  await m.toca(page.getByRole("link", { name: /^Listo para programar/ }).first());
  const estado = page.locator("[data-estado-programar]");
  await expect(estado).toHaveAttribute("data-estado-programar", "listo", { timeout: 20_000 });
  await expect(estado).toContainText("Listo para programar");
  await expect(estado).toContainText(/VPO apto/);
  await expect(page.getByText(/completo y (el paciente )?es apto/)).toHaveCount(0);
  expect(m.toques, "ver que está listo").toBeLessThanOrEqual(2);

  // «Algo lo detiene» · Material: un toque, sigue en Listos con su leyenda.
  const nacio = (await programarDe(pb.estanciaId))?.creado_en;
  const n = new Medidor(page);
  await n.fila(pb.estanciaId, b.nombre);
  await n.toca(page.getByRole("link", { name: /^Listo para programar/ }).first());
  await n.toca(page.getByRole("button", { name: "Algo lo detiene" }));
  await expect(pregunta(page)).toHaveText("¿Qué lo detiene?");
  await n.toca(opcion(page, /^Material no disponible/));
  await expect(resultado(page)).toHaveText("Sigue en Listos para programar");
  expect(n.toques, "detener: material").toBeLessThanOrEqual(4);
  let abiertos = await pendientesAbiertos(pb.estanciaId);
  expect(abiertos.find((p) => p.tipo === "programar_cirugia")?.datos).toMatchObject({
    condicion: "listo",
  });
  const material = abiertos.find((p) => p.tipo === "material_osteosintesis");
  expect(material?.datos).toHaveProperty("detencion_id");
  expect(
    psql(`select motivo || '|' || (terminada_en is null) from public.programar_detenciones
           where estancia_id = '${pb.estanciaId}'`),
  ).toBe("material|true");

  // · Piel o infección: escribe qué se va a hacer; sale de Listos hasta que se resuelva.
  await page.goto(`/censo/${pb.estanciaId}/programar`);
  await page.waitForLoadState("load");
  await expect(page.locator("[data-estado-programar]")).toContainText(
    /Espera material · (hoy|1 d)/,
    {
      timeout: 20_000,
    },
  );
  const p = new Medidor(page);
  await p.toca(page.getByRole("button", { name: "Algo lo detiene" }));
  await p.toca(opcion(page, /^Piel o infección en el sitio/));
  await expect(pregunta(page)).toHaveText("¿Qué se va a hacer?");
  await p.escribe(actual(page).getByRole("textbox"), "Curación diaria de la flictena", "piel");
  await p.toca(embudo(page).getByRole("button", { name: "Guardar", exact: true }));
  await expect(resultado(page)).toHaveText("Sale de Listos");
  expect(p.toques, "detener: piel").toBeLessThanOrEqual(3);
  abiertos = await pendientesAbiertos(pb.estanciaId);
  const prog = abiertos.find((x) => x.tipo === "programar_cirugia");
  expect(prog?.datos).toMatchObject({ condicion: "le_falta" });
  expect(prog?.creado_en).toBe(nacio);
  const piel = abiertos.find(
    (x) => x.descripcion === "Piel o infección en el sitio: Curación diaria de la flictena",
  );
  expect(piel).toBeTruthy();

  // Al cerrarse su pendiente, vuelve solo a «listo» (y sin pregunta). Lo cierra un residente
  // diciendo cómo (0401: «Otro» con nota); se cierra en la base como lo haría la página.
  psql(`update public.pendientes set estado = 'resuelto', cerrado_en = now(), cierre_decision = 'hecho',
          cierre_nota = 'Piel sana' where id = '${piel!.id}'`);
  const otra = await programarDe(pb.estanciaId);
  expect(otra?.datos).toMatchObject({ condicion: "listo" });
  expect(otra?.creado_en).toBe(nacio);
  expect(
    psql(`select string_agg(motivo || ':' || coalesce(terminada_nota, 'viva'), ',' order by creado_en)
            from public.programar_detenciones where estancia_id = '${pb.estanciaId}'`),
  ).toBe("material:viva,piel_infeccion:Se resolvió su pendiente");
  await page.goto(`/censo/${pb.estanciaId}/programar`);
  await page.waitForLoadState("load");
  await expect(page.locator("[data-estado-programar]")).toHaveAttribute(
    "data-estado-programar",
    "listo",
    { timeout: 20_000 },
  );
});
