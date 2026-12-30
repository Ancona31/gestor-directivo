import { expect, test, type Page } from "@playwright/test";
import { avisoVisto } from "./apoyo/avisos";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { camasDelCatalogo, pacienteEn, type OpcionesPaciente } from "./apoyo/salidas";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Un embudo a medias que se retoma tras recargar, en los que la base no compara al guardar: si otra persona cambió algo, se dice
 * qué hay ahora, lo escrito sigue ahí y no se guarda sobre lo que no se vio; con otro toque, sí. Si nadie cambió nada, se guarda
 * como siempre. Contra el Supabase local y con datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
test.use({ viewport: { width: 1280, height: 900 }, actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const T = { timeout: 20_000 };

const pantalla = (page: Page) => page.locator("main").locator("visible=true").first();
const paso = (page: Page) =>
  page.locator("[data-paso]:not([data-saliente])").locator("visible=true").first();
const pregunta = (page: Page) => paso(page).locator("[data-pregunta]");
/** El aviso de la pantalla que se ve: la que se va deslizando también lo trae. */
const aviso = (page: Page, dato?: string) =>
  paso(page).locator(dato ? `[data-cambio="${dato}"]` : "[data-cambio]");
const toca = (page: Page, n: string | RegExp) =>
  paso(page).getByRole("button", { name: n }).first().click();
const boton = (page: Page, n: RegExp) =>
  page.getByRole("button", { name: n }).locator("visible=true").last();
const seguir = (page: Page) => page.locator("#f-ok").filter({ visible: true }).first().click();
const campo = (page: Page) =>
  page.getByLabel("Motivo", { exact: true }).locator("visible=true").first();

async function armar(o: Partial<OpcionesPaciente>) {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["301", "355"]);
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Retoma ${s.sufijo}`,
    cama: "301",
    ingresoHaceHoras: 72,
    ...o,
  });
  const c = await dispositivoDe(s.servicioId, s.medicos[1].nombre);
  /** Desde otro equipo, otra persona. */
  const otra = async (fn: string, datos: object) => {
    const { data, error } = await c.schema("app").rpc(fn as never, datos as never);
    expect(error, fn).toBeNull();
    return data as unknown;
  };
  return { s, id: estanciaId, otra };
}
type Datos = Awaited<ReturnType<typeof armar>>;
const estancia = (id: string, columna: string) =>
  psql(`select coalesce(${columna}::text, '') from public.estancias where id = '${id}'`);
const abierto = (id: string, tipo: string) =>
  psql(
    `select id from public.pendientes where estancia_id = '${id}' and tipo = '${tipo}' and estado = 'abierto' order by creado_en limit 1`,
  );

interface Caso {
  nombre: string;
  paciente: Partial<OpcionesPaciente>;
  preparar?: (d: Datos) => Promise<void>;
  ruta: (d: Datos) => string;
  /** Lo que se contesta antes de recargar, y cómo se ve que sigue ahí. */
  aMedias: (page: Page) => Promise<void>;
  sigue: (page: Page) => Promise<void>;
  /** Lo que falta por contestar, hasta antes del toque que guarda, y ese toque. */
  terminar?: (page: Page) => Promise<void>;
  guardar: (page: Page) => Promise<void>;
  /** Lo que hace la otra persona, y lo que se dice de eso. */
  cambiar: (d: Datos) => Promise<unknown>;
  dato: string;
  dice: string;
  /** ¿Se guardó lo de quien retomó? */
  quedo: (d: Datos) => boolean;
  /** Con lo que cambió, lo precargado se vuelve a preguntar. */
  rehacer?: (page: Page) => Promise<void>;
}
const FIEBRE = { p_estado: "en_evolucion", p_motivo: "Fiebre, anotó la segunda" };
const vueltas = (d: Datos) =>
  psql(
    `select coalesce(string_agg(motivo, ',' order by orden), '') from public.valoracion_vueltas where estancia_id = '${d.id}' and anulada_en is null`,
  );

const CASOS: Caso[] = [
  {
    nombre: "grave",
    paciente: {},
    ruta: (d) => `/censo/${d.id}/grave`,
    aMedias: async (page) => {
      await toca(page, "Otro motivo");
      await campo(page).fill("Motivo de la primera");
    },
    sigue: (page) => expect(campo(page)).toHaveValue("Motivo de la primera", T),
    guardar: (page) => boton(page, /^Guardar/).click(),
    cambiar: (d) =>
      d.otra("fn_marcar_grave", {
        p_estancia: d.id,
        p_grave: true,
        p_motivo: "Motivo de la segunda",
      }),
    dato: "grave",
    dice: "Ahora: Grave: Motivo de la segunda",
    quedo: (d) => estancia(d.id, "grave_motivo") === "Motivo de la primera",
  },
  {
    nombre: "egreso",
    paciente: { estado: "listo_para_alta", pendientes: ["curacion"] },
    ruta: (d) => `/censo/${d.id}/egreso`,
    aMedias: async (page) => {
      await toca(page, "Por sus medios");
      await expect(pregunta(page)).toHaveText("Tiene 1 pendiente abierto");
    },
    sigue: (page) => expect(pregunta(page)).toHaveText("Tiene 1 pendiente abierto", T),
    // «Alta» venía puesta porque estaba listo: ya no lo está, y se pregunta. Lo contestado sigue.
    rehacer: async (page) => {
      await expect(pregunta(page)).toHaveText("¿Cómo egresa?", T);
      await toca(page, /^Alta(?! vol)/);
      await expect(
        paso(page).getByRole("button", { name: "Por sus medios" }).first(),
      ).toHaveAttribute("aria-pressed", "true");
      await toca(page, "Por sus medios");
      await toca(page, "Ya no aplican");
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
    },
    guardar: async (page) => {
      if ((await pregunta(page).innerText()).startsWith("Tiene")) await toca(page, "Ya no aplican");
      else await boton(page, /^Egresar/).click();
    },
    cambiar: (d) => d.otra("fn_cambiar_estado", { p_estancia: d.id, ...FIEBRE }),
    dato: "estado",
    dice: "Ahora: En evolución · Fiebre, anotó la segunda",
    quedo: (d) => estancia(d.id, "egreso_tipo") === "alta",
  },
  {
    nombre: "otro servicio",
    paciente: {},
    ruta: (d) => `/censo/${d.id}/otro-servicio`,
    aMedias: async (page) => {
      await toca(page, /^Manejo conjunto/);
      await toca(page, /^Medicina interna/i);
      await expect(pregunta(page)).toHaveText("¿Por qué?");
    },
    sigue: (page) => expect(pregunta(page)).toHaveText("¿Por qué?", T),
    terminar: async (page) => {
      await toca(page, "Otro motivo");
      await campo(page).fill("Motivo de la primera");
      await seguir(page);
      await expect(pregunta(page)).toHaveText("¿Y su cama?");
      await toca(page, /./);
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
    },
    guardar: (page) => boton(page, /^Guardar/).click(),
    cambiar: (d) =>
      d.otra("fn_a_cargo_otro_servicio", {
        p_estancia: d.id,
        p_motivo: "Motivo de la segunda",
        p_servicio: "Cardiología",
      }),
    dato: "estado",
    dice: "Manejo conjunto con Cardiología: Motivo de la segunda",
    quedo: (d) => estancia(d.id, "estado_motivo").includes("Medicina interna"),
  },
  {
    nombre: "actualizar",
    paciente: { protocolo: true, estado: "en_evolucion", motivo: "Vigilancia" },
    ruta: (d) => `/censo/${d.id}/actualizar`,
    aMedias: async (page) => {
      await toca(page, /^Ya puede irse/);
      await expect(pregunta(page)).toHaveText("¿Por qué se va sin operarse?");
    },
    sigue: (page) => expect(pregunta(page)).toHaveText("¿Por qué se va sin operarse?", T),
    guardar: (page) => toca(page, /^Manejo conservador/),
    // Sin tocar su estado: solo se ve en la actualización de hoy.
    cambiar: (d) =>
      d.otra("fn_actualizacion_diaria", {
        p_estancia: d.id,
        p_valor: "empeoro",
        p_nota: "Fiebre, anotó la segunda",
      }),
    dato: "hoy",
    dice: "Ahora: Empeoró · Fiebre, anotó la segunda",
    quedo: (d) => estancia(d.id, "estado") === "listo_para_alta",
  },
  {
    nombre: "valoración no apta",
    paciente: { protocolo: true },
    preparar: async (d) => {
      await d.otra("fn_pendiente_solicitar", { p_pendiente: abierto(d.id, "vpo") });
    },
    ruta: (d) => `/censo/${d.id}/valoracion?pendiente=${abierto(d.id, "vpo")}`,
    aMedias: async (page) => {
      await toca(page, /^Glucosa descontrolada/);
      await expect(pregunta(page)).toHaveText("¿Algún dato que lo complete?");
    },
    sigue: (page) => expect(pregunta(page)).toHaveText("¿Algún dato que lo complete?", T),
    terminar: async (page) => {
      await seguir(page);
      await toca(page, /^Pidió algo y vuelve a valorar/);
      await toca(page, /^Laboratorios/);
      await seguir(page);
      await toca(page, /^Glucosa central$/);
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
    },
    guardar: (page) => page.locator("#f-confirm").click(),
    cambiar: (d) =>
      d.otra("fn_valoracion_no_apta", {
        p_pendiente: abierto(d.id, "vpo"),
        p_motivo: "Anemia, anotó la segunda",
        p_siguiente: "no_candidato",
      }),
    dato: "valoracion",
    dice: "No apta · Anemia, anotó la segunda",
    quedo: (d) => vueltas(d).includes("Glucosa descontrolada"),
  },
  {
    nombre: "valoración, agregar lo que pidieron",
    paciente: { protocolo: true },
    preparar: async (d) => {
      await d.otra("fn_pendiente_solicitar", { p_pendiente: abierto(d.id, "vpo") });
    },
    ruta: (d) => `/censo/${d.id}/valoracion?pendiente=${abierto(d.id, "vpo")}&modo=agregar`,
    aMedias: async (page) => {
      await toca(page, /^Laboratorios/);
      await seguir(page);
      await expect(pregunta(page)).toHaveText("¿Qué laboratorios?");
    },
    sigue: (page) => expect(pregunta(page)).toHaveText("¿Qué laboratorios?", T),
    terminar: async (page) => {
      await toca(page, /^Glucosa central$/);
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
    },
    guardar: (page) => page.locator("#f-confirm").click(),
    cambiar: (d) =>
      d.otra("fn_agregar_pedido", {
        p_nodo: abierto(d.id, "vpo"),
        p_pedidos: [{ que: "interconsulta", texto: "Nefrología" }],
      }),
    dato: "pendientes",
    dice: "abiertos",
    quedo: (d) =>
      psql(
        `select count(*) from public.pendientes where estancia_id = '${d.id}' and tipo = 'lab_especial' and creado_por = (select id from public.personal where nombre_completo = '${d.s.residente}' and servicio_id = '${d.s.servicioId}')`,
      ) !== "0",
  },
];

/** Abre el embudo y contesta hasta la mitad. */
async function empezar(page: Page, c: Caso) {
  const d = await armar(c.paciente);
  await c.preparar?.(d);
  await entrarComoResidente(page, d.s);
  await page.goto(c.ruta(d));
  await esperarHidratacion(pantalla(page).getByRole("button").first());
  await c.aMedias(page);
  await page.waitForTimeout(500); // el borrador se guarda 200 ms después
  return d;
}
const NO_SE_GUARDO = "No se guardó nada";

for (const c of CASOS) {
  test(`${c.nombre}: al retomar avisa lo que cambió otra persona, no lo pisa, y se decide`, async ({
    page,
  }) => {
    const d = await empezar(page, c);
    await c.cambiar(d);
    await page.reload();
    if (!c.rehacer) await c.sigue(page);
    await expect(aviso(page, c.dato)).toContainText(c.dice, T);
    if (process.env.CAPTURAS_BORRADOR)
      await page.screenshot({
        path: `${process.env.CAPTURAS_BORRADOR}/${c.nombre.replace(/\W+/g, "-")}.png`,
      });
    if (c.rehacer) await c.rehacer(page);
    else await c.terminar?.(page);
    await c.guardar(page);
    await expect(pantalla(page)).toContainText(NO_SE_GUARDO, T);
    expect(c.quedo(d)).toBe(false);
    await expect(aviso(page, c.dato)).toContainText(c.dice);
    // Lo que contestó sigue: otro toque, y se guarda lo suyo.
    await avisoVisto(page);
    await c.guardar(page);
    await expect.poll(() => c.quedo(d), T).toBe(true);
  });

  test(`${c.nombre}: al retomar sin cambios, guarda a la primera y sin aviso`, async ({ page }) => {
    const d = await empezar(page, c);
    await page.reload();
    await c.sigue(page);
    await c.terminar?.(page);
    await expect(aviso(page)).toHaveCount(0);
    await c.guardar(page);
    await expect.poll(() => c.quedo(d), T).toBe(true);
  });

  test(`${c.nombre}: cambia después de retomar, con la pantalla abierta: tampoco se pisa`, async ({
    page,
  }) => {
    const d = await empezar(page, c);
    await page.reload();
    await c.sigue(page);
    await c.terminar?.(page);
    await c.cambiar(d);
    await c.guardar(page);
    await expect(pantalla(page)).toContainText(NO_SE_GUARDO, T);
    await expect(aviso(page, c.dato)).toContainText(c.dice, T);
    expect(c.quedo(d)).toBe(false);
  });

  test(`${c.nombre}: un borrador que no dice qué se veía avisa`, async ({ page }) => {
    const d = await empezar(page, c);
    await page.addInitScript(() => {
      for (const k of Object.keys(sessionStorage)) {
        if (!k.includes("borradores:salidas")) continue;
        const lista = JSON.parse(sessionStorage.getItem(k) ?? "[]");
        for (const b of lista) {
          delete b.datos.vigente;
          delete b.datos.precargado;
        }
        sessionStorage.setItem(k, JSON.stringify(lista));
      }
    });
    await page.reload();
    await c.sigue(page);
    await c.terminar?.(page);
    await c.guardar(page);
    await expect(pantalla(page)).toContainText("No se sabe si algo del paciente cambió", T);
    expect(c.quedo(d)).toBe(false);
  });

  test(`${c.nombre}: si no se pudo leer cómo está ahora, lo dice y no guarda`, async ({
    page,
    context,
  }) => {
    const d = await empezar(page, c);
    await page.reload();
    await c.sigue(page);
    await c.terminar?.(page);
    const envios: string[] = [];
    page.on("request", (r) => {
      if (r.headers()["next-action"]) envios.push(r.url());
    });
    await context.setOffline(true);
    await c.guardar(page);
    await expect(pantalla(page)).toContainText("No se pudo leer cómo está ahora", T);
    // Solo se intentó leer: el guardado ni salió.
    expect(envios).toHaveLength(0);
    await context.setOffline(false);
    expect(c.quedo(d)).toBe(false);
    await page.waitForTimeout(1_000);
    await c.guardar(page);
    await expect.poll(() => c.quedo(d), T).toBe(true);
  });
}

test("interconsulta que otra persona contesta mientras tanto: no se contesta dos veces", async ({
  page,
}) => {
  const d = await armar({ protocolo: true });
  const vpo = abierto(d.id, "vpo");
  await d.otra("fn_pendiente_solicitar", { p_pendiente: vpo });
  await d.otra("fn_valoracion_no_apta", {
    p_pendiente: vpo,
    p_motivo: "Tos en estudio",
    p_siguiente: "revalora",
    p_pedidos: [{ que: "interconsulta", texto: "Neumología", valora: true }],
  });
  const inter = abierto(d.id, "interconsulta");
  await d.otra("fn_pendiente_solicitar", { p_pendiente: inter });
  await entrarComoResidente(page, d.s);
  await page.goto(`/censo/${d.id}/valoracion?pendiente=${inter}`);
  await expect(pregunta(page)).toHaveText("¿Qué contestó Neumología?", T);
  await esperarHidratacion(pantalla(page).getByRole("button").first());
  await toca(page, /^Pidió algo y vuelve a valorar/);
  await toca(page, /^Laboratorios/);
  await seguir(page);
  await toca(page, /^Glucosa central$/);
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await d.otra("fn_contestar_interconsulta", {
    p_pendiente: inter,
    p_respuesta: "sin_pendientes",
    p_texto: "Sin contraindicación",
  });
  const antes = vueltas(d);
  await page.locator("#f-confirm").click();
  await expect(page.getByText("Ya no está abierta").locator("visible=true")).toBeVisible(T);
  expect(vueltas(d)).toBe(antes);
});

test("egreso: «Ya no aplican» no se lleva un pendiente que otra persona agregó mientras tanto", async ({
  page,
}) => {
  const d = await armar({ estado: "listo_para_alta", pendientes: ["curacion"] });
  await entrarComoResidente(page, d.s);
  await page.goto(`/censo/${d.id}/egreso`);
  await esperarHidratacion(pantalla(page).getByRole("button").first());
  await toca(page, "Por sus medios");
  await expect(pregunta(page)).toHaveText("Tiene 1 pendiente abierto");
  await d.otra("fn_crear_pendiente", { p_estancia: d.id, p_tipo: "rx_control" });
  await toca(page, "Ya no aplican");
  await expect(aviso(page, "pendientes")).toContainText("Ahora: 2 abiertos", T);
  await expect(pantalla(page)).toContainText(NO_SE_GUARDO);
  expect(estancia(d.id, "egreso_tipo")).toBe("");
  await expect(pregunta(page)).toHaveText("Tiene 2 pendientes abiertos");
  await avisoVisto(page);
  await toca(page, "Ya no aplican");
  await expect.poll(() => estancia(d.id, "egreso_tipo"), T).toBe("alta");
});

/** VPO con dos estudios que no se pudieron: se decide uno a la vez. */
async function dosQueNoSePudieron() {
  const d = await armar({ protocolo: true });
  const vpo = abierto(d.id, "vpo");
  await d.otra("fn_pendiente_solicitar", { p_pendiente: vpo });
  await d.otra("fn_valoracion_no_apta", {
    p_pendiente: vpo,
    p_motivo: "Cardiopatía por estudiar",
    p_siguiente: "revalora",
    p_pedidos: [
      { que: "estudio", estudio: "eco" },
      { que: "estudio", estudio: "especial", texto: "Gammagrama", formato: "referencia" },
    ],
  });
  const hijo = (n: number) =>
    psql(
      `select hijo_id from public.valoracion_pedidos where estancia_id = '${d.id}' order by hijo_id limit 1 offset ${n}`,
    );
  for (const n of [0, 1])
    await d.otra("fn_decidir_pendiente", {
      p_pendiente: hijo(n),
      p_decision: "no_aplica",
      p_nota: "No se pudo hacer",
    });
  return {
    d,
    ruta: `/censo/${d.id}/valoracion?pendiente=${vpo}&modo=no_se_pudo`,
    /** Desde otro equipo, el primero ya se decide. */
    decidir: () =>
      d.otra("fn_decidir_no_se_pudo", { p_pendiente: vpo, p_decision: "revalorar_asi" }),
    otrasUnidades: () =>
      psql(
        `select count(*) from public.pendientes where estancia_id = '${d.id}' and tipo = 'otra_unidad'`,
      ),
    decididas: () =>
      psql(
        `select coalesce(string_agg(coalesce(decision, '-'), ',' order by orden), '') from public.valoracion_decisiones where estancia_id = '${d.id}'`,
      ),
  };
}

for (const recarga of [true, false])
  test(`lo contestado para un estudio que no se pudo nunca pasa al siguiente (${recarga ? "retomado" : "con la pantalla abierta"})`, async ({
    page,
  }) => {
    const x = await dosQueNoSePudieron();
    await entrarComoResidente(page, x.d.s);
    await page.goto(x.ruta);
    await esperarHidratacion(pantalla(page).getByRole("button").first());
    const primera = await pregunta(page).innerText();
    expect(primera).toMatch(/^No se pudo: /);
    await toca(page, /^Pedirlo de otra forma/);
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await page.waitForTimeout(500);
    await x.decidir();
    if (recarga) await page.reload();
    else await page.locator("#f-confirm").click();
    // Se dice, y se pregunta por el que sigue, sin contestar.
    await expect(pregunta(page)).toHaveText(/^No se pudo: /, T);
    expect(await pregunta(page).innerText()).not.toBe(primera);
    await expect(aviso(page, "decisiones")).toContainText("Se pide la revaloración así", T);
    await expect(paso(page).locator("[data-era-para]")).toContainText(
      "No se guardó lo que contestaste",
    );
    await expect(paso(page).locator('[aria-pressed="true"]')).toHaveCount(0);
    await expect(page.locator("#f-confirm").filter({ visible: true })).toHaveCount(0);
    expect(x.otrasUnidades()).toBe("0");
    expect(x.decididas()).toBe("revalorar_asi,-");
    // Lo del segundo se contesta y se guarda como siempre.
    await page.waitForTimeout(1_300);
    await toca(page, /^Pedirlo de otra forma/);
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await page.locator("#f-confirm").click();
    await expect.poll(x.decididas, T).toBe("revalorar_asi,otra_forma");
    expect(x.otrasUnidades()).toBe("1");
  });

test("lo contestado de una interconsulta no aparece al abrir otra del mismo paciente", async ({
  page,
}) => {
  const d = await armar({ protocolo: true });
  const vpo = abierto(d.id, "vpo");
  await d.otra("fn_pendiente_solicitar", { p_pendiente: vpo });
  await d.otra("fn_valoracion_no_apta", {
    p_pendiente: vpo,
    p_motivo: "Tos en estudio",
    p_siguiente: "revalora",
    p_pedidos: [
      { que: "interconsulta", texto: "Neumología", valora: true },
      { que: "interconsulta", texto: "Nefrología", valora: true },
    ],
  });
  const de = (servicio: string) =>
    psql(
      `select id from public.pendientes where estancia_id = '${d.id}' and tipo = 'interconsulta' and descripcion ilike '%${servicio}%'`,
    );
  const [neumo, nefro] = [de("Neumología"), de("Nefrología")];
  for (const p of [neumo, nefro]) await d.otra("fn_pendiente_solicitar", { p_pendiente: p });
  await entrarComoResidente(page, d.s);
  await page.goto(`/censo/${d.id}/valoracion?pendiente=${neumo}`);
  await expect(pregunta(page)).toHaveText("¿Qué contestó Neumología?", T);
  await esperarHidratacion(pantalla(page).getByRole("button").first());
  await toca(page, /^Pidió algo y vuelve a valorar/);
  await expect(pregunta(page)).not.toHaveText("¿Qué contestó Neumología?");
  await page.waitForTimeout(500);
  await page.goto(`/censo/${d.id}/valoracion?pendiente=${nefro}`);
  await esperarHidratacion(pantalla(page).getByRole("button").first());
  await page.waitForTimeout(500);
  await expect(pregunta(page)).toHaveText("¿Qué contestó Nefrología?");
  await expect(paso(page).locator('[aria-pressed="true"]')).toHaveCount(0);
});
