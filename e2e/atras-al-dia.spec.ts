import { expect, test, type Page } from "@playwright/test";
import { avisoVisto, tarjetaVista } from "./apoyo/avisos";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { entrarJefe } from "./apoyo/mi-servicio-bloques";
import { esRelectura } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import { camasDelCatalogo, estancia, pacienteEn, type OpcionesPaciente } from "./apoyo/salidas";
import {
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * «Atrás» a una pantalla sin en vivo (los embudos del censo, Configuración): Next la enseña tal como
 * se dejó. Lo que cambió otra persona mientras tanto se ve ahí también, sin perder lo elegido.
 * Contra el Supabase local y con datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ viewport: { width: 1280, height: 800 }, actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const T = { timeout: 15_000 };
const actualizando = (page: Page) => page.locator("[data-actualizando]");

/** Como un toque a un enlace: dentro de la app, sin volver a cargarla. */
async function ir(page: Page, href: string) {
  await page.evaluate((h) => {
    const w = window as unknown as { next: { router: { push: (h: string) => void } } };
    w.next.router.push(h);
  }, href);
  await expect(page).toHaveURL((u) => u.pathname === href, T);
}

async function sembrar(o: Partial<OpcionesPaciente> = {}, camas: string[] = []) {
  const s = await sembrarCensoIngreso();
  if (camas.length) await camasDelCatalogo(s, camas);
  const nombre = `Paciente Prueba Atras ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, {
    nombre,
    cama: "301",
    ingresoHaceHoras: 72,
    pendientes: ["curacion"],
    ...o,
  });
  const otro = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
  /** Desde otro equipo, otra persona. */
  const enOtroEquipo = async (fn: string, datos: object) => {
    const { error } = await otro.schema("app").rpc(fn as never, datos as never);
    expect(error).toBeNull();
  };
  /** Le cambia la cama y le agrega un pendiente: el segundo cambio se ve en Resumen. */
  const cambiarCama = async (cama: string) => {
    await enOtroEquipo("fn_cambiar_cama", { p_estancia: estanciaId, p_cama: cama });
    await enOtroEquipo("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: "otro",
      p_descripcion: "Avisar al familiar",
    });
  };
  return { s, nombre, estanciaId, cambiarCama, enOtroEquipo };
}

/** Resumen ya lo dice: el en vivo releyó esa pantalla. */
const pendientesAbiertos = (page: Page, n: number) =>
  page.getByRole("button", { name: `Pendientes abiertos: ${n}` }).locator("visible=true");

for (const embudo of ["egreso", "grave", "cama"])
  for (const en of ["/hoy", "/mas"])
    test(`«atrás» a ${embudo} desde ${en}: se ve la cama que cambió otra persona`, async ({
      page,
    }) => {
      const d = await sembrar();
      await entrarComoResidente(page, d.s);
      await page.goto(`/censo/${d.estanciaId}/${embudo}`);
      const pantalla = page.locator("main").locator("visible=true").first();
      await expect(pantalla).toContainText("301");
      await esperarHidratacion(pantalla.getByRole("button").first());
      await ir(page, en);
      await page.waitForTimeout(3_000); // el canal de Resumen ya escucha
      await d.cambiarCama("377");
      if (en === "/hoy") await expect(pendientesAbiertos(page, 2)).toBeVisible(T);
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`/${embudo}$`));
      await expect(pantalla).toContainText("377", T);
      await expect(pantalla).not.toContainText(/\b301\b/);
      await expect(actualizando(page)).toHaveCount(0, T);
    });

const cambio = (page: Page, dato: string) =>
  page.locator(`[data-cambio="${dato}"]`).locator("visible=true");
const opcion = (page: Page, n: string | RegExp) =>
  page
    .locator("[data-paso]:not([data-saliente])")
    .getByRole("button", { name: n })
    .locator("visible=true")
    .first();
const pregunta = (page: Page) =>
  page.locator("[data-paso]:not([data-saliente]) [data-pregunta]").locator("visible=true").first();
const tarjeta = (page: Page, titulo: string) => page.getByRole("dialog", { name: titulo });
const grave = (id: string) =>
  psql(
    `select grave || ' ' || coalesce(grave_motivo, '') from public.estancias where id = '${id}'`,
  );
/** Las lecturas de página tardan. */
const lecturaLenta = (page: Page, ms: number) =>
  page.route("**/*", async (ruta) => {
    const h = ruta.request().headers();
    if (h["rsc"] && !h["next-router-prefetch"]) await new Promise((ok) => setTimeout(ok, ms));
    await ruta.fallback();
  });

/** Abre el embudo, va a Más, otra persona cambia algo y regresa con «atrás». */
async function abrirIrYVolver(page: Page, d: Datos, embudo: string, cambiar: () => Promise<void>) {
  await entrarComoResidente(page, d.s);
  await page.goto(`/censo/${d.estanciaId}/${embudo}`);
  const pantalla = page.locator("main").locator("visible=true").first();
  await esperarHidratacion(pantalla.getByRole("button").first());
  await ir(page, "/mas");
  await cambiar();
  await page.goBack();
  await expect(page).toHaveURL((u) => u.pathname.endsWith(embudo.split("?")[0]));
  return pantalla;
}
type Datos = Awaited<ReturnType<typeof sembrar>>;

for (const ancho of [390, 1280])
  test(`«atrás» a cama, ${ancho} px: avisa de la que tiene ahora y, ya vista, se cambia sin toques de más`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: 800 });
    const d = await sembrar({}, ["301", "355", "377"]);
    const pantalla = await abrirIrYVolver(page, d, "cama", () => d.cambiarCama("377"));
    await expect(cambio(page, "cama")).toHaveText(/Ya lo cambiaron de cama\s*Ahora: 377/, T);
    await expect(pantalla).toContainText("Ahora: 377");
    await expect(actualizando(page)).toHaveCount(0, T);
    if (process.env.CAPTURAS_CAMA)
      await page.screenshot({ path: `${process.env.CAPTURAS_CAMA}/ahora-${ancho}.png` });
    await page.waitForTimeout(1_500); // ya la vio
    await opcion(page, "355").click();
    await expect.poll(async () => (await estancia(d.estanciaId))?.cama, T).toBe("355");
    await expect(tarjeta(page, "Ya lo cambiaron de cama")).toHaveCount(0);
  });

test("«atrás» a cama y se elige antes de que llegue lo de ahora: no se guarda, se pregunta", async ({
  page,
}) => {
  const d = await sembrar({}, ["301", "355", "377"]);
  await abrirIrYVolver(page, d, "cama", async () => {
    await d.cambiarCama("377");
    await lecturaLenta(page, 3_000);
  });
  await expect(actualizando(page)).toBeVisible();
  await opcion(page, "355").click();
  const t = tarjeta(page, "Ya lo cambiaron de cama");
  await expect(t).toBeVisible(T);
  await expect(t.locator('[data-choque-renglon="ahora"]')).toContainText("377");
  expect((await estancia(d.estanciaId))?.cama).toBe("377");
  await tarjetaVista(page);
  await t.getByRole("button", { name: "Poner la 355" }).click();
  await expect.poll(async () => (await estancia(d.estanciaId))?.cama, T).toBe("355");
});

test("«atrás» a cama sin red: dice que no se pudo leer y no guarda", async ({ page, context }) => {
  const d = await sembrar({}, ["301", "355", "377"]);
  const pantalla = await abrirIrYVolver(page, d, "cama", async () => {
    await d.cambiarCama("377");
    await context.setOffline(true);
  });
  await opcion(page, "355").click();
  await expect(pantalla).toContainText("No se pudo leer cómo está ahora", T);
  expect((await estancia(d.estanciaId))?.cama).toBe("377");
  await context.setOffline(false);
  await expect(pantalla).toContainText("Ahora: 377", T);
  await expect(actualizando(page)).toHaveCount(0, T);
  // Lo eligió antes de ver la 377: se le pregunta.
  await opcion(page, "355").click();
  await expect(tarjeta(page, "Ya lo cambiaron de cama")).toBeVisible(T);
  expect((await estancia(d.estanciaId))?.cama).toBe("377");
});

test("«atrás» a grave: lo que otra persona marcó se dice y no se pisa sin verlo", async ({
  page,
}) => {
  const d = await sembrar();
  const pantalla = await abrirIrYVolver(page, d, "grave", async () => {
    await d.enOtroEquipo("fn_marcar_grave", {
      p_estancia: d.estanciaId,
      p_grave: true,
      p_motivo: "Motivo de prueba",
    });
    await lecturaLenta(page, 3_000);
  });
  const motivo = pantalla.locator("[data-paso]:not([data-saliente]) button[id^=o-gm-]").first();
  await motivo.click();
  await expect(cambio(page, "grave")).toContainText("Ahora: Grave: Motivo de prueba", T);
  await expect(pantalla).toContainText("No se guardó nada");
  expect(grave(d.estanciaId)).toContain("Motivo de prueba");
  // Ya lo vio: el siguiente toque guarda.
  await avisoVisto(page);
  await motivo.click();
  await expect.poll(() => grave(d.estanciaId), T).not.toContain("Motivo de prueba");
  expect(grave(d.estanciaId)).toMatch(/^true ./);
});

for (const [embudo, titulo] of [
  ["alta-demorada", "Alta demorada"],
  ["tercer-nivel", "Traslado a otra unidad"],
  ["egreso", "Egreso"],
])
  test(`«atrás» a ${embudo}: dice el estado que puso otra persona`, async ({ page }) => {
    const d = await sembrar({ estado: "listo_para_alta" });
    const pantalla = await abrirIrYVolver(page, d, embudo, () =>
      d.enOtroEquipo("fn_cambiar_estado", {
        p_estancia: d.estanciaId,
        p_estado: "en_evolucion",
        p_motivo: "Dolor de prueba",
      }),
    );
    await expect(cambio(page, "estado")).toContainText("En evolución · Dolor de prueba", T);
    await expect(pantalla).toContainText(titulo);
    await expect(actualizando(page)).toHaveCount(0, T);
  });

test("«atrás» a egreso y se elige antes de que llegue lo de ahora: no egresa, lo dice", async ({
  page,
}) => {
  const d = await sembrar({ estado: "listo_para_alta", pendientes: [] });
  const pantalla = await abrirIrYVolver(page, d, "egreso", async () => {
    await d.enOtroEquipo("fn_cambiar_estado", {
      p_estancia: d.estanciaId,
      p_estado: "en_evolucion",
      p_motivo: "Dolor de prueba",
    });
    await lecturaLenta(page, 6_000);
  });
  // Contesta hasta el toque que guarda.
  for (let i = 0; i < 6 && !(await pantalla.getByText("Guardando").count()); i++) {
    await opcion(page, /./)
      .click({ timeout: 1_500 })
      .catch(() => null);
    await page.waitForTimeout(500);
  }
  await expect(cambio(page, "estado")).toBeVisible(T);
  await expect(pantalla).toContainText("Algo del paciente cambió mientras elegías", T);
  expect((await estancia(d.estanciaId))?.egreso_en).toBeNull();
  // «Alta» venía puesta porque estaba listo: ya no lo está, y se pregunta.
  await expect(pregunta(page)).toHaveText("¿Cómo egresa?");
});

test("«atrás» a egreso de quien ya no está listo: pregunta cómo egresa y guarda a la primera", async ({
  page,
}) => {
  const d = await sembrar({ estado: "listo_para_alta", pendientes: [] });
  const pantalla = await abrirIrYVolver(page, d, "egreso", () =>
    d.enOtroEquipo("fn_cambiar_estado", {
      p_estancia: d.estanciaId,
      p_estado: "en_evolucion",
      p_motivo: "Dolor de prueba",
    }),
  );
  await expect(cambio(page, "estado")).toBeVisible(T);
  await expect(pregunta(page)).toHaveText("¿Cómo egresa?");
  await expect(opcion(page, /^Alta(?! vol)/)).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(1_500); // ya lo vio
  await opcion(page, /^Alta(?! vol)/).click();
  await expect(pregunta(page)).toHaveText("¿Cómo se va?");
  await opcion(page, "Por sus medios").click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await pantalla.getByRole("button", { name: /^Egresar/ }).click();
  await expect.poll(async () => (await estancia(d.estanciaId))?.egreso_en, T).not.toBeNull();
});

test("«atrás» a «Sale de la unidad»: pregunta por la cama que tiene ahora", async ({ page }) => {
  const d = await sembrar();
  const pantalla = await abrirIrYVolver(page, d, "fuera", () => d.cambiarCama("377"));
  await expect(cambio(page, "cama")).toContainText("Ahora: 377", T);
  await expect(pantalla).not.toContainText(/\b301\b/);
  await expect(actualizando(page)).toHaveCount(0, T);
});

test("«atrás» al egreso de quien ya egresó otra persona: lo dice, no vuelve a preguntar", async ({
  page,
}) => {
  const d = await sembrar();
  await entrarComoResidente(page, d.s);
  await page.goto(`/censo/${d.estanciaId}/egreso`);
  const pregunta = page.getByText("¿Cómo egresa?").locator("visible=true");
  await expect(pregunta.first()).toBeVisible();
  await ir(page, "/hoy");
  await page.waitForTimeout(3_000);
  await d.enOtroEquipo("fn_egresar_censo", {
    p_estancia: d.estanciaId,
    p_tipo: "defuncion",
    p_pendientes: "uno_por_uno",
    p_decisiones: [
      {
        pendiente_id: psql(
          `select id from public.pendientes where estancia_id = '${d.estanciaId}'`,
        ),
        decision: "no_aplica",
      },
    ],
  });
  await expect(pendientesAbiertos(page, 0)).toBeVisible(T);
  await page.goBack();
  await expect(page.getByText("No está en el censo").locator("visible=true")).toBeVisible(T);
  await expect(pregunta).toHaveCount(0);
});

test("«atrás» sin red: la pantalla sigue, dice «Actualizando» y se pone al día al volver la red", async ({
  page,
  context,
}) => {
  const d = await sembrar();
  await entrarComoResidente(page, d.s);
  await page.goto(`/censo/${d.estanciaId}/grave`);
  const pantalla = page.locator("main").locator("visible=true").first();
  await esperarHidratacion(pantalla.getByRole("button").first());
  await ir(page, "/mas");
  await d.cambiarCama("377");
  await context.setOffline(true);
  await page.goBack();
  await expect(pantalla).toContainText("301");
  await expect(actualizando(page)).toBeVisible();
  await page.waitForTimeout(4_000);
  await expect(pantalla).toContainText("301");
  await expect(actualizando(page)).toBeVisible();
  await context.setOffline(false);
  await expect(pantalla).toContainText("377", T);
  await expect(actualizando(page)).toHaveCount(0, T);
});

async function enMedicosDeBase(page: Page) {
  const j = await sembrarJefatura();
  const nombre = `Medico Prueba Atras ${Math.random().toString(16).slice(2, 8)}`;
  const id = await idDe(j.servicioId, j.medicos[1]);
  await entrarJefe(page, j);
  await page.goto("/configuracion/personas/medicos");
  const renglon = page.locator(`[data-persona='${id}']`).locator("visible=true").first();
  await expect(renglon).toContainText(j.medicos[1]);
  /** Otra persona le corrige el nombre. */
  const cambiarNombre = () =>
    psql(`update public.personal set nombre_completo = '${nombre}' where id = '${id}'`);
  return { renglon, nombre, cambiarNombre };
}

test("«atrás» a Médicos de base: se ve el nombre que cambió otra persona", async ({ page }) => {
  const { renglon, nombre, cambiarNombre } = await enMedicosDeBase(page);
  await ir(page, "/hoy");
  await expect(page.getByRole("heading", { level: 1, name: "Resumen de piso" })).toBeVisible();
  await page.waitForTimeout(3_000);
  cambiarNombre();
  await page.goBack();
  await expect(renglon).toContainText(nombre, T);
  await expect(actualizando(page)).toHaveCount(0, T);
});

test("«atrás» con algo escrito y la lectura lenta: se sigue escribiendo y no se pierde nada", async ({
  page,
}) => {
  const { renglon, nombre, cambiarNombre } = await enMedicosDeBase(page);
  const campo = page.getByRole("searchbox").locator("visible=true").first();
  await esperarHidratacion(campo);
  await campo.fill("prueba");
  // Elegir a alguien cambia la dirección sin navegar.
  await renglon.click();
  await expect(page).toHaveURL(/[?]persona=/);
  const direccion = page.url();
  await ir(page, "/mas");
  cambiarNombre();
  await page.route("**/*", async (ruta) => {
    const h = ruta.request().headers();
    if (h["rsc"] && !h["next-router-prefetch"]) await new Promise((ok) => setTimeout(ok, 3_000));
    await ruta.fallback();
  });
  await page.goBack();
  await expect(campo).toHaveValue("prueba");
  await expect(actualizando(page)).toBeVisible();
  await campo.focus();
  await campo.press("Home");
  await campo.press("Delete");
  await campo.press("ArrowRight");
  await expect(renglon).toContainText(nombre, T);
  await expect(campo).toHaveValue("rueba");
  await expect(campo).toBeFocused();
  expect(await campo.evaluate((x: HTMLInputElement) => x.selectionStart)).toBe(1);
  await expect(renglon).toHaveAttribute("aria-current", "true");
  expect(page.url()).toBe(direccion);
  await expect(actualizando(page)).toHaveCount(0, T);
});

test("«atrás» y enseguida otro módulo: el toque no espera a la relectura", async ({ page }) => {
  const d = await sembrar();
  await entrarComoResidente(page, d.s);
  await page.goto("/mas");
  const censo = page.locator('nav a[href="/censo"]').locator("visible=true").first();
  await esperarHidratacion(censo);
  await censo.click();
  const fila = page.locator("tr[data-clave]", { hasText: d.nombre });
  await expect(fila).toBeVisible();
  await page.waitForTimeout(3_000);
  const relectura = page.waitForRequest((r) => {
    const h = r.headers();
    return !!h["rsc"] && !h["next-router-prefetch"] && new URL(r.url()).pathname === "/mas";
  });
  await page.route("**/*", async (ruta) => {
    const h = ruta.request().headers();
    if (h["rsc"] && !h["next-router-prefetch"]) await new Promise((ok) => setTimeout(ok, 6_000));
    await ruta.fallback();
  });
  await page.goBack();
  await expect(page).toHaveURL(/\/mas$/);
  await relectura;
  await censo.click();
  await expect(fila).toBeVisible({ timeout: 2_000 });
  await expect(page).toHaveURL(/\/censo$/);
});

/** Los ocho pasos que se abren desde el paciente, cada uno en su pantalla. */
const PASOS: [string, Partial<OpcionesPaciente>?][] = [
  ["egreso"],
  ["grave"],
  ["cama"],
  ["fuera"],
  ["alta-demorada", { estado: "listo_para_alta" }],
  ["tercer-nivel"],
  ["actualizar"],
  ["requiere-cirugia"],
];
for (const [paso, o] of PASOS)
  test(`«atrás» en el acto, antes de que la otra pantalla termine de llegar: ${paso} se relee`, async ({
    page,
  }) => {
    const d = await sembrar(o);
    await entrarComoResidente(page, d.s);
    await page.goto(`/censo/${d.estanciaId}/${paso}`);
    const pantalla = page.locator("main").locator("visible=true").first();
    await esperarHidratacion(pantalla.getByRole("button").first());
    await d.cambiarCama("377");
    let releyo = 0;
    page.on("request", (r) => {
      if (esRelectura(r, `/censo/${d.estanciaId}/${paso}`)) releyo += 1;
    });
    // En cuanto Next pone la dirección de Más se regresa, y el teléfono sigue ocupado un momento.
    await page.evaluate(() => {
      const poner = history.pushState.bind(history);
      history.pushState = (estado, titulo, url) => {
        poner(estado, titulo, url);
        if (!String(url).includes("/mas")) return;
        history.pushState = poner;
        history.back();
        const hasta = performance.now() + 120;
        while (performance.now() < hasta);
      };
      const w = window as unknown as { next: { router: { push: (h: string) => void } } };
      w.next.router.push("/mas");
    });
    await expect.poll(() => releyo, T).toBeGreaterThan(0);
    await expect(page).toHaveURL((u) => u.pathname.endsWith(`/${paso}`));
    await expect(actualizando(page)).toHaveCount(0, T);
    // Donde el paso dice la cama, dice la de ahora.
    await expect(pantalla).not.toContainText(/\b301\b/);
  });
