import { releeLaPagina, rutaAparte } from "./apoyo/red";
import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { oirAvisos } from "./apoyo/avisos-del-canal";
import {
  abrirCola,
  abrirSemana,
  arrastrarRaton,
  clienteJefe,
  entrarJefe,
  nssFicticio,
  sembrarMiServicio,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { cajaVisible } from "./apoyo/caja-visible";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  haySupabase,
  ipDePrueba,
  POR_CAMBIOS,
  leerPorCambios,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";

/**
 * «Mi servicio» no se relee con lo que solo es de Piso (un paciente que no se opera), pero sí con lo
 * de un paciente que sale o puede salir ahí; y quien guarda lee una sola vez. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.describe.configure({ mode: "serial" });

let e: Escenario;
test.beforeAll(async () => {
  e = await sembrarMiServicio();
  // Las tareas de cada minuto tocan por primera vez a la unidad recién sembrada (la junta y la copia de la
  // programación de ayer) y avisan: es un cambio de verdad y la pantalla relee. Se adelantan aquí para que
  // no caigan mientras se cuentan lecturas.
  psql(`select app.colegiada_al_dia('${e.unidadId}', now())`);
  psql("select app.guardar_programaciones()");
});

type Cliente = Awaited<ReturnType<typeof clienteJefe>>;

async function ingresar(d: Cliente, nombre: string, cama: string, protocolo: boolean) {
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S82.6",
    p_diagnostico_texto: "Fractura de tobillo, Weber B",
    p_lado: "izquierdo",
    p_cama: cama,
    p_requiere_protocolo: protocolo,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  return (data as { estancia_id: string }).estancia_id;
}

async function pendiente(
  d: Cliente,
  estancia: string,
  texto: string,
  deQuirofano: Record<string, unknown> = {},
) {
  const r = await d.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: estancia,
    p_tipo: "otro",
    p_descripcion: texto,
    ...deQuirofano,
  } as never);
  if (r.error) throw new Error(`pendiente: ${r.error.message}`);
}

/** Uno que Quirófano sí enseña: detiene la cirugía. */
const interconsulta = (d: Cliente, estancia: string, servicio: string) =>
  pendiente(d, estancia, `Valoración de ${servicio}`, {
    p_tipo: "interconsulta",
    p_datos: { escrito: true, servicio, ambito: "dentro" },
  });

/** Lecturas de la página (`router.refresh` o `releerPantalla`) y relecturas del tablero, completas (`releerMs`) o solo de unos. */
function contar(page: Page) {
  const n = { lecturas: 0, relecturas: 0 };
  page.on("request", (r) => {
    const h = r.headers();
    if (
      r.method() === "POST" &&
      h["next-action"] &&
      /"rango":.*"programa":/.test(r.postData() ?? "")
    )
      n.relecturas += 1;
    // La de solo quienes cambiaron también cuenta: un cambio, una lectura.
    if (rutaAparte("miServicioDeUnos").test(r.url())) n.relecturas += 1;
  });
  page.on("response", (r) => {
    if (releeLaPagina(r, "/quirofano")) n.lecturas += 1;
  });
  return n;
}

async function abrir(browser: Browser) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  const n = contar(page);
  const avisos = oirAvisos(page);
  await entrarJefe(page, e.j);
  await abrirSemana(page, e);
  await esperarHidratacion(page.locator("[data-ms-tira-cola='externa']"));
  // La comparación de la entrada termina antes de contar.
  await page.waitForTimeout(3_000);
  n.lecturas = n.relecturas = avisos.length = 0;
  return { ctx, page, n, avisos };
}

test("lo de un paciente que no se opera no relee; lo de uno en protocolo, sí", async ({
  browser,
}) => {
  const d = await clienteJefe(e.j);
  const s = Math.random().toString(16).slice(2, 6);
  const solo = await ingresar(d, `Piso Prueba Solo ${s}`, "341", false);
  const protocolo = await ingresar(d, `Piso Prueba Protocolo ${s}`, "342", true);
  const { ctx, page, n, avisos } = await abrir(browser);
  const dePiso = (estancia: string) =>
    expect.objectContaining({
      tema: expect.stringMatching(`^(en-vivo|cambios:servicio):${e.servicioId}$`),
      estancia,
    });

  await pendiente(d, solo, "Hablar con el familiar");
  await expect(() => expect(avisos).toContainEqual(dePiso(solo))).toPass({ timeout: 10_000 });
  await page.waitForTimeout(3_000);
  expect(n).toEqual({ lecturas: 0, relecturas: 0 });

  await interconsulta(d, protocolo, "Medicina interna");
  await expect(() => expect(n.lecturas + n.relecturas).toBeGreaterThan(0)).toPass({
    timeout: 10_000,
  });
  await ctx.close();
});

test("quien acomoda la cola relee una sola vez, sin recargar la página", async ({ browser }) => {
  const { ctx, page, n, avisos } = await abrir(browser);
  await abrirCola(page, "externa");
  await page.locator("[data-ms-acomodar-boton]").click();
  const filas = page.locator("[data-ms-cola-item]:visible");
  const g = await arrastrarRaton(page, filas.last(), () => filas.first());
  const b = await cajaVisible(filas.first());
  await page.mouse.move(b.x + b.width / 2, b.y + 5, { steps: 4 });
  await expect(filas.first()).toHaveAttribute("data-ms-lado", "antes");
  n.lecturas = n.relecturas = avisos.length = 0;
  await g.soltar();
  await expect(page.locator("[data-ms-orden='sugerido']")).toHaveText("A mano");
  // Le llega el aviso de Quirófano de lo que acaba de guardar, y no relee otra vez.
  await expect(() =>
    expect(avisos).toContainEqual(
      expect.objectContaining({
        tema: expect.stringMatching(
          // El orden de la cola es solo del servicio: con el registro de cambios no avisa a los demás.
          `^(quirofano:${e.unidadId}|cambios:servicio:${e.servicioId})$`,
        ),
        por: e.jefePersonal,
      }),
    ),
  ).toPass({ timeout: 10_000 });
  await page.waitForTimeout(3_000);
  expect(n).toEqual({ lecturas: 0, relecturas: 1 });
  await ctx.close();
});

test("con el registro de cambios: un cambio, una lectura; y el interruptor se mueve con la pantalla abierta", async ({
  browser,
}) => {
  const d = await clienteJefe(e.j);
  const s = Math.random().toString(16).slice(2, 6);
  const solo = await ingresar(d, `Piso Prueba Ajeno ${s}`, "343", false);
  const suyo = await ingresar(d, `Piso Prueba Propio ${s}`, "344", true);
  const mover = (activo: boolean) => leerPorCambios(e.servicioId, activo, ["piso", "quirofano"]);
  mover(true);
  try {
    const { ctx, page, n } = await abrir(browser);
    const total = () => n.lecturas + n.relecturas;
    await pendiente(d, solo, "Hablar con el familiar");
    await page.waitForTimeout(4_000);
    expect(total(), "lo de quien no sale ahí no la relee").toBe(0);
    await pendiente(d, suyo, "Pedir el consentimiento");
    await page.waitForTimeout(4_000);
    expect(total(), "lo que no enseña, aunque sea de los suyos, tampoco").toBe(0);
    await interconsulta(d, suyo, "Medicina interna");
    await expect(() => expect(total()).toBeGreaterThan(0)).toPass({ timeout: 5_000 });
    await page.waitForTimeout(4_000);
    expect(total(), "el marco del piso no la repite").toBe(1);
    // Apagado y encendido otra vez, sin recargar: lo que pasa sigue llegando.
    for (const [activo, servicios] of [
      [false, ["Cardiología", "Nefrología"]],
      [true, ["Neurología", "Neumología"]],
    ] as const) {
      mover(activo);
      for (const servicio of servicios) {
        const antes = total();
        await interconsulta(d, suyo, servicio);
        await expect(() => expect(total()).toBeGreaterThan(antes)).toPass({ timeout: 10_000 });
        await page.waitForTimeout(4_000);
      }
    }
    await ctx.close();
  } finally {
    mover(POR_CAMBIOS);
  }
});
