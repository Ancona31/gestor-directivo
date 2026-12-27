import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  clienteAnonimo,
  clienteDePruebas,
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * u1 · Secciones plegables de la ficha (Ángel, 11 dic; hoy, bloques de la tarjeta flotante):
 * «Protocolo prequirúrgico» y «Pendientes» se pliegan como los demás bloques; plegadas dicen en el encabezado qué falta y cuántos pendientes quedan
 * (con los prioritarios aparte); quedan como se dejaron en el aparato y para todos los pacientes;
 * el «en vivo» cambia la cuenta sin abrirlas, y un enlace a un pendiente abre su sección. En el
 * teléfono y en la computadora. Datos ficticios; nada depende de la hora del día.
 * Con CAPTURAS_U1=1 deja capturas en docs/capturas/u1-ficha-secciones-colapsables/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 240_000 });

const CAPTURAS = process.env.CAPTURAS_U1 === "1";
const RAIZ = resolve("docs/capturas/u1-ficha-secciones-colapsables");
const bd = () => clienteDePruebas();
const nss = () => `98${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const EN_VIVO = { timeout: 10_000 };
/** Para que la retícula termine de acomodarse, con el cuadro que se pide en cada vistazo. */
const ESPERA_QUIETA = 8_000;

type Dispositivo = Awaited<ReturnType<typeof dispositivoDe>>;

function sinError<T>(r: { data: T | null; error: { message: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.message}`);
  return r.data as T;
}

async function ingresar(d: Dispositivo, nombre: string, cama: string, protocolo: boolean) {
  const r = sinError(
    await d.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: crypto.randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nss(),
      // 76 años: el protocolo lleva VPO y VPA.
      p_agregado: "1M1950OR",
      p_diagnostico_cie10: "S52.5",
      p_diagnostico_texto: "Fractura de radio distal izquierdo",
      p_lado: "izquierdo",
      p_cama: cama,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_requiere_protocolo: protocolo,
    } as never),
    "ingreso",
  ) as unknown as { estancia_id: string };
  return r.estancia_id;
}

async function otro(d: Dispositivo, estanciaId: string, texto: string) {
  const r = sinError(
    await d.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estanciaId,
      p_tipo: "otro",
      p_descripcion: texto,
    } as never),
    "otro",
  ) as unknown as { id: string };
  return r.id;
}

async function abiertos(estanciaId: string) {
  const { data } = await bd()
    .from("pendientes")
    .select("id, tipo")
    .eq("estancia_id", estanciaId)
    .eq("estado", "abierto");
  return (data ?? []) as { id: string; tipo: string }[];
}

/** Todo el protocolo hecho, salvo los tipos de `deja` (la VPA se deja sin capturar). */
async function avanzarProtocolo(d: Dispositivo, estanciaId: string, deja: string[] = []) {
  sinError(
    await d.schema("app").rpc("fn_capturar_laboratorios", {
      p_estancia: estanciaId,
      p_hb: 13.1,
      p_tp_seg: 12,
      p_plaquetas: 240000,
      p_tomado_en: new Date().toISOString(),
    } as never),
    "laboratorios",
  );
  for (const tipo of ["vpo", "vpa"].filter((t) => !deja.includes(t)))
    sinError(
      await d.schema("app").rpc("fn_capturar_valoracion", {
        p_estancia: estanciaId,
        p_tipo: tipo,
        p_resultado: "apto",
      } as never),
      tipo,
    );
  for (let vuelta = 0; vuelta < 2; vuelta++)
    for (const p of await abiertos(estanciaId))
      if (
        ["labs_prequirurgicos", "labs_tomados", "ecg", "rx_lesion", "rx_torax"].includes(p.tipo) &&
        !deja.includes(p.tipo)
      )
        sinError(
          await d
            .schema("app")
            .rpc("fn_decidir_pendiente", { p_pendiente: p.id, p_decision: "hecho" } as never),
          "pendiente",
        );
}

async function marcarPrioritario(j: Jefatura, pendienteId: string) {
  const c = clienteAnonimo();
  const { error } = await c.auth.signInWithPassword({ email: j.correo, password: j.contrasena });
  if (error) throw new Error(`jefe: ${error.message}`);
  sinError(
    await c.schema("app").rpc("fn_prioridad_marcar", { p_pendiente: pendienteId } as never),
    "marcar",
  );
}

interface Escenario {
  j: Jefatura;
  residente: Dispositivo;
  /** Protocolo sin empezar, dos pendientes (uno prioritario). */
  a: { id: string; nombre: string; prioritario: string; ecg: string };
  /** Protocolo completo. */
  b: { id: string; nombre: string };
  /** Sin protocolo y sin pendientes. */
  c: { id: string; nombre: string };
  /** Le faltan ECG y VPA; sin pendientes (el «en vivo» le agrega uno). */
  d: { id: string; nombre: string };
}

async function escenario(): Promise<Escenario> {
  const sufijo = Math.random().toString(16).slice(2, 6);
  const j = await sembrarJefatura();
  const residente = await dispositivoDe(j.servicioId, j.residente);
  const nombre = (n: string) => `Paciente Prueba ${n} ${sufijo}`;
  const a = await ingresar(residente, nombre("Plegar"), "301", true);
  await otro(residente, a, "Llamar a familiar");
  const prioritario = await otro(residente, a, "Interconsulta a Hematología");
  await marcarPrioritario(j, prioritario);
  const ecg = (await abiertos(a)).find((x) => x.tipo === "ecg")!.id;
  const b = await ingresar(residente, nombre("Completo"), "302", true);
  await avanzarProtocolo(residente, b);
  const c = await ingresar(residente, nombre("Sin nada"), "303", false);
  const d = await ingresar(residente, nombre("Faltan dos"), "304", true);
  await avanzarProtocolo(residente, d, ["ecg", "vpa"]);
  return {
    j,
    residente,
    a: { id: a, nombre: nombre("Plegar"), prioritario, ecg },
    b: { id: b, nombre: nombre("Completo") },
    c: { id: c, nombre: nombre("Sin nada") },
    d: { id: d, nombre: nombre("Faltan dos") },
  };
}

/** Lo que la ficha cuenta en «Pendientes»: todos los abiertos, como el censo. */
async function cuentaPendientes(estanciaId: string) {
  return (await abiertos(estanciaId)).length;
}

/** El médico de base (no recibe el aviso del prioritario, que es de los residentes). */
async function entrar(
  browser: Browser,
  j: Jefatura,
  viewport: { width: number; height: number },
  colorScheme: "light" | "dark" = "light",
  hasTouch = false,
) {
  const ctx = await browser.newContext({
    viewport,
    hasTouch,
    colorScheme,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
  await expect(page).toHaveURL(/\/(hoy|inicio|proteger)$/, { timeout: 20_000 });
  if (/\/proteger$/.test(page.url())) {
    await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
    await page.getByLabel("PIN nuevo").fill("583920");
    await page.getByLabel("Escríbelo otra vez").fill("583920");
    await page.getByRole("button", { name: "Guardar PIN" }).click();
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  }
  return { ctx, page };
}

async function ficha(page: Page, estanciaId: string, nombre: string, extra = "") {
  await page.goto(`/censo?paciente=${estanciaId}${extra}`);
  const f = page.getByRole("dialog", { name: nombre, exact: true });
  await page.waitForLoadState("load");
  await expect(f).toBeVisible({ timeout: 20_000 });
  return f;
}

const encabezado = (f: Locator, s: "protocolo" | "pendientes") =>
  f.locator(`[data-seccion-ficha="${s}"] > h3 > button`);
const resumen = (f: Locator, s: "protocolo" | "pendientes") =>
  f.locator(`[data-resumen-seccion="${s}"]`);
/** «Datos del paciente»: un bloque de la tarjeta que viene plegado de fábrica (antes, «Más»). */
const datos = (f: Locator) => f.locator('[data-seccion-ficha="datos"] > h3 > button');

async function foto(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  // Sin el ratón encima (el gris de «hover» no es lo que se ve en el teléfono).
  await page.mouse.move(0, 0);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

for (const [pantalla, viewport] of [
  ["teléfono", { width: 390, height: 844 }],
  ["computadora", { width: 1440, height: 900 }],
] as const)
  test(`${pantalla}: plegar protocolo y pendientes, su resumen, lo recordado, el en vivo y el enlace a un pendiente`, async ({
    browser,
  }) => {
    const e = await escenario();
    const { ctx, page } = await entrar(browser, e.j, viewport);

    // De fábrica, las dos abiertas (y «Datos del paciente» plegado).
    let f = await ficha(page, e.a.id, e.a.nombre);
    const protocolo = encabezado(f, "protocolo");
    const pendientes = encabezado(f, "pendientes");
    await esperarHidratacion(protocolo);
    await expect(protocolo).toHaveAttribute("aria-expanded", "true");
    await expect(pendientes).toHaveAttribute("aria-expanded", "true");
    await expect(datos(f)).toHaveAttribute("aria-expanded", "false");
    const filaEcg = f.locator(`[id="pendiente-${e.a.ecg}"] > button`);
    await expect(filaEcg).toBeVisible();
    // Abierta, el protocolo dice la cuenta (los nombres están a la vista).
    await expect(resumen(f, "protocolo")).toHaveText(/^0 de \d+ hechos$/);

    // Plegar: el protocolo dice qué le falta (muchos: dos nombres y «y N más»).
    await protocolo.click();
    await expect(protocolo).toHaveAttribute("aria-expanded", "false");
    await expect(filaEcg).toBeHidden();
    await expect(resumen(f, "protocolo")).toHaveText(/^Faltan \d+: [^,]+, [^,]+ y \d+ más$/);
    // Los pendientes: cuántos y cuántos prioritarios (en rojo).
    const n = await cuentaPendientes(e.a.id);
    expect(n).toBeGreaterThanOrEqual(2);
    await pendientes.click();
    await expect(pendientes).toHaveAttribute("aria-expanded", "false");
    await expect(resumen(f, "pendientes")).toHaveText(`${n} sin resolver · 1 prioritario`);
    await expect(resumen(f, "pendientes").locator("[data-resumen-prioritarios]")).toHaveText(
      " · 1 prioritario",
    );
    await expect(f.getByRole("region", { name: /^Pendientes · / })).toBeVisible();
    await foto(page, `${pantalla}-plegadas`);

    // Recargar: siguen plegadas.
    f = await ficha(page, e.a.id, e.a.nombre);
    await esperarHidratacion(encabezado(f, "protocolo"));
    await expect(encabezado(f, "protocolo")).toHaveAttribute("aria-expanded", "false");
    await expect(encabezado(f, "pendientes")).toHaveAttribute("aria-expanded", "false");

    // Otra ficha (para todos los pacientes): protocolo completo; su pendiente es «Programar».
    f = await ficha(page, e.b.id, e.b.nombre);
    await expect(encabezado(f, "protocolo")).toHaveAttribute("aria-expanded", "false");
    await expect(resumen(f, "protocolo")).toHaveText("Completo");
    const nb = await cuentaPendientes(e.b.id);
    await expect(resumen(f, "pendientes")).toHaveText(
      nb === 0 ? "Sin pendientes" : `${nb} sin resolver`,
    );

    // Sin protocolo y sin pendientes.
    f = await ficha(page, e.c.id, e.c.nombre);
    await expect(f.locator('[data-seccion-ficha="protocolo"]')).toHaveCount(0);
    await expect(encabezado(f, "pendientes")).toHaveAttribute("aria-expanded", "false");
    await expect(resumen(f, "pendientes")).toHaveText("Sin pendientes");

    // Le faltan dos; el «en vivo» cambia la cuenta sin abrir la sección.
    f = await ficha(page, e.d.id, e.d.nombre);
    await expect(resumen(f, "protocolo")).toHaveText(/^Faltan 2: (ECG, VPA|VPA, ECG)$/);
    await expect(resumen(f, "pendientes")).toHaveText("2 sin resolver");
    await esperarHidratacion(encabezado(f, "pendientes"));
    await otro(e.residente, e.d.id, "Pedir cita de rehabilitación");
    await expect(resumen(f, "pendientes")).toHaveText("3 sin resolver", EN_VIVO);
    await expect(encabezado(f, "pendientes")).toHaveAttribute("aria-expanded", "false");

    // Enlace «en ese pendiente» (Resumen de piso, avisos de asignados, antigüedad): abre su
    // sección y lleva al renglón; lo recordado no cambia.
    f = await ficha(page, e.a.id, e.a.nombre, `&pendiente=${e.a.prioritario}`);
    await expect(encabezado(f, "pendientes")).toHaveAttribute("aria-expanded", "true", {
      timeout: 10_000,
    });
    const filaPrioritario = f.locator(`[id="pendiente-${e.a.prioritario}"] > button`);
    await expect(filaPrioritario).toBeVisible();
    await expect(filaPrioritario).toBeFocused({ timeout: 10_000 });
    await expect(filaPrioritario).toBeInViewport();
    await expect(encabezado(f, "protocolo")).toHaveAttribute("aria-expanded", "false");
    // Un pendiente del protocolo abre el protocolo.
    f = await ficha(page, e.a.id, e.a.nombre, `&pendiente=${e.a.ecg}`);
    await expect(encabezado(f, "protocolo")).toHaveAttribute("aria-expanded", "true", {
      timeout: 10_000,
    });
    await expect(f.locator(`[id="pendiente-${e.a.ecg}"] > button`)).toBeFocused({
      timeout: 10_000,
    });
    f = await ficha(page, e.b.id, e.b.nombre);
    await esperarHidratacion(encabezado(f, "pendientes"));
    await expect(encabezado(f, "protocolo")).toHaveAttribute("aria-expanded", "false");
    await expect(encabezado(f, "pendientes")).toHaveAttribute("aria-expanded", "false");

    // Los demás bloques también se recuerdan, para todos los pacientes.
    await esperarHidratacion(datos(f));
    await datos(f).click();
    await expect(datos(f)).toHaveAttribute("aria-expanded", "true");
    f = await ficha(page, e.d.id, e.d.nombre);
    await esperarHidratacion(datos(f));
    await expect(datos(f)).toHaveAttribute("aria-expanded", "true");
    await expect(f.locator('[data-seccion-ficha="datos"]')).toHaveAttribute("data-abierta", "si");

    // Con el teclado: Enter abre; de vuelta a como viene de fábrica.
    await encabezado(f, "protocolo").focus();
    await page.keyboard.press("Enter");
    await expect(encabezado(f, "protocolo")).toHaveAttribute("aria-expanded", "true");
    await encabezado(f, "pendientes").focus();
    await page.keyboard.press("Space");
    await expect(encabezado(f, "pendientes")).toHaveAttribute("aria-expanded", "true");
    await datos(f).click();
    await expect(datos(f)).toHaveAttribute("aria-expanded", "false");
    expect(await page.evaluate(() => localStorage.getItem("gd:ficha-secciones"))).toBeNull();
    await ctx.close();
  });

for (const [pantalla, viewport] of [
  ["teléfono", { width: 390, height: 844 }],
  ["computadora", { width: 1440, height: 900 }],
] as const)
  test(`${pantalla}: oprimir un bloque mientras los demás se acomodan: el toque cuenta y no cae en otro`, async ({
    browser,
  }) => {
    const e = await escenario();
    const { ctx, page } = await entrar(browser, e.j, viewport);
    const f = await ficha(page, e.d.id, e.d.nombre);
    await esperarHidratacion(datos(f));
    for (let i = 0; i < 12; i++) {
      const antes = await datos(f).getAttribute("aria-expanded");
      // Dos bloques cambian de alto y la retícula se reparte otra vez, con «Datos del paciente» en camino.
      for (const s of ["protocolo", "pendientes"] as const) {
        await encabezado(f, s).focus();
        await page.keyboard.press("Enter");
      }
      // Lo que tarda una persona en levantar el dedo.
      await datos(f).click({ delay: 80 });
      await expect(datos(f), `vuelta ${i}`).toHaveAttribute(
        "aria-expanded",
        antes === "true" ? "false" : "true",
      );
      // Al soltar, todo termina de acomodarse: ningún bloque queda encima de otro.
      const reticula = f.locator("[data-reticula-tarjeta]");
      await expect.poll(() => enMovimiento(reticula), { timeout: ESPERA_QUIETA }).toEqual([]);
      expect(await encimados(reticula)).toBe(false);
    }
    await ctx.close();
  });

/**
 * Lo que se sigue moviendo adentro de la retícula. Pide antes un cuadro, porque el reloj de las animaciones
 * solo avanza al pintar. Dice cuáles son, para saber qué no termina.
 */
const enMovimiento = (reticula: Locator) =>
  reticula.evaluate(async (r) => {
    const pinto = await Promise.race([
      new Promise((si) => requestAnimationFrame(() => requestAnimationFrame(() => si(true)))),
      new Promise((si) => setTimeout(() => si(false), 1_000)),
    ]);
    const vivas = r.getAnimations({ subtree: true }).map((a) => {
      const e = a.effect as KeyframeEffect;
      const t = e.getTiming();
      const que =
        a instanceof CSSTransition ? a.transitionProperty : (a as CSSAnimation).animationName;
      const bloque = e.target?.closest<HTMLElement>("[data-bloque]")?.dataset.bloque;
      return `${bloque} <${e.target?.localName}> ${que} ${a.playState} ${String(a.currentTime)} de ${String(t.duration)} x${t.iterations}`;
    });
    return pinto ? vivas : ["la página no pinta", ...vivas];
  });

/** ¿Algún bloque de la retícula quedó encima de otro? */
const encimados = (reticula: Locator) =>
  reticula.evaluate((r) => {
    const cajas = [...r.children].map((x) => x.getBoundingClientRect());
    return cajas.some((a, x) =>
      cajas.some(
        (b, y) =>
          x < y &&
          a.left < b.right - 1 &&
          b.left < a.right - 1 &&
          a.top < b.bottom - 1 &&
          b.top < a.bottom - 1,
      ),
    );
  });

/**
 * WebKit, medido en WebKitGTK 2.52: a media transición, `currentTime` va adelante de lo que se ve (y de donde
 * caen los toques) por lo que lleve el cuadro. Pausar la animación en esa hora brinca el bloque de debajo del dedo.
 * Aquí se modela en Chromium con un cuadro lento de 100 ms, y con todo `LENTO` veces más despacio (el
 * movimiento y lo adelantado): el brinco mide lo mismo y una máquina cargada alcanza a oprimir en camino.
 */
const LENTO = 4;
const HORA_ADELANTADA = (adelanto: number) => {
  const de = Object.getOwnPropertyDescriptor(Animation.prototype, "currentTime")!;
  Object.defineProperty(Animation.prototype, "currentTime", {
    ...de,
    get(this: Animation) {
      const t = de.get!.call(this) as number | null;
      return t !== null && this instanceof CSSTransition && this.playState === "running"
        ? t + adelanto
        : t;
    },
  });
};

interface Toque {
  tipo: string;
  suyo: boolean;
  /** El bloque se estaba moviendo al llegar el toque. */
  enCamino: boolean;
  y: number;
}

for (const dedo of ["ratón", "dedo"] as const)
  test(`plegable de 720, ${dedo}, con la animación adelantada de WebKit: oprimir un bloque en camino no lo brinca y el toque cuenta`, async ({
    browser,
  }) => {
    const e = await escenario();
    const { ctx, page } = await entrar(
      browser,
      e.j,
      { width: 720, height: 860 },
      "dark",
      dedo === "dedo",
    );
    await page.addInitScript(HORA_ADELANTADA, 100 * LENTO);
    const f = await ficha(page, e.d.id, e.d.nombre);
    const reticula = f.locator("[data-reticula-tarjeta]");
    await expect(reticula).toHaveAttribute("data-columnas", "2");
    await esperarHidratacion(datos(f));
    // Lo que dura la de la app, por LENTO.
    await reticula.evaluate((r, lento) => {
      const lee = () => parseFloat(getComputedStyle(r.firstElementChild!).transitionDuration);
      return new Promise<void>((si) => {
        const alQuedar = () => {
          if (!lee()) return void requestAnimationFrame(alQuedar);
          const s = document.createElement("style");
          s.textContent = `[data-reticula-tarjeta] > [data-bloque].transition-transform { transition-duration: ${lee() * lento}s !important; }`;
          document.head.append(s);
          si();
        };
        alQuedar();
      });
    }, LENTO);
    await datos(f).evaluate((b) => {
      const w = window as unknown as { toques: Toque[] };
      w.toques = [];
      const bloque = b.closest("[data-bloque]")!;
      for (const t of ["pointerdown", "pointerup", "click"])
        window.addEventListener(
          t,
          (x) =>
            x.isTrusted &&
            w.toques.push({
              tipo: t,
              suyo: b.contains(x.target as Node),
              enCamino: bloque.getAnimations().length > 0,
              y: b.getBoundingClientRect().y,
            }),
          true,
        );
    });
    const cdp = await ctx.newCDPSession(page);
    let contados = 0;
    for (let i = 0; i < 24 && contados < 6; i++) {
      await datos(f).evaluate((b) => b.scrollIntoView({ block: "center" }));
      const antes = await datos(f).getAttribute("aria-expanded");
      // «Pendientes» y «Protocolo» cambian de alto: se espera a que «Datos» vaya de verdad en camino y le
      // falte menos que medio encabezado. Así el punto cae en él aunque el toque tarde en llegar.
      const punto = await datos(f).evaluate(async (b) => {
        (window as unknown as { toques: unknown[] }).toques.length = 0;
        for (const s of ["protocolo", "pendientes"])
          document
            .querySelector<HTMLElement>(`dialog [data-seccion-ficha="${s}"] > h3 > button`)!
            .click();
        const bloque = b.closest<HTMLElement>("[data-bloque]")!;
        const y0 = b.getBoundingClientRect().y;
        for (const fin = performance.now() + 3_000; performance.now() < fin;) {
          await new Promise(requestAnimationFrame);
          const r = b.getBoundingClientRect();
          const va = new DOMMatrix(getComputedStyle(bloque).transform);
          const x = r.x + r.width / 2;
          const falta =
            Number(/, (-?[\d.]+)px, 0(px)?\)$/.exec(bloque.style.transform)?.[1]) - va.f;
          const cabe = Math.min(r.height / 2 - 4, 20);
          if (Math.abs(r.y - y0) > 6 && Math.abs(falta) > 6 && Math.abs(falta) < cabe)
            return { x, y: r.y + r.height / 2 };
        }
        return null;
      });
      if (punto) {
        if (dedo === "dedo") {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [punto] });
          await page.waitForTimeout(60);
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        } else {
          await page.mouse.move(punto.x, punto.y);
          await page.mouse.down();
          await page.waitForTimeout(60);
          await page.mouse.up();
        }
      }
      // Al soltar, todo termina de acomodarse: ningún bloque queda encima de otro.
      await page.waitForTimeout(450);
      await expect.poll(() => enMovimiento(reticula), { timeout: ESPERA_QUIETA }).toEqual([]);
      expect(await encimados(reticula), `vuelta ${i}`).toBe(false);
      const toques = await page.evaluate(() => (window as unknown as { toques: Toque[] }).toques);
      const [baja, sube] = toques;
      // El que no alcanzó el encabezado al bajar, o lo halló ya en su lugar, no dice nada.
      if (!baja?.suyo || !baja.enCamino) continue;
      contados++;
      expect(Math.abs(sube.y - baja.y), `vuelta ${i}: brincó bajo el dedo`).toBeLessThan(1.5);
      await expect(datos(f), `vuelta ${i}: el toque se perdió`).toHaveAttribute(
        "aria-expanded",
        antes === "true" ? "false" : "true",
      );
    }
    expect(contados, "toques a media animación").toBeGreaterThanOrEqual(4);
    await ctx.close();
  });

for (const viewport of [
  { width: 390, height: 844 },
  { width: 720, height: 860 },
])
  test(`${viewport.width}: si nunca se sabe que se levantó el dedo, la tarjeta no se queda quieta`, async ({
    browser,
  }) => {
    const e = await escenario();
    const { ctx, page } = await entrar(browser, e.j, viewport);
    const f = await ficha(page, e.d.id, e.d.nombre);
    const reticula = f.locator("[data-reticula-tarjeta]");
    await esperarHidratacion(datos(f));
    // Con todo ya leído y quieto: si no, la tarjeta crece mientras se mide.
    await expect(f.getByText(/^Cargando/)).toHaveCount(0);
    let alto = 0;
    await expect
      .poll(
        async () => {
          const previo = alto;
          alto = await reticula.evaluate((r) => r.getBoundingClientRect().height);
          return alto === previo;
        },
        { intervals: [400] },
      )
      .toBe(true);
    await encabezado(f, "protocolo").evaluate((b: HTMLElement) => {
      b.click();
      // El dedo baja con todo en movimiento y no llega ni pointerup ni pointercancel.
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, isPrimary: true })),
        ),
      );
    });
    await expect
      .poll(() => reticula.evaluate((r) => r.getBoundingClientRect().height), { timeout: 5_000 })
      .toBeLessThan(alto - 20);
    await expect.poll(() => enMovimiento(reticula), { timeout: ESPERA_QUIETA }).toEqual([]);
    expect(await encimados(reticula)).toBe(false);
    await ctx.close();
  });

test("sin almacenamiento se pliega igual (solo no se recuerda)", async ({ browser }) => {
  const e = await escenario();
  const { ctx, page } = await entrar(browser, e.j, { width: 1440, height: 900 });
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("almacenamiento bloqueado");
      },
    });
  });
  let f = await ficha(page, e.a.id, e.a.nombre);
  await esperarHidratacion(encabezado(f, "protocolo"));
  await encabezado(f, "protocolo").click();
  await expect(encabezado(f, "protocolo")).toHaveAttribute("aria-expanded", "false");
  await expect(resumen(f, "protocolo")).toHaveText(/^Faltan /);
  f = await ficha(page, e.a.id, e.a.nombre);
  await esperarHidratacion(encabezado(f, "protocolo"));
  await expect(encabezado(f, "protocolo")).toHaveAttribute("aria-expanded", "true");
  await ctx.close();
});

test("capturas: abierta y plegada, teléfono y computadora, claro y oscuro", async ({ browser }) => {
  test.skip(!CAPTURAS, "solo con CAPTURAS_U1=1");
  const e = await escenario();
  for (const [pantalla, viewport] of [
    ["telefono", { width: 390, height: 844 }],
    ["ipad", { width: 820, height: 1180 }],
    ["computadora", { width: 1440, height: 900 }],
  ] as const)
    for (const tema of ["light", "dark"] as const) {
      const t = tema === "light" ? "claro" : "oscuro";
      const { ctx, page } = await entrar(browser, e.j, viewport, tema);
      const f = await ficha(page, e.a.id, e.a.nombre);
      await esperarHidratacion(encabezado(f, "protocolo"));
      await encabezado(f, "protocolo").scrollIntoViewIfNeeded();
      await foto(page, `${pantalla}-${t}-abierta`);
      await encabezado(f, "protocolo").click();
      await encabezado(f, "pendientes").click();
      await expect(encabezado(f, "pendientes")).toHaveAttribute("aria-expanded", "false");
      await encabezado(f, "protocolo").scrollIntoViewIfNeeded();
      await foto(page, `${pantalla}-${t}-plegada`);
      await ctx.close();
    }
});
