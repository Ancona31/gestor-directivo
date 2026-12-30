import { devices, expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { impresiones, simularImpresora } from "./apoyo/impresion";
import { elegirCamara, fotoDeHoja, usarRecorte } from "./apoyo/recorte";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Correcciones de Ángel del 25-dic-2026: las dos imágenes del operado («Lesión, antes» y «Control,
// después») con su foto o «No aplica»; evidencia desde la ficha antes y después de completar; «¿Quedó
// hecho?» recuerda la foto guardada; «Imprimir todas» avanza cada solicitud también con el médico de
// base y dice cuál faltó. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const nss = () => String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10);

async function ingresar(j: Jefatura, nombre: string, cama: string) {
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "T14.2",
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: nss(),
    p_agregado: "1M1950OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: cama,
    p_requiere_protocolo: true,
  });
  if (error) throw new Error(`ingreso: ${error.message}`);
  return { d, estanciaId: (data as { estancia_id: string }).estancia_id };
}

const operar = (estanciaId: string) =>
  psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id, estado,
          diagnostico_cie10, cerrada_por, entrada_quirofano, salida_quirofano, sangrado_ml)
        select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', e.medico_tratante_id, 'realizada', 'S72.0',
               e.medico_tratante_id, now() - interval '3 hours', now() - interval '2 hours', 50
          from public.estancias e where e.id = '${estanciaId}'`);

async function entrar(browser: Browser, j: Jefatura, persona: string, celular = false) {
  const ctx = await browser.newContext({
    ...(celular ? devices["iPhone 15"] : { viewport: { width: 1440, height: 900 } }),
    ...(celular ? { defaultBrowserType: undefined } : {}),
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, persona)}`);
  await expect(page).toHaveURL(/\/(hoy|proteger)$/);
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/hoy$/);
  }
  return page;
}

async function ficha(page: Page, estanciaId: string, nombre: string) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  const f = page.getByRole("dialog", { name: nombre, exact: true });
  await page.waitForLoadState("load");
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

const estado = (estanciaId: string, tipo: string) =>
  psql(`select string_agg(p.estado::text, ',' order by p.creado_en, p.id) from public.pendientes p
         where p.estancia_id = '${estanciaId}' and p.tipo = '${tipo}'
           and not exists (select from public.pendientes s where s.anterior_id = p.id)`);

/** Los textos de las secciones plegadas que no caben o que pueden salir con «…». */
const recortados = (f: Locator) =>
  f.locator('[data-seccion-ficha][data-abierta="no"] > h3 > button').evaluateAll((botones) =>
    botones
      .flatMap((b) => [b, ...b.querySelectorAll<HTMLElement>("span")])
      .filter((x) => x.textContent?.trim())
      .filter(
        (x) =>
          getComputedStyle(x).textOverflow === "ellipsis" ||
          // Lo que va en línea mide 0: lo mide el bloque que lo contiene.
          (x.clientWidth > 0 && x.scrollWidth > x.clientWidth),
      )
      .map((x) => `${x.textContent}: ${x.scrollWidth} de ${x.clientWidth}`),
  );

test("operado: dos renglones de imagen, la lesión fuera del protocolo; «No aplica» se cambia y la foto de control cierra su pendiente", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Operado";
  const j = await sembrarJefatura();
  const { estanciaId } = await ingresar(j, nombre, "IO-1");
  operar(estanciaId);
  const page = await entrar(browser, j, j.residente, true);
  const f = await ficha(page, estanciaId, nombre);
  const bloque = f.getByRole("region", { name: "Resultado de la cirugía" });
  await expect(bloque.locator("[data-imagen-operado]")).toHaveCount(2);
  await expect(
    f
      .getByRole("region", { name: "Protocolo prequirúrgico" })
      .getByText("Radiografía de la lesión"),
  ).toHaveCount(0);

  // Un toque: no aplica. Y se puede cambiar.
  await bloque.getByRole("button", { name: "No aplica: Lesión, antes" }).click();
  await expect.poll(() => estado(estanciaId, "rx_lesion")).toBe("cancelado");
  await expect(bloque.getByRole("button", { name: "Tomar foto: Lesión, antes" })).toHaveCount(0);
  await bloque.getByRole("button", { name: "Cambiar: Lesión, antes" }).click();
  await expect.poll(() => estado(estanciaId, "rx_lesion")).toBe("abierto");
  await expect(bloque.getByRole("button", { name: "Tomar foto: Lesión, antes" })).toBeVisible();

  // La foto de control cierra su pendiente; otra después es opcional.
  await bloque.getByRole("button", { name: "Tomar foto: Control, después" }).click();
  const hoja = page.getByRole("dialog", { name: "Fotos del control" });
  const elegir = page.waitForEvent("filechooser");
  await hoja.locator("#tarjeta-ap").click();
  await (
    await elegir
  ).setFiles({ name: "rx.jpg", mimeType: "image/jpeg", buffer: await fotoDeHoja(page) });
  await expect(hoja.locator("#tarjeta-ap")).toHaveAccessibleName(/Repetir foto/, {
    timeout: 20_000,
  });
  await hoja.locator("[data-guardar-estudio]").click();
  await expect(hoja).toBeHidden({ timeout: 20_000 });
  await expect.poll(() => estado(estanciaId, "rx_control")).toBe("resuelto");
  await expect(bloque.getByRole("button", { name: "Ver foto: Control, después" })).toBeVisible({
    timeout: 15_000,
  });

  // Con foto, «No aplica» la esconde sin borrarla; al cambiar, vuelve y no queda pendiente.
  await bloque.getByRole("button", { name: "Más: Control, después" }).click();
  await page.getByRole("menuitem", { name: "No aplica" }).click();
  await expect.poll(() => estado(estanciaId, "rx_control")).toBe("cancelado");
  await expect(bloque.getByRole("button", { name: "Ver foto: Control, después" })).toHaveCount(0);
  await bloque.getByRole("button", { name: "Cambiar: Control, después" }).click();
  await expect.poll(() => estado(estanciaId, "rx_control")).toBe("resuelto");
  await expect(bloque.getByRole("button", { name: "Ver foto: Control, después" })).toBeVisible({
    timeout: 15_000,
  });
  await page.context().close();
});

test("evidencia desde la ficha: «¿Quedó hecho?» recuerda la foto guardada y, ya hecho, el clip sigue", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Evidencia";
  const j = await sembrarJefatura();
  const { d, estanciaId } = await ingresar(j, nombre, "IO-2");
  const { error } = await d.schema("app").rpc("fn_crear_pendiente", {
    p_estancia: estanciaId,
    p_tipo: "otro",
    p_descripcion: "Cambiar férula",
  } as never);
  if (error) throw new Error(error.message);
  const page = await entrar(browser, j, j.residente);
  const f = await ficha(page, estanciaId, nombre);
  const clip = f.getByRole("button", { name: "Agregar evidencia: Cambiar férula" });
  await clip.click();
  const hoja = page.getByRole("dialog", { name: "¿Quedó hecho?" });
  const elegir = page.waitForEvent("filechooser");
  await hoja.locator("[data-foto-evidencia]").click();
  await (
    await elegir
  ).setFiles({ name: "f.jpg", mimeType: "image/jpeg", buffer: await fotoDeHoja(page) });
  await usarRecorte(page);
  await expect(hoja.locator("[data-foto-guardada]")).toBeVisible({ timeout: 20_000 });
  await hoja.getByText("Cerrar", { exact: true }).click();
  await expect(hoja).toBeHidden();
  // Se vuelve a abrir: la foto sigue contada.
  await clip.click();
  await expect(hoja.locator("[data-foto-guardada]")).toContainText("Guardada", { timeout: 15_000 });
  await hoja.getByRole("button", { name: "Hecho", exact: true }).click();
  await expect(hoja).toBeHidden({ timeout: 15_000 });
  await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
  const hechos = page.getByRole("dialog", { name: "Otros pendientes completados" });
  await hechos.getByRole("button", { name: "Agregar evidencia: Cambiar férula" }).last().click();
  await elegirCamara(page);
  await page.context().close();
});

test("«Imprimir todas» con el médico de base: cada solicitud pasa a «recabar» y, si una no se marca, se dice cuál", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Solicitudes";
  const j = await sembrarJefatura();
  const { estanciaId } = await ingresar(j, nombre, "IO-3");
  const porPedir = () =>
    Number(
      psql(`select count(*) from public.pendientes p where p.estancia_id = '${estanciaId}' and p.estado = 'abierto'
              and p.tipo = any (app.tipos_de_solicitud())
              and not exists (select from public.pendiente_solicitudes s where s.pendiente_id = p.id and s.deshecha_en is null)`),
    );
  const page = await entrar(browser, j, j.medicos[0]);
  await page.addInitScript(simularImpresora);
  await page.goto("/pendientes");
  await page.locator('[data-documento="solicitudes"]').click();
  const hoja = page.getByRole("dialog", { name: "Imprimir solicitudes" });
  const antes = porPedir();
  expect(antes).toBeGreaterThan(1);
  // Una deja de estar abierta entre el PDF y la marca: las demás siguen.
  await page.route("**/api/formatos/todas", async (ruta) => {
    const r = await ruta.fetch();
    psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica',
                 cierre_nota = 'Ya no hace falta'
           where estancia_id = '${estanciaId}' and tipo = 'ecg'`);
    await ruta.fulfill({ response: r });
  });
  await hoja.locator("[data-imprimir-todas-boton]").click();
  await expect(hoja.getByRole("alert")).toContainText(
    /No se anotó como impresa: Electrocardiograma/,
    {
      timeout: 60_000,
    },
  );
  expect(porPedir()).toBe(0);
  await page.context().close();
});

/** Pone una foto de prueba en «AP» de la hoja abierta. */
async function ponerFoto(page: Page) {
  const hoja = page.getByRole("dialog", { name: "Fotos del control" });
  const elegir = page.waitForEvent("filechooser");
  await hoja.locator("#tarjeta-ap").click();
  await (
    await elegir
  ).setFiles({ name: "rx.jpg", mimeType: "image/jpeg", buffer: await fotoDeHoja(page) });
  await expect(hoja.locator("#tarjeta-ap")).toHaveAccessibleName(/Repetir foto/, {
    timeout: 20_000,
  });
  return hoja;
}

test("dos personas: mientras una sube la foto de control otra marca «No aplica»; se lo dice y en un toque la deja", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Dos Personas";
  const j = await sembrarJefatura();
  const { d, estanciaId } = await ingresar(j, nombre, "IO-4");
  operar(estanciaId);
  // Entra el médico de base; el aparato del residente es la otra persona.
  const page = await entrar(browser, j, j.medicos[0]);
  const f = await ficha(page, estanciaId, nombre);
  const bloque = f.getByRole("region", { name: "Resultado de la cirugía" });
  await bloque.getByRole("button", { name: "Tomar foto: Control, después" }).click();
  const hoja = await ponerFoto(page);

  // La otra persona, desde su aparato.
  const visto = psql(`select id from public.pendientes where estancia_id = '${estanciaId}'
                         and tipo = 'rx_control' and estado = 'abierto'`);
  const { error } = await d.schema("app").rpc("fn_responder_estudio_de_imagen", {
    p_estancia: estanciaId,
    p_tipo: "rx_control",
    p_aplica: false,
    ...(visto ? { p_pendiente: visto, p_estado: "abierto" } : {}),
  } as never);
  if (error) throw new Error(error.message);

  await hoja.locator("[data-guardar-estudio]").click();
  await expect(hoja.getByRole("alert")).toContainText("Alguien marcó «No aplica» en el control", {
    timeout: 20_000,
  });
  await expect(hoja.getByRole("alert")).toContainText("Estudios y documentos");
  await expect(page.getByText("Foto de control guardada")).toHaveCount(0);
  expect(estado(estanciaId, "rx_control")).toBe("cancelado");

  await hoja.locator("[data-usar-foto]").click();
  await expect(hoja).toBeHidden({ timeout: 20_000 });
  await expect.poll(() => estado(estanciaId, "rx_control")).toBe("resuelto");
  await expect(bloque.getByRole("button", { name: "Ver foto: Control, después" })).toBeVisible({
    timeout: 15_000,
  });
  await page.context().close();
});

/** Guarda la foto de control con un tipo de lectura detenido: el censo, o el historial y las fotos de la ficha. */
async function conLecturaDetenida(page: Page, cual: "censo" | "ficha") {
  let soltar = () => {};
  let detener = false;
  const suelta = new Promise<void>((ok) => (soltar = ok));
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    const u = new URL(r.url());
    const esCenso = u.pathname === "/censo" && (!!r.headers()["rsc"] || r.method() === "POST");
    const esFicha = u.pathname.startsWith("/api/") && u.pathname.includes("ficha");
    if (detener && (cual === "censo" ? esCenso : esFicha)) {
      const respuesta = await ruta.fetch().catch(() => null);
      if (!respuesta) return ruta.abort().catch(() => {});
      if (r.method() !== "POST") {
        await suelta;
        return ruta.fulfill({ response: respuesta }).catch(() => {});
      }
      // La acción contesta lo suyo sin esperar a la pantalla releída que viene con ella (`t`), como cuando esa
      // parte llega después.
      const headers = respuesta.headers();
      delete headers["x-action-revalidated"];
      const body = (await respuesta.text()).replace(/^0:(\{.*\})$/m, (_, fila: string) => {
        return `0:${JSON.stringify({ ...JSON.parse(fila), t: undefined })}`;
      });
      return ruta.fulfill({ status: respuesta.status(), headers, body });
    }
    return ruta.fallback();
  });
  return { detener: () => (detener = true), soltar: () => soltar() };
}

for (const cual of ["censo", "ficha"] as const)
  test(`recién guardada la foto, con la lectura ${cual === "censo" ? "del censo" : "de la ficha"} atrasada: «No aplica» no choca con uno mismo, y con otra persona sí`, async ({
    browser,
  }) => {
    const nombre = "Paciente Prueba Lectura Atrasada";
    const j = await sembrarJefatura();
    const { d, estanciaId } = await ingresar(j, nombre, cual === "censo" ? "IO-6" : "IO-7");
    operar(estanciaId);
    const page = await entrar(browser, j, j.medicos[0]);
    // Nada llega en vivo: solo lo que la pantalla vuelve a leer.
    await page.context().routeWebSocket(/\/realtime\//, () => undefined);
    const f = await ficha(page, estanciaId, nombre);
    const bloque = f.getByRole("region", { name: "Resultado de la cirugía" });
    await bloque.getByRole("button", { name: "Tomar foto: Control, después" }).click();
    const hoja = await ponerFoto(page);
    const lectura = await conLecturaDetenida(page, cual);
    lectura.detener();
    await hoja.locator("[data-guardar-estudio]").click();
    // La foto sube antes de cerrarlo: con la máquina cargada tarda más de 5 s.
    await expect.poll(() => estado(estanciaId, "rx_control"), { timeout: 30_000 }).toBe("resuelto");
    const choque = page.getByText("Alguien más cambió esta respuesta");
    // Mientras tanto, o no se ofrece contestarla, o lo que se manda es lo que se ve.
    await page.waitForTimeout(3_000);
    const mas = bloque.getByRole("button", { name: "Más: Control, después" });
    const directo = bloque.getByRole("button", { name: "No aplica: Control, después" });
    let contestada = false;
    if (await mas.isVisible()) {
      await mas.click();
      const opcion = page.getByRole("menuitem", { name: "No aplica" });
      contestada = await opcion.isVisible();
      if (contestada) await opcion.click();
      else await page.keyboard.press("Escape");
    } else if (await directo.isVisible()) {
      await directo.click();
      contestada = true;
    }
    await expect
      .poll(() => estado(estanciaId, "rx_control"))
      .toBe(contestada ? "cancelado" : "resuelto");
    await expect(choque).toHaveCount(0);
    lectura.soltar();
    await expect(hoja).toBeHidden({ timeout: 20_000 });
    if (!contestada) {
      await mas.click();
      await page.getByRole("menuitem", { name: "No aplica" }).click();
    }
    await expect.poll(() => estado(estanciaId, "rx_control")).toBe("cancelado");
    await expect(choque).toHaveCount(0);
    // El de esta respuesta: un momento antes sigue a la vista el aviso de la foto, con el suyo.
    const contestado = page.getByRole("status").filter({ hasText: /: no aplica/ });
    await expect(contestado).toBeVisible({ timeout: 15_000 });
    await contestado.getByRole("button", { name: "Deshacer", exact: true }).click();
    await expect.poll(() => estado(estanciaId, "rx_control")).toBe("resuelto");
    await expect(choque).toHaveCount(0);

    // Otra persona la contesta dos veces; esta pantalla no lo sabe: ahora sí se le dice y no se pisa.
    const vigente = () =>
      psql(`select id from public.pendientes p where estancia_id = '${estanciaId}' and tipo = 'rx_control'
              and not exists (select from public.pendientes s where s.anterior_id = p.id)`);
    await expect(mas).toBeVisible();
    await page.waitForTimeout(1_500);
    // Con la máquina cargada, la lectura del «Deshacer» llegaba ya con lo de la otra persona.
    await page.route("**/*", (ruta) => {
      const r = ruta.request();
      const lee = !!r.headers()["rsc"] || new URL(r.url()).pathname.startsWith("/api/");
      return r.method() === "GET" && lee ? undefined : ruta.fallback();
    });
    for (const [aplica, visto] of [
      [false, "resuelto"],
      [true, "cancelado"],
    ] as const) {
      const { error } = await d.schema("app").rpc("fn_responder_estudio_de_imagen", {
        p_estancia: estanciaId,
        p_tipo: "rx_control",
        p_aplica: aplica,
        p_pendiente: vigente(),
        p_estado: visto,
      } as never);
      if (error) throw new Error(error.message);
    }
    await bloque.getByRole("button", { name: "Más: Control, después" }).click();
    await page.getByRole("menuitem", { name: "No aplica" }).click();
    await expect(choque).toBeVisible({ timeout: 15_000 });
    expect(estado(estanciaId, "rx_control")).toBe("resuelto");
    await page.context().close();
  });

test("«Deshacer» regresa justo a lo que había y la sección plegada nombra las dos imágenes que faltan", async ({
  browser,
}) => {
  const nombre = "Paciente Prueba Deshacer";
  const j = await sembrarJefatura();
  const { d, estanciaId } = await ingresar(j, nombre, "IO-5");
  operar(estanciaId);
  const abiertos = () =>
    psql(`select count(*) from public.pendientes where estancia_id = '${estanciaId}'
            and tipo = 'rx_lesion' and estado = 'abierto'`);
  // Sin ningún pendiente de la lesión: solo el control nace con la cirugía.
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'anulado',
               cierre_nota = 'Repetido' where estancia_id = '${estanciaId}' and tipo = 'rx_lesion'`);
  // Entra el médico de base; el aparato del residente es la otra persona.
  const page = await entrar(browser, j, j.medicos[0]);
  let f = await ficha(page, estanciaId, nombre);
  let bloque = f.getByRole("region", { name: "Resultado de la cirugía" });
  const plegar = bloque.getByRole("button", { name: /^Resultado de la cirugía/ });
  await plegar.click();
  await expect(plegar).toContainText("Faltan las fotos de la lesión y de control");
  // Se lee completo (baja de renglón), también en el teléfono más angosto, y así todo lo plegado.
  // La tarjeta se reacomoda en columnas un cuadro después de cambiar de ancho: se mide ya acomodada.
  for (const [width, columnas] of [
    [320, "1"],
    [390, "1"],
    [1440, "3"],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await expect(f.locator("[data-reticula-tarjeta]")).toHaveAttribute("data-columnas", columnas);
    await expect(plegar).toHaveAttribute("aria-expanded", "false");
    await expect(plegar).toBeVisible();
    expect(await recortados(f), `a ${width} px`).toEqual([]);
  }
  await plegar.click();

  const deshacer = page.getByRole("button", { name: "Deshacer", exact: true });
  await bloque.getByRole("button", { name: "No aplica: Lesión, antes" }).click();
  await deshacer.click();
  await expect(page.getByText("Se deshizo")).toBeVisible();
  await expect(bloque.getByRole("button", { name: "Tomar foto: Lesión, antes" })).toBeVisible();
  expect(abiertos()).toBe("0");

  // «Hecho · sin foto» → «No aplica» → «Deshacer»: hecho sin foto, no «Falta la foto».
  const { data, error } = await d.schema("app").rpc("fn_preparar_estudio_de_imagen", {
    p_tipo: "rx_lesion",
    p_estancia: estanciaId,
  } as never);
  if (error) throw new Error(error.message);
  const hecho = await d.schema("app").rpc("fn_resolver_pendiente", {
    p_pendiente: (data as unknown as { pendiente_id: string }).pendiente_id,
  } as never);
  if (hecho.error) throw new Error(hecho.error.message);
  f = await ficha(page, estanciaId, nombre);
  bloque = f.getByRole("region", { name: "Resultado de la cirugía" });
  await expect(bloque).toContainText("Hecho · sin foto");
  await bloque.getByRole("button", { name: "No aplica: Lesión, antes" }).click();
  await expect(bloque.getByRole("button", { name: "Cambiar: Lesión, antes" })).toBeVisible();
  await deshacer.click();
  await expect(bloque).toContainText("Hecho · sin foto", { timeout: 15_000 });
  expect(abiertos()).toBe("0");
  expect(estado(estanciaId, "rx_lesion").split(",").at(-1)).toBe("resuelto");
  await page.context().close();
});

test("«Imprimir todas» con más de 40 solicitudes: salen por tandas con un solo toque", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const { estanciaId } = await ingresar(j, "Paciente Prueba Tandas", "IO-6");
  psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
         where estancia_id = '${estanciaId}' and estado = 'abierto'`);
  psql(`insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen)
        select e.unidad_id, e.servicio_id, e.id, 'lab_especial', 'Laboratorio de prueba ' || n, 'manual'
          from public.estancias e, generate_series(1, 43) n where e.id = '${estanciaId}'`);
  const page = await entrar(browser, j, j.residente);
  await page.addInitScript(simularImpresora);
  await page.goto("/pendientes");
  await page.locator('[data-documento="solicitudes"]').click();
  const hoja = page.getByRole("dialog", { name: "Imprimir solicitudes" });
  await expect(hoja.locator("[data-imprimir-todas-boton]")).toContainText("Imprimir todas (43)");
  await hoja.locator("[data-imprimir-todas-boton]").click();
  await expect(page.getByText("43 solicitudes impresas")).toBeVisible({ timeout: 150_000 });
  expect((await impresiones(page)).llamadas).toBe(2);
  expect(
    psql(`select count(distinct s.pendiente_id) from public.pendiente_solicitudes s
            join public.pendientes p on p.id = s.pendiente_id
           where p.estancia_id = '${estanciaId}' and s.deshecha_en is null`),
  ).toBe("43");
  await page.context().close();
});
