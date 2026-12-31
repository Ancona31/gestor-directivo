import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { esAccion, perderLaSiguienteRespuesta } from "./apoyo/red";
import {
  esperarHidratacion,
  esperarTarjetaVisible,
  recibeToques,
  seAlcanzaALeer,
} from "./apoyo/reposo";
import { abrirSeccion } from "./apoyo/secciones";
import {
  crearEnlacePersona,
  dispositivoDe,
  envejecerSesion,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  sesionesDe,
  type Jefatura,
} from "./apoyo/supabase";

// Alergias, crónicas y anticoagulante en su renglón (Ángel, 26-dic-2026; 1345): «Ninguna» con un toque, agregar suma,
// quitar se confirma, «Deshacer», y dos personas a la vez no pierden nada. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const CAPTURAS = process.env.CAPTURAS_ANTECEDENTES;
const CELULAR = { width: 390, height: 844 };
const CHICO = { width: 320, height: 700 };
const ESCRITORIO = { width: 1280, height: 900 };

interface Caso {
  j: Jefatura;
  beto: string;
  estancia: string;
  nombre: string;
}

/**
 * Un servicio con Ana (la residente sembrada) y Beto; al paciente lo ingresa otra persona, con las tres preguntas. La
 * protección de los guardados nace apagada: cada prueba dice con cuál corre.
 */
async function sembrar(protegido: boolean): Promise<Caso> {
  const sufijo = Math.random().toString(36).slice(2, 7);
  const beto = `Beto Prueba ${sufijo}`;
  const quienIngresa = `Ingresa Prueba ${sufijo}`;
  const j = await sembrarJefatura({
    otrosResidentes: [
      { nombre: beto, grado: "R3", guardia: "B" },
      { nombre: quienIngresa, grado: "R1", guardia: "C" },
    ],
  });
  psql(`select app.proteger_guardados('${j.servicioId}', 'piso', ${protegido})`);
  const nombre = `Paciente Prueba ${sufijo}`;
  const d = await dispositivoDe(j.servicioId, quienIngresa);
  const { data, error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "T14.2",
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10),
    p_agregado: "1M2000OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: "301",
    p_requiere_protocolo: false,
    p_sin_contestar: ["cronicas", "alergias", "anticoagulante"],
  });
  if (error) throw new Error(`ingreso: ${error.message}`);
  return { j, beto, nombre, estancia: (data as { estancia_id: string }).estancia_id };
}

async function entrar(
  browser: Browser,
  c: Caso,
  persona: string,
  {
    viewport = CELULAR,
    tema = "light",
    enVivo = true,
  }: { viewport?: typeof CELULAR; tema?: "light" | "dark"; enVivo?: boolean } = {},
) {
  const ctx = await browser.newContext({
    viewport,
    hasTouch: viewport.width < 700,
    colorScheme: tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  if (!enVivo) await ctx.routeWebSocket(/\/realtime\//, () => undefined);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`/e/${await crearEnlacePersona(c.j.servicioId, persona)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  return page;
}

async function enFicha(page: Page, c: Caso) {
  await page.goto(`/censo?paciente=${c.estancia}`);
  const f = page.getByRole("dialog", { name: c.nombre, exact: true });
  await expect(f).toBeVisible({ timeout: 20_000 });
  await esperarHidratacion(f.locator("[data-antecedente] button").first());
  return f;
}
async function enPendientes(page: Page) {
  await page.goto("/pendientes");
  const lista = page.locator("[data-pendientes-de-hoy]");
  await esperarHidratacion(lista.locator("[data-antecedente] button").first());
  return lista;
}
const renglon = (donde: Locator, cual: string) => donde.locator(`[data-antecedente="${cual}"]`);
const dice = (r: Locator) => r.locator("[data-antecedente-anotado]");
const boton = (r: Locator, nombre: string | RegExp) => r.getByRole("button", { name: nombre });

const enBase = (c: Caso) =>
  psql(`select array_to_string(p.alergias, ',') || '|' || p.sin_alergias_conocidas
          || '|' || array_to_string(e.comorbilidades, ',') || '|' || coalesce(e.anticoagulante_detalle, '-')
          from public.estancias e join public.pacientes p on p.id = e.paciente_id where e.id = '${c.estancia}'`);
const abiertas = (c: Caso) =>
  psql(`select count(*) from public.pendientes
         where estancia_id = '${c.estancia}' and estado = 'abierto' and tipo::text like 'preguntar_%'`);

type Dispositivo = Awaited<ReturnType<typeof dispositivoDe>>;
/** Otra persona contesta sin pantalla, diciendo lo que veía. */
async function contesta(
  d: Dispositivo,
  c: Caso,
  pregunta: string,
  respuesta: string[],
  visto: string[] | null,
  clave: string = randomUUID(),
) {
  const { error } = await d.schema("app").rpc("fn_contestar_antecedente", {
    p_estancia: c.estancia,
    p_pregunta: pregunta,
    p_respuesta: respuesta,
    p_visto: { [pregunta]: visto },
    p_clave: clave,
    ...(respuesta.length === 0 ? { p_ninguna: true, p_confirmado: visto ?? undefined } : {}),
  });
  if (error) throw new Error(error.message);
}

/** El renglón ya no guarda nada. */
const yaGuardo = (r: Locator) => expect(r).not.toHaveAttribute("aria-busy", "true");

async function textoDePdf(pdf: Buffer): Promise<string> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
  let texto = "";
  for (let i = 1; i <= doc.numPages; i++)
    for (const x of (await (await doc.getPage(i)).getTextContent()).items)
      if ("str" in x) texto += `${x.str} `;
  return texto.replace(/\s+/g, " ");
}

/** La siguiente acción que lleve `con` tarda `ms`; con `cortar`, ni siquiera llega al servidor. */
async function estorbar(page: Page, con: string, ms: number, cortar = false) {
  let hecha = false;
  await page.route("**/*", async (ruta) => {
    const q = ruta.request();
    if (hecha || !esAccion(q) || !q.postData()?.includes(con)) return ruta.fallback();
    hecha = true;
    await new Promise((ok) => setTimeout(ok, ms));
    return cortar ? ruta.abort("connectionreset") : ruta.fallback();
  });
}

/** Red lenta de verdad: entre lo que contesta la acción y la pantalla releída pasan varios cuadros. */
async function redLenta(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 300,
    downloadThroughput: 50 * 1024,
    uploadThroughput: 50 * 1024,
  });
}

/** Todo lo que dijo el renglón, cuadro por cuadro, desde ahora hasta que se llame lo que devuelve. */
async function apuntarLoQueDice(r: Locator): Promise<() => Promise<string[]>> {
  const h = await r.evaluateHandle((el) => {
    const dichos: string[] = [];
    let sigue = true;
    const mirar = () => {
      const t = el.querySelector("[data-antecedente-anotado]")?.textContent ?? "";
      if (dichos.at(-1) !== t) dichos.push(t);
      if (sigue) requestAnimationFrame(mirar);
    };
    mirar();
    return { dichos, parar: () => (sigue = false) };
  });
  return () =>
    h.evaluate((x) => {
      x.parar();
      return x.dichos;
    });
}

/**
 * Las opciones ya terminaron de aparecer (entran 6 px desde abajo). No basta un tiempo fijo: con el equipo ocupado la
 * animación empieza tarde, y se tomaba como «su lugar» donde todavía venían entrando.
 */
const yaAparecieron = (opciones: Locator) =>
  opciones.first().evaluate(async (uno) => {
    const grupo = uno.closest("[data-antecedente-opciones]")!;
    await Promise.all(grupo.getAnimations().map((a) => a.finished));
  });

/**
 * Cuánto se movió el centro de cada opción, en vertical y horizontal, cuadro por cuadro, hasta que se llame lo que
 * devuelve. El centro: al oprimirla se encoge en su lugar, y eso no es moverse.
 */
async function vigilarLugares(opciones: Locator): Promise<() => Promise<number>> {
  const h = await opciones.first().evaluateHandle((uno) => {
    const grupo = uno.closest("[data-antecedente-opciones], [data-hoja-pregunta]")!;
    const cajas = () =>
      [...grupo.querySelectorAll("button")].slice(0, 6).map((b) => {
        const c = b.getBoundingClientRect();
        return { x: c.left + c.width / 2, y: c.top + c.height / 2 };
      });
    const antes = cajas();
    const x = { mayor: 0, sigue: true };
    const mirar = () => {
      cajas().forEach((c, i) => {
        x.mayor = Math.max(x.mayor, Math.abs(c.x - antes[i].x), Math.abs(c.y - antes[i].y));
      });
      if (x.sigue) requestAnimationFrame(mirar);
    };
    mirar();
    return x;
  });
  return () =>
    h.evaluate((x) => {
      x.sigue = false;
      return Math.round(x.mayor);
    });
}

/** El centro de una opción, para tocar en ese punto aunque la pantalla cambie después. */
async function centroDe(l: Locator) {
  const c = (await l.boundingBox())!;
  return { x: c.x + c.width / 2, y: c.y + c.height / 2 };
}

/** Ningún texto del renglón se corta ni se sale de la pantalla. */
async function nadaSeCorta(page: Page, r: Locator) {
  const mal = await r.evaluate((el) => {
    const ancho = document.documentElement.clientWidth;
    return [el, ...el.querySelectorAll("*")].flatMap((x) => {
      const c = x.getBoundingClientRect();
      if (!c.width) return [];
      const cortado = getComputedStyle(x).overflow !== "visible" && x.scrollWidth > x.clientWidth;
      return c.right > ancho + 0.5 || c.left < -0.5 || cortado ? [x.textContent ?? ""] : [];
    });
  });
  expect(mal).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
}

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
}

test("en la ficha: «Ninguna» con un toque, «Sí» suma sin confirmar, quitar se confirma y «Deshacer» regresa", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente);
  const f = await enFicha(page, c);
  const alergias = renglon(f, "alergias");
  await expect(dice(alergias)).toHaveText("Sin preguntar");
  await alergias.scrollIntoViewIfNeeded();
  await foto(page, "390-ficha-sin-preguntar");

  // Un toque: guardado. «Deshacer» la regresa a «Sin preguntar», con su pregunta abierta.
  await boton(alergias, "Ninguna: alergias").click();
  await expect(dice(alergias)).toHaveText("Sin alergias conocidas");
  await expect.poll(() => enBase(c)).toBe("|true||-");
  expect(abiertas(c)).toBe("2");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(dice(alergias)).toHaveText("Sin preguntar");
  await expect.poll(() => enBase(c)).toBe("|false||-");
  expect(abiertas(c)).toBe("3");

  // «Sí» y dos seguidas, sin esperar: suman y ninguna se pierde.
  await boton(alergias, "Sí: alergias").click();
  await boton(alergias, "Penicilina").click();
  await boton(alergias, "Látex").click();
  await expect(dice(alergias)).toHaveText("Penicilina, Látex");
  await expect.poll(() => enBase(c)).toBe("Penicilina,Látex|false||-");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  // Quitar una: enseña lo que tiene; «Dejarla» no cambia nada; «Quitar» sí.
  await boton(alergias, "Penicilina").click();
  const confirma = alergias.getByRole("alertdialog", { name: "¿Quitar «Penicilina»?" });
  await expect(confirma).toContainText("Ya tiene: Penicilina, Látex.");
  await foto(page, "390-ficha-confirmar");
  await boton(confirma, "Dejarla").click();
  await expect(confirma).toHaveCount(0);
  expect(enBase(c)).toBe("Penicilina,Látex|false||-");
  await boton(alergias, "Penicilina").click();
  await boton(confirma, "Quitar").click();
  await expect(dice(alergias)).toHaveText("Látex");
  await expect.poll(() => enBase(c)).toBe("Látex|false||-");
  // Vuelve a su mismo lugar de la lista. El aviso ya es el de lo que se quitó: antes, «Deshacer» es del anterior.
  await expect(page.getByText("Se quitó Penicilina")).toBeVisible();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(() => enBase(c)).toBe("Penicilina,Látex|false||-");
  await boton(alergias, "Listo: alergias").click();
  await expect(boton(alergias, "Cambiar: alergias")).toBeVisible();

  // Anticoagulante: «Sí» y cuál, dos toques; se cambia sin confirmar.
  const anti = renglon(f, "anticoagulante");
  await boton(anti, "Sí: anticoagulante").click();
  await boton(anti, "Apixabán").click();
  await expect(dice(anti)).toHaveText("Apixabán");
  await expect(anti.locator("[data-antecedente-opciones]")).toHaveCount(0);
  await expect.poll(() => enBase(c)).toBe("Penicilina,Látex|false||Apixabán");
});

test("en Pendientes: un toque cierra la pregunta; con «Sí», el renglón se queda hasta «Listo»", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente);
  const lista = await enPendientes(page);
  await foto(page, "390-pendientes-sin-preguntar");
  await boton(renglon(lista, "anticoagulante"), "No: anticoagulante").click();
  await expect(renglon(lista, "anticoagulante")).toHaveCount(0);
  await expect.poll(() => abiertas(c)).toBe("2");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(dice(renglon(lista, "anticoagulante"))).toHaveText("Sin preguntar");
  expect(abiertas(c)).toBe("3");
  // La que regresa recorre a las que tenga debajo (su orden cambia en cada corrida): por 0.6 s no cuenta el toque
  // donde había otra pregunta (`DE_PASO_MS`).
  await recibeToques(page);

  const cronicas = renglon(lista, "cronicas");
  await boton(cronicas, "Sí: enfermedades crónicas").click();
  await seAlcanzaALeer(page); // las opciones salen donde estaba la pregunta de abajo: 0.3 s (`RECIEN_ABIERTO_MS`)
  await boton(cronicas, "Diabetes").click();
  await expect.poll(() => enBase(c)).toBe("|false|diabetes|-");
  // Ya contestada, sigue ahí para marcar otra.
  await boton(cronicas, "Hipertensión").click();
  await expect(dice(cronicas)).toHaveText("Diabetes, Hipertensión");
  await foto(page, "390-pendientes-abierta");
  await expect.poll(() => enBase(c)).toBe("|false|diabetes,hipertension|-");
  await boton(cronicas, "Listo: enfermedades crónicas").click();
  await expect(cronicas).toHaveCount(0);
  await expect.poll(() => abiertas(c)).toBe("2");
});

test("dos personas a la vez: nada se pierde y «Ninguna» enseña lo que la otra anotó", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const ana = await entrar(browser, c, c.j.residente);
  // El en vivo no le llega a Beto: trabaja con la pantalla de antes.
  const beto = await entrar(browser, c, c.beto, { enVivo: false });
  const fAna = await enFicha(ana, c);
  const lBeto = await enPendientes(beto);
  // Las dos anotan una alergia distinta en el mismo momento.
  await boton(renglon(fAna, "alergias"), "Sí: alergias").click();
  await boton(renglon(lBeto, "alergias"), "Sí: alergias").click();
  await seAlcanzaALeer(beto); // las opciones salen donde estaba la pregunta de abajo: 0.3 s (`RECIEN_ABIERTO_MS`)
  await Promise.all([
    boton(renglon(fAna, "alergias"), "Penicilina").click(),
    boton(renglon(lBeto, "alergias"), "Látex").click(),
  ]);
  await expect
    .poll(() => enBase(c).split("|")[0].split(",").sort().join())
    .toBe("Látex,Penicilina");
  await expect(dice(renglon(lBeto, "alergias"))).toContainText("Látex");
  await beto.waitForTimeout(1_500); // la lectura que trajo su guardado ya está pintada

  // Crónicas: Ana anota diabetes y Beto, con la pantalla vieja, toca «Ninguna».
  await boton(renglon(fAna, "cronicas"), "Sí: enfermedades crónicas").click();
  await boton(renglon(fAna, "cronicas"), "Diabetes").click();
  await expect.poll(() => enBase(c)).toContain("|diabetes|");
  const cBeto = renglon(lBeto, "cronicas");
  await boton(cBeto, "Ninguna: enfermedades crónicas").click();
  const confirma = cBeto.getByRole("alertdialog");
  await expect(confirma).toContainText("Ya tiene: Diabetes.");
  await expect(confirma).toContainText(/hace/);
  await foto(beto, "390-dos-a-la-vez-confirmar");
  expect(enBase(c)).toContain("|diabetes|");

  // Mientras lo piensa, Ana agrega otra: su confirmación ya no vale y se pregunta con la nueva.
  await boton(renglon(fAna, "cronicas"), "Tiroides").click();
  await expect.poll(() => enBase(c)).toContain("|diabetes,tiroides|");
  await boton(confirma, "Quitarla").click();
  await expect(confirma).toContainText("Ya tiene: Diabetes, Tiroides.");
  await boton(confirma, "Dejarlas").click();
  expect(enBase(c)).toContain("|diabetes,tiroides|");

  // Anticoagulante: Ana, Apixabán; Beto, «No». Se le dice quién contestó y gana lo que ya está.
  await boton(renglon(fAna, "anticoagulante"), "Sí: anticoagulante").click();
  await boton(renglon(fAna, "anticoagulante"), "Apixabán").click();
  await expect.poll(() => enBase(c)).toContain("|Apixabán");
  await boton(renglon(lBeto, "anticoagulante"), "No: anticoagulante").click();
  const choque = beto.getByRole("dialog", { name: "Otra persona ya lo contestó" });
  await expect(choque).toContainText("Apixabán");
  await foto(beto, "390-dos-a-la-vez-anticoagulante");
  await choque.getByRole("button", { name: "Dejar «Apixabán»" }).click();
  expect(enBase(c)).toContain("|Apixabán");
});

test("se cae la señal al guardar: «Reintentar» no duplica ni pisa, y «Deshacer» conserva lo de la otra persona", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente);
  const f = await enFicha(page, c);
  const alergias = renglon(f, "alergias");
  await boton(alergias, "Sí: alergias").click();
  const { ocurrio } = await perderLaSiguienteRespuesta(page, "Otra");
  await boton(alergias, "Otra").click();
  await ocurrio;
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(dice(alergias)).toHaveText("Otra");
  expect(enBase(c)).toBe("Otra|false||-");
  expect(
    psql(
      `select count(*) from public.pendientes where estancia_id = '${c.estancia}' and tipo = 'otro'`,
    ),
  ).toBe("1");

  await boton(alergias, "Penicilina").click();
  await expect.poll(() => enBase(c)).toBe("Otra,Penicilina|false||-");
  psql(`update public.pacientes set alergias = alergias || '{Mariscos}'
         where id = (select paciente_id from public.estancias where id = '${c.estancia}')`);
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(() => enBase(c)).toBe("Otra,Mariscos|false||-");
  await expect(dice(alergias)).toHaveText("Otra, Mariscos");
});

test("falla la red en la primera de dos seguidas: las dos se nombran y «Reintentar» guarda las dos", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente);
  const alergias = renglon(await enFicha(page, c), "alergias");
  for (const boton_ of ["Reintentar", "Guardar otra vez: alergias"]) {
    await boton(alergias, /^(Sí|Cambiar): alergias/).click();
    const [una, otra] = boton_ === "Reintentar" ? ["Penicilina", "Látex"] : ["Sulfas", "AINE"];
    const antes = enBase(c);
    const decia = await dice(alergias).textContent();
    await estorbar(page, una, 700, true);
    await boton(alergias, una).click();
    await boton(alergias, otra).click();
    const falta = alergias.locator("[data-sin-guardar]");
    await expect(falta).toContainText(`Falta guardar: ${una}, ${otra}`);
    // No se enseña como anotado lo que no se sabe si se guardó; el aviso de arriba nombra las dos.
    await expect(dice(alergias)).toHaveText(decia!);
    await expect(page.locator("[data-sin-respuesta]")).toContainText(
      `Tampoco se ha guardado: ${otra}`,
    );
    expect(enBase(c)).toBe(antes);
    await foto(page, `390-falta-guardar-${una}`);
    await page.getByRole("button", { name: boton_ }).click();
    await expect.poll(() => enBase(c)).toContain(una);
    await expect.poll(() => enBase(c)).toContain(otra);
    await expect(falta).toHaveCount(0);
    await expect(dice(alergias)).toContainText(una);
    await expect(dice(alergias)).toContainText(otra);
    await boton(alergias, "Listo: alergias").click();
  }
});

test("falla la red y se cambia de pantalla: lo que falta sigue a la vista, con su paciente, y se guarda desde ahí", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente);
  await page.goto("/pendientes");
  const alergias = renglon(page.locator("[data-pendientes-de-hoy]"), "alergias");
  await esperarHidratacion(boton(alergias, "Sí: alergias"));
  await boton(alergias, "Sí: alergias").click();
  // Llegó a la base y se perdió la respuesta: la clave tiene que ser la misma al reintentar.
  const { ocurrio } = await perderLaSiguienteRespuesta(page, "Penicilina");
  await boton(alergias, "Penicilina").click();
  await boton(alergias, "Látex").click();
  await ocurrio;
  const aviso = page.locator("[data-sin-respuesta]");
  await expect(aviso).toContainText(c.nombre);
  await boton(aviso, "Cerrar").click();
  await expect(alergias).toContainText("Falta guardar: Penicilina, Látex");
  // A otra pantalla, tocando su pestaña: la página no se recarga.
  await page
    .getByRole("navigation", { name: "Secciones" })
    .getByRole("link", { name: "Censo" })
    .click();
  await expect(page).toHaveURL(/\/censo/);
  const falta = page.locator("[data-antecedente-por-guardar]");
  await expect(falta).toContainText("Falta guardar: Penicilina, Látex");
  await expect(falta).toContainText(`Alergias · ${c.nombre}`);
  await foto(page, "390-falta-guardar-en-otra-pantalla");
  expect(enBase(c)).toBe("Penicilina|false||-");
  await boton(falta, /^Guardar otra vez/).click();
  await expect.poll(() => enBase(c)).toBe("Penicilina,Látex|false||-");
  await expect(falta).toHaveCount(0);
  expect(
    psql(`select count(*) from auditoria.cambios where tabla = 'public.pacientes' and operacion = 'U'
           and registro_id = (select paciente_id from public.estancias where id = '${c.estancia}')`),
  ).toBe("2");
});

test("si la sesión se bloquea, lo que faltaba no se ve ni se manda después", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente);
  const alergias = renglon(await enFicha(page, c), "alergias");
  await boton(alergias, "Sí: alergias").click();
  await estorbar(page, "Penicilina", 300, true);
  await boton(alergias, "Penicilina").click();
  await expect(alergias).toContainText("Falta guardar: Penicilina");
  // Nada del paciente queda en el navegador; solo una marca sin nombre ni dato.
  const guardado = await page.evaluate(() =>
    JSON.stringify([{ ...sessionStorage }, { ...localStorage }]),
  );
  expect(guardado).not.toContain("Penicilina");
  expect(guardado).not.toContain(c.nombre);
  for (const x of await sesionesDe(c.j.servicioId)) if (!x.revocada_en) envejecerSesion(x.id, 16);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page).toHaveURL(/\/desbloquear/);
  await expect(page.getByText(c.nombre)).toHaveCount(0);
  await expect(page.getByText("Falta guardar")).toHaveCount(0);
  await expect(page.locator("[data-sin-respuesta]")).toHaveCount(0);
  expect(enBase(c)).toBe("|false||-");
});

test("al quitar la última vuelve a «Sin preguntar», lo dice antes, y «Deshacer» la regresa", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente);
  const f = await enFicha(page, c);
  for (const [cual, opcion, enLaBase] of [
    ["alergias", "Penicilina", "Penicilina|false||-"],
    ["cronicas", "Diabetes", "|false|diabetes|-"],
  ] as const) {
    const r = renglon(f, cual);
    await boton(r, /^Sí: /).click();
    await boton(r, opcion).click();
    await expect.poll(() => enBase(c)).toBe(enLaBase);
    await expect.poll(() => abiertas(c)).toBe("2");
    await expect(r).not.toHaveAttribute("aria-busy", "true");
    await boton(r, opcion).click();
    const confirma = r.getByRole("alertdialog");
    await expect(confirma).toContainText(
      `Ya tiene: ${opcion}. Quedará «Sin preguntar» y su pregunta se abre otra vez.`,
    );
    await foto(page, `390-quitar-la-ultima-${cual}`);
    const loQueDijo = await apuntarLoQueDice(r);
    await boton(confirma, "Quitar").click();
    await expect(dice(r)).toHaveText("Sin preguntar");
    await expect.poll(() => enBase(c)).toBe("|false||-");
    expect(abiertas(c)).toBe("3");
    await page.waitForTimeout(1_500); // la pantalla releída ya llegó
    expect(await loQueDijo()).toEqual([opcion, "Sin preguntar"]);
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect(dice(r)).toHaveText(opcion);
    await expect.poll(() => enBase(c)).toBe(enLaBase);
    expect(abiertas(c)).toBe("2");
    // «Ninguna» sí se queda dicha.
    await boton(r, "Ninguna").click();
    await boton(r.getByRole("alertdialog"), "Quitarla").click();
    await expect(dice(r)).toHaveText(cual === "alergias" ? "Sin alergias conocidas" : "Ninguna");
    await expect.poll(() => abiertas(c)).toBe("2");
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect.poll(() => enBase(c)).toBe(enLaBase);
    // Otra vez a «Sin preguntar», para la siguiente.
    await expect(dice(r)).toHaveText(opcion);
    await expect(r).not.toHaveAttribute("aria-busy", "true");
    await boton(r, opcion).click();
    await boton(confirma, "Quitar").click();
    await expect.poll(() => abiertas(c)).toBe("3");
    await expect(dice(r)).toHaveText("Sin preguntar");
  }
});

test("«Deshacer» no se lleva lo que otra persona volvió a poner: se queda y se dice quién", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente, { enVivo: false });
  const alergias = renglon(await enFicha(page, c), "alergias");
  await boton(alergias, "Sí: alergias").click();
  await boton(alergias, "AINE").click();
  await boton(alergias, "Penicilina").click();
  await expect.poll(() => enBase(c)).toBe("AINE,Penicilina|false||-");
  const beto = await dispositivoDe(c.j.servicioId, c.beto);
  for (const [respuesta, visto] of [
    [["AINE"], ["AINE", "Penicilina"]],
    [["AINE", "Penicilina"], ["AINE"]],
  ]) {
    const { error } = await beto.schema("app").rpc("fn_contestar_antecedente", {
      p_estancia: c.estancia,
      p_pregunta: "alergias",
      p_respuesta: respuesta,
      p_visto: { alergias: visto },
      p_confirmado: visto,
      p_clave: crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
  }
  await page.getByRole("button", { name: "Deshacer" }).click();
  const choque = page.getByRole("dialog", { name: "Ya no se puede deshacer" });
  await expect(choque).toContainText("AINE, Penicilina");
  await expect(choque).toContainText("R3 Prueba");
  await foto(page, "390-deshacer-lo-de-otra-persona");
  expect(enBase(c)).toBe("AINE,Penicilina|false||-");
});

test("con la protección apagada: quitar se lleva solo lo quitado y «Ninguna» guarda sin preguntar otra vez", async ({
  browser,
}) => {
  const c = await sembrar(false);
  const page = await entrar(browser, c, c.j.residente, { enVivo: false });
  const alergias = renglon(await enFicha(page, c), "alergias");
  await boton(alergias, "Sí: alergias").click();
  await boton(alergias, "Penicilina").click();
  await expect.poll(() => enBase(c)).toBe("Penicilina|false||-");
  await expect(alergias).not.toHaveAttribute("aria-busy", "true");
  await page.waitForTimeout(1_500);
  // Beto agrega Látex y a Ana no le llega: quita la única que ve.
  const beto = await dispositivoDe(c.j.servicioId, c.beto);
  const { error } = await beto.schema("app").rpc("fn_contestar_antecedente", {
    p_estancia: c.estancia,
    p_pregunta: "alergias",
    p_respuesta: ["Penicilina", "Látex"],
    p_visto: { alergias: ["Penicilina"] },
    p_clave: crypto.randomUUID(),
  });
  if (error) throw new Error(error.message);
  await boton(alergias, "Penicilina").click();
  await boton(alergias.getByRole("alertdialog"), "Quitar").click();
  await expect.poll(() => enBase(c)).toBe("Látex|false||-");
  await expect(dice(alergias)).toHaveText("Látex");
  await boton(alergias, "Ninguna").click();
  await boton(alergias.getByRole("alertdialog"), "Quitarla").click();
  await expect.poll(() => enBase(c)).toBe("|true||-");
  await expect(dice(alergias)).toHaveText("Sin alergias conocidas");
});

test("la primera pide confirmar: lo tocado después también se guarda", async ({ browser }) => {
  const c = await sembrar(true);
  const beto = await entrar(browser, c, c.beto, { enVivo: false });
  const cronicas = renglon(await enPendientes(beto), "cronicas");
  await boton(cronicas, "Sí: enfermedades crónicas").click();
  const ana = await entrar(browser, c, c.j.residente);
  const deAna = renglon(await enFicha(ana, c), "cronicas");
  await boton(deAna, "Sí: enfermedades crónicas").click();
  await boton(deAna, "Diabetes").click();
  await expect.poll(() => enBase(c)).toContain("|diabetes|");
  // Con la pantalla de antes: «Ninguna» tarda, y mientras tanto Beto marca otra.
  await estorbar(beto, "cronicas", 1_500);
  await boton(cronicas, "Ninguna").click();
  await boton(cronicas, "Cambiar: enfermedades crónicas").click();
  await boton(cronicas, "Tiroides").click();
  const confirma = cronicas.getByRole("alertdialog");
  await expect(confirma).toContainText("Ya tiene: Diabetes, Tiroides.");
  await expect.poll(() => enBase(c)).toContain("|diabetes,tiroides|");
  await boton(confirma, "Dejarlas").click();
  await expect(dice(cronicas)).toHaveText("Diabetes, Tiroides");
});

test("nunca dice «Ninguna» ni «No toma» mientras se guarda otra cosa", async ({ browser }) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente);
  const f = await enFicha(page, c);
  await redLenta(page);
  for (const [cual, opcion, no] of [
    ["cronicas", "Hipertensión", "Ninguna"],
    ["anticoagulante", "Apixabán", "No toma"],
    ["alergias", "Penicilina", "Sin alergias conocidas"],
  ] as const) {
    const r = renglon(f, cual);
    await boton(r, /^Sí: /).click();
    const loQueDijo = await apuntarLoQueDice(r);
    await boton(r, opcion).click();
    await expect
      .poll(() => abiertas(c), { timeout: 15_000 })
      .toBe({ cronicas: "2", anticoagulante: "1", alergias: "0" }[cual]);
    await page.waitForTimeout(4_000); // la pantalla releída ya llegó
    const dichos = await loQueDijo();
    expect(dichos.at(-1)).toBe(opcion);
    expect(dichos.join(" / ")).not.toContain(no);
    // Desde el primer cuadro en que se ve la elección, no se vuelve atrás.
    expect(dichos.slice(dichos.indexOf(opcion))).toEqual([opcion]);
  }
});

test("otra persona la regresa antes de que la pantalla se lea otra vez: se ve la de la base", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente, { enVivo: false });
  const alergias = renglon(await enFicha(page, c), "alergias");
  await boton(alergias, "Sí: alergias").click();
  await boton(alergias, "Penicilina").click();
  await expect.poll(() => enBase(c)).toBe("Penicilina|false||-");
  await expect(alergias).not.toHaveAttribute("aria-busy", "true");
  await page.waitForTimeout(1_500);
  // En cuanto Ana la quita, la otra persona la vuelve a poner.
  const otra = spawn("psql", [
    `postgres://postgres:postgres@127.0.0.1:${process.env.SUPABASE_BD_PUERTO ?? "54322"}/postgres`,
    "-c",
    `do $$ begin for i in 1..20000 loop
       update public.pacientes set alergias = '{Penicilina}', sin_alergias_conocidas = false
        where id = (select paciente_id from public.estancias where id = '${c.estancia}') and alergias = '{}';
       exit when found; perform pg_sleep(0.001); end loop; end $$`,
  ]);
  const regresada = new Promise((ok) => otra.on("exit", ok));
  await page.waitForTimeout(300);
  await boton(alergias, "Penicilina").click();
  await boton(alergias, "Quitar").click();
  await regresada;
  await expect(alergias).not.toHaveAttribute("aria-busy", "true");
  expect(enBase(c)).toBe("Penicilina|false||-");
  await page.waitForTimeout(3_000);
  // Al quitar la última se abrió su pregunta, y esta otra persona la puso sin contestarla.
  await expect(dice(alergias)).toHaveText("Por confirmar: Penicilina");
});

test("«No aplica» no es «Ninguna» ni «No toma»: dice «Sin contestar» y se puede contestar", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const d = await dispositivoDe(c.j.servicioId, c.beto);
  for (const cual of ["cronicas", "anticoagulante"]) {
    const { error } = await d.schema("app").rpc("fn_decidir_pendiente", {
      p_pendiente: psql(`select id from public.pendientes
                          where estancia_id = '${c.estancia}' and tipo = 'preguntar_${cual}'`),
      p_decision: "no_aplica",
      p_nota: "No coopera",
    });
    if (error) throw new Error(error.message);
  }
  const page = await entrar(browser, c, c.j.residente);
  let f = await enFicha(page, c);
  await expect(dice(renglon(f, "cronicas"))).toHaveText("Sin contestar");
  await expect(dice(renglon(f, "anticoagulante"))).toHaveText("Sin contestar");
  await expect(f.getByText("anticoagulante sin preguntar")).toBeVisible();
  await renglon(f, "cronicas").scrollIntoViewIfNeeded();
  await foto(page, "390-ficha-no-aplica");
  await boton(renglon(f, "anticoagulante"), "No: anticoagulante").click();
  await expect(dice(renglon(f, "anticoagulante"))).toHaveText("No toma");
  // Deshacer lo contestado regresa a «No aplica»: sin contestar y sin pregunta abierta.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(dice(renglon(f, "anticoagulante"))).toHaveText("Sin contestar");
  await expect.poll(() => abiertas(c)).toBe("1");
  await boton(renglon(f, "anticoagulante"), "No: anticoagulante").click();
  await expect(dice(renglon(f, "anticoagulante"))).toHaveText("No toma");
  await boton(renglon(f, "cronicas"), "Sí: enfermedades crónicas").click();
  await boton(renglon(f, "cronicas"), "Diabetes").click();
  await expect.poll(() => enBase(c)).toBe("|false|diabetes|-");
  f = await enFicha(page, c);
  await expect(dice(renglon(f, "anticoagulante"))).toHaveText("No toma");
  await expect(dice(renglon(f, "cronicas"))).toHaveText("Diabetes");
});

test("al reintentar, el aviso dice lo que hay: otra persona ya la había quitado", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente, { enVivo: false });
  const alergias = renglon(await enFicha(page, c), "alergias");
  await boton(alergias, "Sí: alergias").click();
  const { ocurrio } = await perderLaSiguienteRespuesta(page, "Penicilina");
  await boton(alergias, "Penicilina").click();
  await ocurrio;
  expect(enBase(c)).toBe("Penicilina|false||-");
  psql(`update public.pacientes set alergias = '{}', sin_alergias_conocidas = true
         where id = (select paciente_id from public.estancias where id = '${c.estancia}')`);
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByText("Ya cambió. Alergias: Sin alergias conocidas")).toBeVisible();
  await expect(page.getByRole("button", { name: "Deshacer" })).toHaveCount(0);
  await expect(dice(alergias)).toHaveText("Sin alergias conocidas");
});

test("«Deshacer» regresa lo que había en la base, en su lugar, y no se ofrece si ya estaba igual", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente, { enVivo: false });
  const f = await enFicha(page, c);
  const alergias = renglon(f, "alergias");
  await boton(alergias, "Sí: alergias").click();
  await boton(alergias, "Penicilina").click();
  await boton(alergias, "AINE").click();
  await expect.poll(() => enBase(c)).toBe("Penicilina,AINE|false||-");
  await expect(alergias).not.toHaveAttribute("aria-busy", "true");
  await page.waitForTimeout(1_500);
  // Beto, en otro equipo: agrega Látex, y contesta diabetes y Apixabán. A Ana no le llega.
  const beto = await dispositivoDe(c.j.servicioId, c.beto);
  for (const [pregunta, respuesta, visto] of [
    ["alergias", ["Penicilina", "AINE", "Látex"], ["Penicilina", "AINE"]],
    ["cronicas", ["diabetes"], null],
    ["anticoagulante", ["Apixabán"], null],
  ] as const) {
    const { error } = await beto.schema("app").rpc("fn_contestar_antecedente", {
      p_estancia: c.estancia,
      p_pregunta: pregunta,
      p_respuesta: [...respuesta],
      p_visto: { [pregunta]: visto && [...visto] },
      p_clave: crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
  }
  // (1) Ana quita Penicilina: se le enseña también Látex. Al deshacer, Penicilina vuelve primero y Látex sigue.
  await boton(alergias, "Penicilina").click();
  await boton(alergias, "Quitar").click();
  const confirma = alergias.getByRole("alertdialog");
  await expect(confirma).toContainText("Ya tiene: Penicilina, AINE, Látex.");
  await boton(confirma, "Quitar").click();
  await expect.poll(() => enBase(c)).toBe("AINE,Látex|false|diabetes|Apixabán");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect.poll(() => enBase(c)).toBe("Penicilina,AINE,Látex|false|diabetes|Apixabán");
  await expect(dice(alergias)).toHaveText("Penicilina, AINE, Látex");
  await expect(page.getByText("Se deshizo")).toBeVisible();
});

for (const [cual, opcion, enLaBase, queda] of [
  ["cronicas", "Diabetes", "diabetes", "|false|diabetes|-"],
  ["anticoagulante", "Apixabán", "Apixabán", "|false||Apixabán"],
] as const)
  test(`${cual}: si otra persona ya guardó lo mismo, no se ofrece «Deshacer»`, async ({
    browser,
  }) => {
    const c = await sembrar(true);
    const page = await entrar(browser, c, c.j.residente, { enVivo: false });
    const r = renglon(await enFicha(page, c), cual);
    await boton(r, /^Sí: /).click();
    const beto = await dispositivoDe(c.j.servicioId, c.beto);
    const { error } = await beto.schema("app").rpc("fn_contestar_antecedente", {
      p_estancia: c.estancia,
      p_pregunta: cual,
      p_respuesta: [enLaBase],
      p_visto: { [cual]: null },
      p_clave: crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    await boton(r, opcion).click();
    await expect(
      page.locator("[data-aviso-piso], [role=status]").filter({ hasText: opcion }).first(),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Deshacer" })).toHaveCount(0);
    await expect(dice(r)).toHaveText(opcion);
    expect(enBase(c)).toBe(queda);
  });

test("la hoja de Hoy y la del pase: las opciones no se mueven y nada tocado se pierde", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente, { viewport: CHICO });
  await page.goto(`/hoy/pase?paciente=${c.estancia}&filtro=todos`);
  const tarjeta = page.locator("[data-tarjeta-pase][data-actual]:visible");
  const abrir = tarjeta
    .getByRole("button", { name: /^(?!Ver detalle|Agregar).*: Preguntar alergias/ })
    .first();
  await esperarHidratacion(abrir);
  await abrir.click();
  const hoja = page.locator("[data-hoja-pregunta='alergias']");
  const opciones = hoja.locator("button");
  await expect(opciones.first()).toBeVisible();
  await page.waitForTimeout(900); // la hoja termina de subir
  const [uno, otro] = [
    await centroDe(boton(hoja, "Penicilina")),
    await centroDe(boton(hoja, "Látex")),
  ];
  const cuantoSeMovio = await vigilarLugares(opciones);
  await estorbar(page, "Penicilina", 700, true);
  await page.mouse.click(uno.x, uno.y);
  await page.mouse.click(otro.x, otro.y);
  await expect(hoja.locator("[data-hoja-anotado]")).toContainText("Penicilina, Látex");
  expect(await cuantoSeMovio()).toBeLessThanOrEqual(1);
  await expect(hoja.locator("[data-sin-guardar]")).toContainText(
    "Falta guardar: Penicilina, Látex",
  );
  await expect(hoja.locator("[data-hoja-anotado]")).toHaveText("Sin contestar");
  await foto(page, "320-hoja-falta-guardar");
  await boton(hoja, /^Guardar otra vez/).click();
  await expect(hoja.locator("[data-hoja-anotado]")).toHaveText("Anotado: Penicilina, Látex");
  await expect.poll(() => enBase(c)).toBe("Penicilina,Látex|false||-");
});

/** Cada pantalla donde se contesta el anticoagulante: llega a sus opciones y dice cómo se toca «No». */
const DONDE_SE_CONTESTA: Record<string, (page: Page, c: Caso) => Promise<Locator>> = {
  ficha: async (page, c) =>
    boton(renglon(await enFicha(page, c), "anticoagulante"), "No: anticoagulante"),
  Pendientes: async (page) =>
    boton(renglon(await enPendientes(page), "anticoagulante"), "No: anticoagulante"),
  Hoy: async (page, c) => {
    await page.goto("/hoy");
    await abrirSeccion(page, "pendientes");
    await page.getByRole("button", { name: /^Preguntas pendientes del ingreso: \d+/ }).click();
    await page
      .getByRole("button", { name: `Contestar: Preguntar si toma anticoagulante de ${c.nombre}` })
      .click();
    return enLaHoja(page);
  },
  pase: async (page, c) => {
    await page.goto(`/hoy/pase?paciente=${c.estancia}&filtro=todos`);
    const abrir = page
      .locator("[data-tarjeta-pase][data-actual]:visible")
      .getByRole("button", { name: /^(?!Ver detalle|Agregar).*: Preguntar si toma anticoagulante/ })
      .first();
    await esperarHidratacion(abrir);
    await abrir.click();
    return enLaHoja(page);
  },
  "uno por uno": async (page, c) => {
    // Ya actualizado hoy: si no, «Actualizar» se propone antes.
    const { error } = await (
      await dispositivoDe(c.j.servicioId, c.beto)
    )
      .schema("app")
      .rpc("fn_actualizacion_diaria", { p_estancia: c.estancia, p_valor: "sigue_igual" });
    if (error) throw new Error(error.message);
    await page.goto("/pendientes?vista=modo");
    const t = page.locator("[data-modo-telefono]");
    await esperarHidratacion(t.locator("[data-empezar]"));
    await t.locator("[data-empezar]").click();
    await expect(t.locator("[data-hacer]")).toBeEnabled({ timeout: 20_000 });
    await recibeToques(page);
    await t.locator("[data-hacer]").click();
    return enLaHoja(page);
  },
};
const enLaHoja = (page: Page) =>
  boton(page.locator("[data-hoja-pregunta='anticoagulante']"), "No toma");

for (const [donde, llegar] of Object.entries(DONDE_SE_CONTESTA))
  test(`${donde}: la X de la tarjeta de choque conserva lo elegido; «Dejar…» quita solo eso`, async ({
    browser,
  }) => {
    const c = await sembrar(true);
    const beto = await dispositivoDe(c.j.servicioId, c.beto);
    const contesta = async (cual: string, respuesta: string[], visto: string[] | null) => {
      const { error } = await beto.schema("app").rpc("fn_contestar_antecedente", {
        p_estancia: c.estancia,
        p_pregunta: cual,
        p_respuesta: respuesta,
        p_visto: { [cual]: visto },
        p_clave: crypto.randomUUID(),
      });
      if (error) throw new Error(error.message);
    };
    // Lo demás ya está contestado: solo falta el anticoagulante.
    await contesta("alergias", ["Penicilina"], null);
    await contesta("cronicas", ["diabetes"], null);
    const page = await entrar(browser, c, c.j.residente, { enVivo: false });
    const no = await llegar(page, c);
    await expect(no).toBeVisible();
    await contesta("anticoagulante", ["Apixabán"], null);
    await no.click();
    const choque = page.getByRole("dialog", { name: "Otra persona ya lo contestó" });
    await expect(choque).toContainText("Apixabán");
    await foto(page, `390-choque-${donde.replaceAll(" ", "-")}`);

    // La X: nada cambia en la base y lo elegido sigue a la vista, sin guardar.
    await choque.getByRole("button", { name: "Cerrar" }).click();
    await expect(choque).toHaveCount(0);
    const falta = page.getByText("Falta guardar: No toma").filter({ visible: true });
    await expect(falta).toHaveCount(1);
    expect(enBase(c)).toBe("Penicilina|false|diabetes|Apixabán");
    await foto(page, `390-choque-cerrado-${donde.replaceAll(" ", "-")}`);

    // Beto lo cambia otra vez: «Guardar otra vez» no lo pisa. «Dejar…» quita solo lo de Ana.
    await contesta("anticoagulante", ["Warfarina"], ["Apixabán"]);
    await page.getByRole("button", { name: "Guardar otra vez: anticoagulante" }).click();
    await choque.getByRole("button", { name: "Dejar «Warfarina»" }).click();
    await expect(choque).toHaveCount(0);
    await expect(falta).toHaveCount(0);
    await page.waitForTimeout(1_000);
    expect(enBase(c)).toBe("Penicilina|false|diabetes|Warfarina");
    await expect(falta).toHaveCount(0);
  });

test("«Poner…» después de cerrar la tarjeta: guarda lo elegido sin repetir la pregunta", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente, { enVivo: false });
  const anti = renglon(await enFicha(page, c), "anticoagulante");
  const beto = await dispositivoDe(c.j.servicioId, c.beto);
  const { error } = await beto.schema("app").rpc("fn_contestar_antecedente", {
    p_estancia: c.estancia,
    p_pregunta: "anticoagulante",
    p_respuesta: ["Apixabán"],
    p_visto: { anticoagulante: null },
    p_clave: crypto.randomUUID(),
  });
  if (error) throw new Error(error.message);
  await boton(anti, "Sí: anticoagulante").click();
  await boton(anti, "Warfarina").click();
  const choque = page.getByRole("dialog", { name: "Otra persona ya lo contestó" });
  await choque.getByRole("button", { name: "Poner «Warfarina»" }).click();
  await expect.poll(() => enBase(c)).toBe("|false||Warfarina");
  await expect(dice(anti)).toHaveText("Warfarina");
  await expect(page.getByText("Falta guardar")).toHaveCount(0);
});

test("el jefe contesta en el renglón y conserva «Asignar»", async ({ browser }) => {
  const c = await sembrar(true);
  const ctx = await browser.newContext({
    viewport: ESCRITORIO,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(c.j.correo);
  await page.getByLabel("Contraseña").fill(c.j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  const lista = await enPendientes(page);
  const alergias = renglon(lista, "alergias");
  await expect(alergias.getByRole("button", { name: /^Asignar: / })).toBeVisible();
  await foto(page, "1280-jefe-pendientes");
  await boton(alergias, "Ninguna: alergias").click();
  await expect.poll(() => enBase(c)).toBe("|true||-");
  const f = await enFicha(page, c);
  await expect(renglon(f, "cronicas").getByRole("button", { name: /^Asignar: / })).toBeVisible();
  await foto(page, "1280-jefe-ficha");
});

for (const tema of ["light", "dark"] as const)
  for (const viewport of [CHICO, CELULAR, ESCRITORIO])
    test(`nada se corta a ${viewport.width} px, ${tema === "dark" ? "oscuro" : "claro"}`, async ({
      browser,
    }) => {
      const c = await sembrar(true);
      const page = await entrar(browser, c, c.j.residente, { viewport, tema });
      const donde = {
        pendientes: () => enPendientes(page),
        ficha: () => enFicha(page, c),
      };
      for (const [nombre, ir] of Object.entries(donde)) {
        const lugar = await ir();
        for (const cual of ["alergias", "cronicas", "anticoagulante"])
          await nadaSeCorta(page, renglon(lugar, cual));
        const cual = nombre === "ficha" ? "cronicas" : "alergias";
        const r = renglon(lugar, cual);
        await boton(r, /^Sí: /).click();
        const opciones = r.locator("[data-antecedente-opciones] button");
        const lugares = async () =>
          Promise.all(
            (await opciones.all()).map(async (b) => {
              const { x, y } = (await b.boundingBox())!;
              return [Math.round(x), Math.round(y)];
            }),
          );
        // Al centro: abajo las taparía la barra de la app.
        await opciones.nth(2).evaluate((x) => x.scrollIntoView({ block: "center" }));
        await page.waitForTimeout(500);
        await yaAparecieron(opciones);
        const antes = await lugares();
        const [uno, otro] = [await centroDe(opciones.nth(1)), await centroDe(opciones.nth(4))];
        const cuantoSeMovio = await vigilarLugares(opciones);
        // Dos toques seguidos en su punto de la pantalla, sin esperar: cada uno cae donde se apuntó.
        await page.mouse.click(uno.x, uno.y);
        await page.mouse.click(otro.x, otro.y);
        await expect(opciones.nth(1)).toHaveAttribute("aria-pressed", "true");
        await expect(opciones.nth(4)).toHaveAttribute("aria-pressed", "true");
        await expect(r.locator("[data-antecedente-opciones] [aria-pressed=true]")).toHaveCount(2);
        // Nada se mueve bajo el dedo: ni de lado ni de arriba abajo, tampoco al guardarse y releerse.
        await expect
          .poll(() => enBase(c))
          .toContain(cual === "cronicas" ? "|hipertension,cardiopatia|" : "Penicilina,Látex|");
        await expect(r).not.toHaveAttribute("aria-busy", "true");
        await page.waitForTimeout(800);
        expect(await cuantoSeMovio()).toBeLessThanOrEqual(1);
        expect(await lugares()).toEqual(antes);
        await opciones.nth(1).click();
        await expect(r.getByRole("alertdialog")).toBeVisible();
        await nadaSeCorta(page, r);
        // El dedo cabe: 44 px en el teléfono (su alto propio: la recién tocada aún puede venir encogida).
        if (viewport.width < 700)
          for (const b of await r.locator("[data-antecedente-opciones] button").all())
            expect(await b.evaluate((x: HTMLElement) => x.offsetHeight)).toBeGreaterThanOrEqual(44);
        await foto(page, `${viewport.width}-${tema}-${nombre}`);
      }
    });

// ── Lo que halló la revisión del PR 269 (26-dic) ───────────────────────────────

/** Abre todo lo plegado de la pantalla. */
async function abrirTodo(page: Page, donde: Locator) {
  for (let i = 0; i < 30; i++) {
    const b = donde.locator("[aria-expanded=false]:not([aria-haspopup])").filter({ visible: true });
    if ((await b.count()) === 0) return;
    await b.first().click();
    await page.keyboard.press("Shift"); // un cuadro para que se pinte
  }
}

const VIEJO = {
  alergias: /sin alergias conocidas/i,
  cronicas: /sin enfermedades crónicas/i,
  anticoagulante: /no toma/i,
} as const;

for (const protegido of [false, true])
  test(`Ana dice que no a todo y Beto anota: nada sigue diciendo lo de Ana, protección ${protegido ? "encendida" : "apagada"}`, async ({
    browser,
  }) => {
    const c = await sembrar(protegido);
    const ana = await entrar(browser, c, c.j.residente);
    const r = await enFicha(ana, c);
    for (const [cual, no] of [
      ["alergias", "Ninguna"],
      ["cronicas", "Ninguna"],
      ["anticoagulante", "No"],
    ] as const) {
      await boton(renglon(r, cual), new RegExp(`^${no}: `)).click();
      await yaGuardo(renglon(r, cual));
    }
    await expect.poll(() => abiertas(c)).toBe("0");

    // Beto, desde su pantalla y minutos después.
    const beto = await entrar(browser, c, c.beto, { viewport: ESCRITORIO });
    const deBeto = await enFicha(beto, c);
    for (const [cual, valor] of [
      ["alergias", "Penicilina"],
      ["cronicas", "Diabetes"],
      ["anticoagulante", "Apixabán"],
    ] as const) {
      const q = renglon(deBeto, cual);
      await boton(q, /^Cambiar: /).click();
      await boton(q, valor).click();
      await expect(dice(q)).toHaveText(valor);
      await yaGuardo(q);
    }
    await expect.poll(() => enBase(c)).toBe("Penicilina|false|diabetes|Apixabán");

    // Ninguna nota guardada copia una respuesta, y quien contestó sigue siendo Ana.
    const notas =
      psql(`select string_agg(p.cierre_nota, ' / ') || ' · ' || count(distinct p.cerrado_por)
      from public.pendientes p where p.estancia_id = '${c.estancia}' and p.tipo::text like 'preguntar_%'`);
    for (const x of Object.values(VIEJO)) expect(notas).not.toMatch(x);
    expect(notas).toMatch(/ · 1$/);

    // Lo hecho dice lo de ahora: en Pendientes, en la ficha, en el pase y en papel.
    const limpio = async (donde: Locator, dondeSeDice: string) => {
      for (const x of Object.values(VIEJO))
        await expect(donde.getByText(x).filter({ visible: true }), dondeSeDice).toHaveCount(0);
    };
    await ana.goto("/pendientes");
    const lista = ana.locator("[data-pendientes-de-hoy]");
    await expect(lista).toBeVisible();
    await esperarHidratacion(lista.getByRole("button").first());
    await abrirTodo(ana, lista);
    await limpio(ana.locator("body"), "Pendientes");

    const f = await enFicha(ana, c);
    await f.getByRole("button", { name: /^Otros pendientes completados/ }).click();
    const historial = ana.getByRole("dialog", { name: "Otros pendientes completados" });
    await expect(historial.getByText("Ahora: alergia a Penicilina").first()).toBeVisible();
    await expect(historial.getByText("Ahora: con diabetes").first()).toBeVisible();
    await expect(historial.getByText("Ahora: toma Apixabán").first()).toBeVisible();
    await limpio(historial, "Otros pendientes completados");
    await foto(ana, `390-completados-dicen-lo-de-ahora-${protegido}`);

    await ana.goto(`/hoy/pase?paciente=${c.estancia}&filtro=todos`);
    const hecho = ana.locator("[data-hecho-desde-el-pase]").filter({ visible: true });
    await expect(hecho).toContainText("Ahora: alergia a Penicilina", { timeout: 20_000 });
    await expect(hecho).toContainText("Ahora: con diabetes");
    await expect(hecho).toContainText("Ahora: toma Apixabán");
    await limpio(ana.locator("body"), "pase");
    for (const pestana of ["Resultados", "Historial"]) {
      const t = ana.getByRole("tab", { name: pestana }).filter({ visible: true });
      await esperarHidratacion(t);
      await t.click();
      await expect(t).toHaveAttribute("aria-selected", "true");
      const panel = ana.getByRole("tabpanel", { name: pestana });
      await expect(panel).toBeVisible();
      if (pestana === "Historial")
        await expect(panel.getByText(/Ahora: alergia a Penicilina/).first()).toBeVisible();
      await limpio(ana.locator("body"), `pase, ${pestana}`);
    }

    const jefe = await entrarComo(browser, c, "jefe", ESCRITORIO, "light");
    for (const [ruta, quien] of [
      ["/api/pendientes-de-hoy/impreso", ana],
      ["/api/reporte-del-piso/impreso", jefe],
    ] as const) {
      const resp = await quien.request.get(ruta);
      expect(resp.headers()["content-type"], ruta).toContain("application/pdf");
      const texto = await textoDePdf(await resp.body());
      expect(texto.length, ruta).toBeGreaterThan(100);
      for (const x of Object.values(VIEJO)) expect(texto, ruta).not.toMatch(x);
      if (ruta.includes("pendientes")) expect(texto).toContain("Ahora: alergia a Penicilina");
    }

    // Se quita la última: ya no hay respuesta que decir.
    const d = await dispositivoDe(c.j.servicioId, c.beto);
    const { error } = await d.schema("app").rpc("fn_contestar_antecedente", {
      p_estancia: c.estancia,
      p_pregunta: "alergias",
      p_respuesta: [],
      p_visto: { alergias: ["Penicilina"] },
      p_confirmado: ["Penicilina"],
      p_ninguna: false,
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
    const g = await enFicha(ana, c);
    await expect(dice(renglon(g, "alergias"))).toHaveText("Sin preguntar");
    await g.getByRole("button", { name: /^Otros pendientes completados/ }).click();
    await expect(historial.getByText("Ahora: toma Apixabán").first()).toBeVisible();
    await expect(historial.getByText(/penicilina|sin alergias/i)).toHaveCount(0);
  });

for (const protegido of [false, true])
  test(`«Ninguna» o «No» con la pantalla vieja no borra lo de otra persona, protección ${protegido ? "encendida" : "apagada"}`, async ({
    browser,
  }) => {
    const c = await sembrar(protegido);
    const ana = await entrar(browser, c, c.j.residente, { enVivo: false });
    const beto = await dispositivoDe(c.j.servicioId, c.beto);
    const f = await enFicha(ana, c);
    for (const [cual, valor, no] of [
      ["alergias", "Penicilina", "Ninguna"],
      ["cronicas", "diabetes", "Ninguna"],
      ["anticoagulante", "Apixabán", "No"],
    ] as const) {
      const r = renglon(f, cual);
      await expect(dice(r)).toHaveText("Sin preguntar");
      await contesta(beto, c, cual, [valor], null);
      await boton(r, new RegExp(`^${no}: `)).click();
      // Se enseña lo que hay, con quién, y se pregunta; mientras tanto no se borró.
      const pregunta =
        cual === "anticoagulante"
          ? ana.getByRole("dialog", { name: "Otra persona ya lo contestó" })
          : r.getByRole("alertdialog");
      await expect(pregunta).toContainText(new RegExp(valor, "i"));
      await expect(pregunta).toContainText("R3 Prueba");
      expect(enBase(c)).toContain(valor);
      await pregunta.getByRole("button", { name: /^Dejar/ }).click();
      await expect(pregunta).toHaveCount(0);
      await expect(dice(r)).toHaveText(new RegExp(valor, "i"));
      await yaGuardo(r);
      expect(enBase(c)).toContain(valor);
    }
    expect(enBase(c)).toBe("Penicilina|false|diabetes|Apixabán");
  });

test("deshacer una crónica no se lleva la valoración que ya tiene documento", async () => {
  const c = await sembrar(true);
  const a = await dispositivoDe(c.j.servicioId, c.j.residente);
  psql(`set session_replication_role = replica;
        update public.estancias set requiere_protocolo = true where id = '${c.estancia}'`);
  const clave = randomUUID();
  await contesta(a, c, "cronicas", ["tiroides"], null, clave);
  const nacido = (tipo: string) =>
    psql(`select id || ' ' || estado from public.pendientes
           where estancia_id = '${c.estancia}' and tipo = '${tipo}' order by creado_en desc limit 1`);
  const vpo = nacido("vpo").split(" ")[0];
  expect(nacido("tomar_tsh")).toContain("abierto");
  const { error: alAdjuntar } = await a.schema("app").rpc("fn_reservar_adjunto", {
    p_estancia: c.estancia,
    p_tipo: "documento",
    p_mime: "application/pdf",
    p_bytes: 50_000,
    p_titulo: "Valoración",
    p_paginas: 1,
    p_pendiente: vpo,
  } as never);
  expect(alAdjuntar).toBeNull();
  const { error } = await a.schema("app").rpc("fn_deshacer_antecedente", {
    p_estancia: c.estancia,
    p_pregunta: "cronicas",
    p_deshace: clave,
  });
  expect(error).toBeNull();
  expect(nacido("vpo")).toBe(`${vpo} abierto`);
  expect(nacido("tomar_tsh")).toContain("cancelado");
});

test("lo que otra persona anota cambia solo, con la ficha o el pase a la vista", async ({
  browser,
}) => {
  const c = await sembrar(true);
  // Una tercera persona: cada quien conserva una sola sesión de su enlace.
  const base = await dispositivoDe(c.j.servicioId, c.j.medicos[0]);
  await contesta(base, c, "alergias", [], null);
  const enElPase = await entrar(browser, c, c.beto);
  await enElPase.goto(`/hoy/pase?paciente=${c.estancia}&filtro=todos`);
  const hecho = enElPase.locator("[data-hecho-desde-el-pase]").filter({ visible: true });
  await expect(hecho).toContainText("Ahora: sin alergias conocidas", { timeout: 20_000 });
  const page = await entrar(browser, c, c.j.residente, { viewport: ESCRITORIO });
  const f = await enFicha(page, c);
  const abrirHistorial = f.getByRole("button", { name: /^Otros pendientes completados/ });
  await abrirHistorial.click();
  const historial = page.getByRole("dialog", { name: "Otros pendientes completados" });
  await expect(historial.getByText("Ahora: sin alergias conocidas").first()).toBeVisible();
  await historial.getByRole("button", { name: "Cerrar" }).first().click();
  await expect(historial).toHaveCount(0);
  // La pregunta ya estaba cerrada: solo cambia lo anotado, no los pendientes. Nadie toca nada.
  await contesta(base, c, "alergias", ["Penicilina"], []);
  await expect(hecho).toContainText("Ahora: alergia a Penicilina", { timeout: 10_000 });
  await expect(hecho.getByText(VIEJO.alergias)).toHaveCount(0);
  await expect(dice(renglon(f, "alergias"))).toHaveText("Penicilina", { timeout: 10_000 });
  await abrirHistorial.click();
  await expect(historial.getByText("Ahora: alergia a Penicilina").first()).toBeVisible();
  await expect(historial.getByText(VIEJO.alergias)).toHaveCount(0);
});

test("la pantalla de la versión anterior no guarda: avisa que hay una versión nueva", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente);
  const f = await enFicha(page, c);
  // Con la acción de antes, tal como la nombra Next: la llave de la compilación, el archivo y el nombre.
  const { encryptionKey } = JSON.parse(
    readFileSync(".next/server/server-reference-manifest.json", "utf8"),
  ) as { encryptionKey: string };
  const nombre = "src/app/(personal)/_piso/acciones.ts:contestarPreguntaAccion";
  const id = createHash("sha1")
    .update(encryptionKey + nombre)
    .digest("hex");
  await page.route("**/*", (ruta) => {
    const q = ruta.request();
    if (!esAccion(q) || !q.postData()?.includes("alergias")) return ruta.fallback();
    return ruta.continue({ headers: { ...q.headers(), "next-action": `78${id}` } });
  });
  await boton(renglon(f, "alergias"), "Ninguna: alergias").click();
  const aviso = page.locator("[data-version-nueva]");
  await expect(aviso).toContainText("Hay una versión nueva de la app");
  expect(enBase(c)).toBe("|false||-");
  expect(abiertas(c)).toBe("3");
});

/** El jefe, con su correo; el residente, con su enlace. */
async function entrarComo(
  browser: Browser,
  c: Caso,
  quien: "jefe" | "residente",
  viewport: typeof CELULAR,
  tema: "light" | "dark",
) {
  if (quien === "residente") return entrar(browser, c, c.j.residente, { viewport, tema });
  const ctx = await browser.newContext({
    viewport,
    hasTouch: viewport.width < 700,
    colorScheme: tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(c.j.correo);
  await page.getByLabel("Contraseña").fill(c.j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return page;
}

/** Los textos y botones de un renglón que se enciman (más de 1 px en los dos sentidos) o se cortan. */
async function encimados(r: Locator): Promise<string[]> {
  return r.evaluate((el) => {
    const cajas: { que: string; de: Element; c: DOMRect }[] = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const padre = n.parentElement!;
      if (!n.textContent?.trim() || padre.closest(".sr-only, svg")) continue;
      const rango = document.createRange();
      rango.selectNodeContents(n);
      for (const c of rango.getClientRects())
        cajas.push({ que: n.textContent.trim(), de: padre.closest("button") ?? padre, c });
    }
    for (const b of el.querySelectorAll("button"))
      cajas.push({
        que: `[${b.getAttribute("aria-label") ?? b.textContent}]`,
        de: b,
        c: b.getBoundingClientRect(),
      });
    const mal: string[] = [];
    cajas.forEach((a, i) => {
      if (a.c.right > document.documentElement.clientWidth + 0.5) mal.push(`se sale: ${a.que}`);
      for (const b of cajas.slice(i + 1)) {
        if (a.de === b.de) continue;
        const ancho = Math.min(a.c.right, b.c.right) - Math.max(a.c.left, b.c.left);
        const alto = Math.min(a.c.bottom, b.c.bottom) - Math.max(a.c.top, b.c.top);
        if (ancho > 1 && alto > 1) mal.push(`${a.que} × ${b.que}`);
      }
    });
    return mal;
  });
}

for (const quien of ["jefe", "residente"] as const)
  for (const tema of ["light", "dark"] as const)
    for (const viewport of [CHICO, CELULAR, ESCRITORIO])
      test(`antecedentes sin nada encimado: ${quien}, ${viewport.width} px, ${tema === "dark" ? "oscuro" : "claro"}`, async ({
        browser,
      }) => {
        const c = await sembrar(true);
        c.nombre = "Maximiliano Guadalupe Hernández Villavicencio De la Concepción";
        psql(`update public.pacientes set nombre_completo = '${c.nombre}'
               where id = (select paciente_id from public.estancias where id = '${c.estancia}')`);
        const page = await entrarComo(browser, c, quien, viewport, tema);
        const f = await enFicha(page, c);
        const mide = async (cuando: string) => {
          for (const cual of ["alergias", "cronicas", "anticoagulante"]) {
            const r = renglon(f, cual);
            await r.scrollIntoViewIfNeeded();
            expect(await encimados(r), `${cual}, ${cuando}`).toEqual([]);
            await nadaSeCorta(page, r);
          }
          await foto(page, `encimado-${quien}-${viewport.width}-${tema}-${cuando}`);
          const bloque = '[data-seccion-ficha="antecedentes"]';
          await page.locator(bloque).evaluate((x) => x.scrollIntoView({ block: "center" }));
          expect(await colisiones(page, bloque), cuando).toEqual([]);
        };
        await mide("sin contestar");
        const cronicas = renglon(f, "cronicas");
        await boton(cronicas, "Sí: enfermedades crónicas").click();
        await expect(cronicas.locator("[data-antecedente-opciones]")).toBeVisible();
        await cronicas
          .locator("[data-antecedente-opciones]")
          .evaluate((x) => Promise.all(x.getAnimations().map((a) => a.finished)));
        await mide("crónicas abierta");
        await boton(cronicas, "Diabetes").click();
        await boton(cronicas, "Hipertensión").click();
        await expect(dice(cronicas)).toHaveText("Diabetes, Hipertensión");
        await yaGuardo(cronicas);
        await mide("con dos anotadas");
        await boton(cronicas, "Listo: enfermedades crónicas").click();
        await expect(boton(cronicas, "Cambiar: enfermedades crónicas")).toBeVisible();
        await mide("contestada");
      });

/** Otro internado del mismo piso. */
async function vecinoDe(c: Caso) {
  const d = await dispositivoDe(c.j.servicioId, c.beto);
  const otro = `Paciente Vecino ${c.nombre.split(" ").at(-1)}`;
  const { error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "T14.2",
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: otro,
    p_via_ingreso: "urgencias",
    p_nss: String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10),
    p_agregado: "1M2000OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: "302",
    p_requiere_protocolo: false,
    p_sin_contestar: ["alergias"],
  });
  if (error) throw new Error(error.message);
  return otro;
}

/** Cierra la ficha `f` y abre la de `otro` sin recargar; contesta cuando terminó de abrirse. */
async function pasarA(page: Page, f: Locator, otro: string) {
  await page.keyboard.press("Escape");
  await expect(f).toHaveCount(0);
  const suya = page
    .getByText(new RegExp(`^${otro}`))
    .filter({ visible: true })
    .first();
  // Aunque un aviso quede sobre la lista, hay lugar para sacar de debajo al que se busca.
  const arriba = page.viewportSize()!.width >= 1000 ? 300 : 150;
  await suya.evaluate(
    (x, y) => window.scrollBy({ top: x.getBoundingClientRect().top - y, behavior: "instant" }),
    arriba,
  );
  await suya.click();
  const g = page.getByRole("dialog", { name: otro, exact: true });
  await expect(g).toBeVisible({ timeout: 20_000 });
  await esperarTarjetaVisible(page);
  return g;
}

/** Todo el nombre se ve: en cada una de sus letras, lo de arriba no es un aviso. */
async function nadaTapaElNombre(g: Locator, otro: string) {
  const nombres = g.getByText(otro, { exact: true }).filter({ visible: true });
  await expect(nombres.first()).toBeInViewport();
  const tapado = await nombres.evaluateAll((xs) =>
    xs.flatMap((x) => {
      const rango = document.createRange();
      rango.selectNodeContents(x);
      return [...rango.getClientRects()].flatMap((c) =>
        [0.05, 0.5, 0.95].flatMap((q) => {
          const arriba = document.elementFromPoint(c.left + c.width * q, c.top + c.height / 2);
          return arriba?.closest(
            "[data-antecedente-por-guardar], [data-subidas], [data-sin-respuesta]",
          )
            ? ["tapado"]
            : [];
        }),
      );
    }),
  );
  expect(tapado).toEqual([]);
}

for (const viewport of [CHICO, CELULAR, ESCRITORIO])
  test(`«Falta guardar» de un paciente no tapa el nombre de otro, ${viewport.width} px`, async ({
    browser,
  }) => {
    const c = await sembrar(true);
    const otro = await vecinoDe(c);
    const page = await entrar(browser, c, c.j.residente, { viewport });
    const f = await enFicha(page, c);
    const alergias = renglon(f, "alergias");
    await boton(alergias, "Sí: alergias").click();
    await estorbar(page, "Penicilina", 0, true);
    await boton(alergias, "Penicilina").click();
    await boton(page.locator("[data-sin-respuesta]"), "Cerrar").click();
    await expect(alergias).toContainText("Falta guardar: Penicilina");
    // La ficha de otro paciente sin recargar: lo que falta sigue a la vista.
    const g = await pasarA(page, f, otro);
    const falta = page.locator("[data-antecedente-por-guardar]").filter({ visible: true });
    await expect(falta).toContainText(`Alergias · ${c.nombre}`);
    await foto(page, `${viewport.width}-falta-guardar-con-otro-paciente`);
    await nadaTapaElNombre(g, otro);
    await expect(boton(falta, /^Guardar otra vez/)).toBeInViewport({ ratio: 1 });
    await boton(falta, /^Guardar otra vez/).click();
    await expect.poll(() => enBase(c)).toBe("Penicilina|false||-");
    await expect(falta).toHaveCount(0);
  });

for (const viewport of [CHICO, CELULAR, ESCRITORIO])
  for (const letra of [100, 150])
    test(`«No sabemos si se guardó» de un paciente no tapa el nombre de otro ni «Falta guardar», ${viewport.width} px, letra al ${letra} %`, async ({
      browser,
    }) => {
      const c = await sembrar(true);
      const otro = await vecinoDe(c);
      const page = await entrar(browser, c, c.j.residente, { viewport });
      const f = await enFicha(page, c);
      await page.addStyleTag({ content: `:root { font-size: ${letra}% !important; }` });
      // Dos cosas del mismo paciente: de una se cierra el aviso («Falta guardar») y la otra sigue sin saberse.
      const alergias = renglon(f, "alergias");
      await boton(alergias, "Sí: alergias").click();
      await estorbar(page, "Penicilina", 0, true);
      await boton(alergias, "Penicilina").click();
      await boton(page.locator("[data-sin-respuesta]"), "Cerrar").click();
      await expect(alergias).toContainText("Falta guardar: Penicilina");
      const anti = renglon(f, "anticoagulante");
      await estorbar(page, "anticoagulante", 0, true);
      await boton(anti, "No: anticoagulante").click();
      const aviso = page.locator("[data-sin-respuesta]").filter({ visible: true });
      await expect(aviso).toContainText(c.nombre);

      const g = await pasarA(page, f, otro);
      const falta = page.locator("[data-antecedente-por-guardar]").filter({ visible: true });
      await expect(aviso).toContainText("No sabemos si se guardó");
      await expect(aviso).toContainText(c.nombre);
      await expect(falta).toContainText(`Alergias · ${c.nombre}`);
      await foto(page, `${viewport.width}-${letra}-sin-respuesta-con-otro-paciente`);
      await nadaTapaElNombre(g, otro);
      // Uno encima del otro, sin taparse, y lo que está debajo se puede sacar desplazando.
      const [a, b] = [(await falta.boundingBox())!, (await aviso.boundingBox())!];
      expect(a.y).toBeLessThan(b.y);
      for (const [l, nombre] of [
        [falta, /^Guardar otra vez/],
        [falta, /^Descartar/],
        [aviso, "Reintentar"],
        [aviso, "Cerrar"],
      ] as const) {
        const q = boton(l, nombre);
        await q.scrollIntoViewIfNeeded();
        await q.click({ trial: true });
      }
      await boton(aviso, "Cerrar").click();
      await expect(aviso).toHaveCount(0);
      await nadaTapaElNombre(g, otro);
    });

test("la ficha y el censo cuentan los mismos pendientes del mismo paciente", async ({
  browser,
}) => {
  const c = await sembrar(true);
  const page = await entrar(browser, c, c.j.residente);
  const enElCenso = async () => {
    await page.goto("/censo");
    const fila = page.getByRole("button", { name: new RegExp(`^${c.nombre}, `) }).first();
    await expect(fila).toBeVisible({ timeout: 20_000 });
    return Number((await fila.getAttribute("aria-label"))!.match(/(\d+) pendientes?/)?.[1] ?? 0);
  };
  const iguales = async (cuantos: number) => {
    expect(await enElCenso()).toBe(cuantos);
    const f = await enFicha(page, c);
    await expect(
      f.getByRole("region", { name: `Pendientes · ${cuantos}`, exact: true }),
    ).toBeVisible();
    return f;
  };
  // Solo las preguntas (y lo que haya nacido con el ingreso).
  const n = Number(
    psql(
      `select count(*) from public.pendientes where estancia_id = '${c.estancia}' and estado = 'abierto'`,
    ),
  );
  expect(n).toBeGreaterThanOrEqual(3);
  const f = await iguales(n);
  await expect(f.locator("[data-en-su-seccion]")).toContainText("3 de antecedentes");
  // Contestar una la descuenta en las dos.
  await boton(renglon(f, "alergias"), "Ninguna: alergias").click();
  await expect(f.getByRole("region", { name: `Pendientes · ${n - 1}`, exact: true })).toBeVisible();
  await expect.poll(() => abiertas(c)).toBe("2");
  await expect(f.locator("[data-en-su-seccion]")).toContainText("2 de antecedentes");
  await iguales(n - 1);
});
