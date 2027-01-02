import { expect, test, type Locator, type Page } from "@playwright/test";
import { cuentaDelSuplente } from "./apoyo/dos-personas";
import { elegirSistema, proveedorDe, sembrarContratoDhs } from "./apoyo/material";
import {
  chip,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { rutaAparte } from "./apoyo/red";
import {
  darPin,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
} from "./apoyo/supabase";

/**
 * Las pantallas que cambian su dirección sin navegar (lib/navegacion/direccion-propia.ts): con red lenta,
 * dos lecturas de la página van a la vez (la de un guardado y la de otra persona) y nada se recarga: lo
 * abierto y lo escrito siguen, y la dirección es la de lo que se ve. También al volver con «atrás».
 * Datos ficticios; todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});
const T = { timeout: 30_000 };
const COMPUTADORA = { width: 1440, height: 900 };
const TELEFONO = { width: 390, height: 844 };
const APARTE = [rutaAparte("miServicio"), rutaAparte("pasePorPaciente")];
const direccion = (page: Page) => new URL(page.url()).searchParams;

/**
 * Desde aquí, las lecturas de la página esperan hasta `soltar` (como en una red lenta: salen las dos antes
 * de que llegue ninguna). `documentos`: las cargas enteras; no debe haber ninguna.
 */
async function lecturasQueEsperan(page: Page) {
  const documentos: string[] = [];
  page.on("request", (r) => {
    if (r.isNavigationRequest()) documentos.push(r.url());
  });
  let soltar!: () => void;
  const libre = new Promise<void>((r) => (soltar = r));
  let esperando = 0;
  await page.route("**/*", async (ruta) => {
    const h = ruta.request().headers();
    // Mi servicio en el teléfono y el pase leen sus datos aparte; con el registro, sin releer la página.
    const suya = h["rsc"]
      ? !h["next-router-prefetch"]
      : APARTE.some((r) => r.test(ruta.request().url()));
    if (ruta.request().method() === "GET" && suya) {
      esperando += 1;
      await libre;
    }
    await ruta.fallback();
  });
  return {
    documentos,
    soltar,
    van: (n: number) => expect.poll(() => esperando, T).toBeGreaterThanOrEqual(n),
  };
}

/**
 * Con el registro de cambios encendido la pantalla no pide dos lecturas a la vez: la del cambio de la otra
 * persona espera a que llegue la primera.
 */
const A_LA_VEZ = process.env.E2E_POR_CAMBIOS === "1" ? 1 : 2;

/** Las lecturas van en camino: se escribe, llegan y todo sigue. */
async function nadaSePierde(
  page: Page,
  red: Awaited<ReturnType<typeof lecturasQueEsperan>>,
  escribir: () => Promise<void>,
  sigue: () => Promise<void>,
) {
  await red.van(A_LA_VEZ);
  await escribir();
  red.soltar();
  await page.waitForTimeout(3_000);
  expect(red.documentos).toEqual([]);
  await page.waitForLoadState("networkidle", T);
  expect(red.documentos).toEqual([]);
  await sigue();
}

/** Como un toque a un enlace: dentro de la app, sin volver a cargarla. */
async function ir(page: Page, ruta: string) {
  await page.evaluate(
    (r) =>
      (window as unknown as { next: { router: { push(r: string): void } } }).next.router.push(r),
    ruta,
  );
  await expect(page).toHaveURL((u) => u.pathname === ruta, T);
}

/** Una cirugía del paciente de Piso en la semana, quien mira modera, y otra persona con su cuenta. */
async function sembrar() {
  const e = await sembrarMiServicio();
  const jefe = await clienteJefe(e.j);
  const { error } = await jefe.schema("app").rpc("fn_ms_programar", {
    p_ref_tipo: "estancia",
    p_ref_id: e.piso,
    p_sala: e.sala1,
    p_fecha: e.dia(1),
    p_turno: "matutino",
    p_espacio: 1,
    p_duracion_min: 60,
    p_codigos: {
      procedimiento_cie9: "79.35",
      procedimiento_texto: "RAFI de prueba",
      diagnostico_cie10: "S72.3",
      diagnostico_texto: "Fractura de prueba",
    },
  } as never);
  expect(error).toBeNull();
  psql(`insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
        values ('${e.unidadId}', '${e.servicioId}', '${e.jefePersonal}', '${e.servicioId}')
        on conflict do nothing`);
  const otra = await clienteJefe(await cuentaDelSuplente(e));
  /** Otra persona le cambia la cama al de Piso: solo lo avisa el canal de Piso. */
  const cambiarCama = async (cama: string) => {
    const r = await otra
      .schema("app")
      .rpc("fn_cambiar_cama", { p_estancia: e.piso, p_cama: cama } as never);
    expect(r.error).toBeNull();
  };
  return { e, cambiarCama };
}
/** Los canales ya oyen y la comparación de la entrada terminó. */
const alDia = (page: Page) => page.waitForTimeout(3_000);

// ── La mesa de la colegiada ───────────────────────────────────────────────────────────────────────
const suya = (page: Page) => page.getByRole("button", { name: /R\.M\.K\./ }).first();

async function abrirMesa(page: Page, e: Escenario, telefono: boolean) {
  await page.goto(
    `/quirofano/colegiada?semana=${e.lunes}${telefono ? `&vista=dia&dia=${e.dia(1)}` : ""}`,
  );
  if (telefono) {
    const lista = page.locator("[data-ver-cirugias]");
    await esperarHidratacion(lista);
    await lista.click();
    await expect.poll(() => direccion(page).get("vista")).toBe("todos");
    await lista.click();
    await expect.poll(() => direccion(page).get("vista")).toBeNull();
  } else {
    const vistas = page.getByRole("group", { name: "Vista" });
    await esperarHidratacion(vistas.getByRole("button", { name: "Día" }));
    await vistas.getByRole("button", { name: "Todos" }).click();
    await vistas.getByRole("button", { name: "Semana" }).click();
    await expect.poll(() => direccion(page).get("vista")).toBe("semana");
  }
  await expect(suya(page)).toBeVisible(T);
}
async function ponerDonador(page: Page) {
  await suya(page).click();
  const hoja = page.getByRole("dialog").locator("[data-requisitos]");
  await hoja.getByRole("radio", { name: "1 donador" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
}

for (const [nombre, viewport] of [
  ["computadora", COMPUTADORA],
  ["teléfono", TELEFONO],
] as const)
  for (const atras of [false, true])
    test(`${nombre}: la mesa${atras ? ", al volver con «atrás»," : ""} no se recarga`, async ({
      page,
    }) => {
      const { e, cambiarCama } = await sembrar();
      await page.setViewportSize(viewport);
      await entrarJefe(page, e.j);
      await abrirMesa(page, e, viewport === TELEFONO);
      const antes = page.url();
      if (atras) {
        await ir(page, "/mas");
        await page.goBack();
        await expect(suya(page)).toBeVisible(T);
        expect(page.url()).toBe(antes);
      }
      await alDia(page);
      const red = await lecturasQueEsperan(page);
      await ponerDonador(page);
      await red.van(1);
      await cambiarCama("377");
      const hoja = page.getByRole("dialog").locator("[data-requisitos]");
      await nadaSePierde(
        page,
        red,
        () => suya(page).click(),
        async () => {
          await expect(hoja.getByRole("radio", { name: "1 donador" })).toHaveAttribute(
            "aria-checked",
            "true",
          );
          expect(page.url()).toBe(antes);
        },
      );
    });

test("la programación oficial no se recarga y lo escrito sigue", async ({ page }) => {
  const { e, cambiarCama } = await sembrar();
  psql(`update public.programaciones_quirofano set sala_id = '${e.sala3}', turno = 'vespertino', estado = 'programada',
               inicio = ('${e.dia(1)}'::timestamp + interval '15 hours') at time zone app.zona_horaria_unidad('${e.unidadId}'),
               fin = ('${e.dia(1)}'::timestamp + interval '16 hours') at time zone app.zona_horaria_unidad('${e.unidadId}')
         where unidad_id = '${e.unidadId}' and liberada_en is null
           and cirugia_id = (select id from public.cirugias where estancia_id = '${e.piso}')`);
  await page.setViewportSize(COMPUTADORA);
  await entrarJefe(page, e.j);
  await page.goto(`/quirofano/colegiada/oficial?dia=${e.dia(2)}`);
  const martes = page.locator(`[data-dia='${e.dia(1)}']`).first();
  await esperarHidratacion(martes);
  await martes.click();
  await expect.poll(() => direccion(page).get("dia")).toBe(e.dia(1));
  const turno = page.locator("[data-anestesiologo-turno]").first();
  const campo = page.getByLabel("Buscar o escribir un nombre");
  await expect(turno).toBeVisible(T);
  await alDia(page);
  const red = await lecturasQueEsperan(page);
  await turno.click();
  await campo.fill("Dra. Ficticia Uno");
  await page.locator("[data-poner-nuevo]").click();
  await expect(campo).toHaveCount(0);
  await red.van(1);
  await cambiarCama("377");
  await nadaSePierde(
    page,
    red,
    async () => {
      await turno.click();
      await campo.fill("Texto a medias");
    },
    async () => {
      await expect(campo).toHaveValue("Texto a medias");
      await expect(page.locator("[data-programacion-oficial]")).toHaveAttribute(
        "data-programacion-oficial",
        e.dia(1),
      );
      await expect(turno).toContainText("Dra. Ficticia Uno");
      expect(direccion(page).get("dia")).toBe(e.dia(1));
    },
  );
});

test("teléfono: Mi servicio tras «Programar» no se recarga y lo escrito sigue", async ({
  page,
}) => {
  const { e, cambiarCama } = await sembrar();
  psql(`update public.cirugias set procedimiento_planeado_cie9 = null where id = '${e.cx.rosa}'`);
  await page.setViewportSize(TELEFONO);
  await entrarJefe(page, e.j);
  await page.goto(`/quirofano?vista=dia&fecha=${e.dia(1)}&programar=${e.cx.maria}`);
  const toma = page.locator("[data-ms-toma]");
  await expect(toma).toBeVisible(T);
  await expect.poll(() => direccion(page).has("programar")).toBe(false);
  await toma.getByRole("button", { name: "Cancelar" }).click();
  await expect(toma).toHaveCount(0);
  await alDia(page);
  const red = await lecturasQueEsperan(page);
  await cambiarCama("377");
  await red.van(1);
  await cambiarCama("378");
  const campo = page.getByRole("dialog").locator("[data-codigo-operacion]").getByRole("combobox");
  await nadaSePierde(
    page,
    red,
    async () => {
      await chip(page, e.prog.rosa).click();
      await page.getByRole("dialog").getByRole("button", { name: "Poner código" }).click();
      await campo.fill("Texto a medias");
    },
    async () => {
      await expect(campo).toHaveValue("Texto a medias");
      expect(direccion(page).has("programar")).toBe(false);
      expect(direccion(page).get("fecha")).toBe(e.dia(1));
    },
  );
});

for (const [equipo, medida, rutas] of [
  ["computadora", { width: 1280, height: 900 }, ["/hoy", "/censo", "/pendientes", "/hoy"]],
  ["teléfono", TELEFONO, ["/quirofano/solicitudes", "/quirofano/mas", "/quirofano/colegiada"]],
] as const)
  test(`${equipo}: la que llegó de «Programar» y se canceló no vuelve a tomarse con «atrás»`, async ({
    page,
  }) => {
    const { e } = await sembrar();
    await page.setViewportSize(medida);
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano?vista=dia&fecha=${e.dia(1)}&programar=${e.cx.maria}`);
    const toma = page.locator("[data-ms-toma], [data-ms-banda='tomada']").filter({ visible: true });
    await expect(toma).toBeVisible(T);
    await expect.poll(() => direccion(page).has("programar")).toBe(false);
    await toma.getByRole("button", { name: "Cancelar" }).click();
    await expect(toma).toHaveCount(0);
    // Tantas pantallas que Next ya no guarda la de Quirófano y la arma otra vez.
    for (const ruta of rutas) {
      await page.locator(`a[href="${ruta}"]`).filter({ visible: true }).first().click();
      await expect.poll(() => new URL(page.url()).pathname, T).toBe(ruta);
      await page.waitForLoadState("networkidle");
    }
    for (const ruta of [...rutas.slice(0, -1).reverse(), "/quirofano"]) {
      await page.goBack();
      await expect.poll(() => new URL(page.url()).pathname).toBe(ruta);
      await page.waitForLoadState("networkidle");
    }
    await expect(chip(page, e.prog.rosa)).toBeVisible(T);
    await expect(toma).toHaveCount(0);
    await expect.poll(() => direccion(page).has("programar")).toBe(false);
  });

test("el pase, al volver con «atrás», no se recarga y lo escrito sigue", async ({ page }) => {
  const { e, cambiarCama } = await sembrar();
  await page.setViewportSize(COMPUTADORA);
  await entrarJefe(page, e.j);
  // Sin `filtro`: el pase completa su dirección al abrir.
  await page.goto(`/hoy/pase?paciente=${e.piso}`);
  const tarjeta = page.locator("[data-tarjeta-pase][data-actual]:visible");
  await expect(tarjeta).toHaveAttribute("data-tarjeta-pase", e.piso, T);
  await expect.poll(() => direccion(page).has("filtro")).toBe(true);
  const antes = page.url();
  await ir(page, "/mas");
  await page.goBack();
  await expect(tarjeta).toBeVisible(T);
  await expect(page).toHaveURL(antes);
  await alDia(page);
  const red = await lecturasQueEsperan(page);
  await cambiarCama("377");
  await red.van(1);
  await cambiarCama("378");
  const campo = page
    .getByRole("dialog", { name: "Agregar pendiente" })
    .getByRole("textbox", { name: "Pendiente" });
  await nadaSePierde(
    page,
    red,
    async () => {
      await page.locator("body").press("p");
      await campo.fill("Texto a medias");
    },
    async () => {
      await expect(campo).toHaveValue("Texto a medias");
      await expect(tarjeta).toContainText("378");
      expect(page.url()).toBe(antes);
    },
  );
});

// ── El proveedor ──────────────────────────────────────────────────────────────────────────────────
/** Un proveedor con dos cirugías por confirmar, ya en su página. */
async function entrarProveedor(page: Page) {
  const e = await sembrarMiServicio();
  const jefe = await clienteJefe(e.j);
  const proveedor = await proveedorDe(e, await sembrarContratoDhs(e, jefe));
  psql(`update public.cirugias set procedimiento_planeado_cie9 = '79.35',
               procedimiento_planeado_texto = 'RAFI de cadera derecha', diagnostico_cie10 = 'S72.1',
               diagnostico_texto = 'Fractura de prueba' where id in ('${e.cx.ana}', '${e.cx.luis}')`);
  darPin(
    psql(
      `select id from public.personal where servicio_id = '${e.servicioId}' and tipo = 'proveedor'`,
    ),
    PIN_DE_PRUEBA,
  );
  const tamano = page.viewportSize()!;
  await page.setViewportSize(COMPUTADORA);
  await entrarJefe(page, e.j);
  for (const cual of ["ana", "luis"]) {
    await page.goto(`/quirofano?vista=dia&fecha=${e.dia(0)}`);
    await chip(page, e.prog[cual]).first().click(T);
    await page.getByRole("button", { name: "Elegir material" }).click();
    await elegirSistema(page, "DHS", "Guardar material");
    await page
      .getByRole("dialog", { name: "Material guardado" })
      .getByRole("button", { name: "Listo" })
      .click(T);
  }
  // Su sesión, en las cookies de este navegador.
  const cookie = (await page.context().cookies())
    .find((c) => /auth-token/.test(c.name))!
    .name.replace(/\.\d+$/, "");
  const { data } = await proveedor.auth.getSession();
  const valor = `base64-${Buffer.from(JSON.stringify(data.session)).toString("base64url")}`;
  await page.goto("about:blank");
  await page.context().clearCookies();
  const trozos = valor.match(/.{1,3000}/g)!;
  await page.context().addCookies(
    trozos.map((value, i) => ({
      name: trozos.length > 1 ? `${cookie}.${i}` : cookie,
      value,
      domain: "127.0.0.1",
      path: "/",
    })),
  );
  await page.setViewportSize(tamano);
  await page.goto("/proveedor");
  await verSusCirugias(page);
}
async function verSusCirugias(page: Page) {
  const ver = page.getByRole("button", { name: /^Ver el / });
  const primera = page.locator(".prv-cirugia").first();
  // En domingo ya se ve la semana que viene.
  await expect(ver.or(primera).first()).toBeVisible(T);
  if (await ver.isVisible()) {
    await esperarHidratacion(ver);
    await ver.click();
  }
  await esperarHidratacion(primera);
}
const cirugiaDe = (page: Page, nombre: string): Locator =>
  page.locator(".prv-cirugia").filter({ hasText: nombre });
/** Sale de la app y vuelve (mira un mensaje y regresa). */
const irYVolver = (page: Page) =>
  page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));

for (const [nombre, viewport] of [
  ["computadora", COMPUTADORA],
  ["teléfono", TELEFONO],
] as const)
  test(`${nombre}: el proveedor sale y vuelve dos veces, y su nota sigue`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await entrarProveedor(page);
    await cirugiaDe(page, "Luis Chan").click();
    await expect.poll(() => direccion(page).has("solicitud")).toBe(true);
    const antes = page.url();
    const nota = page.locator(".prv-nota input");
    const red = await lecturasQueEsperan(page);
    await irYVolver(page);
    await red.van(1);
    await irYVolver(page);
    await nadaSePierde(
      page,
      red,
      () => nota.fill("Texto a medias"),
      async () => {
        await expect(nota).toHaveValue("Texto a medias");
        await expect(page.locator(".prv-detalle h2")).toContainText("Luis Chan");
        expect(page.url()).toBe(antes);
      },
    );
  });

test("teléfono: el proveedor va y viene con «atrás» y «adelante», y al volver a entrar no se recarga", async ({
  page,
}) => {
  await page.setViewportSize(TELEFONO);
  await entrarProveedor(page);
  const detalle = page.locator(".prv-detalle:visible h2");
  const seccion = (nombre: RegExp) => page.getByRole("button", { name: nombre });
  await seccion(/^Concentrado/).click();
  await expect(seccion(/^Concentrado/)).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(seccion(/^Cirugías/)).toHaveAttribute("aria-current", "page");
  await verSusCirugias(page);
  await cirugiaDe(page, "Luis Chan").click();
  await expect(detalle).toContainText("Luis Chan");
  await irYVolver(page);
  await page.waitForLoadState("networkidle", T);
  await expect(detalle).toContainText("Luis Chan");
  await page.goBack();
  await expect(detalle).toHaveCount(0);
  expect(direccion(page).has("solicitud")).toBe(false);
  await page.goForward();
  await expect(detalle).toContainText("Luis Chan");
  await expect.poll(() => direccion(page).has("solicitud")).toBe(true);
  const antes = page.url();

  // A «Mi cuenta» y de regreso, con dos lecturas a la vez.
  await ir(page, "/mi-acceso");
  await page.goBack();
  await expect(detalle).toContainText("Luis Chan");
  await expect(page).toHaveURL(antes);
  await page.waitForTimeout(2_000);
  const red = await lecturasQueEsperan(page);
  await irYVolver(page);
  await red.van(1);
  await irYVolver(page);
  const nota = page.locator(".prv-nota input:visible");
  await nadaSePierde(
    page,
    red,
    () => nota.fill("Texto a medias"),
    async () => {
      await expect(nota).toHaveValue("Texto a medias");
      expect(page.url()).toBe(antes);
    },
  );
  await page.goBack();
  await expect(detalle).toHaveCount(0);
});
