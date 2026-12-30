import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { avisoVisto } from "./apoyo/avisos";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { camasDelCatalogo, pacienteEn } from "./apoyo/salidas";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * «Completar protocolo» entre dos personas: lo que otra capturó se dice y no se pisa sin verlo; lo contestado sigue ahí y con
 * otro toque se guarda. Si nadie cambió nada, se guarda a la primera. Contra el Supabase local y con datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
test.use({ viewport: { width: 1280, height: 900 }, actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const T = { timeout: 20_000 };
const NO_SE_GUARDO = "No se guardó nada";

const pantalla = (page: Page) => page.locator("main").locator("visible=true").first();
const paso = (page: Page) =>
  page.locator("[data-paso]:not([data-saliente])").locator("visible=true").first();
const pregunta = (page: Page) => paso(page).locator("[data-pregunta]");
const aviso = (page: Page, dato?: string) =>
  paso(page).locator(dato ? `[data-cambio="${dato}"]` : "[data-cambio]");
const guardar = (page: Page) => page.locator("#f-confirm").click();
const guardado = (page: Page) => page.waitForURL(/\/censo\/ingresar\/listo/, T);

async function armar() {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["301"]);
  const { estanciaId: id } = await pacienteEn(s, {
    nombre: `Paciente Prueba Protocolo ${s.sufijo}`,
    cama: "301",
    protocolo: true,
    ingresoHaceHoras: 20,
  });
  const c = await dispositivoDe(s.servicioId, s.medicos[1].nombre);
  /** Desde otro equipo, otra persona. */
  const otra = async (fn: string, datos: object) => {
    const { error } = await c.schema("app").rpc(fn as never, datos as never);
    expect(error, fn).toBeNull();
  };
  const mias = (tabla: "valoraciones" | "laboratorios", mas = "") =>
    Number(
      psql(`select count(*) from public.${tabla} x join public.personal p on p.id = x.capturado_por
             where x.estancia_id = '${id}' and p.nombre_completo = '${s.residente}' ${mas}`),
    );
  const abierto = (tipo: string) =>
    psql(
      `select coalesce(max(id::text), '') from public.pendientes where estancia_id = '${id}' and tipo = '${tipo}' and estado = 'abierto'`,
    );
  return { s, id, otra, mias, abierto };
}
type Datos = Awaited<ReturnType<typeof armar>>;

type Que = "labs" | "ecg" | "tele" | "vpo" | "vpa";
/** Recorre el embudo contestando solo `que`; lo demás, «Aún no». Termina en «Revisa y guarda». */
async function contestar(page: Page, que: Que | "tomados") {
  await esperarHidratacion(paso(page).getByRole("button").first());
  if (que === "labs") {
    await paso(page).getByRole("radio", { name: "Hoy", exact: true }).click();
    await paso(page).locator('input[data-bateria-campo="hb"]').fill("9.4");
    await page.locator("#f-ok").click();
  } else await page.locator(que === "tomados" ? "#o-pl-tomados" : "#o-pl-pedir").click();
  for (const k of ["ecg", "rxLesion", "tele"])
    await page.locator(`#o-${k}-${k === que ? "si" : "no"}`).click();
  for (const k of ["vpo", "vpa"])
    await page.locator(`#o-${k}-${k === que ? "apto" : "pedir"}`).click();
  await expect(pregunta(page)).toHaveText("Revisa y guarda");
}

interface Caso {
  que: Que;
  cambiar: (d: Datos) => Promise<void>;
  dato: string;
  dice: string;
  /** El renglón de lo contestado, que sigue a la vista. */
  sigue: [string, string];
  /** ¿Cuántas quedaron capturadas por quien retomó? null: no se cuenta (su pendiente ya estaba cerrado). */
  mias: ((d: Datos) => number) | null;
}
const resolver = (tipo: string) => (d: Datos) =>
  d.otra("fn_resolver_pendiente", { p_pendiente: d.abierto(tipo) });
const CASOS: Caso[] = [
  {
    que: "vpo",
    cambiar: (d) =>
      d.otra("fn_capturar_valoracion", {
        p_estancia: d.id,
        p_tipo: "vpo",
        p_resultado: "apto_con_recomendaciones",
        p_nota: "Control de glucosa, anotó la segunda",
      }),
    dato: "vpo",
    dice: "Ahora: Apto con recomendaciones · Control de glucosa, anotó la segunda",
    sigue: ["#s-vpo", "Apto"],
    mias: (d) => d.mias("valoraciones"),
  },
  {
    // «No apta» deja abierto el pendiente: la base sola no lo nota.
    que: "vpa",
    cambiar: (d) =>
      d.otra("fn_valoracion_no_apta", {
        p_pendiente: d.abierto("vpa"),
        p_motivo: "Tos, anotó la segunda",
        p_siguiente: "no_candidato",
      }),
    dato: "vpa",
    dice: "Ahora: No apto · Tos, anotó la segunda",
    sigue: ["#s-vpa", "Apto"],
    mias: (d) => d.mias("valoraciones"),
  },
  {
    que: "labs",
    cambiar: (d) =>
      d.otra("fn_capturar_bateria", {
        p_estancia: d.id,
        p_tomado_en: new Date(Date.now() - 3_600_000).toISOString(),
        p_clave_idempotencia: randomUUID(),
        p_fijos: { hb: 13.1, tp_seg: 12, plaquetas: 210000 },
      }),
    dato: "labs",
    dice: "Ahora: Hb 13.1 · TP 12 · Plaquetas 210,000",
    sigue: ["#s-hb", "9.4"],
    mias: (d) => d.mias("laboratorios"),
  },
  {
    que: "ecg",
    cambiar: resolver("ecg"),
    dato: "estudios",
    dice: "Ahora: faltan",
    sigue: ["#s-ecg", "Ya está"],
    mias: null,
  },
  {
    que: "tele",
    cambiar: resolver("rx_torax"),
    dato: "estudios",
    dice: "Ahora: faltan",
    sigue: ["#s-tele", "Ya está"],
    mias: null,
  },
];

async function empezar(page: Page, que: Que | "tomados") {
  const d = await armar();
  await entrarComoResidente(page, d.s);
  await page.goto(`/censo/${d.id}/protocolo`);
  await contestar(page, que);
  await page.waitForTimeout(600); // el borrador se guarda 250 ms después
  return d;
}
async function retomar(page: Page) {
  await page.reload();
  await expect(pregunta(page)).toHaveText("Revisa y guarda", T);
  await esperarHidratacion(page.locator("#f-confirm"));
}

for (const c of CASOS) {
  const rechaza = async (page: Page, d: Datos) => {
    await expect(paso(page).getByText(NO_SE_GUARDO)).toBeInViewport({ ratio: 1, ...T });
    if (c.mias) expect(c.mias(d)).toBe(0);
    await expect(aviso(page, c.dato)).toContainText(c.dice, T);
    await expect(page.locator(c.sigue[0])).toContainText(c.sigue[1]);
    // Otro toque: se guarda lo suyo.
    await avisoVisto(page);
    await guardar(page);
    await guardado(page);
    if (c.mias) expect(c.mias(d)).toBe(1);
  };

  test(`${c.que}: al retomar dice lo que cambió otra persona y no lo pisa; con otro toque, guarda`, async ({
    page,
  }) => {
    const d = await empezar(page, c.que);
    await c.cambiar(d);
    await retomar(page);
    await expect(aviso(page, c.dato)).toContainText(c.dice, T);
    await expect(page.locator(c.sigue[0])).toContainText(c.sigue[1]);
    if (process.env.CAPTURAS_BORRADOR)
      await page.screenshot({ path: `${process.env.CAPTURAS_BORRADOR}/proto-${c.que}.png` });
    await guardar(page);
    await rechaza(page, d);
  });

  test(`${c.que}: cambia después de retomar, con la pantalla abierta: tampoco se pisa`, async ({
    page,
  }) => {
    const d = await empezar(page, c.que);
    await retomar(page);
    await c.cambiar(d);
    await guardar(page);
    await rechaza(page, d);
  });

  test(`${c.que}: al retomar sin cambios, guarda a la primera y sin aviso`, async ({ page }) => {
    const d = await empezar(page, c.que);
    await retomar(page);
    await expect(aviso(page)).toHaveCount(0);
    await guardar(page);
    await guardado(page);
    if (c.mias) expect(c.mias(d)).toBe(1);
    else expect(d.abierto(c.que === "ecg" ? "ecg" : "rx_torax")).toBe("");
  });
}

test("un borrador que no dice qué se veía avisa", async ({ page }) => {
  const d = await empezar(page, "vpo");
  await page.addInitScript(() => {
    for (const k of Object.keys(sessionStorage)) {
      if (!k.includes("protocolo")) continue;
      const lista = JSON.parse(sessionStorage.getItem(k) ?? "[]");
      for (const b of lista) {
        delete b.datos.vigente;
        delete b.datos.labsQueFaltaban;
      }
      sessionStorage.setItem(k, JSON.stringify(lista));
    }
  });
  await retomar(page);
  await guardar(page);
  await expect(pantalla(page)).toContainText("No se sabe si algo del paciente cambió", T);
  expect(d.mias("valoraciones")).toBe(0);
  await avisoVisto(page);
  await guardar(page);
  await guardado(page);
  expect(d.mias("valoraciones")).toBe(1);
});

test("si no se pudo leer cómo está ahora, lo dice y no guarda", async ({ page, context }) => {
  const d = await empezar(page, "vpo");
  await retomar(page);
  const envios: string[] = [];
  page.on("request", (r) => {
    if (r.headers()["next-action"]) envios.push(r.url());
  });
  await context.setOffline(true);
  await guardar(page);
  await expect(pantalla(page)).toContainText("No se pudo leer cómo está ahora", T);
  expect(envios).toHaveLength(0);
  await context.setOffline(false);
  await page.waitForTimeout(1_000);
  await guardar(page);
  await guardado(page);
  expect(d.mias("valoraciones")).toBe(1);
});

test("otra persona lo completa todo: lo contestado sigue para decidir, y con «Aún no» queda completo", async ({
  page,
}) => {
  const d = await empezar(page, "vpo");
  await CASOS.find((c) => c.que === "labs")!.cambiar(d);
  for (const t of ["ecg", "rx_lesion", "rx_torax"]) await resolver(t)(d);
  for (const tipo of ["vpo", "vpa"])
    await d.otra("fn_capturar_valoracion", {
      p_estancia: d.id,
      p_tipo: tipo,
      p_resultado: "apto_con_recomendaciones",
      p_nota: "Ayuno, anotó la segunda",
    });
  await retomar(page);
  await expect(aviso(page, "vpo")).toContainText("Ayuno, anotó la segunda", T);
  await expect(page.locator("#s-vpo")).toContainText("Apto");
  await guardar(page);
  await expect(pantalla(page)).toContainText(NO_SE_GUARDO, T);
  await page.locator("#s-vpo").click();
  await page.locator("#o-vpo-pedir").click();
  await expect(pantalla(page)).toContainText("Protocolo completo", T);
  expect(d.mias("valoraciones")).toBe(0);
});

test.describe("desde el pendiente, en la ficha", () => {
  const abrir = async (page: Page) => {
    const d = await armar();
    // Recién ingresado está por pedir: ya pedida, su círculo abre la hoja que la contesta.
    await d.otra("fn_pendiente_solicitar", { p_pendiente: d.abierto("vpo") });
    await entrarComoResidente(page, d.s);
    await page.goto(`/censo/${d.id}`);
    const leida = page.waitForResponse((r) => r.url().includes("/api/censo/vigente"), T);
    await page
      .getByRole("button", { name: /^Cerrar: .*VPO/ })
      .first()
      .click();
    const hoja = page.locator("dialog[open]", { has: page.locator("[data-hoja-cierre]") });
    await expect(hoja).toBeVisible(T);
    return { d, leida, hoja, apto: hoja.getByRole("button", { name: "Apto", exact: true }) };
  };

  test("«Apto» guarda en un toque si nadie contestó", async ({ page }) => {
    const { d, apto, hoja } = await abrir(page);
    await apto.click();
    await expect(hoja).toBeHidden(T);
    expect(d.mias("valoraciones")).toBe(1);
  });

  test("un «No apto» del mismo instante se dice y no queda tapado", async ({ page }) => {
    const { d, leida, hoja, apto } = await abrir(page);
    await leida;
    await d.otra("fn_capturar_valoracion", {
      p_estancia: d.id,
      p_tipo: "vpo",
      p_resultado: "no_apto",
      p_nota: "Tos, anotó la segunda",
    });
    await apto.click();
    await expect(hoja).toContainText("No se guardó nada", T);
    await expect(hoja).toContainText("Última VPO: No apto · Tos, anotó la segunda", T);
    expect(d.mias("valoraciones")).toBe(0);
    await page.waitForTimeout(1_200);
    await apto.click();
    await expect(hoja).toBeHidden(T);
    expect(d.mias("valoraciones")).toBe(1);
  });
});

/**
 * El cambio entra DESPUÉS de la lectura previa y ANTES del guardado: solo la base puede verlo (1502). Se detiene el guardado ya
 * enviado, la otra persona captura lo suyo y se suelta.
 */
const foto = (id: string) =>
  psql(
    `select md5(concat(${[
      "pendientes",
      "pendiente_solicitudes",
      "valoraciones",
      "laboratorios",
      "baterias_laboratorio",
    ]
      .map(
        (t) =>
          `(select string_agg(x::text, '' order by x.id) from public.${t} x where x.estancia_id = '${id}')`,
      )
      .join(", ")}))`,
  );
const solicitar = (tipo: string) => (d: Datos) =>
  d.otra("fn_pendiente_solicitar", { p_pendiente: d.abierto(tipo) });
const noApto = (tipo: "vpo" | "vpa") => (d: Datos) =>
  d.otra("fn_capturar_valoracion", {
    p_estancia: d.id,
    p_tipo: tipo,
    p_resultado: "no_apto",
    p_nota: "Tos, anotó la segunda",
  });
const AL_INSTANTE: {
  nombre: string;
  que: Que | "tomados";
  cambiar: (d: Datos) => Promise<void>;
  dato: string;
  dice: string;
  quedo: (d: Datos) => string | number;
  antes: (d: Datos) => string | number;
  queda: string | number;
}[] = [
  {
    nombre: "la VPO: un «No apto» no queda tapado",
    que: "vpo",
    cambiar: noApto("vpo"),
    dato: "vpo",
    dice: "Ahora: No apto · Tos, anotó la segunda",
    quedo: (d) => d.mias("valoraciones"),
    antes: () => 0,
    queda: 1,
  },
  {
    nombre: "la VPA: un «No apto» no queda tapado",
    que: "vpa",
    cambiar: noApto("vpa"),
    dato: "vpa",
    dice: "Ahora: No apto · Tos, anotó la segunda",
    quedo: (d) => d.mias("valoraciones"),
    antes: () => 0,
    queda: 1,
  },
  {
    nombre: "laboratorios: otra toma",
    que: "labs",
    cambiar: CASOS.find((c) => c.que === "labs")!.cambiar,
    dato: "labs",
    dice: "Ahora: Hb 13.1",
    quedo: (d) => d.mias("laboratorios"),
    antes: () => 0,
    queda: 1,
  },
  {
    nombre: "«Se tomaron»: apenas los pidieron, y no se cierran",
    que: "tomados",
    cambiar: solicitar("labs_prequirurgicos"),
    dato: "labs",
    dice: "Ahora: ya se pidieron",
    quedo: (d) => d.abierto("labs_prequirurgicos"),
    antes: (d) => d.abierto("labs_prequirurgicos"),
    queda: "",
  },
  {
    nombre: "electrocardiograma: apenas lo pidieron, y no se cierra",
    que: "ecg",
    cambiar: solicitar("ecg"),
    dato: "estudios",
    dice: "(ya se pidió)",
    quedo: (d) => d.abierto("ecg"),
    antes: (d) => d.abierto("ecg"),
    queda: "",
  },
];
for (const c of AL_INSTANTE)
  test(`entre la lectura y el guardado · ${c.nombre}`, async ({ page }) => {
    const d = await empezar(page, c.que);
    let leyo = false;
    let antes: string | null = null;
    page.on("response", (r) => {
      if (r.url().includes("/api/censo/vigente")) leyo = true;
    });
    await page.route("**/censo/**", async (ruta) => {
      const r = ruta.request();
      if (antes !== null || r.method() !== "POST" || !r.headers()["next-action"] || !leyo)
        return ruta.continue();
      antes = "";
      await c.cambiar(d);
      antes = foto(d.id);
      await ruta.continue();
    });
    const abierto = c.antes(d);
    await guardar(page);
    await expect(paso(page).getByText(NO_SE_GUARDO)).toBeInViewport({ ratio: 1, ...T });
    expect(antes, "el cambio entró entre la lectura y el guardado").toMatch(/^[0-9a-f]{32}$/);
    expect(foto(d.id)).toBe(antes);
    expect(c.quedo(d)).toBe(abierto);
    await expect(aviso(page, c.dato)).toContainText(c.dice, T);
    await expect(pregunta(page)).toHaveText("Revisa y guarda");
    // Ya visto, el siguiente toque sí guarda.
    await avisoVisto(page);
    await guardar(page);
    await guardado(page);
    expect(c.quedo(d)).toBe(c.queda);
  });
