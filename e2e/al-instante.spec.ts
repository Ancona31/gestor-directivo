import { expect, test, type Page } from "@playwright/test";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { esAccion, esPorCambios, perderLaSiguienteRespuesta, rutaAparte } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import {
  crearEnlacePiso,
  darPin,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  POR_CAMBIOS,
  psql,
} from "./apoyo/supabase";
import { tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * Lo que se pinta antes de que conteste la base, y lo que se enseña al volver a un módulo:
 *  1. Agregar un pendiente: sin red, respuesta perdida, reintento con la misma clave y dos equipos.
 *  2. Palomear dice que sigue guardando.
 *  3. Volver a un módulo: lo último de inmediato con «Actualizando»; nunca lo de otra persona.
 *  4. Grave no se pinta por adelantado.
 * Contra el Supabase local y con datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const sinRespuesta = (page: Page) => page.locator("[data-sin-respuesta]");
const enCamino = (page: Page) => page.locator("[data-en-camino]").locator("visible=true");
const cuantos = (estanciaId: string, texto: string) =>
  psql(`select count(*) from public.pendientes
         where estancia_id = '${estanciaId}' and descripcion = '${texto}'`);

async function sembrar() {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Instante ${s.sufijo}`;
  const p = await pacienteEn(s, { nombre, cama: "301", ingresoHaceHoras: 72 });
  const otro = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
  /** Desde otro equipo, otra persona. */
  const agregarEnOtroEquipo = async (texto: string) => {
    const { error } = await otro.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: p.estanciaId,
      p_tipo: "otro",
      p_descripcion: texto,
      p_datos: { escrito: true },
    } as never);
    if (error) throw new Error(`otro equipo: ${error.message}`);
  };
  return { s, nombre, estanciaId: p.estanciaId, agregarEnOtroEquipo };
}
type Sembrado = Awaited<ReturnType<typeof sembrar>>;

async function abrirHoja(page: Page, d: Sembrado) {
  await entrarComoResidente(page, d.s);
  await page.goto(`/censo?paciente=${d.estanciaId}`);
  const ficha = tarjetaPaciente(page, d.nombre);
  const boton = ficha.getByRole("button", { name: "Agregar pendiente", exact: true });
  await esperarHidratacion(boton);
  await boton.click();
  return { ficha, boton, hoja: page.getByRole("dialog", { name: "Agregar pendiente" }) };
}

/** La acción que lleve `con` llega y se cumple, pero su respuesta espera a `contestar()` o a `perder()`. */
async function detenerRespuesta(page: Page, con: string) {
  let seguir: (llega: boolean) => void = () => {};
  const espera = new Promise<boolean>((r) => (seguir = r));
  let llego = () => {};
  const cumplida = new Promise<void>((r) => (llego = r));
  let hecha = false;
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (hecha || !esAccion(r) || !r.postData()?.includes(con)) return ruta.fallback();
    hecha = true;
    const respuesta = await ruta.fetch();
    llego();
    if (await espera) await ruta.fulfill({ response: respuesta }).catch(() => undefined);
    else await ruta.abort("connectionreset").catch(() => undefined);
  });
  return { cumplida, contestar: () => seguir(true), perder: () => seguir(false) };
}

// ── 1. Agregar un pendiente ────────────────────────────────────────────────────

test("agregar: la hoja se cierra al momento, el renglón dice «Guardando» y no se puede palomear", async ({
  page,
}) => {
  const d = await sembrar();
  const texto = `Glucemia capilar ${d.s.sufijo}`;
  const { ficha, hoja } = await abrirHoja(page, d);
  const red = await detenerRespuesta(page, texto);
  await agregarPendiente(hoja, { texto });
  await expect(hoja).toBeHidden({ timeout: 2_000 });
  const renglon = ficha.locator("[data-en-camino]");
  await expect(renglon).toContainText(texto);
  await expect(renglon).toContainText("Guardando");
  await expect(renglon.locator("button, a, input")).toHaveCount(0);
  // No cuenta como guardado ni se anuncia.
  await expect(ficha.getByText(/^Pendientes · 0$/)).toBeVisible();
  await expect(page.getByText("Pendiente agregado")).toHaveCount(0);

  red.contestar();
  await expect(page.getByText("Pendiente agregado").first()).toBeVisible();
  await expect(enCamino(page)).toHaveCount(0);
  await expect(ficha.getByRole("button", { name: `Resolver: ${texto}` })).toHaveCount(1);
  expect(cuantos(d.estanciaId, texto)).toBe("1");
});

test("agregar sin red: no se guarda nada y lo escrito sigue en su hoja; con red, uno solo", async ({
  page,
  context,
}) => {
  const d = await sembrar();
  const texto = `Retirar drenaje ${d.s.sufijo}`;
  const { hoja } = await abrirHoja(page, d);
  await agregarPendiente(hoja, { texto, agregar: false });
  await context.setOffline(true);
  await hoja.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(hoja.getByText(/^Sin conexión: no se guardó/)).toBeVisible();
  await expect(hoja.getByLabel("Pendiente", { exact: true })).toHaveValue(texto);
  await expect(enCamino(page)).toHaveCount(0);
  // No se quita solo.
  await page.waitForTimeout(6_000);
  await expect(hoja.getByText(/^Sin conexión: no se guardó/)).toBeVisible();
  expect(cuantos(d.estanciaId, texto)).toBe("0");

  await context.setOffline(false);
  await hoja.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(hoja).toBeHidden();
  await expect.poll(() => cuantos(d.estanciaId, texto)).toBe("1");
});

test("agregar y la base lo rechaza: el renglón se retira y la hoja regresa con lo escrito y el motivo", async ({
  page,
}) => {
  const d = await sembrar();
  const texto = `Curación ${d.s.sufijo}`;
  const { hoja } = await abrirHoja(page, d);
  await agregarPendiente(hoja, { texto, agregar: false });
  // El en vivo aún no lo sabe (si se entera antes, la pantalla se cierra: en-vivo-cambio-de-persona.spec.ts).
  await page.route(rutaAparte("cambiosDesde"), (r) => r.abort());
  psql(`update public.sesiones_dispositivo set revocada_en = now()
         where servicio_id = '${d.s.servicioId}' and revocada_en is null and personal_declarado_id =
               (select id from public.personal where nombre_completo = '${d.s.residente}')`);
  await hoja.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(hoja.getByText(/Tu sesión terminó/)).toBeVisible();
  await expect(hoja.getByLabel("Pendiente", { exact: true })).toHaveValue(texto);
  await expect(enCamino(page)).toHaveCount(0);
  expect(cuantos(d.estanciaId, texto)).toBe("0");
});

test("agregar con la respuesta perdida: no afirma nada y el reintento lleva la misma clave", async ({
  page,
}) => {
  const d = await sembrar();
  const texto = `Curación perdida ${d.s.sufijo}`;
  const { hoja, ficha } = await abrirHoja(page, d);
  const cuerpos: string[] = [];
  page.on("request", (r) => {
    if (esAccion(r) && r.postData()?.includes(texto)) cuerpos.push(r.postData()!);
  });
  const { ocurrio } = await perderLaSiguienteRespuesta(page, texto);
  await agregarPendiente(hoja, { texto });
  await ocurrio;
  await expect(sinRespuesta(page)).toContainText("No sabemos si se guardó");
  await expect(sinRespuesta(page)).toContainText(d.nombre);
  await expect(hoja.getByLabel("Pendiente", { exact: true })).toHaveValue(texto);
  await expect(enCamino(page)).toHaveCount(0);
  expect(cuantos(d.estanciaId, texto)).toBe("1");

  await sinRespuesta(page).getByRole("button", { name: "Reintentar" }).click();
  await expect(hoja).toBeHidden();
  await expect(sinRespuesta(page)).toHaveCount(0);
  await expect(ficha.getByRole("button", { name: `Resolver: ${texto}` })).toHaveCount(1);
  expect(cuantos(d.estanciaId, texto)).toBe("1");
  expect(cuerpos).toHaveLength(2);
  expect(cuerpos[1]).toBe(cuerpos[0]);
});

test("respuesta perdida cuando ya se ve otra pantalla: lo dice el aviso, no se abre nada encima", async ({
  page,
}) => {
  const d = await sembrar();
  const texto = `Avisar al familiar ${d.s.sufijo}`;
  const { hoja, ficha } = await abrirHoja(page, d);
  const red = await detenerRespuesta(page, texto);
  await agregarPendiente(hoja, { texto });
  await red.cumplida;
  await expect(hoja).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(ficha).toBeHidden();
  // Fuera de su paciente no hay renglón a la vista: lo dice la píldora.
  await expect(page.locator("[data-guardando]")).toBeVisible();
  red.perder();
  await expect(sinRespuesta(page)).toContainText("No sabemos si se guardó");
  await expect(sinRespuesta(page)).toContainText(`${texto} · ${d.nombre}`);
  await expect(page.locator("[data-guardando]")).toHaveCount(0);
  await expect(hoja).toBeHidden();
  await sinRespuesta(page).getByRole("button", { name: "Reintentar" }).click();
  await expect(sinRespuesta(page)).toHaveCount(0);
  expect(cuantos(d.estanciaId, texto)).toBe("1");
});

test("dos equipos: llega el de verdad mientras dice «Guardando» y nunca se ve dos veces", async ({
  page,
}) => {
  const d = await sembrar();
  const texto = `Tomar glucosa ${d.s.sufijo}`;
  await entrarComoResidente(page, d.s);
  await page.goto(`/hoy/pase?paciente=${d.estanciaId}`);
  const bloque = page.locator("[data-bloque-pendientes]").locator("visible=true").first();
  const campo = bloque.getByLabel(`Agregar pendiente a ${d.nombre}`);
  await esperarHidratacion(campo);
  // Cada cuadro, cuántas veces se lee ese pendiente a la vista (el campo donde se escribe no cuenta).
  await page.evaluate((t) => {
    const w = window as unknown as { __maximo: number };
    w.__maximo = 0;
    const mirar = () => {
      const n = [...document.querySelectorAll("[data-renglon-pase], [data-en-camino]")].filter(
        (x) => x.getClientRects().length > 0 && x.textContent?.includes(t),
      ).length;
      w.__maximo = Math.max(w.__maximo, n);
      requestAnimationFrame(mirar);
    };
    mirar();
  }, texto);
  const red = await detenerRespuesta(page, texto);
  await campo.fill(texto);
  // Intro abre la hoja, donde se elige el tipo; lo escrito se queda en el renglón hasta mandarlo.
  await campo.press("Enter");
  const hoja = page.getByRole("dialog", { name: "Agregar pendiente" });
  await expect(hoja.getByLabel("Pendiente", { exact: true })).toHaveValue(texto);
  await expect(campo).toHaveValue(texto);
  await page.waitForTimeout(1_000); // recién abierta no recibe toques
  await hoja
    .getByRole("radiogroup", { name: "Tipo del pendiente" })
    .locator('[data-categoria="simple"]')
    .click();
  await hoja.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(hoja).toBeHidden({ timeout: 2_000 });
  await expect(campo).toHaveValue("");
  await expect(bloque.locator("[data-en-camino]")).toContainText(texto);
  await red.cumplida;
  // Otro equipo cambia algo del mismo paciente y esta pantalla se vuelve a abrir: ya trae el suyo.
  await d.agregarEnOtroEquipo(`Otra cosa ${d.s.sufijo}`);
  await page.evaluate(() => {
    const w = window as unknown as { next: { router: { push: (h: string) => void } } };
    w.next.router.push("/hoy/pase");
  });
  const suyo = page.locator("[data-renglon-pase]", { hasText: texto }).locator("visible=true");
  await expect(suyo).toHaveCount(1, { timeout: 20_000 });
  await expect(enCamino(page)).toHaveCount(0);
  red.contestar();
  await page.waitForTimeout(2_000);
  await expect(suyo).toHaveCount(1);
  await expect(enCamino(page)).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __maximo: number }).__maximo)).toBe(1);
  expect(cuantos(d.estanciaId, texto)).toBe("1");
});

// ── 2. Palomear ───────────────────────────────────────────────────────────────

test("palomear responde al momento y, si tarda, dice que sigue guardando", async ({ page }) => {
  const d = await sembrar();
  const texto = `Curación simple ${d.s.sufijo}`;
  await d.agregarEnOtroEquipo(texto);
  const id = psql(`select id from public.pendientes where descripcion = '${texto}'`);
  await entrarComoResidente(page, d.s);
  await page.goto(`/censo?paciente=${d.estanciaId}`);
  const ficha = tarjetaPaciente(page, d.nombre);
  const boton = ficha.getByRole("button", { name: `Resolver: ${texto}` });
  await esperarHidratacion(boton);
  const red = await detenerRespuesta(page, id);
  await boton.click();
  await expect(boton).toBeHidden({ timeout: 1_000 });
  await expect(page.locator("[data-guardando]")).toContainText("Guardando");
  red.contestar();
  await expect(page.locator("[data-guardando]")).toHaveCount(0);
  await expect(page.getByText("Resuelto").first()).toBeVisible();
});

// ── 3. Volver a un módulo ─────────────────────────────────────────────────────

/** Las pantallas que pide el navegador tardan `ms` (las precargas no). */
async function pantallasLentas(page: Page, ms: number) {
  await page.route("**/*", async (ruta) => {
    const h = ruta.request().headers();
    if (esPorCambios(ruta.request()) || (h["rsc"] && !h["next-router-prefetch"]))
      await new Promise((ok) => setTimeout(ok, ms));
    await ruta.fallback();
  });
}
/** La pantalla de esa ruta se vuelve a pedir (no es una precarga). */
const releen = (page: Page, ruta: string) =>
  page.waitForRequest((r) => {
    const h = r.headers();
    return !!h["rsc"] && !h["next-router-prefetch"] && new URL(r.url()).pathname === ruta;
  });
const pestana = (page: Page, href: string) =>
  page.locator(`nav a[href="${href}"]`).locator("visible=true").first();

test("volver al censo: lo último de inmediato, con «Actualizando», y luego lo de ahora", async ({
  page,
}) => {
  const d = await sembrar();
  await page.setViewportSize({ width: 1280, height: 800 });
  await entrarComoResidente(page, d.s);
  await page.goto("/censo");
  const fila = page.locator("tr[data-clave]", { hasText: d.nombre });
  await expect(fila).toBeVisible();
  await esperarHidratacion(pestana(page, "/hoy"));
  await pestana(page, "/hoy").click();
  await expect(page.getByRole("heading", { level: 1, name: "Resumen de piso" })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]').locator("visible=true")).toHaveCount(0);

  const nuevo = `Avisar al familiar ${d.s.sufijo}`;
  await d.agregarEnOtroEquipo(nuevo);
  await pantallasLentas(page, 3_000);
  await pestana(page, "/censo").click();
  await expect(fila).toBeVisible({ timeout: 2_000 });
  await expect(page.locator("[data-actualizando]")).toBeVisible({ timeout: 2_000 });
  await expect(fila).not.toContainText(nuevo);
  await expect(fila).toContainText(nuevo, { timeout: 20_000 });
  await expect(page.locator("[data-actualizando]")).toHaveCount(0);
  // Nada de esto queda guardado en el navegador.
  const guardado = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
  );
  expect(guardado).not.toContain("Paciente Prueba");
});

test("tocar otro módulo mientras la pantalla se pone al día no espera a esa lectura", async ({
  page,
}) => {
  const d = await sembrar();
  await page.setViewportSize({ width: 1280, height: 800 });
  await entrarComoResidente(page, d.s);
  await page.goto("/censo");
  const fila = page.locator("tr[data-clave]", { hasText: d.nombre });
  await expect(fila).toBeVisible();
  await esperarHidratacion(pestana(page, "/hoy"));
  await pestana(page, "/hoy").click();
  await expect(page.getByRole("heading", { level: 1, name: "Resumen de piso" })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]').locator("visible=true")).toHaveCount(0);

  await pantallasLentas(page, 6_000);
  // Se pone al día con la página o, encendido el registro de cambios, con lo de ese paciente.
  const relectura = POR_CAMBIOS
    ? page.waitForRequest(rutaAparte("hoyPorPaciente"))
    : releen(page, "/hoy");
  const nuevo = `Avisar al familiar ${d.s.sufijo}`;
  await d.agregarEnOtroEquipo(nuevo);
  await relectura;
  await pestana(page, "/censo").click();
  await expect(fila).toBeVisible({ timeout: 2_000 });
  await expect(page).toHaveURL(/\/censo$/);
  await expect(fila).toContainText(nuevo, { timeout: 20_000 });
});

test("lo de otra persona llega con el toque a otro módulo en camino: se llega a ese módulo", async ({
  page,
}) => {
  const d = await sembrar();
  await page.setViewportSize({ width: 1280, height: 800 });
  await entrarComoResidente(page, d.s);
  await page.goto("/hoy");
  await esperarHidratacion(pestana(page, "/censo"));
  await expect(page.locator('[aria-busy="true"]').locator("visible=true")).toHaveCount(0);
  // El canal ya escucha: lo primero que cambia otra persona llega solo.
  await d.agregarEnOtroEquipo(`Curación ${d.s.sufijo}`);
  const nuevo = page.getByText("1 pendiente nuevo").locator("visible=true").first();
  await expect(nuevo).toBeVisible({ timeout: 20_000 });
  // Una pantalla sin precargar: el toque queda en camino, con la dirección de antes.
  await pantallasLentas(page, 4_000);
  const grave = `/censo/${d.estanciaId}/grave`;
  const pedida = releen(page, grave);
  await page.evaluate((h) => {
    const w = window as unknown as { next: { router: { push: (h: string) => void } } };
    w.next.router.push(h);
  }, grave);
  await pedida;
  // La puesta al día relee la pantalla a la que se va, no la que se deja. Con el registro de cambios encendido no
  // relee ninguna: pregunta qué cambió.
  const relectura = page.waitForRequest((r) => {
    const h = r.headers();
    return (POR_CAMBIOS && esPorCambios(r)) || (!!h["rsc"] && !h["next-router-prefetch"]);
  });
  await d.agregarEnOtroEquipo(`Avisar al familiar ${d.s.sufijo}`);
  const puesta = await relectura;
  if (!esPorCambios(puesta)) expect(new URL(puesta.url()).pathname).toBe(grave);
  await expect(page.getByRole("button", { name: /Posinfartado/ })).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(new RegExp(`${grave}$`));
});

/**
 * Apunta fuera de la página si `texto` llega a verse desde que se está en `ruta`, en este documento y en los
 * que sigan: al entrar otra persona la app puede recargarse a propósito, y lo apuntado en la página se iría con
 * ella. Se pone antes de ir a `ruta`, para no perder su primer cuadro.
 */
async function vigilarQueNoSeVea(page: Page, texto: string, ruta: string) {
  let llego = false;
  let visto = false;
  await page.exposeFunction("seMiro", (enRuta: boolean, seVe: boolean) => {
    llego ||= enRuta;
    visto ||= llego && seVe;
  });
  const mirar = ([buscado, suya]: string[]) => {
    const w = window as unknown as {
      seMiro: (enRuta: boolean, seVe: boolean) => void;
      __cuadros: number;
    };
    w.__cuadros = 0;
    let antes = "";
    const cuadro = () => {
      // Al empezar a cargar todavía no hay `body`.
      if (document.body) {
        w.__cuadros += 1;
        const enRuta = location.pathname === suya;
        const seVe = document.body.innerText.includes(buscado);
        if (antes !== (antes = `${enRuta} ${seVe}`)) w.seMiro(enRuta, seVe);
      }
      requestAnimationFrame(cuadro);
    };
    cuadro();
  };
  await page.addInitScript(mirar, [texto, ruta]);
  await page.evaluate(mirar, [texto, ruta]);
  return async () => {
    // Que haya mirado desde `ruta` y siga mirando el documento de ahora: si no, no haberlo visto no diría nada.
    expect(llego).toBe(true);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __cuadros?: number }).__cuadros))
      .toBeGreaterThan(0);
    return visto;
  };
}

// Al bloquearse, la app se da cuenta por `/api/actividad`. Si tarda, se llega a desbloquear sin recargar y
// la recarga viene después, al poner el PIN: tampoco ahí se ve nada de la anterior.
for (const tarda of [false, true])
  test(`computadora compartida: al cambiar de persona no queda nada de lo que vio la anterior${tarda ? ", aunque tarde en saberse que se bloqueó" : ""}`, async ({
    page,
  }) => {
    const d = await sembrar();
    const uno = d.s.residente;
    const dos = d.s.medicos[1].nombre;
    const id = (n: string) => psql(`select id from public.personal where nombre_completo = '${n}'`);
    darPin(id(uno), "135792");
    darPin(id(dos), "246813");
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/e/${await crearEnlacePiso(d.s.servicioId)}`);
    const entrar = async (nombre: string, pin: string) => {
      const campo = page.getByLabel("Escribe tu nombre");
      await esperarHidratacion(campo);
      const persona = page.getByRole("button", { name: new RegExp(nombre) });
      await expect(async () => {
        await campo.fill(nombre);
        await expect(persona).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 20_000 });
      await persona.click();
      // Al desbloquear se vuelve a donde se iba; al entrar por el enlace, a /hoy.
      const destino = new URL(page.url()).searchParams.get("siguiente") ?? "/hoy";
      await page.getByLabel("Tu PIN").fill(pin);
      await expect(page).toHaveURL((u) => u.pathname === destino, { timeout: 20_000 });
    };
    await entrar(uno, "135792");
    await expect(page.getByText(uno).locator("visible=true").first()).toBeVisible();
    // Al entrar, la pantalla compara su huella con la base. Si la sesión se bloqueara antes de esa
    // lectura, la app saldría sola a desbloquear (y volvería a /censo); aquí se prueba el toque.
    // Solo esa lectura: los prioritarios contestan una huella igual.
    const comparada = page.waitForResponse(
      (r) =>
        r.ok() &&
        // La segunda, con el registro de cambios encendido.
        /\/api\/lecturas\/(versionDelPiso|cambiosDesde)$/.test(new URL(r.url()).pathname) &&
        new URL(page.url()).pathname === "/censo",
      { timeout: 30_000 },
    );
    await pestana(page, "/censo").click();
    await expect(page).toHaveURL(/\/censo$/);
    await expect(page.getByText(d.nombre).locator("visible=true").first()).toBeVisible();
    await comparada;

    // La sesión se bloquea sin recargar la página y entra otra persona.
    psql(`begin; set local session_replication_role = replica;
        update public.sesiones_dispositivo set creado_en = now() - interval '20 min',
               ultimo_uso_en = now() - interval '20 min'
         where servicio_id = '${d.s.servicioId}' and revocada_en is null and compartida;
        update privado.actividad_sesiones a set actividad_en = now() - interval '20 min',
               desbloqueada_en = now() - interval '20 min'
          from public.sesiones_dispositivo s
         where s.id = a.sesion_id and s.servicio_id = '${d.s.servicioId}' and s.compartida; commit;`);
    let avisar = () => {};
    if (tarda) {
      const yaSeSabe = new Promise<void>((r) => (avisar = r));
      await page.route("**/api/actividad", async (ruta) => {
        await yaSeSabe;
        await ruta.fallback().catch(() => undefined);
      });
    }
    const seVioLaAnterior = await vigilarQueNoSeVea(page, uno, "/desbloquear");
    // Sale con el toque o, si el en vivo compara otra vez justo entonces, sola y volviendo a /censo:
    // las dos están bien. Si sale sola, el enlace ya no está para tocarlo.
    await pestana(page, "/hoy")
      .click({ timeout: 5_000 })
      .catch(() => {});
    await expect(page).toHaveURL(/\/desbloquear/, { timeout: 20_000 });
    await pantallasLentas(page, 1_500);
    await entrar(dos, "246813");
    avisar();
    if (!page.url().endsWith("/hoy")) {
      await pestana(page, "/hoy").click();
      await expect(page).toHaveURL(/\/hoy$/, { timeout: 20_000 });
    }
    await expect(page.getByText(dos).locator("visible=true").first()).toBeVisible({
      timeout: 20_000,
    });
    await pestana(page, "/censo").click();
    await expect(page.getByText(d.nombre).locator("visible=true").first()).toBeVisible({
      timeout: 20_000,
    });
    await page.goBack();
    await expect(page.getByText(dos).locator("visible=true").first()).toBeVisible({
      timeout: 20_000,
    });
    expect(await seVioLaAnterior()).toBe(false);
  });

// ── 4. Lo que espera a la base ────────────────────────────────────────────────

test("marcar grave no se pinta por adelantado: dice «Guardando» y espera", async ({ page }) => {
  const d = await sembrar();
  await entrarComoResidente(page, d.s);
  await page.goto(`/censo/${d.estanciaId}/grave`);
  const motivo = page.getByRole("button", { name: /Posinfartado/ });
  await esperarHidratacion(motivo);
  const red = await detenerRespuesta(page, "Posinfartado");
  await motivo.click();
  await red.cumplida;
  await expect(page.getByText("Guardando", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Marcado grave")).toHaveCount(0);
  red.contestar();
  await expect(page.getByText("Marcado grave").first()).toBeVisible();
});
