import { expect, test, type Locator, type Page } from "@playwright/test";
import { avisoVisto } from "./apoyo/avisos";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { camasDelCatalogo, pacienteEn, type OpcionesPaciente } from "./apoyo/salidas";
import { dispositivoDe, haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Varios toques seguidos en «Guardar» cuando otra persona cambió algo: ninguno guarda hasta que el aviso lleva un rato a la
 * vista; después, uno basta. También si quien rechaza es la base. Contra el Supabase local y con datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
test.use({ actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const T = { timeout: 20_000 };

const paso = (page: Page) =>
  page.locator("[data-paso]:not([data-saliente])").locator("visible=true").first();
const pregunta = (page: Page) => paso(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  paso(page).getByRole("button", { name: n }).first();
const toca = (page: Page, n: string | RegExp) => opcion(page, n).click();
const confirmar = (page: Page) => page.locator("#f-confirm").filter({ visible: true }).first();
const seguir = (page: Page) => page.locator("#f-ok").filter({ visible: true }).first();
const campo = (page: Page) =>
  page.getByLabel("Motivo", { exact: true }).locator("visible=true").first();

async function armar(o: Partial<OpcionesPaciente>) {
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["301", "355", "377"]);
  const { estanciaId: id } = await pacienteEn(s, {
    nombre: `Paciente Prueba Toques ${s.sufijo}`,
    cama: "301",
    ingresoHaceHoras: 20,
    ...o,
  });
  const c = await dispositivoDe(s.servicioId, s.medicos[1].nombre);
  /** Desde otro equipo, otra persona. */
  const otra = async (fn: string, datos: object) => {
    const { error } = await c.schema("app").rpc(fn as never, datos as never);
    expect(error, fn).toBeNull();
  };
  return { s, id, otra };
}
type Datos = Awaited<ReturnType<typeof armar>>;
const estancia = (d: Datos, columna: string) =>
  psql(`select coalesce(${columna}::text, '') from public.estancias where id = '${d.id}'`);
const abierto = (d: Datos, tipo: string) =>
  psql(
    `select coalesce(max(id::text), '') from public.pendientes where estancia_id = '${d.id}' and tipo = '${tipo}' and estado = 'abierto'`,
  );
const valoraciones = (d: Datos) =>
  psql(
    `select string_agg(resultado::text, ',' order by creado_en) from public.valoraciones where estancia_id = '${d.id}'`,
  );

interface Caso {
  nombre: string;
  paciente: Partial<OpcionesPaciente>;
  ruta: string;
  /** Hasta antes del toque que guarda, y qué se toca. */
  contestar: (page: Page) => Promise<void>;
  boton: (page: Page) => Locator;
  cambiar: (d: Datos) => Promise<void>;
  /** ¿Quedó lo de quien toca varias veces? */
  quedo: (d: Datos) => boolean;
}
const FIEBRE = { p_estado: "en_evolucion", p_motivo: "Fiebre, anotó la segunda" };
const CASOS: Caso[] = [
  {
    nombre: "«Completar protocolo», VPO",
    paciente: { protocolo: true },
    ruta: "protocolo",
    contestar: async (page) => {
      await page.locator("#o-pl-pedir").click();
      for (const k of ["ecg", "rxLesion", "tele"]) await page.locator(`#o-${k}-no`).click();
      await page.locator("#o-vpo-apto").click();
      await page.locator("#o-vpa-pedir").click();
      await expect(pregunta(page)).toHaveText("Revisa y guarda");
    },
    boton: confirmar,
    cambiar: (d) =>
      d.otra("fn_capturar_valoracion", {
        p_estancia: d.id,
        p_tipo: "vpo",
        p_resultado: "apto_con_recomendaciones",
        p_nota: "Control de glucosa, anotó la segunda",
      }),
    quedo: (d) => valoraciones(d) !== "apto_con_recomendaciones",
  },
  {
    nombre: "grave",
    paciente: {},
    ruta: "grave",
    contestar: async (page) => {
      await toca(page, "Otro motivo");
      await campo(page).fill("Motivo de la primera");
    },
    boton: seguir,
    cambiar: (d) =>
      d.otra("fn_marcar_grave", {
        p_estancia: d.id,
        p_grave: true,
        p_motivo: "Motivo de la segunda",
      }),
    quedo: (d) => estancia(d, "grave_motivo") === "Motivo de la primera",
  },
  {
    nombre: "egreso",
    paciente: {},
    ruta: "egreso",
    contestar: async (page) => {
      await toca(page, /^Alta(?! vol)/);
      await toca(page, "Por sus medios");
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
    },
    boton: confirmar,
    cambiar: (d) => d.otra("fn_cambiar_estado", { p_estancia: d.id, ...FIEBRE }),
    quedo: (d) => estancia(d, "egreso_tipo") !== "",
  },
  {
    nombre: "actualizar",
    paciente: { protocolo: true, estado: "en_evolucion", motivo: "Vigilancia" },
    ruta: "actualizar",
    contestar: async (page) => {
      await toca(page, /^Ya puede irse/);
      await expect(pregunta(page)).toHaveText("¿Por qué se va sin operarse?");
    },
    boton: (page) => opcion(page, /^Manejo conservador/),
    cambiar: (d) =>
      d.otra("fn_actualizacion_diaria", {
        p_estancia: d.id,
        p_valor: "empeoro",
        p_nota: "Fiebre, anotó la segunda",
      }),
    quedo: (d) => estancia(d, "estado") === "listo_para_alta",
  },
  {
    nombre: "otro servicio",
    paciente: {},
    ruta: "otro-servicio",
    contestar: async (page) => {
      await toca(page, /^Manejo conjunto/);
      await toca(page, /^Medicina interna/i);
      await toca(page, "Otro motivo");
      await campo(page).fill("Motivo de la primera");
      await seguir(page).click();
      await expect(pregunta(page)).toHaveText("¿Y su cama?");
      await toca(page, /./);
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
    },
    boton: confirmar,
    cambiar: (d) =>
      d.otra("fn_a_cargo_otro_servicio", {
        p_estancia: d.id,
        p_motivo: "Motivo de la segunda",
        p_servicio: "Cardiología",
      }),
    quedo: (d) => estancia(d, "estado_motivo").includes("Medicina interna"),
  },
];

/** Toca donde está `que` ahora, `veces` veces, sin esperar a nada: como un dedo con prisa. */
async function tocarVarias(page: Page, que: Locator, cada: number, tactil: boolean, veces = 3) {
  await que.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const b = (await que.boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  const toques: Promise<void>[] = [];
  for (let i = 0; i < veces; i++) {
    if (i) await page.waitForTimeout(cada);
    toques.push(tactil ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  }
  await Promise.all(toques);
}
/** Otra persona cambia algo justo entre la lectura y el guardado: lo nota quien guarda. */
async function alLeer(page: Page, cambiar: () => Promise<void>) {
  let ya = false;
  await page.route("**/api/censo/vigente?*", async (r) => {
    const respuesta = await r.fetch();
    if (!ya) {
      ya = true;
      await cambiar();
    }
    await r.fulfill({ response: respuesta });
  });
}
async function abrir(page: Page, d: Datos, ruta: string) {
  await entrarComoResidente(page, d.s);
  await page.goto(`/censo/${d.id}/${ruta}`);
  await esperarHidratacion(paso(page).getByRole("button").first());
}
const avisos = (page: Page) => paso(page).locator("[data-avisos]");

for (const [ancho, alto] of [
  [390, 844],
  [1280, 900],
]) {
  const tactil = ancho < 1024;
  test.describe(`${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: alto }, hasTouch: tactil });

    for (const c of CASOS) {
      for (const cada of [150, 400])
        test(`${c.nombre}: tres toques cada ${cada} ms no guardan encima; con el aviso visto, uno basta`, async ({
          page,
        }) => {
          const d = await armar(c.paciente);
          await abrir(page, d, c.ruta);
          await c.contestar(page);
          await c.cambiar(d);
          await tocarVarias(page, c.boton(page), cada, tactil);
          await page.waitForTimeout(1_500);
          expect(c.quedo(d)).toBe(false);
          await avisoVisto(page);
          await expect(avisos(page)).toBeInViewport({ ratio: 0.95 });
          await expect(avisos(page).locator("[data-cambio]").first()).toBeInViewport({ ratio: 1 });
          await expect(avisos(page)).toContainText("No se guardó nada");
          await c.boton(page).click();
          await expect.poll(() => c.quedo(d), T).toBe(true);
        });

      test(`${c.nombre}: sin cambio ajeno, el primer toque guarda`, async ({ page }) => {
        const d = await armar(c.paciente);
        await abrir(page, d, c.ruta);
        await c.contestar(page);
        await c.boton(page).click();
        await expect.poll(() => c.quedo(d), T).toBe(true);
      });
    }

    test("si llega otro cambio mientras se ve el aviso, se espera a que se vea ese", async ({
      page,
    }) => {
      const [c] = CASOS;
      const d = await armar(c.paciente);
      await abrir(page, d, c.ruta);
      await c.contestar(page);
      await c.cambiar(d);
      await tocarVarias(page, c.boton(page), 0, tactil, 1);
      await avisoVisto(page);
      await d.otra("fn_capturar_valoracion", {
        p_estancia: d.id,
        p_tipo: "vpa",
        p_resultado: "apto_con_recomendaciones",
        p_nota: "Ayuno, anotó la segunda",
      });
      await tocarVarias(page, c.boton(page), 150, tactil);
      await page.waitForTimeout(1_500);
      expect(valoraciones(d)).toBe("apto_con_recomendaciones,apto_con_recomendaciones");
      await avisoVisto(page);
      await expect(avisos(page).locator('[data-cambio="vpa"]')).toBeInViewport({ ratio: 1 });
      await c.boton(page).click();
      await expect.poll(() => valoraciones(d), T).toMatch(/,apto$/);
    });

    test("VPO que otra persona cierra justo al enviar: lo nota quien guarda, y con un toque más se guarda", async ({
      page,
    }) => {
      const [c] = CASOS;
      const d = await armar(c.paciente);
      await abrir(page, d, c.ruta);
      await c.contestar(page);
      await alLeer(page, () => c.cambiar(d));
      await tocarVarias(page, c.boton(page), 150, tactil);
      await page.waitForTimeout(1_500);
      expect(valoraciones(d)).toBe("apto_con_recomendaciones");
      await avisoVisto(page);
      await expect(avisos(page)).toContainText("No se guardó nada");
      await expect(avisos(page).locator('[data-cambio="vpo"]')).toContainText(
        "Ahora: Apto con recomendaciones",
      );
      await expect(avisos(page)).toBeInViewport({ ratio: 0.95 });
      await c.boton(page).click();
      await expect.poll(() => valoraciones(d), T).toBe("apto_con_recomendaciones,apto");
    });

    test("se guardó y se perdió la respuesta: repetirlo termina sin aviso y sin guardarlo dos veces", async ({
      page,
    }) => {
      const [c] = CASOS;
      const d = await armar(c.paciente);
      await abrir(page, d, c.ruta);
      await c.contestar(page);
      let perdidas = 0;
      await page.route("**/protocolo*", async (r) => {
        if (r.request().method() !== "POST" || perdidas) return r.fallback();
        perdidas++;
        await r.fetch();
        await r.abort();
      });
      await c.boton(page).click();
      await expect.poll(() => perdidas, T).toBe(1);
      await expect.poll(() => valoraciones(d), T).toBe("apto");
      const boton = c.boton(page);
      await expect(boton).toBeEnabled(T);
      await expect(avisos(page).locator("[data-cambio]")).toHaveCount(0);
      await boton.click();
      await expect(page).not.toHaveURL(/protocolo/, T);
      expect(valoraciones(d)).toBe("apto");
    });

    test("grave: se guardó y se perdió la respuesta; al repetir no se dice que fue otra persona", async ({
      page,
    }) => {
      const c = CASOS[1];
      const d = await armar(c.paciente);
      await abrir(page, d, c.ruta);
      await c.contestar(page);
      let perdidas = 0;
      await page.route("**/grave*", async (r) => {
        if (r.request().method() !== "POST" || perdidas) return r.fallback();
        perdidas++;
        await r.fetch();
        await r.abort();
      });
      await c.boton(page).click();
      await expect.poll(() => c.quedo(d), T).toBe(true);
      await expect(page.getByText("No llegó la respuesta")).toBeVisible(T);
      await c.boton(page).click();
      await expect(avisos(page)).toContainText("pudo guardarse", T);
      await expect(avisos(page)).not.toContainText("mientras elegías");
      await expect(avisos(page).locator('[data-cambio="grave"]')).toContainText(
        "Motivo de la primera",
      );
      await avisoVisto(page);
      await c.boton(page).click();
      await expect(page).not.toHaveURL(/grave/, T);
      expect(c.quedo(d)).toBe(true);
    });

    test("«No se pudo» que otra persona decide justo al enviar: los toques de más no deciden nada", async ({
      page,
    }) => {
      const d = await armar({ protocolo: true });
      const vpo = abierto(d, "vpo");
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
      for (const n of [0, 1])
        await d.otra("fn_decidir_pendiente", {
          p_pendiente: psql(
            `select hijo_id from public.valoracion_pedidos where estancia_id = '${d.id}' order by hijo_id limit 1 offset ${n}`,
          ),
          p_decision: "no_aplica",
          p_nota: "No se pudo hacer",
        });
      const decididas = () =>
        psql(
          `select string_agg(coalesce(decision, '-'), ',' order by orden) from public.valoracion_decisiones where estancia_id = '${d.id}'`,
        );
      await abrir(page, d, `valoracion?pendiente=${vpo}&modo=no_se_pudo`);
      await toca(page, /^Pedirlo de otra forma/);
      await expect(pregunta(page)).toHaveText("Revisa y confirma");
      await alLeer(page, () =>
        d.otra("fn_decidir_no_se_pudo", { p_pendiente: vpo, p_decision: "revalorar_asi" }),
      );
      await tocarVarias(page, confirmar(page), 150, tactil);
      await page.waitForTimeout(1_500);
      expect(decididas()).toBe("revalorar_asi,-");
      await expect(paso(page).locator('[data-cambio="decisiones"]')).toBeInViewport({ ratio: 1 });
      await expect(pregunta(page)).toHaveText(/^No se pudo: /);
      await avisoVisto(page);
      await toca(page, /^Pedirlo de otra forma/);
      await confirmar(page).click();
      await expect.poll(decididas, T).toBe("revalorar_asi,otra_forma");
    });

    test("cama que otra persona cambia: los toques de más no contestan la tarjeta", async ({
      page,
    }) => {
      const d = await armar({});
      await abrir(page, d, "cama");
      await d.otra("fn_cambiar_cama", { p_estancia: d.id, p_cama: "377" });
      await tocarVarias(page, opcion(page, "355"), 150, tactil, 6);
      await page.waitForTimeout(1_500);
      expect(estancia(d, "cama")).toBe("377");
      const tarjeta = page.getByRole("dialog").filter({ hasText: "Sin guardar" });
      await expect(tarjeta).toBeVisible();
      await tarjeta.getByRole("button", { name: "Poner la 355" }).click();
      await expect.poll(() => estancia(d, "cama"), T).toBe("355");
    });
  });
}
