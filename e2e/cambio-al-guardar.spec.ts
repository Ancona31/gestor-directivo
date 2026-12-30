import { expect, test, type Page } from "@playwright/test";
import { avisoVisto } from "./apoyo/avisos";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { camasDelCatalogo, pacienteEn, type OpcionesPaciente } from "./apoyo/salidas";
import {
  clienteAnonimo,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Otra persona cambia algo DESPUÉS de que la pantalla leyó cómo estaba el paciente y ANTES de que llegue el guardado: solo la
 * base puede verlo (1459). No se guarda nada, se dice, lo contestado sigue ahí y con otro toque sí se guarda. Uno por guardado.
 * Contra el Supabase local y con datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
test.use({ viewport: { width: 1280, height: 900 }, actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const T = { timeout: 20_000 };
const AVISO = "Algo del paciente cambió mientras elegías. No se guardó nada";

const paso = (page: Page) =>
  page.locator("[data-paso]:not([data-saliente])").locator("visible=true").first();
const pregunta = (page: Page) => paso(page).locator("[data-pregunta]");
const toca = (page: Page, n: string | RegExp) =>
  paso(page).getByRole("button", { name: n }).first().click();
const seguir = (page: Page) => page.locator("#f-ok").filter({ visible: true }).first().click();
const confirmar = (page: Page) => page.locator("#f-confirm").click();
const resumen = (page: Page) => expect(pregunta(page)).toHaveText("Revisa y confirma", T);

type Rpc = (fn: string, datos: object) => Promise<unknown>;
const comoRpc =
  (c: { schema: (s: "app") => { rpc: (f: never, d: never) => PromiseLike<{ error: unknown }> } }) =>
  async (fn: string, datos: object) => {
    const { error } = await c.schema("app").rpc(fn as never, datos as never);
    expect(error, fn).toBeNull();
  };

const abierto = (id: string, tipo: string) =>
  psql(
    `select id from public.pendientes where estancia_id = '${id}' and tipo = '${tipo}' and estado = 'abierto' order by creado_en limit 1`,
  );
/** Todo lo que estos guardados pueden tocar. */
const foto = (id: string) =>
  psql(`select md5(concat(
    (select e::text from public.estancias e where e.id = '${id}'),
    ${[
      "pendientes",
      "manejos_conjuntos",
      "salidas_operado",
      "pendiente_actualizaciones",
      "valoracion_vueltas",
      "valoracion_decisiones",
      "valoracion_pedidos",
      "valoraciones",
    ]
      .map(
        (t) =>
          `(select string_agg(x::text, '' order by x.id) from public.${t} x where x.estancia_id = '${id}')`,
      )
      .join(", ")}))`);

/**
 * Detiene el próximo guardado ya enviado, deja que la otra persona cambie algo y lo suelta. Devuelve cómo quedó todo justo
 * antes de que llegara a la base.
 */
async function alGuardar(page: Page, id: string, cambiar: () => Promise<unknown>) {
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
    await cambiar();
    antes = foto(id);
    await ruta.continue();
  });
  return () => antes;
}

interface Datos {
  id: string;
  s: ServicioCenso;
  otra: Rpc;
}
interface Caso {
  nombre: string;
  paciente: Partial<OpcionesPaciente>;
  preparar?: (d: Datos) => Promise<unknown>;
  ruta: (d: Datos) => string;
  /** Hasta antes del toque que guarda. */
  contestar: (page: Page) => Promise<void>;
  guardar: (page: Page) => Promise<void>;
  cambiar: (d: Datos) => Promise<unknown>;
  dato: string;
  dice: string;
  /** Lo contestado sigue a la vista. */
  sigue: (page: Page) => Promise<void>;
  quedo: (d: Datos) => string;
  queda: string;
}
const nuevo = (d: Datos) =>
  d.otra("fn_crear_pendiente", { p_estancia: d.id, p_tipo: "rx_control" });
const fiebre = (d: Datos) =>
  d.otra("fn_cambiar_estado", {
    p_estancia: d.id,
    p_estado: "en_evolucion",
    p_motivo: "Fiebre, anotó la segunda",
  });
const pedirVpo = (d: Datos) =>
  d.otra("fn_pendiente_solicitar", { p_pendiente: abierto(d.id, "vpo") });
const estancia = (id: string, columna: string) =>
  psql(`select coalesce(${columna}::text, '') from public.estancias where id = '${id}'`);

const CASOS: Caso[] = [
  {
    nombre: "salida del operado",
    paciente: { operado: { sangradoMl: 20 } },
    ruta: (d) => `/censo/${d.id}/salida`,
    contestar: async (page) => {
      await toca(page, /^Prealta/);
      await resumen(page);
    },
    guardar: (page) => confirmar(page),
    cambiar: fiebre,
    dato: "estado",
    dice: "Fiebre, anotó la segunda",
    sigue: async (page) => {
      await resumen(page);
      await expect(paso(page)).toContainText("Queda como: Prealta");
    },
    quedo: (d) =>
      psql(
        `select coalesce(string_agg(salida::text, ','), '') from public.salidas_operado where estancia_id = '${d.id}'`,
      ),
    queda: "prealta",
  },
  {
    nombre: "egreso",
    paciente: { estado: "listo_para_alta", pendientes: ["curacion"] },
    ruta: (d) => `/censo/${d.id}/egreso`,
    contestar: async (page) => {
      await toca(page, "Por sus medios");
      await expect(pregunta(page)).toHaveText("Tiene 1 pendiente abierto");
    },
    guardar: (page) => toca(page, "Ya no aplican"),
    cambiar: nuevo,
    dato: "pendientes",
    dice: "Ahora: 2 abiertos",
    sigue: (page) => expect(pregunta(page)).toHaveText("Tiene 2 pendientes abiertos", T),
    quedo: (d) => estancia(d.id, "egreso_tipo"),
    queda: "alta",
  },
  {
    nombre: "egreso por cambio de servicio",
    paciente: { estado: "en_evolucion", motivo: "Vigilancia" },
    ruta: (d) => `/censo/${d.id}/egreso?tipo=cambio_servicio&servicio=Medicina+Interna`,
    contestar: async (page) => {
      if ((await pregunta(page).innerText()) === "¿Y su cama?")
        await toca(page, /^Se queda en su cama/);
      await resumen(page);
    },
    guardar: (page) => confirmar(page),
    cambiar: fiebre,
    dato: "estado",
    dice: "Fiebre, anotó la segunda",
    sigue: async (page) => {
      await resumen(page);
      await expect(paso(page)).toContainText("Medicina Interna");
    },
    quedo: (d) => estancia(d.id, "egreso_tipo"),
    queda: "cambio_servicio",
  },
  {
    nombre: "otro servicio",
    paciente: {},
    ruta: (d) => `/censo/${d.id}/otro-servicio`,
    contestar: async (page) => {
      await toca(page, /^Manejo conjunto/);
      await toca(page, /^Medicina interna/i);
      await toca(page, "Otro motivo");
      await page
        .getByLabel("Motivo", { exact: true })
        .locator("visible=true")
        .first()
        .fill("Motivo de la primera");
      await seguir(page);
      await expect(pregunta(page)).toHaveText("¿Y su cama?");
      await toca(page, /./);
      await resumen(page);
    },
    guardar: (page) => confirmar(page),
    cambiar: fiebre,
    dato: "estado",
    dice: "Fiebre, anotó la segunda",
    sigue: async (page) => {
      await resumen(page);
      await expect(paso(page)).toContainText("Motivo de la primera");
    },
    quedo: (d) =>
      psql(
        `select coalesce(string_agg(servicio_conjunto, ','), '') from public.manejos_conjuntos where estancia_id = '${d.id}'`,
      ),
    queda: "Medicina interna",
  },
  {
    nombre: "actualizar",
    paciente: { estado: "en_evolucion", motivo: "Vigilancia" },
    ruta: (d) => `/censo/${d.id}/actualizar`,
    contestar: (page) => page.getByLabel("Nota (opcional)").first().fill("Nota de la primera"),
    guardar: (page) => toca(page, /^Mejoró/),
    cambiar: (d) =>
      d.otra("fn_actualizacion_diaria", {
        p_estancia: d.id,
        p_valor: "empeoro",
        p_nota: "Fiebre, anotó la segunda",
      }),
    dato: "hoy",
    dice: "Ahora: Empeoró · Fiebre, anotó la segunda",
    sigue: (page) =>
      expect(page.getByLabel("Nota (opcional)").first()).toHaveValue("Nota de la primera"),
    quedo: (d) =>
      psql(
        `select valor || ' ' || texto from public.pendiente_actualizaciones where estancia_id = '${d.id}' and anulada_en is null order by secuencia desc limit 1`,
      ),
    queda: "mejoro Nota de la primera",
  },
  {
    nombre: "ya está en condiciones",
    paciente: { protocolo: true },
    preparar: async (d) => {
      await pedirVpo(d);
      await d.otra("fn_valoracion_no_apta", {
        p_pendiente: abierto(d.id, "vpo"),
        p_motivo: "Anemia",
        p_siguiente: "revalora",
        p_pedidos: [{ que: "esperar" }],
      });
    },
    ruta: (d) => `/censo/${d.id}/actualizar`,
    contestar: (page) => page.getByLabel("Nota (opcional)").first().fill("Nota de la primera"),
    guardar: (page) => toca(page, /^Ya está en condiciones/),
    cambiar: nuevo,
    dato: "pendientes",
    dice: "abiertos",
    sigue: (page) =>
      expect(page.getByLabel("Nota (opcional)").first()).toHaveValue("Nota de la primera"),
    quedo: (d) => abierto(d.id, "en_condiciones"),
    queda: "",
  },
  {
    nombre: "valoración no apta",
    paciente: { protocolo: true },
    preparar: pedirVpo,
    ruta: (d) => `/censo/${d.id}/valoracion?pendiente=${abierto(d.id, "vpo")}`,
    contestar: async (page) => {
      await toca(page, /^Glucosa descontrolada/);
      await seguir(page);
      await toca(page, /^No es candidato a cirugía/);
      await resumen(page);
    },
    guardar: confirmar,
    cambiar: (d) =>
      d.otra("fn_valoracion_no_apta", {
        p_pendiente: abierto(d.id, "vpo"),
        p_motivo: "Anemia, anotó la segunda",
        p_siguiente: "revalora",
        p_pedidos: [{ que: "esperar" }],
      }),
    dato: "valoracion",
    dice: "No apta · Anemia, anotó la segunda",
    sigue: async (page) => {
      await resumen(page);
      await expect(paso(page)).toContainText("Glucosa descontrolada");
    },
    quedo: (d) =>
      psql(
        `select motivo from public.valoracion_vueltas where estancia_id = '${d.id}' and anulada_en is null order by orden desc limit 1`,
      ),
    queda: "Glucosa descontrolada",
  },
  {
    nombre: "agregar lo que pidieron",
    paciente: { protocolo: true },
    preparar: pedirVpo,
    ruta: (d) => `/censo/${d.id}/valoracion?pendiente=${abierto(d.id, "vpo")}&modo=agregar`,
    contestar: async (page) => {
      await toca(page, /^Laboratorios/);
      await seguir(page);
      await toca(page, /^Glucosa central$/);
      await resumen(page);
    },
    guardar: confirmar,
    cambiar: (d) =>
      d.otra("fn_agregar_pedido", {
        p_nodo: abierto(d.id, "vpo"),
        p_pedidos: [{ que: "interconsulta", texto: "Nefrología" }],
      }),
    dato: "pendientes",
    dice: "abiertos",
    sigue: async (page) => {
      await resumen(page);
      await expect(paso(page)).toContainText("Glucosa central");
    },
    quedo: (d) =>
      psql(
        `select count(*) from public.pendientes where estancia_id = '${d.id}' and tipo = 'lab_especial'`,
      ),
    queda: "1",
  },
];

/** Lo que se ve tras el rechazo: el aviso, lo de ahora, y la base como la dejó la otra persona. */
async function noSeGuardo(page: Page, id: string, antes: () => string | null) {
  await expect(page.locator("main").locator("visible=true").first()).toContainText(AVISO, T);
  expect(antes(), "el cambio entró entre la lectura y el guardado").toMatch(/^[0-9a-f]{32}$/);
  expect(foto(id)).toBe(antes());
}

for (const c of CASOS)
  test(`${c.nombre}: cambia entre la lectura y el guardado, y no se pisa`, async ({ page }) => {
    const s = await sembrarCensoIngreso();
    await camasDelCatalogo(s, ["301"]);
    const { estanciaId: id } = await pacienteEn(s, {
      nombre: `Paciente Prueba Instante ${s.sufijo}`,
      cama: "301",
      ingresoHaceHoras: 72,
      ...c.paciente,
    });
    const d: Datos = {
      id,
      s,
      otra: comoRpc(await dispositivoDe(s.servicioId, s.medicos[1].nombre)),
    };
    await c.preparar?.(d);
    await entrarComoResidente(page, s);
    await page.goto(c.ruta(d));
    await esperarHidratacion(paso(page).getByRole("button").first());
    await c.contestar(page);
    const antes = await alGuardar(page, id, () => c.cambiar(d));
    await c.guardar(page);
    await noSeGuardo(page, id, antes);
    await expect(paso(page).locator(`[data-cambio="${c.dato}"]`)).toContainText(c.dice, T);
    await c.sigue(page);
    expect(c.quedo(d)).not.toBe(c.queda);
    // Ya visto, el siguiente toque sí guarda.
    await avisoVisto(page);
    await c.guardar(page);
    await expect.poll(() => c.quedo(d), T).toBe(c.queda);
  });

test("no se pudo: deciden el mismo primero entre la lectura y el guardado, y el segundo queda sin decidir", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["301"]);
  const { estanciaId: id } = await pacienteEn(s, {
    nombre: `Paciente Prueba Instante ${s.sufijo}`,
    cama: "301",
    protocolo: true,
  });
  const otra = comoRpc(await dispositivoDe(s.servicioId, s.medicos[1].nombre));
  const vpo = abierto(id, "vpo");
  await otra("fn_pendiente_solicitar", { p_pendiente: vpo });
  await otra("fn_valoracion_no_apta", {
    p_pendiente: vpo,
    p_motivo: "Cardiopatía por estudiar",
    p_siguiente: "revalora",
    p_pedidos: [
      { que: "estudio", estudio: "eco" },
      { que: "estudio", estudio: "especial", texto: "Gammagrama", formato: "referencia" },
    ],
  });
  const hijos = psql(
    `select string_agg(hijo_id::text, ',' order by hijo_id) from public.valoracion_pedidos where estancia_id = '${id}'`,
  ).split(",");
  for (const p of hijos)
    await otra("fn_decidir_pendiente", {
      p_pendiente: p,
      p_decision: "no_aplica",
      p_nota: "No se pudo hacer",
    });
  const decididas = () =>
    psql(
      `select string_agg(coalesce(decision, '-'), ',' order by orden) from public.valoracion_decisiones where estancia_id = '${id}'`,
    );
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${id}/valoracion?pendiente=${vpo}&modo=no_se_pudo`);
  await esperarHidratacion(paso(page).getByRole("button").first());
  const primera = await pregunta(page).innerText();
  await toca(page, /^Pedirlo de otra forma/);
  await resumen(page);
  const antes = await alGuardar(page, id, () =>
    otra("fn_decidir_no_se_pudo", { p_pendiente: vpo, p_decision: "revalorar_asi" }),
  );
  await confirmar(page);
  // Sigue la otra pregunta, sin contestar; lo contestado era para la primera, y se dice.
  await expect(paso(page).locator("[data-era-para]")).toContainText(
    "No se guardó lo que contestaste",
    T,
  );
  await expect(pregunta(page)).not.toHaveText(primera);
  await expect(paso(page).locator('[data-cambio="decisiones"]')).toContainText(
    "Se pide la revaloración así",
  );
  expect(antes()).toMatch(/^[0-9a-f]{32}$/);
  expect(foto(id)).toBe(antes());
  expect(decididas()).toBe("revalorar_asi,-");
});

test("no es candidato: la jefatura ya decidió en otro equipo entre la lectura y el guardado", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  const residente = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await residente.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: `Paciente Prueba Instante ${j.servicioId.slice(0, 4)}`,
    p_via_ingreso: "urgencias",
    p_nss: `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
    p_agregado: "1M1950OR",
    p_diagnostico_cie10: "S72.0",
    p_diagnostico_texto: "Fractura de cuello femoral derecho",
    p_lado: "derecho",
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_requiere_protocolo: true,
  } as never);
  expect(error).toBeNull();
  const id = (data as unknown as { estancia_id: string }).estancia_id;
  const vpo = abierto(id, "vpo");
  const rpc = comoRpc(residente);
  await rpc("fn_pendiente_solicitar", { p_pendiente: vpo });
  await rpc("fn_valoracion_no_apta", {
    p_pendiente: vpo,
    p_motivo: "Cardiopatía descompensada",
    p_siguiente: "no_candidato",
  });
  const jefe = clienteAnonimo();
  const entro = await jefe.auth.signInWithPassword({ email: j.correo, password: j.contrasena });
  expect(entro.error).toBeNull();
  await page.goto("/entrar");
  await esperarHidratacion(page.getByRole("button", { name: "Entrar" }));
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, T);
  await page.goto(`/censo/${id}/valoracion?pendiente=${vpo}&modo=decidir`);
  await esperarHidratacion(paso(page).getByRole("button").first());
  await toca(page, /^Se va sin operarse/);
  await seguir(page);
  await resumen(page);
  const antes = await alGuardar(page, id, () =>
    comoRpc(jefe)("fn_decidir_no_candidato", {
      p_pendiente: vpo,
      p_decision: "otra_opinion",
      p_pasa_a: "Cardiología",
    }),
  );
  await confirmar(page);
  // Ya no hay qué decidir: no se cierra el protocolo encima de lo decidido.
  await expect(page.locator("#f-confirm").filter({ visible: true })).toHaveCount(0, T);
  expect(antes()).toMatch(/^[0-9a-f]{32}$/);
  expect(foto(id)).toBe(antes());
  expect(
    psql(
      `select string_agg(coalesce(decision, '-'), ',') from public.valoracion_decisiones where estancia_id = '${id}'`,
    ),
  ).toBe("otra_opinion");
});
